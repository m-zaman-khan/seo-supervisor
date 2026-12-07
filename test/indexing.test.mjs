import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { serve } from "./serve.mjs";
import { SCRIPTS, node, tmp } from "./helpers.mjs";
import {
  findSitemaps,
  checkSitemapFiles,
  checkSitemapEntries,
} from "../skills/seo-supervisor/scripts/checks/sitemap.mjs";
import { checkRobots, aiRobotRules } from "../skills/seo-supervisor/scripts/checks/robots.mjs";
import { CHECKS } from "../skills/seo-supervisor/scripts/crawl/catalog.mjs";
import { probeSite } from "../skills/seo-supervisor/scripts/checks/probes.mjs";
import { render } from "../skills/seo-supervisor/scripts/render-report.mjs";
import { deployCheck } from "../skills/seo-supervisor/scripts/deploy-check.mjs";

const O = "https://site.example";
// A finding store like lib/findings.mjs's, for calling one check module directly.
const store = () => {
  const findings = new Map(),
    notes = [],
    evaluated = new Set();
  return {
    findings,
    notes,
    evaluated,
    evalRules: (...r) => r.forEach(x => evaluated.add(x)),
    add: (k, url, detail) => {
      const f = findings.get(k) || findings.set(k, { count: 0, evidence: [] }).get(k);
      f.count++;
      f.evidence.push(detail == null ? { url } : { url, detail });
    },
  };
};
const sitemaps = (files, { listed = true, urls = [O + "/sitemap.xml"] } = {}) => {
  const s = store();
  const fetchSitemap = async u => (files[u] != null ? { status: 200, body: files[u] } : { status: 404 });
  return findSitemaps(urls, listed, { startOrigin: O, notes: s.notes, fetchSitemap, toCrawl: u => u }).then(sm => ({
    sm,
    ...s,
  }));
};

test("a sitemap with 32 KB of spaces after <loc> or <lastmod>, and no closing tag, is read at once", async () => {
  const sp = " ".repeat(32 * 1024);
  for (const body of [
    `<urlset><url><loc>${sp}</url></urlset>`,
    `<urlset><url><loc>${O}/a/</loc><lastmod>${sp}</url></urlset>`,
    `<sitemapindex><sitemap><loc>${sp}</sitemap></sitemapindex>`,
  ]) {
    const t = performance.now();
    await sitemaps({ [O + "/sitemap.xml"]: body });
    assert.ok(performance.now() - t < 1000, `${Math.round(performance.now() - t)} ms for ${body.slice(0, 30)}`);
  }
  // Spaces around a value are trimmed too.
  const { sm } = await sitemaps({
    [O + "/sitemap.xml"]: `<urlset><url><loc>\n  ${O}/a/  \n</loc><lastmod> 2026-11-01 </lastmod></url></urlset>`,
  });
  assert.deepEqual(
    sm.entries.map(e => [e.loc, e.lastmod]),
    [[O + "/a/", "2026-11-01"]],
  );
});

const robotsOf = txt => {
  const s = store();
  const r = checkRobots({ status: 200, body: txt, chain: [] }, { add: s.add, evalRules: s.evalRules, startOrigin: O });
  return { ...r, ...s };
};
test("robots.txt is judged by Googlebot's most specific group, not only User-agent: *", () => {
  // Googlebot's own group blocks the site, which reading only * would miss.
  const own = robotsOf("User-agent: *\nAllow: /\n\nUser-agent: Googlebot\nDisallow: /\n");
  assert.ok(own.findings.has("robots-blocks-all"));
  assert.match(own.findings.get("robots-blocks-all").evidence[0].detail, /Googlebot/);
  // * blocks everything, but Googlebot's own group lets it in: Google crawls, so no blocker for Google.
  const star = robotsOf("User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nAllow: /\n");
  assert.ok(!star.findings.has("robots-blocks-all"));
  // Googlebot without a group of its own follows *; the two are never combined.
  assert.ok(
    robotsOf("User-agent: *\nDisallow: /\n\nUser-agent: Bingbot\nAllow: /\n").findings.has("robots-blocks-all"),
  );
});

