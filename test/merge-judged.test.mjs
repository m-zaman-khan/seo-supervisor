// The rule-judge helpers' results merged into the audit: only their own rules, with proof, never over a result the
// audit already has, and new findings numbered after the last.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeJudged } from "../skills/seo-supervisor/scripts/merge-judged.mjs";

test("merge-judged: own rules only, proof required, existing results kept, IDs continue", () => {
  const audit = {
    site: { siteTypes: [] },
    run: { mode: "audit" },
    findings: [{ id: "F-007", rule: "META-01", severity: "low", title: "t", category: "Metadata" }],
    passed: [{ rule: "URL-04", title: "Canonicals", category: "URLs & canonicals", source: "crawler" }],
    notChecked: [],
  };
  const r = mergeJudged(audit, [
    {
      file: "rules-1.json",
      json: {
        rules: ["TRUST-04", "TRUST-03", "URL-04", "LINK-08"],
        findings: [
          {
            rule: "TRUST-04",
            severity: "medium",
            title: "No named owner",
            evidence: [{ url: "https://x.example/about/" }],
          },
          { rule: "TRUST-03", severity: "low", title: "No proof given", evidence: [{ detail: "none" }] },
          { rule: "META-02", severity: "low", title: "Not mine", evidence: [{ url: "https://x.example/" }] },
        ],
        passed: [
          { rule: "URL-04", title: "Already judged by the crawler", detail: "x" },
          { rule: "TRUST-04", title: "Also failing", detail: "x" },
        ],
        notChecked: [{ rule: "LINK-08", reason: "No HTML sitemap page on a site this size; doesn't apply." }],
      },
    },
  ]);
  const ids = r.audit.findings.map(f => `${f.id} ${f.rule} ${f.category} ${f.status}`);
  assert.deepEqual(ids, ["F-007 META-01 Metadata undefined", "F-008 TRUST-04 Trust & security open"]);
  assert.equal(r.audit.passed.length, 1, "the crawler's pass stands, and a failing rule isn't also passed");
  assert.deepEqual(r.audit.notChecked, [
    { area: "LINK-08", rule: "LINK-08", reason: "No HTML sitemap page on a site this size; doesn't apply." },
  ]);
  assert.deepEqual(r.counts, { findings: 1, passed: 0, notChecked: 1, related: 0 });
  assert.equal(r.refused.length, 2);
  assert.match(r.refused.join("\n"), /evidence with a url/);
  assert.match(r.refused.join("\n"), /META-02 isn't in this group/);
  assert.ok(!r.left.includes("TRUST-04") && !r.left.includes("LINK-08"), "judged rules leave the to-do list");
  assert.ok(r.left.includes("TRUST-03"), "a refused result leaves its rule unjudged");
});

test("merge-judged: a rule whose cause a finding already covers is named in it as Related", () => {
  const audit = {
    site: { siteTypes: [] },
    run: { mode: "audit" },
    findings: [{ id: "F-001", rule: "CRAWL-07", severity: "high", title: "3 broken links", what: "Found on 3 pages." }],
    passed: [],
    notChecked: [],
  };
  const r = mergeJudged(audit, [
    {
      file: "rules-2.json",
      json: {
        rules: ["LINK-04", "LINK-07"],
        related: [
          { rule: "LINK-04", finding: "F-001" },
          { rule: "LINK-07", finding: "F-099" },
        ],
      },
    },
  ]);
  assert.equal(r.audit.findings[0].what, "Found on 3 pages. Related: LINK-04.");
  assert.equal(r.counts.related, 1);
  assert.match(r.refused.join("\n"), /LINK-07 → F-099/);
  assert.ok(!r.left.includes("LINK-04") && r.left.includes("LINK-07"));
});
