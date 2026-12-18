#!/usr/bin/env node
// @ts-check
// Renders an audit JSON (or raw seo-crawl / content-scan output) as one self-contained HTML page that makes no network
// requests, plus a Markdown copy with every finding in full. The JSON shape and score model are in ../report-format.md.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve, basename, join } from "node:path";
import { SEV, bandOf, isOpen, knownChecks } from "./lib/score.mjs";
import { CHECKS } from "./crawl/catalog.mjs";
import { isMain } from "./lib/is-main.mjs";
import { Fail, annotation, runMain } from "./lib/cli.mjs";
import { parseArgs } from "./lib/args.mjs";
import { SEV_LABEL, esc, link, mdLink, noteMd, plural } from "./report/format.mjs";
import { buildModel, isRuleId } from "./report/model.mjs";
import { loadSources } from "./report/sources.mjs";
import { csvFiles } from "./report/csv-export.mjs";
import { overviewLines } from "./report/overview-lines.mjs";
import { searchTraffic } from "./report/traffic.mjs";
import { diffParts } from "./report/diff.mjs";
import { findingTabs } from "./report/findings.mjs";
import { sitePanels } from "./report/panels/site.mjs";
import { linkPanels } from "./report/panels/links.mjs";
import { aiPanels } from "./report/panels/ai.mjs";
import { contentPanels } from "./report/panels/content.mjs";
import { speedPanels, vitalsHtml } from "./report/panels/speed-media.mjs";
import { localPanels } from "./report/panels/local.mjs";
import { connectionPanels } from "./report/panels/connections.mjs";
import {
  logsPanel,
  brandTrendPanel,
  topSearchesPanel,
  keywordIdeasPanel,
  keywordDataPanel,
  indexVerdictPanel,
  indexCoveragePanel,
  appearancePanel,
  neverShownPanel,
  updateImpactPanel,
  dropStartPanel,
  changeByPanel,
} from "./report/panels/data-search.mjs";
import { schemaInventoryPanel } from "./report/panels/data-site.mjs";
import { overviewHtml } from "./report/overview.mjs";
import { pageHtml } from "./report/page.mjs";
import { markdown } from "./report/markdown.mjs";
import { byTab, cardParts, deeper, panelHtml, panelMd, topicHtml } from "./report/panel.mjs";
import { glanceHtml } from "./report/glance.mjs";
import { searchGlance } from "./report/glance-search.mjs";
import { rankCard } from "./report/rank-cleanup.mjs";
import { siteGlance } from "./report/glance-site.mjs";
import { speedGlance, linksGlance } from "./report/glance-more.mjs";

/**
 * Builds the report as text and writes nothing.
 * @param {any} raw the parsed JSON
 * @param {{ dir?: string, mdFile?: string | null, withData?: boolean }} [opts] dir: the audit's folder, whose
 *   settings.json applies; mdFile: the Markdown file's name for the page to mention, or null for no Markdown (md is
 *   then null too); withData: a crawl also shows the result files beside it, as an audit does
 * @returns {{ html: string, md: string | null, receipt: string[], model: any }} receipt: the lines printed before
 *   "Wrote:"; model: what --fail-on reads
 */
