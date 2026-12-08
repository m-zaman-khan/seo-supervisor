// @ts-check
// The full audit from a chat app: the rules the crawler can't check, judged by the app's AI in batches (the skill's
// rules-digest.mjs --split and merge-judged.mjs), since a chat app has no helper agents to share them out.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runScript, whyFailed } from "./run.mjs";
import { refreshKit } from "./changes.mjs";
import { summarize } from "./summary.mjs";

const SPLIT = "8"; // rules-digest's most groups; each came to 7-20 KB on a small site, one answer each

/** The group files in order: rules-1.md … rules-N.md, then rules-lead.md (the web-search rules). @param {string} judge */
function groups(judge) {
  if (!existsSync(judge)) return [];
  const names = readdirSync(judge).filter(f => /^rules-(\d+|lead)\.md$/.test(f));
  const num = f => (f === "rules-lead.md" ? Infinity : Number(f.match(/\d+/)[0]));
  return names.sort((a, b) => num(a) - num(b)).map(f => ({ file: join(judge, f), batch: f.slice(6, -3) }));
}

/** The pages the crawl read, short, so a chat AI that can't open files sees the site. @param {string} crawlFile */
function siteFacts(crawlFile) {
  if (!existsSync(crawlFile)) return "(no crawl)";
  const c = JSON.parse(readFileSync(crawlFile, "utf8"));
  const pages = (c.pages || [])
    .slice(0, 40)
    .map(p => `- ${p.url} | ${p.status} | ${p.words ?? "?"} words | ${p.title || "(no title)"}`);
  const more = (c.pages || []).length > 40 ? [`… and ${(c.pages || []).length - 40} more pages.`] : [];
  return [
    `Start: ${c.startUrl}. robots.txt answered ${c.stats?.robotsTxt}; the sitemap lists ${c.stats?.sitemapUrls ?? 0} addresses.`,
    ...pages,
    ...more,
  ].join("\n");
}

/** Prepares the full audit if needed and returns the next batch to judge. @param {string} scripts @param {string} audit */
export async function nextRules(scripts, audit) {
  const auditFile = join(audit, "seo-audit.json"),
    crawlFile = join(audit, "seo-crawl.json"),
    judge = join(audit, "judge");
  if (!existsSync(auditFile)) {
    if (!existsSync(crawlFile)) throw new Error('There\'s no audit yet. Start one with seo_audit action "start".');
    const r = await runScript(scripts, "audit-from-crawl.mjs", ["--crawl", crawlFile, "--out", auditFile]);
    if (r.code !== 0) throw new Error(`Couldn't start the full audit: ${whyFailed(r)}`);
  }
  if (!groups(judge).length) {
    mkdirSync(judge, { recursive: true });
    const r = await runScript(scripts, "rules-digest.mjs", [
      "--audit",
      auditFile,
      "--split",
      SPLIT,
      "--out",
      join(judge, "rules.md"),
    ]);
    if (r.code !== 0) throw new Error(`Couldn't list the rules to judge: ${whyFailed(r)}`);
    if (!groups(judge).length) return "Every batch is saved: there were no rules left to judge.";
  }
  const all = groups(judge);
  const next = all.find(g => !existsSync(g.file.replace(/\.md$/, ".json")));
  if (!next) return 'Every batch is saved. The full audit is done: seo_results action "status" shows it.';
  return [
    `Batch ${all.indexOf(next) + 1} of ${all.length}.`,
    "",
    readFileSync(next.file, "utf8").trim(),
    "",
    "The site, as crawled:",
    siteFacts(crawlFile),
    "",
    'Judge each rule from what these tools show: seo_writing action "page_text" reads a page, seo_results action "finding" shows a finding. A rule you can\'t see from here goes in notChecked with the reason.',
    `Then save it with seo_save action "judgements", batch "${next.batch}", items: [{ "rules": [every ID on the Rules line], "findings": [{ "rule", "severity", "title", "what", "why", "fix", "evidence": [{ "url", "detail" }] }], "passed": [{ "rule", "title", "detail": the proof }], "related": [{ "rule", "finding": an existing id }], "notChecked": [{ "rule", "area", "reason" }] }].`,
  ].join("\n");
}

/**
 * Saves one batch's verdicts and merges them; after the last batch, rebuilds the report with the full score.
 * @param {string} scripts @param {string} audit @param {string} batch @param {any} group
 */
export async function saveJudgements(scripts, audit, batch, group) {
  const judge = join(audit, "judge"),
    auditFile = join(audit, "seo-audit.json");
  const g = groups(judge).find(x => x.batch === String(batch));
  if (!g) throw new Error(`There's no batch "${batch}". Call seo_results action "next_rules" for the next one.`);
  if (!group || !Array.isArray(group.rules)) throw new Error('A batch needs "rules": the IDs on its Rules line.');
  const body = { rules: group.rules, findings: [], passed: [], related: [], notChecked: [] };
  for (const k of ["findings", "passed", "related", "notChecked"]) if (Array.isArray(group[k])) body[k] = group[k];
  writeFileSync(g.file.replace(/\.md$/, ".json"), JSON.stringify(body, null, 2) + "\n");
  const r = await runScript(scripts, "merge-judged.mjs", ["--audit", auditFile, "--dir", judge]);
  const merged = (r.stdout + r.stderr).trim();
  if (r.code !== 0) throw new Error(`The batch couldn't be merged: ${whyFailed(r)}`);
  const left = groups(judge).filter(x => !existsSync(x.file.replace(/\.md$/, ".json"))).length;
  if (left) return `${merged}\n\n${left} batch(es) left: call seo_results action "next_rules".`;
  await runScript(scripts, "render-report.mjs", [auditFile, "--out", join(audit, "report.html")]);
  await refreshKit(scripts, audit, auditFile);
  return `${merged}\n\nThe full audit is done.\n\n${(await summarize(audit)).text}`;
}
