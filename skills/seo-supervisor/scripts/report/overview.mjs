// @ts-check
// The Overview tab, action first. Information panels belong on the topic tabs (render-report.mjs).
import { SEV, bandOf, OWN_SCORE, score } from "../lib/score.mjs";
import { passes } from "../checks/speed.mjs";
import { SEV_LABEL, ICON, esc, inl, num, obj, plural, firstSentence, fmtDate } from "./format.mjs";
import { needsYou } from "./model.mjs";
import { byStake, stakeOf } from "./traffic.mjs";
import { GAIN_SUB, gainFigure, gainIf, gainNote, gainOf as clicksOf, gainShort, gainsOf } from "./gain.mjs";
import { periodOf } from "./sources.mjs";

// Fix first and Needs you, for the page and the Markdown. Needs you takes what /seo-fix won't change unasked: fixBy:
// "owner" findings, open decisions and findings with a decision. Fix first takes the rest, so nothing is in both. Both
// sort by severity, then by stakeOf. Traffic never lifts a finding above a worse one, so a site-wide blocker, which
// often names no page, stays first.
export const isOwnersCall = (f, decisions = []) =>
  needsYou(f) ||
  f.status === "needs-decision" ||
  f.severity === "needs-decision" ||
  decisions.some(d => d.id && d.id === f.id);
export function actions({ raw, open, decisions }) {
  const order = list => list.sort((a, b) => SEV.indexOf(a.sev) - SEV.indexOf(b.sev) || byStake(a, b));
  const item = f => ({ id: f.id, title: f.title, sev: f.severity, f, ...stakeOf(raw, f.evidence) });
  const mine = f => isOwnersCall(f, decisions) && f.status !== "wont-fix"; // a won't-fix is decided: in neither list
  const code = order(open.filter(f => !mine(f) && f.status !== "wont-fix").map(item)),
    serious = code.filter(x => x.sev === "blocker" || x.sev === "high");
  const own = open.filter(mine),
    asked = decisions.filter(d => !own.some(f => f.id && f.id === d.id));
  const yours = order([
    ...own.map(item),
    ...asked.map(d => ({ id: d.id, title: d.question, sev: "needs-decision", d, keyEvents: 0, clicks: 0 })),
  ]);
  return {
    fixFirst: (serious.length ? serious : code.slice(0, 3)).slice(0, 5),
    needsYou: yours.slice(0, 3),
    yours,
    todo: order([...code, ...yours]),
    tasks: own.filter(f => !decisions.some(d => d.id === f.id)),
  };
}
// A closed site (over half the pages noindex) is read from the crawler's note, the only place the audit file keeps
// it, so match any new wording of that note here.
const closedNote = notes =>
  (Array.isArray(notes) ? notes : []).map(n => /^(\d+)% of pages are noindex\b/.exec(String(n))?.[1]).find(Boolean);
export const scopeText = ({ run, overall, notChecked, notes }) => {
  const closed = closedNote(notes);
  return `Checked ${run.pagesCrawled != null ? `${plural(Number(run.pagesCrawled) || 0, "page")} against ` : ""}${plural(overall?.rules || 0, "rule")}${closed ? ` · ${closed}% of pages are noindex, so their page checks were skipped: before launch, re-run with --ignore-noindex` : ""} · ${notChecked.length ? `${plural(notChecked.length, "check")} couldn't run` : "every planned check ran"}: see`;
};
// Clicks are the property's total, else the pages' sum; Core Web Vitals use origin data, else the first page's.
export function keyNumbers({ raw }) {
  const t = obj(raw.traffic),
    tot = Number(obj(raw.siteTotals)?.clicks),
    sum = t ? Object.values(t).reduce((s, x) => s + (Number(x?.clicks) || 0), 0) : 0;
  const clicks = tot > 0 ? tot : t && Object.keys(t).length ? sum : null;
  const s = (Array.isArray(raw.speed?.samples) ? raw.speed.samples : []).filter(obj),
    v = s.find(x => obj(x.origin))?.origin || s.find(x => obj(x.field))?.field;
  const period = periodOf(raw, tot > 0 ? "siteTotals" : "traffic"); // from the clicks' own source
  return {
    clicks,
    period: period ? String(period).toLowerCase() : "",
    cwv: v && Number.isFinite(v.lcp) ? (passes(v) ? "Pass" : "Fail") : null,
    vitals: v && Number.isFinite(v.lcp) ? v : null,
    strategy: raw.speed?.strategy || "mobile",
  };
}