export function render(raw, { dir = process.cwd(), mdFile = null, withData = false } = {}) {
  const { raw: full, notShown } = loadSources(raw, dir, { withData }),
    m = { raw: full, mdFile, notShown, ...buildModel(full, dir) }; // adds the result files beside the audit
  const plan = raw.plan && typeof raw.plan === "object" ? raw.plan : null;
  // Each module builds its parts from the model; what one needs from another is passed in by name.
  const {
    speedText,
    authorityText,
    ahrefsCredit,
    labSpeedText,
    lcpText,
    lighthouseText,
    googleUpdatesText,
    desktopSpeedText,
  } = overviewLines(m);
  const { linked, links, moreLinks, outLinks, linkIdeas, queryGaps, linkedOnce, linkStrength, strength } =
    linkPanels(m);
  const {
    trafficFor,
    trafficOf,
    trafficHtml,
    clarityOf,
    clarityHtml,
    searchLines,
    positionsText,
    analyticsSplitLines,
  } = searchTraffic(m, { linked });
  const {
    diff,
    diffIntro,
    diffHtml,
    posts,
    timeline,
    googlePostsText,
    burstMd,
    diffSections,
    diffText,
    unknownLines,
    linksDroppedMd,
  } = diffParts(m, { googleUpdatesText });
  const { findingsHtml, decisionsHtml, changesHtml, passedHtml, limitsHtml, recheckNote, decisionCount } = findingTabs(
    m,
    { trafficHtml, clarityHtml },
  );
  const {
    views: viewsOf,
    trustAdd,
    viewsMd,
    hstsPreload,
    crawlCoverage,
    browser,
    pageScores,
    checkSettings: checkSettingsPanel,
    settingRows,
    settingsSummary,
  } = sitePanels(m);
  const { agents, aiCrawlers, aiAnswers } = aiPanels(m);
  const { writing, productData, descriptions, appsPdfs, audience } = contentPanels(m);
  const { images, lighthouseDetail, speedDetails, a11y } = speedPanels(m);
  const { local, geoGridCard, geoGridMd } = localPanels(m);
  const { connections, changeCheck, newSearches, lostSearches, bingView, engineGaps, analyticsGaps } =
    connectionPanels(m);

  // The one-line summaries, each topic's as one panel of quiet lines (a closed row on the page). A "Label: value" line
  // reads as a labelled row on the page; the Markdown keeps the line as it is. count: the row's chip, from the lines.
  const lines =
    (title, list, count = l => "") =>
    () => {
      const l = list().filter(Boolean);
      const kv = x => (typeof x === "string" ? /^([^\n]{2,60}?): (.+)$/s.exec(x) : null);
      const blocks = [];
      for (const x of l) {
        const m = kv(x);
        if (!m || /https?:/.test(m[1])) {
          blocks.push({ quiet: x });
          continue;
        }
        const row = `<li class="kv"><b>${esc(m[1])}</b><span>${esc(m[2])}</span></li>`;
        const last = blocks.at(-1);
        if (last?.rows) {
          last.rows.push(row);
          last.md.push(noteMd(x), "");
        } else blocks.push({ rows: [row], md: [noteMd(x), ""] });
      }
      return (
        l.length && {
          title,
          count: count(l),
          blocks: blocks.map(b => (b.rows ? { html: `<ul class="lim">${b.rows.join("")}</ul>`, md: b.md } : b)),
        }
      );
    };
  // The sources the search lines come from, for the row's chip.
  const SOURCES = [
    ["Bing", "Bing"],
    ["Google Analytics", "Analytics"],
    ["Matomo", "Matomo"],
    ["PostHog", "PostHog"],
    ["Microsoft Clarity", "Clarity"],
  ];
  const searchLinesPanel = lines(
    "Search at a glance",
    () => [
      ...searchLines(),
      positionsText(),
      ...analyticsSplitLines(),
      googleUpdatesText() && { html: googleUpdatesText(true), md: googleUpdatesText() },
    ],
    l =>
      SOURCES.filter(([s]) => l.some(x => typeof x === "string" && x.startsWith(s)))
        .map(([, name]) => name)
        .join(", "),
  );
  const speedLinesPanel = lines(
    "Speed at a glance",
    () => [speedText(), desktopSpeedText(), labSpeedText(), lcpText(), lighthouseText()],
    l => String(l.length),
  );
  // Ahrefs' licence requires its credit beside a Domain Rating.
  const credit = ahrefsCredit();
  const authority = lines("Authority", () => [
    authorityText() && {
      html: `${esc(authorityText())}${credit ? ` · ${link(credit.url, esc(credit.text))}` : ""}`,
      md: `${noteMd(authorityText())}${credit ? ` · ${mdLink(credit.url, noteMd(credit.text))}` : ""}`,
    },
  ]);
  // Score views are labelled as estimates. Like every topic panel, they and the rank grid sit a heading level down in
  // the Markdown.
  const ESTIMATES = "Estimates, not part of the score";
  /** @type {[() => string, () => string[]]} */
  // On the page the views are the Site & content tiles, and the trust suggestions are a row of their own.
  const views = [
    () => "",
    () => {
      const v = viewsMd();
      return v.length ? ["### Score views", "", `${ESTIMATES}.`, "", ...v.slice(2)] : [];
    },
  ];
  /** @type {[() => string, () => string[]]} */
  const grid = [() => "", () => deeper(geoGridMd(), 1)];

  // [tab, card, panel] rows. Panels that share a card render as one box. "since", "limits" and "findings" add to
  // those existing tabs.
  const [S, SP, L, SC] = ["search-ai", "speed", "links", "site-content"];
  const SPEED = m.lighthouse.length ? "Speed and Lighthouse" : "Speed"; // the card names Lighthouse only when it ran
  const tabs = byTab([
    [S, "Search traffic", searchLinesPanel],
    [S, "Search traffic", () => dropStartPanel(m)],
    [S, "Search traffic", () => changeByPanel(m)],
    [S, "Search traffic", () => updateImpactPanel(m)],
    [S, "Search traffic", () => topSearchesPanel(m)],
    [S, "Search traffic", () => brandTrendPanel(m)],
    [S, "Search traffic", () => indexCoveragePanel(m)],
    [S, "Search traffic", () => indexVerdictPanel(m)],
    [S, "Search traffic", () => appearancePanel(m)],
    [S, "Search traffic", () => neverShownPanel(m)],
    [S, "Search traffic", newSearches],
    [S, "Search traffic", lostSearches],
    [S, "Search traffic", connections],
    [S, "Search traffic", bingView],
    [S, "Search traffic", engineGaps],
    [S, "Search traffic", analyticsGaps],
    [S, "Search traffic", posts],
    [S, "Search ideas", () => keywordIdeasPanel(m)],
    [S, "Search ideas", () => keywordDataPanel(m)],
    [S, "Search ideas", queryGaps],
    [S, "AI crawlers, agents and answers", aiCrawlers],
    [S, "AI crawlers, agents and answers", agents],
    [S, "AI crawlers, agents and answers", () => logsPanel(m)],
    [S, "AI crawlers, agents and answers", aiAnswers],
    [SP, null, [() => vitalsHtml(m.raw), () => []]],
    [SP, SPEED, speedLinesPanel],
    [SP, SPEED, lighthouseDetail],
    [SP, SPEED, speedDetails],
    [SP, SPEED, images],
    [L, "Internal links", linkStrength],
    [L, "Internal links", linkedOnce],
    [L, "Internal links", linkIdeas],
    [L, "Links from other sites", [() => "", () => panelMd(authority(), "###")]], // a chart card on the page
    [L, "Links from other sites", links],
    [L, "Links from other sites", moreLinks],
    [L, "Links to other sites", outLinks],
    [SC, null, views],
    [SC, "Structured data", () => schemaInventoryPanel(m)],
    [SC, "Local business", local],
    [SC, "Local business", grid],
    [SC, "Content and writing", writing],
    [SC, "Content and writing", descriptions],
    [SC, "Content and writing", audience],
    [SC, "Content and writing", productData],
    [SC, "Content and writing", [() => panelHtml(trustAdd(), true), () => []]],
    [SC, "Content and writing", pageScores],
    [SC, "Site hygiene", crawlCoverage],
    [SC, "Site hygiene", browser],
    [SC, "Site hygiene", hstsPreload],
    [SC, "Site hygiene", appsPdfs],
    [SC, "Site hygiene", a11y],
    ["since", "Over time", timeline],
    ["since", "Over time", changeCheck],
    ["limits", "Check settings", checkSettingsPanel],
    ["findings", "Checking a fix yourself", recheckNote],
  ]);
  // Each topic tab: its tiles and charts, then its rows. On Site & content the local business comes first and the schema
  // inventory joins the content rows.
  const GLANCE = {
    [S]: () => searchGlance(m, cardParts(tabs[S])),
    [SP]: () => speedGlance(m),
    [L]: () => linksGlance(m, { strength, credit }, cardParts(tabs[L])),
    [SC]: () => siteGlance(m, { views: viewsOf(), grid: geoGridCard() }, cardParts(tabs[SC])),
  };
  const TOPIC = {
    [S]: { more: { "Search traffic": "More search numbers" } },
    [SP]: { more: { [SPEED]: "All speed numbers" } },
    [SC]: {
      order: ["Local business", "Content and writing", "Site hygiene"],
      alias: { "Structured data": "Content and writing" },
    },
  };
  // The tracked searches are a card of their own, so they open the tab when nothing else does.
  if (!tabs[S] && rankCard(m.raw)) tabs[S] = [];
  const topicTab = id => topicHtml(tabs[id], GLANCE[id] ? glanceHtml(GLANCE[id]()) : "", TOPIC[id]);
  // The topic tabs that have something to show, in this order.
  const topics = /** @type {[string, string][]} */ ([
    [S, "Search & AI"],
    [SP, "Speed"],
    [L, "Links"],
    [SC, "Site & content"],
  ]).filter(([id]) => tabs[id]);

  const html = pageHtml(m, {
    plan,
    diff,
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
    tabs,
    topicTab,
    overviewHtml: () => overviewHtml(m),
  });
  const md = mdFile
    ? markdown(m, {
        plan,
        diff,
        topics,
        tabs,
        burstMd,
        googleUpdatesText,
        googlePostsText,
        diffSections,
        diffText,
        unknownLines,
        linksDroppedMd,
        trafficOf,
        clarityOf,
      })
    : null;
  const { overall, verdict, unlock, openBlockers, open, countSev, fixed, checkSettings } = m;
  const receipt = [
    overall
      ? `SEO health score: ${overall.value}/100 (${bandOf(overall.value, overall.highs)[1]}). ${verdict}.`
      : verdict,
    m.scoreNote,
    unlock &&
      `Fixing the ${openBlockers.length === 1 ? "blocker" : `${openBlockers.length} blockers`} raises it to ${unlock.value}/100 (${bandOf(unlock.value, unlock.highs)[1]}).`,
    `Open: ${open.length} (${SEV.map(s => `${countSev(s)} ${SEV_LABEL[s].toLowerCase()}`).join(", ")}) · fixed: ${fixed.length}${overall ? ` · rules passing: ${overall.passing} of ${overall.rules}` : ""}`,
    diff &&
      [diff.regressions, diff.improvements].some(l => Array.isArray(l) && l.length) &&
      `Since last audit: ${plural(Array.isArray(diff.regressions) ? diff.regressions.length : 0, "regression")}, ${plural(Array.isArray(diff.improvements) ? diff.improvements.length : 0, "improvement")}.`,
    settingRows().length &&
      `Check settings (settings.json): ${settingsSummary()}. The score leaves turned-off checks out.`,
    ...checkSettings.warnings.map(w => `Settings warning: ${w}`),
    fixed.some(f => f.fixed?.verifiedOn === "local") &&
      `Checked on this computer only: ${fixed
        .filter(f => f.fixed?.verifiedOn === "local")
        .map(f => f.id)
        .join(", ")}. Check each on a deploy before launch.`,
    m.notReported.ids.length &&
      `Not reported: ${m.notReported.ids.length} of the ${m.notReported.total} rules that apply aren't in passed, findings or notChecked, so the score leaves them out: ${m.notReported.ids.join(", ")}. Put each in one of the three and render again.`,
  ].filter(Boolean);
  return { html, md, receipt, model: m };
}

