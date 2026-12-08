// Limits say once how to connect Search Console when the reasons only say it isn't connected.
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { SKILL, tmp } from "./helpers.mjs";
import { buildModel } from "../skills/seo-supervisor/scripts/report/model.mjs";

const audit = extra => ({
  site: { name: "X", url: "https://x.example", siteTypes: [] },
  run: { mode: "audit", date: "2026-12-08" },
  findings: [],
  passed: [],
  notChecked: [
    { rule: "INTENT-02", reason: "Needs Search Console data; Search Console isn't connected." },
    { rule: "LAUNCH-05", reason: "Needs Search Console data (not connected)." },
  ],
  ...extra,
});
const connectLine = m => m.notChecked.filter(n => n.area === "Search Console" && /google\.mjs guide/.test(n.reason));

test("limits: one line says how to connect Search Console, only when it isn't", () => {
  assert.equal(connectLine(buildModel(audit(), SKILL)).length, 1);
  assert.equal(connectLine(buildModel(audit({ traffic: { pages: [] } }), SKILL)).length, 0, "connected");
  assert.equal(connectLine(buildModel(audit({ notChecked: [] }), SKILL)).length, 0, "nothing waits on it");
});

test("limits: an off-site brand lookup the owner approved but the audit never ran shows, so the report doesn't look complete", () => {
  const dir = tmp(),
    brandLine = m =>
      m.notChecked.filter(n => n.rule === "AI-06" && /approved the off-site brand lookup/.test(n.reason));
  const settings = approved =>
    writeFileSync(join(dir, "settings.json"), JSON.stringify({ outsideChecks: { on: true, approved } }));
  settings(["speed", "brand"]);
  assert.equal(brandLine(buildModel(audit(), dir)).length, 1);
  assert.match(brandLine(buildModel(audit(), dir))[0].reason, /Trustpilot, Google reviews/);
  assert.equal(
    brandLine(buildModel(audit({ brandLookup: { date: "2026-12-08", sites: [] } }), dir)).length,
    0,
    "it ran",
  );
  settings(["speed"]);
  assert.equal(brandLine(buildModel(audit(), dir)).length, 0, "not approved");
  writeFileSync(join(dir, "settings.json"), JSON.stringify({ outsideChecks: true }));
  assert.equal(brandLine(buildModel(audit(), dir)).length, 1, "the older true means the default list, brand included");
  assert.equal(
    brandLine(buildModel(audit({ run: { mode: "review", date: "2026-12-08" } }), dir)).length,
    0,
    "a review",
  );
});