// The health score is a local formula, and the text says so.
export const SCORE_HOW = `Every checked rule is worth 10 points. A rule that passes, or whose findings are all fixed, earns 10. A rule with open findings earns by its worst one: low 8, medium or decision 6, high 3, blocker 0. The score is the share of points earned. Each open blocker caps it: one at 59, two at 49, three at 39. While any finding is open, except one marked won't fix, it stops at 99: 100 means nothing is left to fix. While a blocker is open, the panel also shows the score you reach once it is fixed. Area scores use the same rules within each area. This is ${OWN_SCORE}: it counts only the rules this audit checked, and search engines don't use it.`;
export const hostLine = n => `need${n === 1 ? "s" : ""} a change in the host or CDN settings.`;

/** @type {[number, number, string, string][]} */
const BANDS = [
  [0, 40, "b1", "Critical"],
  [40, 60, "b2", "Poor"],
  [60, 75, "b3", "Fair"],
  [75, 90, "b4", "Good"],
  [90, 100, "b5", "Excellent"],
];
const SEV_MEANS = {
  blocker: "Holds your whole score down. Fix first.",
  high: "Costs you visitors or rankings. Fix soon.",
  "needs-decision": "Only you can choose.",
  medium: "Worth fixing, smaller effect.",
  low: "Polish when you have time.",
};
// What each area asks, in the owner's words.
export const AREA_MEANS = {
  "Crawling & indexing": "Can Google find and store your pages",
  "Headings & content": "Is each page's text clear, useful and its own",
  Metadata: "Do your titles and descriptions show well in results",
  "URLs & canonicals": "Does each page have one clean address",
  "Structured data": "Does Google understand what each page is about",
  "Sitemaps & robots": "Do you tell Google which pages exist",
  "Internal linking": "Can visitors and Google reach every page through links",
  Performance: "Do pages load fast for real visitors",
  Rendering: "Can Google see your content without running scripts",
  "AI search": "Can AI answer tools read your site and cite it",
  "Trust & security": "Does the site show who runs it and keep visitors safe",
  "Interactive tools": "Do your tools work well for visitors and for Google",
  "Local business": "Can nearby customers find your business",
  "Images & media": "Can Google find and understand your images and videos",
  "E-commerce": "Do product pages give Google prices, stock and reviews",
  Services: "Does each service have a clear page of its own",
  "Blog & guides": "Do your articles answer searches and link to each other",
  Accessibility: "Can everyone use the site, screen readers included",
  "Launch & monitoring": "Is the site ready to go live, and watched after",
  "Search intent": "Does each page answer what searchers want",
};
const WHO = {
  agent: [ICON.agent, "Agent"],
  you: [ICON.user, "You"],
  host: [ICON.host, "Your host"],
};
const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const word = n => WORDS[n] || num(n);
const sevChip = s => `<span class="chip s-${s}">${SEV_LABEL[s]}</span>`;
const whoTag = w => `<span class="who">${WHO[w][0]}${WHO[w][1]}</span>`;
const text = s => (typeof s === "string" && s.trim() ? s.trim() : "");

