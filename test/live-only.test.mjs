// An audit of the live site alone: rules that need the code or content files are named as such, not as forgotten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SKILL } from "./helpers.mjs";
import { buildModel } from "../skills/seo-supervisor/scripts/report/model.mjs";

const sample = () => JSON.parse(readFileSync(join(SKILL, "examples", "sample-audit.json"), "utf8"));

test("live site only: unjudged rules are listed as needing the code, and the score says what it covers", () => {
  const raw = sample();
  // Drop a few rules a crawl can't judge, as a live-only audit would leave them.
  raw.passed = (raw.passed || []).filter(p => !["CONTENT-01", "META-01"].includes(p.rule));
  const plain = buildModel(raw, SKILL);
  const live = buildModel({ ...raw, run: { ...raw.run, scope: "live" } }, SKILL);
  const line = m => m.notChecked.find(n => n.rule === null && /rules that/.test(n.area));
  assert.match(line(plain).reason, /no result/);
  assert.match(line(live).area, /need the code/);
  assert.match(line(live).reason, /Live site only/);
  assert.match(live.scoreNote, /Live site only/);
});
