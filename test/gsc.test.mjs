// gsc-import.mjs: Search Console CSV exports read into traffic, low-CTR and competing-page findings, and the report.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, SKILL, SCRIPTS, node, tmp } from "./helpers.mjs";

const G = join(ROOT, "test", "fixtures", "gsc");
async function importGsc(extra = []) {
  const out = join(tmp(), "gsc.json");
  await node([
    join(SCRIPTS, "gsc-import.mjs"),
    "--pages",
    join(G, "Pages.csv"),
    "--queries",
    join(G, "Queries.csv"),
    "--site-origin",
    "https://example.com",
    "--out",
    out,
    ...extra,
  ]);
  return JSON.parse(readFileSync(out, "utf8"));
}
const byRule = (r, rule) => r.findings.find(f => f.rule === rule);
const paths = f => f.evidence.map(e => new URL(e.url).pathname + new URL(e.url).search);

test("real export quirks parse: a BOM, quoted commas, percent CTRs; paths are keyed without the origin", async () => {
  const r = await importGsc();
  assert.deepEqual(r.traffic["/pricing/"], { clicks: 12, impressions: 3000, ctr: 0.004, position: 4.2 });
  assert.equal(r.traffic["/search?q=a,b"].impressions, 60, "a quoted URL with a comma stays one cell");
  assert.ok(
    Object.keys(r.traffic).every(k => k.startsWith("/")),
    "no origin and no BOM in the keys",
  );
  assert.equal(r.queries[1].query, "pricing, plans");
  assert.equal(r.queries[0].ctr, 0.06);
  assert.equal(r.period, "Last 3 months", "read from the export's Filters.csv");
});

test("low CTR and almost-page-one pages become findings", async () => {
  const r = await importGsc();
  assert.deepEqual(
    paths(byRule(r, "INTENT-03")),
    ["/pricing/"],
    "0.4% at position 4 against a 3.3% median for similar positions",
  );
  assert.deepEqual(paths(byRule(r, "INTENT-04")).sort(), ["/guide/", "/search?q=a,b"]);
  for (const f of r.findings.filter(x => /^INTENT/.test(x.rule)))
    assert.ok(
      f.id && f.title && f.what && f.why && f.fix && f.source === "search-console" && f.category === "Search intent",
      f.rule,
    );
});

test("pages competing for one query are reported only from per-page exports", async () => {
  assert.equal(byRule(await importGsc(), "INTENT-02"), undefined);
  const r = await importGsc(["--page-queries", join(G, "page-queries")]);
  const f = byRule(r, "INTENT-02");
  assert.equal(f.count, 1);
  assert.match(f.evidence[0].detail, /pricing, plans/);
  assert.equal(r.pageQueries["/plans/"][0].query, "pricing, plans");
});

test("the report shows Search Console traffic on a finding about that page", async () => {
  const dir = tmp(),
    data = JSON.parse(readFileSync(join(SKILL, "examples", "sample-audit.json"), "utf8"));
  const f = data.findings.find(x => (x.evidence || []).some(e => e.url && /^https?:/.test(e.url)));
  const path = new URL(f.evidence.find(e => /^https?:/.test(e.url)).url).pathname;
  const row = data.plan.pages.find(r => r.url);
  data.traffic = {
    [path]: { clicks: 1234, impressions: 56789, ctr: 0.0217, position: 6.1 },
    [new URL(row.url, "https://x.invalid").pathname]: { clicks: 77, impressions: 880, ctr: 0.0875, position: 3 },
  };
  data.trafficPeriod = "Last 3 months";
  writeFileSync(join(dir, "a.json"), JSON.stringify(data));
  await node([join(SCRIPTS, "render-report.mjs"), join(dir, "a.json"), "--out", join(dir, "r.html")]);
  const html = readFileSync(join(dir, "r.html"), "utf8");
  assert.match(html, /1,234 clicks · 56,789 impressions \(last 3 months\)/);
  assert.match(
    html,
    /<dt>Search traffic<\/dt><dd>77 clicks · 880 impressions/,
    "plan rows show the traffic of their page",
  );
});

// Real exports in other UI languages, duplicate URL variants, and long-tail overlaps.
import { mkdirSync } from "node:fs";
const run = async (dir, extra = []) => {
  const out = join(dir, "gsc.json");
  await node([join(SCRIPTS, "gsc-import.mjs"), "--pages", join(dir, "Pages.csv"), "--out", out, ...extra]);
  return JSON.parse(readFileSync(out, "utf8"));
};

