// @ts-check
// A crawl's report and the data files beside it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SKILL, tmp } from "./helpers.mjs";
import { render } from "../skills/seo-supervisor/scripts/render-report.mjs";

test("a crawl's report shows the account data beside it only when asked", () => {
  const crawl = JSON.parse(readFileSync(join(SKILL, "..", "..", "test", "golden", "fixture-site.crawl.json"), "utf8"));
  const dir = tmp();
  writeFileSync(
    join(dir, "google.json"),
    JSON.stringify({
      source: "google",
      site: "https://example-security.com",
      period: "Last 90 days, 2026-08-20 to 2026-11-17",
      traffic: { "/": { clicks: 9, impressions: 90 } },
      queries: [{ query: "website security checker", clicks: 9, impressions: 90, position: 2 }],
    }),
  );
  assert.ok(!render(crawl, { dir }).html.includes("website security checker"), "a crawl alone is as before");
  assert.ok(render(crawl, { dir, withData: true }).html.includes("website security checker"));
});
