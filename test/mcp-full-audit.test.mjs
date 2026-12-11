import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmp } from "./helpers.mjs";
import { serve } from "./serve.mjs";
import { SKIP, connectClient } from "./mcp-client.mjs";

const page = (title, body) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><meta name="description" content="${title}: prices, hours and booking for bicycle repairs in town."></head><body><main><h1>${title}</h1><p>${body}</p><a href="/about/">About</a></main></body></html>`;
const words = "Bicycle repairs in town with clear prices, opening hours and an easy way to book. ".repeat(8);

let site, client, folder;
const text = r => r.content.map(c => c.text).join("\n");
const call = (name, args) => client.callTool({ name, arguments: args });
const statusOf = () => call("seo_results", { action: "status", folder }).then(text);

before(async () => {
  if (SKIP) return;
  const dir = tmp();
  mkdirSync(join(dir, "about"), { recursive: true });
  writeFileSync(join(dir, "index.html"), page("Bicycle repairs in town", words));
  writeFileSync(join(dir, "about", "index.html"), page("About the bicycle workshop", words));
  site = await serve(dir);
  folder = join(tmp(), "seo-audit");
  client = await connectClient("legacy", [], { SEO_SUPERVISOR_NO_PAUSES: "1", SEO_SUPERVISOR_NO_OPEN: "1" });
  await call("seo_audit", { action: "start", site: site.url, folder });
  for (let i = 0; i < 400 && /Still running/.test(await statusOf()); i++) await new Promise(r => setTimeout(r, 300));
});
after(async () => {
  await client?.close();
  site?.close?.();
});

const rulesLine = t =>
  t
    .match(/^Rules: (.+)$/m)?.[1]
    .split(", ")
    .map(s => s.trim());
const batchOf = t => t.match(/save it with seo_save action "judgements", batch "([\w-]+)"/)?.[1];

test("next_rules starts the full audit with batch 1 and the site's pages", { skip: SKIP }, async () => {
  const t = text(await call("seo_results", { action: "next_rules", folder }));
  assert.match(t, /^Batch 1 of \d+/);
  assert.ok(t.length < 30000, `${t.length} characters`);
  assert.ok(rulesLine(t)?.length, "a Rules: line");
  assert.match(t, /The site, as crawled:/);
  assert.ok(existsSync(join(folder, "seo-audit.json")));
});

test("a verdict for a rule outside the batch is refused with merge-judged's reason", { skip: SKIP }, async () => {
  const t = text(await call("seo_results", { action: "next_rules", folder }));
  const r = text(
    await call("seo_save", {
      action: "judgements",
      folder,
      batch: batchOf(t),
      items: [
        {
          rules: rulesLine(t),
          findings: [],
          related: [],
          notChecked: [],
          passed: [{ rule: "ZZZ-99", title: "x", detail: "y" }],
        },
      ],
    }),
  );
  assert.match(r, /isn't in this group|refused/);
});

test(
  "saving every batch finishes the full audit and the report gets the full score",
  { skip: SKIP, timeout: 120000 },
  async () => {
    for (let i = 0; i < 12; i++) {
      const t = text(await call("seo_results", { action: "next_rules", folder }));
      if (/Every batch is saved/.test(t)) break;
      const rules = rulesLine(t);
      await call("seo_save", {
        action: "judgements",
        folder,
        batch: batchOf(t),
        items: [
          {
            rules,
            findings: [],
            passed: [],
            related: [],
            notChecked: rules.map(rule => ({ rule, area: rule, reason: "Not visible from the crawl in this test." })),
          },
        ],
      });
    }
    assert.match(text(await call("seo_results", { action: "next_rules", folder })), /Every batch is saved/);
    const s = await statusOf();
    assert.match(s, /SEO health score/);
    assert.doesNotMatch(s, /Crawler checks only/);
    assert.doesNotMatch(s, /Do you want the full audit/, "it's done, so it isn't offered again");
  },
);

test("outside checks after a full audit keep the full report", { skip: SKIP, timeout: 120000 }, async () => {
  const r = await call("seo_outside_checks", { folder, site: site.url, checks: ["check-live"] });
  const id = text(r).match(/\bid ([\w-]{8})\b/)?.[1];
  assert.ok(id, text(r));
  let s = "";
  for (let i = 0; i < 400; i++) {
    s = text(await call("seo_results", { action: "status", folder, id }));
    if (!/Still running/.test(s)) break;
    await new Promise(res => setTimeout(res, 300));
  }
  assert.match(s, /SEO health score/);
  assert.doesNotMatch(s, /Crawler checks only/);
  const { readFileSync } = await import("node:fs");
  assert.doesNotMatch(readFileSync(join(folder, "report.html"), "utf8"), /Crawler checks only/);
});

test(
  "a new quick audit files the finished full audit in history and reports the new crawl",
  { skip: SKIP, timeout: 120000 },
  async () => {
    await call("seo_audit", { action: "start", site: site.url, folder });
    for (let i = 0; i < 400 && /Still running/.test(await statusOf()); i++) await new Promise(r => setTimeout(r, 300));
    assert.equal(existsSync(join(folder, "seo-audit.json")), false);
    const { readdirSync } = await import("node:fs");
    const filed = readdirSync(join(folder, "history")).filter(d => d.startsWith("full-audit-"));
    assert.equal(filed.length, 1);
    assert.ok(existsSync(join(folder, "history", filed[0], "seo-audit.json")));
    assert.match(await statusOf(), /Crawler checks only/);
  },
);