test("robots.txt lines crawlers skip or misread are flagged with their line numbers", () => {
  const r = robotsOf(
    [
      "Disallow: /tmp/",
      "User-agent: *",
      "Dissalow: /cart/",
      "Disalow /checkout/",
      "Blah: /x",
      "Crawl-delay: 5",
      "Host: site.example",
      "Clean-param: ref /",
      "Content-Signal: search=yes",
      "Allow: / # a comment: with a colon",
      "Noindex: /private/",
      "Sitemap: /sitemap.xml",
      "Sitemap: https://site.example/sitemap.xml",
      "No colon here at all",
    ].join("\r\n"),
  );
  const details = id => r.findings.get(id)?.evidence.map(e => e.detail);
  assert.deepEqual(details("robots-line-ignored"), [
    'line 1: "Disallow: /tmp/" comes before any User-agent line, so it belongs to no group',
    'line 3: "Dissalow: /cart/" has an unknown field: Google reads it, but other crawlers that follow RFC 9309 skip it',
    'line 4: "Disalow /checkout/" has no colon: Google reads it, but other crawlers that follow RFC 9309 skip it',
    'line 5: "Blah: /x" has an unknown field, so crawlers skip it',
    'line 14: "No colon here at all" has no colon, so crawlers skip it',
  ]);
  assert.deepEqual(details("robots-noindex"), ['line 11: "Noindex: /private/"']);
  assert.deepEqual(details("robots-sitemap-relative"), ['line 12: "Sitemap: /sitemap.xml"']);
  assert.ok(!r.findings.has("robots-too-big"));
  // 14 bytes a line: Google's 512,000 bytes end 6 bytes into line 36,572.
  const big = robotsOf("User-agent: *\n" + "Disallow: /x/\n".repeat(40000));
  assert.deepEqual(
    big.findings.get("robots-too-big").evidence.map(e => e.detail),
    ["547 KiB: Google stops reading partway through line 36572"],
  );
  assert.equal(robotsOf("User-agent: *\nAllow: /\nSitemap: https://site.example/sitemap.xml\n").findings.size, 0);
  for (const [id, rule, severity] of [
    ["robots-line-ignored", "MAP-05", "low"],
    ["robots-too-big", "MAP-05", "medium"],
    ["robots-sitemap-relative", "MAP-01", "low"],
    ["robots-noindex", "CRAWL-02", "medium"],
  ])
    assert.deepEqual(CHECKS[id]?.slice(0, 2), [rule, severity], id);
});

test("Googlebot's rules are read as Google's parser reads them: forgiven misspellings, a missing colon, field names by their start", () => {
  for (const txt of [
    "User-agent: *\nDisalow: /\n",
    "User-agent *\nDisallow /\n",
    "User-agent: *\nDisallowed: /\n",
    "User agent: Googlebot\nDissallow: /\n\nUser-agent: *\nAllow: /\n",
  ]) {
    const r = robotsOf(txt);
    assert.ok(r.findings.has("robots-blocks-all"), txt);
    assert.match(r.findings.get("robots-line-ignored").evidence[0].detail, /Google reads it, but other crawlers/, txt);
  }
  // Other crawlers keep the standard's reading.
  const gpt = robotsOf("User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nDisalow: /\n");
  assert.ok(!gpt.findings.has("ai-bots-blocked") && !gpt.findings.has("robots-blocks-all"));
  // Google takes whitespace for the colon only when a key and one value are left.
  const three = robotsOf("User-agent: *\nDisallow / for now\n");
  assert.ok(!three.findings.has("robots-blocks-all"));
  assert.match(three.findings.get("robots-line-ignored").evidence[0].detail, /has no colon, so crawlers skip it$/);
});

const fakeSite = routes => async url => {
  const r = routes[new URL(url).pathname];
  return new Response(r ? r[1] : "", { status: r ? r[0] : 404, headers: { "content-type": "text/plain" } });
};
const deploy = robots =>
  deployCheck("http://site.test", {
    fetchFn: fakeSite({
      "/": [200, `<html><head><link rel="canonical" href="http://site.test/"></head></html>`],
      "/robots.txt": [200, robots],
    }),
  }).then(r => r.checks.find(c => c.id === "robots"));
test("deploy-check reads robots.txt as Googlebot does", async () => {
  assert.equal(
    (await deploy("User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nAllow: /\n")).state,
    "warning",
    "Googlebot's own group lets it in: not a blocker",
  );
  assert.equal((await deploy("User-agent: *\nAllow: /\n\nUser-agent: googlebot/2.1\nDisallow: /\n")).state, "blocker");
  assert.equal((await deploy("User-agent: *\nDisallow: /\n")).state, "blocker");
  assert.equal((await deploy("User-agent: *\nDisallow: /private\n")).state, "ok");
  assert.equal((await deploy("User-agent: *\nDisalow: /\n")).state, "blocker", "Google reads Disalow as Disallow");
});

// The file and entry checks on sitemaps read by findSitemaps, as the crawler runs them.
async function sitemapRun(files, opts) {
  const r = await sitemaps(files, opts),
    smUrls = opts?.urls || [O + "/sitemap.xml"];
  checkSitemapFiles(r.sm, smUrls, { add: r.add, findings: r.findings });
  checkSitemapEntries(r.sm, smUrls[0], {
    add: r.add,
    notes: r.notes,
    evalRules: r.evalRules,
    expectOrigin: O,
    startOrigin: O,
    toCrawl: u => u,
    inSection: () => true,
    crawler: { seen: new Set(), queue: [] },
  });
  return r;
}
const urlset = (...locs) =>
  `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locs.map(l => `<url><loc>${l}</loc></url>`).join("")}</urlset>`;

