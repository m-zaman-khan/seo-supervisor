import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmp } from "./helpers.mjs";
import { loadSources } from "../skills/seo-supervisor/scripts/report/sources.mjs";
import { searchTraffic } from "../skills/seo-supervisor/scripts/report/traffic.mjs";
import { readHistory, yearly } from "../skills/seo-supervisor/scripts/google/history.mjs";
import { shiftDay } from "../skills/seo-supervisor/scripts/google/search-reads.mjs";

const END = "2026-12-14";
// Search Console as a function: 10 clicks a day from `first` on, and per month one page and one search.
function fake({ first = "2025-01-01", fail = () => null, top = null } = {}) {
  const asked = [];
  const sa = async body => {
    const d = body.dimensions.join();
    asked.push(`${d} ${body.startDate} ${body.endDate}`);
    const e = fail(d, body);
    if (e) throw e;
    if (d === "date") {
      const rows = [];
      for (let x = body.startDate > first ? body.startDate : first; x <= body.endDate; x = shiftDay(x, 1))
        if (!x.endsWith("-05")) rows.push({ keys: [x], clicks: 10, impressions: 200, ctr: 0.05, position: 4.04 });
      return { rows };
    }
    if (top && d === "page") return { rows: top(body) };
    return {
      rows: [
        {
          keys: [d === "page" ? "https://www.example.com/a/" : "widgets"],
          clicks: 30,
          impressions: 600,
          ctr: 0.05,
          position: 3.26,
        },
      ],
    };
  };
  const notes = [];
  const attempt = async (what, api, fn) => {
    try {
      return await fn();
    } catch (e) {
      notes.push(`${what}: ${e.message}`);
    }
  };
  const c = { attempt, notes, sa, endDate: END, pathOf: u => new URL(u).pathname, prop: "sc-domain:example.com" };
  return { c, asked, notes };
}

test("the first fetch saves every day and full month Google still has; the next asks only for new months", async () => {
  const one = fake(),
    h = await readHistory(one.c, null);
  assert.equal(h.source, "search-console-history");
  assert.equal(h.property, "sc-domain:example.com");
  const days = Object.keys(h.days).sort();
  assert.equal(days.at(-1), END);
  assert.equal(days.length, 480, "16 months of days");
  assert.deepEqual(h.days["2026-12-01"], [10, 200, 4]);
  assert.deepEqual(h.days["2026-12-05"], [0, 0, null], "a day Google gives no row had no impressions");
  const months = Object.keys(h.months).sort();
  assert.equal(months[0], "2025-09", "August 2025 is only partly there, so it's left out");
  assert.equal(months.at(-1), "2026-11", "December isn't over");
  assert.deepEqual(h.months["2026-11"], { pages: [["/a/", 30, 600, 3.3]], searches: [["widgets", 30, 600, 3.3]] });
  assert.ok(one.asked.includes("page 2026-11-01 2026-11-30"));

  const two = fake(),
    old = { ...h, months: { ...h.months } };
  delete old.months["2026-11"];
  const again = await readHistory(two.c, old);
  assert.deepEqual(
    two.asked.filter(a => !a.startsWith("date")),
    ["page 2026-11-01 2026-11-30", "query 2026-11-01 2026-11-30"],
  );
  assert.deepEqual(Object.keys(again.months).sort(), months);
});

test("days and months older than Google keeps stay in the history", async () => {
  const old = {
    source: "search-console-history",
    property: "sc-domain:example.com",
    days: { "2023-05-01": [7, 70, 2] },
    months: { "2023-05": { pages: [["/old/", 5, 50, 2]], searches: [] } },
  };
  const h = await readHistory(fake().c, old);
  assert.deepEqual(h.days["2023-05-01"], [7, 70, 2]);
  assert.deepEqual(h.months["2023-05"].pages, [["/old/", 5, 50, 2]]);
  assert.ok(h.months["2026-11"]);
});

test("months before the site had any data aren't asked for", async () => {
  const f = fake({ first: "2026-10-10" }),
    h = await readHistory(f.c, null);
  assert.deepEqual(Object.keys(h.months), ["2026-11"], "October is only partly there");
  assert.equal(Object.keys(h.days).sort()[0], "2026-10-10");
  assert.equal(f.asked.length, 3);
});

test("a refusal part way keeps the months already read, with a note", async () => {
  let pages = 0;
  const f = fake({ fail: d => (d === "page" && ++pages > 2 ? new Error("quota") : null) });
  const h = await readHistory(f.c, null);
  assert.equal(Object.keys(h.months).length, 2);
  assert.match(f.notes.join(), /quota/);
  const none = fake({ fail: () => new Error("down") }),
    old = { days: { "2025-12-01": [1, 2, 3] }, months: {} };
  assert.deepEqual((await readHistory(none.c, old)).days, old.days);
});

