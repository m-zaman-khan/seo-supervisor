// @ts-check
// The score model (documented in report-format.md), shared by render-report.mjs and dashboard.mjs.
// Every checked rule is worth 10 points. A passing rule (or one whose findings are all fixed) earns 10;
// a rule with open findings earns by its worst one: low 8, medium 6, decision 6, high 3, blocker 0.
// Score = earned / possible. Open blockers cap it: 1 → 59, 2 → 49, 3 → 39 … (never below 9). While any open
// finding isn't won't-fix, it stops at 99, so 100 always means nothing is left to fix (rounding alone could reach 100).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { CHECKS, RULES, currentId, currentIds } from "../crawl/catalog.mjs";
export const SEV = ["blocker", "high", "needs-decision", "medium", "low"];
export const EARN = { blocker: 0, high: 3, "needs-decision": 6, medium: 6, low: 8 };
export const isOpen = f => f.status !== "fixed";

// Findings as the report reads them: an ID, a known severity, a status and an area on each.
export const normalise = list =>
  (Array.isArray(list) ? list : [])
    .filter(f => f && typeof f === "object")
    .map((f, i) => ({
      evidence: [],
      ...f,
      id: f.id || `F-${String(i + 1).padStart(3, "0")}`,
      severity: SEV.includes(f.severity) ? f.severity : "low",
      status: f.status || (f.severity === "needs-decision" ? "needs-decision" : "open"),
      category: f.category || "Other",
    }));

// fixedCountsAsOpen: the score before this run's fixes. assume: findings to treat as fixed (for the "once blockers
// are fixed" score).
export function buildRules(findings, passed = [], { fixedCountsAsOpen = false, assume = _f => false } = {}) {
  const rules = new Map();
  for (const f of findings) {
    const key = f.rule || f.id;
    const r = rules.get(key) || { key, area: f.category, worst: null, todo: false, highTodo: false };
    const counts = !assume(f) && (fixedCountsAsOpen || isOpen(f));
    if (counts && (r.worst === null || SEV.indexOf(f.severity) < SEV.indexOf(r.worst))) r.worst = f.severity;
    if (counts && f.status !== "wont-fix") r.todo = true;
    if (counts && f.status !== "wont-fix" && f.severity === "high") r.highTodo = true;
    rules.set(key, r);
  }
  for (const p of Array.isArray(passed) ? passed : [])
    if (typeof p?.rule === "string" && !rules.has(p.rule))
      rules.set(p.rule, { key: p.rule, area: p.category || "Other", worst: null, todo: false, highTodo: false });
  return [...rules.values()];
}
export function score(rules) {
  if (!rules.length) return null;
  const earned = rules.reduce((s, r) => s + (r.worst ? EARN[r.worst] : 10), 0);
  const rawScore = Math.round((100 * earned) / (rules.length * 10));
  const blockers = rules.filter(r => r.worst === "blocker").length;
  const cap = blockers ? Math.max(9, 69 - 10 * blockers) : 100;
  return {
    value: Math.min(rawScore, cap, rules.some(r => r.todo) ? 99 : 100),
    raw: rawScore,
    cap: blockers ? cap : null,
    blockers,
    highs: rules.filter(r => r.highTodo).length,
    rules: rules.length,
    passing: rules.filter(r => !r.worst).length,
  };
}
// ---------- the project's own check settings ----------
// seo-audit/settings.json beside the audit file:
//   "checks": { "off": ["no-hsts"], "severity": { "img-alt-quality": "medium" } }
// A check is a finding's `check` id; hand-written findings have none and are left alone. findingsOf is the one place
// these apply, so the report, the score and issues.mjs see the same list. An off check is dropped from the score as if
// it hadn't run; the report lists it. Blockers are never turned off or lowered: a noindex home page or an expired
// certificate can appear on any later run, and a setting written once would hide it from every report after. An
// intended one (noindex before launch) is handled per run, with --ignore-noindex or the audit's review, and noted.

