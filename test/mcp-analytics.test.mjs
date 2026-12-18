// @ts-check
// seo_outside_checks "your-analytics": the accounts the owner connected (Search Console and Google Analytics, and the
// key services such as Microsoft Clarity) fetched into the site's folder and shown in the chat app's report.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmp } from "./helpers.mjs";
import { serve } from "./serve.mjs";
import { SKIP, connectClient } from "./mcp-client.mjs";

const page = title =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><meta name="description" content="${title}: prices and opening hours."></head><body><main><h1>${title}</h1><p>${"Bicycle repairs in town with clear prices and an easy way to book. ".repeat(8)}</p></main></body></html>`;
const text = r => r.content.map(c => c.text).join("\n");
const NO_KEYS = Object.fromEntries(
  [
    "BING_WEBMASTER_KEY",
    "OPENPAGERANK_KEY",
    "AHREFS_KEY",
    "MOZ_TOKEN",
    "YOUTUBE_API_KEY",
    "POSTHOG_PERSONAL_API_KEY",
    "MATOMO_TOKEN",
    "CLARITY_API_TOKEN",
  ].map(k => [k, ""]),
);
let site, google, clarity;
const clients = [];

/** A fake of the Google endpoints a fetch reads: sign-in, the property list, search analytics, sitemaps, GA4. */
function fakeGoogle(siteUrl) {
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", c => (raw += c));
    req.on("end", () => {
      const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
      const body = raw && /json/.test(req.headers["content-type"] || "") ? JSON.parse(raw) : {};
      const send = (status, json) =>
        res.writeHead(status, { "content-type": "application/json", connection: "close" }).end(JSON.stringify(json));
      if (path === "/token") return send(200, { access_token: "fresh", expires_in: 3599, token_type: "Bearer" });
      if (path === "/webmasters/v3/sites") return send(200, { siteEntry: [{ siteUrl, permissionLevel: "siteOwner" }] });
      if (path.endsWith("/searchAnalytics/query")) {
        const d = (body.dimensions || []).join(",");
        const rows =
          body.type && body.type !== "web"
            ? []
            : d === "page"
              ? [{ keys: [siteUrl], clicks: 42, impressions: 900, ctr: 0.046, position: 3.1 }]
              : d === "query"
                ? [{ keys: ["bicycle repair near me"], clicks: 42, impressions: 900, ctr: 0.046, position: 3.1 }]
                : d === "date" && body.dimensionFilterGroups?.[0]?.filters?.some(f => f.dimension === "query")
                  ? [
                      {
                        keys: [new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10)],
                        clicks: 2,
                        impressions: 30,
                        ctr: 0.07,
                        position: 4.2,
                      },
                    ]
                  : d === "query,page"
                    ? [
                        {
                          keys: ["bicycle repair near me", siteUrl],
                          clicks: 42,
                          impressions: 900,
                          ctr: 0.046,
                          position: 3.1,
                        },
                      ]
                    : [];
        return send(200, { rows: rows.slice(body.startRow || 0) });
      }
      if (path.endsWith("/sitemaps")) return send(200, { sitemap: [] });
      if (path.endsWith("/urlInspection/index:inspect"))
        return send(200, {
          inspectionResult: {
            indexStatusResult: { verdict: "NEUTRAL", coverageState: "Crawled - currently not indexed" },
          },
        });
      if (path.endsWith("/accountSummaries")) return send(200, { accountSummaries: [] });
      send(404, { error: { code: 404, message: "no such fake route" } });
    });
  });
  return new Promise(r =>
    server.listen(0, "127.0.0.1", () => {
      const base = `http://127.0.0.1:${server.address().port}`;
      r({
        server,
        env: {
          SEO_GOOGLE_TOKEN_URL: base + "/token",
          SEO_GOOGLE_SEARCH_CONSOLE_URL: base + "/webmasters/v3",
          SEO_GOOGLE_INSPECTION_URL: base + "/v1",
          SEO_GOOGLE_ANALYTICS_ADMIN_URL: base + "/admin/v1beta",
          SEO_GOOGLE_ANALYTICS_DATA_URL: base + "/data/v1beta",
        },
      });
    }),
  );
}

