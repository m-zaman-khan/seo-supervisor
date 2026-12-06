// @ts-check
// The Speed and Links tabs' tiles and charts. Paths and domains come from outside, so each is escaped.
import { esc, fmtDate, link, num, obj, plural, isCount, isText, notePath } from "./format.mjs";
import { band } from "../checks/speed.mjs";
import { LCP_PART } from "./overview-lines.mjs";
import { COL, bandCol, split, mbars, ba, donut, kpi, ticks } from "./glance.mjs";
import { linkChecks } from "./links-checklist.mjs";
import { deadUrls } from "./dead-urls.mjs";

const arr = x => (Array.isArray(x) ? x.filter(obj) : []);
const fin = Number.isFinite;
const n = (x, k) => Number(x?.[k]) || 0;
const code = s => `<code>${esc(s)}</code>`;
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s ?? ""));
// The card's chip for Google's three bands.
const RATE = { good: ["Good", "b5"], "needs improvement": ["Needs work", "b3"], poor: ["Poor", "b1"] };
const chip = (k, v) => `<span class="chip ${RATE[band(k, v)][1]}">${RATE[band(k, v)][0]}</span>`;
const fieldOf = s => {
  const samples = arr(s?.samples);
  return obj(samples.find(x => obj(x.origin))?.origin) || obj(samples.find(x => obj(x.field))?.field);
};
const PART_LABEL = {
  ttfb: "Server",
  loadDelay: "Waiting to start",
  loadDuration: "Downloading",
  renderDelay: "Drawing",
};

/** @param {any} m the report model */
export function speedGlance({ raw, lighthouse }) {
  const s = obj(raw.speed),
    v = fieldOf(s),
    home = lighthouse.find(x => notePath(x.url) === "/") || lighthouse[0],
    sc = obj(home?.scores) || {},
    scores = [
      ["Performance", sc.performance],
      ["SEO", sc.seo],
      ["Accessibility", sc.accessibility],
      ["Best practices", sc.bestPractices],
    ].filter(([, x]) => Number.isInteger(x));
  const scored =
    lighthouse.length > 5
      ? lighthouse
          .filter(y => Number.isInteger(y.scores?.performance))
          .sort((a, b) => a.scores.performance - b.scores.performance)
      : [];
  const SHARES = ["lcp", "inp", "cls", "fcp", "ttfb"].filter(
    k => Array.isArray(v?.shares?.[k]) && v.shares[k].length === 3 && v.shares[k].every(x => fin(x) && x >= 0),
  );
  const p = obj(s?.trend?.period),
    real = p && isDay(p.from) && isDay(p.to) ? `Real visits, ${fmtDate(p.from, false)} to ${fmtDate(p.to, false)}` : "";
  const dv = fieldOf(obj(s?.desktop)),
    desk = /** @type {[string, string, string[]][]} */ (
      dv
        ? [
            ["lcp", "LCP", fin(dv.lcp) && [num(+(dv.lcp / 1000).toFixed(1)), " s"]],
            ["inp", "INP", fin(dv.inp) && [num(Math.round(dv.inp)), " ms"]],
            ["cls", "CLS", fin(dv.cls) && [String(Math.round(dv.cls * 100) / 100), ""]],
          ].filter(([, , x]) => x)
        : []
    );
  const trendRow = (label, t) => {
    const l = t?.lcp;
    if (!Array.isArray(l) || l.length !== 2 || !l.every(fin)) return null;
    const [a, b] = l.map(x => +(x / 1000).toFixed(1)),
      word = l[1] < l[0] * 0.95 ? "better" : l[1] > l[0] * 1.05 ? "worse" : "steady";
    return {
      l: label,
      a,
      b,
      u: " s",
      d: word,
      dc: word === "better" ? "up" : word === "worse" ? "dn" : "flat",
      c: word === "worse" ? COL.r : COL.g,
    };
  };
  const trends = [trendRow("LCP, mobile", s?.trend), trendRow("LCP, desktop", s?.desktop?.trend)].filter(Boolean),
    weeks = Number.isInteger(s?.trend?.weeks)
      ? s.trend.weeks
      : Number.isInteger(s?.desktop?.trend?.weeks)
        ? s.desktop.trend.weeks
        : 0;
  const b = obj(s?.lcpBreakdown),
    ms = k => (fin(b?.[k]) ? b[k] : 0),
    total = Object.keys(LCP_PART).reduce((t, k) => t + ms(k), 0),
    late = total
      ? Object.keys(LCP_PART)
          .filter(k => /Delay$/.test(k) && ms(k) > total * 0.1)
          .sort((x, y) => ms(y) - ms(x))[0]
      : null,
    sec = x => `${(x / 1000).toFixed(1)} s`;
  const share = k => {
    const [g, ni, po] = v.shares[k].map(x => Math.round(x * 100));
    return `<div class="r"><b>${k.toUpperCase()}</b><div class="gsplit" role="img" aria-label="${k.toUpperCase()}: ${g}% good"><i style="flex:${g};background:${COL.g}"></i><i style="flex:${ni};background:${COL.y}"></i><i style="flex:${po};background:${COL.r}"></i></div><span>${g}% good</span></div>`;
  };
  return {
    kpis: [],
    cards: [
      scores.length && {
        t: `Lighthouse scores, ${notePath(home.url) === "/" ? "home page" : code(notePath(home.url))}`,
        body: `<div class="donuts">${scores.map(([l, x]) => donut(x, l)).join("")}</div>`,
        span: 3,
      },
      scored.length && {
        t: "Slowest pages",
        body: mbars(
          scored
            .slice(0, 3)
            .map(y => ({ l: code(notePath(y.url)), v: y.scores.performance, c: bandCol(y.scores.performance) })),
          { max: 100, wide: true },
        ),
        note: `Lighthouse performance, of ${plural(scored.length, "page")}`,
        span: 3,
      },
      SHARES.length && {
        t: "How many visits were fast",
        body: `<div class="stack3">${SHARES.map(share).join("")}</div><ul class="keyl"><li><i style="background:${COL.g}"></i>Good</li><li><i style="background:${COL.y}"></i>Needs improvement</li><li><i style="background:${COL.r}"></i>Poor</li></ul>`,
        note: real,
        span: 6,
      },
      desk.length && {
        t: "Desktop visitors",
        body: `<div class="three">${desk.map(([k, l, [x, u]]) => `<div><b>${x}${u ? `<small>${u}</small>` : ""}</b>${l}${chip(k, dv[k])}</div>`).join("")}</div>`,
        span: 2,
      },
      trends.length && {
        t: weeks ? `Over ${weeks} weeks` : "LCP over time",
        body: ba(trends),
        span: 2,
      },
      late && {
        t: late === "loadDelay" ? "Where the main image waits" : "What holds the main content back",
        body: split(
          [
            { l: PART_LABEL[late], v: ms(late), s: sec(ms(late)), c: COL.o },
            { l: "The rest", v: total - ms(late), s: sec(total - ms(late)), c: COL.n2 },
          ],
          "LCP breakdown",
        ),
        note: esc(
          `${Math.round((100 * ms(late)) / total)}% of LCP is ${LCP_PART[late][0]}; the target is under 10%. ${LCP_PART[late][1]}`,
        ),
        span: 2,
      },
    ],
  };
}

