// @ts-check
// The report's model: the audit read once, with check settings applied and the score worked out.
import { inTopic, topicLabel, topicOf } from "../lib/topics.mjs";
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { EARN, isOpen, buildRules as rulesOf, score, scoreSummary } from "../lib/score.mjs";
import { plural, obj, isText } from "./format.mjs";
import { byStake, stakeOf } from "./traffic.mjs";

// The rule IDs the skill's own rule files define. A site type's rules apply once the audit reports any of them.
const SKILL_DIR = new URL("../../", import.meta.url);
let ruleIds;
const ruleIdsOf = () =>
  (ruleIds ??= ["rules", "site-types"].flatMap(d =>
    readdirSync(new URL(d + "/", SKILL_DIR))
      .filter(f => f.endsWith(".md"))
      .flatMap(f =>
        [...readFileSync(new URL(`${d}/${f}`, SKILL_DIR), "utf8").matchAll(/^### ([A-Z]+-\d+) ·/gm)].map(m => ({
          id: m[1],
          type: d === "rules" ? null : f.slice(0, -3),
        })),
      ),
  ));
/** True for a rule ID the skill's rule files define (TRUST-07, not TRUST-7). */
export const isRuleId = id => ruleIdsOf().some(r => r.id === id);
// "SHOP-01–SHOP-09" or "SHOP-01 to 09" names every rule in between.
const idsIn = s =>
  (s.match(/\b[A-Z]+-\d+(?:\s*(?:–|-|to)\s*(?:[A-Z]+-)?\d+)?/g) || []).flatMap(m => {
    const [, p, a, b] = /^([A-Z]+)-(\d+)(?:\s*(?:–|-|to)\s*(?:[A-Z]+-)?(\d+))?/.exec(m) || [];
    if (!b || Number(b) < Number(a) || Number(b) - Number(a) > 50) return [`${p}-${a}`];
    return Array.from(
      { length: Number(b) - Number(a) + 1 },
      (_, i) => `${p}-${String(Number(a) + i).padStart(a.length, "0")}`,
    );
  });
// Whether settings.json beside the audit records the owner's yes to the off-site brand lookup; an older
// "outsideChecks": true means the default list, which has it.
function brandApproved(dir) {
  try {
    const o = JSON.parse(readFileSync(join(dir, "settings.json"), "utf8").replace(/^\uFEFF/, "")).outsideChecks;
    return o === true || (o?.on === true && Array.isArray(o.approved) && o.approved.includes("brand"));
  } catch {
    return false;
  }
}

/**
 * The rules that apply but appear nowhere in passed, findings or notChecked: every rule in rules/, and those of the
 * site types the audit names in site.siteTypes. @param {any} raw
 */
export function unreported(raw, topic = null) {
  const arr = v => (Array.isArray(v) ? v : []);
  // A finding judges its rule and the ones it names as "Related:", as report-format.md says to merge one cause.
  const related = f => (typeof f?.what === "string" ? /Related:\s*([^.]*)/.exec(f.what)?.[1] : null);
  const said = new Set(
    [...arr(raw.passed), ...arr(raw.findings), ...arr(raw.notChecked)]
      .flatMap(x => [x?.rule, x?.area, related(x)].filter(v => typeof v === "string"))
      .flatMap(idsIn),
  );
  const types = new Set(arr(raw.site?.siteTypes));
  const apply = ruleIdsOf().filter(r => (!r.type || types.has(r.type)) && (!topic || inTopic(r.id, topic)));
  const ids = apply.filter(r => !said.has(r.id)).map(r => r.id);
  return { ids: ids.sort((a, b) => a.localeCompare(b, "en", { numeric: true })), total: apply.length };
}

// Hand-written audits: normalise the shapes the renderers rely on.
const listOf = v => (Array.isArray(v) ? v : [v]).filter(isText);
function shaped(raw) {
  const finding = f =>
    !obj(f)
      ? f
      : {
          ...f,
          ...(f.category != null && !isText(f.category) ? { category: "Other" } : {}),
          ...(obj(f.decision) ? { decision: { ...f.decision, options: listOf(f.decision.options ?? []) } } : {}),
          ...(obj(f.fixed) ? { fixed: { ...f.fixed, files: listOf(f.fixed.files ?? []) } } : {}),
        };
  return {
    ...raw,
    ...(Array.isArray(raw.findings) ? { findings: raw.findings.map(finding) } : {}),
    ...(Array.isArray(raw.decisions)
      ? { decisions: raw.decisions.map(d => (obj(d) ? { ...d, options: listOf(d.options ?? []) } : d)) }
      : {}),
  };
}

