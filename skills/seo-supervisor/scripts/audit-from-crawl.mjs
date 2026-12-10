#!/usr/bin/env node
// @ts-check
// The starter seo-audit.json for a live-site audit, built from the crawl as report-format.md's "Build it in this order"
// step 1 says, so the rest of the rules can be judged and merged into it (rules-digest.mjs --audit, merge-judged.mjs).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { isMain } from "./lib/is-main.mjs";
import { parseArgs } from "./lib/args.mjs";
import { Fail, runMain } from "./lib/cli.mjs";

const USAGE = `Usage: node audit-from-crawl.mjs --crawl seo-audit/seo-crawl.json --out seo-audit/seo-audit.json`;

// SKILL.md's "Copy these as they are": always, then when present.
const COPY = [
  "speed",
  "labSpeed",
  "lighthouse",
  "trustSignals",
  "agents",
  "writingNotes",
  "repeatedSentences",
  "businessType",
  "outboundLinks",
  "images",
  "hstsPreload",
  "sections",
  "siteSize",
  "indexing",
  "templatedDescriptions",
  "keywordUse",
  "linksToOtherSites",
  "productFields",
  "media",
  "renderSample",
  "renderedPage",
  "localBusiness",
  "aiBots",
  "trainingOptOut",
  "googleExtendedGroup",
  "contentUsage",
  "botPreferenceSync",
  "aiBotPaid",
  "aiUserRefused",
  "landmarks",
  "linkedOnce",
  "linkStrength",
  "appLinks",
  "pdfLinks",
  "platform",
];
const arr = v => (Array.isArray(v) ? v : []);

/** @param {any} crawl @param {string} [date] YYYY-MM-DD */
export function auditFromCrawl(crawl, date = new Date().toISOString().slice(0, 10)) {
  const origin = crawl.siteOrigin || new URL(crawl.startUrl).origin;
  const findings = arr(crawl.findings).map((f, i) => ({
    id: `F-${String(i + 1).padStart(3, "0")}`,
    status: "open",
    ...f,
  }));
  const blockers = findings.filter(f => f.severity === "blocker").length;
  const audit = {
    site: { name: new URL(origin).hostname, url: origin },
    run: {
      mode: "audit",
      scope: "live",
      date,
      pagesCrawled: crawl.stats?.htmlPages ?? arr(crawl.pages).length,
      auditor: "seo-supervisor",
    },
    summary: `${findings.length} problem(s) found by the crawler so far${blockers ? `, ${blockers} of them blocking` : ""}; the rest of the rules are being judged.`,
    findings,
    passed: arr(crawl.passed),
    notChecked: arr(crawl.notChecked),
    notes: arr(crawl.notes),
  };
  for (const k of COPY) if (crawl[k] !== undefined) audit[k] = crawl[k];
  return audit;
}

const main = argv => {
  const a = parseArgs(argv, { flags: ["crawl", "out"], positionals: 0, usage: USAGE });
  if (typeof a.crawl !== "string" || typeof a.out !== "string") throw new Fail(USAGE);
  const out = resolve(a.out);
  // An existing audit holds stable finding ids and judged rules: never replace it.
  if (existsSync(out)) throw new Fail(`audit-from-crawl: ${a.out} already exists; it's kept as it is.`);
  let crawl;
  try {
    crawl = JSON.parse(readFileSync(resolve(a.crawl), "utf8"));
  } catch (e) {
    throw new Fail(`audit-from-crawl: can't read ${a.crawl} (${e.message}).`);
  }
  if (crawl.tool !== "seo-supervisor-crawler") throw new Fail(`audit-from-crawl: ${a.crawl} isn't a crawl file.`);
  writeFileSync(out, JSON.stringify(auditFromCrawl(crawl), null, 2) + "\n");
  console.log(`audit-from-crawl: wrote ${out}`);
};

if (isMain(import.meta.url)) await runMain(() => main(process.argv.slice(2)));
