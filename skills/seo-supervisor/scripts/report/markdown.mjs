// @ts-check
// Everything from the audit file is escaped: mdSafe where the page uses inl, noteMd for plain values, noteCode for
// paths, URLs and file names, cellMd in tables.
import { glanceMd } from "./glance-md.mjs";
import { SEV, bandOf } from "../lib/score.mjs";
import { recheckOf } from "../lib/recheck.mjs";
import { planMarkdown } from "../report-plan.mjs";
import {
  SEV_LABEL,
  STATUS_LABEL,
  cellMd,
  fmtDate,
  mdSafe,
  noteCode,
  noteMd,
  num,
  plural,
  verifiedOf,
  againOf,
} from "./format.mjs";
import { needsYou, ownLabel } from "./model.mjs";
import { effortOf, groupsMd, nextStep, winOf } from "./findings.mjs";
import { GAIN_SUB, gainIf, gainNote, gainShort, gainsOf } from "./gain.mjs";
import { cleanupMd } from "./rank-cleanup.mjs";
import { SCORE_HOW, actions, hostLine, keyNumbers, plainParts, scopeText } from "./overview.mjs";

/**
 * Follows the page's order (page.mjs), every finding with all its evidence, and ends with "How the score works",
 * which the page folds into its score panel.
 */