/**
 * The --fail-on gate's reasons, none when it passes. A level fails on any open finding at it or worse; a rule ID or
 * check id fails when it's open or couldn't be checked. Won't-fix findings are decided, so they never count. file and
 * line come from a finding's first evidence item with a file.
 * @param {ReturnType<typeof buildModel>} m @param {string[]} words levels, rule IDs and check ids
 * @returns {{ text: string, file?: string, line?: number | string }[]}
 */
export function gate({ findings, notChecked }, words) {
  const level = Math.max(-1, ...words.map(w => SEV.indexOf(w))),
    rules = new Set(words.map(w => CHECKS[w]?.[0] || w));
  return [
    ...findings
      .filter(
        f =>
          isOpen(f) &&
          f.status !== "wont-fix" &&
          (SEV.indexOf(f.severity) <= level || words.includes(f.rule) || words.includes(f.check)),
      )
      .map(f => ({
        text: `${f.id} ${SEV_LABEL[f.severity].toLowerCase()}: ${f.title}`,
        at: Array.isArray(f.evidence) ? f.evidence.find(e => e?.file) : null,
      })),
    ...notChecked
      .filter(n => rules.has(n?.rule))
      .map(n => ({ text: `${n.rule} couldn't be checked: ${n.reason}`, at: null })),
  ].map(({ text, at }) => ({ text: String(text).replace(/\s+/g, " ").trim(), file: at?.file, line: at?.line }));
}

