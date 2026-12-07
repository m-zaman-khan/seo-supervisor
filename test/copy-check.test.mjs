// A wording pass over the audit may change words and drop repeats, never a fact.
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyCheck } from "../skills/seo-supervisor/scripts/copy-check.mjs";

const audit = () => ({
  summary: "Two blockers. At 480 searches a month, the pricing page matters most.",
  summaryParts: { next: "Fix F-001 first, then F-002." },
  findings: [
    {
      id: "F-001",
      rule: "META-01",
      severity: "high",
      count: 12,
      title: "12 titles are over 60 characters",
      what: "12 titles, for example `/pricing/` (72 characters).",
      fix: "Shorten them in `src/seo.ts`.",
      evidence: [{ url: "https://x.example/pricing/", detail: "72 characters" }],
    },
  ],
  decisions: [{ question: "Keep /old/?", options: ["Yes", "No, 301 it"] }],
  passed: [{ rule: "URL-04", title: "Canonicals", detail: "src/seo.ts:41" }],
  notes: ["Crawled 120 pages.", "Outside checks off."],
});

test("copy-check: rewording and cutting pass; a changed fact, a new number or a lost item fails", () => {
  const words = audit();
  words.summary = "Two blockers; the pricing page matters most.";
  words.findings[0].what = "12 titles run long, for example `/pricing/`.";
  words.decisions[0].options = ["Yes, keep it", "No, 301 it"];
  words.notes = ["Crawled 120 pages."];
  assert.deepEqual(copyCheck(audit(), words), []);

  const facts = audit();
  facts.findings[0].severity = "medium";
  facts.findings[0].evidence[0].url = "https://x.example/about/";
  facts.findings[0].what = "13 titles, for example `/pricing/`.";
  facts.decisions[0].options.push("Maybe");
  const out = copyCheck(audit(), facts).join("\n");
  assert.match(out, /severity: "high" became "medium"/);
  assert.match(out, /evidence\[0\]\.url/);
  assert.match(out, /what: adds 13/);
  assert.match(out, /options: 2 became 3/);
});

test("copy-check --save writes the before copy itself, so the pass needs no shell copy", async () => {
  const { writeFileSync, readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { SCRIPTS, node, tmp } = await import("./helpers.mjs");
  const dir = tmp(),
    after = join(dir, "seo-audit.json"),
    before = join(dir, "before-copy.json");
  writeFileSync(after, JSON.stringify(audit()));
  const args = [join(SCRIPTS, "copy-check.mjs"), "--before", before, "--after", after];
  assert.match((await node([...args, "--save"])).stdout, /saved .*before-copy\.json/);
  assert.deepEqual(JSON.parse(readFileSync(before, "utf8")), audit());
  assert.match((await node(args)).stdout, /words only/);
});
