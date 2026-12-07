#!/usr/bin/env node
// @ts-check
// Merges the rule-judge helpers' results (seo-audit/judge/*.json) into seo-audit.json. Each file may judge only the
// rules its group lists; anything else is refused. A rule the audit already has a result for keeps it, new findings
// take the next free IDs, and the rules still unjudged are printed. Reads and writes local files only.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isMain } from "./lib/is-main.mjs";
import { parseArgs } from "./lib/args.mjs";
import { Fail, runMain } from "./lib/cli.mjs";
import { SEV } from "./lib/score.mjs";
import { RULES } from "./crawl/catalog.mjs";
import { unreported } from "./report/model.mjs";
import { topicOf } from "./lib/topics.mjs";

const USAGE = `Usage: node merge-judged.mjs --audit seo-audit/seo-audit.json [--dir seo-audit/judge]`;
const text = v => typeof v === "string" && v.trim() !== "";
const arr = v => (Array.isArray(v) ? v : []);
// A rule's area from its prefix, as the crawler's rules name it; the rules no crawler check covers fill the rest.
// The report's area names (report/overview.mjs) for the rule files the crawler's catalog doesn't name, or names by
// one of its checks (SHOP-05's product schema).
const AREA = {
  INTENT: "Search intent",
  BLOG: "Blog & guides",
  SVC: "Services",
  TOOL: "Interactive tools",
  SHOP: "E-commerce",
};
for (const [id, [, area]] of Object.entries(RULES)) AREA[id.split("-")[0]] ??= area;
const proof = e => e && (text(e.url) || (text(e.file) && Number.isInteger(e.line)));

/** @param {any} audit @param {{ file: string, json: any }[]} results */
export function mergeJudged(audit, results) {
  const said = new Set([...arr(audit.passed), ...arr(audit.findings), ...arr(audit.notChecked)].map(x => x?.rule));
  let next = Math.max(0, ...arr(audit.findings).map(f => Number(/^F-(\d+)$/.exec(f?.id)?.[1]) || 0)) + 1;
  const refused = [],
    counts = { findings: 0, passed: 0, notChecked: 0, related: 0 };
  const out = {
    findings: [...arr(audit.findings)],
    passed: [...arr(audit.passed)],
    notChecked: [...arr(audit.notChecked)],
  };
  for (const { file, json } of results) {
    const mine = new Set(arr(json?.rules).filter(text));
    const ok = (x, kind) => {
      const why = !mine.has(x?.rule)
        ? `${x?.rule ?? "no rule"} isn't in this group`
        : said.has(x.rule)
          ? null // already judged: the audit's result stands
          : kind === "findings" && !(SEV.includes(x.severity) && text(x.title) && arr(x.evidence).some(proof))
            ? "a finding needs a severity, a title and evidence with a url or a file and line"
            : kind === "passed" && !(text(x.title) && text(x.detail))
              ? "a pass needs a title and its proof in detail"
              : kind === "notChecked" && !text(x.reason)
                ? "not checked needs a reason"
                : "";
      if (why) refused.push(`${file}: ${why}`);
      return why === "";
    };
    const failing = new Set(arr(json?.findings).map(f => f?.rule));
    for (const f of arr(json?.findings).filter(f => ok(f, "findings"))) {
      out.findings.push({
        ...f,
        id: `F-${String(next++).padStart(3, "0")}`,
        category: text(f.category) ? f.category : AREA[f.rule.split("-")[0]] || "Other",
        status: f.severity === "needs-decision" ? "needs-decision" : "open",
      });
      counts.findings++;
    }
    for (const p of arr(json?.passed).filter(p => !failing.has(p?.rule) && ok(p, "passed"))) {
      out.passed.push({ ...p, category: text(p.category) ? p.category : AREA[p.rule.split("-")[0]] || "Other" });
      counts.passed++;
    }
    for (const n of arr(json?.notChecked).filter(n => !failing.has(n?.rule) && ok(n, "notChecked"))) {
      out.notChecked.push({ area: text(n.area) ? n.area : n.rule, ...n });
      counts.notChecked++;
    }
    // A rule whose cause a finding already covers: named in that finding as "Related:", as report-format.md says.
    for (const x of arr(json?.related)) {
      const f = out.findings.find(o => o.id === x?.finding);
      if (!mine.has(x?.rule) || !f) {
        refused.push(
          `${file}: related ${x?.rule ?? "no rule"} → ${x?.finding ?? "no finding"} isn't this group's or isn't a finding`,
        );
        continue;
      }
      const now = /Related:\s*([^.]*)/.exec(String(f.what ?? ""));
      f.what = now
        ? String(f.what).replace(now[0], `${now[0]}, ${x.rule}`)
        : `${String(f.what ?? "").trim()} Related: ${x.rule}.`.trim();
      counts.related++;
    }
    for (const r of mine) said.add(r);
  }
  const merged = { ...audit, ...out };
  return {
    audit: merged,
    counts,
    refused,
    left: unreported(merged, topicOf(String(audit.run?.topic ?? ""))).ids,
  };
}

const main = argv => {
  const a = parseArgs(argv, { flags: ["audit", "dir"], positionals: 0, usage: USAGE });
  if (typeof a.audit !== "string") throw new Fail(USAGE);
  const file = resolve(a.audit),
    dir = resolve(typeof a.dir === "string" ? a.dir : join(file, "..", "judge"));
  const read = f => {
    try {
      return JSON.parse(readFileSync(f, "utf8"));
    } catch (e) {
      throw new Fail(`merge-judged: can't read ${f} (${e.message}).`);
    }
  };
  let names;
  try {
    names = readdirSync(dir)
      .filter(n => n.endsWith(".json"))
      .sort();
  } catch {
    throw new Fail(`merge-judged: no folder ${dir}. The helpers write their results there.`);
  }
  const r = mergeJudged(
    read(file),
    names.map(n => ({ file: n, json: read(join(dir, n)) })),
  );
  writeFileSync(file, JSON.stringify(r.audit, null, 2));
  console.log(
    `merge-judged: ${r.counts.findings} finding(s), ${r.counts.passed} pass(es), ${r.counts.notChecked} not checked and ${r.counts.related} related to a finding already there, from ${names.length} file(s) into ${file}.`,
  );
  for (const x of r.refused) console.log(`refused: ${x}`);
  console.log(r.left.length ? `still not judged: ${r.left.join(", ")}` : "every rule that applies is judged.");
};

if (isMain(import.meta.url)) await runMain(() => main(process.argv.slice(2)));
