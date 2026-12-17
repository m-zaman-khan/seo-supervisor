import { test } from "node:test";
import assert from "node:assert/strict";
import { wantedPages, checkIndex } from "../skills/seo-supervisor/scripts/google/index-coverage.mjs";

const O = "https://www.example.com",
  TODAY = "2026-12-17";
const page = (path, over = {}) => ({ url: O + path, status: 200, inSitemap: true, depth: 1, linksIn: 1, ...over });
const crawlOf = (...pages) => ({ startUrl: O + "/", pages });

// URL Inspection as a function: says[path] is the coverage text, "Submitted and indexed" for the rest.
function inspector(says = {}, fail = () => null) {
  const asked = [],
    notes = [];
  const g = {
    call: async (_, { inspectionUrl }) => {
      const path = new URL(inspectionUrl).pathname,
        e = fail(path, asked.length);
      if (e) throw e;
      asked.push(path);
      const state = says[path];
      return {
        inspectionResult: {
          inspectionResultLink: "https://search.google.com/x",
          indexStatusResult: {
            verdict: state ? "NEUTRAL" : "PASS",
            coverageState: state || "Submitted and indexed",
            lastCrawlTime: "2026-12-01T08:00:00Z",
          },
        },
      };
    },
  };
  const c = { g, E: { inspection: "x" }, prop: "sc-domain:example.com", who: undefined, notes, origin: new URL(O) };
  return { c, asked, notes };
}
const run = (c, crawl, o = {}) =>
  checkIndex(c, { crawl, wanted: wantedPages(crawl, new URL(O)), today: TODAY, pause: 0, ...o });

test("the pages the site wants in Google: crawled, open to indexing and their own canonical, then the sitemap's", () => {
  const crawl = crawlOf(
    page("/a/", { depth: 2 }),
    page("/", { depth: 0 }),
    page("/hidden/", { noindex: true }),
    page("/copy/", { canonical: O + "/a/" }),
    page("/self/", { canonical: O + "/self", depth: 3 }),
    page("/broken/", { status: 500 }),
  );
  assert.deepEqual(wantedPages(crawl, new URL(O)), [O + "/", O + "/a/", O + "/self/"]);
  assert.deepEqual(
    wantedPages(crawl, new URL(O), [O + "/a/", O + "/deep/", O + "/hidden/", "https://other.example/x/"]),
    [O + "/", O + "/a/", O + "/self/", O + "/deep/"],
    "a sitemap page the crawl read and found closed isn't wanted",
  );
  const local = { startUrl: "http://localhost:3000/", pages: [{ url: "http://localhost:3000/a/", status: 200 }] };
  assert.deepEqual(wantedPages(local, new URL(O)), [O + "/a/"], "a local crawl's pages are asked on the live site");
});

test("pages Google showed lately count as indexed, and the rest are asked and grouped, biggest group first", async () => {
  const crawl = crawlOf(page("/"), page("/a/"), page("/b/"), page("/c/"), page("/d/")),
    f = inspector({
      "/a/": "Crawled - currently not indexed",
      "/b/": "URL is unknown to Google",
      "/c/": "Crawled - currently not indexed",
    });
  const r = await run(f.c, crawl, { shown: new Set(["/"]) });
  assert.deepEqual(f.asked.sort(), ["/a/", "/b/", "/c/", "/d/"]);
  assert.equal(r.source, "google-index");
  assert.equal(r.date, TODAY);
  assert.deepEqual(r.counts, { pages: 5, shown: 1, checked: 4, indexed: 2, notIndexed: 3, left: 0 });
  assert.deepEqual(
    r.reasons.map(x => [x.reason, x.count, x.labels, x.pages.map(p => new URL(p.url).pathname)]),
    [
      ["Crawled - currently not indexed", 2, { fix: 2 }, ["/a/", "/c/"]],
      ["URL is unknown to Google", 1, { check: 1 }, ["/b/"]],
    ],
  );
  assert.match(r.reasons[0].pages[0].why, /left it out/);
  assert.deepEqual(
    r.findings.map(x => [x.id, x.check, x.rule, x.severity, x.count]),
    [["I-001", "gsc-not-indexed", "CRAWL-02", "high", 2]],
  );
  assert.match(r.findings[0].title, /^2 page\(s\)/);
});

test("a run stops at its limit, and the next one goes on where it stopped", async () => {
  const crawl = crawlOf(page("/a/"), page("/b/"), page("/c/")),
    one = inspector({ "/a/": "URL is unknown to Google" }),
    first = await run(one.c, crawl, { max: 2 });
  assert.equal(one.asked.length, 2);
  assert.equal(first.counts.left, 1);
  assert.match(one.notes.join(), /1 page.*run it again/i);
  const two = inspector(),
    second = await run(two.c, crawl, { max: 2, saved: first });
  assert.deepEqual(two.asked, ["/c/"], "a page asked today isn't asked again");
  assert.deepEqual(second.counts, { pages: 3, shown: 0, checked: 3, indexed: 2, notIndexed: 1, left: 0 });
});

test("later runs ask again about pages that were out of Google and answers over 30 days old, and drop pages that are gone", async () => {
  const crawl = crawlOf(page("/a/"), page("/b/"), page("/c/")),
    was = (verdict, checked) => ({ verdict, coverageState: "x", label: verdict === "PASS" ? null : "check", checked });
  const saved = {
    source: "google-index",
    pages: {
      [O + "/a/"]: was("NEUTRAL", "2026-12-15"),
      [O + "/b/"]: was("PASS", "2026-12-15"),
      [O + "/c/"]: was("PASS", "2026-11-01"),
      [O + "/gone/"]: was("NEUTRAL", "2026-12-15"),
    },
  };
  const f = inspector(),
    r = await run(f.c, crawl, { saved });
  assert.deepEqual(f.asked, ["/a/", "/c/"]);
  assert.deepEqual(Object.keys(r.pages).sort(), [O + "/a/", O + "/b/", O + "/c/"]);
  assert.equal(r.counts.notIndexed, 0);
});

test("a usage limit stops every worker and keeps what was read; another error loses only that page", async () => {
  const crawl = crawlOf(...Array.from({ length: 20 }, (_, i) => page(`/p${i}/`))),
    limit = inspector({}, (_, n) => (n >= 8 ? Object.assign(new Error("quota"), { status: 429 }) : null)),
    r = await run(limit.c, crawl);
  assert.equal(r.counts.checked, 8);
  assert.equal(r.counts.left, 12);
  assert.match(limit.notes.join(), /usage limit/);
  const one = inspector({}, p => (p === "/p3/" ? Object.assign(new Error("HTTP 500"), { status: 500 }) : null)),
    s = await run(one.c, crawl);
  assert.equal(s.counts.checked, 19);
  assert.match(one.notes.join(), /couldn't read 1 .*\/p3\//);
});

test("progress is saved along the way", async () => {
  const crawl = crawlOf(...Array.from({ length: 250 }, (_, i) => page(`/p${i}/`))),
    saves = [];
  await run(inspector().c, crawl, { save: r => saves.push(r.counts.checked) });
  assert.deepEqual(saves.slice(0, 2), [100, 200]);
});
