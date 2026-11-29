#!/usr/bin/env node
// @ts-check
// Several sites at a glance from local audits. Scores come from lib/score.mjs, so they match each seo-audit.html.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { bandOf, scoreSummary, OWN_SCORE } from "./lib/score.mjs";
import { isMain } from "./lib/is-main.mjs";
import { parseArgs } from "./lib/args.mjs";
import { Fail, runMain } from "./lib/cli.mjs";
import { esc, fmtDate, plural } from "./report/format.mjs";
import { loadSources } from "./report/sources.mjs";

// fmtDate keeps a YYYY-MM-DD date on that day in every time zone; a missing or bad date shows nothing.
const dayOf = d => (d && !isNaN(new Date(d).getTime()) ? fmtDate(d) : "");

export function summaryOf(dir) {
  const file = [join(dir, "seo-audit.json"), join(dir, "seo-audit", "seo-audit.json")].find(f => existsSync(f));
  if (!file) return { dir, problem: "no seo-audit.json" };
  let raw;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return { dir, problem: `${file} can't be read as JSON` };
  }
  const { open, overall, unlock, countSev } = scoreSummary(raw, dirname(file)),
    // The result files beside the audit (seo-diff.json), with the report's own site and age checks.
    diff = loadSources(raw, dirname(file)).raw.diff;
  return {
    dir,
    report: file.replace(/\.json$/i, ".html"),
    name: String(raw.site?.name || basename(dirname(resolve(file)))),
    url: typeof raw.site?.url === "string" ? raw.site.url : "",
    date: dayOf(raw.run?.date),
    score: overall,
    open: open.length,
    blockers: countSev("blocker"),
    high: countSev("high"),
    unlock,
    regressions: Array.isArray(diff?.regressions) ? diff.regressions.length : null,
  };
}

const scoreText = x => (x.score ? `${x.score.value}/100 (${bandOf(x.score.value, x.score.highs)[1]})` : "not scored");
const issuesText = x =>
  [x.blockers && plural(x.blockers, "blocker"), x.high && `${x.high} high`, `${x.open} open`]
    .filter(Boolean)
    .join(", ");
export const lineOf = x =>
  x.problem
    ? `${x.dir}: ${x.problem}`
    : [
        x.name,
        scoreText(x),
        issuesText(x),
        x.unlock && `${x.unlock.value} once the blockers are fixed`,
        x.regressions && plural(x.regressions, "regression") + " since the last audit",
        x.date && `audited ${x.date}`,
      ]
        .filter(Boolean)
        .join(" · ");
// Lowest score first, unscored after, folders with no audit last.
export const order = list =>
  [...list].sort(
    (a, b) =>
      +!!a.problem - +!!b.problem ||
      (a.score?.value ?? 101) - (b.score?.value ?? 101) ||
      String(a.name).localeCompare(String(b.name)),
  );

export function dashboardHtml(list, out) {
  const link = x => {
    // On another Windows drive there's no relative path, so the link is a file URL.
    const rel = relative(dirname(out), x.report),
      r = isAbsolute(rel) ? pathToFileURL(x.report).href : rel.split(/[\\/]/).map(encodeURIComponent).join("/");
    return existsSync(x.report) ? `<a href="${esc(r)}">Open report</a>` : `<span class="mute">Not rendered yet</span>`;
  };
  const rows = list
    .map(x =>
      x.problem
        ? `<tr><td colspan="5"><code>${esc(x.dir)}</code></td><td class="mute">${esc(x.problem)}</td></tr>`
        : `<tr><td><b>${esc(x.name)}</b>${x.url ? `<br><span class="mute">${esc(x.url.replace(/^https?:\/\//, ""))}</span>` : ""}</td><td>${x.score ? `<span class="n ${bandOf(x.score.value, x.score.highs)[2]}">${x.score.value}</span> ${esc(bandOf(x.score.value, x.score.highs)[1])}${x.unlock ? `<br><span class="mute">${x.unlock.value} once the blockers are fixed</span>` : ""}` : "Not scored"}</td><td>${esc(issuesText(x))}</td><td>${x.regressions == null ? `<span class="mute">First audit</span>` : x.regressions ? esc(plural(x.regressions, "regression")) : "None"}</td><td>${esc(x.date)}</td><td>${link(x)}</td></tr>`,
    )
    .join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="light dark">
<title>SEO dashboard</title>
<style>
:root{--bg:#f4f6f9;--panel:#fff;--ink:#1c2a39;--mute:#5d6878;--line:#e2e6ec;--b1:#c03030;--b2:#b5541a;--b3:#8a6400;--b4:#3f7f2e;--b5:#1d7444}
@media (prefers-color-scheme:dark){:root{--bg:#0e131a;--panel:#151c26;--ink:#e6ebf2;--mute:#98a3b3;--line:#232c39;--b1:#ef6464;--b2:#f38b4a;--b3:#efb93b;--b4:#86c873;--b5:#45b97a}}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;font-variant-numeric:tabular-nums}
main{max-width:1100px;margin:0 auto;padding:28px 16px 48px}
h1{font-size:26px;margin:0 0 4px}
.mute{color:var(--mute);font-size:13.5px}
.wrap{overflow-x:auto;margin-top:20px;background:var(--panel);border:1px solid var(--line);border-radius:10px}
table{border-collapse:collapse;width:100%;min-width:640px}
th,td{text-align:left;vertical-align:top;padding:10px 14px;border-top:1px solid var(--line)}
thead th{border-top:0;font-size:12.5px;color:var(--mute);font-weight:600}
.n{font:700 22px/1 ui-monospace,Menlo,Consolas,monospace}.b1{color:var(--b1)}.b2{color:var(--b2)}.b3{color:var(--b3)}.b4{color:var(--b4)}.b5{color:var(--b5)}
a{color:inherit}
code{font:13px ui-monospace,Menlo,Consolas,monospace;overflow-wrap:anywhere}
</style>
</head>
<body>
<main>
<h1>SEO dashboard</h1>
<p class="mute">${esc(plural(list.filter(x => !x.problem).length, "site"))}, lowest score first · made ${esc(fmtDate(Date.now()))} from the audits on this computer. The health score is ${OWN_SCORE}.</p>
<div class="wrap"><table>
<thead><tr><th scope="col">Site</th><th scope="col">SEO health score</th><th scope="col">Open issues</th><th scope="col">Since last audit</th><th scope="col">Audited</th><th scope="col">Report</th></tr></thead>
<tbody>
${rows}
</tbody>
</table></div>
</main>
</body>
</html>
`;
}

const USAGE = `Usage: node dashboard.mjs [folder ...] [--out dashboard.html]
       npx seo-supervisor dashboard [folder ...] [--out dashboard.html]

The state of several sites at a glance, from the audits already on this computer. Sends nothing.
  folder ...         a seo-audit/ folder, or a project folder with one inside (default: ./seo-audit)
  --out <file>       also write one offline HTML page that links to each site's report
  --help, -h         show this help`;

if (isMain(import.meta.url))
  await runMain(() => {
    const args = parseArgs(process.argv.slice(2), { flags: ["out"], usage: USAGE }),
      dirs = args._;
    if (args.out === true) throw new Fail(USAGE); // --out with no file after it
    const list = order((dirs.length ? dirs : ["seo-audit"]).map(summaryOf));
    for (const x of list) console.log(lineOf(x));
    if (args.out) {
      const out = resolve(args.out);
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, dashboardHtml(list, out));
      console.log(`Wrote ${out}`);
    }
  });
