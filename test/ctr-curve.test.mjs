import { test } from "node:test";
import assert from "node:assert/strict";
import { aboveCurve } from "../skills/seo-supervisor/scripts/report/ctr-curve.mjs";

test("pages clicked well above the site's own rate at their position; small samples are left out", () => {
  const t = {
    "/a/": { clicks: 30, impressions: 1000, position: 4.5 },
    "/b/": { clicks: 30, impressions: 1000, position: 5.1 },
    "/c/": { clicks: 90, impressions: 1000, position: 4.2 }, // 9% where the site usually gets 3%
    "/d/": { clicks: 40, impressions: 1000, position: 4.8 },
    "/e/": { clicks: 50, impressions: 80, position: 4.4 }, // too few impressions to judge
    "/f/": { clicks: 60, impressions: 1000, position: 1.2 }, // alone at position 1: nothing to compare with
  };
  const r = aboveCurve(t);
  assert.deepEqual(
    r.map(x => x.path),
    ["/c/"],
  );
  assert.equal(r[0].position, "4 to 5");
  assert.ok(Math.abs(r[0].usual - 0.035) < 1e-9);
  assert.deepEqual(aboveCurve({}), []);
});
