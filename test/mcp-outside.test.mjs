import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmp } from "./helpers.mjs";
import { serve } from "./serve.mjs";
import { SKIP, connectClient } from "./mcp-client.mjs";

const page = (title, body) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><meta name="description" content="${title}: prices and opening hours."></head><body><main><h1>${title}</h1><p>${body}</p><a href="/about/">About</a></main></body></html>`;
const words = "Bicycle repairs in town with clear prices, opening hours and an easy way to book. ".repeat(8);

let site, sem, ahr, client, folder;
const ahrHits = [];
const home = tmp("seo-supervisor-outside-home-");
const hits = [];
const text = r => r.content.map(c => c.text).join("\n");
const call = (name, args) => client.callTool({ name, arguments: args });
const caps = obj => writeFileSync(join(home, "caps.json"), JSON.stringify(obj));
const scoreLine = async () =>
  text(await call("seo_results", { action: "status", folder })).match(/SEO health score: [^\n]+/)?.[0];

before(async () => {
  if (SKIP) return;
  const dir = tmp();
  mkdirSync(join(dir, "about"), { recursive: true });
  writeFileSync(join(dir, "index.html"), page("Bicycle repairs in town", words));
  writeFileSync(join(dir, "about", "index.html"), page("About the bicycle workshop", words));
  site = await serve(dir);
  sem = createServer((req, res) => {
    hits.push(req.url);
    res.writeHead(200, { "content-type": "application/json", connection: "close" }).end(
      JSON.stringify({
        meta: { success: true },
        data: { search_volume: 880, cpc: 245, keyword_difficulty: 41, intents: ["COMMERCIAL"] },
      }),
    );
  });
  await new Promise(r => sem.listen(0, "127.0.0.1", r));
  ahr = createServer((req, res) => {
    ahrHits.push(req.url);
    const body = req.url.includes("domain-rating")
      ? { domain_rating: { domain_rating: 38, ahrefs_rank: 99 } }
      : { metrics: { all_time: 40, all_time_refdomains: 12, live: 30, live_refdomains: 9 } };
    res
      .writeHead(200, {
        "content-type": "application/json",
        "x-api-units-cost-total-actual": "50",
        connection: "close",
      })
      .end(JSON.stringify(body));
  });
  await new Promise(r => ahr.listen(0, "127.0.0.1", r));
  folder = join(tmp(), "seo-audit");
  client = await connectClient("legacy", [], {
    SEO_SUPERVISOR_HOME: home,
    HOME: home,
    USERPROFILE: home,
    SEO_SUPERVISOR_NO_PAUSES: "1",
    SEO_SUPERVISOR_NO_OPEN: "1",
    SEMRUSH_API_KEY: "semrush-test-key-1234",
    SEMRUSH_ENDPOINT: `http://127.0.0.1:${sem.address().port}/sem/apis/v4`,
    AHREFS_KEY: "ahrefs-test-key-7777",
    AHREFS_SITE_EXPLORER_ENDPOINT: `http://127.0.0.1:${ahr.address().port}/se`,
  });
  await call("seo_audit", { action: "start", site: site.url, folder });
  for (let i = 0; i < 400; i++) {
    if (!/Still running/.test(text(await call("seo_results", { action: "status", folder })))) break;
    await new Promise(r => setTimeout(r, 300));
  }
});
after(async () => {
  await client?.close();
  site?.close?.();
  sem?.closeAllConnections?.();
  sem?.close();
  ahr?.closeAllConnections?.();
  ahr?.close();
});

test("each outside check maps to the crawler's own flags", { skip: SKIP }, async () => {
  const { flagsFor } = await import("../mcp/tools/outside.mjs");
  assert.deepEqual(flagsFor(["pagespeed"]), ["--outside"]);
  assert.deepEqual(flagsFor(["lighthouse", "ai-bots"]), ["--outside", "--lighthouse", "--ai-bot-probe"]);
  assert.deepEqual(flagsFor(["check-live", "outbound-links"]), ["--check-live", "--outbound-links"]);
});

test(
  "cost is a dry run: the company, the expected units and the cap, with no request sent",
  { skip: SKIP },
  async () => {
    const r = text(
      await call("seo_results", {
        action: "cost",
        folder,
        service: "semrush",
        what: "keywords",
        seeds: "bike repair, bicycle service",
      }),
    );
    assert.match(r, /Semrush/);
    assert.match(r, /units/);
    assert.match(r, /at most 5,?000/);
    assert.equal(hits.length, 0);
  },
);

test("a paid call over the cap is refused before any request", { skip: SKIP }, async () => {
  caps({ semrush: 1 });
  const r = await call("seo_outside_data", {
    folder,
    service: "semrush",
    what: "keywords",
    seeds: "bike repair, bicycle service",
  });
  assert.equal(r.isError, true);
  assert.match(text(r), /over the cap|more than/);
  assert.equal(hits.length, 0);
});

