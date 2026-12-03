#!/usr/bin/env node
// @ts-check
// The rule text one job needs, in one file, so an audit doesn't read every rule file whole. Every rule that applies
// keeps its heading and its Check, Pass and Fix lines. What it leaves out: the site types the site isn't, and, in
// the rules the crawl checked, the notes on crawler checks that found nothing (the rule still applies; there's
// nothing to explain). A rule the crawl couldn't check stays in full.
// With --rules, only those rules, in full: for fix and review mode.
import { TOPICS, inTopic, topicOf } from "./lib/topics.mjs";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { isMain } from "./lib/is-main.mjs";
import { parseArgs } from "./lib/args.mjs";
import { Fail, runMain } from "./lib/cli.mjs";
import { CHECKS } from "./crawl/catalog.mjs";

const USAGE = `usage: node rules-digest.mjs [--crawl seo-audit/seo-crawl.json] [--site-types tools,content]
       [--rules META-01,URL-04] [--topic schema] [--out seo-audit/rules.md]
Writes the rule text this job needs to one file, and prints what it left out.
  --crawl       the crawl: notes on its crawler checks that found nothing are left out
  --site-types  the site's types, from site-types/: tools, local-business, content, services, ecommerce
  --rules       only these rules, in full (fix and review mode)
  --topic       only one area's rules, like schema, local or speed ("just check my schema")
  --out         where to write it (default seo-audit/rules.md)`;

const SKILL = new URL("../", import.meta.url);
const read = path => readFileSync(new URL(path, SKILL), "utf8");
const TYPES = readdirSync(new URL("site-types/", SKILL))
  .filter(f => f.endsWith(".md"))
  .map(f => f.slice(0, -3));
// A rule's own lines; the rest of a rule section describes how a script checks it.
const OWN = /^- \*\*(Check|Pass|Fix|Source|Sources|Severity|Never)\b[^*]*:\*\*/;

/**
 * The lines of one rule file to keep. fired: the crawler checks with findings. judged: the rules the crawl judged on
 * its own (passed or found, and not in its notChecked); only in those can a note on a check that found nothing go,
 * since a rule the crawl couldn't check is the auditor's to check by hand. Sub-bullets go with their parent.
 */
export function digestOf(path, { fired = null, judged = new Set(), rules = null } = {}) {
  const lines = read(path).split("\n");
  const out = [];
  let dropped = 0,
    rule = null,
    dropKids = false;
  lines.forEach((line, i) => {
    const heading = /^### ([A-Z]+-\d+) ·/.exec(line);
    if (heading) rule = heading[1];
    else if (/^#{1,6} /.test(line)) rule = null;
    if (rules) {
      if (rule && rules.has(rule)) out.push(heading ? `${line} (${path}:${i + 1})` : line);
      return;
    }
    if (heading) return out.push(`${line} (${path}:${i + 1})`);
    if (/^\s+\S/.test(line) && dropKids) return dropped++;
    if (/^\S/.test(line)) dropKids = false;
    // One-word check ids too: `orphan`, `nosnippet`.
    const ids = [...line.matchAll(/`([a-z0-9]+(?:-[a-z0-9]+)*)`/g)]
      .map(m => m[1])
      .filter(id => Object.hasOwn(CHECKS, id));
    if (fired && judged.has(rule) && !OWN.test(line) && ids.length && !ids.some(id => fired.has(id))) {
      dropKids = /^- /.test(line);
      return dropped++;
    }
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
  const args = parseArgs(argv, {
    flags: ["crawl", "site-types", "rules", "topic", "out"],
    positionals: 0,
    usage: USAGE,
  });
  const types = list(args["site-types"]);
  const unknown = types.filter(t => !TYPES.includes(t));
  if (unknown.length)
    throw new Fail(`rules-digest: no site type ${unknown.join(", ")}. The types: ${TYPES.join(", ")}.`);
  const topic = typeof args.topic === "string" ? topicOf(args.topic) : null;
  if (typeof args.topic === "string" && !topic)
    throw new Fail(`rules-digest: no topic "${args.topic}". The topics: ${Object.keys(TOPICS).join(", ")}.`);
  const rules = topic
    ? new Set(
        ["rules", "site-types"]
          .flatMap(d =>
            readdirSync(new URL(d + "/", SKILL))
              .filter(f => f.endsWith(".md"))
              .map(f => `${d}/${f}`),
          )
          .flatMap(f => [...read(f).matchAll(/^### ([A-Z]+-\d+) ·/gm)].map(m => m[1]))
          .filter(id => inTopic(id, topic)),
      )
    : list(args.rules).length
      ? new Set(list(args.rules).map(r => r.toUpperCase()))
      : null;
  let fired = null,
    judged = new Set();
  if (typeof args.crawl === "string") {
    const crawl = JSON.parse(readFileSync(resolve(args.crawl), "utf8"));
    if (crawl.tool !== "seo-supervisor-crawler") throw new Fail(`rules-digest: ${args.crawl} isn't a crawl file.`);
    fired = new Set((crawl.findings || []).map(f => f.check));
    const unchecked = new Set((crawl.notChecked || []).map(n => n.rule));
    judged = new Set(
      [...(crawl.passed || []), ...(crawl.findings || [])].map(x => x.rule).filter(r => r && !unchecked.has(r)),
    );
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
    const d = digestOf(f, { fired, judged, rules });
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
    : `# The rules for this audit\n\nEvery rule that applies, from the skill's rule files: rules/ and the site types ${types.length ? types.join(", ") : "(none given)"}. Each heading names its file and line, for the full text.${fired ? ` Left out: ${dropped} lines on crawler checks that found nothing in this crawl, only in rules the crawl checked; a rule it couldn't check is here in full. Their rules still apply.` : ""}`;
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
