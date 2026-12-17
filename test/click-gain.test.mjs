import { test } from "node:test";
import assert from "node:assert/strict";
import { clickGain } from "../skills/seo-supervisor/scripts/google/click-gain.mjs";
import { gainOf } from "../skills/seo-supervisor/scripts/report/gain.mjs";
import { render } from "../skills/seo-supervisor/scripts/render-report.mjs";
import { tmp } from "./helpers.mjs";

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

test("an estimate under 5 clicks a month is left out as noise; clicks a page really gets are not", () => {
  const raw = { clickGain: { pages: { "/a/": { now: 3, rate: 4, step: 5 } } } },
    f = (rule, check) => ({ rule, check, evidence: [{ url: "https://www.example.com/a/" }] });
  assert.equal(gainOf(raw, f("META-02", "desc-missing")), null);
  assert.equal(gainOf(raw, f("LINK-02", "orphan")).clicks, 5);
  assert.equal(gainOf(raw, f("URL-07", "search-page-dead")).clicks, 3);
});

// ---------- the report ----------
const O = "https://www.example.com";
const F = (id, severity, rule, check, path, more = {}) => ({
  id,
  severity,
  rule,
  check,
  status: "open",
  category: "Metadata",
  title: `Title ${id}`,
  what: "w",
  why: "y",
  fix: "x",
  evidence: [{ url: O + path }],
  ...more,
});
const REPORT = {
  site: { name: "S", url: O },
  run: { date: "2026-12-17", pagesCrawled: 9 },
  passed: [],
  findings: [
    F("F-001", "high", "TRUST-01", "hsts-short", "/a/"),
    F("F-002", "high", "URL-07", "search-page-dead", "/dead/"),
    F("F-003", "high", "TRUST-02", "x", "/a/"),
    F("F-004", "medium", "META-02", "desc-missing", "/a/"),
    F("F-005", "low", "INTENT-04", "almost-page-one", "/b/"),
    F("F-006", "low", "META-01", "title-long", "/a/", { status: "wont-fix" }),
    F("F-007", "low", "CRAWL-02", "search-page-noindex", "/c/"),
  ],
  clickGain: {
    days: 30,
    rates: [],
    pages: {
      "/a/": { now: 10, rate: 85, step: 0 },
      "/b/": { now: 90, rate: 0, step: 213 },
      "/c/": { now: 40, rate: 0, step: 0 },
      "/dead/": { now: 131, rate: 0, step: 0 },
    },
  },
};
const sectionOf = html => {
  const i = html.indexOf('aria-labelledby="h-clicks"');
  return i < 0 ? "" : html.slice(i, html.indexOf("</section>", i));
};

test("Clicks you could win ranks the open fixes by their estimate, and says what each one assumes", () => {
  const { html, md } = render(REPORT, { dir: tmp(), mdFile: "r.md" }),
    s = sectionOf(html);
  assert.deepEqual(
    [...s.matchAll(/href="#(F-\d+)"/g)].map(x => x[1]),
    ["F-005", "F-002", "F-004", "F-007"],
    "most clicks first; a won't-fix finding and a fix with no estimate are left out",
  );
  assert.match(s, /\+210<small>a month<\/small>/, "rounded, since it's an estimate");
  assert.match(s, /130<small>at risk<\/small>/);
  assert.match(s, /If they moved one step up the results/);
  assert.match(s, /If they were clicked as often as your other pages at that position/);
  assert.match(s, /lose them while the pages are broken/);
  assert.match(s, /lose them while Google is kept out/);
  assert.match(s, /Estimates from your own click rates/);
  assert.match(s, /Don't add these up/);
  assert.match(s, /The other open fixes have no number, because nothing in your data says what they'd bring/);
  assert.ok(html.indexOf("h-todo") < html.indexOf("h-clicks") && html.indexOf("h-clicks") < html.indexOf("h-points"));
  const part = md.slice(md.indexOf("## Clicks you could win"));
  assert.match(part, /^## Clicks you could win\n[\s\S]*\*\*F-005\*\* · about \+210 clicks a month · Title F-005/);
});

test("the to-do list and each finding's card show the estimate and what it rests on; the order stays worst first", () => {
  const { html, md } = render(REPORT, { dir: tmp(), mdFile: "r.md" }),
    item = id => new RegExp(`<li[^>]*data-ref="${id}"[\\s\\S]*?</li>`).exec(html)[0],
    card = id => new RegExp(`<article class="f[^>]*id="${id}"[\\s\\S]*?</article>`).exec(html)[0];
  assert.match(item("F-002"), /<p class="gain"><span>Clicks<\/span><b class="keep">saves about 130 a month<\/b><\/p>/);
  assert.match(item("F-004"), /<small class="rate">about \+85 clicks a month<\/small>/);
  assert.ok(!/clicks a month/.test(item("F-001")));
  assert.deepEqual(
    [...html.matchAll(/<li[^>]*data-ref="(F-\d+)"/g)].map(x => x[1]),
    ["F-001", "F-002", "F-003", "F-004", "F-005", "F-007"],
  );
  assert.match(
    card("F-004"),
    /<p class="win"><b>Could win about 85 more clicks a month\.<\/b>[^<]*estimate, not a promise/,
  );
  assert.match(card("F-002"), /<p class="win"><b>Clicks at risk: about 130 a month\.<\/b>/);
  assert.ok(!/class="win"/.test(card("F-006")), "nothing to win on a finding that stays as it is");
  assert.match(md, /\*\*Could win about 210 more clicks a month\.\*\*/);
});

test("with no estimate there's no section and no numbers, and the score never moves", () => {
  const { clickGain, ...plain } = REPORT,
    a = render(plain, { dir: tmp(), mdFile: "r.md" }),
    b = render(REPORT, { dir: tmp(), mdFile: "r.md" });
  assert.equal(sectionOf(a.html), "");
  assert.ok(!a.md.includes("Clicks you could win") && !/class="win"/.test(a.html));
  assert.equal(a.model.overall.value, b.model.overall.value);
});
