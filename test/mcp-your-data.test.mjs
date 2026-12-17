import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmp } from "./helpers.mjs";
import { yourData } from "../mcp/your-data.mjs";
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
