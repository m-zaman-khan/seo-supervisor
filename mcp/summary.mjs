// @ts-check
// Short text about a finished audit, built from the same model the report renders, so the chat and the report agree.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { scriptsDir } from "./paths.mjs";
import { outsideNote } from "./outside-data.mjs";
import { yourDataNote } from "./your-data.mjs";

const LEVELS = ["blocker", "high", "decision", "medium", "low"];
const PAGE = { concise: 25, detailed: 8 };
const BUDGET = 7500; // characters a page of findings may take; Claude Code warns past 10,000 tokens
const ASK_FULL =
  "This was the quick audit: the checks a crawler can make. Do you want the full audit too? I'd judge the other rules, such as content, search intent and trust, and add them to the score. It takes up to 9 rounds in this chat, so it uses more of your chat limit. Or we can start with the fixes.";

let renderer;
async function renderOf() {
  renderer ??= (await import(pathToFileURL(join(scriptsDir(), "render-report.mjs")).href)).render;
  return renderer;
}

/** What fixing a finding could win, in the report's own words, from the owner's Search Console numbers beside the audit.
 * @param {string} audit @param {any} f */
async function winText(audit, f) {
  try {
    const { winOf } = await import(pathToFileURL(join(scriptsDir(), "report", "findings.mjs")).href);
    return winOf(JSON.parse(readFileSync(join(audit, "google.json"), "utf8")), f)?.join(" ") ?? null;
  } catch {
    return null;
  }
}

/** The audit file a folder holds: the full audit once it exists, else the crawl. @param {string} audit */
export function inputOf(audit) {
  const full = join(audit, "seo-audit.json"),
    crawl = join(audit, "seo-crawl.json");
  if (existsSync(full)) return { file: full, crawlOnly: false };
  if (existsSync(crawl)) return { file: crawl, crawlOnly: true };
  return null;
}

/** @param {string} audit */
export async function modelOf(audit) {
  const input = inputOf(audit);
  if (!input) throw new Error(`There's no audit in ${audit} yet. Start one with seo_audit (action "start").`);
  const raw = JSON.parse(readFileSync(input.file, "utf8"));
  const { model, receipt } = (await renderOf())(raw, { dir: audit });
  const crawl = existsSync(join(audit, "seo-crawl.json"))
    ? JSON.parse(readFileSync(join(audit, "seo-crawl.json"), "utf8"))
    : raw;
  return { model, receipt, raw, crawl, crawlOnly: input.crawlOnly };
}

const open = f => !["fixed", "wontfix", "won't fix"].includes(String(f.status || "open").toLowerCase());
const line = f => `${f.id} | ${f.severity} | ${f.category || "Other"} | ${f.title}`;

/** @param {string} audit @param {"concise" | "detailed"} [format] @returns {Promise<{ text: string, isError: boolean }>} */
export async function summarize(audit, format = "concise") {
  const { model, receipt, crawl, crawlOnly } = await modelOf(audit);
  // A crawl that read no page still scores the site-wide checks; that score would mislead, so say why instead.
  if (crawl.stats && !crawl.stats.htmlPages) {
    const why =
      (crawl.notes || []).find(n => /read no page/i.test(n)) || `The crawl read no page of ${crawl.startUrl}.`;
    return { text: why, isError: true };
  }
  const findings = model.findings.filter(open);
  const top = [...findings].sort((a, b) => LEVELS.indexOf(a.severity) - LEVELS.indexOf(b.severity));
  const out = [
    `Audit of ${crawl.startUrl || crawl.site || "the site"} is done (${crawl.stats?.htmlPages ?? "?"} pages).`,
    ...receipt,
    "",
    "Top problems:",
    ...top.slice(0, format === "detailed" ? 12 : 5).map((f, i) => `${i + 1}. ${line(f)}`),
  ];
  if (crawl.stats?.capped)
    out.push(
      "",
      `The crawl stopped at ${crawl.options?.max} pages. To cover more, start again with a higher max (up to 1000).`,
    );
  const builder = crawl.platform?.name;
  out.push(
    "",
    builder
      ? `Website builder: ${builder} (a guess from the site's code: ask the owner to confirm).`
      : "Website builder: none recognised.",
    `Report: ${join(audit, "report.html")}`,
    `Fix kit: ${join(audit, "fix-kit")}`,
  );
  const outside = outsideNote(audit);
  if (outside) out.push(outside);
  const own = yourDataNote(audit);
  if (own) out.push(own);
  if (crawlOnly)
    out.push(
      "",
      `End your answer with this question, before any other next step: "${ASK_FULL}"`,
      'If this app gives you a tool that asks the person a question with choices to click (like ask_user_input_v0 or AskUserQuestion), say the first sentence and what the full audit adds in your answer, then ask "Do you want the full audit too?" with that tool, with the choices "Yes, the full audit", "Start with the fixes" and "Stop here".',
      'On a yes, or if they already asked for a full or deep audit: seo_results action "next_rules", batch after batch until every batch is saved, without asking again in between.',
    );
  return { text: out.join("\n"), isError: false };
}

