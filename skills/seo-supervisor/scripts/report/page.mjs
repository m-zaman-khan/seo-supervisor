// @ts-check
// The report page: one self-contained file with its fonts, styles and script inlined.
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { planStats, planHtml, PLAN_CSS } from "../report-plan.mjs";
import { VERSION } from "../update-check.mjs";
import { ICON, esc, inl, link, num, fmtDate } from "./format.mjs";
import { cardsHtml } from "./panel.mjs";

// Bundled woff2 fonts (SIL OFL), inlined so the report stays a single offline file.
const FONTS = [
  ["Geist", "geist.woff2", "100 900"],
  ["Geist Mono", "geist-mono.woff2", "100 900"],
  ["Bricolage Grotesque", "bricolage-grotesque.woff2", "200 800"],
];
export const FONT_FACES = FONTS.map(([family, file, weight]) => {
  const path = new URL("../fonts/" + file, import.meta.url);
  if (!existsSync(path)) return "";
  return `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,${readFileSync(path).toString("base64")}) format("woff2");font-weight:${weight};font-style:normal;font-display:swap}`;
}).join("\n");

// client.js holds a __DEFAULT_TAB__ placeholder. Neither file can carry comments: every byte goes into the report.
const CSS = readFileSync(new URL("./styles.css", import.meta.url), "utf8");
// LF line ends, as the browser reads them, so the script's hash matches even in a CRLF checkout.
const CLIENT_JS = readFileSync(new URL("./client.js", import.meta.url), "utf8").replace(/\r\n?/g, "\n");
// Applies a saved dark theme before the first paint; light is the default.
const HEAD_JS =
  "(function(h){h.classList.add('js');try{if(localStorage.getItem('seo-report-theme')==='dark')h.dataset.theme='dark'}catch(e){}})(document.documentElement)";
// The SEO Supervisor logo, as on the website: a magnifier whose ring holds the score's five band colours.
export const BRAND =
  '<svg viewBox="0 0 512 512" aria-hidden="true"><rect width="512" height="512" rx="104" fill="#1c2a39"/><g fill="none" stroke-width="50"><path d="M278.9 336.8A140.1 140.1 0 0 1 134.8 329.2" stroke="#ef6464"/><path d="M126.8 323.5A140.1 140.1 0 0 1 75.1 188.8" stroke="#f38b4a"/><path d="M77.2 179.2A140.1 140.1 0 0 1 179.2 77.2" stroke="#efb93b"/><path d="M188.8 75.1A140.1 140.1 0 0 1 323.5 126.8" stroke="#86c873"/><path d="M329.2 134.8A140.1 140.1 0 0 1 336.8 278.9" stroke="#45b97a"/></g><circle cx="278.9" cy="336.8" r="25" fill="#ef6464"/><circle cx="336.8" cy="278.9" r="25" fill="#45b97a"/><path d="M319.3 319.3L423.2 423.2" stroke="#e9eef5" stroke-width="70" stroke-linecap="round"/><path d="M150.9 217.6L196.1 262.8L278.6 172.4" fill="none" stroke="#e9eef5" stroke-width="50" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// A trailing note in brackets, "(sample data)", reads quieter than the name.
const nameHtml = n => {
  const m = /^(.*\S)\s*(\([^()]*\))$/.exec(String(n));
  return m ? `${esc(m[1])} <span>${esc(m[2])}</span>` : esc(n);
};
// Only the two hashed scripts run, styles are inline, fonts are data: URIs and nothing is fetched, so an injected
// script or a javascript: link can't run.
const hash = s => `'sha256-${createHash("sha256").update(s).digest("base64")}'`;
const csp = scripts =>
  `default-src 'none'; script-src ${scripts.map(hash).join(" ")}; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'`;

// What each topic tab is for. Its problems are scored once, as findings; the tab is the detail behind them.
const TOPIC_NOTE = {
  "search-ai":
    "Your search and AI data, to explain the numbers. Problems found here are scored as findings; this data never changes the score.",
  speed: "Speed problems are scored as findings under Performance. This tab is the detail behind them.",
  links:
    "Link problems, like pages nothing links to, are scored as findings under Internal linking. This tab is the detail behind them.",
  "site-content":
    "Content and site problems are scored as findings in their areas. This tab is the detail behind them; its estimates never change the score.",
  other: "Problems are scored as findings. This tab is the detail behind them.",
};
// The comparison at a glance: what got worse, what got better, and pages that came and went, each since the crawl
// it's compared with.
const diffTiles = d => {
  const n = k => (Array.isArray(d[k]) ? d[k].length : 0),
    since = fmtDate(d.since, false) ? `<span class="ctx">since ${esc(fmtDate(d.since, false))}</span>` : "";
  const tile = (k, cls, label) =>
    n(k) || k !== "removed"
      ? `<div class="tile ${cls}"><h3 class="k">${label}</h3><span class="v">${n(k)}</span>${since}</div>`
      : "";
  return `<div class="tiles difftiles">${tile("regressions", "b1", "Got worse")}${tile("improvements", "b5", "Got better")}${tile("added", "", "Pages added")}${tile("removed", "", "Pages gone")}</div>`;
};
/**
 * Takes the model (model.mjs) with raw and mdFile, then each tab's HTML as a function, every tab's panels
 * (report/panel.mjs byTab) and topicTab, a topic tab's body below its note.
 */