// The score on its half-circle, needle at the value, the goal ringed when fixing the blockers reaches it.
export function gauge(v, cls, goal) {
  const pt = (x, r) => {
    const a = Math.PI * (1 - x / 100);
    return [150 + r * Math.cos(a), 150 - r * Math.sin(a)].map(n => +n.toFixed(2));
  };
  const arc = ([a, b, c, _name]) => {
    const [x1, y1] = pt(a + (a ? 0.9 : 0), 118),
      [x2, y2] = pt(b - (b < 100 ? 0.9 : 0), 118);
    return `<path d="M${x1} ${y1}A118 118 0 0 1 ${x2} ${y2}" stroke="var(--c${c.slice(1)})"/>`;
  };
  const [gx, gy] = goal ? pt(goal, 118) : [0, 0],
    [lx, ly] = goal ? pt(goal, 84) : [0, 0];
  return `<svg class="gauge ${cls}" viewBox="0 0 300 178" role="img" aria-label="Score ${v} out of 100${goal ? `; fixing the blockers reaches ${goal}` : ""}">
        <g fill="none" stroke-width="22">${BANDS.map(arc).join("")}</g>
        ${goal ? `<circle class="goal-ring" cx="${gx}" cy="${gy}" r="7.5"/><text class="goal" x="${lx}" y="${ly + 4}" text-anchor="middle">Goal ${goal}</text>` : ""}
        <g transform="rotate(${+((180 * v) / 100).toFixed(1)} 150 150)"><path class="needle" d="M90 150 L48 146.6 Q45 150 48 153.4 Z"/><circle class="pin" cx="32" cy="150" r="9"/></g>
        <text class="num" x="150" y="148" text-anchor="middle">${v}</text>
        <text class="of" x="150" y="170" text-anchor="middle">out of 100</text>
        <text class="lbl" x="32" y="174" text-anchor="middle">0</text><text class="lbl" x="268" y="174" text-anchor="middle">100</text>
      </svg>`;
}

// What's wrong, why it matters and what to do next: the audit's own words when it gives them (summaryParts), else
// drawn from the open findings, worst first.
export function plainParts(m, todo) {
  const { raw, open, openBlockers } = m;
  const given = obj(raw.summaryParts) || {};
  // A finding ID in the audit's own words links to its card.
  const ids = new Set(m.findings.map(f => f.id));
  const own = k =>
    text(given[k])
      ? inl(given[k])
          .split(/(<[^>]*>)/)
          .map((part, i) =>
            i % 2 ? part : part.replace(/\b[A-Z]+-\d+\b/g, id => (ids.has(id) ? `<a href="#${id}">${id}</a>` : id)),
          )
          .join("")
      : "";
  const live = open.filter(f => f.status !== "wont-fix");
  const worst = SEV.map(s => live.filter(f => f.severity === s)).find(l => l.length) || [];
  const join = l => (l.length > 1 ? `${l.slice(0, -1).join(", ")} and ${l.at(-1)}` : l[0] || "");
  const titles = l => join(l.slice(0, 2).map(f => esc(f.title)));
  const wrong = own("wrong")
    ? own("wrong")
    : openBlockers.length
      ? `${plural(openBlockers.length, "blocker")}: ${titles(openBlockers)}.`
      : worst.length
        ? `${plural(live.length, "issue")} open, the biggest: ${titles(worst)}.`
        : "Nothing is open.";
  const top = worst[0];
  const why = own("why")
    ? own("why")
    : top
      ? inl(firstSentence(text(top.why) || text(top.what)))
      : "Every rule this audit checked passes.";
  const ref = x => (x.f ? `<a href="#${esc(x.id)}">${esc(x.id)}</a>` : `<a href="#p-decisions">the decision</a>`);
  const first = todo.slice(0, 2).map(x => ({ x, mine: x.d || isOwnersCall(x.f, m.decisions) }));
  const next = own("next")
    ? own("next")
    : first.length
      ? `${first.map(({ x, mine }, i) => `${i ? "then " : ""}${mine ? `${x.d || x.sev === "needs-decision" ? "answer" : "give your go-ahead on"} ${ref(x)}` : `let the agent fix ${ref(x)}`}`).join(", ")}.`.replace(
          /^./,
          c => c.toUpperCase(),
        )
      : "Nothing to do. Run the audit again after the next big change.";
  const full = m.areas.filter(a => a.value === 100).length;
  const good = own("good")
    ? own("good")
    : [
        full && `${plural(full, "area")} pass in full`,
        m.fixed.length &&
          `${plural(m.fixed.length, "earlier fix", "earlier fixes")} ${m.fixed.length === 1 ? "is" : "are"} in and checked`,
      ]
        .filter(Boolean)
        .join(", and ");
  return { wrong, why, next, good };
}

