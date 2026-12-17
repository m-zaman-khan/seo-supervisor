#!/usr/bin/env node
// @ts-check
// Files audit findings as GitHub issues through the gh CLI.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { isMain } from "./lib/is-main.mjs";
import { parseArgs } from "./lib/args.mjs";
import { Fail, runMain } from "./lib/cli.mjs";
import { findingsOf } from "./lib/score.mjs";
import { redact } from "./lib/redact.mjs";
import { mdSafe, noteCode as code, noteMd } from "./report/format.mjs";

const SEV_LABEL = {
  blocker: "Blocker",
  high: "High",
  "needs-decision": "Needs a decision",
  medium: "Medium",
  low: "Low",
};
export const REPO = /^[\w.][\w.-]*(\/[\w.][\w.-]*){1,2}$/;
// @name in a finding's text (often quoted from a crawled page) would notify that GitHub user: a zero-width space after
// the @ stops it. An email address (a letter right before the @) is left as it is.
export const noPing = s => String(s ?? "").replace(/(^|[^\w])@(?=\w)/g, "$1@​");
// Findings quote crawled pages and other sites, so mdSafe escapes them: `code` spans and **bold** stay, bare URLs
// become code spans, and the rest is backslash-escaped. Nothing can show as a link, image or tag, or notify anyone.
const md = s => mdSafe(s, t => noPing(noteMd(t)));
// gh's own error text, with any secret masked (lib/redact.mjs knows GitHub's token prefixes too).
export const tidy = s =>
  redact(
    String(s || "no message")
      .trim()
      .split("\n")
      .slice(-3)
      .join(" "),
  ).slice(0, 300);

