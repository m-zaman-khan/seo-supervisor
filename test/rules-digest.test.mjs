// @ts-check
// rules-digest.mjs: an audit reads one file of the rules that apply instead of every rule file whole, and fix mode
// reads only the rules it fixes. No rule is ever dropped; only notes on checks that found nothing, in rules the crawl
// checked, are.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT, SCRIPTS, SKILL, node, tmp } from "./helpers.mjs";

const DIGEST = join(SCRIPTS, "rules-digest.mjs");
const SITE = join(ROOT, "test", "golden", "fixture-site.crawl.json");
const idsIn = text => [...text.matchAll(/^### ([A-Z]+-\d+) ·/gm)].map(m => m[1]);
const ruleText = readdirSync(join(SKILL, "rules"))
  .filter(f => f.endsWith(".md"))
  .map(f => readFileSync(join(SKILL, "rules", f), "utf8"))
  .join("\n");
// Each rule's lines, from its heading to the next heading of any level.
const sections = text => {
  const out = new Map();
  let rule = null;
  for (const line of text.split("\n")) {
    const h = /^### ([A-Z]+-\d+) ·/.exec(line);
    rule = h ? h[1] : /^(#{1,6} |<!-- )/.test(line) ? null : rule; // a heading, or the digest's file marker
    if (rule && !h && line.trim()) out.set(rule, [...(out.get(rule) || []), line]);
  }
  return out;
};
const digest = async (...args) => {
  const out = join(tmp(), "rules.md");
  const r = await node([DIGEST, ...args, "--out", out]);
  return { text: readFileSync(out, "utf8"), stdout: r.stdout };
};

test("an audit's digest keeps every rule and only the site types given, and is smaller than the files", async () => {
  const { text, stdout } = await digest("--crawl", SITE, "--site-types", "services");
  const services = idsIn(readFileSync(join(SKILL, "site-types", "services.md"), "utf8"));
  assert.deepEqual(idsIn(text).sort(), [...idsIn(ruleText), ...services].sort());
  assert.ok(!/^### (SHOP|LOCAL|TOOL)-/m.test(text), "no other site type");
  assert.match(text, /^### META-01 · .*\(rules\/metadata\.md:\d+\)$/m, "each heading names its file and line");
  const [, kb, of] = /, (\d+) KB of the (\d+) KB/.exec(stdout) || [];
  assert.ok(Number(kb) < 0.9 * Number(of), `${kb} KB of ${of} KB`);
});

test("only notes on checks that found nothing go, only in rules the crawl checked, and every Check, Pass and Fix stays", async () => {
  const crawl = JSON.parse(readFileSync(SITE, "utf8"));
  const fired = new Set(crawl.findings.map(f => f.check)),
    unchecked = new Set(crawl.notChecked.map(n => n.rule));
  const { text } = await digest("--crawl", SITE);
  const kept = sections(text);
  let dropped = 0;
  for (const [rule, lines] of sections(ruleText))
    for (const line of lines) {
      if (kept.get(rule)?.includes(line)) continue;
      dropped++;
      assert.ok(!unchecked.has(rule), `${rule} isn't checked by the crawl, so it stays whole: ${line.slice(0, 60)}`);
      assert.doesNotMatch(line, /^- \*\*(Check|Pass|Fix)/, `${rule}'s own line`);
      assert.ok(
        ![...line.matchAll(/`([a-z0-9-]+)`/g)].some(m => fired.has(m[1])),
        `a check that fired: ${line.slice(0, 60)}`,
      );
    }
  assert.ok(dropped > 20, `${dropped} lines left out`);
  for (const rule of ["REND-11", "URL-07", "CRAWL-09", "AI-02"])
    assert.deepEqual(kept.get(rule), sections(ruleText).get(rule), `${rule}, in this crawl's notChecked, stays whole`);
  assert.deepEqual(kept.get("LINK-06"), sections(ruleText).get("LINK-06"), "its own Pass lines stay");
});

test("a heading that isn't a rule ends the rule above it, so its lines are never taken for that rule's notes", async () => {
  const { text } = await digest("--crawl", SITE);
  const rendering = readFileSync(join(SKILL, "rules", "rendering.md"), "utf8");
  const other = [...rendering.matchAll(/^###? (?![A-Z]+-\d+ ·)(.+)$/gm)].map(m => m[0]);
  assert.ok(other.length > 0, "rendering.md has headings that aren't rules");
  for (const h of other) {
    const own = rendering.slice(rendering.indexOf(h) + h.length).split(/\n#{1,6} /)[0];
    for (const line of own.split("\n").filter(l => l.trim()))
      assert.ok(text.includes(line), `${h}: ${line.slice(0, 50)}`);
  }
});

test("--rules gives only those rules, in full, wherever they are; an unknown rule or site type stops it", async () => {
  const { text } = await digest("--rules", "meta-01,LOCAL-05");
  assert.deepEqual(idsIn(text), ["META-01", "LOCAL-05"]);
  assert.deepEqual(sections(text).get("META-01"), sections(ruleText).get("META-01"), "in full");
  await assert.rejects(digest("--rules", "META-99"), e => e.code === 2 && /no rule META-99/.test(e.stderr));
  await assert.rejects(
    digest("--site-types", "shop"),
    e => e.code === 2 && /no site type shop\. The types: /.test(e.stderr),
  );
});

test("rules-digest --audit: only the rules the audit hasn't judged, split into balanced groups for helpers", async () => {
  const { writeFileSync, readFileSync, readdirSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { SCRIPTS, node, tmp } = await import("./helpers.mjs");
  const dir = tmp();
  writeFileSync(
    join(dir, "seo-audit.json"),
    JSON.stringify({
      site: { siteTypes: [] },
      run: { mode: "audit" },
      findings: [{ rule: "META-01", severity: "low" }],
      passed: [{ rule: "URL-04", source: "crawler" }],
      notChecked: [{ rule: "PERF-01", reason: "no key" }],
    }),
  );
  const r = await node([join(SCRIPTS, "rules-digest.mjs"), "--audit", join(dir, "seo-audit.json"), "--split", "3"]);
  assert.match(r.stdout, /not judged yet/);
  const files = readdirSync(dir)
    .filter(f => /^rules-\d\.md$/.test(f))
    .sort();
  assert.deepEqual(files, ["rules-1.md", "rules-2.md", "rules-3.md"]);
  const all = files.map(f => readFileSync(join(dir, f), "utf8")).join("\n");
  for (const done of ["META-01", "URL-04", "PERF-01"]) assert.doesNotMatch(all, new RegExp(`### ${done} `), done);
  assert.match(all, /### TRUST-04 /);
  const listed = files.flatMap(f => /^Rules: (.*)$/m.exec(readFileSync(join(dir, f), "utf8"))[1].split(", "));
  assert.equal(new Set(listed).size, listed.length, "no rule in two groups");
  // The helpers have no web search, so the rules that need it go to the main session's own file.
  const lead = readFileSync(join(dir, "rules-lead.md"), "utf8");
  assert.deepEqual(/^Rules: (.*)$/m.exec(lead)[1].split(", ").sort(), ["AI-06", "INTENT-01", "INTENT-05"]);
  assert.match(lead, /### AI-06 [\s\S]*### INTENT-01 /);
  assert.match(lead, /write rules-lead\.json beside the group files/);
  for (const id of ["INTENT-01", "INTENT-05", "AI-06"]) assert.ok(!listed.includes(id), `${id} isn't a helper's`);
  assert.match(r.stdout, /rules-lead\.md \(3, for you: they need web search\)/);
  await assert.rejects(
    node([join(SCRIPTS, "rules-digest.mjs"), "--audit", join(dir, "seo-audit.json"), "--split", "9"]),
  );
});
