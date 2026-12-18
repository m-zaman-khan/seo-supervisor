// @ts-check
// The Search & AI tab's tiles and charts. Searches, pages, hosts and bot names come from outside, so each is escaped.
import { rankCard } from "./rank-cleanup.mjs";
import { aboveCurve } from "./ctr-curve.mjs";
import { esc, fmtDate, num, obj, plural, isCount, isText, notePath } from "./format.mjs";
import { periodOf, sameSource } from "./sources.mjs";
import { visitsOf, isoDates } from "./traffic.mjs";
import { COL, TINTS, split, mbars, ba, chipsOf, pills, kpi, weekCols } from "./glance.mjs";
import { outsideCards } from "./glance-outside.mjs";

const arr = x => (Array.isArray(x) ? x.filter(obj) : []);
const fin = Number.isFinite;
const n = (x, k) => Number(x?.[k]) || 0;
const isDay = s => /^\d{4}-\d{2}-\d{2}/.test(String(s ?? ""));
const lc = s => (isText(s) ? s.charAt(0).toLowerCase() + s.slice(1) : "");
const cap = s => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
const code = s => `<code>${esc(s)}</code>`;
const change = (a, b) => (a ? Math.round((100 * (b - a)) / a) : 0);
const signed = p => `${p > 0 ? "+" : p < 0 ? "−" : ""}${Math.abs(p)}%`;
const span = (from, to) => (isDay(from) && isDay(to) ? `${fmtDate(from, false)} to ${fmtDate(to, false)}` : "");
const sumOf = (map, k) => Object.values(obj(map) || {}).reduce((s, t) => s + (Number(t?.[k]) || 0), 0);
const visits = map => Object.values(obj(map) || {}).reduce((s, t) => s + visitsOf(t), 0);
// Short names for the Google result types, to fit a bar's label.
const TYPE = {
  discover: "Discover",
  image: "Google Images",
  video: "Video",
  news: "News tab",
  googleNews: "Google News",
  webMultimodal: "Lens",
};
/** @type {[string, string, (i: any) => string][]} */
const IDEAS = [
  [
    "almostThere",
    "Almost on page one",
    i => `${esc(i.phrase)}${fin(i.evidence?.position) ? ` · #${i.evidence.position}` : ""}`,
  ],
  [
    "gaps",
    "No page is about it",
    i => `${esc(i.phrase)}${fin(i.evidence?.impressions) ? ` · ${num(i.evidence.impressions)} shown` : ""}`,
  ],
  ["questions", "Questions people ask", i => esc(i.phrase)],
  ["siteSearch", "Searched on your site", i => esc(i.phrase)],
];

// What an AI search crawler's vendor answers in, for the blocked-crawlers line.
const ANSWERS = { OpenAI: "ChatGPT", Perplexity: "Perplexity", Anthropic: "Claude" };
const and = list => (list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0] || "");

/** Search Console's daily AI rows that carry a real date. @param {any} r aiReports.google */
export const aiDays = r =>
  Array.isArray(r?.daily) ? r.daily.filter(d => obj(d) && /^\d{4}-\d{2}-\d{2}$/.test(String(d.date))) : [];
/** google.json's slipping searches, whole rows only, the first 8. @param {any} raw */
export const slippingOf = raw =>
  (Array.isArray(raw.slippingQueries) ? raw.slippingQueries : [])
    .filter(x => obj(x) && isText(x.query) && [x.was, x.now, x.clicksBefore, x.clicks].every(Number.isFinite))
    .slice(0, 8);

