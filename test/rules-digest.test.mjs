// @ts-check
// rules-digest.mjs: an audit reads one file of the rules that apply instead of every rule file whole, and fix mode
// reads only the rules it fixes. No rule is ever dropped; only notes on checks that found nothing are.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, SCRIPTS, SKILL, node, tmp } from "./helpers.mjs";
import { crawlerOnly } from "../skills/seo-supervisor/scripts/rules-digest.mjs";

const DIGEST = join(SCRIPTS, "rules-digest.mjs");
const ZERO = join(ROOT, "test", "golden", "fixture-zero.crawl.json");
const idsIn = text => [...text.matchAll(/^### ([A-Z]+-\d+) ·/gm)].map(m => m[1]);
const idsOf = dir =>
  readdirSync(join(SKILL, dir))
    .filter(f => f.endsWith(".md"))
    .flatMap(f => idsIn(readFileSync(join(SKILL, dir, f), "utf8")));
const digest = async (...args) => {
  const out = join(tmp(), "rules.md");
  const r = await node([DIGEST, ...args, "--out", out]);
  return { text: readFileSync(out, "utf8"), stdout: r.stdout };
};

test("an audit's digest keeps every rule and only the site types given, and is smaller than the files", async () => {
  const { text, stdout } = await digest("--crawl", ZERO, "--site-types", "services");
  assert.deepEqual(
    idsIn(text).sort(),
    [...idsOf("rules"), ...idsIn(readFileSync(join(SKILL, "site-types", "services.md"), "utf8"))].sort(),
  );
  assert.ok(!/^### (SHOP|LOCAL|TOOL)-/m.test(text), "no other site type");
  assert.match(text, /^### META-01 · .*\(rules\/metadata\.md:\d+\)$/m, "each heading names its file and line");
  const [, kb, of] = /, (\d+) KB of the (\d+) KB/.exec(stdout) || [];
  assert.ok(Number(kb) < 0.75 * Number(of), `${kb} KB of ${of} KB`);
});

test("notes on crawler checks that found nothing go; a check that fired keeps its note, and every Check and Fix line stays", async () => {
  const crawl = JSON.parse(readFileSync(ZERO, "utf8"));
  const fired = new Set(crawl.findings.map(f => f.check));
  const { text } = await digest("--crawl", ZERO);
  const rules = readdirSync(join(SKILL, "rules"))
    .filter(f => f.endsWith(".md"))
    .map(f => readFileSync(join(SKILL, "rules", f), "utf8"))
    .join("\n");
  // Rules that collapsed to "Passed in this crawl" keep only their heading; every other rule keeps its Check and Fix.
  const collapsed = new Set([...text.matchAll(/^### ([A-Z]+-\d+) .*\n- Passed in this crawl/gm)].map(m => m[1]));
  let rule = null;
  for (const line of rules.split("\n")) {
    rule = /^### ([A-Z]+-\d+) ·/.exec(line)?.[1] ?? (/^##? /.test(line) ? null : rule);
    if (/^- \*\*(Check|Fix):\*\*/.test(line) && !collapsed.has(rule))
      assert.ok(text.includes(line), `${rule} kept: ${line.slice(0, 60)}`);
  }
  assert.ok(collapsed.size > 0 && collapsed.size < 30, `${collapsed.size} rules collapsed`);
  const dropped = rules.split("\n").filter(l => l.trim() && !text.includes(l));
  assert.ok(dropped.length > 50, `${dropped.length} lines left out`);
  for (const l of dropped)
    assert.ok(
      !/^#/.test(l) && ![...l.matchAll(/`([a-z0-9-]+)`/g)].some(m => fired.has(m[1])),
      `a fired check's line: ${l.slice(0, 80)}`,
    );
});

test("a rule the crawler checks in full and passed shrinks to its heading; one with a finding stays whole", async () => {
  assert.ok(crawlerOnly("- **Check:** crawler `lang-missing` on every indexable page, listing the pages."));
  assert.ok(!crawlerOnly("- **Check:** crawler `url-format`. Code: route folders, slug generation."));
  assert.ok(!crawlerOnly("- **Check:** code: related-content components and the data behind them."));
  const crawl = JSON.parse(readFileSync(ZERO, "utf8"));
  const passing = join(tmp(), "c.json"),
    failing = join(tmp(), "c.json");
  writeFileSync(passing, JSON.stringify({ ...crawl, findings: [], passed: [{ rule: "META-05" }] }));
  writeFileSync(
    failing,
    JSON.stringify({ ...crawl, findings: [{ check: "lang-missing", rule: "META-05" }], passed: [] }),
  );
  const section = t => t.slice(t.indexOf("### META-05"), t.indexOf("### META-06"));
  assert.match(
    section((await digest("--crawl", passing)).text),
    /Passed in this crawl: the crawler checks it in full\.\n*$/,
  );
  assert.match(section((await digest("--crawl", failing)).text), /^- \*\*Check:\*\* crawler `lang-missing`/m);
});

test("--rules gives only those rules, in full, wherever they are; an unknown rule or site type stops it", async () => {
  const { text } = await digest("--rules", "meta-01,LOCAL-05");
  assert.deepEqual(idsIn(text), ["META-01", "LOCAL-05"]);
  const full = readFileSync(join(SKILL, "rules", "metadata.md"), "utf8");
  const meta01 = full.slice(full.indexOf("### META-01"), full.indexOf("### META-02")).trim().split("\n").slice(1);
  for (const l of meta01) assert.ok(text.includes(l), `in full: ${l.slice(0, 50)}`);
  await assert.rejects(digest("--rules", "META-99"), e => e.code === 2 && /no rule META-99/.test(e.stderr));
  await assert.rejects(
    digest("--site-types", "shop"),
    e => e.code === 2 && /no site type shop\. The types: /.test(e.stderr),
  );
});