/** m is the model from model.mjs, with raw. */
export function overviewHtml(m) {
  const { raw, run, overall, deltaOf, countSev, open, fixed, findings, verdict, impact, areas, unlock, openBlockers } =
    m;
  if (!overall)
    return `<section class="card empty-state"><h2>Nothing to score</h2><p>This file has no findings or passed rules. Run the audit to fill it.</p></section>`;
  const [, bandName, bandCls] = bandOf(overall.value, overall.highs);
  const capLine = m.capLine ?? `${overall.passing} of ${overall.rules} checked rules pass in full.`;
  const delta = deltaOf();
  const { todo } = actions(m),
    keys = keyNumbers(m);
  const decisions = m.decisions;
  const whoOf = x =>
    x.d && !x.f
      ? "you"
      : x.f?.fixBy === "host" && needsYou(x.f)
        ? "host"
        : isOwnersCall(x.f, decisions)
          ? "you"
          : "agent";
  // A fix's gain is counted once the blockers are fixed, as the unlock is: before then the cap hides it.
  const base = (unlock || overall).value;
  const gainOf = x => {
    if (!x.f || x.sev === "blocker") return 0;
    const after = score(m.buildRules({ assume: f => f === x.f || (!!unlock && f.severity === "blocker") }));
    return after ? Math.max(0, after.value - base) : 0;
  };
  const rankOf = new Map(todo.map((x, i) => [x, i + 1]));
  const gainText = x => {
    if (x.sev === "blocker" && unlock) {
      const others = todo.filter(y => y !== x && y.sev === "blocker").map(y => `#${rankOf.get(y)}`);
      return `${others.length ? `With ${others.join(", ")}: ` : ""}${overall.value} → ${unlock.value}`;
    }
    const g = gainOf(x);
    return g ? `+${plural(g, "point")}` : "";
  };
  const deeper = x =>
    x.f
      ? `<details class="deeper"><summary>For the agent ${ICON.down}</summary><div class="deep"><div class="cmd"><code>/seo-fix ${esc(x.id)}</code><button class="copy" type="button" data-copy="/seo-fix ${esc(x.id)}">${ICON.copy}Copy</button></div><span>${whoOf(x) === "agent" ? "Fixes it and checks the fix" : "Asks you first"}${x.f.rule ? ` · ${esc(x.f.rule)}` : ""} · <a href="#${esc(x.id)}">Open ${esc(x.id)}</a></span></div></details>`
      : `<p class="small"><a href="#p-decisions">Answer it in Decisions</a></p>`;
  const asked = x => decisions.find(d => d.id && d.id === x.id && x.f);
  const card = x => {
    const w = whoOf(x),
      g = gainText(x),
      c = x.f && clicksOf(raw, x.f),
      plain = x.f ? firstSentence(text(x.f.why) || text(x.f.what)) : text(x.d?.context),
      q = asked(x);
    return `<li class="todo" data-ref="${esc(x.id || "")}" data-who="${w}">
        <div class="todo-head"><span class="rank" aria-label="Rank ${rankOf.get(x)}">${rankOf.get(x)}</span>${whoTag(w)}</div>
        <div class="tags">${sevChip(x.sev)}${x.f?.category ? `<span class="chip plain s-low">${esc(x.f.category)}</span>` : ""}${w === "you" && x.sev !== "needs-decision" ? `<span class="st you">Needs you</span>` : ""}</div>
        <h3>${inl(x.title)}</h3>
        ${plain ? `<p class="plain">${inl(plain)}</p>` : ""}
        ${q ? `<p class="pre">Start here: <a href="#p-decisions">${inl(q.question)}</a></p>` : ""}
        ${g ? `<p class="gain"><span>Gain</span><b>${g}</b></p>` : ""}${c ? `<p class="gain"><span>Clicks</span><b class="${c.kind}">${gainShort(c, "")}</b></p>` : ""}
        ${deeper(x)}
      </li>`;
  };
  const row = x => {
    const g = gainText(x),
      c = x.f && clicksOf(raw, x.f);
    return `<li data-ref="${esc(x.id || "")}" data-who="${whoOf(x)}"><span class="rank">${rankOf.get(x)}</span><span class="t">${inl(x.title)}<span class="tags">${sevChip(x.sev)}</span></span><span class="who-cell">${whoTag(whoOf(x))}</span><span class="g">${g}${c ? `<small class="${c.kind}">${gainShort(c)}</small>` : ""}</span>${deeper(x)}</li>`;
  };
  const counts = { agent: 0, you: 0, host: 0 };
  todo.forEach(x => counts[whoOf(x)]++);
  const parts = plainParts(m, todo);
  const host = openBlockers.filter(f => needsYou(f) && f.fixBy === "host"),
    owner = openBlockers.filter(f => isOwnersCall(f, decisions) && !host.includes(f)),
    agent = openBlockers.filter(f => !owner.includes(f) && !host.includes(f));
  // Who does each blocker, in words: "The agent does one; the other needs your go-ahead."
  const blockersSay = (() => {
    const total = openBlockers.length,
      word = k => ["", "one", "two", "three", "four", "five"][k] || num(k),
      groups = /** @type {[number, string, string][]} */ ([
        [agent.length, "", ""],
        [owner.length, "needs your go-ahead", "need your go-ahead"],
        [host.length, hostLine(1).replace(/\.$/, ""), hostLine(2).replace(/\.$/, "")],
      ]).filter(([k]) => k);
    let left = total;
    return groups.map(([k, one, many], i) => {
      const verb = k === 1 ? one : many;
      left -= k;
      if (i === 0 && agent.length)
        return `The agent does ${k === total ? (total === 1 ? "it" : total === 2 ? "both" : `all ${total}`) : word(k)}`;
      if (i === 0)
        return `${k === total ? (total === 1 ? "It" : total === 2 ? "Both" : `All ${total}`) : word(k)} ${verb}`;
      return left === 0 ? `the other${k === 1 ? "" : ` ${word(k)}`} ${verb}` : `${word(k)} ${verb}`;
    });
  })();
  const [, toName, toCls] = unlock ? bandOf(unlock.value, unlock.highs) : [];
  const goal = unlock
    ? `<div class="goal-strip">
          <div class="jump" aria-hidden="true">
            <div class="from ${bandCls}"><b>${overall.value}</b><span class="chip ${bandCls}">${bandName}</span></div>
            <svg class="arrow2" viewBox="0 0 64 14"><path d="M2 7H50" stroke-dasharray="5 4"/><path d="M49 2l7 5-7 5"/></svg>
            <div class="to ${toCls}"><b>${unlock.value}</b><span class="chip ${toCls}">${toName}</span></div>
          </div>
          <p><b>Fix ${openBlockers.length === 1 ? "that one" : `those ${openBlockers.length}`} and your score jumps to ${unlock.value}.</b>${blockersSay.length ? `<span>${blockersSay.join("; ")}.</span>` : ""}</p>
        </div>`
    : "";
  const maxPts = Math.max(impact.cap, ...impact.rows.map(x => x.pts), 1);
  const full = areas.filter(a => a.value === 100);
  const lost = Math.max(0, 100 - overall.value - impact.cap);
  const sevBar = SEV.map(s => [s, countSev(s)]).filter(([, n]) => n);
  const diff = obj(raw.diff);
  const listOf = k => (Array.isArray(diff?.[k]) ? diff[k] : []);
  const tile = (href, k, v, rest) =>
    `<a class="tile lift" href="${href}"><h3 class="k">${k}</h3><span class="v">${v}</span>${rest}</a>`;
  const vit = keys.vitals;
  const wins = gainsOf(raw, todo);
  const clicksSection = wins.length
    ? `<section class="card points clicks" aria-labelledby="h-clicks">
    <div class="sec-head"><div><h2 id="h-clicks">Clicks you could win</h2><p class="sub">${GAIN_SUB}</p></div></div>
    <ol class="prows">${wins
      .map(({ x, g }) => {
        const [n, unit] = gainFigure(g);
        return `<li class="${g.kind}"><a class="pr" href="#${esc(x.id)}"><div class="pn"><h3>${inl(x.title)}</h3><p>${gainIf(g, x.f.check)}</p></div><span class="pb" aria-hidden="true"><i style="width:${Math.max(3, Math.round((100 * g.clicks) / wins[0].g.clicks))}%"></i></span><span class="pts">${n}<small>${unit}</small></span></a></li>`;
      })
      .join("")}</ol>
    <p class="foot">${gainNote(todo.length > wins.length)}</p>
  </section>

  `
    : "";
  return `
  <div class="hero">
    <section class="card gauge-card" aria-labelledby="h-score">
      <h2 class="eyebrow" id="h-score">SEO health score</h2>
      <div class="gauge-wrap">${gauge(overall.value, bandCls, unlock?.value)}</div>
      <div class="vbox ${bandCls}">
        <span class="band-pill">${bandName}</span>
        <p class="lede">${openBlockers.length ? `${word(openBlockers.length)} problem${openBlockers.length === 1 ? " is" : "s are"} holding your site back` : `<span class="verdict">${esc(verdict)}</span>`}</p>
        ${openBlockers.length ? `<p class="muted verdict-line"><span class="verdict">${esc(verdict)}</span>.</p>` : ""}
        ${m.scoreNote ? `<p class="muted">${esc(m.scoreNote)}</p>` : ""}
      </div>
      <ol class="scale" aria-label="Score bands">${BANDS.map(([a, b, c, n]) => `<li class="${c}${c === bandCls ? " here" : ""}"><b>${n}${c === bandCls ? " · you" : ""}</b>${a}–${b === 100 ? 100 : b - 1}</li>`).join("")}</ol>
      ${delta && !delta.inUnlock ? `<p class="delta ${delta.dir}">${delta.html}</p>` : ""}
      <details class="how"><summary>How this score works ${ICON.down}</summary>
        <p>${esc(capLine)}${delta && delta.inUnlock ? ` ${delta.html}.` : ""}</p>
        <p>${SCORE_HOW}</p>
      </details>
    </section>
    <section class="card sumcard" aria-labelledby="h-sum">
      <h2 class="eyebrow" id="h-sum">In plain words</h2>
      <dl class="exec">
        <div class="r"><span class="ico" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="m4.5 4.5 7 7M11.5 4.5l-7 7"/></svg></span><dt>What's wrong</dt><dd>${parts.wrong}</dd></div>
        <div class="a"><span class="ico" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M8 3.5v5.5M8 12.2v.3"/></svg></span><dt>Why it matters</dt><dd>${parts.why}</dd></div>
        <div class="g"><span class="ico" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3 8h9.5M8.5 4l4 4-4 4"/></svg></span><dt>What to do next</dt><dd>${parts.next}</dd></div>
      </dl>
      ${goal}
      ${parts.good ? `<p class="well">${ICON.tick}<span><b>Going well:</b> ${parts.good}.</span></p>` : ""}
      ${text(raw.summary) ? `<details class="how"><summary>The audit's full summary ${ICON.down}</summary><p>${inl(raw.summary)}</p></details>` : ""}
      ${todo.length ? `<a class="btn dark go" href="#todo">See your to-do list ${ICON.go}</a>` : ""}
    </section>
  </div>

  <section id="todo" aria-labelledby="h-todo">
    <div class="sec-head"><div><h2 id="h-todo">Your to-do list</h2><p class="sub">${todo.length ? `${todo.length > 3 ? "Do the top 3 first." : "Worst first."}` : "Nothing to do: every checked rule passes."}</p></div>${findings.length ? `<a class="link" href="#p-findings">All ${plural(findings.length, "finding")} ${ICON.go}</a>` : ""}</div>
    ${todo.length ? `<ol class="top3">${todo.slice(0, 3).map(card).join("")}</ol>` : ""}
    ${todo.length > 3 ? `<ol class="then" start="4">${todo.slice(3).map(row).join("")}</ol>` : ""}
    <details class="legend-more"><summary>What do the labels and tags mean? ${ICON.down}</summary>
      <div class="legend">
        <div class="card"><h3>Who does what</h3><dl>
          <dt>${whoTag("agent").replace("</span>", ` · ${counts.agent}</span>`)}</dt><dd>Fixes it in code with <code>/seo-fix</code> and checks the fix.</dd>
          <dt>${whoTag("you").replace("</span>", ` · ${counts.you}</span>`)}</dt><dd>Your call, your accounts or your go-ahead: the agent won't change these without you. They're all under <a href="#p-decisions">Decisions</a>.</dd>
          <dt>${whoTag("host").replace("</span>", ` · ${counts.host}</span>`)}</dt><dd>A setting at your hosting company or CDN.${counts.host ? "" : " Nothing this time."}</dd>
        </dl></div>
        <div class="card"><h3>What the labels mean</h3><dl>${SEV.map(s => `<dt>${sevChip(s)}</dt><dd>${SEV_MEANS[s]}</dd>`).join("")}</dl></div>
      </div>
    </details>
  </section>

  ${clicksSection}<section class="card points" aria-labelledby="h-points">
    <div class="sec-head"><div><h2 id="h-points">Where the points go</h2><p class="sub">Out of 100: what you have, ${impact.cap ? "what the blockers hold back, " : ""}and what each area loses. Biggest first.</p></div></div>
    <div class="split100" role="img" aria-label="${overall.value} points you have${impact.cap ? `, ${impact.cap} held back by the blocker cap` : ""}, ${lost} lost to open findings"><i class="have" style="flex:${overall.value}"></i>${impact.cap ? `<i class="held" style="flex:${impact.cap}"></i>` : ""}${lost ? `<i class="lost" style="flex:${lost}"></i>` : ""}</div>
    <ul class="splitkey"><li><i class="have"></i><b>${overall.value}</b> you have</li>${impact.cap ? `<li><i class="held"></i><b>${impact.cap}</b> held back by the blocker cap</li>` : ""}${lost ? `<li><i class="lost"></i><b>${lost}</b> lost to open findings, by area below</li>` : ""}</ul>
    ${
      impact.cap || impact.rows.length
        ? `<ol class="prows">${impact.cap ? `<li class="pr capr"><div class="pn"><h3><span class="sm s-blocker" aria-hidden="true"></span>Blocker cap</h3><p>Lifted once the ${overall.blockers === 1 ? "blocker is" : `${overall.blockers} blockers are`} fixed</p></div><span class="pb" aria-hidden="true"><i style="width:100%"></i></span><span class="pts">−${impact.cap}<small>pts</small></span></li>` : ""}${impact.rows
            .map(({ a, pts }) => {
              const [, an, ac] = bandOf(a.value);
              const issue = a.top[0];
              return `<li><a class="pr area ${ac}" href="#p-findings" data-area="${esc(a.name)}"><div class="pn"><h3>${esc(a.name)}<span class="chip plain ${ac}">${a.value}/100 ${an}</span></h3>${AREA_MEANS[a.name] ? `<p>${AREA_MEANS[a.name]}</p>` : ""}${issue ? `<p class="iss"><span class="sm s-${issue.severity}" aria-hidden="true"></span><u>${inl(issue.title)}</u>${a.top.length > 1 ? ` <i>+${a.top.length - 1} more</i>` : ""}</p>` : ""}</div><span class="pb" aria-hidden="true"><i style="width:${Math.max(3, +((100 * pts) / maxPts).toFixed(1))}%"></i></span><span class="pts">${pts ? `−${pts}` : "&lt;1"}<small>pts</small></span></a></li>`;
            })
            .join("")}</ol>`
        : ""
    }
    ${
      full.length
        ? `<h3 class="sub-h">${ICON.tick}${plural(full.length, "area")} pass in full</h3>
    <ul class="goodlist">${full
      .map(a => {
        const fx = a.fixedHere ? ` · ${a.fixedHere} fixed` : "";
        return `<li><a href="#p-passed">${ICON.tick}<b>${esc(a.name)}</b><span>${AREA_MEANS[a.name] || "Every check passes"}${fx}</span><em>100</em></a></li>`;
      })
      .join("")}</ul>`
        : ""
    }
  </section>
  <p class="checked scope">${esc(scopeText(m))} <a href="#p-limits">Limits</a></p>

  <section aria-labelledby="h-keys">
    <div class="sec-head"><div><h2 id="h-keys">Key numbers</h2><p class="sub">Each with what it's measured against.</p></div></div>
    <div class="tiles">
      ${tile(
        "#p-findings",
        "Open issues",
        `${open.length} <small>open · ${fixed.length} fixed</small>`,
        open.length
          ? `<span class="stack" role="img" aria-label="${sevBar.map(([sv, n]) => `${n} ${SEV_LABEL[sv]}`).join(", ")}">${sevBar.map(([sv, n]) => `<i class="s-${sv}" style="flex:${n}"></i>`).join("")}</span><ul class="keys">${sevBar.map(([sv, n]) => `<li class="s-${sv}">${n} ${SEV_LABEL[sv].toLowerCase()}</li>`).join("")}</ul>`
          : `<span class="ctx">${fixed.length ? "Everything found is fixed" : "Nothing to fix"}</span>`,
      )}
      ${tile(
        "#p-passed",
        "Rules passing",
        `${overall.passing} <small>of ${overall.rules}</small>`,
        `<span class="bar" aria-hidden="true"><i style="width:${+((100 * overall.passing) / overall.rules).toFixed(1)}%"></i></span><span class="ctx">Target: all ${overall.rules}.${unlock ? ` <b>${unlock.passing} of ${overall.rules}</b> once the blockers are fixed.` : ""}</span>`,
      )}
      ${
        run.pagesCrawled != null
          ? tile(
              "#p-limits",
              "Pages checked",
              num(Number(run.pagesCrawled) || 0),
              `<span class="ctx">Against ${plural(overall.rules, "rule")} · <b>${m.notChecked.length ? `${plural(m.notChecked.length, "check")} couldn't run` : "every planned check ran"}</b></span>`,
            )
          : ""
      }
      ${keys.clicks != null ? tile("#p-search-ai", "Clicks from Google", num(keys.clicks), `<span class="ctx">Search Console${keys.period ? ` · ${esc(keys.period)}` : ""}</span>`) : ""}
      ${
        keys.cwv
          ? tile(
              "#p-speed",
              "Core Web Vitals",
              `<span class="${keys.cwv === "Pass" ? "pass" : "fail"}">${keys.cwv === "Pass" ? ICON.tick : ""}${keys.cwv}</span>`,
              `<span class="ctx">Real visitors, ${esc(keys.strategy)}${vit ? ` · LCP ${num(+(vit.lcp / 1000).toFixed(1))} s${Number.isFinite(vit.inp) ? `, INP ${num(vit.inp)} ms` : ""}${Number.isFinite(vit.cls) ? `, CLS ${vit.cls}` : ""}` : ""}</span>`,
            )
          : ""
      }
      ${
        diff
          ? tile(
              "#p-diff",
              `Since last audit${fmtDate(diff.since) ? ` (${esc(fmtDate(diff.since))})` : ""}`,
              `${listOf("regressions").length} <small>regression${listOf("regressions").length === 1 ? "" : "s"}</small>`,
              `<span class="ctx"><b>${plural(listOf("improvements").length, "improvement")}</b> · ${plural(listOf("added").length, "page")} added</span>`,
            )
          : ""
      }
    </div>
  </section>
`;
}
