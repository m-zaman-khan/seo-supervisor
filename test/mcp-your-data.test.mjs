import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmp } from "./helpers.mjs";
import { cleanupText, yourData } from "../mcp/your-data.mjs";
import { findingText } from "../mcp/summary.mjs";

const said = google => {
  const dir = tmp();
  writeFileSync(join(dir, "google.json"), JSON.stringify({ period: "Last 28 days", traffic: {}, ...google }));
  return yourData(dir);
};

test("Google Analytics visits are read from google.json's own field", () => {
  const t = said({ analytics: { "/pricing/": { sessions: 120, engaged: 80, keyEvents: 4 } } });
  assert.match(t, /Google Analytics, visits from search by landing page:\n- \/pricing\/: 120/);
});

test("one finding's text says what fixing it could win, from the owner's own numbers beside a quick audit", async () => {
  const dir = tmp(),
    O = "https://www.example.com",
    finding = { id: "C-001", check: "desc-missing", rule: "META-02", severity: "medium", title: "No description" };
  writeFileSync(
    join(dir, "seo-crawl.json"),
    JSON.stringify({
      tool: "seo-supervisor-crawler",
      crawledAt: "2026-12-17T10:00:00Z",
      startUrl: O + "/",
      siteOrigin: O,
      pages: [],
      passed: [],
      notChecked: [],
      findings: [{ ...finding, status: "open", category: "Metadata", what: "w", evidence: [{ url: O + "/a/" }] }],
    }),
  );
  assert.ok(!/clicks/.test(await findingText(dir, "C-001")));
  writeFileSync(
    join(dir, "google.json"),
    JSON.stringify({ site: O, clickGain: { pages: { "/a/": { now: 1, rate: 85, step: 0 } } } }),
  );
  assert.match(
    await findingText(dir, "C-001"),
    /Could win about 85 more clicks a month\. .*An estimate, not a promise/,
  );
});

test("clicks against the same days in earlier years, and the pages that lost most", () => {
  const t = said({
    yearly: {
      years: [
        { from: "2026-11-17", to: "2026-12-14", clicks: 1500 },
        { from: "2025-11-18", to: "2025-12-15", clicks: 1200 },
      ],
      pages: { months: ["2026-11"], drops: [{ path: "/a/", before: 200, after: 90 }] },
    },
  });
  assert.match(t, /The same days in earlier years: 1,200 clicks in 2025 \(\+25% since\)/);
  assert.match(t, /fewer clicks than a year before: \/a\/ 200 to 90/);
});

test("the target searches are part of the owner's own numbers", () => {
  const dir = tmp();
  writeFileSync(
    join(dir, "rankings.json"),
    JSON.stringify({
      date: "2026-12-15",
      phrases: [
        { phrase: "boiler repair", position: 3.2, before: 6.8, change: 3.6, page: "https://www.example.com/boilers/" },
        { phrase: "combi price", position: 9.6, before: 6.1, change: -3.5 },
        { phrase: "blocked drain", position: null },
      ],
    }),
  );
  const t = yourData(dir);
  assert.match(t, /Target searches \(Google's average position, 2026-12-15\):/);
  assert.match(t, /- "boiler repair": 3\.2, up 3\.6 in four weeks, \/boilers\//);
  assert.match(t, /- "combi price": 9\.6, down 3\.5/);
  assert.match(t, /- "blocked drain": no data/);
});

test("the cleanup list reads out each page, its facts and the suggestion, for the owner to decide", () => {
  const dir = tmp();
  assert.match(cleanupText(dir), /Run an audit first/);
  writeFileSync(
    join(dir, "page-cleanup.json"),
    JSON.stringify({ pages: [], notes: ["Search Console isn't connected"] }),
  );
  assert.match(cleanupText(dir), /No page needs it[\s\S]*Search Console isn't connected/);
  writeFileSync(
    join(dir, "page-cleanup.json"),
    JSON.stringify({
      pages: [
        { path: "/old/", action: "remove", facts: ["no impressions", "60 words of its own"] },
        { path: "/b-2/", action: "merge", into: "/b/", facts: ["88% the same as /b/"] },
      ],
      notes: [],
    }),
  );
  const t = cleanupText(dir);
  assert.match(t, /^Pages to improve, merge or remove \(2\)/);
  assert.match(t, /- \/old\/: remove\. no impressions · 60 words of its own/);
  assert.match(t, /- \/b-2\/: merge into \/b\/\. 88% the same as \/b\//);
  assert.match(t, /last resort/);
  assert.match(t, /question tool/);
});
