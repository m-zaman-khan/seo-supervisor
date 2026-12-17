import { test } from "node:test";
import assert from "node:assert/strict";
import { clickGain } from "../skills/seo-supervisor/scripts/google/click-gain.mjs";
import { gainOf } from "../skills/seo-supervisor/scripts/report/gain.mjs";

const q = (query, clicks, impressions, position) => ({ query, clicks, impressions, position });
const page = (clicks, impressions, position) => ({ clicks, impressions, position });
// Six pages at positions 4 to 5 and 6 to 10: the site's usual rate is 10% and 4% there.
const PAGES = {
  "/a/": page(100, 1000, 4.5),
  "/b/": page(100, 1000, 4.2),
  "/c/": page(20, 1000, 5), // 2% where the site gets 10%
  "/d/": page(40, 1000, 7),
  "/e/": page(40, 1000, 8),
  "/f/": page(40, 1000, 9),
};

test("a page under the site's usual click rate could win the difference, per 30 days", () => {
  const g = clickGain(PAGES, {}, "", 90);
  assert.deepEqual(
    g.rates.map(r => [r.position, Math.round(r.rate * 1000) / 1000, r.pages]),
    [
      ["4 to 5", 0.1, 3],
      ["6 to 10", 0.04, 3],
    ],
  );
  assert.equal(g.days, 30);
  assert.deepEqual(g.pages["/c/"], { now: 7, rate: 27, step: 0 }, "80 clicks in 90 days is 27 a month");
  assert.equal(g.pages["/a/"].rate, 0);
  assert.deepEqual(g.pages["/d/"], { now: 13, rate: 0, step: 20 }, "4% to 10% of 1,000 is 60 in 90 days");
});

test("a page's own searches are used where Search Console lists them, brand searches left out", () => {
  const queries = {
    "/a/": [q("boiler repair", 100, 1000, 4.5), q("acme boilers", 900, 1000, 1)],
    "/b/": [q("combi boiler", 100, 1000, 4.1)],
    "/c/": [q("boiler cost", 10, 500, 4.4), q("boiler price", 10, 500, 4.4), q("acme price", 400, 500, 4)],
  };
  const g = clickGain(PAGES, queries, "acme", 30);
  assert.deepEqual(
    g.rates.map(r => r.position),
    ["4 to 5"],
    "no rate from brand searches",
  );
  assert.equal(g.pages["/c/"].rate, 80);
  assert.deepEqual(g.pages["/d/"], { now: 40, rate: 0, step: 0 }, "no searches listed for it, so nothing to win");
});

test("no estimate where fewer than 3 pages show at a position, or with nothing to compare", () => {
  assert.deepEqual(clickGain({ "/a/": page(1, 1000, 4), "/b/": page(50, 1000, 4) }, {}, "", 30).rates, []);
  assert.deepEqual(clickGain({ "/a/": page(1, 1000, 4) }, {}, "", 30).pages, { "/a/": { now: 1, rate: 0, step: 0 } });
  assert.deepEqual(clickGain({}, {}, "", 30), { days: 30, rates: [], pages: {} });
  const thin = { "/a/": page(9, 90, 4), "/b/": page(9, 90, 4), "/c/": page(0, 90, 4) };
  assert.deepEqual(clickGain(thin, {}, "", 30).rates, [], "under 100 impressions each");
});

test("a finding's gain depends on what its fix changes: the snippet, the ranking, or clicks it has now", () => {
  const raw = { clickGain: clickGain(PAGES, {}, "", 90) },
    f = (rule, check, ...paths) => ({
      rule,
      check,
      evidence: paths.map(p => ({ url: `https://www.example.com${p}` })),
    });
  assert.deepEqual(gainOf(raw, f("META-02", "desc-missing", "/c/", "/a/", "/c/")), { kind: "rate", clicks: 27 });
  assert.deepEqual(gainOf(raw, f("INTENT-04", "almost-page-one", "/d/", "/e/")), { kind: "step", clicks: 40 });
  assert.deepEqual(gainOf(raw, f("URL-07", "search-page-dead", "/d")), { kind: "keep", clicks: 13 });
  assert.equal(gainOf(raw, f("SEC-01", "no-hsts", "/c/")), null, "a fix Search doesn't show has no estimate");
  assert.equal(gainOf(raw, f("META-02", "desc-missing", "/a/")), null, "nothing to win");
  assert.equal(gainOf({}, f("META-02", "desc-missing", "/c/")), null);
});