test("another property than last time is noted, since its numbers can differ", async () => {
  const f = fake(),
    h = await readHistory(f.c, { property: "https://www.example.com/", days: {}, months: {} });
  assert.equal(h.property, "sc-domain:example.com");
  assert.match(f.notes.join(), /https:\/\/www\.example\.com\/.*sc-domain:example\.com/);
});

const filled = (from, to, clicks) => {
  const days = {};
  for (let d = from; d <= to; d = shiftDay(d, 1)) days[d] = [clicks(d), 100, 5];
  return days;
};

test("the period against the same days a year and two years before, from the same weekday", () => {
  const history = {
    days: filled("2024-09-01", END, d => (d < "2025-06-01" ? 5 : d < "2026-06-01" ? 10 : 8)),
    months: {},
  };
  const y = yearly(history, "2026-11-17", END);
  assert.deepEqual(y.years, [
    { from: "2026-11-17", to: END, clicks: 224, impressions: 2800 },
    { from: "2025-11-18", to: "2025-12-15", clicks: 280, impressions: 2800 },
    { from: "2024-11-19", to: "2024-12-16", clicks: 140, impressions: 2800 },
  ]);
  assert.equal(new Date("2026-11-17").getUTCDay(), new Date("2025-11-18").getUTCDay());
  assert.equal(y.pages, null, "no full months saved");
});

test("a year with a missing day isn't compared, and no earlier year means nothing to show", () => {
  const history = { days: filled("2025-11-20", END, () => 10), months: {} };
  assert.equal(yearly(history, "2026-11-17", END), null);
  assert.equal(
    yearly({ days: filled("2024-01-01", END, () => 10), months: {} }, "2025-10-01", END),
    null,
    "over a year",
  );
});

test("pages that lost most against the same full months a year before", () => {
  const month = (...pages) => ({ pages, searches: [] });
  const history = {
    days: filled("2025-01-01", END, () => 10),
    months: {
      "2025-10": month(["/a/", 100, 1, 1], ["/b/", 40, 1, 1], ["/gone/", 30, 1, 1]),
      "2025-11": month(["/a/", 100, 1, 1], ["/b/", 40, 1, 1]),
      "2026-09": month(["/a/", 1, 1, 1]),
      "2026-10": month(["/a/", 50, 1, 1], ["/b/", 41, 1, 1]),
      "2026-11": month(["/a/", 40, 1, 1], ["/b/", 35, 1, 1]),
    },
  };
  assert.deepEqual(yearly(history, "2026-11-17", END).pages, {
    months: ["2026-10", "2026-11"],
    drops: [
      { path: "/a/", before: 200, after: 90 },
      { path: "/gone/", before: 30, after: 0 },
    ],
  });
});

test("a page missing from a month cut at 1,000 pages counts as its last page, not as 0", () => {
  const cut = Array.from({ length: 1000 }, (_, i) => [`/p${i}/`, 2000 - i, 1, 1]);
  const history = {
    days: filled("2025-01-01", END, () => 10),
    months: {
      "2025-11": { pages: [["/x/", 1100, 1, 1]], searches: [] },
      "2026-11": { pages: cut, searches: [] },
    },
  };
  assert.deepEqual(yearly(history, "2026-11-17", END).pages.drops, []);
});

test("the report says how the same days went in earlier years, and which pages lost most, from google.json", () => {
  const dir = tmp();
  writeFileSync(
    join(dir, "google.json"),
    JSON.stringify({
      site: "https://www.example.com",
      yearly: {
        years: [
          { from: "2026-11-17", to: END, clicks: 1500, impressions: 9 },
          { from: "2025-11-18", to: "2025-12-15", clicks: 1200, impressions: 9 },
          { from: "2024-11-19", to: "2024-12-16", clicks: 0, impressions: 0 },
        ],
        pages: { months: ["2026-10", "2026-11"], drops: [{ path: "/a/", before: 200, after: 90 }] },
      },
    }),
  );
  const { raw } = loadSources({ site: { url: "https://www.example.com" } }, dir);
  const lines = searchTraffic({ raw }, { linked: [] }).searchLines().join("\n");
  assert.match(
    lines,
    /Search clicks against the same 28 days in earlier years: 1,500 now · 1,200 in 2025 \(\+25% since\) · 0 in 2024/,
  );
  assert.match(lines, /Pages with fewer search clicks than a year before \(Oct and Nov 2026\): \/a\/ 200 → 90/);
});
