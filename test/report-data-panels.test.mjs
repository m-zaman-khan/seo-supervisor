// @ts-check
// The data panels, and the result files in seo-audit/ that fill in what the audit JSON lacks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, tmp } from "./helpers.mjs";
import { panelHtml, panelMd } from "../skills/seo-supervisor/scripts/report/panel.mjs";
import {
  logsPanel,
  brandTrendPanel,
  topSearchesPanel,
  keywordIdeasPanel,
  indexVerdictPanel,
  indexCoveragePanel,
} from "../skills/seo-supervisor/scripts/report/panels/data-search.mjs";
import { schemaInventoryPanel } from "../skills/seo-supervisor/scripts/report/panels/data-site.mjs";
import { connectionPanels } from "../skills/seo-supervisor/scripts/report/panels/connections.mjs";
import { loadSources, fromFile } from "../skills/seo-supervisor/scripts/report/sources.mjs";
import { render } from "../skills/seo-supervisor/scripts/render-report.mjs";

const PANELS = {
  logsPanel,
  brandTrendPanel,
  topSearchesPanel,
  keywordIdeasPanel,
  indexVerdictPanel,
  indexCoveragePanel,
  schemaInventoryPanel,
};
const TABS = ["search-ai", "speed", "links", "site-content", "since"];
const sink = () => JSON.parse(readFileSync(join(ROOT, "test", "golden", "kitchen-sink.json"), "utf8"));
const draw = vm => ({ html: panelHtml(vm), md: panelMd(vm).join("\n") });