// Prints the page with its print styles: every tab in turn, findings open, light colours. The browser modules load
// only for --pdf.
async function printPdf(htmlPath, pdf) {
  const [{ findBrowser }, { launchChrome }, { installedBrowser }, { pathToFileURL }] = await Promise.all([
    import("./checks/render.mjs"),
    import("./lib/cdp.mjs"),
    import("./lib/settings-dir.mjs"),
    import("node:url"),
  ]);
  const browser = findBrowser() || installedBrowser();
  if (!browser)
    throw new Error(
      "no Chrome or Edge found, so no PDF was made (the HTML report is ready). Install Chrome or Edge, or set CHROME_PATH to it; in a container or CI, the owner can add one with npx seo-supervisor --with-browser (it downloads Chrome).",
    );
  const chrome = await launchChrome(browser, { timeoutMs: 60000 });
  try {
    const page = await chrome.newPage();
    await page.send("Page.enable");
    const loaded = new Promise((ok, no) => {
      page.on("Page.loadEventFired", ok);
      setTimeout(
        no,
        60000,
        new Error("the report didn't finish loading in Chrome within 60 s, so no PDF was made."),
      ).unref();
    });
    await page.send("Page.navigate", { url: pathToFileURL(htmlPath).href });
    await loaded;
    await page.send("Runtime.evaluate", { expression: "document.fonts.ready.then(() => true)", awaitPromise: true });
    // Every collapsed panel opens, as a browser's own print does (beforeprint), so the PDF holds them all.
    await page.send("Runtime.evaluate", {
      expression: "document.querySelectorAll('details').forEach(d => { d.open = true; })",
    });
    const { data } = await page.send("Page.printToPDF", {
      printBackground: true,
      paperWidth: 8.27,
      paperHeight: 11.69,
    }); // A4, in inches
    writeFileSync(pdf, Buffer.from(data, "base64"));
  } finally {
    await chrome.close();
  }
}