export function pageHtml(
  { site, run, findings, fixed, passing, notChecked, mdFile },
  {
    plan,
    diff,
    overviewHtml,
    diffIntro,
    diffHtml,
    trafficFor,
    findingsHtml,
    decisionsHtml,
    decisionCount,
    changesHtml,
    passedHtml,
    limitsHtml,
    topics,
    tabs: panels,
    topicTab,
  },
) {
  // Action first (Overview, Findings, Decisions), then the data, then the record (Changes, Passed, Limits).
  // markdown.mjs keeps this order.
  const tabs = [
    ["overview", "Overview", null],
    ["findings", "Findings", findings.length],
    ["decisions", "Decisions", decisionCount],
    ...topics.map(([id, label]) => [id, label, null]),
    ...(diff || panels.since ? [["diff", "Since last audit", diff ? (diff.regressions || []).length : null]] : []),
    ["changes", "Fixed", fixed.length],
    ["passed", "Passing", passing.length],
    ["limits", "Limits", notChecked.length],
  ];
  if (plan) tabs.splice(plan.status === "proposed" ? 0 : 1, 0, ["plan", "Plan", planStats(plan).rows]);
  const DEFAULT_TAB = tabs[0][0];
  const PANELS = {
    overview: overviewHtml,
    diff: () => `${diff ? diffIntro() + diffTiles(diff) + diffHtml() : ""}${cardsHtml(panels.since)}`,
    plan: () => planHtml(plan, { esc, inl, num, traffic: u => trafficFor(u, true) }),
    findings: () => findingsHtml(cardsHtml(panels.findings)),
    decisions: decisionsHtml,
    changes: changesHtml,
    passed: passedHtml,
    limits: () => limitsHtml(cardsHtml(panels.limits)),
    ...Object.fromEntries(
      topics.map(([id]) => [
        id,
        () => `<p class="info topic-note">${ICON.info}${TOPIC_NOTE[id] || TOPIC_NOTE.other}</p>${topicTab(id)}`,
      ]),
    ),
  };
  const metaBits = [
    site.url && link(site.url, esc(String(site.url).replace(/^https?:\/\//, ""))),
    run.pagesCrawled != null && `${num(run.pagesCrawled)} pages crawled`,
    esc(fmtDate(run.date)),
    run.mode === "fix" && "Includes fixes",
  ].filter(Boolean);

  // The hash covers the script's text as it sits between its tags, leading newline included.
  const JS = "\n" + CLIENT_JS.replace("__DEFAULT_TAB__", DEFAULT_TAB);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp([HEAD_JS, JS])}">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="light dark">
<title>SEO report · ${esc(site.name)}</title>
<script>${HEAD_JS}</script>
<style>${FONT_FACES}

${CSS}${plan ? PLAN_CSS : ""}</style>
</head>
<body>
<header class="mast"><div class="wrap">
  <div class="mast-top"><div class="brand">${BRAND}<span><b>SEO Supervisor</b> · SEO report</span></div><div class="actions"><button class="theme-btn" type="button" hidden>${ICON.moon}${ICON.sun}<span class="tl">Dark</span></button><button class="pdf-btn" type="button" hidden>${ICON.print}<span>Save as PDF</span></button></div></div>
  <div class="site"><h1>${nameHtml(site.name)}</h1><ul class="meta">${metaBits.map(b => `<li>${b}</li>`).join("")}</ul></div>
</div>
<nav class="tabbar" aria-label="Report sections"><div class="wrap tabs" role="tablist">${tabs.map(([id, label, n], i) => `<button class="tab" role="tab" id="t-${id}" data-tab="${id}" aria-controls="p-${id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${label}${n != null ? `<span class="cnt${id === "diff" && n ? " hot" : ""}">${n}</span>` : ""}</button>`).join("")}</div></nav>
</header>
<main class="wrap">
  ${tabs.map(([id, label]) => `<section class="tp" id="p-${id}" role="tabpanel" aria-labelledby="t-${id}" data-title="${label}"${id === DEFAULT_TAB ? "" : " hidden"}>${PANELS[id]()}</section>`).join("\n  ")}
</main>
<footer><div class="wrap"><span>${mdFile ? `Full detail for every finding: <code>${esc(mdFile)}</code> in the same folder.` : ""}</span><span>Generated by SEO Supervisor ${VERSION}${run.auditor && run.auditor !== "seo-supervisor" ? ` · ${esc(run.auditor)}` : ""}${fmtDate(run.date) ? ` · ${esc(fmtDate(run.date))}` : ""}</span></div></footer>
<script>${JS}</script>
</body>
</html>
`;
}
