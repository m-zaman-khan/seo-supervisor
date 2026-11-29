// Each script holds one job (CONTRIBUTING.md), so none passes 1,000 lines. The finding catalog is the findings' own
// text, one entry each, so it has a cap of its own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SCRIPTS } from "./helpers.mjs";

const MAX = 1000,
  CAPS = { "crawl/catalog.mjs": 2000 };

test("no script is over 1,000 lines, and the finding catalog isn't over 2,000", () => {
  const over = readdirSync(SCRIPTS, { recursive: true })
    .map(f => String(f).replace(/\\/g, "/"))
    .filter(f => f.endsWith(".mjs"))
    .map(f => [f, readFileSync(join(SCRIPTS, f), "utf8").split("\n").length])
    .filter(([f, n]) => n > (CAPS[f] ?? MAX));
  assert.deepEqual(over, [], "split the file by job, as round 11 did (see CONTRIBUTING.md)");
});