test("a <loc> that isn't a full URL, and a sitemap with no URLs, each get a finding", async () => {
  const bad = await sitemapRun({ [O + "/sitemap.xml"]: urlset(O + "/a/", "/b/", "c.html", "ftp://site.example/d") });
  assert.deepEqual(bad.findings.get("sitemap-url-invalid")?.evidence, [
    { url: O + "/sitemap.xml", detail: "/b/" },
    { url: O + "/sitemap.xml", detail: "c.html" },
    { url: O + "/sitemap.xml", detail: "ftp://site.example/d" },
  ]);
  assert.equal(CHECKS["sitemap-url-invalid"][0], "MAP-02");
  for (const body of [
    urlset(),
    "",
    `<?xml version="1.0"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></sitemapindex>`,
  ]) {
    const r = await sitemapRun({ [O + "/sitemap.xml"]: body });
    assert.deepEqual(r.findings.get("sitemap-empty")?.evidence, [{ url: O + "/sitemap.xml" }], JSON.stringify(body));
    assert.ok(!r.findings.has("sitemap-missing"), "an empty sitemap is there, just empty");
  }
  // One empty file next to a full one is flagged too.
  const two = await sitemapRun(
    { [O + "/a.xml"]: urlset(O + "/a/"), [O + "/b.xml"]: urlset() },
    { urls: [O + "/a.xml", O + "/b.xml"] },
  );
  assert.deepEqual(two.findings.get("sitemap-empty")?.evidence, [{ url: O + "/b.xml" }]);
});

test("robots-missing is low; a declared sitemap that's broken still gets the usual paths tried; lastmod is flagged at 90% the same", async () => {
  assert.equal(CHECKS["robots-missing"][1], "low");
  // robots.txt names a sitemap that answers 404; the real one is at /sitemap_index.xml.
  const r = await sitemapRun(
    { [O + "/sitemap_index.xml"]: urlset(O + "/a/", O + "/b/") },
    { urls: [O + "/old-sitemap.xml"] },
  );
  assert.deepEqual(
    r.sm.entries.map(e => e.loc),
    [O + "/a/", O + "/b/"],
  );
  assert.ok(!r.findings.has("sitemap-missing"));
  assert.deepEqual(r.findings.get("sitemap-unreachable")?.evidence, [
    { url: O + "/old-sitemap.xml", detail: "status 404" },
  ]);
  // Nothing anywhere: sitemap-missing, not sitemap-unreachable as well.
  const none = await sitemapRun({}, { urls: [O + "/old-sitemap.xml"] });
  assert.ok(none.findings.has("sitemap-missing") && !none.findings.has("sitemap-unreachable"));
  // A guessed /sitemap.xml that 404s isn't a broken declared sitemap.
  const guessed = await sitemapRun({ [O + "/sitemap_index.xml"]: urlset(O + "/a/") }, { listed: false });
  assert.ok(!guessed.findings.has("sitemap-unreachable"));
  // lastmod: 9 of 10 entries share a day.
  const dated = n =>
    `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${Array.from({ length: n }, (_, i) => `<url><loc>${O}/p${i}/</loc><lastmod>${i ? "2026-11-01" : "2026-03-04"}</lastmod></url>`).join("")}</urlset>`;
  assert.match(
    (await sitemapRun({ [O + "/sitemap.xml"]: dated(10) })).findings.get("sitemap-lastmod-same")?.evidence[0].detail ||
      "",
    /^9 of 10 entries: 2026-11-01/,
  );
  assert.ok(
    !(await sitemapRun({ [O + "/sitemap.xml"]: dated(5) })).findings.has("sitemap-lastmod-same"),
    "4 of 5 is 80%",
  );
});

test("image and video sitemap tags Google has retired get a note", async () => {
  const body = `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1"><url><loc>${O}/a/</loc><image:image><image:loc>${O}/a.jpg</image:loc><image:caption>A</image:caption><image:title>T</image:title></image:image><video:video><video:thumbnail_loc>${O}/t.jpg</video:thumbnail_loc><video:title>V</video:title><video:description>D</video:description><video:player_loc autoplay="ap=1">${O}/p</video:player_loc><video:category>C</video:category></video:video></url></urlset>`;
  const r = await sitemapRun({ [O + "/sitemap.xml"]: body });
  const note = r.notes.find(n => /retired|removed/.test(n));
  assert.ok(note, r.notes.join("\n"));
  for (const t of ["<image:caption>", "<image:title>", "<video:category>", "autoplay"]) assert.ok(note.includes(t), t);
  assert.ok(!note.includes("<image:loc>"));
  assert.ok(!(await sitemapRun({ [O + "/sitemap.xml"]: urlset(O + "/a/") })).notes.some(n => /retired/.test(n)));
});

// Pages ({ "/path/": html }) served from a temp folder and crawled as O (--site-origin), as crawl-scope.test.mjs does.
const COPY =
  "Our engineers fix leaks, radiators and hot water faults across the city every day of the week, with a clear written estimate before any work starts. ".repeat(
    2,
  );
