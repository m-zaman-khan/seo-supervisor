#!/usr/bin/env node
// @ts-check
// Checks that a wording pass over seo-audit.json changed words only. Everything but the written text must stay as it
// was (ids, rules, severities, counts, evidence, passes, data), and the text may drop a number, an address or a code
// span but never add or change one. Reads two local files; --save writes the first one, so no shell copy is needed.
import { copyFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isMain } from "./lib/is-main.mjs";
import { parseArgs } from "./lib/args.mjs";
import { Fail, runMain } from "./lib/cli.mjs";

const USAGE = `Usage: node copy-check.mjs [--save] --before seo-audit/before-copy.json --after seo-audit/seo-audit.json
  --save  before the pass: copy --after to --before, then rewrite --after and run it again without --save`;
// The fields a wording pass may rewrite. Decision options are words too, but their count is a fact.
const TEXT = new Set([
  "title",
  "what",
  "why",
  "fix",
  "summary",
  "wrong",
  "next",
  "good",
  "question",
  "context",
  "recommendation",
  "reason",
  "notes",
  "options",
]);
// Facts a sentence can carry: numbers (12, 4.5, 1,240), web addresses and `code` spans.
const FACTS = /https?:\/\/[^\s)"'`]+|`[^`]+`|\d[\d,.]*\d|\d/g;

/** The JSON with every text field set aside, and each field's text by its path. @param {any} v */
function split(v, path = "", texts = new Map()) {
  if (Array.isArray(v)) return { shape: v.map((x, i) => split(x, `${path}[${i}]`, texts).shape), texts };
  if (v && typeof v === "object") {
    const shape = {};
    for (const [k, x] of Object.entries(v)) {
      if (TEXT.has(k)) {
        texts.set(`${path}.${k}`, JSON.stringify(x ?? ""));
        shape[k] = Array.isArray(x) && k === "options" ? x.length : "(text)";
      } else shape[k] = split(x, `${path}.${k}`, texts).shape;
    }
    return { shape, texts };
  }
  return { shape: v, texts };
}

/** What changed besides wording, as plain lines; none means the pass was words only. @param {any} before @param {any} after */
export function copyCheck(before, after) {
  const a = split(before),
    b = split(after),
    out = [];
  const walk = (x, y, at) => {
    if (JSON.stringify(x) === JSON.stringify(y)) return;
    if (x && y && typeof x === "object" && typeof y === "object" && Array.isArray(x) === Array.isArray(y)) {
      if (Array.isArray(x) && x.length !== y.length)
        return void out.push(`${at || "the file"}: ${x.length} items became ${y.length}`);
      for (const k of new Set([...Object.keys(x), ...Object.keys(y)]))
        walk(x[k], y[k], Array.isArray(x) ? `${at}[${k}]` : `${at}.${k}`);
      return;
    }
    out.push(`${at}: ${JSON.stringify(x)?.slice(0, 60)} became ${JSON.stringify(y)?.slice(0, 60)}`);
  };
  walk(a.shape, b.shape, "");
  for (const [path, text] of b.texts) {
    const had = new Set((a.texts.get(path) ?? "").match(FACTS) || []);
    const added = (text.match(FACTS) || []).filter(f => !had.has(f));
    if (added.length) out.push(`${path}: adds ${[...new Set(added)].join(", ")}`);
  }
  return out;
}

const main = argv => {
  const o = parseArgs(argv, { flags: ["before", "after"], booleans: ["save"], positionals: 0, usage: USAGE });
  if (typeof o.before !== "string" || typeof o.after !== "string") throw new Fail(USAGE);
  if (o.save) {
    try {
      copyFileSync(resolve(o.after), resolve(o.before));
    } catch (e) {
      throw new Fail(`copy-check: can't copy ${o.after} to ${o.before} (${e.message}).`);
    }
    return void console.log(`copy-check: saved ${o.before}. Do the wording pass, then run this again without --save.`);
  }
  const read = f => {
    try {
      return JSON.parse(readFileSync(resolve(f), "utf8"));
    } catch (e) {
      throw new Fail(`copy-check: can't read ${f} (${e.message}).`);
    }
  };
  const changed = copyCheck(read(o.before), read(o.after));
  if (!changed.length) return void console.log("copy-check: words only; every fact is as it was.");
  throw new Fail(
    `copy-check: the pass changed more than words. Put these back, then run it again:\n${changed
      .slice(0, 30)
      .map(c => `- ${c}`)
      .join("\n")}`,
  );
};

if (isMain(import.meta.url)) await runMain(() => main(process.argv.slice(2)));