export const needsYou = f => (f.fixBy === "owner" || f.fixBy === "host") && isOpen(f);
export const ownLabel = f => (!needsYou(f) ? "" : f.fixBy === "host" ? "Host or CDN" : "Needs you");

/**
 * @param {any} raw the audit JSON (or raw seo-crawl / content-scan output)
 * @param {string} dir the audit file's folder: its settings.json applies
 */
export function buildModel(raw, dir) {
  raw = shaped(raw);
  // A topic check ("just check my schema") keeps that area's rules only, everywhere the report reads them.
  const topic = topicOf(raw.run?.topic);
  if (topic) {
    const keep = x => !x?.rule || inTopic(x.rule, topic),
      arr = v => (Array.isArray(v) ? v : []);
    raw = {
      ...raw,
      findings: arr(raw.findings).filter(keep),
      passed: arr(raw.passed).filter(keep),
      notChecked: arr(raw.notChecked).filter(keep),
    };
  }
  const isCrawl = raw.tool === "seo-supervisor-crawler";
  const isScan = raw.tool === "seo-supervisor-content-scan";
  const host = () => {
    try {
      return new URL(raw.siteOrigin).host;
    } catch {
      return String(raw.siteOrigin || "Website");
    }
  };
  const site = raw.site || {
    name: isCrawl ? host() : isScan ? `Content: ${basename(String(raw.source))}` : "Website",
    url: raw.siteOrigin || "",
  };
  const run = { ...(raw.run || {}) };
  if (isCrawl)
    Object.assign(run, {
      mode: "crawl",
      date: raw.crawledAt,
      pagesCrawled: raw.stats?.htmlPages,
      auditor: "seo-crawl.mjs " + raw.version,
    });
  if (isScan) Object.assign(run, { mode: "content scan", date: raw.scannedAt, auditor: "content-scan.mjs" });
  // scoreSummary applies settings.json before scoring, the same way the dashboard does.
  const { findings, checkSettings, passed, unproven, open, rules, overall, unlock, countSev } = scoreSummary(raw, dir);
  // The pages with the most key events and clicks first; the sort is stable, so the rest keep the audit's order.
  if (raw.traffic || raw.analytics)
    for (const f of findings)
      if (Array.isArray(f.evidence))
        f.evidence = f.evidence
          .map(e => ({ e, s: stakeOf(raw, [e]) }))
          .sort((a, b) => byStake(a.s, b.s))
          .map(x => x.e);
  // Every rule that applies should end in passed, findings or notChecked; review mode checks only what changed.
  const notReported = !isCrawl && !isScan && run.mode !== "review" ? unreported(raw, topic) : { ids: [], total: 0 };
  // An audit of the live site alone: what it couldn't judge needs the code or content files, which it never had.
  const live = run.scope === "live";
  const notChecked = [
    ...(raw.notChecked || []),
    ...unproven
      .filter(p => typeof p?.rule === "string")
      .map(p => ({
        rule: p.rule,
        area: `${p.rule} ${p.title || ""}`.trim(),
        reason:
          "Marked passed with no proof (a file:line, or the script that checked it), so it doesn't count toward the score.",
      })),
    ...(notReported.ids.length
      ? [
          {
            rule: null,
            area: live
              ? `${notReported.ids.length} of the ${notReported.total} rules that need the code or content files`
              : `${notReported.ids.length} of the ${notReported.total} rules that apply`,
            reason: `${live ? "Live site only: the site's code and content files weren't read, so these rules weren't checked" : "The audit has no result for them (a pass, a finding or a reason it couldn't check), so they weren't checked in this run"} and the score leaves them out: ${notReported.ids.slice(0, 20).join(", ")}${notReported.ids.length > 20 ? `, and ${notReported.ids.length - 20} more` : ""}.`,
          },
        ]
      : []),
    // A step the owner said yes to, left undone, shows here, so the report never looks complete without it.
    ...(!isCrawl && !isScan && run.mode !== "review" && !topic && !obj(raw.brandLookup) && brandApproved(dir)
      ? [
          {
            rule: "AI-06",
            area: "AI-06 Off-site brand presence",
            reason:
              "The owner approved the off-site brand lookup in settings.json, but the audit records none (brandLookup), so what review sites and other sites say about the brand wasn't checked. Run it: look the brand up on Trustpilot, Google reviews, the main review sites of its country and trade, Wikipedia and Wikidata, Reddit, YouTube and LinkedIn.",
          },
        ]
      : []),
    // Each reason says Search Console isn't connected; say once, here, how to connect it.
    ...(!raw.traffic && (raw.notChecked || []).some(n => /Search Console/i.test(String(n?.reason ?? "")))
      ? [
          {
            rule: null,
            area: "Search Console",
            reason:
              "Not connected, so the rules above that need its data weren't checked. Connect it once, in about 10 minutes: `node google.mjs guide`, run in SEO Supervisor's scripts folder, walks through it. Or put Search Console's Performance export in `seo-audit/` before the next run.",
          },
        ]
      : []),
  ];
  // A crawl or a content scan alone scores only what that script checks.
  const scoreNote = isCrawl
    ? "Crawler checks only: this isn't the site's full score. A full audit adds the code and content checks."
    : isScan
      ? "Content scan only: this isn't the site's full score."
      : topic
        ? `${topicLabel(topic)} only: this scores that area's rules alone, not the site's score. A full audit checks everything.`
        : live
          ? "Live site only: this scores what the live pages show. An audit with the site's code adds the code and content checks."
          : "";
  const notes = raw.notes || [];
  // Lighthouse runs, validated once for every panel; each failed audit keeps up to 10 of the items it names.
  const lighthouse = (Array.isArray(raw.lighthouse) ? raw.lighthouse : [])
    .filter(x => obj(x) && isText(x.url))
    .map(x => ({
      ...x,
      detail: (Array.isArray(x.detail) ? x.detail : [])
        .filter(a => obj(a) && typeof a.title === "string")
        .map(a => ({
          ...a,
          items: (Array.isArray(a.items) ? a.items : []).filter(s => typeof s === "string" && s).slice(0, 10),
        })),
    }));
  // The audit's own decisions first, then open ones on findings, deduped by id so the Decisions tab never counts one
  // twice.
  const decisions = [
    ...(raw.decisions || []).map(d => ({ ...d })),
    ...findings
      .filter(f => f.status === "needs-decision" && isOpen(f))
      .map(f => ({
        id: f.id,
        question: f.decision?.question || f.title,
        context: f.what || f.why,
        options: f.decision?.options,
        recommendation: f.decision?.recommendation || f.fix,
      })),
  ].filter((d, i, all) => !d.id || all.findIndex(x => x.id === d.id) === i);
  const fixed = findings.filter(f => !isOpen(f));
  // Rules that pass in full: the score's own count.
  const openRules = new Set(findings.filter(isOpen).map(f => f.rule || f.id));
  const passing = [
    ...passed.filter(p => !openRules.has(p.rule)),
    ...fixed.map(f => ({ rule: f.rule || f.id, title: f.title, category: f.category, detail: "fixed" })),
  ].filter((p, i, all) => !openRules.has(p.rule) && all.findIndex(x => x.rule === p.rule) === i);

  // The score model is documented in report-format.md.
  const buildRules = opts => rulesOf(findings, passed, opts);
  const areaNames = [...new Set(rules.map(r => r.area))];
  const areas = areaNames
    .map(name => {
      const s = score(rules.filter(r => r.area === name));
      const top = open.filter(f => f.category === name);
      const fixedHere = fixed.filter(f => f.category === name).length;
      return { name, ...s, worst: top[0]?.severity || null, top, fixedHere };
    })
    .sort((a, b) => a.value - b.value || a.name.localeCompare(b.name));

  const before = fixed.length ? score(buildRules({ fixedCountsAsOpen: true })) : null;
  // While blockers cap the score, the report shows what fixing them unlocks.
  const isBlocker = f => f.severity === "blocker";
  const toDo = f => isOpen(f) && f.status !== "wont-fix",
    openBlockers = findings.filter(f => isBlocker(f) && toDo(f)),
    kept = findings.filter(f => isBlocker(f) && f.status === "wont-fix").length;
  // The cap counts rules, as the score does.
  const capLine = overall?.cap
    ? `${plural(overall.blockers, "rule")} with a blocker hold${overall.blockers === 1 ? "s" : ""} the score at ${overall.cap}${openBlockers.length ? " until fixed" : kept ? ", its blockers marked won't-fix" : ""}.`
    : null;
  const beforeUnlock = unlock && before ? score(buildRules({ fixedCountsAsOpen: true, assume: isBlocker })) : null;
  // Fixed findings carry no run, so this counts every fix. Under the blocker cap, the gain shows in the unlock.
  function deltaOf() {
    if (!before || !overall) return null;
    const fx = plural(fixed.length, "fix", "fixes");
    if (before.value !== overall.value) {
      const up = overall.value > before.value;
      return {
        dir: up ? "up" : "down",
        html: `${up ? "Up" : "Down"} <b>${Math.abs(overall.value - before.value)}</b> from ${before.value} before the ${fx}`,
      };
    }
    if (unlock && beforeUnlock && beforeUnlock.value !== unlock.value) {
      const up = unlock.value > beforeUnlock.value;
      const n = Math.abs(unlock.value - beforeUnlock.value);
      return {
        dir: up ? "up" : "down",
        inUnlock: true,
        html: up
          ? `The ${fx} earned <b>${n}</b> ${n === 1 ? "point" : "points"}. You'll see ${n === 1 ? "it" : "them"} once the ${openBlockers.length === 1 ? "blocker is" : "blockers are"} fixed`
          : `The changes cost <b>${n}</b> ${n === 1 ? "point" : "points"}`,
      };
    }
    return null;
  }
  const impact = (() => {
    if (!overall) return { rows: [], cap: 0 };
    const possible = overall.rules * 10;
    const lost = areas.map(
      a =>
        /** @type {{ a: typeof a, exact: number, pts?: number }} */ ({
          a,
          exact:
            (100 * rules.filter(r => r.area === a.name).reduce((s, r) => s + (r.worst ? 10 - EARN[r.worst] : 0), 0)) /
            possible,
        }),
    );
    // Area points add up to what's lost before the blocker cap, lib/score.mjs's stop at 99 included.
    const target = 100 - (overall.cap ? overall.raw : overall.value);
    lost.forEach(x => {
      x.pts = Math.floor(x.exact);
    });
    let rest = target - lost.reduce((s, x) => s + x.pts, 0);
    [...lost]
      .sort((x, y) => y.exact - y.pts - (x.exact - x.pts))
      .forEach(x => {
        if (rest > 0 && x.exact > x.pts) {
          x.pts++;
          rest--;
        }
      });
    return {
      rows: lost.filter(x => x.exact > 0).sort((x, y) => y.exact - x.exact || x.a.value - y.a.value),
      cap: overall.cap ? overall.raw - overall.value : 0,
    };
  })();

  const toDoOf = sev => open.filter(f => f.severity === sev && f.status !== "wont-fix").length,
    soon = [
      toDoOf("medium") && plural(toDoOf("medium"), "medium-severity issue"),
      (toDoOf("needs-decision") || decisions.length) &&
        plural(Math.max(toDoOf("needs-decision"), decisions.length), "decision"),
    ].filter(Boolean);
  let verdict;
  if (!overall) verdict = "Not scored: no checked rules in this file.";
  else if (toDoOf("blocker")) verdict = `Not ready: ${plural(toDoOf("blocker"), "blocker")} to fix first`;
  else if (kept) verdict = `Held back: ${plural(kept, "blocker")} marked won't-fix`;
  else if (toDoOf("high")) verdict = `Needs work: ${plural(toDoOf("high"), "high-severity issue")}`;
  else if (soon.length) verdict = `Worth fixing soon: ${soon.join(" and ")} open`;
  else if (open.some(toDo)) verdict = "In good shape: only minor issues left";
  else if (open.length) verdict = "In good shape: what's left is marked won't-fix";
  else verdict = "Every checked rule passes";
  return {
    site,
    run,
    findings,
    checkSettings,
    passed,
    passing,
    notChecked,
    scoreNote,
    notReported,
    notes,
    lighthouse,
    decisions,
    open,
    fixed,
    countSev,
    buildRules,
    overall,
    areas,
    openBlockers,
    capLine,
    // Won't-fix blockers get no unlock.
    unlock: openBlockers.length ? unlock : null,
    deltaOf,
    impact,
    verdict,
  };
}
