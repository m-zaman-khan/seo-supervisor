// @ts-check
// The Findings, Decisions, Fixed, Passing and Limits tabs.
import { SEV, isOpen } from "../lib/score.mjs";
import { recheckOf, RECHECK_NOTE } from "../lib/recheck.mjs";
import { pageTally } from "../lib/findings.mjs";
import {
  SEV_LABEL,
  STATUS_LABEL,
  ICON,
  dot,
  esc,
  inl,
  link,
  num,
  noteCode,
  noteMd,
  obj,
  plural,
  isCount,
  isText,
  verifiedOf,
  againOf,
} from "./format.mjs";
import { ownLabel } from "./model.mjs";
import { actions, isOwnersCall } from "./overview.mjs";
import { gainLine, gainOf } from "./gain.mjs";
import { cleanupHtml, cleanupPages } from "./rank-cleanup.mjs";

// A finding's optional effort; an unknown value shows nothing.
const EFFORT = { quick: "under 30 minutes", hours: "an hour or two", "half-day": "half a day or more" };
export const effortOf = f =>
  typeof f.effort === "string" && Object.hasOwn(EFFORT, f.effort) ? `Effort: ${EFFORT[f.effort]}` : "";
// The re-check command's URL may come from the crawl, so it's escaped.
const recheckHtml = f => {
  const r = recheckOf(f);
  return r
    ? `<div class="ev recheck"><h4>Check the fix yourself</h4><p><code>${esc(r.command)}</code></p><p class="quiet">${esc(r.hint)}</p></div>`
    : "";
};
// The crawler's groups, else ones worked out from the examples listed; listed is how many there are when they're only
// some of the cases. Shown when 3 or more pages share a pattern or a detail.
function templateGroups(f) {
  const ok = g => obj(g) && isCount(g.pages) && g.pages >= 3 && (isText(g.pattern) || isText(g.detail));
  if (Array.isArray(f.groups)) return { groups: f.groups.filter(ok), listed: 0 };
  const ev = (Array.isArray(f.evidence) ? f.evidence : []).filter(obj),
    t = pageTally();
  for (const e of ev) t.add(isText(e.url) ? e.url : null, isText(e.detail) ? e.detail : null);
  return { groups: t.groups(), listed: (Number(f.count) || 0) > ev.length ? ev.length : 0 };
}
const groupsLine = (f, code, text) => {
  const { groups, listed } = templateGroups(f);
  return groups.length
    ? `Pages that likely share one template (SEO Supervisor's own grouping, a guess): ${groups.map(g => (isText(g.pattern) ? `${code(g.pattern)} ${plural(g.pages, "page")}` : `the same detail “${text(g.detail)}” on ${plural(g.pages, "page")}`)).join(" · ")}${listed ? `, among the ${num(listed)} examples listed` : ""}. One fix where these pages are built may fix them all.`
    : "";
};
export const groupsMd = f => groupsLine(f, noteCode, noteMd);
const groupsHtml = f => {
  const l = groupsLine(f, s => `<code>${esc(s)}</code>`, esc);
  return l ? `<p class="quiet">${l}</p>` : "";
};

// Plain text with the command in backticks: inl renders it on the page, mdSafe in the Markdown. Fix mode asks first
// on anything isOwnersCall() marks.
export const nextStep = (f, decisions = []) =>
  !isOpen(f) || f.status === "wont-fix" || !f.id
    ? ""
    : f.fixBy === "host"
      ? `This needs a change in the server, host or CDN settings. \`/seo-fix ${f.id}\` makes it where the project's files hold them; otherwise you change it there. It counts as fixed once the deployed site passes the re-check.`
      : `\`/seo-fix ${f.id}\` ${isOwnersCall(f, decisions) ? "asks you first: the agent won't change this without your go-ahead." : "fixes it and checks the fix."}`;

/** What fixing it could win, while there's something to fix. @returns {[string, string] | null} */
export const winOf = (raw, f) => {
  const g = isOpen(f) && f.status !== "wont-fix" && gainOf(raw, f);
  return g ? gainLine(g, f.check) : null;
};
const winHtml = (raw, f) => {
  const w = winOf(raw, f);
  return w ? `<p class="win"><b>${w[0]}</b> ${w[1]}</p>` : "";
};

