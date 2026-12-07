// Limits say once how to connect Search Console when the reasons only say it isn't connected.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SKILL } from "./helpers.mjs";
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