// Exits 0 when written, 1 when only the PDF failed, 2 on a usage error or an input that's missing or isn't JSON.
// --fail-on adds 1 for what it gates and 2 for an audit that couldn't run; the report is written first either way.
const USAGE = `Usage: node render-report.mjs <audit.json|seo-crawl.json|content-scan.json> [--out report.html] [--md report.md] [--no-md] [--pdf] [--csv <folder>] [--with-data] [--fail-on <level,IDs> [--format github]]

--csv <folder>   also write findings.csv and pages.csv there, for a spreadsheet
--with-data      a crawl also shows the data files beside it (google.json, keys.json and the others), as an audit does

--fail-on high   for CI: exit 1 when a finding at that level or worse is open (blocker, high, medium
                 or low), or when a rule (TRUST-07) or check (cert-expired) it names is open or
                 couldn't be checked; exit 2 when the audit couldn't run. Every reason is on one line.
--format github  also prints each reason as a GitHub Actions error annotation, at the finding's file
                 and line when its evidence has one.`;
async function main(argv) {
  // The input file is the one word that isn't an option, wherever it sits (--out x.html audit.json works too).
  const args = parseArgs(argv, {
      flags: ["out", "md", "fail-on", "format", "csv"],
      booleans: ["no-md", "pdf", "with-data"],
      positionals: 1,
      usage: USAGE,
    }),
    inPath = args._[0];
  if (!inPath || args.out === true || args.md === true || args["fail-on"] === true || args.csv === true)
    throw new Fail(USAGE.slice(0, USAGE.indexOf("\n")));
  // A word shaped like a rule ID is one, unless it's a check id with digits (soft-404).
  const known = knownChecks(),
    failOn =
      typeof args["fail-on"] === "string"
        ? args["fail-on"]
            .split(",")
            .map(w => w.trim())
            .filter(Boolean)
            .map(w => (/^[a-z]+-\d+$/i.test(w) && !known.has(w.toLowerCase()) ? w.toUpperCase() : w.toLowerCase()))
        : null;
  if (failOn) {
    // A mistyped rule ID would match nothing and pass silently.
    const bad = failOn.find(w => !SEV.includes(w) && !known.has(w) && !(/^[A-Z]+-\d+$/.test(w) && isRuleId(w)));
    if (!failOn.length || bad !== undefined)
      throw new Fail(
        `render-report: --fail-on takes blocker, high, medium or low, rule IDs like TRUST-07 and check ids like cert-expired, comma-separated${bad ? ` (got “${bad}”${/^[A-Z]+-\d+$/.test(bad) ? ", which isn't a rule in rules/ or site-types/" : ""})` : ""}.`,
      );
  }
  const github = args.format === "github";
  if (args.format !== undefined && (!failOn || !(github || args.format === "text")))
    throw new Fail(`render-report: --format takes text or github, and goes with --fail-on.`);
  const outPath = resolve(args.out || inPath.replace(/\.json$/i, "") + ".html");
  const mdPath = args["no-md"] ? null : resolve(args.md || outPath.replace(/\.html?$/i, "") + ".md");
  const text = readFileSync(inPath, "utf8");
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new Fail(`render-report: ${inPath} isn't valid JSON (${e.message}).`);
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new Fail(`render-report: ${inPath} isn't an audit: it should hold one JSON object (report-format.md).`);
  const { html, md, receipt, model } = render(raw, {
    dir: dirname(resolve(inPath)),
    mdFile: mdPath ? basename(mdPath) : null,
    withData: args["with-data"] === true,
  });
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, html);
  if (mdPath) writeFileSync(mdPath, md);
  const csvDir = typeof args.csv === "string" ? resolve(args.csv) : null;
  if (csvDir) {
    mkdirSync(csvDir, { recursive: true });
    for (const [name, csv] of Object.entries(csvFiles(model, model.raw))) writeFileSync(join(csvDir, name), csv);
  }
  const pdfPath = args.pdf ? outPath.replace(/\.html?$/i, "") + ".pdf" : null;
  const pdfError = pdfPath
    ? await printPdf(outPath, pdfPath).then(
        () => null,
        e => e.message,
      )
    : null;
  console.log(
    [
      ...receipt,
      `Wrote: ${[outPath, mdPath, pdfPath && !pdfError && pdfPath, csvDir && join(csvDir, "*.csv")].filter(Boolean).join(", ")}`,
    ]
      .filter(Boolean)
      .join("\n"),
  );
  if (pdfError) console.error(`render-report: ${pdfError}`);
  if (failOn) {
    const spec = failOn.join(","),
      title = `SEO gate (--fail-on ${spec})`;
    if (!model.overall || model.run.pagesCrawled === 0) {
      const e = raw.errors?.[0],
        msg = `render-report: --fail-on ${spec}: the audit couldn't run: ${model.run.pagesCrawled === 0 ? "the crawl read no pages" : "it has no checked rules"}${e?.url ? ` (${e.url} answered ${e.status ? `status ${e.status}` : "nothing"})` : ""}.`;
      if (github) console.log(annotation("error", msg, { title }));
      throw new Fail(msg);
    }
    const reasons = gate(model, failOn);
    if (reasons.length) {
      if (github)
        for (const r of reasons) console.log(annotation("error", r.text, { file: r.file, line: r.line, title }));
      console.error(`render-report: --fail-on ${spec} failed: ${reasons.map(r => r.text).join("; ")}`);
      return 1;
    }
    console.log(`render-report: --fail-on ${spec} passed.`);
  }
  if (pdfError) return 1;
}

if (isMain(import.meta.url)) await runMain(() => main(process.argv.slice(2)));