/** One finding as an issue: its own title, what, why, fix and up to 10 evidence lines, then the marker. */
export function issueOf(f, site) {
  let host = "";
  try {
    host = new URL(site).host;
  } catch {}
  const ev = (Array.isArray(f.evidence) ? f.evidence : []).filter(e => e && (e.url || e.file)),
    total = Math.max(Number(f.count) || 0, ev.length),
    shown = Math.min(10, ev.length);
  const marker = `<!-- seo-supervisor:${host ? host + ":" : ""}${f.id} -->`;
  const body = [
    f.what && `**What's wrong.** ${md(f.what)}`,
    f.why && `**Why it matters.** ${md(f.why)}`,
    f.fix && `**How to fix.** ${md(f.fix)}`,
    shown &&
      [
        `**Evidence**${shown < total ? ` (${shown} of ${total.toLocaleString("en-US")} cases)` : ""}:`,
        ...ev
          .slice(0, 10)
          .map(
            e =>
              `- ${[e.url && code(e.url), e.file && code(e.file + (e.line ? ":" + e.line : ""))].filter(Boolean).join(" ")}${e.detail ? ` ${md(e.detail)}` : ""}`,
          ),
      ].join("\n"),
    `${SEV_LABEL[f.severity] || "Low"}${f.rule ? ` · Rule ${f.rule}` : ""} · Finding ${f.id} from SEO Supervisor's audit${host ? ` of ${host}` : ""}.`,
    marker,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { id: f.id, title: noPing(String(f.title || f.id).replace(/\s+/g, " ")).slice(0, 256), body, marker };
}

/** The findings to file: the ids asked for, or every open one except those marked won't fix (wontFix: how many). */
export function pickFindings(findings, ids) {
  if (!ids)
    return {
      picked: findings.filter(f => !["fixed", "wont-fix"].includes(f.status)),
      unknown: [],
      wontFix: findings.filter(f => f.status === "wont-fix").length,
    };
  return {
    picked: findings.filter(f => ids.includes(f.id)),
    unknown: ids.filter(id => !findings.some(f => f.id === id)),
  };
}

// Never through a shell, so nothing in a title or body is read as a command. gh keeps its own login, so no token is
// read, stored or printed here.
export const gh = (args, input) =>
  new Promise(done => {
    const p = spawn("gh", args, { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    let stdout = "",
      stderr = "";
    p.stdout.on("data", c => {
      stdout += c;
    });
    p.stderr.on("data", c => {
      stderr += c;
    });
    p.on("error", e =>
      done({
        code: 1,
        stdout,
        stderr:
          /** @type {any} */ (e).code === "ENOENT"
            ? "the GitHub CLI (gh) isn't installed or isn't on PATH: see cli.github.com"
            : e.message,
      }),
    );
    p.on("close", c => done({ code: c ?? 1, stdout, stderr }));
    p.stdin.on("error", () => {});
    p.stdin.end(input ?? "");
  });

/** Prints the dry run, or with yes files each issue not filed before. run(args, stdin) is gh; tests pass their own.
 * @param {{ id: string, title: string, body: string, marker: string }[]} list
 * @param {{ yes?: boolean, repo?: string | null, run?: (args: string[], input?: string) => Promise<{ code: number, stdout: string, stderr: string }>, log?: (line: string) => void }} [options] */
export async function fileIssues(list, { yes = false, repo = null, run = gh, log = console.log } = {}) {
  if (repo != null && !REPO.test(repo))
    throw new Fail(`issues: --repo takes owner/name (or host/owner/name), not "${repo}".`);
  const where = repo ? [`--repo=${repo}`] : [],
    at = repo || "the current folder's GitHub repository",
    n = `${list.length} issue${list.length === 1 ? "" : "s"}`;
  if (!yes) {
    log(
      `Dry run: ${n} would be filed in ${at}. Nothing was sent. Run again with --yes to file them with your own gh login; findings already filed are skipped.`,
    );
    for (const i of list) log(`\n--- ${i.id}: ${i.title}\n\n${i.body}`);
    return { created: 0, skipped: 0, failed: 0 };
  }
  // A finding whose marker is in one of the newest 1,000 issues, open or closed, was filed before.
  // https://cli.github.com/manual/gh_issue_list
  const listed = await run([
    "issue",
    "list",
    "--state",
    "all",
    "--limit",
    "1000",
    "--json",
    "number,url,body",
    ...where,
  ]);
  let existing = null;
  try {
    existing = listed.code === 0 ? JSON.parse(listed.stdout) : null;
  } catch {}
  if (!Array.isArray(existing)) {
    log(
      `gh couldn't list the issues in ${at}, so none were filed: ${tidy(listed.stderr)}. Check gh auth status and --repo.`,
    );
    return { created: 0, skipped: 0, failed: list.length };
  }
  const r = { created: 0, skipped: 0, failed: 0 };
  for (const [k, i] of list.entries()) {
    const old = existing.find(x => typeof x?.body === "string" && x.body.includes(i.marker));
    if (old) {
      r.skipped++;
      log(`${i.id}: already filed as #${old.number} (${old.url}), skipped.`);
      continue;
    }
    // --body-file - reads the body from standard input. https://cli.github.com/manual/gh_issue_create
    const made = await run(["issue", "create", `--title=${i.title}`, "--body-file", "-", ...where], i.body);
    if (made.code !== 0) {
      r.failed = list.length - k;
      log(`${i.id}: gh couldn't create the issue, so it and the ones after it weren't filed: ${tidy(made.stderr)}`);
      break;
    }
    r.created++;
    log(`${i.id}: filed ${made.stdout.trim()}`);
  }
  log(`Filed ${r.created}, skipped ${r.skipped} already filed${r.failed ? `, ${r.failed} not filed` : ""}.`);
  return r;
}

const USAGE = "usage: node issues.mjs --audit seo-audit/seo-audit.json [--ids F-001,F-002] [--repo owner/name] [--yes]";
async function main(argv) {
  const args = parseArgs(argv, { flags: ["audit", "ids", "repo"], booleans: ["yes"], positionals: 0, usage: USAGE }),
    str = k => (typeof args[k] === "string" ? args[k] : null);
  const file = str("audit") || "seo-audit/seo-audit.json",
    ids =
      str("ids")
        ?.split(",")
        .map(s => s.trim())
        .filter(Boolean) || null;
  let raw;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new Fail(
      e.code === "ENOENT"
        ? `issues: ${file} doesn't exist. Pass --audit with the audit's JSON file.`
        : `issues: ${file} isn't JSON (${e.code || e.message}). Pass --audit with the audit's JSON file.`,
    );
  }
  // findingsOf applies the project's check settings, so a check turned off isn't filed.
  const loaded = findingsOf(raw, dirname(resolve(file)));
  for (const w of loaded.warnings) console.error("Settings warning: " + w);
  const { picked, unknown, wontFix } = pickFindings(loaded.findings, ids);
  if (unknown.length)
    console.error(
      `No finding with the ID ${unknown.join(", ")} in ${file} (or its check is turned off in settings.json).`,
    );
  if (wontFix)
    console.log(
      `${wontFix} finding${wontFix === 1 ? " marked won't fix isn't" : "s marked won't fix aren't"} filed. The report still counts ${wontFix === 1 ? "it" : "them"} as open; pass --ids to file one anyway.`,
    );
  const site = raw?.site?.url || raw?.siteOrigin || "";
  if (!picked.length) {
    console.log("No findings to file.");
    return 0;
  }
  const r = await fileIssues(
    picked.map(f => issueOf(f, site)),
    { yes: !!args.yes, repo: str("repo") },
  );
  return r.failed ? 1 : 0;
}

if (isMain(import.meta.url)) await runMain(() => main(process.argv.slice(2)));