test("under the cap the request is made once per keyword and the spend is recorded", { skip: SKIP }, async () => {
  rmSync(join(home, "caps.json"), { force: true });
  const r = await call("seo_outside_data", {
    folder,
    service: "semrush",
    what: "keywords",
    seeds: "bike repair, bicycle service",
  });
  assert.equal(r.isError, false, text(r));
  assert.equal(hits.length, 2);
  const spend = JSON.parse(readFileSync(join(folder, "outside-spend.json"), "utf8"));
  assert.ok(Object.values(spend)[0].semrush > 0, JSON.stringify(spend));
  assert.ok(existsSync(join(folder, "keyword-data.json")));
});

test("outside numbers must name their source and date, and never change the score", { skip: SKIP }, async () => {
  const before = await scoreLine();
  const bad = await call("seo_save", { action: "outside_data", folder, items: [{ kind: "backlinks", value: 120 }] });
  assert.equal(bad.isError, true);
  assert.match(text(bad), /source/);
  const ok = await call("seo_save", {
    action: "outside_data",
    folder,
    items: [
      {
        source: "ahrefs.site-explorer-backlinks-stats",
        date: "2026-12-09",
        kind: "backlinks",
        value: { live: 120, refdomains: 31 },
      },
    ],
  });
  assert.equal(ok.isError, false, text(ok));
  const saved = JSON.parse(readFileSync(join(folder, "outside-data.json"), "utf8"));
  assert.equal(saved.items[0].source, "ahrefs.site-explorer-backlinks-stats");
  assert.equal(await scoreLine(), before);
  assert.match(text(await call("seo_results", { action: "status", folder })), /Outside data: 1 item/);
});

test("outside checks run as a background job with the crawler's flags", { skip: SKIP, timeout: 200000 }, async () => {
  const r = await call("seo_outside_checks", { folder, site: site.url, checks: ["check-live"] });
  assert.equal(r.isError, false, text(r));
  assert.match(text(r), /certificate|HTTPS/i);
  const id = text(r).match(/\bid ([\w-]{8})\b/)?.[1];
  let s = "";
  for (let i = 0; i < 400; i++) {
    s = text(await call("seo_results", { action: "status", folder, id }));
    if (!/Still running/.test(s)) break;
    await new Promise(res => setTimeout(res, 300));
  }
  assert.match(s, /SEO health score/);
});

test(
  "Ahrefs with the owner's key: a priced dry run, then backlinks saved as outside data with their source",
  { skip: SKIP },
  async () => {
    const cost = text(await call("seo_results", { action: "cost", folder, service: "ahrefs", what: "backlinks" }));
    assert.match(cost, /100 units in all/);
    assert.equal(ahrHits.length, 0);
    const r = await call("seo_outside_data", { folder, service: "ahrefs", what: "backlinks" });
    assert.equal(r.isError, false, text(r));
    assert.equal(ahrHits.length, 2);
    const saved = JSON.parse(readFileSync(join(folder, "outside-data.json"), "utf8"));
    const item = saved.items.find(i => i.source.startsWith("Ahrefs API"));
    assert.ok(item, JSON.stringify(saved));
    assert.equal(item.kind, "backlinks");
    assert.equal(item.value.live_refdomains, 9);
  },
);

test("a value that looks like a flag can't turn the dry run into a paid request", { skip: SKIP }, async () => {
  const before = { sem: hits.length, ahr: ahrHits.length };
  const country = await call("seo_results", {
    action: "cost",
    folder,
    service: "ahrefs",
    what: "organic",
    country: "--yes",
  });
  assert.equal(country.isError, true, text(country));
  const seeds = await call("seo_results", {
    action: "cost",
    folder,
    service: "semrush",
    what: "keywords",
    seeds: "--yes",
  });
  assert.equal(seeds.isError, true, text(seeds));
  const paid = await call("seo_outside_data", {
    folder,
    service: "semrush",
    what: "keywords",
    seeds: "--keywords=/etc/passwd",
  });
  assert.equal(paid.isError, true, text(paid));
  assert.deepEqual({ sem: hits.length, ahr: ahrHits.length }, before);
});

test("two paid calls at once can't both spend the same cap", { skip: SKIP }, async () => {
  caps({ semrush: 50 });
  const before = hits.length;
  const [a, b] = await Promise.all([
    call("seo_outside_data", { folder, service: "semrush", what: "keywords", seeds: "bike repair, bicycle service" }),
    call("seo_outside_data", { folder, service: "semrush", what: "keywords", seeds: "bike repair, bicycle service" }),
  ]);
  assert.equal([a, b].filter(r => !r.isError).length <= 1, true, text(a) + "\n" + text(b));
  assert.ok(hits.length - before <= 2);
  rmSync(join(home, "caps.json"), { force: true });
});

test("numbers a connector fetched show in the report once saved", { skip: SKIP, timeout: 120000 }, async () => {
  const r = await call("seo_save", {
    action: "outside_data",
    folder,
    items: [
      {
        source: "ahrefs.site-explorer-referring-domains",
        date: "2026-12-09",
        kind: "refdomains",
        value: [{ domain: "news.example", domain_rating: 52, dofollow_links: 2 }],
      },
    ],
  });
  assert.equal(r.isError, false, text(r));
  const html = readFileSync(join(folder, "report.html"), "utf8");
  assert.ok(html.includes("Sites that link to you"));
  assert.ok(html.includes("From Ahrefs through this app's Ahrefs connector, 9 Dec 2026."));
});
