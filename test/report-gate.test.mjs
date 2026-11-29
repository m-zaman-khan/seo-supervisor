// @ts-check
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SCRIPTS, node, tmp } from "./helpers.mjs";
import { annotation } from "../skills/seo-supervisor/scripts/lib/cli.mjs";

const F = (id, severity, extra = {}) => ({
  id,
  severity,
  status: "open",
  category: "Crawling & indexing",
  rule: "CRAWL-07",
  title: `Title ${id}`,
  ...extra,
});
async function run(audit, args = []) {
  const dir = tmp(),
    file = join(dir, "seo-audit.json");
  writeFileSync(file, JSON.stringify({ site: { name: "S", url: "https://example.com" }, passed: [], ...audit }));
  try {
    const r = await node([join(SCRIPTS, "render-report.mjs"), file, ...args]);
    return { code: 0, out: r.stdout, err: r.stderr, dir };
  } catch (e) {
    return { code: e.code, out: e.stdout, err: e.stderr, dir };
  }
}
const findings = [
  F("F-001", "blocker", { title: "The home page is set to noindex" }),
  F("F-002", "high"),
  F("F-003", "medium"),
  F("F-004", "high", { status: "wont-fix" }),
  F("F-005", "blocker", { status: "fixed" }),
];

test("without --fail-on the exit code stays 0, whatever the audit found", async () => {
  assert.equal((await run({ findings })).code, 0);
});

test("--fail-on high exits 1 and names every open finding at high or worse on one line", async () => {
  const r = await run({ findings }, ["--fail-on", "high"]);
  assert.equal(r.code, 1);
  const lines = r.err.trim().split("\n");
  assert.equal(lines.length, 1, r.err);
  assert.match(lines[0], /F-001 blocker: The home page is set to noindex; F-002 high: Title F-002/);
  assert.doesNotMatch(lines[0], /F-003|F-004|F-005/, "medium, won't fix and fixed don't count");
  assert.ok(existsSync(join(r.dir, "seo-audit.html")), "the report is still written");
});

test("a level below every open finding passes, and says so", async () => {
  const r = await run({ findings: [F("F-001", "low")] }, ["--fail-on", "medium"]);
  assert.equal(r.code, 0);
  assert.match(r.out, /--fail-on medium passed/);
});

test("a rule or check named in --fail-on fails when it's open or couldn't be checked", async () => {
  const notChecked = [{ rule: "TRUST-07", area: "TRUST-07 Certificate", reason: "Pass --check-live." }],
    passed = [{ rule: "CRAWL-07", category: "Crawling & indexing", source: "crawler" }];
  for (const gate of ["TRUST-07", "cert-expired", "trust-07"]) {
    const r = await run({ findings: [], passed, notChecked }, ["--fail-on", gate]);
    assert.equal(r.code, 1, gate);
    assert.match(r.err, /TRUST-07 couldn't be checked: Pass --check-live\./);
  }
  const open = await run({ findings: [F("F-001", "low", { rule: "LINK-05" })] }, ["--fail-on", "high,LINK-05"]);
  assert.equal(open.code, 1);
  assert.match(open.err, /F-001 low/);
  assert.equal((await run({ findings: [], passed, notChecked }, ["--fail-on", "LINK-05"])).code, 0);
});

test("--fail-on exits 2 when the audit couldn't run, and on a value it doesn't know", async () => {
  const crawl = {
    tool: "seo-supervisor-crawler",
    version: "2.0.0",
    crawledAt: "2026-11-25T10:00:00Z",
    siteOrigin: "https://example.com",
    stats: { htmlPages: 0 },
    findings: [],
    passed: [],
    errors: [{ url: "https://example.com/", status: 0 }],
  };
  const down = await run(crawl, ["--fail-on", "high"]);
  assert.equal(down.code, 2);
  assert.match(down.err, /couldn't run.*no pages.*https:\/\/example\.com\/ answered nothing/);
  assert.equal((await run(crawl)).code, 0, "only the gate turns it into a failure");
  for (const bad of [
    ["--fail-on", "severe"],
    ["--fail-on"],
    ["--format", "github"],
    ["--fail-on", "high", "--format", "xml"],
  ]) {
    const r = await run({ findings }, bad);
    assert.equal(r.code, 2, bad.join(" "));
    assert.ok(!existsSync(join(r.dir, "seo-audit.html")), "stopped before writing");
  }
});

test("an annotation line is escaped as GitHub's toolkit escapes it", () => {
  assert.equal(
    annotation("error", "50% off\r\nnow", { file: "a,b:c.ts", line: 3, title: "SEO gate (--fail-on high,TRUST-07)" }),
    "::error file=a%2Cb%3Ac.ts,line=3,title=SEO gate (--fail-on high%2CTRUST-07)::50%25 off%0D%0Anow",
  );
  assert.equal(annotation("notice", "x", { file: undefined, line: undefined }), "::notice::x");
});

test("--format github prints each --fail-on reason as an error annotation, at its file and line when it has one", async () => {
  const withFile = [
    ...findings,
    F("F-006", "high", { title: "Late, title", evidence: [{ url: "/a" }, { file: "src/app/layout.tsx", line: 12 }] }),
  ];
  const r = await run({ findings: withFile }, ["--fail-on", "high", "--format", "github"]);
  assert.equal(r.code, 1);
  const lines = r.out.split("\n").filter(l => l.startsWith("::"));
  assert.deepEqual(lines, [
    "::error title=SEO gate (--fail-on high)::F-001 blocker: The home page is set to noindex",
    "::error title=SEO gate (--fail-on high)::F-002 high: Title F-002",
    "::error file=src/app/layout.tsx,line=12,title=SEO gate (--fail-on high)::F-006 high: Late, title",
  ]);
  assert.match(r.err, /--fail-on high failed: F-001/, "the one-line summary stays");
  const pass = await run({ findings: [F("F-001", "low")] }, ["--fail-on", "high", "--format", "github"]);
  assert.equal(pass.code, 0);
  assert.doesNotMatch(pass.out, /^::/m);
  const crawl = { tool: "seo-supervisor-crawler", siteOrigin: "https://example.com", stats: { htmlPages: 0 } };
  const down = await run({ ...crawl, findings: [], passed: [] }, ["--fail-on", "high", "--format", "github"]);
  assert.equal(down.code, 2);
  assert.match(down.out, /^::error title=SEO gate \(--fail-on high\)::.*couldn't run/m);
});

test("a check id with digits, like soft-404, is a check in --fail-on, not a rule ID", async () => {
  const r = await run({ findings: [F("F-001", "high", { check: "soft-404", rule: "CRAWL-03" })] }, [
    "--fail-on",
    "soft-404",
  ]);
  assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.err, /F-001/);
});

test("--fail-on refuses a rule ID the rule files don't define, so a typo can't pass the gate", async () => {
  const open = [F("F-001", "high", { rule: "TRUST-07" })];
  for (const typo of ["TRUST-7", "TRUST-99"]) {
    const r = await run({ findings: open }, ["--fail-on", typo]);
    assert.equal(r.code, 2, typo);
    assert.match(r.err, new RegExp(`got “${typo}”, which isn't a rule in rules/ or site-types/`));
  }
  assert.equal((await run({ findings: open }, ["--fail-on", "TRUST-07"])).code, 1);
});