export function markdown(
  m,
  {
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
  },
) {
  const {
    raw,
    site,
    run,
    overall,
    verdict,
    deltaOf,
    openBlockers,
    unlock,
    open,
    fixed,
    countSev,
    areas,
    decisions,
    findings,
    passed,
    notChecked,
    notes,
    notShown = [],
  } = m;
  const panels = id => (tabs[id] || []).flatMap(x => x.md);
  const L = [];
  const files = list => list.map(x => noteCode(x)).join(", ");
  L.push(`# SEO report: ${noteMd(site.name)}`, "");
  L.push(
    mdSafe(
      [
        site.url,
        run.pagesCrawled != null && `${run.pagesCrawled} pages crawled`,
        site.framework,
        (site.siteTypes || []).join(", "),
        fmtDate(run.date),
        run.mode,
      ]
        .filter(Boolean)
        .join(" · "),
    ),
    "",
  );
  if (raw.summary) L.push(mdSafe(raw.summary), "");
  const proposed = plan?.status === "proposed";
  if (plan && proposed) L.push(...planMarkdown(plan));
  if (overall) {
    L.push(`**SEO health score: ${overall.value}/100 (${bandOf(overall.value, overall.highs)[1]}).** ${verdict}.`, "");
    if (m.scoreNote) L.push(mdSafe(m.scoreNote), "");
    const delta = deltaOf(),
      md = h => h.replace(/<\/?b>/g, "**").replace(/<[^>]+>/g, "");
    if (overall.cap) L.push(m.capLine, "");
    if (unlock) {
      const host = openBlockers.filter(f => needsYou(f) && f.fixBy === "host").map(f => noteMd(f.id)),
        owner = openBlockers.filter(f => needsYou(f) && f.fixBy !== "host").map(f => noteMd(f.id));
      L.push(
        `**Fix ${openBlockers.length === 1 ? "the blocker" : `the ${openBlockers.length} blockers`} and the score rises to ${unlock.value}/100 (${bandOf(unlock.value, unlock.highs)[1]}).**${delta?.inUnlock ? ` ${md(delta.html)}.` : ""}${host.length ? ` ${host.join(", ")} ${hostLine(host.length)}` : ""}${owner.length ? ` ${owner.join(", ")} need${owner.length === 1 ? "s" : ""} you: the agent won't change ${owner.length === 1 ? "it" : "them"} without your go-ahead.` : ""}`,
        "",
      );
    }
    if (delta && !delta.inUnlock) L.push(`${md(delta.html)}.`, "");
  }
  const { fixFirst, needsYou: yours, yours: allYours, tasks, todo } = actions(m);
  if (overall) {
    // The Overview's plain-words card, read back from its HTML: code spans and bold kept, entities undone.
    const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" };
    const words = h =>
      mdSafe(
        h
          .replace(/<code>(.*?)<\/code>/g, "`$1`")
          .replace(/<\/?b>/g, "**")
          .replace(/<[^>]+>/g, "")
          .replace(/&(amp|lt|gt|quot|#39);/g, (_, e) => ENT[e]),
      );
    const p = plainParts(m, todo);
    L.push(
      "## In plain words",
      "",
      `- **What's wrong:** ${words(p.wrong)}`,
      `- **Why it matters:** ${words(p.why)}`,
      `- **What to do next:** ${words(p.next)}`,
      ...(p.good ? [`- **Going well:** ${words(p.good)}.`] : []),
      "",
    );
  }
  const { clicks, period, cwv, strategy } = keyNumbers(m);
  const item = x => `- ${x.id ? `**${noteMd(x.id)}** · ` : ""}${SEV_LABEL[x.sev]} · ${mdSafe(x.title)}`;
  if (fixFirst.length)
    L.push(
      "## Fix first",
      "",
      "What the agent can fix in code. Each line fixes one.",
      "",
      ...fixFirst.map(x => `${item(x)}${x.id ? ` · ${noteCode(`/seo-fix ${x.id}`)}` : ""}`),
      "",
    );
  if (yours.length)
    L.push(
      "## Needs you",
      "",
      "Your call, your accounts or your go-ahead: the agent won't change these without you.",
      "",
      ...yours.map(item),
      "",
      `All ${allYours.length} are under Decisions, below.`,
      "",
    );
  const wins = gainsOf(raw, todo);
  if (wins.length)
    L.push(
      "## Clicks you could win",
      "",
      GAIN_SUB,
      "",
      ...wins.map(
        ({ x, g }) => `- **${noteMd(x.id)}** · ${gainShort(g)} · ${mdSafe(x.title)}. ${gainIf(g, x.f.check)}.`,
      ),
      "",
      gainNote(todo.length > wins.length),
      "",
    );
  if (areas.length) {
    L.push("## Area scores", "", "| Area | Score | Open findings | Top issue |", "| --- | ---: | ---: | --- |");
    for (const a of areas)
      L.push(
        `| ${cellMd(noteMd(a.name))} | ${a.value} | ${a.top.length} | ${cellMd(a.top[0] ? mdSafe(a.top[0].title) : "All checks pass")} |`,
      );
    L.push("");
  }
  if (overall) L.push(`${scopeText(m)} Limits, below.`, "");
  L.push(
    `Open: ${open.length} (${SEV.map(s => `${countSev(s)} ${SEV_LABEL[s].toLowerCase()}`).join(", ")}) · Fixed: ${fixed.length} · Rules passing: ${overall ? `${overall.passing} of ${overall.rules}` : "n/a"}`,
    "",
  );
  if (clicks != null || cwv)
    L.push(
      [
        clicks != null && `Clicks from Google: ${num(clicks)}${period ? ` (${noteMd(period)})` : ""}`,
        cwv && `Core Web Vitals (real visitors, ${noteMd(strategy)}): ${cwv.toLowerCase()}`,
      ]
        .filter(Boolean)
        .join(" · "),
      "",
    );
  if (plan && !proposed) L.push(...planMarkdown(plan));
  const options = d => [...(d.options || []).map(o => `- ${mdSafe(o)}`), ...((d.options || []).length ? [""] : [])];
  L.push("## Findings", "");
  for (const f of findings) {
    // Titles and what's wrong can quote crawled pages and Google's messages, so they're escaped like evidence.
    L.push(
      `### ${noteMd(f.id)} · ${SEV_LABEL[f.severity]}${ownLabel(f) ? ` · ${ownLabel(f)}` : ""} · ${mdSafe(f.title)}`,
      "",
    );
    L.push(
      `Status: ${noteMd(STATUS_LABEL[f.status] || f.status)} · Area: ${noteMd(f.category)}${f.rule ? ` · Rule: ${noteMd(f.rule)}` : ""}${f.count ? ` · Cases: ${noteMd(f.count)}` : ""}${effortOf(f) ? ` · ${effortOf(f)}` : ""}`,
      "",
    );
    if (f.what) L.push(`**What's wrong.** ${mdSafe(f.what)}`, "");
    if (f.why) L.push(`**Why it matters.** ${mdSafe(f.why)}`, "");
    if (f.fix) L.push(`**How to fix.** ${mdSafe(f.fix)}`, "");
    if (f.decision) {
      L.push(`**Decision needed.** ${mdSafe(f.decision.question || "")}`, "", ...options(f.decision));
      if (f.decision.recommendation) L.push(`Recommended: ${mdSafe(f.decision.recommendation)}`, "");
    }
    if (f.fixed)
      L.push(
        `**What was done.** ${mdSafe(f.fixed.summary || "")}${(f.fixed.files || []).length ? ` Files: ${files(f.fixed.files)}.` : ""}${verifiedOf(f.fixed) ? ` Verified: ${mdSafe(verifiedOf(f.fixed))}.` : ""}${againOf(f, m.run?.date) ? ` ${mdSafe(againOf(f, m.run?.date))}` : ""}`,
        "",
      );
    const w = winOf(raw, f);
    if (w) L.push(`**${w[0]}** ${w[1]}`, "");
    const t = trafficOf(f);
    if (t) L.push(`${noteMd(t.text)} on ${noteCode(t.path)}`, "");
    const c = clarityOf(f);
    if (c) L.push(`${noteMd(c.text)} on ${noteCode(c.path)}`, "");
    if (groupsMd(f)) L.push(groupsMd(f), "");
    if ((f.evidence || []).length) {
      L.push("| Where | Detail |", "| --- | --- |");
      for (const e of f.evidence)
        L.push(
          `| ${cellMd([e.url && noteCode(e.url), e.file && noteCode(`${e.file}${e.line ? ":" + e.line : ""}`)].filter(Boolean).join(" "))} | ${cellMd(mdSafe(e.detail))} |`,
        );
      if (f.count > f.evidence.length) L.push("", `${f.count - f.evidence.length} more cases not listed.`);
      L.push("");
    }
    if (nextStep(f, decisions)) L.push(`**Next step.** ${mdSafe(nextStep(f, decisions))}`, "");
    const rc = recheckOf(f);
    if (rc) L.push(`**Check the fix yourself.** ${noteCode(rc.command)} ${rc.hint}`, "");
  }
  L.push(...panels("findings"));
  if (decisions.length || tasks.length || cleanupMd(raw).length) {
    L.push("## Decisions", "", ...cleanupMd(raw));
    for (const d of decisions) {
      L.push(`### ${d.id ? `${noteMd(d.id)}: ` : ""}${mdSafe(d.question)}`, "");
      if (d.context) L.push(mdSafe(d.context), "");
      L.push(...options(d));
      if (d.recommendation) L.push(`**Recommended:** ${mdSafe(d.recommendation)}`, "");
    }
    if (tasks.length)
      L.push(
        "### Your tasks",
        "",
        "Findings only you can resolve: a setting on your host or an account, your content or your facts. The agent won't change them without your go-ahead.",
        "",
        ...tasks.map(f => `- **${noteMd(f.id)}** ${mdSafe(f.title)} · ${SEV_LABEL[f.severity]}`),
        "",
      );
  }
  const cards = glanceMd(m);
  for (const [id, label] of topics)
    L.push(
      `## ${label}`,
      "",
      "Information only: nothing here changes the score.",
      "",
      ...(cards[id] || []),
      ...panels(id),
    );
  if (diff || tabs.since) L.push("## Since last audit", "");
  if (diff) {
    L.push(...burstMd(), `Compared with the crawl of ${noteMd(fmtDate(diff.since))}.`, "");
    if (googleUpdatesText()) L.push(googleUpdatesText(), "");
    if (googlePostsText()) L.push(googlePostsText(), "");
    for (const [h, list] of diffSections(diff))
      L.push(`### ${h}`, "", ...list.map(c => `- ${noteCode(c.path)} ${noteMd(diffText(c))}`), ""); // crawled titles and robots.txt rules, escaped
    for (const t of unknownLines(diff)) L.push(t, "");
    for (const [h, l] of [
      ["Pages added", diff.added],
      ["Pages gone", diff.removed],
      ["Files gone", diff.filesRemoved],
    ])
      if ((l || []).length) L.push(`### ${h}`, "", ...l.map(p => `- ${noteCode(p)}`), "");
    L.push(...linksDroppedMd());
  }
  L.push(...panels("since"));
  if (fixed.length) {
    L.push("## Fixed", "");
    for (const f of fixed)
      L.push(
        `- **${noteMd(f.id)}** ${mdSafe(f.title)}${f.fixed?.summary ? `: ${mdSafe(f.fixed.summary)}` : ""}${(f.fixed?.files || []).length ? ` (${files(f.fixed.files)})` : ""}${verifiedOf(f.fixed) ? `. Verified: ${mdSafe(verifiedOf(f.fixed))}` : ""}${againOf(f, m.run?.date) ? `. ${mdSafe(againOf(f, m.run?.date))}` : ""}`,
      );
    L.push("");
  }
  if (m.passing.length) {
    L.push("## Passing", "");
    for (const p of m.passing)
      L.push(`- **${noteMd(p.rule)}** ${mdSafe(p.title)}${p.detail ? ` (${mdSafe(p.detail)})` : ""}`);
    L.push("");
  }
  if (notChecked.length || notes.length || notShown.length || tabs.limits) {
    L.push("## Limits", "");
    for (const n of notChecked) L.push(`- **${noteMd(n.area || n.rule)}:** ${mdSafe(n.reason || "")}`);
    for (const n of notes) L.push(`- ${mdSafe(n)}`);
    L.push("");
    if (notShown.length)
      L.push(
        "### Not shown",
        "",
        "Results that were produced but can't be shown in this report, and why. Information only: they never change the score.",
        "",
        ...notShown.map(n => `- **${noteMd(n.what)}:** ${noteMd(n.why)}`),
        "",
      );
    L.push(...panels("limits"));
  }
  L.push("## How the score works", "", SCORE_HOW, "");
  return L.join("\n");
}