// Every check id the scripts can write, read from their own text: catalog entries (`"id": ["RULE-01", "severity", …`,
// at a line's start or right after `{` or `,`, so `SERVER_CHECK = { "id": [` counts too; `CHECKS["id"] = [`) and findings
// written directly (`check: "id", rule: …`, `finding("id", …)`). A bare `check: "…"` is left out: the crawler's product
// problems use one for a code its finding prefixes (image-missing is product-image-missing).
// A pattern scan, so a check written any other way reads as unknown; add its pattern here if one is.
export function knownChecks(dir = new URL("..", import.meta.url)) {
  const ids = new Set(),
    files = [];
  for (const d of [dir, new URL("checks/", dir), new URL("crawl/", dir), new URL("google/", dir)])
    try {
      files.push(
        ...readdirSync(d)
          .filter(f => f.endsWith(".mjs"))
          .map(f => new URL(f, d)),
      );
    } catch {}
  const re =
    /(?:^|[{,])\s*"?([a-z0-9]+(?:-[a-z0-9]+)*)"?:\s*\[\s*"[A-Z]+-\d+",\s*"(?:blocker|high|medium|low|needs-decision)"|CHECKS\["([a-z0-9-]+)"\] = \[|\bcheck:\s*"([a-z0-9-]+)",\s*rule:\s*"|\bfinding\(\s*"([a-z0-9-]+)"/gm;
  for (const f of files) for (const m of readFileSync(f, "utf8").matchAll(re)) ids.add(m[1] || m[2] || m[3] || m[4]);
  return ids;
}
const plainObj = x => x && typeof x === "object" && !Array.isArray(x);
/** @returns {{ findings: any[], off: { check: string, count: number }[], changed: { check: string, to: string, count: number }[], warnings: string[] }} */
export function applyChecks(findings, settings, known = null) {
  if (settings == null) return { findings, off: [], changed: [], warnings: [] };
  if (
    !plainObj(settings) ||
    (settings.off != null && !Array.isArray(settings.off)) ||
    (settings.severity != null && !plainObj(settings.severity))
  )
    return {
      findings,
      off: [],
      changed: [],
      warnings: [
        `"checks" in settings.json should be { "off": ["check-id"], "severity": { "check-id": "low" } }, so it was ignored.`,
      ],
    };
  const warnings = new Set(),
    ids = new Set([...(known || knownChecks()), ...findings.map(f => f.check).filter(Boolean)]);
  const valid = id =>
    ids.has(id) ||
    void warnings.add(
      `“${id}” isn't a check SEO Supervisor knows, so its setting was ignored. The check names are the "check" values in seo-crawl.json.`,
    );
  const off = new Map(
    (settings.off || [])
      .flatMap(id => currentIds(id))
      .filter(valid)
      .map(id => [id, 0]),
  ); // an old id applies to the ids it became
  const changed = new Map(
    Object.entries(settings.severity || {})
      .flatMap(([id, s]) => currentIds(id).map(n => [n, s]))
      .filter(
        ([id, s]) =>
          valid(id) &&
          (SEV.includes(s) ||
            void warnings.add(
              `“${s}” isn't a severity, so ${id} keeps its own. Use blocker, high, needs-decision, medium or low.`,
            )),
      )
      .map(([id, to]) => [id, { to, count: 0 }]),
  );
  const kept = [];
  for (const f of findings) {
    const blocker = f.severity === "blocker",
      to = changed.get(f.check);
    if (off.has(f.check)) {
      if (!blocker) {
        off.set(f.check, off.get(f.check) + 1);
        continue;
      }
      warnings.add(
        `${f.check} found a blocker (${f.id}), so it stays on: blockers can't be turned off in settings.json.`,
      );
    }
    if (to && to.to !== f.severity) {
      if (blocker) {
        warnings.add(
          `${f.check} found a blocker (${f.id}), so it stays a blocker: blockers can't be lowered in settings.json.`,
        );
        kept.push(f);
        continue;
      }
      to.count++;
      kept.push({ ...f, severity: to.to });
      continue;
    }
    kept.push(f);
  }
  return {
    findings: kept,
    off: [...off].map(([check, count]) => ({ check, count })),
    changed: [...changed].map(([check, c]) => ({ check, ...c })),
    warnings: [...warnings],
  };
}
// An older audit has one h1-count finding for both cases, so each page's detail ("0 H1s", "3 H1s") says which it
// is. A finding with both becomes two (the second's ID ends in b), each titled and counted by its pages.
// An old finding lists 100 pages at most, so one over 100 is split and counted by the 100 it lists.
function oldH1(f) {
  if (f.check !== "h1-count") return [f];
  const ev = Array.isArray(f.evidence) ? f.evidence : [],
    many = e => Number(/^(\d+) H1s\b/.exec(e?.detail ?? "")?.[1]) > 1;
  const parts = [
    ["h1-missing", ev.filter(e => !many(e))],
    ["h1-multiple", ev.filter(many)],
  ].filter(([, x]) => x.length);
  if (parts.length < 2) return [{ ...f, check: parts[0]?.[0] ?? "h1-missing" }];
  return parts.map(([check, evidence], i) => ({
    ...f,
    id: i ? `${f.id}b` : f.id,
    check,
    evidence,
    count: evidence.length,
    title: CHECKS[check][2](evidence.length),
  }));
}
// The audit's findings as every reader sees them: normalised, then the settings beside the audit file (dir) applied.
// A renamed check's old id (crawl/catalog.mjs ID_ALIASES) reads as its new one, in the settings and in an audit made
// before the rename, so neither stops applying.
export function findingsOf(raw, dir) {
  const file = join(dir, "settings.json");
  let settings = null,
    bad = null;
  if (existsSync(file))
    try {
      settings = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      bad = `${basename(dir)}/settings.json isn't valid JSON, so its check settings weren't read.`;
    }
  let checks = plainObj(settings) ? settings.checks : undefined;
  // applyChecks maps old ids itself; here they only get a note suggesting the rename.
  const renamed = new Set(),
    note = id => {
      const n = currentIds(id);
      if (n.length > 1)
        renamed.add(
          `“${id}” is now ${n.map(x => `“${x}”`).join(" and ")}, and its setting applies to each. Rename it in settings.json when you can.`,
        );
      else if (n[0] !== id)
        renamed.add(
          `“${id}” is now called “${n[0]}”, and its setting still applies. Rename it in settings.json when you can.`,
        );
    };
  if (plainObj(checks)) {
    if (Array.isArray(checks.off)) checks.off.forEach(note);
    if (plainObj(checks.severity)) Object.keys(checks.severity).forEach(note);
  }
  const r = applyChecks(
    normalise(raw?.findings)
      .flatMap(oldH1)
      .map(f => (typeof f.check === "string" ? { ...f, check: currentId(f.check) } : f)),
    checks,
  );
  return { ...r, warnings: [...(bad ? [bad] : []), ...renamed, ...r.warnings] };
}

// The score summary every reader shows, so the report and the dashboard can't disagree: the findings as the settings
// leave them (open first, then by severity, then by count), the passed rules, the rules and the score, and the score
// once the open blockers are fixed (null when no blocker caps it).
export function scoreSummary(raw, dir) {
  const { findings, ...checkSettings } = findingsOf(raw, dir);
  findings.sort(
    (a, b) =>
      Number(!isOpen(a)) - Number(!isOpen(b)) ||
      SEV.indexOf(a.severity) - SEV.indexOf(b.severity) ||
      (b.count || 0) - (a.count || 0),
  );
  // A pass counts with its proof: the script that measured it (source), a detail such as a file:line, or, in an audit
  // that holds the crawl's own output, a rule the crawler measures on every run (older audits copied those passes
  // without a source). Only a pass the agent judged with nothing to show for it is left out.
  const all = Array.isArray(raw?.passed) ? raw.passed : [],
    crawled =
      raw?.tool === "seo-supervisor-crawler" ||
      [...(Array.isArray(raw?.findings) ? raw.findings : []), ...all].some(x => x?.source === "crawler"),
    proven = p =>
      raw?.tool === "seo-supervisor-crawler" ||
      !!p?.source ||
      (crawled && Object.hasOwn(RULES, p?.rule)) ||
      (typeof p?.detail === "string" && !!p.detail.trim()),
    passed = all.filter(proven),
    unproven = all.filter(p => !proven(p)),
    open = findings.filter(isOpen),
    rules = buildRules(findings, passed),
    overall = score(rules);
  const unlock = overall?.cap
    ? score(buildRules(findings, passed, { assume: /** @type {any} */ (f => f.severity === "blocker") }))
    : null;
  return {
    findings,
    checkSettings,
    passed,
    unproven,
    open,
    rules,
    overall,
    unlock,
    countSev: sev => open.filter(f => f.severity === sev).length,
  };
}

export const BANDS = [
  [90, "Excellent", "b5"],
  [75, "Good", "b4"],
  [60, "Fair", "b3"],
  [40, "Poor", "b2"],
  [0, "Critical", "b1"],
];
// An open high keeps the word below Excellent, whatever the number: owners read the word first.
export const bandOf = (v, highs = 0) => BANDS.find(([min]) => v >= min && !(highs && min === 90));
// The same words in every report and tool that shows this score.
export const OWN_SCORE = "SEO Supervisor's own score, not Google's";