/** A settings folder signed in to Google, as google.mjs connect leaves it. */
function signedIn() {
  const home = tmp("seo-supervisor-analytics-home-");
  mkdirSync(home, { recursive: true });
  writeFileSync(
    join(home, "google.json"),
    JSON.stringify({
      method: "own-client",
      client: { id: "own-id", secret: "own-secret" },
      access_token: "fresh",
      refresh_token: "r1",
      expires_at: Date.now() + 3600e3,
      scope: "https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/analytics.readonly",
      connected_at: "2026-11-01T10:00:00.000Z",
    }),
  );
  return home;
}

/** An MCP client with its own settings folder and an audited copy of the site. */
async function audited(home, env = {}) {
  const folder = join(tmp(), "seo-audit");
  const client = await connectClient("legacy", [], {
    ...NO_KEYS,
    SEO_SUPERVISOR_HOME: home,
    HOME: home,
    USERPROFILE: home,
    SEO_SUPERVISOR_NO_PAUSES: "1",
    SEO_SUPERVISOR_NO_OPEN: "1",
    ...env,
  });
  clients.push(client);
  const call = (name, args) => client.callTool({ name, arguments: args });
  await call("seo_audit", { action: "start", site: site.url, folder });
  await done(call, folder);
  return { call, folder };
}
async function done(call, folder, id) {
  let r;
  for (let i = 0; i < 500; i++) {
    r = await call("seo_results", { action: "status", folder, ...(id ? { id } : {}) });
    if (!/Still running/.test(text(r))) return r;
    await new Promise(res => setTimeout(res, 300));
  }
  return r;
}

before(async () => {
  if (SKIP) return;
  const dir = tmp();
  mkdirSync(join(dir, "about"), { recursive: true });
  writeFileSync(
    join(dir, "index.html"),
    page("Bicycle repairs in town").replace("</body>", '<a href="/about/">About us</a></body>'),
  );
  writeFileSync(join(dir, "about", "index.html"), page("About the bicycle workshop"));
  site = await serve(dir);
  google = await fakeGoogle(site.url);
  clarity = createServer((req, res) =>
    res.writeHead(200, { "content-type": "application/json", connection: "close" }).end(
      JSON.stringify([
        {
          metricName: "Traffic",
          information: [{ totalSessionCount: "120", totalBotSessionCount: "3", distantUserCount: "90", URL: site.url }],
        },
      ]),
    ),
  );
  await new Promise(r => clarity.listen(0, "127.0.0.1", r));
});
after(async () => {
  for (const c of clients) await c.close();
  site?.close?.();
  google?.server.close();
  clarity?.close();
});

const CLARITY = () => ({
  CLARITY_API_TOKEN: "clarity-test-token-123456",
  CLARITY_ENDPOINT: `http://127.0.0.1:${clarity.address().port}/export`,
});

test(
  "your-analytics fetches the connected accounts into the report, without crawling again",
  { skip: SKIP, timeout: 300000 },
  async () => {
    const { call, folder } = await audited(signedIn(), { ...google.env, ...CLARITY() });
    const crawled = statSync(join(folder, "seo-crawl.json")).mtimeMs;
    const started = await call("seo_outside_checks", { checks: ["your-analytics"], folder });
    assert.equal(started.isError, false, text(started));
    assert.match(text(started), /Search Console and Google Analytics/);
    assert.match(text(started), /Microsoft Clarity/);
    const id = text(started).match(/\bid ([\w-]{8})\b/)?.[1];
    const r = await done(call, folder, id);
    assert.equal(r.isError, false, text(r));
    assert.ok(existsSync(join(folder, "google.json")), "Search Console and Analytics saved");
    assert.ok(JSON.parse(readFileSync(join(folder, "keys.json"), "utf8")).clarity, "Clarity saved");
    const html = readFileSync(join(folder, "report.html"), "utf8");
    assert.ok(html.includes("bicycle repair near me"), "the report shows the Search Console searches");
    assert.equal(statSync(join(folder, "seo-crawl.json")).mtimeMs, crawled, "the site wasn't crawled again");
  },
);

