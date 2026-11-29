#!/usr/bin/env node
// @ts-check
// The rule text one job needs, in one file, so an audit doesn't read every rule file whole. Every rule that applies
// keeps its heading and its Check, Pass and Fix lines. What it leaves out: the site types the site isn't, and the
// notes on crawler checks that found nothing in this crawl (their rule still applies; there's nothing to explain).
// With --rules, only those rules, in full: for fix and review mode.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { isMain } from "./lib/is-main.mjs";
import { parseArgs } from "./lib/args.mjs";
import { Fail, runMain } from "./lib/cli.mjs";
import { CHECKS } from "./crawl/catalog.mjs";

const USAGE = `usage: node rules-digest.mjs [--crawl seo-audit/seo-crawl.json] [--site-types tools,content]
       [--rules META-01,URL-04] [--out seo-audit/rules.md]
Writes the rule text this job needs to one file, and prints what it left out.
  --crawl       the crawl: notes on its crawler checks that found nothing are left out
  --site-types  the site's types, from site-types/: tools, local-business, content, services, ecommerce
  --rules       only these rules, in full (fix and review mode)
  --out         where to write it (default seo-audit/rules.md)`;

const SKILL = new URL("../", import.meta.url);
const read = path => readFileSync(new URL(path, SKILL), "utf8");
const TYPES = readdirSync(new URL("site-types/", SKILL))
  .filter(f => f.endsWith(".md"))
  .map(f => f.slice(0, -3));
// A rule's own lines; the rest of a rule section describes how a script checks it.
const OWN = /^- \*\*(Check|Pass|Fix|Source|Sources|Severity|Never)\b[^*]*:\*\*/;
// A rule whose Check line names the crawler and nothing to read or ask: the crawl judges it in full.
const CRAWLER_ONLY = /^- \*\*Check:\*\* (the )?crawl(er)?\b|^- \*\*Check:\*\* on every indexable page the crawler\b/i,
  TO_READ =
    /\b(code|content|config|CI|owner|Search Console|field data|manual|template|spot-check|CDN|WAF|DNS|profile|component|layout|helper|data|review|ask)\b/i;
export const crawlerOnly = checkLine => CRAWLER_ONLY.test(checkLine) && !TO_READ.test(checkLine);

/**
 * The lines of one rule file to keep. fired: the crawler checks with findings, and passed: the rules the crawl
 * passed (null keeps every note).
 */
export function digestOf(path, { fired = null, passed = new Set(), rules = null } = {}) {
  const lines = read(path).split("\n");
  const out = [];
  let dropped = 0,
    rule = null,
    settled = false;
  lines.forEach((line, i) => {
    const heading = /^### ([A-Z]+-\d+) ·/.exec(line);
    if (heading) rule = heading[1];
    else if (/^##? /.test(line)) rule = null;
    if (rules) {
      if (rule && rules.has(rule)) out.push(heading ? `${line} (${path}:${i + 1})` : line);
      return;
    }
    if (heading) {
      const check = lines.slice(i + 1).find(l => l.startsWith("- **Check:**") || /^#/.test(l)) || "";
      settled = !!fired && passed.has(rule) && crawlerOnly(check);
      return out.push(
        `${line} (${path}:${i + 1})${settled ? "\n- Passed in this crawl: the crawler checks it in full." : ""}`,
      );
    }
    if (settled && rule && line.trim()) return dropped++;
    const ids = [...line.matchAll(/`([a-z0-9]+(?:-[a-z0-9]+)+)`/g)]
      .map(m => m[1])
      .filter(id => Object.hasOwn(CHECKS, id));
    if (fired && rule && !OWN.test(line) && ids.length && !ids.some(id => fired.has(id))) return dropped++;
    out.push(line);
  });
  return {
    text: out
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
    dropped,
  };
}

const list = v =>
  typeof v === "string"
    ? v
        .split(",")
        .map(s => s.trim())
        .filter(Boolean)
    : [];

function main(argv) {
  const args = parseArgs(argv, { flags: ["crawl", "site-types", "rules", "out"], positionals: 0, usage: USAGE });
  const types = list(args["site-types"]);
  const unknown = types.filter(t => !TYPES.includes(t));
  if (unknown.length)
    throw new Fail(`rules-digest: no site type ${unknown.join(", ")}. The types: ${TYPES.join(", ")}.`);
  const rules = list(args.rules).length ? new Set(list(args.rules).map(r => r.toUpperCase())) : null;
  let fired = null,
    passed = new Set();
  if (typeof args.crawl === "string") {
    const crawl = JSON.parse(readFileSync(resolve(args.crawl), "utf8"));
    if (crawl.tool !== "seo-supervisor-crawler") throw new Fail(`rules-digest: ${args.crawl} isn't a crawl file.`);
    fired = new Set((crawl.findings || []).map(f => f.check));
    passed = new Set((crawl.passed || []).map(p => p.rule));
  }
  const files = [
    ...readdirSync(new URL("rules/", SKILL))
      .filter(f => f.endsWith(".md"))
      .sort()
      .map(f => `rules/${f}`),
    // With --rules, a site type's rules are found wherever they are.
    ...(rules ? TYPES : types).map(t => `site-types/${t}.md`),
  ];
  let full = 0,
    dropped = 0;
  const parts = [];
  for (const f of files) {
    full += read(f).length;
    const d = digestOf(f, { fired, passed, rules });
    dropped += d.dropped;
    if (d.text) parts.push(`<!-- ${f} -->\n${d.text}`);
  }
  if (rules) {
    const found = new Set(
      parts
        .join("\n")
        .match(/^### [A-Z]+-\d+/gm)
        ?.map(h => h.slice(4)) || [],
    );
    const missing = [...rules].filter(r => !found.has(r));
    if (missing.length) throw new Fail(`rules-digest: no rule ${missing.join(", ")} in the rule files.`);
  }
  const head = rules
    ? `# Rules ${[...rules].join(", ")}\n\nIn full, from the skill's rule files. Each heading names its file and line.`
    : `# The rules for this audit\n\nEvery rule that applies, from the skill's rule files: rules/ and the site types ${types.length ? types.join(", ") : "(none given)"}. Each heading names its file and line, for the full text.${fired ? ` Left out: ${dropped} lines on crawler checks that found nothing in this crawl, and on rules the crawl passed and checks in full. Their rules still apply.` : ""}`;
  const text = `${head}\n\n${parts.join("\n\n")}\n`;
  const out = resolve(typeof args.out === "string" ? args.out : "seo-audit/rules.md");
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, text);
  const kb = n => `${Math.round(n / 1024)} KB`;
  console.log(
    `rules-digest: wrote ${out}, ${kb(text.length)} of the ${kb(full)} in those files${fired ? `; ${dropped} lines on crawler checks that found nothing left out` : ""}.`,
  );
  return 0;
}

if (isMain(import.meta.url)) await runMain(() => main(process.argv.slice(2)));
