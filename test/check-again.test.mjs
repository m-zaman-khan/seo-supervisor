// A fix's "check again" line: when Google is likely to have seen it, or what to do before that.
import { test } from "node:test";
import assert from "node:assert/strict";
import { againOf } from "../skills/seo-supervisor/scripts/report/format.mjs";

test("check again: two weeks after a live fix, four for a site move, and deploy first for a local one", () => {
  assert.match(
    againOf({ rule: "META-01", fixed: { verifiedOn: "production" } }, "2026-12-04"),
    /^Look again in Search Console from 18 Dec 2026: /,
  );
  assert.match(againOf({ rule: "URL-07", fixed: { verifiedOn: "production" } }, "2026-12-04"), /from 1 Jan 2027/);
  assert.match(
    againOf({ rule: "META-01", fixed: { verifiedOn: "local" } }, "2026-12-04"),
    /Once it's live, re-crawl .*--fresh, then look again/,
  );
  assert.equal(againOf({ rule: "META-01", fixed: {} }, "2026-12-04"), "");
});
