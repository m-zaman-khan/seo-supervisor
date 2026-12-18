import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SCRIPTS, node, tmp } from "./helpers.mjs";
import { cleanupList } from "../skills/seo-supervisor/scripts/page-cleanup.mjs";

const O = "https://www.example.com";
const page = (path, more = {}) => ({
  url: O + path,
  status: 200,
  noindex: false,
  canonical: null,
  inSitemap: true,
  linksIn: 2,
  words: 600,
  mainWords: 500,
  lastmod: "2025-01-10",
  ...more,
});
const finding = (check, rows) => ({ check, evidence: rows.map(([p, detail]) => ({ url: O + p, detail })) });
const CRAWL = {
  startUrl: O + "/",
  siteOrigin: O,
  crawledAt: "2026-12-18T10:00:00Z",
  pages: [
    page("/"),
    page("/boilers/"),
    page("/old-offer/", { words: 90, mainWords: 60 }),
    page("/boiler-guide/"),
    page("/boiler-guide-2/"),
    page("/team/", { linksIn: 40, words: 120, mainWords: 80 }),
    page("/contact/", { words: 40, mainWords: 20 }),
    page("/new-post/", { lastmod: "2026-12-01", words: 80, mainWords: 50 }),
    page("/quiet/"),
    page("/hidden/", { noindex: true }),
    page("/linked-from-elsewhere/", { words: 70, mainWords: 50 }),
  ],
  findings: [
    finding("thin-page", [
      ["/old-offer/", "60 words"],
      ["/team/", "80 words"],
      ["/new-post/", "50 words"],
      ["/linked-from-elsewhere/", "50 words"],
    ]),
    finding("near-duplicate", [["/boiler-guide-2/", `88% shared with ${O}/boiler-guide/`]]),
  ],
};
const GOOGLE = {
  site: O,
  period: "Last 90 days",
  traffic: {
    "/": { clicks: 900, impressions: 20000, position: 3 },
    "/boilers/": { clicks: 200, impressions: 8000, position: 6 },
    "/boiler-guide/": { clicks: 120, impressions: 5000, position: 7 },
    "/boiler-guide-2/": { clicks: 4, impressions: 600, position: 18 },
    "/quiet/": { clicks: 0, impressions: 40, position: 30 },
  },
  analytics: { "/quiet/": { sessions: 0, keyEvents: 0 } },
  findings: [],
};
const INDEX = {
  source: "google-index",
  pages: {
    [O + "/old-offer/"]: { verdict: "NEUTRAL", coverageState: "Crawled - currently not indexed", label: "check" },
    [O + "/quiet/"]: { verdict: "NEUTRAL", coverageState: "Crawled - currently not indexed", label: "fix" },
  },
};
const LINKS = { links: { pages: [{ url: O + "/linked-from-elsewhere/", links: 12 }] } };
const run = (o = {}) => cleanupList({ crawl: CRAWL, google: GOOGLE, index: INDEX, links: LINKS, ...o });

test("each weak page gets one suggestion, with the facts behind it; pages that are fine aren't listed", () => {
  const r = run(),
    by = Object.fromEntries(r.pages.map(p => [p.path, p]));
  assert.deepEqual(Object.keys(by).sort(), [
    "/boiler-guide-2/",
    "/linked-from-elsewhere/",
    "/old-offer/",
    "/quiet/",
    "/team/",
  ]);
  assert.equal(by["/old-offer/"].action, "remove");
  assert.match(
    by["/old-offer/"].facts.join(" "),
    /no impressions in Google.*60 words.*Crawled - currently not indexed/,
  );
  assert.deepEqual([by["/boiler-guide-2/"].action, by["/boiler-guide-2/"].into], ["merge", "/boiler-guide/"]);
  assert.equal(by["/linked-from-elsewhere/"].action, "improve", "links from other sites are worth keeping");
  assert.match(by["/linked-from-elsewhere/"].facts.join(" "), /12 links from other sites/);
  assert.equal(by["/team/"].action, "noindex", "40 of the site's pages link to it: visitors use it");
  assert.equal(by["/quiet/"].action, "improve", "Google shows it, so it isn't dead");
});

test("the home page, contact and legal pages, new pages and noindex pages are never listed", () => {
  const paths = run().pages.map(p => p.path);
  for (const p of ["/", "/contact/", "/new-post/", "/hidden/"]) assert.ok(!paths.includes(p), p);
});

test("without Search Console it says so, and suggests nothing it can't back with clicks", () => {
  const r = run({ google: null, index: null });
  assert.ok(
    r.pages.every(p => p.action !== "remove"),
    "no traffic data, no removal",
  );
  assert.match(r.notes.join(" "), /Search Console/);
});

test("the order: remove, then merge, then keep out of Google, then improve; and a summary count", () => {
  const r = run();
  assert.deepEqual(
    r.pages.map(p => p.action),
    ["remove", "merge", "noindex", "improve", "improve"],
  );
  assert.deepEqual(r.counts, { remove: 1, merge: 1, noindex: 1, improve: 2 });
});

test("from the command line it reads the files beside the crawl, sends nothing, and writes page-cleanup.json", async () => {
  const dir = join(tmp(), "seo-audit");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "seo-crawl.json"), JSON.stringify(CRAWL));
  writeFileSync(join(dir, "google.json"), JSON.stringify(GOOGLE));
  writeFileSync(join(dir, "google-index.json"), JSON.stringify(INDEX));
  writeFileSync(join(dir, "links.json"), JSON.stringify(LINKS));
  const { stdout } = await node([join(SCRIPTS, "page-cleanup.mjs"), "--crawl", join(dir, "seo-crawl.json")]);
  const r = JSON.parse(readFileSync(join(dir, "page-cleanup.json"), "utf8"));
  assert.equal(r.source, "page-cleanup");
  assert.equal(r.pages.length, 5);
  assert.match(stdout, /1 to remove, 1 to merge, 1 to keep out of Google, 2 to improve/);
  assert.match(stdout, /your decision/i);
});