const page = (title, body = "", head = "") =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>${head}</head><body><main><h1>${title}</h1><p>${COPY}</p>${body}</main></body></html>`;
async function crawlSite(pages, { robots = "User-agent: *\nAllow: /\n", args = [], start = "/", ...serveOpts } = {}) {
  const dir = tmp(),
    out = join(tmp(), "crawl.json");
  for (const [p, html] of Object.entries(pages)) {
    mkdirSync(join(dir, p), { recursive: true });
    writeFileSync(join(dir, p, "index.html"), html);
  }
  if (robots != null) writeFileSync(join(dir, "robots.txt"), robots);
  const site = await serve(dir, serveOpts);
  try {
    await node([join(SCRIPTS, "seo-crawl.mjs"), "--url", site.url + start, "--site-origin", O, "--out", out, ...args]);
  } finally {
    await site.close();
  }
  return JSON.parse(readFileSync(out, "utf8"));
}
const findingOf = (r, check) => r.findings.find(f => f.check === check);
const pathsOf = (r, check) => (findingOf(r, check)?.evidence || []).map(e => new URL(e.url).pathname).sort();
const smFile = (...paths) => ({ type: "application/xml", body: Buffer.from(urlset(...paths.map(p => O + p))) });
let mappedRun;
const mapped = () =>
  (mappedRun ||= crawlSite(
    {
      "/": page(
        "Boiler repairs in Leeds",
        `<a href="/a/">A</a> <a href="/b/">B</a> <a href="/gone/">Old offer</a> <a href="${O}/linked/">Linked by full URL</a> <a href="/guide/">Guide</a>`,
      ),
      "/guide/": page("How to fix a 404 error page on your site"),
      "/a/": page("Boiler servicing", "", `<link rel="canonical" href="${O}/b/">`),
      "/b/": page("Boiler servicing in Leeds", "", `<link rel="canonical" href="${O}/b/">`),
      "/gone/": page("Page not found"),
      "/linked/": page("Radiator repairs"),
    },
    {
      robots: `User-agent: *\nAllow: /\nSitemap: ${O}/sitemap.xml\n`,
      files: { "/sitemap.xml": smFile("/", "/a/", "/b/") },
    },
  ));

test("a sitemap URL whose page is canonical to another URL is sitemap-noncanonical", async () => {
  const r = await mapped();
  assert.deepEqual(pathsOf(r, "sitemap-noncanonical"), ["/a/"]);
  assert.match(findingOf(r, "sitemap-noncanonical").evidence[0].detail, /canonical → https:\/\/site\.example\/b\//);
});

test("sitemap-url-disallowed matches a sitemap URL's path and query, as Google does", async () => {
  const r = await crawlSite(
    { "/": page("Boiler repairs in Leeds"), "/list/": page("Price list") },
    {
      robots: `User-agent: *\nDisallow: /*?print\nSitemap: ${O}/sitemap.xml\n`,
      files: { "/sitemap.xml": smFile("/", "/list/", "/list/?print=1") },
      args: ["--include-query"],
    },
  );
  assert.deepEqual(
    findingOf(r, "sitemap-url-disallowed")?.evidence.map(e => e.url),
    [`${O}/list/?print=1`],
  );
});

test("a small, well-linked site without a sitemap gets the low sitemap-missing-small; a big, capped or deep one keeps sitemap-missing", async () => {
  const pages = {
    "/": page("Boiler repairs in Leeds", '<a href="/about/">About</a>'),
    "/about/": page("About our engineers"),
  };
  const small = await crawlSite(pages, { robots: null });
  assert.equal(findingOf(small, "sitemap-missing-small")?.severity, "low");
  assert.ok(!findingOf(small, "sitemap-missing"));
  assert.equal(findingOf(small, "robots-missing")?.severity, "low");
  // Stopped by --max: the site's size isn't known.
  const capped = await crawlSite(pages, { robots: null, args: ["--max", "1"] });
  assert.ok(findingOf(capped, "sitemap-missing") && !findingOf(capped, "sitemap-missing-small"));
  // A page more than three clicks from the home page: not linked well enough to go without one.
  const deep = await crawlSite(
    {
      "/": page("Home page", '<a href="/1/">1</a>'),
      "/1/": page("One", '<a href="/2/">2</a>'),
      "/2/": page("Two", '<a href="/3/">3</a>'),
      "/3/": page("Three", '<a href="/4/">4</a>'),
      "/4/": page("Four"),
    },
    { robots: null },
  );
  assert.ok(
    findingOf(deep, "deep-page") && findingOf(deep, "sitemap-missing") && !findingOf(deep, "sitemap-missing-small"),
  );
});

test("a 200 page whose title or H1 reads like an error page is soft-404-page", async () => {
  const r = await mapped();
  assert.deepEqual(pathsOf(r, "soft-404-page"), ["/gone/"]);
  assert.equal(findingOf(r, "soft-404-page").severity, "high");
});

test("soft-404-page reads every part of the title and knows the Next.js error shell; a guide about 404s stays quiet", async () => {
  const doc = (title, h1, html = '<html lang="en">') =>
    `<!doctype html>${html}<head><meta charset="utf-8"><title>${title}</title></head><body><main><h1>${h1}</h1><p>${COPY}</p></main></body></html>`;
  const r = await crawlSite({
    "/": page(
      "Boiler repairs in Leeds",
      '<a href="/a/">A</a> <a href="/b/">B</a> <a href="/c/">C</a> <a href="/d/">D</a> <a href="/e/">E</a>',
    ),
    "/a/": doc("Northwind | Page not found", "Northwind"),
    "/b/": doc("Sorry, page not found – Northwind", "Northwind"),
    "/c/": doc("Boiler servicing | Northwind", "Boiler servicing", '<html id="__next_error__" lang="en">'),
    "/d/": doc("Northwind | How to fix a 404 error", "How to fix a 404 error"),
    "/e/": doc("404 Elm Street | Northwind Lettings", "404 Elm Street"), // an address, not an error
  });
  assert.deepEqual(
    Object.fromEntries(findingOf(r, "soft-404-page").evidence.map(e => [new URL(e.url).pathname, e.detail])),
    {
      "/a/": "title “Northwind | Page not found”",
      "/b/": "title “Sorry, page not found – Northwind”",
      "/c/": 'a Next.js error page (<html id="__next_error__">)',
    },
  );
});

test("a noindex page that robots.txt blocks for Googlebot is noindex-blocked, judged by the group Googlebot obeys", async () => {
  const noindex = '<meta name="robots" content="noindex">';
  const r = await crawlSite(
    {
      "/": page(
        "Boiler repairs in Leeds",
        '<a href="/private/">Private</a> <a href="/drafts/">Drafts</a> <a href="/list/?print=1">Print</a> <a href="/open/">Open</a>',
      ),
      "/private/": page("Private area", "", noindex),
      "/drafts/": page("Draft posts", "", noindex),
      "/list/": page("Price list", "", noindex),
      "/open/": page("Thanks for your booking", "", noindex),
    },
    // Googlebot has its own group, so the `*` group's /drafts/ rule isn't Google's; Google reads Disalow as Disallow.
    {
      robots: "User-agent: *\nDisallow: /drafts/\n\nUser-agent: Googlebot\nDisalow: /private/\nDisallow: /*?print\n",
      args: ["--include-query"],
    },
  );
  const f = findingOf(r, "noindex-blocked");
  // Bingbot has no group of its own, so it follows `*`.
  assert.deepEqual(f.evidence.map(e => [new URL(e.url).pathname, e.detail]).sort(), [
    ["/drafts/", "blocked for Bingbot"],
    ["/list/", "blocked for Googlebot"],
    ["/private/", "blocked for Googlebot"],
  ]);
  assert.deepEqual([f.rule, f.severity], ["CRAWL-02", "medium"]);
});

test("a page whose unavailable_after date has passed is unavailable-after-past; a future date or another crawler's isn't", async () => {
  const r = await crawlSite(
    {
      "/": page(
        "Boiler repairs in Leeds",
        ["old", "header", "future", "other"].map(p => `<a href="/${p}/">${p}</a>`).join(" "),
      ),
      "/old/": page("Winter offer", "", '<meta name="robots" content="unavailable_after: 2020-09-21">'),
      "/header/": page("Spring offer"),
      "/future/": page("Summer offer", "", '<meta name="googlebot" content="unavailable_after: 2999-01-01">'),
      "/other/": page("Autumn offer", "", '<meta name="bingbot" content="unavailable_after: 2020-09-21">'),
    },
    { headers: { "/header/": { "X-Robots-Tag": "unavailable_after: 25 Jun 2010 15:00:00 PST" } } },
  );
  const f = findingOf(r, "unavailable-after-past");
  assert.deepEqual(f.evidence.map(e => [new URL(e.url).pathname, e.detail]).sort(), [
    ["/header/", "unavailable_after: 25 jun 2010 15:00:00 pst"],
    ["/old/", "unavailable_after: 2020-09-21"],
  ]);
  assert.deepEqual([f.rule, f.severity], ["CRAWL-02", "medium"]);
});

test("a canonical to a page that redirects, fails, is noindex or is blocked for Googlebot is canonical-bad-target", async () => {
  const to = p => `<link rel="canonical" href="${O}${p}">`;
  const r = await crawlSite(
    {
      "/": page(
        "Boiler repairs in Leeds",
        ["a", "b", "c", "d", "e", "private"].map(p => `<a href="/${p}/">${p}</a>`).join(" "),
      ),
      // The server sends /moved to /moved/ with a 301.
      "/a/": page("Boiler servicing", "", to("/moved")),
      "/moved/": page("Moved page"),
      "/b/": page("Radiator repairs", "", to("/missing/")),
      "/c/": page("Gas safety checks", "", to("/hidden/")),
      "/hidden/": page("Hidden page", "", '<meta name="robots" content="noindex">'),
      "/d/": page("Hot water repairs", "", to("/blocked/")),
      "/blocked/": page("Blocked page"),
      "/e/": page("Boiler installs", "", to("/fine/")),
      "/fine/": page("Boiler installs in Leeds"),
      // Blocked like its own canonical target, so Google can't read either.
      "/private/": page("Private page", "", to("/private/")),
    },
    { robots: "User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nDisallow: /blocked/\nDisallow: /private/\n" },
  );
  const f = findingOf(r, "canonical-bad-target");
  assert.deepEqual(f.evidence.map(e => [new URL(e.url).pathname, e.detail]).sort(), [
    ["/a/", `${O}/moved → redirect`],
    ["/b/", `${O}/missing/ → 404`],
    ["/c/", `${O}/hidden/ → noindex`],
    ["/d/", `${O}/blocked/ → blocked by robots.txt`],
  ]);
  assert.deepEqual([f.rule, f.severity], ["URL-04", "high"]);
});

test("a made-up URL is probed in each top section; a 200 with noindex is the low soft-404-noindex", async () => {
  // The fetcher's follow and get, answered from memory: /blog/ answers 200 for any slug, /shop/ 200 with a noindex, the
  // rest 404. (An in-process fetch here trips a libuv assertion on Windows under --test-force-exit.)
  const answer = u => {
    const p = new URL(u).pathname,
      body = p.startsWith("/blog/")
        ? page("Blog post")
        : p.startsWith("/shop/")
          ? page("Shop", "", '<meta name="robots" content="noindex">')
          : null;
    return {
      status: body ? 200 : 404,
      body: body || "",
      headers: new Headers(),
      chain: [{ url: u, status: body ? 200 : 404 }],
      finalUrl: u,
    };
  };
  const asked = [],
    follow = async u => (asked.push(new URL(u).pathname), answer(u)),
    get = async u => answer(u);
  const realFetch = globalThis.fetch,
    st = store();
  globalThis.fetch = async () => new Response("", { status: 404 }); // the Markdown probe
  try {
    const pages = new Map(
      ["/", "/blog/a/", "/blog/b/", "/shop/x/", "/about/"].map(p => [
        O + p,
        { url: O + p, finalUrl: O + p, html: true, status: 200 },
      ]),
    );
    await probeSite({
      start: new URL(O + "/"),
      startOrigin: O,
      expectOrigin: O,
      checkLive: false,
      ua: "seo-supervisor-test",
      home: null,
      add: st.add,
      evalRules: st.evalRules,
      notes: st.notes,
      follow,
      get,
      pages,
    });
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.deepEqual(
    asked.map(p => p.replace(/[^/]+$/, "")),
    ["/", "/blog/", "/shop/"],
    "the root, then each section with pages below it",
  );
  const at = k => (st.findings.get(k)?.evidence || []).map(e => new URL(e.url).pathname);
  assert.equal(at("soft-404").length, 1);
  assert.match(at("soft-404")[0], /^\/blog\/seo-supervisor-404-probe-/);
  assert.equal(at("soft-404-noindex").length, 1);
  assert.match(at("soft-404-noindex")[0], /^\/shop\/seo-supervisor-404-probe-/);
  assert.equal(CHECKS["soft-404-noindex"][1], "low");
});

test("on a local crawl with --site-origin, a link written as a full public URL is followed on the crawl", async () => {
  const r = await mapped();
  assert.ok(
    r.pages.some(p => new URL(p.url).pathname === "/linked/"),
    r.pages.map(p => p.url).join(" "),
  );
});

test("a one-URL check (--max 1 on a deep URL) reads that page alone", async () => {
  const r = await crawlSite(
    {
      "/": page("Boiler repairs in Leeds", '<a href="/a/">A</a>'),
      "/a/": page("Boiler servicing", '<a href="/a/b/">B</a>'),
      "/a/b/": page("Boiler servicing prices"),
    },
    { start: "/a/b/", args: ["--max", "1"] },
  );
  assert.deepEqual(
    r.pages.map(p => new URL(p.url).pathname),
    ["/a/b/"],
  );
  assert.equal(r.stats.fetched, 1);
  // Its own page checks ran on it.
  assert.ok(r.findings.some(f => f.check === "canonical-missing" && new URL(f.evidence[0].url).pathname === "/a/b/"));
});

test("both Cloudflare robots.txt blocks are recognised, in any case, and the report names both", () => {
  for (const body of [
    "# BEGIN Cloudflare Managed content\nUser-agent: GPTBot\nDisallow: /\n# END Cloudflare Managed Content\n",
    "# begin cloudflare bot preference sync\nUser-agent: GPTBot\nDisallow: /\n",
    "# BEGIN CLOUDFLARE MANAGED CONTENT\n",
  ]) {
    const extra = {},
      s = store();
    aiRobotRules({ robots: { groups: [] }, robotsRes: { body } }, { add: s.add, extra, startOrigin: O });
    assert.equal(extra.botPreferenceSync, true, body);
  }
  const extra = {};
  aiRobotRules(
    {
      robots: { groups: [] },
      robotsRes: { body: "# Cloudflare Managed content is mentioned here\nUser-agent: *\nAllow: /\n" },
    },
    { add: () => {}, extra, startOrigin: O },
  );
  assert.equal(extra.botPreferenceSync, undefined, "only the BEGIN line counts");
  const sink = JSON.parse(readFileSync(new URL("./golden/kitchen-sink.json", import.meta.url), "utf8"));
  assert.equal(sink.botPreferenceSync, true);
  const { md } = render(sink, { dir: tmp(), mdFile: "r.md" });
  assert.match(md, /# BEGIN Cloudflare Managed content/);
  assert.match(md, /# BEGIN Cloudflare Bot Preference Sync/);
});

test("robots.txt: a Content-Signal line's # comment isn't a signal, and a forgiven User-agent line starts a group", () => {
  const cs = robotsOf("User-agent: *\nContent-Signal: search=yes, ai-train=no # our policy\nAllow: /\n");
  assert.ok(!cs.findings.has("content-signal-invalid"), JSON.stringify(cs.findings.get("content-signal-invalid")));
  const ua = robotsOf("User-agent Googlebot\nDisallow: /x/\n");
  const lines = ua.findings.get("robots-line-ignored")?.evidence.map(e => e.detail) || [];
  assert.ok(
    lines.some(d => /^line 1:.*has no colon/.test(d)),
    lines.join("\n"),
  );
  assert.ok(!lines.some(d => /belongs to no group/.test(d)), lines.join("\n"));
});

test("a rate-limited canonical, breadcrumb or hreflang target isn't called broken", async () => {
  const crumbs = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Shoes", item: `${O}/busy/` },
      { "@type": "ListItem", position: 2, name: "Red shoes", item: `${O}/b/` },
    ],
  });
  const r = await crawlSite(
    {
      "/": page("Shoe shop in Leeds", '<a href="/a/">A</a> <a href="/b/">B</a> <a href="/busy/">Shoes</a>'),
      "/a/": page("Shoe repairs", "", `<link rel="canonical" href="${O}/busy/">`),
      "/b/": page(
        "Red shoes",
        "",
        `<script type="application/ld+json">${crumbs}</script><link rel="alternate" hreflang="de" href="${O}/busy/"><link rel="alternate" hreflang="en" href="${O}/b/">`,
      ),
      "/busy/": page("Shoes"),
    },
    {
      before: (req, res) =>
        req.url.startsWith("/busy") && (res.writeHead(429, { "Retry-After": "0" }).end("slow down"), true),
    },
  );
  for (const id of ["canonical-bad-target", "breadcrumb-dead-level", "hreflang-bad-target"])
    assert.ok(!findingOf(r, id), `${id}: ${JSON.stringify(findingOf(r, id)?.evidence)}`);
});

test("links only a script follows: href-hash counts them, script-only-link names the pages no <a href> reaches", async () => {
  const r = await crawlSite({
    "/": page(
      "Boiler repairs in Leeds",
      `<a href="#" class="toggle">Menu</a> <a name="top"></a> <a id="faq"></a>
       <span onclick="location.href='/hidden/'">Hidden offers</span>
       <a routerLink="/router/">Router page</a>
       <button onclick="window.location='/about/'">About</button> <a href="/about/">About us</a>
       <a href="javascript:void(0)">Open chat</a>
       <div class="calendly-inline-widget" data-url="https://calendly.com/acme/30min"></div>`,
    ),
    "/about/": page("About our Leeds engineers"),
    "/hidden/": page("Hidden offers on boilers"),
    "/router/": page("Router page about radiators"),
  });
  assert.deepEqual(
    findingOf(r, "href-hash")?.evidence.map(e => [new URL(e.url).pathname, e.detail]),
    [["/", "3 link(s)"]],
    "a toggle, jump targets, a javascript: link with no address and an embed naming another site don't count",
  );
  assert.deepEqual(
    findingOf(r, "script-only-link")
      ?.evidence.map(e => e.detail.replace(/http:\/\/127\.0\.0\.1:\d+/g, ""))
      .sort(),
    [
      "/hidden/ is reached only through a script; no page links to it with <a href>",
      "/router/ is reached only through a script; no page links to it with <a href>",
    ],
  );
});

test("a link that redirects to a login page, as an account link does, isn't link-to-redirect", async () => {
  const r = await crawlSite(
    {
      "/": page("Boiler shop", '<a href="/account/">My account</a> <a href="/old/">Old offer</a>'),
      "/account/login/": page("Sign in to your account"),
      "/new/": page("New offer on boilers"),
    },
    {
      before: (req, res) => {
        const to = { "/account/": "/account/login/", "/old/": "/new/" }[req.url];
        return !!to && (res.writeHead(302, { Location: to }).end(), true);
      },
    },
  );
  assert.deepEqual(
    (findingOf(r, "link-to-redirect")?.evidence || []).map(e => e.detail.replace(/http:\/\/127\.0\.0\.1:\d+/g, "")),
    ["links to /old/, which redirects to /new/"],
  );
});

test("sameAs profiles no page links, one share image on every page, and articles with no feed", async () => {
  const org = `<script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${O}/#organization`,
    name: "Leeds Heating",
    url: `${O}/`,
    sameAs: ["https://www.linkedin.com/company/leeds-heating/", "https://x.com/leedsheating"],
  })}</script>`;
  const post = n =>
    `<script type="application/ld+json">{"@context":"https://schema.org","@type":"BlogPosting","headline":"Post ${n}"}</script>`;
  const site = ({ image = n => `${O}/og.png`, feed = "" } = {}) => ({
    "/": page(
      "Leeds Heating engineers",
      `${["a", "b", "c", "d"].map(p => `<a href="/${p}/">Post ${p}</a>`).join(" ")} <a href="https://x.com/leedsheating/">X</a>`,
      `${org}<meta property="og:image" content="${image(0)}">${feed}`,
    ),
    ...Object.fromEntries(
      ["a", "b", "c", "d"].map((p, i) => [
        `/${p}/`,
        page(`Boiler guide ${p}`, "", `${post(p)}<meta property="og:image" content="${image(i + 1)}">${feed}`),
      ]),
    ),
  });
  const r = await crawlSite(site());
  assert.deepEqual(
    findingOf(r, "sameas-not-linked")?.evidence.map(e => e.detail),
    ["https://www.linkedin.com/company/leeds-heating/ is in sameAs, but no page links to it"],
    "the X profile is linked, with a trailing slash",
  );
  assert.match(
    findingOf(r, "og-image-shared")?.evidence[0].detail,
    /^all 5 pages share https:\/\/site\.example\/og\.png$/,
  );
  assert.ok(
    r.notes.some(n => /4 pages are articles, but no page links an RSS or Atom feed/.test(n)),
    r.notes.join("\n"),
  );
  const own = await crawlSite(
    site({
      image: n => `${O}/og-${n}.png`,
      feed: '<link rel="alternate" type="application/rss+xml" href="/feed.xml">',
    }),
  );
  assert.ok(!findingOf(own, "og-image-shared"), "a card per page");
  assert.ok(!own.notes.some(n => /RSS or Atom feed/.test(n)), "a feed");
});

test("notes on forms that send to other sites, an X-Powered-By header and a personal mailbox in a script", async () => {
  const bundle = [
    "/*! lodash v4 | (c) JS Foundation | license MIT | author made-up.author.4821@gmail.com */",
    'var relay="https://formsubmit.co/ajax/"+"made-up.inbox.4821@gmail.com";',
    'var support="help@site.example";',
  ].join("\n");
  const r = await crawlSite(
    {
      "/": page("Leeds Heating engineers", '<a href="/contact/">Contact</a><script src="/app.js"></script>'),
      "/contact/": page(
        "Contact our Leeds engineers",
        '<form action="https://hooks.crm.example/forms/123" method="post"><input name="email" type="email"><button>Send</button></form>',
      ),
    },
    {
      headers: {
        "/": {
          "X-Powered-By": "Next.js",
          "Content-Security-Policy": "default-src 'self'; form-action 'self' https://formsubmit.co",
        },
      },
      files: { "/app.js": { type: "text/javascript", body: Buffer.from(bundle) } },
    },
  );
  const note = re => r.notes.find(n => re.test(n));
  assert.match(
    note(/^Forms on the site send/) || "",
    /hooks\.crm\.example, formsubmit\.co|formsubmit\.co, hooks\.crm\.example/,
  );
  assert.match(note(/X-Powered-By/) || "", /X-Powered-By: Next\.js.*poweredByHeader: false/);
  const mail = note(/personal mailbox/) || "";
  // Addresses are masked in notes, so the provider and the script name it: one, the inbox, not the licence author.
  assert.match(mail, /: a gmail\.com address in \/app\.js\. /);
  assert.doesNotMatch(mail, /site\.example|address in \/app\.js, a /);
});

test("mailboxesIn: free-mail inboxes in a script, not the authors in licence comments or the site's own address", async () => {
  const { mailboxesIn } = await import("../skills/seo-supervisor/scripts/checks/site-hygiene.mjs");
  const js = [
    "/*! pkg v1 | (c) 2024 Jane <made-up.jane.4821@gmail.com> | MIT */",
    '{"name":"x","author":"Sam Lee <made-up.sam.4821@outlook.com>"}',
    'fetch("/api",{body:JSON.stringify({to:"Made-Up.Sales.4821@Gmail.com"})});var a="help@site.example";',
  ].join("\n");
  assert.deepEqual(mailboxesIn(js), ["made-up.sales.4821@gmail.com"]);
});