export function findingTabs(m, { trafficHtml, clarityHtml }) {
  const { findings, decisions, fixed, passed, notChecked, notes, mdFile, notShown = [] } = m;
  const anyRecheck = () => findings.some(f => recheckOf(f));
  const recheckNote = () => anyRecheck() && { title: "Checking a fix yourself", blocks: [{ quiet: RECHECK_NOTE }] };
  function evidenceHtml(f) {
    const ev = f.evidence || [];
    if (!ev.length) return "";
    const shown = ev.slice(0, 10);
    const listedRest = ev.length - shown.length;
    const total = Math.max(f.count || 0, ev.length);
    const notes = [];
    if (listedRest > 0)
      notes.push(
        `${num(listedRest)} more ${listedRest === 1 ? "example" : "examples"}${mdFile ? ` in <code>${esc(mdFile)}</code>` : ""}`,
      );
    if (total > ev.length) notes.push(`${num(total)} cases found in total; these are examples`);
    return `<div class="ev"><h4>Evidence</h4><div class="tablewrap"><table><thead><tr><th scope="col">Where</th><th scope="col">Detail</th></tr></thead><tbody>${shown.map(e => `<tr><td>${e.url ? link(e.url, esc(e.url)) : ""}${e.file ? `${e.url ? "<br>" : ""}<code>${esc(e.file)}${e.line ? ":" + esc(e.line) : ""}</code>` : ""}</td><td>${inl(e.detail || "")}</td></tr>`).join("")}</tbody></table></div>${notes.length ? `<p class="quiet">${notes.join(". ")}.</p>` : ""}</div>`;
  }
  function findingHtml(f) {
    const isFixed = !isOpen(f);
    return `<article class="f ${isFixed ? "is-fixed" : ""}" id="${esc(f.id)}" data-sev="${f.severity}" data-status="${esc(f.status)}" data-area="${esc(f.category)}" data-text="${esc([f.id, f.rule, f.title, f.what, f.category].join(" ").toLowerCase())}">
    <h3><button class="f-head" aria-expanded="false" aria-controls="${esc(f.id)}-b">
      ${dot(f.severity)}
      <span class="f-title">${inl(f.title)}</span>
      <span class="f-meta"><span class="sev-t">${SEV_LABEL[f.severity]}</span>${ownLabel(f) ? `<span class="own">${ownLabel(f)}</span>` : ""}<span>${esc(f.category)}</span>${f.rule ? `<span class="mono">${esc(f.rule)}</span>` : ""}${f.count > 1 ? `<span class="mono">${num(f.count)}×</span>` : ""}${effortOf(f) ? `<span>${esc(effortOf(f))}</span>` : ""}</span>
      ${isFixed ? `<span class="stamp">${ICON.check}Fixed</span>` : `<span class="st st-${esc(f.status)}">${esc(STATUS_LABEL[f.status] || f.status)}</span>`}
      ${ICON.chevron}
    </button></h3>
    <div class="f-body" id="${esc(f.id)}-b" role="region" aria-label="${esc(f.title)}">
      <div class="f-cols">
        <div>
          ${f.what ? `<h4>What's wrong</h4><p>${inl(f.what)}</p>` : ""}
          ${f.why ? `<h4>Why it matters</h4><p>${inl(f.why)}</p>` : ""}
        </div>
        <div>
          ${f.fix ? `<div class="howfix"><h4>How to fix</h4><p>${inl(f.fix)}</p></div>` : ""}
          ${f.decision ? `<div class="dec-inline"><h4>Decision needed</h4><p>${inl(f.decision.question || "")}</p>${(f.decision.options || []).length ? `<ul>${f.decision.options.map(o => `<li>${inl(o)}</li>`).join("")}</ul>` : ""}${f.decision.recommendation ? `<p><strong>Recommended:</strong> ${inl(f.decision.recommendation)}</p>` : ""}</div>` : ""}
          ${isFixed && f.fixed ? `<div class="donebox"><h4>What was done</h4><p>${inl(f.fixed.summary || "")}</p>${(f.fixed.files || []).length ? `<p class="files">${f.fixed.files.map(x => `<code>${esc(x)}</code>`).join(" ")}</p>` : ""}${verifiedOf(f.fixed) ? `<p class="quiet">${ICON.check} ${inl(verifiedOf(f.fixed))}</p>` : ""}</div>` : ""}
        </div>
      </div>
      ${winHtml(m.raw, f)}${trafficHtml(f)}${clarityHtml(f)}${groupsHtml(f)}${evidenceHtml(f)}${nextStep(f, decisions) ? `<div class="ev next"><h4>Next step</h4><p>${inl(nextStep(f, decisions))}</p></div>` : ""}${recheckHtml(f)}
    </div>
  </article>`;
  }
  // extra: panels render-report.mjs appends after the list.
  function findingsHtml(extra = "") {
    if (!findings.length)
      return `<section class="panel empty-state"><h2>No findings</h2><p>Every checked rule passed. See Passing for what was checked and Limits for what wasn't.</p></section>${extra}`;
    const sevPresent = SEV.filter(s => findings.some(f => f.severity === s));
    const areasPresent = [...new Set(findings.map(f => f.category))].sort();
    const statuses = [...new Set(findings.map(f => f.status))];
    // The tab counts open findings; the list shows the fixed ones too, so the line says both.
    const fixedN = findings.filter(f => f.status === "fixed").length;
    return `<div class="toolbar" role="group" aria-label="Filter findings">
      <label class="search">${ICON.search}<span class="sr">Search findings</span><input type="search" id="q" placeholder="Search title, rule or ID" autocomplete="off"></label>
      <div class="seg" role="group" aria-label="Severity"><button type="button" class="segb" data-sev="all" aria-pressed="true">All</button>${sevPresent.map(s => `<button type="button" class="segb" data-sev="${s}" aria-pressed="false">${dot(s)}${SEV_LABEL[s]}<span class="mono">${findings.filter(f => f.severity === s).length}</span></button>`).join("")}</div>
      <label class="sel"><span class="sr">Status</span><select id="fstatus"><option value="all">Any status</option>${statuses.map(s => `<option value="${esc(s)}">${esc(STATUS_LABEL[s] || s)}</option>`).join("")}</select></label>
      <label class="sel"><span class="sr">Area</span><select id="farea"><option value="all">All areas</option>${areasPresent.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join("")}</select></label>
      <p class="showing" id="showing" aria-live="polite">${findings.length} findings${fixedN ? ` · ${findings.length - fixedN} open, ${fixedN} fixed` : ""}</p>
    </div>
    <div class="flist" id="flist">${findings.map(findingHtml).join("")}</div>
    <p class="empty" id="fnone" hidden>No findings match these filters. <button type="button" class="link" id="freset">Clear filters</button></p>${extra}`;
  }

  // Decisions, then the fixBy: "owner" tasks, so everything the Overview marks "Needs you" is on one tab.
  const { tasks } = actions(m);
  const head = (h, sub) =>
    `<div class="sec-head"><div><h2>${h}</h2>${sub ? `<p class="sub">${sub}</p>` : ""}</div></div>`;
  const tasksHtml = () =>
    tasks.length
      ? `<article class="panel qcard"><div class="qhead"><span class="qmark" aria-hidden="true">${ICON.user}</span><div><h3>Your tasks</h3><p class="ctx">Findings only you can resolve: a setting on your host or an account, your content or your facts. The agent won't change them without your go-ahead.</p></div></div><ul class="lim">${tasks.map(f => `<li><b><a href="#${esc(f.id)}">${esc(f.id)}</a></b><span><span class="chip s-${f.severity}">${SEV_LABEL[f.severity]}</span> ${inl(f.title)}</span></li>`).join("")}</ul></article>`
      : "";
  // An option is marked recommended only when the recommendation opens with its words.
  const words = x =>
    String(x)
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .trim()
      .split(/\s+/)
      .slice(0, 3)
      .join(" ");
  const decisionHtml = (d, i) => {
    const linked = d.id && findings.find(f => f.id === d.id);
    const opts = Array.isArray(d.options) ? d.options : [];
    const rec = isText(d.recommendation) ? d.recommendation : "";
    return `<article class="panel qcard dcard">
    <div class="qhead"><span class="qmark" aria-hidden="true">${i + 1}</span><div><h3>${inl(d.question)}</h3>${d.context ? `<p class="ctx">${inl(d.context)}</p>` : ""}</div>${d.id && !linked ? `<span class="mono idlink">${esc(d.id)}</span>` : ""}</div>
    ${opts.length ? `<ul class="opts">${opts.map((o, k) => `<li class="opt${rec && words(rec).startsWith(words(o)) ? " rec" : ""}"><span class="tagrow"><span class="olbl">Option ${String.fromCharCode(65 + (k % 26))}</span>${rec && words(rec).startsWith(words(o)) ? `<span class="st ok">${ICON.tick}Recommended</span>` : ""}</span>${inl(o)}</li>`).join("")}</ul>` : ""}
    ${rec ? `<p class="why-rec rec">${ICON.tick}<span><strong>Recommended:</strong> ${inl(rec)}</span></p>` : ""}${d.context || opts.length || rec ? "" : `<p class="quiet">Answer in your own words; the agent waits for your answer.</p>`}
    ${linked ? `<p class="qfoot">From <a class="idlink" href="#${esc(linked.id)}">${esc(linked.id)} · ${inl(linked.title)}</a> (${SEV_LABEL[linked.severity]}).</p>` : ""}
  </article>`;
  };
  const decisionsHtml = () =>
    cleanupHtml(m.raw, head) +
    (decisions.length || tasks.length
      ? `${head("Your decisions", "Only you can make these calls. The agent won't change them without your go-ahead.")}<div class="cards qcards">${decisions.map(decisionHtml).join("")}${tasksHtml()}</div>`
      : cleanupPages(m.raw).length
        ? ""
        : `<section class="panel empty-state"><h2>No decisions needed</h2><p>Nothing in this audit needs an owner's call.</p></section>`);
  const changesHtml = () =>
    fixed.length
      ? `${head("Fixed and verified", `${plural(fixed.length, "fix", "fixes")} in this audit, each checked after the change.`)}<ol class="changes">${fixed
          .map(
            f => `<li class="panel fixcard">
    <div class="tags"><span class="st ok">${ICON.tick}Fixed</span><span class="chip s-${f.severity}">${SEV_LABEL[f.severity]}</span><span class="mono quiet">${esc(f.id)}${f.rule ? ` · ${esc(f.rule)}` : ""}</span></div>
    <h3><a href="#${esc(f.id)}">${inl(f.title)}</a></h3>
    ${f.fixed?.summary ? `<p>${inl(f.fixed.summary)}</p>` : ""}
    ${(f.fixed?.files || []).length ? `<p class="files">${f.fixed.files.map(x => `<code>${esc(x)}</code>`).join(" ")}</p>` : ""}
    ${verifiedOf(f.fixed) ? `<p class="verified">${ICON.tick}<span><b>Verified:</b> ${inl(verifiedOf(f.fixed))}</span></p>` : ""}${againOf(f, m.run?.date) ? `<p class="again" id="again-${esc(f.id)}">${ICON.info}<span>${esc(againOf(f, m.run?.date))}</span></p>` : ""}
  </li>`,
          )
          .join("")}</ol>`
      : `<section class="panel empty-state"><h2>No fixes yet</h2><p>Run <code>/seo-fix</code> to fix findings. Each fix is re-checked and listed here with the files it touched.</p></section>`;
  function passedHtml() {
    const all = m.passing;
    if (!all.length)
      return `<section class="panel empty-state"><h2>No passed rules recorded</h2><p>This file lists findings only.</p></section>`;
    const groups = all.reduce((m, p) => ((m[p.category || "Other"] ||= []).push(p), m), {});
    const rules = m.overall?.rules || all.length;
    return `${head("Passing", "Rules this audit checked and found right, grouped by area.")}<div class="panel passhead" role="img" aria-label="${all.length} of ${rules} rules pass"><p><b>${all.length}</b> of ${plural(rules, "rule")} pass</p><span class="bar"><i style="width:${+((100 * all.length) / rules).toFixed(1)}%"></i></span></div><div class="pgrid">${Object.entries(
      groups,
    )
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(
        ([c, ps]) =>
          `<section class="panel pgroup"><h3>${esc(c)}<span class="chip b5">${ps.length}</span></h3><ul>${ps.map(p => `<li><span class="okc" aria-hidden="true">${ICON.tick}</span><span class="mono">${esc(p.rule)}</span><span>${inl(p.title)}${p.detail === "fixed" ? ` <span class="chip plain b5 fx">fixed</span>` : p.detail ? `<small>${inl(p.detail)}</small>` : ""}</span></li>`).join("")}</ul></section>`,
      )
      .join("")}</div>`;
  }
  // notShown (report/sources.mjs) lists results that couldn't be shown: unreadable, for another site or out of date.
  // extra: panels render-report.mjs adds, such as the check settings.
  const limitsHtml = (extra = "") =>
    notChecked.length || notes.length || notShown.length || extra
      ? `<div class="limits">
  ${notChecked.length ? `<section class="panel"><h2>Not checked</h2><p class="quiet">These couldn't be verified in this run, so they count neither for nor against the score.</p><ul class="lim">${notChecked.map(n => `<li><b>${inl(n.area || n.rule || "")}</b><span>${inl(n.reason || "")}</span></li>`).join("")}</ul></section>` : ""}
  ${notShown.length ? `<section class="panel"><h2>Not shown</h2><p class="quiet">Results that were produced but can't be shown in this report, and why. Information only: they never change the score.</p><ul class="lim">${notShown.map(n => `<li><b>${esc(n.what)}</b><span>${esc(n.why)}</span></li>`).join("")}</ul></section>` : ""}
  ${notes.length ? `<section class="panel"><h2>Notes from the audit</h2><ul class="lim">${notes.map(n => `<li><span>${inl(n)}</span></li>`).join("")}</ul></section>` : ""}${extra}
</div>`
      : `<section class="panel empty-state"><h2>No limits recorded</h2><p>Every planned check ran.</p></section>`;
  return {
    findingsHtml,
    decisionsHtml,
    changesHtml,
    passedHtml,
    limitsHtml,
    recheckNote,
    decisionCount: decisions.length + tasks.length + cleanupPages(m.raw).length,
  };
}