test("each data panel renders from the kitchen-sink audit, with a topic tab, on the page and in the Markdown", () => {
  const m = { raw: sink() };
  for (const [name, panel] of Object.entries(PANELS)) {
    const vm = panel(m);
    assert.ok(vm, `${name} drew nothing from kitchen-sink.json`);
    assert.ok(TABS.includes(vm.tab), `${name}'s tab is ${vm.tab}`);
    const { html, md } = draw(vm);
    assert.match(html, /<details class="how /, name);
    assert.match(md, new RegExp(`^## ${vm.title}`), name);
  }
  const text = Object.values(PANELS)
    .map(p => draw(p(m)).md)
    .join("\n");
  for (const want of [
    "claiming to be",
    "Googlebot",
    "chatgpt.com",
    "/old-offers/",
    "−25%",
    "combi boiler cost",
    "boiler service near me",
    "Excluded",
    "Valid",
    "BreadcrumbList",
    "Product",
  ])
    assert.ok(text.includes(want), `missing ${want}`);
});

test("keyword ideas show what people searched for on the site, with the page already about it", () => {
  const vm = keywordIdeasPanel({
    raw: {
      keywordIdeas: {
        almostThere: [],
        gaps: null,
        questions: [],
        siteSearch: [
          { phrase: "opening hours", evidence: { searches: 15, page: "/hours/" } },
          { phrase: "gift cards", evidence: { searches: 1, page: null } },
        ],
      },
    },
  });
  const { md } = draw(vm);
  assert.match(md, /### Searched on your site\n/);
  assert.match(md, /^- opening hours: 15 searches on the site · about it: `\/hours\/`$/m);
  assert.match(md, /^- gift cards: 1 search on the site$/m);
  assert.match(md, /site's own search/);
});

test("a brand split by the owner's brand names says so, on the Search tab line and in the trend", () => {
  const brandSplit = {
    names: ["Acme", "<b>x</b>"],
    branded: { clicks: 35, impressions: 320 },
    nonBranded: { clicks: 40, impressions: 900 },
    previous: {
      from: "2026-05-01",
      to: "2026-07-29",
      branded: { clicks: 10, impressions: 100 },
      nonBranded: { clicks: 100, impressions: 1500 },
    },
  };
  const { md } = draw(brandTrendPanel({ raw: { brandSplit } }));
  const label = "by your brand names (Acme, \\<b\\>x\\</b\\>; SEO Supervisor's own split, not Google's label)";
  assert.ok(md.includes(`Brand searches, ${label}: 10 → 35 clicks`), md);
  assert.match(md, /don't add up to the site's total/);
  assert.doesNotMatch(md, /as Google labels them/);
  const page = render(
    {
      site: { name: "S", url: "https://example.com" },
      run: { date: "2026-11-20" },
      findings: [],
      passed: [],
      brandSplit,
    },
    { dir: tmp(), mdFile: "a.md" },
  );
  assert.ok(page.md.includes(`Brand searches, ${label}: 35 clicks`), "the Search at a glance line");
  assert.ok(page.html.includes("&lt;b&gt;x&lt;/b&gt;") && !page.html.includes("<b>x</b>"));
});

test("Bing's own view: pages in its index over time, the sitemaps it knows and its last crawl of key pages", () => {
  const bing = {
    crawlStats: [
      { date: "2026-06-01", inIndex: 1000, crawled: 300, errors: 2, blocked: 1 },
      { date: "2026-11-24", inIndex: 1240, crawled: 320, errors: 3, blocked: 0 },
    ],
    feeds: [{ url: "https://x.com/sitemap.xml", status: "<b>Success</b>", urls: 1023, lastCrawled: "2026-11-20" }],
    urlInfo: [
      { url: "https://x.com/", httpStatus: 200, discovered: "2023-11-14", lastCrawled: "2026-11-13" },
      { url: "https://x.com/new/", httpStatus: null, discovered: "2026-11-01", lastCrawled: null },
    ],
  };
  const { bingView } = connectionPanels({ raw: { bing } });
  const { html, md } = draw(bingView());
  assert.match(md, /^## Bing's own view/);
  assert.match(md, /Pages in Bing's index: 1,000 on 1 Jun 2026 → 1,240 on 24 Nov 2026 \(\+24%\)/);
  assert.match(md, /On 24 Nov 2026 Bing crawled 320 pages: 3 crawl errors, 0 blocked by robots\.txt\./);
  assert.match(md, /\| `https:\/\/x\.com\/sitemap\.xml` \| \\<b\\>Success\\<\/b\\> \| 1,023 \| 20 Nov 2026 \|/);
  assert.match(md, /\| `https:\/\/x\.com\/new\/` \| not crawled yet \|  \| 1 Nov 2026 \|/);
  assert.ok(!html.includes("<b>Success"));
  assert.match(md, /Information only/);
  assert.equal(connectionPanels({ raw: { bing: { traffic: {} } } }).bingView(), null);
});

test("Bing's own view: daily clicks and impressions from every Bing vertical, the last 28 days against the 28 before", () => {
  const day = i => new Date(Date.parse("2026-10-01") + i * 864e5).toISOString().slice(0, 10);
  const daily = Array.from({ length: 56 }, (_, i) => ({ date: day(i), clicks: i < 28 ? 2 : 3, impressions: 50 }));
  const { md } = draw(connectionPanels({ raw: { bing: { daily: [...daily, { date: "x", clicks: 9 }] } } }).bingView());
  assert.match(
    md,
    /Bing clicks and impressions from 1 Oct 2026 to 25 Nov 2026, across every Bing vertical \(web, chat, news, images, videos and the knowledge panel\): 140 clicks · 2,800 impressions\./,
  );
  assert.match(md, /Last 28 days: 84 clicks, against 56 in the 28 days before \(\+50%\)\./);
  const short = draw(connectionPanels({ raw: { bing: { daily: daily.slice(20) } } }).bingView()).md;
  assert.match(short, /from 21 Oct 2026 to 25 Nov 2026, .*: 100 clicks · 1,800 impressions\./);
  assert.doesNotMatch(short, /Last 28 days/, "under 56 days there's no full 28 days before");
});

test("From your connections: a GA4 property that marks no key events gets a plain line, from google.json too", () => {
  const line = /Google Analytics: this property marks no key events/;
  const { connections } = connectionPanels({ raw: { keyEventNames: [] } });
  assert.match(draw(connections()).md, line);
  assert.match(draw(connections()).md, /Admin → Data display → Events/);
  assert.equal(connectionPanels({ raw: { keyEventNames: ["purchase"] } }).connections(), 0);
  assert.equal(connectionPanels({ raw: { keyEventNames: null } }).connections(), 0, "not read");
  const dir = tmp();
  writeFileSync(
    join(dir, "google.json"),
    JSON.stringify({ source: "google", site: "https://example.com", keyEventNames: [] }),
  );
  const page = render(
    { site: { name: "S", url: "https://example.com" }, findings: [], passed: [] },
    { dir, mdFile: "a.md" },
  );
  assert.match(page.md, line);
});

test("Search clicks, no Analytics visits: the pages google.mjs found, with the cut-off and the other causes named", () => {
  const missingVisits = {
    minClicks: 10,
    count: 12,
    pages: [
      { path: "/lost/", clicks: 40 },
      { path: "/<b>x</b>", clicks: 12 },
      { path: 7, clicks: 3 },
    ],
  };
  const raw = { missingVisits, trafficPeriod: "Last 90 days, 2026-08-24 to 2026-11-21" };
  const { html, md } = draw(connectionPanels({ raw }).analyticsGaps());
  assert.match(md, /^## Search clicks with no Analytics visits/);
  assert.match(md, /12 pages with 10 or more Google Search clicks \(our own line\)/);
  assert.match(md, /last 90 days, 2026-08-24 to 2026-11-21/);
  assert.match(md, /cookies/);
  assert.match(md, /canonical/);
  assert.match(md, /- `\/lost\/` 40 clicks\n- `\/<b>x<\/b>` 12 clicks\n/);
  assert.match(md, /Information only/);
  assert.ok(!html.includes("<b>x</b>"));
  assert.equal(
    connectionPanels({ raw: { missingVisits: { minClicks: 10, count: 0, pages: [] } } }).analyticsGaps(),
    null,
  );
  assert.equal(connectionPanels({ raw: {} }).analyticsGaps(), null);
  const dir = tmp();
  writeFileSync(
    join(dir, "google.json"),
    JSON.stringify({ source: "google", site: "https://example.com", missingVisits }),
  );
  const page = render(
    { site: { name: "S", url: "https://example.com" }, findings: [], passed: [] },
    { dir, mdFile: "a.md" },
  );
  assert.match(page.md, /Search clicks with no Analytics visits/);
});

test("Google vs Bing: pages strong on one engine that the other lists nothing for, each with its own dates", () => {
  const raw = {
    trafficPeriod: "Last 90 days, 2026-08-24 to 2026-11-21",
    traffic: {
      "/pricing/": { clicks: 40, impressions: 900 },
      "/guide/": { clicks: 12, impressions: 300 },
      "/both/": { clicks: 50, impressions: 800 },
      "/few/": { clicks: 9, impressions: 400 },
      "/<b>x</b>": { clicks: 10, impressions: 10 },
    },
    bing: {
      period: { from: "2026-08-20", to: "2026-11-23" },
      traffic: {
        "/both": { clicks: 3, impressions: 40 },
        "/bing-only/": { clicks: 15, impressions: 200 },
        "/guide/": { clicks: 0, impressions: 5 },
      },
    },
  };
  const { engineGaps } = connectionPanels({ raw });
  const { html, md } = draw(engineGaps());
  assert.match(md, /^## Google vs Bing/);
  assert.match(md, /10 or more clicks on one engine \(our own line\)/);
  assert.match(md, /last 90 days, 2026-08-24 to 2026-11-21/);
  assert.match(md, /2026-08-20 to 2026-11-23/);
  const google = md.slice(md.indexOf("### Shown on Google"), md.indexOf("### Shown on Bing"));
  assert.match(google, /- `\/pricing\/` 40 clicks · 900 impressions on Google\n- `\/<b>x<\/b>` 10 clicks/);
  assert.doesNotMatch(
    google,
    /\/both\/|\/guide\/|\/few\//,
    "Bing lists /both (no slash) and /guide/; /few/ is under 10",
  );
  assert.match(md.slice(md.indexOf("### Shown on Bing")), /- `\/bing-only\/` 15 clicks · 200 impressions on Bing/);
  assert.ok(!html.includes("<b>x</b>"));
  assert.equal(connectionPanels({ raw: { traffic: raw.traffic } }).engineGaps(), null, "needs both engines");
});

test("Google vs Bing: searches strong on one engine that the other's top searches don't have, matched whatever the case", () => {
  const raw = {
    trafficPeriod: "Last 90 days",
    queries: [
      { query: "Combi Boiler  Cost", clicks: 40, impressions: 900 },
      { query: "boiler repair <leeds>", clicks: 25, impressions: 600 },
      { query: "rare search", clicks: 9, impressions: 300 },
    ],
    bing: {
      period: { from: "2026-08-20", to: "2026-11-23" },
      queries: [
        { query: "combi boiler cost", clicks: 2, impressions: 50 },
        { query: "emergency plumber leeds", clicks: 12, impressions: 150 },
      ],
    },
  };
  const { html, md } = draw(connectionPanels({ raw }).engineGaps());
  assert.match(md, /Pages and searches with 10 or more clicks on one engine/);
  const google = md.slice(md.indexOf("### Searches on Google"), md.indexOf("### Searches on Bing"));
  assert.match(google, /- boiler repair \\<leeds\\> 25 clicks · 600 impressions on Google/);
  assert.doesNotMatch(
    google,
    /Combi Boiler|rare search/,
    "Bing has it in other case and spacing; 9 clicks is under the line",
  );
  assert.match(
    md.slice(md.indexOf("### Searches on Bing")),
    /- emergency plumber leeds 12 clicks · 150 impressions on Bing/,
  );
  assert.ok(!html.includes("<leeds>"), "escaped");
  assert.ok(!md.includes("### Shown on Google"), "no page lists without page data on both sides");
});

test("the Server logs panel shows Googlebot's crawl waste by kind, with the top patterns and pages it never asked for", () => {
  const top = (pattern, requests) => [{ pattern, requests, example: pattern }];
  const vm = logsPanel({
    raw: {
      logScan: {
        bots: {},
        crawlWaste: {
          requests: 68,
          wasted: 22,
          parameters: { requests: 10, top: top("?color=", 4) },
          redirects: { requests: 9, top: top("/blog/*/*/", 3) },
          notFound: { requests: 7, top: [] },
          soft404: { requests: 3, top: top("/no-results/", 3) },
          neverAsked: { count: 1, paths: ["/contact/"] },
        },
      },
    },
  });
  const { md } = draw(vm);
  assert.match(md, /### Googlebot's crawl/);
  assert.match(md, /22 of Googlebot's 68 requests \(32\.4%\)/);
  assert.match(md, /Known 404 and 410 URLs are listed but not counted/);
  assert.match(md, /our own/);
  assert.match(md, /\| Parameter URLs \| 10 \| `\?color=` 4 \|/);
  assert.match(md, /\| 404 or 410 \(not waste\) \| 7 \|/);
  assert.match(md, /1 of the crawl's indexable pages got no request from Googlebot/);
  assert.equal(logsPanel({ raw: { logScan: { bots: {}, crawlWaste: null } } }), null);
});

test("each data panel is null when its data is missing or empty", () => {
  const empty = {
    logScan: { bots: {}, aiReferrals: {}, googleReferrals: null, repeated404s: [] },
    brandSplit: { branded: { clicks: 1, impressions: 2 }, nonBranded: { clicks: 3, impressions: 4 } },
    queries: [],
    traffic: {},
    keywordIdeas: { almostThere: [], gaps: null, questions: [] },
    inspection: [],
    pages: [{ url: "https://x.com/", schema: [] }],
  };
  for (const [name, panel] of Object.entries(PANELS)) {
    assert.equal(panel({ raw: {} }), null, `${name} with no data`);
    assert.equal(panel({ raw: empty }), null, `${name} with empty data`);
  }
});

test("text from logs, Search Console and the crawl is escaped on the page and in the Markdown", () => {
  const x = "<script>alert(1)</script>";
  const raw = {
    logScan: {
      period: { from: "2026-11-01T00:00:00.000Z", to: "2026-11-14T00:00:00.000Z" },
      bots: { [x]: { vendor: x, group: "search", requests: 9, paths: 2 } },
      aiReferrals: { [x]: { visits: 3, topPages: [{ path: "/" + x, visits: 3 }] } },
      googleReferrals: { visits: 4, topPages: [{ path: "/" + x, visits: 4 }] },
      repeated404s: [{ path: "/" + x, requests: 7, bots: [x] }],
      crawlWaste: { requests: 9, wasted: 3, parameters: { requests: 3, top: [{ pattern: "?" + x, requests: 3 }] } },
    },
    brandSplit: {
      branded: { clicks: 1, impressions: 2 },
      nonBranded: { clicks: 3, impressions: 4 },
      previous: { from: x, to: x, branded: { clicks: 1, impressions: 2 }, nonBranded: { clicks: 3, impressions: 4 } },
    },
    queries: [{ query: x, clicks: 5, impressions: 50, position: 3 }],
    traffic: { ["/" + x]: { clicks: 5, impressions: 50 } },
    keywordIdeas: {
      almostThere: [{ phrase: x, evidence: { impressions: 20, clicks: 0, position: 9, page: "/" + x } }],
      gaps: [],
      questions: [],
    },
    inspection: [
      { url: "https://x.com/" + x, verdict: "PASS", coverageState: x, lastCrawlTime: "2026-11-01T00:00:00Z" },
    ],
    indexCoverage: {
      counts: { pages: 2, indexed: 1, notIndexed: 1, left: 0 },
      reasons: [{ reason: x, count: 1, labels: { fix: 1 }, pages: [{ url: "https://x.com/" + x, why: x }] }],
    },
    pages: [{ url: "https://x.com/" + x, schema: [x], schemaOther: [] }],
  };
  for (const [name, panel] of Object.entries(PANELS)) {
    const { html, md } = draw(panel({ raw }));
    assert.ok(!html.includes("<script>"), `${name} page`);
    assert.ok(html.includes("&lt;script&gt;"), `${name} page shows the text escaped`);
    assert.ok(!/(^|[^\\])<script>/m.test(md.replace(/`[^`\n]*`/g, "")), `${name} Markdown, outside code spans`);
  }
});

// ---------- loadSources ----------
const audit = (more = {}) => ({
  site: { name: "Example", url: "https://www.example.com" },
  run: { date: "2026-11-20" },
  findings: [],
  passed: [],
  ...more,
});
function folder(files, ages = {}) {
  const dir = tmp();
  for (const [name, body] of Object.entries(files)) {
    const f = join(dir, name);
    writeFileSync(f, typeof body === "string" ? body : JSON.stringify(body));
    if (ages[name]) {
      const t = new Date(Date.parse("2026-11-20T12:00:00Z") - ages[name] * 864e5);
      utimesSync(f, t, t);
    }
  }
  return dir;
}
const google = (more = {}) => ({
  source: "google",
  site: "https://example.com",
  period: "Last 90 days, 2026-08-20 to 2026-11-17",
  traffic: { "/": { clicks: 9, impressions: 90 } },
  queries: [{ query: "boiler", clicks: 9, impressions: 90, position: 2 }],
  brandSplit: { branded: { clicks: 1, impressions: 2 }, nonBranded: { clicks: 3, impressions: 4 } },
  inspection: [{ url: "https://example.com/", verdict: "PASS" }],
  ...more,
});

test("loadSources fills what the audit lacks from a same-site file (www or not), dated, and leaves the input alone", () => {
  const raw = audit(),
    dir = folder(
      { "google.json": google(), "log-scan.json": { source: "server-logs", bots: {} } },
      { "google.json": 3 },
    );
  const { raw: out, notShown } = loadSources(raw, dir);
  assert.deepEqual(notShown, []);
  assert.equal(out.queries[0].query, "boiler");
  assert.deepEqual(out.inspection, google().inspection);
  assert.equal(out.trafficPeriod, google().period, "a renamed field");
  assert.equal(out.logScan.source, "server-logs", "a whole file");
  assert.equal(raw.queries, undefined, "the audit object itself isn't changed");
  assert.equal(fromFile(out, "queries").file, "google.json");
  assert.match(
    draw(topSearchesPanel({ raw: out })).md,
    /From Google Search Console \(google\.json, file saved 17 Nov 2026\)/,
    "google.json has no date of its own, so its line says the date is when it was saved",
  );
});

test("loadSources: the audit wins, a panel's fields come from one source, and nothing touches findings or the score", () => {
  const mine = { branded: { clicks: 50, impressions: 60 }, nonBranded: { clicks: 70, impressions: 80 } };
  const raw = audit({
    brandSplit: mine,
    trafficChange: { current: {} },
    findings: [{ id: "F-1", rule: "META-01", severity: "high", category: "Meta", status: "open", title: "t" }],
  });
  const dir = folder({
    "google.json": google({
      trafficChange: { current: { clicks: 1 } },
      byDevice: { MOBILE: { clicks: 1, impressions: 1 } },
      findings: [{ id: "G-1", rule: "CRAWL-02", severity: "blocker" }],
    }),
  });
  const { raw: out } = loadSources(raw, dir);
  assert.deepEqual(out.brandSplit, mine, "the audit's own brand split stays");
  assert.equal(fromFile(out, "brandSplit"), null);
  assert.deepEqual(out.trafficChange, { current: {} });
  assert.equal(out.byDevice, undefined, "the search lines come from the audit, so none of them from the file");
  assert.equal(out.findings.length, 1);
  assert.equal(out.findings[0].id, "F-1");
  assert.ok(out.queries, "a group the audit lacks is still filled");
  const score = r => render(r, { dir }).receipt[0];
  assert.equal(score(raw), render(raw, { dir: tmp() }).receipt[0], "the files never change the score");
});

test("loadSources skips another site's file and a stale one with a note, and is quiet for a missing file", () => {
  const dir = folder(
    {
      "google.json": google({ site: "https://other-site.org" }),
      "log-scan.json": { source: "server-logs", bots: {} },
      "keyword-ideas.json": { almostThere: [] },
    },
    { "log-scan.json": 45, "keyword-ideas.json": 20 },
  );
  const { raw: out, notShown } = loadSources(audit(), dir);
  assert.equal(out.queries, undefined);
  assert.equal(out.logScan, undefined);
  assert.ok(out.keywordIdeas, "20 days older is within the line");
  assert.equal(notShown.length, 2);
  const other = notShown.find(n => /google\.json/.test(n.what)),
    stale = notShown.find(n => /log-scan\.json/.test(n.what));
  assert.match(other.why, /other-site\.org/);
  assert.match(other.why, /www\.example\.com/);
  assert.match(stale.why, /more than 30 days/);
  assert.match(stale.why, /our own/);
  // Missing files: nothing to say (the tool wasn't run).
  assert.deepEqual(loadSources(audit(), tmp()).notShown, []);
  // A stale or other-site file whose data the audit already has stays quiet too: nothing was lost.
  assert.deepEqual(
    loadSources(audit({ logScan: {} }), folder({ "log-scan.json": { bots: {} } }, { "log-scan.json": 45 })).notShown,
    [],
  );
  assert.deepEqual(
    loadSources(audit(), folder({ "keys.json": { site: "https://other-site.org", moz: null } })).notShown,
    [],
    "a file with no data for the gaps",
  );
});

test("loadSources notes a file it can't read, and leaves raw tool output (a crawl) alone", () => {
  const dir = folder({ "google.json": "{ not json", "keys.json": "[1, 2]" });
  mkdirSync(join(dir, "geo-grid.json"));
  const { notShown } = loadSources(audit(), dir);
  assert.deepEqual(notShown.map(n => n.what).sort(), [
    "Google Search Console (google.json)",
    "The local rank grid (geo-grid.json)",
    "Your connected services (keys.json)",
  ]);
  for (const n of notShown) assert.match(n.why, /couldn't be read/);
  const crawl = { tool: "seo-supervisor-crawler", siteOrigin: "https://www.example.com", findings: [] };
  assert.equal(loadSources(crawl, folder({ "google.json": google() })).raw, crawl);
});

test("render() reads the folder's files: a brand split only google.json has reaches the Overview", () => {
  const dir = folder({ "google.json": google() }),
    scored = audit({ passed: [{ rule: "META-01", title: "Titles", category: "Meta" }] });
  const { md } = render(scored, { dir, mdFile: "seo-audit.md" });
  assert.match(String(md), /Brand searches, as Google labels them: 1 clicks/);
  assert.doesNotMatch(String(render(scored, { dir: tmp(), mdFile: "seo-audit.md" }).md), /Brand searches/);
});

test("the pages Google hasn't indexed, grouped by its reason, from google-index.json", () => {
  const dir = tmp(),
    of = (n, label, why) =>
      Array.from({ length: n }, (_, i) => ({
        url: `https://acme.test/${label}-${i}/`,
        label,
        why,
        lastCrawlTime: null,
      }));
  const file = {
    source: "google-index",
    site: "https://acme.test",
    date: "2026-12-17",
    counts: { pages: 1240, shown: 900, checked: 200, indexed: 1050, notIndexed: 50, left: 140 },
    reasons: [
      {
        reason: "Crawled - currently not indexed",
        count: 14,
        labels: { fix: 12, check: 2 },
        pages: [...of(2, "check", "Common."), ...of(12, "fix", "Make it <b>more</b> useful.")],
      },
      { reason: "Page with redirect", count: 1, labels: { expected: 1 }, pages: of(1, "expected", "It redirects.") },
    ],
    pages: {},
  };
  writeFileSync(join(dir, "google-index.json"), JSON.stringify(file));
  const { raw } = loadSources({ site: { url: "https://acme.test" }, run: { date: "2026-12-17" } }, dir);
  const vm = indexCoveragePanel({ raw }),
    { html, md } = draw(vm);
  assert.equal(vm.tab, "search-ai");
  for (const t of [html, md]) {
    assert.match(t, /1,050 of 1,240 pages/);
    assert.match(t, /140 (haven't|haven&#39;t) been asked/);
    assert.match(t, /12 to fix, 2 to check/);
    assert.ok(t.indexOf("Crawled - currently") < t.indexOf("Page with redirect"));
  }
  assert.ok(!html.includes("<b>more</b>"), "escaped");
  assert.ok(md.includes("fix-11"), "the Markdown lists more than the page");
  assert.equal(indexCoveragePanel({ raw: {} }), null);
});