/**
 * @param {any} m the report model
 * @param {{ strength: any, credit: { url: string, text: string } | null }} from the link strength and Ahrefs' credit
 * @param {Record<string, any>} parts blocks the panels sent to the board
 */
export function linksGlance({ raw, findings = [] }, from, parts) {
  const checks = linkChecks(raw, findings),
    dead = deadUrls(findings);
  const sc = obj(raw.links),
    rows = (k, f) => arr(sc?.[k]).filter(x => isText(x[f])),
    sites = rows("sites", "domain"),
    pages = rows("pages", "url");
  // Each authority scale the audit has, the site first; Ahrefs' licence requires its credit beside a Domain Rating.
  const auth = arr(raw.authority),
    credit = from.credit ? ` · ${link(from.credit.url, esc(from.credit.text))}` : "",
    scales = /** @type {[string, string, number, number][]} */ ([
      ["openPageRank", "Open PageRank", 10, 1],
      ["ahrefsDR", "Domain Rating", 100, 0],
    ])
      .map(([k, name, max, dp]) => ({
        name,
        max,
        credit: k === "ahrefsDR" ? credit : "",
        rows: auth
          .map((a, i) => ({ a, i }))
          .filter(({ a }) => a[k] != null && fin(Number(a[k])))
          .map(({ a, i }) => ({
            l: i ? (isText(a.domain) ? esc(a.domain) : "Another site") : "You",
            v: Number(a[k]),
            s: Number(a[k]).toFixed(dp),
            c: i ? COL.n : COL.y,
            you: !i,
          })),
      }))
      .filter(x => x.rows.length),
    mine = scales.find(x => x.rows[0].you);
  const once = obj(raw.linkedOnce),
    ideas = arr(raw.linkIdeas).filter(i => isText(i.page)),
    mix = (m =>
      m && ["brand", "address", "generic", "other"].every(k => fin(m[k]) && m[k] >= 0 && m[k] <= 1) ? m : null)(
      obj(raw.anchorMix),
    ),
    pct = x => `${Math.round(x * 100)}%`,
    weak = from.strength?.weak || [];
  return {
    kpis: [
      sites.length &&
        kpi({
          k: "Sites that link to you",
          v: sites.length >= 1000 ? "1,000+" : num(sites.length),
          ctx: `${pages.length ? `${num(pages.length)} of your pages ${pages.length === 1 ? "has" : "have"} links · ` : ""}Search Console`,
        }),
      mine &&
        kpi({
          k: "Your authority",
          v: mine.rows[0].s,
          small: `/${mine.max}`,
          ctx: `${mine.rows
            .slice(1, 3)
            .map(r => `${r.l}: ${r.s}`)
            .join(" · ")}${mine.rows.length > 1 ? ` (${mine.name})` : mine.name}${mine.credit}`,
        }),
      once &&
        isCount(once.count) &&
        once.count > 0 &&
        kpi({ k: "Pages with one link in", v: num(once.count), ctx: "Easy for visitors and crawlers to miss" }),
      ideas.length && kpi({ k: "Link ideas", v: num(ideas.length), ctx: "Pages that mention a search but don't link" }),
    ].filter(Boolean),
    cards: [
      dead.length && {
        t: "Broken addresses, in one place",
        id: "broken-addresses",
        lede: "Every address that's gone, from each check that found it, with its search clicks and links from other sites. Send each one to the closest live page with a 301.",
        body: `<div class="tablewrap"><table><thead><tr><th scope="col">Address</th><th scope="col">Where it shows</th><th scope="col" class="nw">Clicks</th><th scope="col" class="nw">Links in</th><th scope="col" class="nw">Code</th><th scope="col">Send it to</th></tr></thead><tbody>${dead
          .slice(0, 20)
          .map(
            d =>
              `<tr><td><code>${esc(notePath(d.url))}</code></td><td>${esc(d.where.join("; "))}</td><td class="nw">${d.clicks == null ? "" : num(d.clicks)}</td><td class="nw">${d.links == null ? "" : num(d.links)}</td><td class="nw">${esc(d.status)}</td><td class="nw">${d.to ? `<code>${esc(notePath(d.to))}</code>` : ""}</td></tr>`,
          )
          .join("")}</tbody></table></div>`,
        note: dead.length > 20 ? `And ${dead.length - 20} more in the findings.` : "",
        span: 6,
      },
      checks.length && {
        t: "Links from other sites",
        id: "links-checklist",
        body: `<p class="big">${checks.filter(c => c.ok).length}<small>of ${checks.length} checks met</small></p>${ticks(checks.map(c => ({ ok: c.ok, t: esc(c.t) })))}`,
        note: "Our own checklist, from the link data you connected. Google ignores spammy links on its own, so nothing here asks you to disavow any.",
        span: 3,
      },
      parts.linkstrength && {
        t: "Internal link strength",
        lede: "How much of the site's own linking reaches each page, 0 to 100. Our own measure, not Google's.",
        body: parts.linkstrength.body,
        span: 4,
        rows: 2,
      },
      weak.length && {
        t: "In search, but few links",
        body: mbars(
          weak.slice(0, 5).map(x => ({ l: `${code(x.u)} · ${plural(n(x.t, "clicks"), "click")}`, v: x.v, c: COL.r })),
          { max: 100, stack: true },
        ),
        note: "Link strength out of 100. People already find these in search, so they're worth a link.",
        span: 2,
      },
      scales.length && {
        t: "Authority",
        body: scales
          .map(
            x =>
              `${scales.length > 1 ? `<p class="cnote">${x.name}, 0 to ${x.max}${x.credit}</p>` : ""}${mbars(x.rows.slice(0, 4), { max: x.max })}`,
          )
          .join(""),
        note: scales.length > 1 ? "" : `${scales[0].name}, 0 to ${scales[0].max}${scales[0].credit}`,
        span: 2,
      },
      sites.length && {
        t: "Sites with the most links to you",
        body: mbars(
          sites
            .filter(x => fin(x.links))
            .sort((a, b) => b.links - a.links)
            .slice(0, 5)
            .map(x => ({ l: esc(x.domain), v: x.links })),
          { c: COL.t, wide: true },
        ),
        span: 3,
      },
      mix && {
        t: "Link text",
        body: split(
          [
            { l: "Your brand", v: mix.brand, s: pct(mix.brand), c: COL.g },
            { l: "Web address", v: mix.address, s: pct(mix.address), c: COL.lg },
            { l: "Generic", v: mix.generic, s: pct(mix.generic), c: COL.y },
            { l: "Other", v: mix.other, s: pct(mix.other), c: COL.n2 },
          ],
          "Link text",
        ),
        note: "A natural mix is mostly brand, address and topic words",
        span: 3,
      },
    ],
  };
}