test(
  "google-index asks Search Console about every page Google didn't show lately, and your_data says what it found",
  { skip: SKIP, timeout: 300000 },
  async () => {
    const { call, folder } = await audited(signedIn(), google.env);
    const started = await call("seo_outside_checks", { checks: ["google-index"], folder });
    assert.equal(started.isError, false, text(started));
    assert.match(text(started), /URL Inspection/);
    const r = await done(call, folder, text(started).match(/\bid ([\w-]{8})\b/)?.[1]);
    assert.equal(r.isError, false, text(r));
    const { counts } = JSON.parse(readFileSync(join(folder, "google-index.json"), "utf8"));
    assert.deepEqual([counts.pages, counts.shown, counts.notIndexed], [2, 1, 1]);
    assert.match(
      text(await call("seo_results", { action: "your_data", folder })),
      /1 of 2 pages.*aren't[\s\S]*1: Crawled - currently not indexed.*\/about\//,
    );
    const { call: bare, folder: none } = await audited(tmp("seo-supervisor-index-empty-"));
    const no = await bare("seo_outside_checks", { checks: ["google-index"], folder: none });
    assert.equal(no.isError, true);
    assert.match(text(no), /seo_connect/);
  },
);

test(
  "rankings follows the owner's target searches from Search Console, and keeps them for the next run",
  { skip: SKIP, timeout: 300000 },
  async () => {
    const { call, folder } = await audited(signedIn(), google.env);
    const none = await call("seo_outside_checks", { checks: ["rankings"], folder });
    assert.equal(none.isError, true);
    assert.match(text(none), /phrases/);
    const started = await call("seo_outside_checks", {
      checks: ["rankings"],
      folder,
      phrases: ["Bicycle repair near me", "puncture repair"],
    });
    assert.equal(started.isError, false, text(started));
    const r = await done(call, folder, text(started).match(/\bid ([\w-]{8})\b/)?.[1]);
    assert.equal(r.isError, false, text(r));
    const j = JSON.parse(readFileSync(join(folder, "rankings.json"), "utf8"));
    assert.deepEqual(
      j.phrases.map(p => [p.phrase, p.position]),
      [
        ["bicycle repair near me", 4.2],
        ["puncture repair", 4.2],
      ],
    );
    assert.match(text(await call("seo_results", { action: "your_data", folder })), /Target searches/);
    const again = await call("seo_outside_checks", { checks: ["rankings"], folder });
    assert.equal(again.isError, false, "the last run's searches are tracked again");
    await done(call, folder, text(again).match(/\bid ([\w-]{8})\b/)?.[1]);
  },
);

test(
  "an account that fails is a note, and the others still reach the report",
  { skip: SKIP, timeout: 300000 },
  async () => {
    const { call, folder } = await audited(signedIn(), {
      SEO_GOOGLE_TOKEN_URL: "http://127.0.0.1:9/token",
      SEO_GOOGLE_SEARCH_CONSOLE_URL: "http://127.0.0.1:9/webmasters/v3",
      ...CLARITY(),
    });
    const started = await call("seo_outside_checks", { checks: ["your-analytics"], folder });
    const r = await done(call, folder, text(started).match(/\bid ([\w-]{8})\b/)?.[1]);
    assert.equal(r.isError, false, text(r));
    assert.match(text(r), /Search Console and Google Analytics didn't answer/);
    assert.ok(JSON.parse(readFileSync(join(folder, "keys.json"), "utf8")).clarity);
  },
);

test(
  "with no account connected it says how to connect one, and starts nothing",
  { skip: SKIP, timeout: 300000 },
  async () => {
    const { call, folder } = await audited(tmp("seo-supervisor-analytics-empty-"));
    const r = await call("seo_outside_checks", { checks: ["your-analytics"], folder });
    assert.equal(r.isError, true);
    assert.match(text(r), /seo_connect/);
    assert.equal(existsSync(join(folder, "keys.json")), false);
  },
);

test(
  "your_data gives the AI the owner's own numbers to base suggestions on",
  { skip: SKIP, timeout: 300000 },
  async () => {
    const { call, folder } = await audited(signedIn(), { ...google.env, ...CLARITY() });
    const none = await call("seo_results", { action: "your_data", folder });
    assert.match(text(none), /your-analytics/);
    const started = await call("seo_outside_checks", { checks: ["your-analytics"], folder });
    const status = await done(call, folder, text(started).match(/\bid ([\w-]{8})\b/)?.[1]);
    assert.match(text(status), /your_data/);
    const r = await call("seo_results", { action: "your_data", folder });
    assert.equal(r.isError, false, text(r));
    const t = text(r);
    assert.match(t, /Search Console \(Last 90 days/);
    assert.match(t, /42 clicks/);
    assert.match(t, /"bicycle repair near me": 42 clicks, shown 900 times, position 3\.1/);
    assert.match(t, /Microsoft Clarity \(last 3 days\): \/: 120 sessions/);
    assert.match(t, /never change the score/);
    assert.ok(t.length < 7000);
  },
);