test("a German export (translated headers, comma decimals, dotted thousands) imports by column position", async () => {
  const dir = tmp();
  writeFileSync(
    join(dir, "Pages.csv"),
    '"Top-Seiten","Klicks","Impressionen","CTR","Position"\nhttps://example.com/a/,500,"10.000","5,1 %","3,1"\n',
  );
  writeFileSync(join(dir, "Filters.csv"), "Filter,Wert\nSuchtyp,Web\nDatum,Letzte 3 Monate\n");
  const r = await run(dir);
  assert.deepEqual(r.traffic["/a/"], { clicks: 500, impressions: 10000, ctr: 0.051, position: 3.1 });
  assert.equal(r.period, "Letzte 3 Monate");
});

test("a file that isn't a Pages export fails with a clear message instead of importing zeros", async () => {
  const dir = tmp();
  writeFileSync(
    join(dir, "Pages.csv"),
    "Top queries,Clicks,Impressions,CTR,Position\nsecurity tools,300,5000,6%,2.5\n",
  );
  await assert.rejects(run(dir), e => /isn't a Search Console Pages export/.test(e.stderr));
  writeFileSync(
    join(dir, "Pages.csv"),
    "Top pages;Clicks;Impressions;CTR;Position\nhttps://example.com/;500;10000;5%;3.1\n",
  );
  await assert.rejects(run(dir), e => /isn't a Search Console Pages export/.test(e.stderr));
});

test("URL variants that map to one path add up instead of overwriting each other", async () => {
  const dir = tmp();
  writeFileSync(
    join(dir, "Pages.csv"),
    "Top pages,Clicks,Impressions,CTR,Position\nhttps://www.example.com/p/,900,9000,10%,2\nhttp://example.com/p/,5,1000,0.5%,12\n",
  );
  const t = (await run(dir, ["--site-origin", "https://example.com"])).traffic["/p/"];
  assert.equal(t.clicks, 905);
  assert.equal(t.impressions, 10000);
  assert.equal(t.position, 3);
});

test("pages sharing only long-tail or home-page queries aren't reported as competing", async () => {
  const dir = tmp();
  writeFileSync(
    join(dir, "Pages.csv"),
    "Top pages,Clicks,Impressions,CTR,Position\nhttps://example.com/a/,1,100,1%,9\n",
  );
  const pq = (name, page, rows) => {
    mkdirSync(join(dir, "pq", name), { recursive: true });
    writeFileSync(join(dir, "pq", name, "Queries.csv"), "Top queries,Clicks,Impressions,CTR,Position\n" + rows);
    writeFileSync(join(dir, "pq", name, "Filters.csv"), `Filter,Value\nPage,${page}\n`);
  };
  pq("a", "https://example.com/a/", "rare tail query,0,1,0%,40\nbrand,5,400,1.2%,1\n");
  pq("b", "https://example.com/b/", "rare tail query,0,2,0%,38\n");
  pq("home", "https://example.com/", "brand,90,4000,2.2%,1\n");
  const r = await run(dir, ["--page-queries", join(dir, "pq")]);
  assert.equal(
    r.findings.find(f => f.rule === "INTENT-02"),
    undefined,
  );
});

test("competing pages leave out brand searches, language versions, double listings and pages past position 20", async () => {
  const { gscFindings } = await import("../skills/seo-supervisor/scripts/gsc-import.mjs");
  const Q = (query, impressions, position) => ({ query, clicks: 1, impressions, ctr: 0.01, position });
  const pageQueries = {
    "/a/": [Q("widgets", 300, 6), Q("Acme widgets", 300, 5), Q("red widgets", 300, 1.2), Q("green widgets", 300, 6)],
    "/b/": [Q("widgets", 200, 8), Q("acme widgets", 200, 7), Q("red widgets", 200, 1.8)],
    "/c/": [Q("green widgets", 200, 25)],
    "/en/blue/": [Q("blue widgets", 300, 4)],
    "/de/blue/": [Q("blue widgets", 250, 5)],
    "/blue-guide/": [Q("blue widgets", 100, 9)],
  };
  const crawl = {
    pages: [
      {
        url: "http://localhost:3000/en/blue/",
        hreflang: [
          { lang: "en", href: "https://example.com/en/blue/" },
          { lang: "de", href: "https://example.com/de/blue" },
        ],
      },
    ],
  };
  const urls = Object.fromEntries(Object.keys(pageQueries).map(p => [p, "https://example.com" + p]));
  const f = gscFindings({}, pageQueries, urls, crawl, [], "Acme|example").find(x => x.check === "query-competition");
  assert.deepEqual(
    f.evidence.map(e => e.detail),
    [
      "“widgets”: /a/ (300 impressions, position 6) · /b/ (200 impressions, position 8)",
      "“blue widgets”: /en/blue/ (300 impressions, position 4) · /blue-guide/ (100 impressions, position 9)",
    ],
  );
  assert.match(f.why, /our own cut-offs/);
});

test("gsc-import --brand leaves the brand's searches out of competing pages", async () => {
  const dir = tmp();
  writeFileSync(
    join(dir, "Pages.csv"),
    "Top pages,Clicks,Impressions,CTR,Position\nhttps://example.com/a/,1,100,1%,9\n",
  );
  for (const [name, imp] of [
    ["a", 300],
    ["b", 200],
  ]) {
    mkdirSync(join(dir, "pq", name), { recursive: true });
    writeFileSync(
      join(dir, "pq", name, "Queries.csv"),
      `Top queries,Clicks,Impressions,CTR,Position\nwidgetco prices,1,${imp},1%,6\n`,
    );
    writeFileSync(join(dir, "pq", name, "Filters.csv"), `Filter,Value\nPage,https://example.com/${name}/\n`);
  }
  const competing = async extra =>
    (await run(dir, ["--page-queries", join(dir, "pq"), ...extra])).findings.some(f => f.check === "query-competition");
  assert.equal(await competing([]), true);
  assert.equal(await competing(["--brand", "WidgetCo"]), false);
});

test("site search, sort and filter URLs that show in Google Search are flagged; paging and other parameters aren't", async () => {
  const { gscFindings } = await import("../skills/seo-supervisor/scripts/gsc-import.mjs");
  const M = (clicks, impressions) => ({ clicks, impressions, ctr: 0, position: 9 });
  const t = {
    "/search?q=shoes": M(1, 60),
    "/shop/?orderby=price": M(0, 300),
    "/shop/?filter_color=red&utm_source=news": M(2, 120),
    "/?s=widgets": M(0, 40),
    "/shop/?page=2": M(5, 500),
    "/product?id=7": M(9, 900),
    "/shop/": M(30, 3000),
  };
  const u = Object.fromEntries(Object.keys(t).map(p => [p, "https://example.com" + p]));
  const f = gscFindings(t, {}, u).find(x => x.check === "filter-url-in-search");
  assert.deepEqual(f.evidence, [
    { url: "https://example.com/shop/?orderby=price", detail: "sort order: orderby · 300 impressions, 0 clicks" },
    {
      url: "https://example.com/shop/?filter_color=red&utm_source=news",
      detail: "filter: filter_color · 120 impressions, 2 clicks",
    },
    { url: "https://example.com/search?q=shoes", detail: "site search: q · 60 impressions, 1 click" },
    { url: "https://example.com/?s=widgets", detail: "site search: s · 40 impressions, 0 clicks" },
  ]);
  assert.deepEqual([f.rule, f.severity, f.category], ["CRAWL-10", "low", "Crawling & indexing"]);
  assert.match(f.why, /our own list/);
  assert.match(f.why, /inferred/);
});

// ---------- pages with clicks against the crawl ----------
const T = (clicks, impressions = clicks * 20 + 5) => ({ clicks, impressions, ctr: 0.05, position: 5 });
const trafficOf = paths => Object.fromEntries(paths.map(([p, c]) => [p, T(c)]));
const L = "http://localhost:3000";
const crawlOf = (extra = {}) => ({
  stats: { capped: false },
  options: { includeQuery: false },
  pages: [{ url: L + "/live/", status: 200 }],
  errors: [
    { url: L + "/gone", status: 404 },
    { url: L + "/removed/", status: 410 },
    { url: L + "/broken/", status: 503 },
    { url: L + "/quiet/", status: 404 },
  ],
  redirects: [{ from: L + "/moved/", to: L + "/live/", status: 301 }],
  ...extra,
});
const traffic = trafficOf([
  ["/live", 90],
  ["/gone/", 50],
  ["/removed/", 7],
  ["/broken/", 3],
  ["/quiet/", 0],
  ["/moved/", 30],
  ["/orphan/", 12],
  ["/cheap-pills/", 0],
  ["/guide.pdf", 40],
  ["/search?q=x", 5],
]);
const urls = Object.fromEntries(Object.keys(traffic).map(p => [p, "https://example.com" + p]));

test("pages with search clicks that now answer 404, 410 or 5xx are dead; ones that show in search the crawl never met are unreached", async () => {
  const { gscFindings } = await import("../skills/seo-supervisor/scripts/gsc-import.mjs");
  const notes = [],
    f = Object.fromEntries(gscFindings(traffic, {}, urls, crawlOf(), notes).map(x => [x.check, x]));
  assert.deepEqual(
    f["search-page-dead"].evidence.map(e => [new URL(e.url).pathname, e.detail]),
    [
      ["/gone/", "answers 404 · 50 clicks in Search Console"],
      ["/removed/", "answers 410 · 7 clicks in Search Console"],
      ["/broken/", "answers 503 · 3 clicks in Search Console"],
    ],
    "by clicks; the trailing slash is loose; no clicks, no finding",
  );
  assert.deepEqual(
    [f["search-page-dead"].rule, f["search-page-dead"].severity, f["search-page-dead"].category],
    ["URL-07", "high", "URLs & canonicals"],
  );
  assert.deepEqual(
    f["search-page-unreached"].evidence.map(e => [new URL(e.url).pathname, e.detail]),
    [
      ["/orphan/", "12 clicks in Search Console"],
      ["/cheap-pills/", "5 impressions, no clicks, in Search Console"],
    ],
    "impressions alone count; a redirect the crawl met is reached; files and ?query pages aren't crawled",
  );
  const u = f["search-page-unreached"];
  assert.deepEqual([u.rule, u.severity], ["LINK-02", "medium"]);
  assert.match(u.why, /injected/);
  assert.match(u.why, /our own check/);
  assert.match(u.fix, /site:/);
  assert.match(u.fix, /URL Inspection/);
  assert.match(u.fix, /Don't link a page you don't recognise/);
  assert.deepEqual(notes, []);
});

test("a dead page with search clicks names a suggested new URL from the crawl's live, indexable pages", async () => {
  const { gscFindings } = await import("../skills/seo-supervisor/scripts/gsc-import.mjs");
  const crawl = crawlOf({
    siteOrigin: "https://example.com",
    pages: [
      { url: L + "/live/", status: 200 },
      { url: L + "/guides/boiler-repair/", status: 200, title: "Boiler repair guide" },
      { url: L + "/removed-guide/", status: 200, noindex: true, title: "Removed" },
    ],
    errors: [
      { url: L + "/gone", status: 404 },
      { url: L + "/removed/", status: 410 },
      { url: L + "/boiler-repair-tips/", status: 404 },
    ],
  });
  const dead = gscFindings(
    trafficOf([
      ["/gone/", 4],
      ["/boiler-repair-tips/", 9],
      ["/removed/", 2],
    ]),
    {},
    {},
    crawl,
  ).find(x => x.check === "search-page-dead");
  assert.deepEqual(
    dead.evidence.map(e => [new URL(e.url, "https://example.com").pathname, e.detail]),
    [
      [
        "/boiler-repair-tips/",
        "answers 404 · 9 clicks in Search Console · suggested: https://example.com/guides/boiler-repair/",
      ],
      ["/gone/", "answers 404 · 4 clicks in Search Console"],
      ["/removed/", "answers 410 · 2 clicks in Search Console"],
    ],
    "a noindex page isn't suggested",
  );
  assert.match(dead.fix, /suggested.*our own guess/);
});

test("under a crawl capped at --max or kept to one section, unreached pages are a note, not a finding", async () => {
  const { gscFindings } = await import("../skills/seo-supervisor/scripts/gsc-import.mjs");
  for (const [crawl, why] of [
    [crawlOf({ stats: { capped: true } }), /stopped at --max/],
    [crawlOf({ section: { include: ["/blog/"], exclude: [] } }), /one section/],
  ]) {
    const notes = [],
      checks = gscFindings(traffic, {}, urls, crawl, notes).map(x => x.check);
    assert.ok(checks.includes("search-page-dead"));
    assert.ok(!checks.includes("search-page-unreached"));
    assert.ok(
      notes.some(n => /2 page\(s\) that show in Google Search/.test(n) && why.test(n)),
      notes.join("\n"),
    );
  }
  assert.deepEqual(
    gscFindings(traffic, {}, urls, { pages: [] }, []).filter(x => /search-page/.test(x.check)),
    [],
    "an empty crawl judges nothing",
  );
});

test("a crawled page whose canonical names another URL but that shows in Search Console under its own is flagged", async () => {
  const { gscFindings } = await import("../skills/seo-supervisor/scripts/gsc-import.mjs");
  const crawl = crawlOf({
    pages: [
      { url: L + "/dup/", status: 200, canonical: "https://example.com/main/" },
      { url: L + "/live/", status: 200, canonical: "https://example.com/live" },
      { url: L + "/quiet-dup/", status: 200, canonical: "https://example.com/main/" },
      { url: L + "/hidden/", status: 200, noindex: true, canonical: "https://example.com/main/" },
      { url: L + "/plain/", status: 200, canonical: null },
    ],
  });
  const t = {
    "/dup/": { clicks: 0, impressions: 120, ctr: 0, position: 9 },
    "/quiet-dup/": { clicks: 0, impressions: 12, ctr: 0, position: 31 },
    "/live/": T(9),
    "/hidden/": T(1),
    "/plain/": T(2),
  };
  const f = gscFindings(t, {}, { "/dup/": "https://example.com/dup/" }, crawl, []).find(
    x => x.check === "canonical-ignored",
  );
  assert.deepEqual(
    f.evidence,
    [
      {
        url: "https://example.com/dup/",
        detail: "canonical names https://example.com/main/ · 120 impressions in Search Console under this URL",
      },
    ],
    "the same path on another host or with a slash isn't another URL; a noindex page is left to its own finding; 12 impressions is under the floor",
  );
  assert.deepEqual([f.rule, f.severity, f.category], ["URL-04", "low", "URLs & canonicals"]);
  assert.match(f.why, /our own reading/);
  assert.match(f.fix, /URL Inspection/);
});

test("a noindex page that still gets search clicks needs a decision, with its clicks", async () => {
  const { gscFindings } = await import("../skills/seo-supervisor/scripts/gsc-import.mjs");
  const crawl = crawlOf({
    pages: [
      { url: L + "/old-offer/", status: 200, noindex: true },
      { url: L + "/thanks/", status: 200, noindex: true },
      { url: L + "/cart/", status: 200, noindex: true },
      { url: L + "/live/", status: 200 },
    ],
  });
  const t = { "/old-offer/": T(40), "/thanks/": T(3), "/cart/": T(0), "/live/": T(9) };
  const u = Object.fromEntries(Object.keys(t).map(p => [p, "https://example.com" + p]));
  const f = gscFindings(t, {}, u, crawl, []).find(x => x.check === "search-page-noindex");
  assert.deepEqual(
    f.evidence,
    [
      { url: "https://example.com/old-offer/", detail: "noindex · 40 clicks in Search Console" },
      { url: "https://example.com/thanks/", detail: "noindex · 3 clicks in Search Console" },
    ],
    "most clicks first; impressions alone aren't enough",
  );
  assert.deepEqual(
    [f.rule, f.severity, f.status, f.category],
    ["CRAWL-02", "needs-decision", "needs-decision", "Crawling & indexing"],
  );
  const ignored = crawlOf({ ...crawl, options: { ignoreNoindex: true } });
  assert.ok(
    !gscFindings(t, {}, u, ignored, []).some(x => x.check === "search-page-noindex"),
    "a crawl run with --ignore-noindex treats the noindex as intended",
  );
});

test("gsc-import --crawl matches the export's pages with the crawl", async () => {
  const dir = tmp();
  writeFileSync(
    join(dir, "Pages.csv"),
    "Top pages,Clicks,Impressions,CTR,Position\nhttps://example.com/gone/,50,800,6%,3\nhttps://example.com/live/,9,100,9%,2\n",
  );
  writeFileSync(join(dir, "crawl.json"), JSON.stringify(crawlOf()));
  const r = await run(dir, ["--crawl", join(dir, "crawl.json")]);
  assert.deepEqual(
    r.findings.filter(f => /search-page/.test(f.check)).map(f => [f.check, f.count]),
    [["search-page-dead", 1]],
  );
});

test("a crawl of another host than Search Console's says its dead and unreached pages may be the copy's", async () => {
  const { gscFindings } = await import("../skills/seo-supervisor/scripts/gsc-import.mjs");
  const notes = [];
  gscFindings(traffic, {}, urls, crawlOf({ startUrl: L + "/" }), notes);
  assert.ok(
    notes.some(n => /localhost:3000, not example\.com/.test(n) && /Crawl the live site/.test(n)),
    notes.join("\n"),
  );
  const live = [];
  gscFindings(traffic, {}, urls, crawlOf({ startUrl: "https://www.example.com/" }), live);
  assert.ok(!live.some(n => /not example\.com/.test(n)), live.join("\n"));
});