/**
 * One page of open findings, filtered. @param {string} audit
 * @param {{ level?: string, area?: string, page?: number, format?: "concise" | "detailed" }} q
 */
export async function findingsPage(audit, { level, area, page = 1, format = "concise" }) {
  const { model } = await modelOf(audit);
  let list = model.findings.filter(open);
  if (level) list = list.filter(f => f.severity === level);
  if (area)
    list = list.filter(f =>
      String(f.category || "")
        .toLowerCase()
        .includes(area.toLowerCase()),
    );
  list.sort((a, b) => LEVELS.indexOf(a.severity) - LEVELS.indexOf(b.severity));
  if (!list.length) return "No open findings match.";
  const rows = list.map(f =>
    format === "detailed" ? `${line(f)}\n  ${f.what || ""}\n  Fix: ${f.fix || ""}` : line(f),
  );
  const pages = pageRows(rows, PAGE[format] ?? PAGE.concise, BUDGET),
    p = Math.min(Math.max(1, Math.floor(page)), pages.length);
  const foot =
    p < pages.length
      ? `Page ${p} of ${pages.length} (${list.length} findings). Next: page ${p + 1}, or narrow it with level or area.`
      : `Page ${p} of ${pages.length} (${list.length} findings).`;
  return [...pages[p - 1], "", foot].join("\n");
}

/**
 * Rows in pages of at most size rows and budget characters, so a long row moves on rather than being dropped.
 * @param {string[]} rows @param {number} size @param {number} budget @returns {string[][]}
 */
export function pageRows(rows, size, budget) {
  /** @type {string[][]} */
  const pages = [[]];
  let used = 0;
  for (const whole of rows) {
    const row = whole.length > budget ? `${whole.slice(0, budget - 60)} … (action "finding" gives it in full)` : whole;
    if (pages.at(-1).length >= size || (pages.at(-1).length && used + row.length > budget)) {
      pages.push([]);
      used = 0;
    }
    pages.at(-1).push(row);
    used += row.length + 1;
  }
  return pages;
}

/** @param {string} audit @param {string} id */
export async function findingText(audit, id) {
  const { model } = await modelOf(audit);
  const f = model.findings.find(x => x.id === id);
  if (!f) throw new Error(`No finding ${id} in this audit. List them with seo_results action "findings".`);
  const urls = (Array.isArray(f.evidence) ? f.evidence : [])
    .slice(0, 10)
    .map(e => `- ${e.url || e.file || ""}${e.detail ? ` (${e.detail})` : ""}`);
  const win = await winText(audit, f);
  return [
    `${f.id}: ${f.title}`,
    `Level: ${f.severity}. Rule: ${f.rule || "none"}. Status: ${f.status || "open"}.`,
    `What: ${f.what || ""}`,
    `Why: ${f.why || ""}`,
    `Fix: ${f.fix || ""}`,
    ...(win ? [win] : []),
    ...(urls.length ? ["Where:", ...urls] : []),
    'For the exact change in the owner\'s website builder, call seo_results with action "changes".',
  ].join("\n");
}