/** @param {any} m the report model @param {Record<string, any>} parts blocks the panels sent to the board */
export function searchGlance({ raw, findings }, parts) {
  const ch = obj(raw.trafficChange),
    was = obj(ch?.previous),
    now = obj(ch?.current),
    days = was && isDay(was.from) && isDay(was.to) ? (Date.parse(was.to) - Date.parse(was.from)) / 864e5 + 1 : 0,
    totals = obj(raw.siteTotals),
    google = now && days > 0 ? n(now, "clicks") : totals && fin(totals.clicks) ? totals.clicks : null;
  const of = raw.queries === undefined ? "traffic" : "queries",
    per = periodOf(raw, of);
  const kpis = [];
  if (now && days > 0) {
    const tile = (k, key) => {
      const p = change(n(was, key), n(now, key));
      return kpi({
        k,
        v: num(n(now, key)),
        ...(p
          ? { d: `${Math.abs(p)}%${key === "clicks" ? ` vs the ${days} days before` : ""}`, dc: p < 0 ? "dn" : "up" }
          : {}),
        ctx: `${num(n(was, key))} the ${days} days before`,
      });
    };
    kpis.push(tile("Clicks from Google", "clicks"), tile("Times shown on Google", "impressions"));
  } else if (totals && fin(totals.clicks) && fin(totals.impressions)) {
    const ctx = isText(raw.trafficPeriod) ? esc(raw.trafficPeriod) : "";
    kpis.push(
      kpi({ k: "Clicks from Google", v: num(totals.clicks), ctx }),
      kpi({ k: "Times shown on Google", v: num(totals.impressions), ctx }),
    );
  }
  const ga = sumOf(raw.analytics, "sessions"),
    mt = visits(raw.matomo?.traffic),
    ph = visits(raw.posthog?.traffic);
  if (ga || mt || ph)
    kpis.push(
      kpi({
        k: "Visits from search",
        v: num(ga || mt || ph),
        ctx: ga
          ? `Google Analytics${isText(raw.trafficPeriod) ? `, ${esc(lc(raw.trafficPeriod))}` : ""}`
          : `${mt ? "Matomo" : "PostHog"}${isoDates(mt ? raw.matomo : raw.posthog) ? `, ${isoDates(mt ? raw.matomo : raw.posthog)}` : ""}`,
      }),
    );
  const logs = obj(raw.logScan),
    when = span(logs?.period?.from, logs?.period?.to);
  const ai = Object.entries(obj(logs?.aiReferrals) || {})
    .filter(([, r]) => obj(r) && isCount(r.visits) && r.visits > 0)
    .sort((a, b) => b[1].visits - a[1].visits);
  const gaAi = obj(obj(raw.analyticsDetail)?.aiAssistant),
    gaAiN = n(gaAi, "sessions"),
    gaAiBy = Object.entries(obj(gaAi?.bySource) || {})
      .filter(([, x]) => n(x, "sessions") > 0)
      .sort((a, b) => n(b[1], "sessions") - n(a[1], "sessions"));
  const aiSum = ai.reduce((s, [, r]) => s + r.visits, 0);
  if (aiSum)
    kpis.push(
      kpi({
        k: "Visits from AI assistants",
        v: num(aiSum),
        ctx: `${ai
          .slice(0, 3)
          .map(([h, r]) => `${esc(h)} ${num(r.visits)}`)
          .join(" · ")} (server logs)`,
      }),
    );
  else if (gaAiN)
    kpis.push(
      kpi({
        k: "Visits from AI assistants",
        v: num(gaAiN),
        ctx: `${gaAiBy
          .slice(0, 3)
          .map(([s, x]) => `${esc(s)} ${num(n(x, "sessions"))}`)
          .join(" · ")} (Google Analytics)`,
      }),
    );

  const pos = obj(raw.positions),
    posOk =
      ["top3", "top10", "beyond"].every(k => typeof pos?.[k] === "number" && pos[k] >= 0 && pos[k] <= 1) &&
      Number.isInteger(pos.queries) &&
      pos.queries > 0,
    pct = x => `${Math.round(100 * x)}%`,
    posPer = periodOf(raw, "positions");
  const searches = arr(raw.queries)
    .filter(q => isText(q.query) && fin(q.clicks) && fin(q.impressions))
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions)
    .slice(0, 5);
  const byClicks = m =>
    Object.entries(obj(m) || {})
      .filter(([, v]) => n(v, "clicks") > 0)
      .sort((a, b) => n(b[1], "clicks") - n(a[1], "clicks"));
  const typePer = periodOf(raw, "searchTypes"),
    devices = byClicks(raw.byDevice).slice(0, 5),
    countries = byClicks(raw.byCountry).slice(0, 5),
    types = byClicks(raw.searchTypes).filter(([k]) => TYPE[k]);
  const side = x => (obj(x) && fin(x.clicks) && fin(x.impressions) ? x : null),
    bs = obj(raw.brandSplit),
    bw = obj(bs?.previous),
    brandRow = (l, k) => {
      const p = change(bw[k].clicks, bs[k].clicks);
      return { l, a: bw[k].clicks, b: bs[k].clicks, d: signed(p), dc: p < 0 ? "dn" : "up", c: p < 0 ? COL.r : COL.g };
    };
  const drops = arr(ch?.drops)
    .filter(d => isText(d.path))
    .slice(0, 3);
  const inspected = arr(raw.inspection)
    .filter(i => isText(i.url))
    .slice(0, 5);
  const bing = obj(raw.bing),
    bingPages = Object.keys(obj(bing?.traffic) || {}).length;
  const k = obj(raw.keywordIdeas),
    ideas = IDEAS.map(([key, label, ex]) => {
      const l = arr(k?.[key]).filter(i => isText(i.phrase));
      return l.length ? { n: l.length, label, ex: ex(l[0]) } : null;
    }).filter(Boolean),
    gaps = arr(raw.queryGaps).filter(g => isText(g.page) && isText(g.query));
  if (gaps.length)
    ideas.push({
      n: gaps.length,
      label: "Searches a page doesn't mention",
      ex: `${esc(gaps[0].page)} · “${esc(gaps[0].query)}”`,
    });
  // The top pages' share of all the clicks in the same list.
  const clicked = Object.values(obj(sameSource(raw, of, "traffic")) || {})
      .filter(t => obj(t) && fin(t.clicks) && fin(t.impressions))
      .map(t => t.clicks)
      .sort((a, b) => b - a),
    top = clicked.slice(0, 10),
    topSum = top.reduce((s, c) => s + c, 0),
    allSum = clicked.reduce((s, c) => s + c, 0),
    shareNote = allSum
      ? `${top.length === 1 ? "This page brings" : `These ${num(top.length)} pages bring`} ${top.length === clicked.length ? "all" : `${num(topSum)} of the`} ${num(allSum)} clicks from Google this period.`
      : "";
  const BLOCKED = /^blocked/;
  const bots = arr(raw.aiBots)
    .filter(b => isText(b.bot) && (b.robots === "allowed" || BLOCKED.test(b.robots)))
    .sort((a, b) => Number(a.robots === "allowed") - Number(b.robots === "allowed"));
  // AI search crawlers robots.txt blocks, with a link to the decision when the audit asks for one.
  const blockedSearch = bots.filter(b => b.kind === "search" && BLOCKED.test(b.robots)),
    aiDecision = (findings || []).some(f => f.status === "needs-decision" && /^AI-/.test(String(f.rule || ""))),
    aiLine = blockedSearch.length
      ? `Right now robots.txt blocks ${bots.every(b => BLOCKED.test(b.robots)) ? `every AI crawler, including ${and(blockedSearch.map(b => esc(b.bot)))}` : and(blockedSearch.map(b => esc(b.bot)))}, so the site can't be cited in ${and([...new Set(blockedSearch.map(b => esc(ANSWERS[b.vendor] || b.vendor || "AI")))])} answers.${aiDecision ? ' <a href="#p-decisions">Decide the policy</a>.' : ""}`
      : "";
  const report = (x, key) => {
    const r = obj(x),
      pages = Object.entries(obj(r?.pages) || {})
        .filter(([, v]) => n(v, key) > 0)
        .sort((a, b) => n(b[1], key) - n(a[1], key));
    return r && n(r, key) > 0
      ? {
          total: n(r, key),
          pages,
          clicks: isCount(r.clicks) ? r.clicks : null,
          daily: aiDays(r),
        }
      : null;
  };
  const above = aboveCurve(obj(raw.traffic) || {}).slice(0, 5),
    slipping = slippingOf(raw);
  const gAi = report(raw.aiReports?.google, "impressions"),
    bAi = report(raw.aiReports?.bing, "citations");
  const logBots = Object.entries(obj(logs?.bots) || {})
    .filter(([, b]) => obj(b) && isCount(b.requests) && b.requests > 0)
    .sort((a, b) => b[1].requests - a[1].requests)
    .slice(0, 5);

  return {
    kpis,
    cards: [
      rankCard(raw),
      ...outsideCards(raw),
      parts.pages && {
        t: "Pages with the most clicks",
        lede: isText(per) ? `Google Search, ${esc(lc(per))}.` : "",
        body: parts.pages.body,
        note: shareNote,
        span: 4,
        rows: 3,
      },
      posOk && {
        t: "How high you show",
        body: split(
          [
            { l: "Top 3", v: pos.top3, s: pct(pos.top3), c: COL.g },
            {
              l: "4 to 10",
              v: Math.max(0, pos.top10 - pos.top3),
              s: pct(Math.max(0, pos.top10 - pos.top3)),
              c: COL.lg,
            },
            { l: "Beyond 10", v: pos.beyond, s: pct(pos.beyond), c: COL.n2 },
          ],
          "Searches by average position",
        ),
        note: `Of ${plural(pos.queries, "search", "searches")}${isText(posPer) ? `, ${esc(lc(posPer))}` : ""}`,
        span: 2,
      },
      searches.length && {
        t: "Top searches",
        body: mbars(
          searches.map(q => ({ l: esc(q.query), v: q.clicks, x: fin(q.position) ? `#${q.position}` : "" })),
          { c: COL.t, stack: true },
        ),
        note: "Clicks · #average position",
        span: 2,
      },
      devices.length > 1 && {
        t: "Clicks by device",
        body: split(
          devices.map(([d, v], i) => ({ l: esc(cap(d)), v: n(v, "clicks"), c: TINTS[i] })),
          "Clicks by device",
        ),
        note: isText(typePer) ? esc(typePer) : "",
        span: 2,
      },
      countries.length && {
        t: "Clicks by country",
        body: mbars(
          countries.map(([c, v]) => ({ l: esc(c.toUpperCase()), v: n(v, "clicks") })),
          { c: COL.t },
        ),
        note: isText(typePer) ? esc(typePer) : "",
        span: 2,
      },
      side(bs?.branded) &&
        side(bs?.nonBranded) &&
        side(bw?.branded) &&
        side(bw?.nonBranded) && {
          t: "Brand and other searches",
          body: ba([brandRow("Searches for your brand", "branded"), brandRow("Other searches", "nonBranded")]),
          span: 2,
        },
      drops.length && {
        t: "Biggest drops",
        body: ba(
          drops.map(d => {
            const p = change(n(d, "before"), n(d, "after"));
            return {
              l: code(d.path),
              a: n(d, "before"),
              b: n(d, "after"),
              d: signed(p),
              dc: p < 0 ? "dn" : "up",
              c: COL.r,
            };
          }),
        ),
        span: 2,
      },
      inspected.length && {
        t: "Google's index check",
        body: pills(
          inspected.map(i => {
            const ok = i.verdict === "PASS",
              moved = isText(i.googleCanonical) && isText(i.userCanonical) && i.googleCanonical !== i.userCanonical;
            return {
              t: code(notePath(i.url)),
              sub: moved
                ? `Google chose ${esc(notePath(i.googleCanonical))}`
                : !ok && isText(i.coverageState)
                  ? esc(i.coverageState)
                  : "",
              pill: ok ? "Indexed" : "Not indexed",
              ok,
            };
          }),
        ),
        span: 2,
      },
      types.length && {
        t: "Other Google results",
        body: mbars(
          types.map(([t, v]) => ({ l: TYPE[t], v: n(v, "clicks") })),
          { c: COL.t },
        ),
        note: `Clicks${isText(typePer) ? `, ${esc(lc(typePer))}` : ""}`,
        span: 2,
      },
      google != null &&
        bingPages > 0 && {
          t: "Google and Bing",
          body: mbars(
            [
              { l: "Google", v: google },
              { l: "Bing", v: sumOf(bing.traffic, "clicks") },
            ],
            { c: COL.t },
          ),
          note: `Clicks${span(bing.period?.from, bing.period?.to) ? ` · Bing ${span(bing.period.from, bing.period.to)}` : ""}`,
          span: 2,
        },
      slipping.length && {
        t: "Slipping in search",
        id: "slipping",
        lede: "Searches where you were on page one and are now 3 or more places lower, before the clicks are gone. Our own warning, from Search Console.",
        body: `<div class="tablewrap"><table><thead><tr><th scope="col">Search</th><th scope="col" class="nw">Was</th><th scope="col" class="nw">Now</th><th scope="col">Clicks then, now</th></tr></thead><tbody>${slipping
          .map(
            x =>
              `<tr><td>${esc(x.query)}</td><td class="nw">${x.was}</td><td class="nw">${x.now}</td><td class="nw">${num(x.clicksBefore)}, ${num(x.clicks)}</td></tr>`,
          )
          .join("")}</tbody></table></div>`,
        note: "The position is Google's average over every time you showed. Check the page that ranks for each one: did it change, or did a rival's page arrive?",
        span: 3,
      },
      above.length && {
        t: "Clicked more than usual",
        id: "clicked-more",
        lede: "Pages people click more often than your other pages at the same position: titles and snippets worth learning from. Our own measure, from Search Console.",
        body: mbars(
          above.map(x => ({
            l: `${code(x.path)} · position ${x.position}`,
            v: x.ctr,
            s: `${(x.ctr * 100).toFixed(1)}%`,
            x: ` usual ${(x.usual * 100).toFixed(1)}%`,
          })),
          { c: COL.g, stack: true },
        ),
        span: 3,
      },
      ideas.length && {
        t: "Search ideas",
        body: `<div class="ideas">${ideas.map(i => `<div class="idea"><b>${num(i.n)}</b><span>${i.label}</span><small>${i.ex}</small></div>`).join("")}</div>`,
        span: 6,
      },
      aiLine && { t: "AI answers", body: `<p class="gline">${aiLine}</p>`, span: 6 },
      bots.length && {
        t: "AI crawlers",
        body: chipsOf(
          bots.map(b => ({ t: esc(b.bot), sub: isText(b.vendor) ? esc(b.vendor) : "", ok: b.robots === "allowed" })),
        ),
        note: "Red: robots.txt blocks it · green: allowed",
        span: 3,
      },
      (gAi || bAi) && {
        t: "Shown in AI answers",
        id: "ai-answers-shown",
        body: gAi
          ? `<p class="big">${num(gAi.total)}<small>times in Google's AI Overviews and AI Mode</small></p>${
              gAi.daily.length >= 14 && gAi.clicks
                ? `<p class="gline">Clicks from them, by week</p>${weekCols(gAi.daily, "clicks", "Clicks from Google's AI answers")}`
                : ""
            }${mbars(
              gAi.pages.slice(0, 3).map(([p, v]) => ({ l: code(p), v: n(v, "impressions") })),
              { c: COL.t, stack: true },
            )}`
          : `<p class="big">${num(bAi.total)}<small>citations in Bing AI answers</small></p>${mbars(
              bAi.pages.slice(0, 3).map(([p, v]) => ({ l: code(p), v: n(v, "citations") })),
              { c: COL.t, stack: true },
            )}`,
        note: [
          gAi?.clicks != null &&
            `${plural(gAi.clicks, "click")} from them, ${((100 * gAi.clicks) / gAi.total).toFixed(1)}% of the times shown.`,
          gAi && bAi && `Bing AI answers cited ${plural(bAi.pages.length, "page")} ${plural(bAi.total, "time")}.`,
        ]
          .filter(Boolean)
          .join(" "),
        span: 3,
      },
      (ai.length || gaAiBy.length) && {
        t: "Visits from AI assistants",
        body: ai.length
          ? mbars(
              ai.slice(0, 5).map(([h, r]) => ({ l: esc(h), v: r.visits })),
              { c: COL.t },
            )
          : mbars(
              gaAiBy.slice(0, 5).map(([s, x]) => ({ l: esc(s), v: n(x, "sessions") })),
              { c: COL.t },
            ),
        note: ai.length
          ? `Server logs${when ? `, ${when}` : ""}.${gaAiN ? ` Google Analytics counted ${num(gaAiN)}.` : ""}`
          : "Google Analytics' AI Assistant channel",
        span: 3,
      },
      logBots.length && {
        t: "Bots in your server logs",
        body: mbars(
          logBots.map(([b, x]) => ({ l: esc(b), v: x.requests })),
          { c: COL.n },
        ),
        note: `Requests${when ? `, ${when}` : ""}`,
        span: 3,
      },
    ],
  };
}
