#!/usr/bin/env node
// @ts-check
// Search Console and GA4 data for the audit. Read-only, except submit-sitemap, which writes only with --yes.
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { isMain } from "./lib/is-main.mjs";
import { isHelp, parseArgs } from "./lib/args.mjs";
import { runMain, warnProxy } from "./lib/cli.mjs";
import { loginDir, privacyOf } from "./lib/settings-dir.mjs";
import { addTraffic, gscFindings } from "./gsc-import.mjs";
import { hasBrand, withSiteName } from "./links-import.mjs";
import { foundOn } from "./lib/findings.mjs";
import { FILE_EXT } from "./lib/html.mjs";
import { updatesIn } from "./google-updates.mjs";
import {
  SC,
  GA,
  SCOPES,
  endpointsFrom,
  Fail,
  Refused,
  fail,
  FORM,
  tokenFile,
  load,
  save,
  tokenRequest,
  serviceAccountToken,
  session,
  API_OFF,
  whoOf,
  explain,
} from "./google/session.mjs";
import {
  SC_API,
  anomaliesIn,
  anomalyNote,
  httpUrl,
  refused,
  pickProperty,
  bare,
  pagePath,
  slashKey,
  scSession,
  searchConsole,
  inProperty,
  periodOf,
  periodBefore,
  daysOf,
  readRows,
} from "./google/search-console.mjs";

// Re-exported for the tests.
export { Fail, anomaliesIn, pagePath, searchConsole };
// Read/write Search Console, asked for only by submit-sitemap --yes, never at connect.
const WM = "https://www.googleapis.com/auth/webmasters";
const has = (scope, x) => (scope || "").split(" ").includes(x); // not includes() on the string: WM is a prefix of SC
const ADMIN_API = {
  name: "Google Analytics Admin API",
  where: "Google Analytics → Admin → Property access management",
};
const DATA_API = { name: "Google Analytics Data API", where: ADMIN_API.where };
// Shares of queries, not of impressions, by average position; top10 includes top3.
export function positionShares(queries) {
  if (!queries.length) return null;
  const share = n => Math.round((1000 * n) / queries.length) / 1000,
    top10 = queries.filter(q => q.position <= 10).length;
  return {
    queries: queries.length,
    top3: share(queries.filter(q => q.position <= 3).length),
    top10: share(top10),
    beyond: share(queries.length - top10),
  };
}

export const challengeFor = verifier => createHash("sha256").update(verifier).digest("base64url");
export function pkce() {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: challengeFor(verifier) };
}

// ---------- the saved sign-in (google/session.mjs keeps it and makes the calls) ----------
const pendingFile = () => join(loginDir(), "pending-signin.txt");
const readJson = f => {
  let t;
  try {
    t = readFileSync(f, "utf8");
  } catch (e) {
    fail(`google: can't read ${f} (${e.code || e.message}).`);
  }
  try {
    return JSON.parse(t);
  } catch {
    fail(`google: ${f} isn't a JSON file from Google Cloud.`);
  }
};

// ---------- fetch ----------
// crawl, a parsed seo-crawl.json, lets URL Inspection sample key pages with no search traffic yet. inspect (paths or
// URLs) replaces the default sample. brand ("Acme|Acme Ltd", else the crawl's --brand) splits searches Google leaves
// unlabelled. updates (google-updates.mjs's googleUpdates) and crawlDates (YYYY-MM-DD) are lined up with a click drop.
/** @param {{ site?: string, days?: number | string, ga4Property?: string, crawl?: any, inspect?: string[], brand?: string, pageSize?: number, home?: string, endpoints?: any, updates?: any, crawlDates?: string[] }} [opts] */
export async function fetchGoogle({
  site,
  days = 90,
  ga4Property,
  crawl,
  inspect,
  brand,
  pageSize = 25000,
  home,
  endpoints,
  updates,
  crawlDates = [],
} = {}) {
  const origin = httpUrl(site, "--site must be the site's address", "https://www.example.com");
  days = daysOf(days, "google");
  const { g, scope, who } = scSession({ home, endpoints }),
    { E } = g,
    notes = [];
  // A failed section becomes a note. A fatal one stops the pull, except on 429: a used-up quota is still only a note.
  const attempt = async (what, api, fn, fatal = false) => {
    try {
      return await fn();
    } catch (e) {
      const msg = explain(e, what, api, who);
      if (fatal && e.status !== 429) throw refused(e, msg);
      notes.push(msg);
    }
  };

  // Search Console's last 2-3 days are provisional, so periodOf ends the period 3 days ago.
  const { startDate, endDate } = periodOf(days),
    period = `Last ${days} days, ${startDate} to ${endDate}`;

  const prop = await pickProperty(g, origin, who),
    h = origin.hostname;
  const scBase = `${E.searchConsole}/sites/${encodeURIComponent(prop)}`;

  // www and apex count as one host; other subdomains of a domain property are left out. A row whose path differs from a
  // crawled page's only by the trailing slash is filed under the crawled path, so the report finds its numbers.
  const crawled = new Set(
    (crawl?.pages || [])
      .map(p => {
        try {
          const x = new URL(p.url);
          return x.pathname + x.search;
        } catch {
          return null;
        }
      })
      .filter(Boolean),
  );
  const bySlash = new Map([...crawled].map(p => [slashKey(p), p]));
  const pathOf = u => {
    const p = pagePath(u, h);
    return p && !crawled.has(p) ? (bySlash.get(slashKey(p)) ?? p) : p;
  };
  const sa = body =>
    g.call(`${scBase}/searchAnalytics/query`, { startDate, endDate, type: "web", dimensions: [], ...body });
  const rowsFor = (dimensions, dates) => readRows(sa, dimensions, dates, pageSize, notes);
  // Each GA4 report's metadata is kept for analyticsQuality's notes.
  const gaReports = [],
    runReport = async (gaProp, what, body) => {
      const rep = await g.call(`${E.analyticsData}/properties/${gaProp}:runReport`, body);
      gaReports.push({ what, meta: rep?.metadata || {} });
      return rep;
    };
  // Shared by the sections below. They run in order, and later ones read what earlier ones returned.
  const c = { g, E, who, notes, attempt, origin, h, prop, scBase, startDate, endDate, pathOf, sa, rowsFor, runReport };

  const { traffic, urls, pageQueries, queries, pagesRead, pagesCut, queriesRead } = await readPerformance(c);
  const siteTotals = await readSiteTotals(c, queries, queriesRead);
  const { startDate: prevStart, endDate: prevEnd } = periodBefore(days);
  const trafficChange = await readTrafficChange(c, days, traffic, pagesRead, prevStart, prevEnd);
  const dropStart = await readDropStart(c, days, prevStart, updates, crawlDates);
  const pagesWeekly = await readPagesWeekly(c);
  const { newQueries, lostQueries, before } = await readQueryChanges(c, days, queries, queriesRead, prevStart, prevEnd);
  const was = 2 * days + 2 <= 482 ? { startDate: prevStart, endDate: prevEnd } : null;
  const { searchTypes, typeChange } = await readSearchTypes(c, was, siteTotals?.clicks);
  const searchAppearance = await readAppearances(c);
  const { byDevice, byCountry, deviceChange, countryChange } = await readDeviceAndCountry(c, was);
  const names = withSiteName(brand ?? crawl?.options?.brand, h);
  const brandSplit = await readBrandSplit(c, days, prevStart, prevEnd, queries, queriesRead, names, before);
  const inspection = await inspectPages(c, crawl, inspect, traffic, urls, trafficChange?.drops);
  const sitemaps = await readSitemaps(c);
  const { analytics, gaProp, gaRead, gaCut } = await readAnalytics(c, scope, ga4Property);
  const analyticsDetail = await readAnalyticsDetail(c, gaProp, gaRead);
  const siteSearch = await readSiteSearch(c, gaProp, gaRead);
  const keyEventNames = await readKeyEvents(c, gaProp, gaRead);
  const missingVisits = pagesWithoutVisits(notes, traffic, analytics, gaRead, gaCut);
  notes.push(...analyticsQuality(gaReports));
  const findings = googleFindings(notes, inspection, sitemaps, traffic, pageQueries, urls, crawl, names, {
    pagesWeekly,
    site: origin.origin + "/",
  });
  const anomalies = anomalyNotes(notes, trafficChange, searchTypes, startDate, endDate, prevStart);

  return {
    source: "google",
    site: origin.origin,
    properties: { searchConsole: prop, analytics: gaProp },
    period,
    traffic,
    queries,
    positions: positionShares(queries),
    siteTotals,
    pageQueries,
    trafficChange,
    newQueries,
    lostQueries,
    searchTypes,
    searchAppearance,
    neverShown: pagesNeverShown(crawl, traffic, pagesRead, pagesCut),
    dropStart,
    byDevice,
    byCountry,
    changeBy: was && {
      from: prevStart,
      to: prevEnd,
      device: deviceChange,
      country: countryChange,
      searchType: typeChange,
    },
    brandSplit,
    inspection,
    sitemaps,
    analytics,
    analyticsDetail,
    siteSearch,
    keyEventNames,
    missingVisits,
    anomalies,
    findings,
    notes,
  };
}
const metrics = r => ({
  clicks: r.clicks,
  impressions: r.impressions,
  ctr: Math.round(r.ctr * 10000) / 10000,
  position: Math.round(r.position * 10) / 10,
});
const ci = r => ({ clicks: r.clicks, impressions: r.impressions });
const total = (m, k) => Object.values(m).reduce((s, x) => s + x[k], 0);

// Fatal on failure: without these there's nothing to report.
async function readPerformance({ attempt, prop, rowsFor, pathOf }) {
  const traffic = {},
    urls = {},
    pageQueries = {},
    pq = {};
  let queries = [],
    pagesRead = false,
    pagesCut = false,
    queriesRead = false;
  await attempt(
    `${prop} in Search Console`,
    SC_API,
    async () => {
      const pageRows = await rowsFor(["page"]);
      for (const r of pageRows) {
        const p = pathOf(r.keys[0]);
        if (p) {
          urls[p] ||= r.keys[0];
          addTraffic(traffic, p, metrics(r));
        }
      }
      pagesRead = true;
      pagesCut = pageRows.length >= 25000;
      queries = (await rowsFor(["query"])).map(r => ({ query: r.keys[0], ...metrics(r) }));
      queriesRead = true;
      for (const r of await rowsFor(["page", "query"])) {
        const p = pathOf(r.keys[0]);
        if (p) {
          urls[p] ||= r.keys[0];
          addTraffic((pq[p] ||= {}), r.keys[1], metrics(r));
        }
      }
      for (const [p, list] of Object.entries(pq))
        pageQueries[p] = Object.entries(list).map(([query, m]) => ({ query, ...m }));
    },
    true,
  );
  return { traffic, urls, pageQueries, queries, pagesRead, pagesCut, queriesRead };
}

// Indexable pages the crawl found in the sitemap with no Search Console row: no row means no impressions. Not when the
// rows stopped at 25,000, as the least-shown pages were left out.
function pagesNeverShown(crawl, traffic, pagesRead, pagesCut) {
  if (!pagesRead || pagesCut || !crawl?.pages?.length) return null;
  const pathOnly = u => {
    try {
      const x = new URL(u);
      return { path: x.pathname + x.search, pathname: x.pathname };
    } catch {
      return null;
    }
  };
  const listed = crawl.pages.filter(p => {
    const at = pathOnly(p.url);
    return (
      at &&
      p.status === 200 &&
      p.inSitemap &&
      !p.noindex &&
      (!p.canonical || pathOnly(p.canonical)?.pathname === at.pathname)
    );
  });
  return {
    sitemapPages: listed.length,
    pages: listed
      .map(p => ({ path: pathOnly(p.url).path, linksIn: p.linksIn || 0 }))
      .filter(p => !traffic[p.path])
      .sort((a, b) => a.linksIn - b.linksIn || a.path.localeCompare(b.path))
      .slice(0, 100),
  };
}

// A query with no dimensions gives the totals Search Console's chart shows, including the clicks of anonymized queries
// that query rows leave out. `complete` is null when the queries weren't read.
// https://developers.google.com/search/blog/2022/10/performance-data-deep-dive
async function readSiteTotals({ attempt, prop, sa }, queries, queriesRead) {
  let siteTotals = null;
  await attempt(`the site totals for ${prop} in Search Console`, SC_API, async () => {
    const t = (await sa({})).rows?.[0];
    if (!t) return;
    const queryClicks = queries.reduce((s, q) => s + q.clicks, 0);
    siteTotals = { ...metrics(t), queryClicks, complete: queriesRead ? queryClicks >= t.clicks : null };
  });
  return siteTotals;
}

// A drop is at least 20 clicks and 30% lost: below 20 a small page's weekly swing looks like a drop, and a big page
// loses 20 to noise.
const dropped = (before, after) => before - after >= 20 && after <= before * 0.7;
async function readTrafficChange(
  { attempt, notes, prop, startDate, endDate, rowsFor, pathOf },
  days,
  traffic,
  pagesRead,
  prevStart,
  prevEnd,
) {
  let trafficChange = null;
  if (2 * days + 2 > 482)
    notes.push(
      "Search Console keeps 16 months of data, so a period longer than 240 days has no full period before it to compare with; the change in search clicks and the new searches were left out.",
    );
  // Without this period's pages every page would look like a drop to 0.
  else if (!pagesRead)
    notes.push(
      "This period's pages couldn't be read from Search Console, so the change in search clicks from the period before was left out.",
    );
  else
    await attempt(`${prop} in Search Console for the period before`, SC_API, async () => {
      const before = {};
      for (const r of await rowsFor(["page"], { startDate: prevStart, endDate: prevEnd })) {
        const p = pathOf(r.keys[0]);
        if (p) addTraffic(before, p, metrics(r));
      }
      const drops = Object.entries(before)
        .map(([path, b]) => ({
          path,
          before: b.clicks,
          after: traffic[path]?.clicks || 0,
          reason: dropReason(b, traffic[path]),
        }))
        .filter(d => dropped(d.before, d.after))
        .sort((a, b) => b.before - b.after - (a.before - a.after))
        .slice(0, 10);
      trafficChange = {
        previous: {
          from: prevStart,
          to: prevEnd,
          clicks: total(before, "clicks"),
          impressions: total(before, "impressions"),
        },
        current: {
          from: startDate,
          to: endDate,
          clicks: total(traffic, "clicks"),
          impressions: total(traffic, "impressions"),
        },
        drops,
      };
    });
  return trafficChange;
}

// The day clicks dropped: the split of the daily series into the two most different day-weighted averages (mean-shift
// test). Local rules: kept when the days after lost 20 clicks and 30%, as for pages, and the last 7 days stay that low.
const MIN_BEFORE = 14,
  MIN_AFTER = 7,
  NEAR = 3;
/** @param {{ date: string, clicks: number }[]} days */
export function dropStartOf(days) {
  const n = days.length,
    sum = [0];
  if (n < MIN_BEFORE + MIN_AFTER) return null;
  for (const d of days) sum.push(sum[sum.length - 1] + d.clicks);
  let best = null;
  for (let i = MIN_BEFORE; i <= n - MIN_AFTER; i++) {
    const mb = sum[i] / i,
      ma = (sum[n] - sum[i]) / (n - i),
      score = (mb - ma) * Math.sqrt((i * (n - i)) / n);
    if (score > 0 && (!best || score > best.score)) best = { i, mb, ma, score };
  }
  if (!best) return null;
  const { i, mb, ma } = best,
    lastWeek = (sum[n] - sum[n - MIN_AFTER]) / MIN_AFTER;
  if (!dropped(mb * (n - i), ma * (n - i)) || lastWeek > 0.7 * mb) return null;
  const r = x => Math.round(x * 10) / 10;
  return {
    date: days[i].date,
    before: { from: days[0].date, to: days[i - 1].date, perDay: r(mb) },
    after: { from: days[i].date, to: days[n - 1].date, perDay: r(ma) },
  };
}
const shiftDay = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
/**
 * Why a page's clicks fell, from its rows before and after ({ clicks, impressions, position }). Google's guide reads a
 * large position fall as ranking, fewer impressions as less demand, and steady impressions clicked less as how the
 * result looks (title, snippet) or rich results around it. 3 places and 30% are local lines.
 * https://developers.google.com/search/docs/monitor-debug/debugging-search-traffic-drops
 * @param {any} b @param {any} a
 */
export function dropReason(b, a) {
  if (!a?.impressions) return "gone from the results";
  if (b.position && a.position && a.position - b.position >= 3) return `position ${b.position} → ${a.position}`;
  const fmt = x => Math.round(x).toLocaleString("en-US"),
    rate = r => `${Math.round((1000 * r.clicks) / r.impressions) / 10}%`;
  if (a.impressions <= 0.7 * b.impressions)
    return `impressions ${fmt(b.impressions)} → ${fmt(a.impressions)}: fewer searches`;
  return `impressions held, click rate ${rate(b)} → ${rate(a)}: the snippet or the results around it`;
}
/**
 * What happened within 3 days of a date: Google's ranking updates (google-updates.mjs's googleUpdates), Google's data
 * anomalies for web search, and crawls of the site (YYYY-MM-DD).
 * https://developers.google.com/search/docs/monitor-debug/debugging-search-traffic-drops
 * @param {string} date @param {any} updates @param {string[]} crawlDates
 */
export function dropNear(date, updates, crawlDates = []) {
  const from = shiftDay(date, -NEAR),
    to = shiftDay(date, NEAR);
  return [
    ...updatesIn(updates, from, to).updates.map(u => ({
      kind: "update",
      from: u.start,
      to: u.end ?? null,
      what: u.name,
      url: u.url ?? null,
    })),
    ...anomaliesIn(from, to).map(a => ({ kind: "anomaly", from: a.from, to: a.to, what: a.what, url: a.url })),
    ...[...new Set(crawlDates)]
      .filter(d => d >= from && d <= to)
      .sort()
      .map(d => ({ kind: "crawl", from: d, to: d, what: "a crawl of this site", url: null })),
  ];
}
// Pages with impressions in the last full week and the week before: a site-wide noindex or robots.txt block shows here
// before clicks fall.
async function readPagesWeekly({ attempt, rowsFor, endDate }) {
  let weeks = null;
  await attempt("the pages with impressions in the last two weeks in Search Console", SC_API, async () => {
    const count = async (from, to) =>
      (await rowsFor(["page"], { startDate: from, endDate: to })).filter(r => Number(r.impressions) > 0).length;
    weeks = {
      before: await count(shiftDay(endDate, -13), shiftDay(endDate, -7)),
      now: await count(shiftDay(endDate, -6), endDate),
    };
  });
  return weeks;
}
// Days with no row had no impressions, so they count as 0 clicks.
// https://developers.google.com/webmaster-tools/v1/searchanalytics/query
async function readDropStart({ attempt, notes, sa, startDate, endDate }, days, prevStart, updates, crawlDates) {
  let dropStart = null;
  await attempt("the daily Google Search clicks in Search Console", SC_API, async () => {
    const from = 2 * days + 2 <= 482 ? prevStart : startDate,
      got = new Map(
        ((await sa({ startDate: from, endDate, dimensions: ["date"], rowLimit: 25000 })).rows || []).map(r => [
          r.keys?.[0],
          Number(r.clicks) || 0,
        ]),
      ),
      series = [];
    for (let d = from; d <= endDate; d = shiftDay(d, 1)) series.push({ date: d, clicks: got.get(d) || 0 });
    const drop = dropStartOf(series);
    if (!drop) return;
    const near = dropNear(drop.date, updates, crawlDates),
      updatesChecked = updatesIn(updates, shiftDay(drop.date, -NEAR), shiftDay(drop.date, NEAR)).covered;
    dropStart = { ...drop, near, updatesChecked };
    notes.push(
      `Google Search clicks dropped from about ${drop.before.perDay} a day to about ${drop.after.perDay} a day, starting around ${drop.date} (where the daily clicks split into the two most different averages; our own rule). ${near.length ? `Within 3 days of it: ${near.map(x => `${x.kind === "anomaly" ? "Google's data anomaly: " : ""}${x.what} (${x.to === x.from ? x.from : `${x.from} to ${x.to ?? "still rolling out"}`})`).join("; ")}.` : "Nothing we know of happened within 3 days of it."}${updatesChecked ? "" : ` Google's ranking updates weren't compared: run node google-updates.mjs --from ${shiftDay(drop.date, -30)} --yes beside google.json, then fetch again.`} This is timing, not cause.`,
    );
  });
  return dropStart;
}

// Queries with no row in the other period. Rows stop at 25,000 and leave out anonymized queries, so a listed search
// may have had a few impressions there.
// https://developers.google.com/webmaster-tools/v1/searchanalytics/query
async function readQueryChanges({ attempt, notes, prop, rowsFor }, days, queries, queriesRead, prevStart, prevEnd) {
  let newQueries = null,
    lostQueries = null,
    before = null;
  if (2 * days + 2 <= 482 && queriesRead)
    await attempt(`the searches for ${prop} in Search Console for the period before`, SC_API, async () => {
      before = await rowsFor(["query"], { startDate: prevStart, endDate: prevEnd });
      const had = new Set(before.map(r => r.keys[0])),
        has = new Set(queries.map(q => q.query));
      newQueries = queries
        .filter(q => q.impressions > 0 && !had.has(q.query))
        .sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks)
        .slice(0, 50);
      lostQueries = before
        .filter(r => r.impressions > 0 && !has.has(r.keys[0]))
        .map(r => ({ query: r.keys[0], ...metrics(r) }))
        .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions)
        .slice(0, 50);
      if (before.length >= 25000 && newQueries.length)
        notes.push(
          "Only the period before's top 25,000 searches could be read, so some of the new searches may have been searched then too.",
        );
      if (queries.length >= 25000 && lostQueries.length)
        notes.push(
          "Only this period's top 25,000 searches could be read, so some of the searches that stopped may still show the site now and then.",
        );
    });
  return { newQueries, lostQueries, before };
}

// Clicks per key in this period and the one before, from [key, clicks] lists, the 10 that changed most first.
const changeOf = (now, was) => {
  const m = new Map(now.map(([key, after]) => [key, { key, before: 0, after }]));
  for (const [key, before] of was) (m.get(key) || m.set(key, { key, before: 0, after: 0 }).get(key)).before = before;
  return [...m.values()]
    .filter(x => x.before || x.after)
    .sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before) || b.before - a.before)
    .slice(0, 10);
};
const clicksOf = rows => rows.map(r => [r.keys[0], r.clicks]);

// Only the page dimension, which every type allows: Discover and Google News have no queries. Totals are the
// property's, other subdomains included. was: the period before's dates, to compare each type's clicks with, and
// webClicks this period's web search clicks (readSiteTotals), when read.
// https://developers.google.com/search/docs/monitor-debug/debugging-search-traffic-drops
async function readSearchTypes({ attempt, sa, pathOf }, was, webClicks) {
  const searchTypes = {},
    now = [],
    then = [];
  let typeChange = null;
  // webMultimodal is Google Lens, Circle to Search and image uploads.
  await attempt("the image, video, news, Discover and Lens results in Search Console", SC_API, async () => {
    const clicks = async (type, dates = {}) => (await sa({ type, ...dates })).rows?.[0]?.clicks || 0;
    if (was && webClicks !== undefined) {
      now.push(["web", webClicks]);
      then.push(["web", await clicks("web", was)]);
    }
    for (const type of ["image", "video", "news", "googleNews", "discover", "webMultimodal"]) {
      const t = (await sa({ type })).rows?.[0];
      if (was) {
        now.push([type, t?.clicks || 0]);
        then.push([type, await clicks(type, was)]);
      }
      if (!t?.impressions) continue;
      const pages = {};
      for (const r of (await sa({ type, dimensions: ["page"], rowLimit: 10 })).rows || []) {
        const p = pathOf(r.keys[0]);
        if (p)
          pages[p] = {
            clicks: (pages[p]?.clicks || 0) + r.clicks,
            impressions: (pages[p]?.impressions || 0) + r.impressions,
          };
      }
      searchTypes[type] = { ...ci(t), pages };
    }
    if (was) typeChange = changeOf(now, then);
  });
  return { searchTypes, typeChange };
}

// searchAppearance can't share a request with another dimension, so the types come first, then each one's pages by a
// filter. Top 10 types by clicks (local cap); web search only, other subdomains' pages left out.
// https://developers.google.com/webmaster-tools/v1/how-tos/all-your-data#search-appearance-data
async function readAppearances({ attempt, sa, pathOf }) {
  const searchAppearance = {};
  await attempt("the rich results (search appearance) in Search Console", SC_API, async () => {
    const types = ((await sa({ dimensions: ["searchAppearance"] })).rows || [])
      .filter(r => typeof r.keys?.[0] === "string" && r.impressions > 0)
      .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions)
      .slice(0, 10);
    for (const t of types) {
      const pages = {},
        filters = [{ dimension: "searchAppearance", operator: "equals", expression: t.keys[0] }];
      for (const r of (await sa({ dimensions: ["page"], dimensionFilterGroups: [{ filters }], rowLimit: 10 })).rows ||
        []) {
        const p = pathOf(r.keys[0]);
        if (p)
          pages[p] = {
            clicks: (pages[p]?.clicks || 0) + r.clicks,
            impressions: (pages[p]?.impressions || 0) + r.impressions,
          };
      }
      searchAppearance[t.keys[0]] = { ...ci(t), pages };
    }
  });
  return searchAppearance;
}

// Country keys are ISO 3166 alpha-3, lower case. was: the period before's dates, to compare the clicks with.
async function readDeviceAndCountry({ attempt, sa }, was) {
  const byDevice = {},
    byCountry = {};
  let deviceChange = null,
    countryChange = null;
  await attempt("search by device and country in Search Console", SC_API, async () => {
    const rows = async (d, dates = {}) => (await sa({ ...dates, dimensions: [d] })).rows || [];
    const devices = await rows("device"),
      countries = await rows("country");
    for (const r of devices) byDevice[r.keys[0]] = ci(r);
    for (const r of [...countries].sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, 10))
      byCountry[r.keys[0]] = ci(r);
    if (!was) return;
    deviceChange = changeOf(clicksOf(devices), clicksOf(await rows("device", was)));
    countryChange = changeOf(clicksOf(countries), clicksOf(await rows("country", was)));
  });
  return { byDevice, byCountry, deviceChange, countryChange };
}

// brandedClassification has data from 21 Feb 2026, only for top-level properties with enough searches; others get no
// rows. It can't be combined with a query filter.
// https://developers.google.com/search/blog/2026/11/search-analytics-api-update
// The period before is compared only when fully labelled, so a non-brand fall hidden by brand growth is noted.
// Without the label, query rows are split by the brand names plus the site's own name, which misses anonymized queries.
// before: the period before's query rows, when readQueryChanges has them.
const BRAND_FROM = "2026-02-21";
async function readBrandSplit(
  { attempt, notes, sa, rowsFor },
  days,
  prevStart,
  prevEnd,
  queries,
  queriesRead,
  names,
  before,
) {
  let brandSplit = null;
  await attempt("the brand and non-brand split in Search Console", SC_API, async () => {
    const split = async (dates = {}) => {
      const rows = (await sa({ ...dates, dimensions: ["brandedClassification"] })).rows || [],
        side = k => rows.find(r => r.keys?.[0] === k);
      return side("BRANDED") || side("NON_BRANDED")
        ? {
            branded: ci(side("BRANDED") || { clicks: 0, impressions: 0 }),
            nonBranded: ci(side("NON_BRANDED") || { clicks: 0, impressions: 0 }),
          }
        : null;
    };
    const byNames = list => {
      const s = { branded: { clicks: 0, impressions: 0 }, nonBranded: { clicks: 0, impressions: 0 } };
      for (const q of list) {
        const side = s[hasBrand(q.query, names) ? "branded" : "nonBranded"];
        side.clicks += q.clicks;
        side.impressions += q.impressions;
      }
      return s;
    };
    const ineligible =
      "Search Console labels brand searches only for top-level properties with enough searches (data from 21 Feb 2026), and this property isn't eligible";
    let was;
    brandSplit = await split();
    if (brandSplit) {
      if (2 * days + 2 > 482) return; // no full period before: readTrafficChange's note says so
      if (prevStart < BRAND_FROM)
        return void notes.push(
          `Search Console labels brand searches from 21 Feb 2026, and the period before starts on ${prevStart}, so the brand and non-brand split isn't compared with the period before.`,
        );
      was = await split({ startDate: prevStart, endDate: prevEnd });
    } else {
      if (!queriesRead) return void notes.push(`${ineligible}, so there's no brand and non-brand split.`);
      brandSplit = { names: names.split("|"), ...byNames(queries) };
      notes.push(
        `${ineligible}, so the brand split uses your brand names instead (${brandSplit.names.join(", ")}; pass more with --brand): SEO Supervisor's own split, not Google's label. It counts only the searches Search Console lists, so the two sides don't add up to the site's total.`,
      );
      if (2 * days + 2 > 482) return;
      was = byNames(
        (before ?? (await rowsFor(["query"], { startDate: prevStart, endDate: prevEnd }))).map(r => ({
          query: r.keys[0],
          ...ci(r),
        })),
      );
    }
    if (!was) return;
    brandSplit.previous = { from: prevStart, to: prevEnd, ...was };
    const [b0, b1, n0, n1] = [
      was.branded.clicks,
      brandSplit.branded.clicks,
      was.nonBranded.clicks,
      brandSplit.nonBranded.clicks,
    ];
    if (dropped(n0, n1))
      notes.push(
        `Searches other than your brand fell from ${n0} to ${n1} clicks (-${Math.round(100 * (1 - n1 / n0))}%) compared with the period before (${prevStart} to ${prevEnd})${b1 > b0 ? `, while brand searches grew from ${b0} to ${b1}, so the site's total hides the fall` : ""}.`,
      );
  });
  return brandSplit;
}

/**
 * A not-indexed page's reason against the live crawl: "fix" (the site keeps it out, or contradicts itself), "check"
 * (Google's data may be older than the site, or it's Google's choice) or "expected", with one sentence why. live is
 * the crawl's record ({ status, noindex?, inSitemap?, linksIn?, redirected? }), or null. Local rules.
 * https://support.google.com/webmasters/answer/7440203
 * @param {any} i an inspection record @param {any} live @param {boolean} hadClicks
 */
export function indexLabel(i, live, hadClicks) {
  const s = String(i.coverageState || "").toLowerCase(),
    when = i.lastCrawlTime ? ` (last crawled ${String(i.lastCrawlTime).slice(0, 10)})` : "",
    up = live?.status === 200 && !live.redirected,
    inMap = !!live?.inSitemap || i.sitemap?.length > 0,
    links = live?.linksIn || 0,
    known = i.referringUrls?.length > 0;
  const r = (label, why) => ({ label, why });
  if (/noindex/.test(s) || /^BLOCKED_BY_(META_TAG|HTTP_HEADER)$/.test(i.indexingState || "")) {
    if (!live) return r("check", "The crawl didn't reach it, so whether it still says noindex wasn't checked.");
    if (live.noindex && inMap)
      return r(
        "fix",
        "It still says noindex, yet the sitemap lists it: remove the noindex, or take it out of the sitemap if it should stay hidden.",
      );
    if (live.noindex) return r("expected", "It says noindex on the live site too, so Google is doing what it asks.");
    if (up)
      return r(
        "check",
        `It no longer says noindex on the live site, so Google's data is older than the fix${when}: request indexing in URL Inspection.`,
      );
  } else if (/robots\.txt/.test(s) || i.robotsTxtState === "DISALLOWED")
    return inMap
      ? r("fix", "robots.txt blocks a page the sitemap lists: allow it, or take it out of the sitemap.")
      : r("expected", "robots.txt blocks it, which is usually on purpose. Make sure it's meant to stay out of Search.");
  else if (!/soft 404/.test(s) && (/not found|\b404\b|\b410\b/.test(s) || i.pageFetchState === "NOT_FOUND")) {
    if (up)
      return r(
        "check",
        `It answers 200 on the live site now, so Google's data is older${when}: request indexing if it should rank.`,
      );
    const pointers = [
      inMap && "the sitemap lists it",
      links && `${links} of the site's pages link to it`,
      known && "Google knows pages that link to it",
    ].filter(Boolean);
    if (pointers.length)
      return r(
        "fix",
        `Google got a 404, yet ${pointers.join(" and ")}: redirect it to the closest live page, or fix those links.`,
      );
    return hadClicks
      ? r(
          "check",
          "Google got a 404 and nothing points to it any more, but it had clicks from Google Search: if its content moved, redirect it to the new page; if it's gone for good, it can stay a 404.",
        )
      : r(
          "expected",
          "Google got a 404, and neither the sitemap, the site's own links nor the linking pages Google knows point to it, so it can stay gone.",
        );
  } else if (/soft 404/.test(s))
    return r(
      "fix",
      "Google reads it as an empty or error page: give it real content, or return a real 404 if it's gone.",
    );
  else if (/server error|redirect error|blocked due to|4xx/.test(s)) {
    if (up)
      return r(
        "check",
        `It loads on the live site now, so Google may have met a passing error${when}: request indexing, and check the server's logs if it comes back.`,
      );
    return r(
      "fix",
      /redirect error/.test(s)
        ? "Its redirect is broken (a loop, too long a chain or an empty address): send it straight to a live page."
        : /server error/.test(s)
          ? "The server answered with an error: fix it so the page loads."
          : "The server refused Googlebot: let the page load without a login or a block.",
    );
  } else if (/page with redirect/.test(s))
    return up
      ? r(
          "check",
          `It doesn't redirect on the live site now, so Google's data is older${when}: request indexing if it should rank.`,
        )
      : r("expected", "It redirects, so Google indexes the page it points to instead.");
  else if (/alternate page with proper canonical/.test(s))
    return r("expected", "It names another page as its canonical, and Google follows that.");
  else if (/duplicate/.test(s))
    return r(
      "check",
      `Google treats it as a copy of ${i.googleCanonical || "another page"}: make the canonical tag, links and sitemap agree, or make the pages clearly different.`,
    );
  else if (/currently not indexed/.test(s))
    return inMap || links || known || hadClicks
      ? r(
          "fix",
          "Google found it but left it out, though the site wants it found (it's in the sitemap, linked or has had clicks): make it clearly more useful than similar pages, and link to it from related pages.",
        )
      : r(
          "check",
          "Google found it but left it out, which is common for pages it sees little value in: link to it from related pages if it matters.",
        );
  else if (/unknown to google/.test(s))
    return r(
      "check",
      "Google hasn't found it yet. If it's live, link to it from related pages, list it in the sitemap and request indexing.",
    );
  return r(
    "check",
    `Google gives the reason "${i.coverageState || "none"}", and the live site ${!live ? "wasn't reached by the crawl" : live.redirected ? "redirects it" : `answers ${live.status}`}: open it in URL Inspection to see more.`,
  );
}

// Google allows 2,000 inspections a day per property and 600 a minute; 200 stays under the minute's limit and leaves
// most of the day's.
// https://developers.google.com/webmaster-tools/limits
const INSPECT_MAX = 200;
// Default sample: pages that lost clicks since the period before, the home page, up to 10 crawled pages (shallowest,
// most linked), then top pages by clicks, 20 in all. The crawl may be of a local build, so only its paths are used.
async function inspectPages({ g, E, who, notes, origin, prop }, crawl, inspect, traffic, urls, drops = []) {
  const pathOnly = u => {
    try {
      const x = new URL(u);
      return x.pathname + x.search;
    } catch {
      return null;
    }
  };
  const crawled = (crawl?.pages || [])
    .filter(p => p.status === 200 && !p.noindex)
    .sort((a, b) => (a.depth ?? 99) - (b.depth ?? 99) || (b.linksIn || 0) - (a.linksIn || 0))
    .map(p => pathOnly(p.url))
    .filter(Boolean);
  const top = Object.entries(traffic)
    .sort((a, b) => b[1].clicks - a[1].clicks || b[1].impressions - a[1].impressions)
    .map(([p]) => p);
  const lost = drops.map(d => d.path);
  let picked = [...new Set([...lost, "/", ...crawled.slice(0, 10), ...top])]
    .slice(0, 20)
    .map(p => urls[p] || new URL(p, origin).href);
  // The live view of each crawled path: its page, else the error or redirect the crawl met there.
  const live = new Map(),
    put = (u, v) => {
      const k = pathOnly(u);
      if (k && !live.has(slashKey(k))) live.set(slashKey(k), v);
    };
  for (const p of crawl?.pages || [])
    put(p.url, { status: p.status, noindex: !!p.noindex, inSitemap: !!p.inSitemap, linksIn: p.linksIn || 0 });
  for (const e of crawl?.errors || []) put(e.url, { status: e.status });
  for (const x of crawl?.redirects || []) put(x.from, { status: x.status, redirected: true });
  const hadClicks = new Set([...lost, ...top.filter(p => traffic[p].clicks > 0)].map(slashKey));
  // Only a crawl of the live site can say whether Google's reason still holds; for a local or staging crawl each
  // not-indexed page stays a finding.
  const crawledHost = crawl?.startUrl ? new URL(crawl.startUrl).host : null,
    liveCrawl = !crawledHost || bare(new URL(crawl.startUrl).hostname) === bare(origin.hostname),
    unjudged = {
      label: "fix",
      why: `The crawl is of ${crawledHost}, not the live site, so Google's reason wasn't checked against the site.`,
    };
  if (inspect?.length) {
    const on = [],
      off = [];
    for (const u of inspect) {
      let x;
      try {
        x = new URL(u, origin);
      } catch {}
      (x && /^https?:$/.test(x.protocol) && inProperty(prop, x) ? on : off).push(x?.href || u);
    }
    picked = [...new Set(on)];
    if (off.length)
      notes.push(
        `${off.length} of the pages to inspect aren't in the Search Console property ${prop}, so they were skipped: ${off.slice(0, 10).join(", ")}.`,
      );
    if (picked.length > INSPECT_MAX)
      notes.push(
        `URL Inspection checked the first ${INSPECT_MAX} of ${picked.length} pages you listed. Google allows 2,000 a day per property (600 a minute), so run fetch again later with the rest.`,
      );
  }
  const inspection = [];
  const issues = (d, severity) => [
    ...new Set(
      (d.items || [])
        .flatMap(i => i.issues || [])
        .filter(i => i.severity === severity)
        .map(i => i.issueMessage),
    ),
  ];
  // Each page on its own, so one error loses only that page. A usage limit (429), a lost connection or a refused
  // sign-in would fail every page after it, so those stop the run and keep what was read.
  const toInspect = picked.slice(0, INSPECT_MAX),
    failed = [];
  for (const url of toInspect) {
    let r;
    try {
      r =
        (await g.call(`${E.inspection}/urlInspection/index:inspect`, { inspectionUrl: url, siteUrl: prop }))
          .inspectionResult || {};
    } catch (e) {
      if (e.status === 429 || e instanceof Fail || e instanceof Refused) {
        notes.push(
          `${explain(e, "URL Inspection in Search Console", SC_API, who)} URL Inspection stopped after ${inspection.length + failed.length} of ${toInspect.length} pages; the ones it read are kept.`,
        );
        break;
      }
      failed.push(
        `${url} (Google answered ${e.status || "with an error"}${/^HTTP \d+$/.test(e.message) ? "" : `: ${e.message}`})`,
      );
      continue;
    }
    const x = r.indexStatusResult || {},
      rr = r.richResultsResult;
    // referringUrls link to the URL directly or not; sitemap lists the sitemaps Google knows hold it. 10 of each kept.
    // https://developers.google.com/webmaster-tools/v1/urlInspection.index/UrlInspectionResult
    const rec = {
      url,
      verdict: x.verdict ?? null,
      coverageState: x.coverageState ?? null,
      indexingState: x.indexingState ?? null,
      robotsTxtState: x.robotsTxtState ?? null,
      pageFetchState: x.pageFetchState ?? null,
      googleCanonical: x.googleCanonical ?? null,
      userCanonical: x.userCanonical ?? null,
      lastCrawlTime: x.lastCrawlTime ?? null,
      crawledAs: x.crawledAs ?? null,
      referringUrls: Array.isArray(x.referringUrls) ? x.referringUrls.slice(0, 10) : [],
      sitemap: Array.isArray(x.sitemap) ? x.sitemap.slice(0, 10) : [],
    };
    const path = slashKey(pathOnly(url) || ""),
      out = rec.verdict === "FAIL" || rec.verdict === "NEUTRAL";
    // Google's pick, where it differs, already redirecting to the declared canonical on the live site: Google's data
    // is older than the fix. https://support.google.com/webmasters/answer/9012289
    const key = u => (u ? slashKey(pathOnly(u) || "") : null),
      fixed =
        liveCrawl &&
        rec.googleCanonical &&
        rec.userCanonical &&
        rec.googleCanonical !== rec.userCanonical &&
        (crawl?.redirects || []).some(
          x => key(x.from) === key(rec.googleCanonical) && key(x.to) === key(rec.userCanonical),
        );
    inspection.push({
      ...rec,
      ...(fixed ? { canonicalFixed: true } : {}),
      ...(!out
        ? { label: null, why: null }
        : liveCrawl
          ? indexLabel(rec, live.get(path) ?? null, hadClicks.has(path))
          : unjudged),
      link: r.inspectionResultLink ?? null,
      richResults: rr
        ? {
            verdict: rr.verdict ?? null,
            types: (rr.detectedItems || []).map(d => ({
              type: d.richResultType,
              items: (d.items || []).length,
              errors: issues(d, "ERROR"),
              warnings: issues(d, "WARNING"),
            })),
          }
        : null,
    });
  }
  if (failed.length)
    notes.push(
      `URL Inspection couldn't read ${failed.length} of ${toInspect.length} pages, so they're left out: ${failed.slice(0, 5).join(", ")}${failed.length > 5 ? ` and ${failed.length - 5} more` : ""}.`,
    );
  return inspection;
}

async function readSitemaps({ g, attempt, notes, prop, scBase }) {
  const sitemaps = [];
  await attempt("the sitemaps in Search Console", SC_API, async () => {
    for (const x of (await g.call(`${scBase}/sitemaps`)).sitemap || [])
      sitemaps.push({
        path: x.path,
        lastSubmitted: x.lastSubmitted ?? null,
        lastDownloaded: x.lastDownloaded ?? null,
        isPending: !!x.isPending,
        errors: Number(x.errors || 0),
        warnings: Number(x.warnings || 0),
      });
    if (!sitemaps.length)
      notes.push(
        `No sitemap is submitted in Search Console for ${prop}. Submit one under Indexing → Sitemaps so Google finds new and changed pages sooner.`,
      );
  });
  return sitemaps;
}

// GA4: --ga4-property, else the one property whose web stream is this site (even when it's the only one).
async function readAnalytics({ g, E, attempt, notes, h, startDate, endDate, runReport }, scope, ga4Property) {
  const analytics = {};
  let gaProp = ga4Property ? String(ga4Property).replace(/^properties\//, "") : null,
    gaRead = false,
    gaCut = false;
  if (!scope.includes(GA))
    notes.push(
      "Google Analytics wasn't included when you signed in, so there's no visit data. To add it, run node google.mjs connect again and leave the Google Analytics box ticked.",
    );
  else {
    if (!gaProp)
      await attempt("the Google Analytics property list", ADMIN_API, async () => {
        const props = (
          (await g.call(`${E.analyticsAdmin}/accountSummaries?pageSize=200`)).accountSummaries || []
        ).flatMap(a => (a.propertySummaries || []).map(p => ({ id: p.property.split("/")[1], name: p.displayName })));
        if (!props.length) {
          notes.push(
            "The connected account can't see any Google Analytics 4 property, so there's no visit data. Add it under " +
              ADMIN_API.where +
              ".",
          );
          return;
        }
        // Only the first 50 properties' web streams are checked; accounts with more pass --ga4-property.
        const hostOf = u => {
          try {
            return bare(new URL(/^https?:/.test(u) ? u : "https://" + u).hostname);
          } catch {
            return null;
          }
        };
        const matches = [],
          name = p => `${p.name} (${p.id})`;
        for (const p of props.slice(0, 50))
          if (
            ((await g.call(`${E.analyticsAdmin}/properties/${p.id}/dataStreams`)).dataStreams || []).some(
              d => hostOf(d.webStreamData?.defaultUri || "") === bare(h),
            )
          )
            matches.push(p);
        if (matches.length === 1) gaProp = matches[0].id;
        else if (props.length === 1)
          notes.push(
            `The only Google Analytics 4 property this account can see, ${name(props[0])}, has no web stream for ${h}, so its visits weren't used. If it is this site's property, run fetch again with --ga4-property ${props[0].id}.`,
          );
        else
          notes.push(
            `${matches.length ? "Several" : "None of the"} Google Analytics 4 properties ${matches.length ? "match" : "matches"} ${h}. Pick one with --ga4-property <id>: ${(matches.length ? matches : props).slice(0, 10).map(name).join(", ")}.`,
          );
      });
    // keyEvents counts the events the property marks as key events, from when each was marked.
    // https://developers.google.com/analytics/devguides/reporting/data/v1/api-schema
    if (gaProp)
      await attempt(`Google Analytics property ${gaProp}`, DATA_API, async () => {
        const rep = await runReport(gaProp, "the organic landing pages", {
          dateRanges: [{ startDate, endDate }],
          dimensions: [{ name: "landingPage" }],
          metrics: [{ name: "sessions" }, { name: "engagedSessions" }, { name: "keyEvents" }],
          dimensionFilter: {
            filter: {
              fieldName: "sessionDefaultChannelGroup",
              stringFilter: { matchType: "EXACT", value: "Organic Search" },
            },
          },
          limit: 25000,
        });
        for (const r of rep.rows || []) {
          const p = r.dimensionValues?.[0]?.value;
          if (p && p !== "(not set)")
            analytics[p] = {
              sessions: Number(r.metricValues[0].value),
              engaged: Number(r.metricValues[1].value),
              keyEvents: Number(r.metricValues[2]?.value) || 0,
            };
        }
        if (rep.rowCount > 25000)
          notes.push(`Google Analytics has ${rep.rowCount} organic landing pages; only the top 25,000 are included.`);
        gaCut = rep.rowCount > 25000 || rep.metadata?.dataLossFromOtherRow === true;
        gaRead = true;
      });
  }
  return { analytics, gaProp, gaRead, gaCut };
}

// AI assistants' addresses (and their subdomains), matched against GA4's session source as RE2 FULL_REGEXP.
const AI_SOURCES = `(.*\\.)?(${JSON.parse(readFileSync(new URL("./data/ai-referrers.json", import.meta.url), "utf8"))
  .map(h => h.replace(/\./g, "\\."))
  .join("|")})`;
const DETAIL = {
  "": "the organic totals",
  date: "the organic sessions by day",
  deviceCategory: "the organic sessions by device",
  country: "the organic sessions by country",
  sessionSource: "the AI Assistant channel",
};
// Runs only after the landing pages were read: a refusal or a used-up quota there would only repeat here.
async function readAnalyticsDetail({ attempt, startDate, endDate, runReport }, gaProp, gaRead) {
  let analyticsDetail = null;
  if (gaRead)
    await attempt(
      `Google Analytics property ${gaProp} (users, days, devices, countries and AI assistants)`,
      DATA_API,
      async () => {
        const rows = async (dimension, value = "Organic Search") =>
          (
            (
              await runReport(gaProp, DETAIL[dimension ?? ""], {
                dateRanges: [{ startDate, endDate }],
                ...(dimension ? { dimensions: [{ name: dimension }] } : {}),
                metrics: [{ name: "sessions" }, { name: "totalUsers" }],
                dimensionFilter: {
                  filter: { fieldName: "sessionDefaultChannelGroup", stringFilter: { matchType: "EXACT", value } },
                },
                limit: 1000,
              })
            ).rows || []
          ).map(r => [
            r.dimensionValues?.[0]?.value,
            Number(r.metricValues?.[0]?.value) || 0,
            Number(r.metricValues?.[1]?.value) || 0,
          ]);
        const byName = (list, n = list.length) =>
          Object.fromEntries(
            list
              .filter(([k, s]) => typeof k === "string" && k && k !== "(not set)" && s > 0)
              .sort((a, b) => b[1] - a[1])
              .slice(0, n)
              .map(([k, sessions, users]) => [k, { sessions, users }]),
          );
        const [[, sessions = 0, users = 0] = []] = await rows();
        const daily = Object.fromEntries(
          (await rows("date"))
            .filter(([d]) => /^\d{8}$/.test(d))
            .sort()
            .map(([d, s, u]) => [`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`, { sessions: s, users: u }]),
        );
        const byDevice = byName(await rows("deviceCategory")),
          byCountry = byName(await rows("country"), 10);
        // GA4's default channel group files ChatGPT, Gemini, Copilot and the like under "AI Assistant".
        // https://support.google.com/analytics/answer/9756891
        const ai = Object.entries(byName(await rows("sessionSource", "AI Assistant"), 10)).map(
          ([k, v]) => /** @type {const} */ ([k, { sessions: v.sessions }]),
        );
        // The channel takes only the referrers on Google's own AI list, so other assistants land in Referral or
        // Unassigned. Its own rows are skipped here, so no session counts twice.
        const outside = {};
        for (const r of (
          await runReport(gaProp, "the AI assistants in other channels", {
            dateRanges: [{ startDate, endDate }],
            dimensions: [{ name: "sessionSource" }, { name: "sessionDefaultChannelGroup" }],
            metrics: [{ name: "sessions" }],
            dimensionFilter: {
              filter: { fieldName: "sessionSource", stringFilter: { matchType: "FULL_REGEXP", value: AI_SOURCES } },
            },
            limit: 1000,
          })
        ).rows || []) {
          const [source, channel] = (r.dimensionValues || []).map(d => d?.value),
            n = Number(r.metricValues?.[0]?.value) || 0;
          if (!source || !channel || channel === "AI Assistant" || n <= 0) continue;
          const s = (outside[source] ||= { sessions: 0, channels: {} });
          s.sessions += n;
          s.channels[channel] = (s.channels[channel] || 0) + n;
        }
        const elsewhere = Object.entries(outside)
          .sort((a, b) => b[1].sessions - a[1].sessions)
          .slice(0, 10);
        analyticsDetail = {
          sessions,
          users,
          daily,
          byDevice,
          byCountry,
          aiAssistant: { sessions: ai.reduce((s, [, v]) => s + v.sessions, 0), bySource: Object.fromEntries(ai) },
          aiOutsideChannel: {
            sessions: elsewhere.reduce((s, [, v]) => s + v.sessions, 0),
            bySource: Object.fromEntries(elsewhere),
          },
        };
      },
    );
  return analyticsDetail;
}

// Enhanced measurement's site search sends view_search_results, its search_term filling searchTerm. Every visit counts,
// not only organic ones. null: not read.
// https://support.google.com/analytics/answer/9216061
async function readSiteSearch({ attempt, notes, startDate, endDate, runReport }, gaProp, gaRead) {
  let siteSearch = null;
  if (gaRead)
    await attempt(`the site-search terms in Google Analytics property ${gaProp}`, DATA_API, async () => {
      const rep = await runReport(gaProp, "the site-search terms", {
        dateRanges: [{ startDate, endDate }],
        dimensions: [{ name: "searchTerm" }],
        metrics: [{ name: "eventCount" }],
        dimensionFilter: {
          filter: { fieldName: "eventName", stringFilter: { matchType: "EXACT", value: "view_search_results" } },
        },
        orderBys: [{ metric: { metricName: "eventCount" }, desc: true }],
        limit: 200,
      });
      siteSearch = (rep.rows || [])
        .map(r => ({ term: r.dimensionValues?.[0]?.value, searches: Number(r.metricValues?.[0]?.value) || 0 }))
        .filter(t => typeof t.term === "string" && t.term.trim() && t.term !== "(not set)" && t.searches > 0)
        .sort((a, b) => b.searches - a.searches);
      if (!siteSearch.length)
        notes.push(
          "Google Analytics has no site-search terms for this period. The site may have no search box, Enhanced measurement's Site search may be off (Admin → Data streams → your web stream → Enhanced measurement), or the search box may use a query parameter it doesn't look for. An empty list doesn't mean visitors aren't looking for anything.",
        );
    });
  return siteSearch;
}

// The names of the events the property marks as key events; null: not read. The list takes the analytics.readonly
// scope connect asks for, and is empty when none are marked. The first 200 are enough to tell.
// https://developers.google.com/analytics/devguides/config/admin/v1/rest/v1beta/properties.keyEvents/list
// https://support.google.com/analytics/answer/13128484
async function readKeyEvents({ g, E, attempt, notes }, gaProp, gaRead) {
  let keyEventNames = null;
  if (gaRead)
    await attempt(`the key events of Google Analytics property ${gaProp}`, ADMIN_API, async () => {
      keyEventNames = (
        (await g.call(`${E.analyticsAdmin}/properties/${gaProp}/keyEvents?pageSize=200`)).keyEvents || []
      )
        .map(k => k?.eventName)
        .filter(n => typeof n === "string" && n);
      if (!keyEventNames.length)
        notes.push(
          `Google Analytics property ${gaProp} marks no key events, so every page's key events read 0 and the report can't put the pages that bring sales, sign-ups or calls first. Mark the actions that matter as key events under Admin → Data display → Events (Mark as key event). They count from the day they're marked.`,
        );
    });
  return keyEventNames;
}

// Pages with MISSING_CLICKS or more Search Console clicks and no organic landing in GA4, where the tag may be missing.
// Files are left out: Analytics may not measure non-HTML pages. GA4's landingPage has no query string, and either
// side may percent-encode the path. Not when GA4's landing pages were cut short or folded into "(other)".
// https://developers.google.com/search/docs/monitor-debug/google-analytics-search-console
const MISSING_CLICKS = 10; // local cut-off
function pagesWithoutVisits(notes, traffic, analytics, gaRead, gaCut) {
  if (!gaRead || gaCut) return null;
  const key = p => {
    const s = slashKey(p.split("?")[0]);
    try {
      return decodeURI(s);
    } catch {
      return s;
    }
  };
  const landed = new Set(Object.keys(analytics).map(key));
  const pages = Object.entries(traffic)
    .filter(([p, t]) => t.clicks >= MISSING_CLICKS && !FILE_EXT.test(p.split("?")[0]) && !landed.has(key(p)))
    .map(([path, t]) => ({ path, clicks: t.clicks }))
    .sort((a, b) => b.clicks - a.clicks || a.path.localeCompare(b.path));
  const listed = pages
    .slice(0, 10)
    .map(p => `${p.path} (${p.clicks} clicks)`)
    .join(", ");
  if (pages.length)
    notes.push(
      `${landed.size ? "" : "Google Analytics recorded no organic sessions in this period, while Search Console has clicks: the tag may be missing from the whole site, or the property may not be this site's. "}${pages.length} page(s) with ${MISSING_CLICKS} or more clicks from Google Search (our own line) had no organic sessions landing on them in Google Analytics: ${listed}${pages.length > 10 ? ` and ${pages.length - 10} more` : ""}. The Analytics tag may be missing on them. Visitors who turn down cookies, and Search Console counting clicks under Google's canonical URL while Analytics counts the address visited, also leave gaps, so check the tag on each page before acting.`,
    );
  return { minClicks: MISSING_CLICKS, count: pages.length, pages: pages.slice(0, 20) };
}

// One note per kind of gap GA4 flags in a report's metadata, naming the reports.
// https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/ResponseMetaData
function analyticsQuality(reports) {
  const which = (pick, label = r => r.what) => [...new Set(reports.filter(pick).map(label))].join(", ");
  // samplesReadCount and samplingSpaceSize are int64 strings, one pair per date range.
  const read = r => {
    const s = Array.isArray(r.meta.samplingMetadatas) ? r.meta.samplingMetadatas : [];
    const x = Math.min(
      ...s.map(m => Number(m?.samplesReadCount) / Number(m?.samplingSpaceSize)).filter(Number.isFinite),
    );
    return x < 1 ? x : null;
  };
  const cut = new Map();
  for (const r of reports)
    for (const t of Array.isArray(r.meta.dataTruncationReasons) ? r.meta.dataTruncationReasons : []) {
      const why =
        typeof t?.dataTruncationMessage === "string" && t.dataTruncationMessage.trim()
          ? t.dataTruncationMessage.trim()
          : `${t?.dataTruncationType || "no reason given"}${t?.dataTruncationDate ? `, data before ${t.dataTruncationDate}` : ""}`;
      cut.set(why, [...new Set([...(cut.get(why) || []), r.what])]);
    }
  const thresholded = which(r => r.meta.subjectToThresholding === true),
    other = which(r => r.meta.dataLossFromOtherRow === true),
    sampled = which(
      r => read(r) != null,
      r => `${r.what} (${Math.round(1000 * read(r)) / 10}% of the events)`,
    );
  return [
    thresholded &&
      `Google Analytics applied its privacy thresholds to ${thresholded}, so rows with too few users may be left out: small pages, countries or search terms can be missing. A report under thresholds can still be complete.`,
    other &&
      `Google Analytics folded the rarest rows of ${other} into one "(other)" row, as the property has too many different values for one report, so some pages or values are missing and their sessions count under "(other)".`,
    sampled && `Google Analytics sampled ${sampled}, so those numbers are estimates.`,
    ...[...cut].map(
      ([why, what]) => `Google Analytics cut short ${what.join(", ")}: ${why}${/[.!?]$/.test(why) ? "" : "."}`,
    ),
  ].filter(Boolean);
}

// ---------- findings ----------
// These stay in this file: lib/score.mjs knownChecks() reads check names from scripts/ and scripts/checks/ only.
function googleFindings(
  notes,
  inspection,
  sitemaps,
  traffic,
  pageQueries,
  urls,
  crawl,
  names,
  /** @type {{ pagesWeekly?: { before: number, now: number } | null, site?: string }} */ { pagesWeekly, site } = {},
) {
  const own = [];
  const finding = (check, rule, severity, category, title, why, fix, evidence) => {
    if (!evidence.length) return;
    own.push({
      check,
      rule,
      severity,
      category,
      title,
      what: foundOn(evidence.length, evidence[0]),
      why,
      fix,
      count: evidence.length,
      evidence,
      source: "search-console",
      status: "open",
    });
  };
  // Only pages labelled "fix" are findings; "check" and "expected" ones are notes (indexLabel).
  const labelled = label => inspection.filter(i => i.label === label),
    listed = list =>
      list
        .slice(0, 10)
        .map(i => `${i.url} (${i.coverageState || "no reason given"}): ${i.why}`)
        .join(" · ");
  if (labelled("check").length)
    notes.push(
      `URL Inspection, checked against the crawl (our own labels): ${labelled("check").length} page(s) Google left out of its index need a look: ${listed(labelled("check"))}`,
    );
  if (labelled("expected").length)
    notes.push(
      `URL Inspection, checked against the crawl (our own labels): ${labelled("expected").length} page(s) are out of Google's index as expected: ${listed(labelled("expected"))}`,
    );
  const notIndexed = labelled("fix").map(i => ({
    url: i.url,
    detail: `${i.coverageState}${i.lastCrawlTime ? `, last crawled ${i.lastCrawlTime.slice(0, 10)}` : ""}. ${i.why}`,
  }));
  finding(
    "gsc-not-indexed",
    "CRAWL-02",
    "high",
    "Crawling & indexing",
    `${notIndexed.length} key page(s) aren't in Google's index`,
    "Search Console's URL Inspection says Google hasn't indexed these pages, so they can't appear in search at all.",
    "Open each page in Search Console's URL Inspection to see the reason. Fix what it names (a noindex, a robots.txt block, a redirect, thin or duplicate content), link to the page from related pages, then click Request indexing.",
    notIndexed,
  );
  // 40% fewer pages with impressions, from 50 or more, week on week: a local line for an early warning.
  const w = pagesWeekly;
  finding(
    "search-pages-fell",
    "CRAWL-02",
    "high",
    "Crawling & indexing",
    "Far fewer pages showed in Google Search last week than the week before",
    "The number of the site's pages with any impressions in Google Search fell sharply from one week to the next. That's often the first sign of a change that keeps pages out of Google: a noindex or robots.txt block that shipped site-wide, a broken template, or pages that started answering errors. The 40% and 50-page lines are our own.",
    "Check what shipped in the last two weeks: the robots meta tags and X-Robots-Tag, robots.txt, canonicals and status codes on the pages that dropped out. Search Console's Page indexing report and URL Inspection show Google's view. If nothing changed on the site, compare with Google's Search Status Dashboard for an update.",
    w && site && w.before >= 50 && w.now <= 0.6 * w.before
      ? [
          {
            url: site,
            detail: `${w.before} → ${w.now} pages with impressions, the last full week against the one before`,
          },
        ]
      : [],
  );
  const canon = inspection
    .filter(i => i.googleCanonical && i.userCanonical && i.googleCanonical !== i.userCanonical)
    .map(i => ({
      url: i.url,
      detail: `Google chose ${i.googleCanonical}, the page declares ${i.userCanonical}${i.lastCrawlTime ? `; Google last crawled it on ${String(i.lastCrawlTime).slice(0, 10)}` : ""}${i.canonicalFixed ? `; Google's choice redirects to the declared canonical on the live site now, so request indexing in URL Inspection` : ""}`,
    }));
  finding(
    "gsc-canonical-differs",
    "URL-04",
    "medium",
    "URLs & canonicals",
    `${canon.length} page(s) where Google picked a different canonical than the page declares`,
    "Google ranks the URL it picked instead, so links and signals collect there and the declared page may not show.",
    "Make the canonical tag, internal links, the sitemap and redirects all point at the same URL. If the two pages are near-duplicates, make them clearly different or merge them.",
    canon,
  );
  const broken = sitemaps
    .filter(x => x.errors > 0)
    .map(x => ({
      url: x.path,
      detail: `${x.errors} errors, ${x.warnings} warnings${x.lastDownloaded ? `, last read ${x.lastDownloaded.slice(0, 10)}` : ""}`,
    }));
  finding(
    "gsc-sitemap-errors",
    "MAP-01",
    "medium",
    "Sitemaps & robots",
    `${broken.length} submitted sitemap(s) have errors in Search Console`,
    "Search Console couldn't read all of these sitemaps, so Google may miss new pages or keep old ones.",
    "Open Search Console → Indexing → Sitemaps and click each sitemap to see the error. Fix the file (valid XML, full URLs on this site, at most 50,000 URLs and 50 MB), then resubmit it.",
    broken,
  );
  // Warnings only make a rich result plainer; Google shows nothing for an item with an error.
  const rich = inspection.flatMap(i =>
    (i.richResults?.types || [])
      .filter(t => t.errors.length)
      .map(t => ({ url: i.url, detail: `${t.type}: ${t.errors.join("; ")}` })),
  );
  finding(
    "gsc-rich-result-errors",
    "SCHEMA-08",
    "medium",
    "Structured data",
    `${rich.length} rich result(s) on key pages have errors in Google's URL Inspection`,
    "Google doesn't show a rich result (stars, prices, breadcrumbs and the like) for an item with an error, so these pages show as plain results.",
    "Open each page in Search Console's URL Inspection, or Google's Rich Results Test, to see where the error is. Fix the markup in the template, then click Request indexing.",
    rich,
  );
  return [...gscFindings(traffic, pageQueries, urls, crawl, notes, names), ...own].map((f, i) => ({
    ...f,
    id: "G-" + String(i + 1).padStart(3, "0"),
  }));
}

// Google's documented logging problems in this period or the one it's compared with (Discover's only for Discover).
function anomalyNotes(notes, trafficChange, searchTypes, startDate, endDate, prevStart) {
  const anomalies = [
    ...anomaliesIn(trafficChange ? prevStart : startDate, endDate),
    ...(searchTypes.discover ? anomaliesIn(startDate, endDate, "discover") : []),
  ];
  for (const a of anomalies)
    notes.push(anomalyNote(a, `the period read${trafficChange && !a.type ? " or the one it's compared with" : ""}`));
  return anomalies;
}

// ---------- connect ----------
const SHARED_MISSING = `google: SEO Supervisor has no built-in Google sign-in, since Google doesn't allow publishing one. Make your own once, in about 10 minutes:
  1. Run: node google.mjs guide
  2. Follow its steps to make your own Google sign-in file.
  3. Run: node google.mjs connect --client-file <the file you downloaded>`;

function openBrowser(url) {
  // cmd reads & as a command separator, so it's escaped; the empty "" is start's window title.
  const [cmd, argv] =
    process.platform === "win32"
      ? ["cmd", ["/c", "start", "", url.replace(/&/g, "^&")]]
      : [process.platform === "darwin" ? "open" : "xdg-open", [url]];
  try {
    spawn(cmd, argv, { stdio: "ignore", detached: true, windowsHide: true })
      .on("error", () => {})
      .unref();
  } catch {} // the link is printed too
}

// Answers Google's redirect to the loopback address; ignores requests whose state doesn't match.
const waitForCode = (server, state, cmd) =>
  new Promise((ok, no) => {
    const timer = setTimeout(
      () =>
        no(
          new Fail(
            `google: no sign-in within 5 minutes, so nothing was saved. Run node google.mjs ${cmd} again when you're ready.`,
          ),
        ),
      5 * 60000,
    );
    server.on("request", (req, res) => {
      const page = (status, text) =>
        res
          .writeHead(status, { "content-type": "text/html; charset=utf-8", connection: "close" })
          .end(
            `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>SEO Supervisor</title><body style="font:18px/1.5 system-ui,sans-serif;max-width:32em;margin:15vh auto;padding:0 16px"><p>${text}</p>`,
          );
      let q;
      try {
        q = new URL(req.url, "http://127.0.0.1").searchParams;
      } catch {
        return page(400, "That address isn't valid.");
      }
      if (!q.has("code") && !q.has("error")) return page(404, "Nothing here.");
      if (q.get("state") !== state)
        return page(
          400,
          `This sign-in doesn't match the one the terminal started. Go back to the terminal and run ${cmd} again.`,
        );
      clearTimeout(timer);
      if (q.has("error")) {
        page(200, "Sign-in was cancelled. You can close this tab.");
        no(
          new Fail(
            `google: sign-in didn't finish (${q.get("error")}), so nothing was saved. Run node google.mjs ${cmd} to try again.`,
          ),
        );
        return;
      }
      page(200, "<b>Signed in.</b> You can close this tab and go back to the terminal.");
      ok(q.get("code"));
    });
  });

// A browser on another computer can't reach this machine's 127.0.0.1, so the address it ended on is pasted here. PKCE
// and the state check apply as with the loopback redirect.
// https://developers.google.com/identity/protocols/oauth2/native-app
async function pastedCode(state, redirect, cmd) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const closed = new Promise(ok => rl.once("close", () => ok(null)));
  let line;
  try {
    line = await Promise.race([
      rl.question("Copy that whole address from the browser's address bar and paste it here: ", {
        signal: AbortSignal.timeout(5 * 60000),
      }),
      closed,
    ]);
  } catch {
    fail(
      `google: no address was pasted within 5 minutes, so nothing was saved. Run node google.mjs ${cmd} --paste again when you're ready.`,
    );
  } finally {
    rl.close();
  }
  let q;
  try {
    const u = new URL(String(line ?? "").trim());
    if (u.origin === new URL(redirect).origin) q = u.searchParams;
  } catch {}
  if (!q || (!q.has("code") && !q.has("error")))
    fail(
      `google: that isn't the address the browser ended on, which starts with ${redirect}/?state=. Nothing was saved. Run node google.mjs ${cmd} --paste again.`,
    );
  if (q.get("state") !== state)
    fail(
      `google: that address is from a different sign-in, so it doesn't match this one. Nothing was saved. Run node google.mjs ${cmd} --paste again.`,
    );
  if (q.has("error"))
    fail(
      `google: sign-in didn't finish (${q.get("error")}), so nothing was saved. Run node google.mjs ${cmd} --paste to try again.`,
    );
  return q.get("code");
}

const revoke = async (E, s) => {
  const r = await fetch(E.revoke, {
    method: "POST",
    headers: FORM,
    body: new URLSearchParams({ token: s.refresh_token || s.access_token }),
    signal: AbortSignal.timeout(30000),
  });
  await r.text();
  return r;
};
// Withdraws the sign-in being replaced, best effort. Not when it used the same client: Google withdraws the whole
// grant for that client and account, which would cancel the sign-in just made.
async function revokeReplaced(E, old, clientId) {
  if (
    !old ||
    old.method === "service-account" ||
    !(old.refresh_token || old.access_token) ||
    old.client?.id === clientId
  )
    return;
  try {
    await revoke(E, old);
  } catch {}
}
// The browser sign-in: loopback redirect, PKCE and a state check, then the code is traded for tokens.
// params: scope plus extra auth parameters; intro is printed before the link (after it with --print-url).
async function signIn(E, client, args, params, { cmd = "connect", intro = "" } = {}) {
  const { verifier, challenge } = pkce(),
    state = randomBytes(16).toString("base64url");
  const server = createServer();
  await /** @type {Promise<void>} */ (new Promise((ok, no) => server.once("error", no).listen(0, "127.0.0.1", ok)));
  const redirect_uri = `http://127.0.0.1:${/** @type {import("node:net").AddressInfo} */ (server.address()).port}`;
  // --paste: nothing listens, so the browser's redirect fails at once and its address can be copied (pastedCode).
  const paste = args.paste === true;
  if (paste) server.close();
  const url = `${E.auth}?${new URLSearchParams({ client_id: client.id, redirect_uri, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state, access_type: "offline", prompt: "consent", ...params })}`;
  // The link also goes to a file, for a caller running this in the background that can't see its output yet.
  const pending = pendingFile();
  let code;
  try {
    save(pending, url + "\n");
    const text = paste
      ? `${args["print-url"] === true ? url + "\n" : ""}${intro}google: open this link in a browser on any computer and sign in:\n\n  ${url}\n\nThe link is also in ${pending} until signing in is done.\nAfter you allow access, the browser goes to an address that starts with ${redirect_uri} and shows an error page. That's expected.\n`
      : `${args["print-url"] === true ? url + "\n" : ""}${intro}google: opening Google's sign-in page in your browser. If it doesn't open, copy this link into your browser:\n\n  ${url}\n\nThe link is also in ${pending} until signing in is done.\nWaiting for you to finish signing in (up to 5 minutes)...\n`;
    await new Promise(ok => process.stdout.write(text, ok)); // flushed before the wait, also into a pipe
    if (args["no-browser"] !== true && !paste) openBrowser(url);
    code = paste ? await pastedCode(state, redirect_uri, cmd) : await waitForCode(server, state, cmd);
  } finally {
    rmSync(pending, { force: true });
    server.close();
    setTimeout(() => server.closeAllConnections(), 1000).unref();
  }
  return tokenRequest(E, {
    code,
    client_id: client.id,
    client_secret: client.secret,
    redirect_uri,
    grant_type: "authorization_code",
    code_verifier: verifier,
  });
}

// A key or client file inside the project could end up committed, and connect has already copied what it needs.
function leftInProject(f) {
  const rel = relative(process.cwd(), resolve(f));
  return rel && !isAbsolute(rel) && !/^\.\.([\\/]|$)/.test(rel)
    ? `\nWarning: ${f} is inside this project and is no longer needed (its contents are saved in ${loginDir()}). Delete it, and never commit it.`
    : "";
}

async function connect(args) {
  const E = endpointsFrom(),
    file = tokenFile(),
    now = new Date().toISOString(),
    old = load(file);
  const keyFile = str(args["service-account"]),
    clientFile = str(args["client-file"]);
  const json = keyFile || clientFile ? readJson(keyFile || clientFile) : null;
  if (json?.type === "service_account") {
    if (!json.client_email || !json.private_key)
      fail(
        `google: ${keyFile || clientFile} is missing client_email or private_key. Download a new JSON key for the service account.`,
      );
    const t = await serviceAccountToken(E, json);
    const saved = save(file, {
      method: "service-account",
      client_email: json.client_email,
      private_key_id: json.private_key_id,
      private_key: json.private_key,
      token_uri: json.token_uri,
      scope: SCOPES.join(" "),
      ...t,
      connected_at: now,
    });
    await revokeReplaced(E, old);
    console.log(
      `google: connected as the service account ${json.client_email}.\nIt sees the Search Console and GA4 properties where this email was added as a user.\nSaved to ${file} (${privacyOf(saved)}).${leftInProject(keyFile || clientFile)}`,
    );
    return 0;
  }
  if (keyFile)
    fail(
      `google: ${keyFile} isn't a service-account key. In Google Cloud open IAM & Admin → Service accounts → your account → Keys → Add key → JSON.`,
    );
  let client, method;
  if (clientFile) {
    const c = json.installed;
    if (!c?.client_id)
      fail(
        json.web
          ? `google: ${clientFile} is a "Web application" client. Signing in from the terminal needs a "Desktop app" client: create one (node google.mjs guide) and download its JSON.`
          : `google: ${clientFile} isn't a Google sign-in (OAuth client) file. Download it from your Desktop app client's page in Google Cloud.`,
      );
    // Google's sign-in for Desktop app clients needs the secret, so stop before the browser opens.
    if (!c.client_secret)
      fail(
        `google: ${clientFile} has no client secret, so Google would refuse the sign-in. Download it again from Google Cloud (Clients → your Desktop app client). If that download has no secret either, click Add secret on the same page and download the JSON straight away.`,
      );
    client = { id: c.client_id, secret: c.client_secret, file: resolve(clientFile) };
    method = "own-client";
  } else {
    // A shared client comes only from the environment: Google's OAuth policy says client credentials must never be
    // committed to a public repository. https://developers.google.com/identity/protocols/oauth2/policies
    const env = process.env;
    client = { id: env.SEO_GOOGLE_SHARED_CLIENT_ID, secret: env.SEO_GOOGLE_SHARED_CLIENT_SECRET };
    if (!client.id || !client.secret) fail(SHARED_MISSING);
    method = "shared";
  }

  const t = await signIn(E, client, args, { scope: SCOPES.join(" ") });
  const scope = t.scope || SCOPES.join(" ");
  const saved = save(file, { method, client, ...t, scope, connected_at: now });
  await revokeReplaced(E, old, client.id);
  console.log(
    `google: connected. Search Console: ${scope.includes(SC) ? "yes" : "no (not allowed)"} · Google Analytics: ${scope.includes(GA) ? "yes" : "no (not allowed)"}.\nSaved to ${file} (${privacyOf(saved)}).${t.refresh_token ? "" : "\nGoogle didn't send a long-lived sign-in, so you'll need to connect again in about an hour."}${clientFile ? leftInProject(clientFile) : ""}\nNext: node google.mjs fetch --site https://your-site`,
  );
  return 0;
}

async function status() {
  const file = tokenFile(),
    s = load(file);
  if (!s) {
    console.log(
      "google: Not connected. Run node google.mjs guide to make your Google sign-in file, then node google.mjs connect --client-file <file>.",
    );
    return 1;
  }
  const scope = s.scope || "";
  const how =
    s.method === "service-account"
      ? `a service account (${s.client_email})`
      : s.method === "own-client"
        ? `your own Google Cloud client (${s.client.id}${s.client.file ? `, from ${s.client.file}` : ""})`
        : `a shared sign-in client (${s.client.id})`;
  const lines = [
    `Connected with: ${how}`,
    `Connected on: ${(s.connected_at || "unknown").slice(0, 10)}`,
    `Access: ${[scope.includes(SC) && "Search Console (read-only)", scope.includes(GA) && "Google Analytics (read-only)"].filter(Boolean).join(", ") || "none"}`,
    `Sitemap submitting: ${has(scope, WM) ? "allowed" : "not allowed (submit-sitemap --yes asks for it when you submit one)"}`,
    `Access token: ${s.expires_at > Date.now() ? `valid until ${new Date(s.expires_at).toISOString().slice(0, 16).replace("T", " ")} UTC` : "expired"}${s.refresh_token || s.private_key ? " (renews automatically)" : " (run connect again)"}`,
    `Saved in: ${file}`,
  ];
  try {
    const g = session();
    lines.push(
      `Search Console properties: ${((await g.call(`${g.E.searchConsole}/sites`)).siteEntry || []).map(x => x.siteUrl).join(", ") || "none"}`,
    );
    if (scope.includes(GA)) {
      try {
        lines.push(
          `Google Analytics 4 properties: ${((await g.call(`${g.E.analyticsAdmin}/accountSummaries?pageSize=200`)).accountSummaries || []).flatMap(a => (a.propertySummaries || []).map(p => `${p.displayName} (${p.property.split("/")[1]})`)).join(", ") || "none"}`,
        );
      } catch (e) {
        lines.push(
          `Google Analytics 4 properties: couldn't list them. ${explain(e, "the Google Analytics property list", ADMIN_API)}`,
        );
      }
    }
  } catch (e) {
    lines.push(
      `Search Console properties: couldn't list them. ${explain(e, "the Search Console property list", SC_API)}`,
    );
  }
  console.log(lines.join("\n"));
  return 0;
}

async function disconnect() {
  const file = tokenFile(),
    s = load(file);
  if (!s && existsSync(file)) {
    rmSync(file, { force: true });
    console.log(
      `google: the saved sign-in (${file}) couldn't be read, so it was deleted. To withdraw access at Google too, open https://myaccount.google.com/connections.`,
    );
    return 0;
  }
  if (!s) {
    console.log("google: not connected, nothing to remove.");
    return 0;
  }
  let revoked = "";
  if (s.method !== "service-account") {
    try {
      const r = await revoke(endpointsFrom(), s);
      revoked = r.ok
        ? "Google has withdrawn SEO Supervisor's access."
        : `Google didn't confirm withdrawing access (${r.status}); it may have been withdrawn already.`;
    } catch (e) {
      revoked = `Couldn't reach Google to withdraw access (${e.cause?.code || e.message}).`;
    }
  }
  rmSync(file, { force: true });
  console.log(
    [
      `google: disconnected. Removed the saved sign-in (${file}).`,
      revoked,
      s.method === "service-account"
        ? `The service account ${s.client_email} keeps the access you gave it: remove it under ${SC_API.where} and ${ADMIN_API.where}, or delete its key in Google Cloud.`
        : "You can check or remove access any time at https://myaccount.google.com/connections.",
    ]
      .filter(Boolean)
      .join("\n"),
  );
  return 0;
}

// ---------- submit-sitemap ----------
// The only write, and only with --yes. The read/write scope is asked for here by incremental sign-in, never at connect.
function submitError(e, prop, who = "The connected Google account") {
  if (e.status === 403 && !API_OFF.test(e.message))
    return `${who} isn't an owner or full user of ${prop}, so Google refused the sitemap. Submitting a sitemap needs Owner or Full permission (Restricted users can only read): ask the owner to change it under ${SC_API.where}, or connect with an owner's account.`;
  if (e.status === 404)
    return `Google couldn't find ${prop} for the connected account (404), so nothing was submitted. Check that --site is a property in Search Console, or connect with the Google account that has it.`;
  return explain(e, `${prop} in Search Console`, SC_API, who);
}

async function submitSitemap(args) {
  if (!str(args.site) || !str(args.sitemap)) throw new Fail(USAGE);
  const origin = httpUrl(args.site, "--site must be the site's address", "https://www.example.com");
  const map = httpUrl(
    args.sitemap,
    "--sitemap must be the sitemap's full address",
    "https://www.example.com/sitemap.xml",
  );
  let g = session();
  const s = g.store(),
    who = whoOf(s),
    prop = await pickProperty(g, origin, who);
  const d = prop.startsWith("sc-domain:") && prop.slice(10);
  if (!inProperty(prop, map))
    fail(
      `google: ${map.href} isn't on ${prop}, so Search Console would refuse it. Submit a sitemap ${d ? `on ${d} or one of its subdomains` : `whose address starts with ${prop}`}, or pass the --site it belongs to.`,
    );
  const allowed = has(s.scope, WM);
  if (args.yes !== true) {
    console.log(
      [
        `google: dry run, nothing was sent.`,
        `Would submit: ${map.href}`,
        `To the Search Console property: ${prop}`,
        !allowed &&
          s.method !== "service-account" &&
          "First, Google shows a second short screen asking to allow submitting sitemaps (one extra permission).",
        "To submit it, run the same command with --yes.",
      ]
        .filter(Boolean)
        .join("\n"),
    );
    return 0;
  }
  if (!allowed) {
    const scope = `${s.scope || SCOPES.join(" ")} ${WM}`;
    let t;
    if (s.method === "service-account") t = { ...(await serviceAccountToken(g.E, { ...s, scope })), scope };
    else {
      t = await signIn(
        g.E,
        s.client,
        args,
        { scope: WM, include_granted_scopes: "true" },
        {
          cmd: "submit-sitemap",
          intro:
            "google: submitting a sitemap needs one more permission. Google will ask you to allow SEO Supervisor to submit sitemaps; everything else stays read-only.\n",
        },
      );
      t.scope ||= scope;
    }
    save(tokenFile(), { ...s, ...t });
    if (!has(t.scope, WM))
      fail(
        "google: submitting sitemaps wasn't allowed on Google's screen, so nothing was sent. Run the command again and allow it.",
      );
    g = session();
  }
  const feed = `${g.E.searchConsole}/sites/${encodeURIComponent(prop)}/sitemaps/${encodeURIComponent(map.href)}`;
  try {
    await g.call(feed, null, "PUT");
  } catch (e) {
    throw refused(e, submitError(e, prop, who));
  }
  const lines = [`google: submitted ${map.href} to ${prop}.`];
  try {
    const x = await g.call(feed),
      when = t => t && `${t.slice(0, 16).replace("T", " ")} UTC`;
    const n = (k, word) => `${Number(x[k] || 0)} ${word}${Number(x[k] || 0) === 1 ? "" : "s"}`;
    lines.push(
      `Last submitted: ${when(x.lastSubmitted) || "not shown yet"}`,
      `Status: ${x.isPending ? "waiting for Google to read it" : x.lastDownloaded ? `last read by Google ${when(x.lastDownloaded)}` : "not read by Google yet"}.`,
      Number(x.errors || 0) || Number(x.warnings || 0)
        ? `${n("errors", "error")}, ${n("warnings", "warning")}: open Search Console → Indexing → Sitemaps to see them.`
        : "No errors or warnings so far.",
    );
  } catch (e) {
    lines.push(
      `Google didn't show the sitemap's status yet (${explain(e, "the sitemap", SC_API, who)}). Check Search Console → Indexing → Sitemaps in a few minutes.`,
    );
  }
  console.log(lines.join("\n"));
  return 0;
}

const GUIDE = `Set up Google access yourself (about 10 minutes). Pick one.

A. Your own sign-in (best for most people)
  1. Open https://console.cloud.google.com/auth/overview/personal and sign in with the Google account that sees your site in Search Console.
  2. Follow the steps to create a project and a client. When asked for the application type, choose "Desktop app".
  3. Turn on three APIs. Open https://console.cloud.google.com/apis/library, search for each one and click Enable:
     "Google Search Console API", "Google Analytics Data API" and "Google Analytics Admin API".
  4. On the client's page, click "Download JSON". Keep the file private.
  5. Run: node google.mjs connect --client-file <the downloaded file>
     Your browser opens. Sign in and allow read-only access. Then delete the downloaded file: connect keeps what it needs.
  If you made the client through the regular Google Cloud setup instead of the personal page in step 1, also open
  Google Auth Platform → Audience → Publish app, so sign-ins don't expire after 7 days.

B. A service account (for servers and CI; no browser)
  1. In Google Cloud, open IAM & Admin → Service accounts and create one. Then open it → Keys → Add key → JSON. Keep the file private.
  2. Turn on the same three APIs as in A, step 3.
  3. In Search Console, open Settings → Users and permissions → Add user, and add the service account's email (it ends in .iam.gserviceaccount.com) with Restricted permission
     (Full, if you want it to submit sitemaps with submit-sitemap).
  4. In Google Analytics, open Admin → Property access management → Add users, and add the same email as a Viewer.
  5. Run: node google.mjs connect --service-account <the key file>

Either way, access is read-only. Submitting a sitemap (submit-sitemap --yes) asks for that one extra permission
when you use it. Undo it all any time with: node google.mjs disconnect`;

async function fetchCli(args) {
  if (!str(args.site)) throw new Fail(USAGE);
  const crawlPath = str(args.crawl) || "seo-audit/seo-crawl.json";
  let crawl = null;
  if (existsSync(crawlPath))
    try {
      crawl = JSON.parse(readFileSync(crawlPath, "utf8"));
    } catch {}
  // --inspect: a file with one URL or path per line (# starts a comment); --inspect-urls: a comma-separated list.
  const inspect = [];
  if (str(args.inspect))
    try {
      inspect.push(...readFileSync(args.inspect, "utf8").split(/\r?\n/));
    } catch (e) {
      fail(`google: can't read ${args.inspect} (${e.code || e.message}).`);
    }
  if (str(args["inspect-urls"])) inspect.push(...args["inspect-urls"].split(","));
  const out = resolve(str(args.out) || "seo-audit/google.json");
  // google-updates.json beside the output, and the crawls filed in history/ beside the crawl, for the drop's date.
  let updates = null;
  try {
    updates = JSON.parse(readFileSync(join(dirname(out), "google-updates.json"), "utf8")).googleUpdates ?? null;
  } catch {}
  const history = join(dirname(crawlPath), "history"),
    crawlDates = [
      ...(typeof crawl?.crawledAt === "string" ? [crawl.crawledAt.slice(0, 10)] : []),
      ...(existsSync(history) ? readdirSync(history) : [])
        .map(f => f.match(/^(\d{4}-\d{2}-\d{2}).*-seo-crawl\.json$/)?.[1])
        .filter(Boolean),
    ];
  const r = await fetchGoogle({
    site: args.site,
    days: args.days ?? 90,
    ga4Property: str(args["ga4-property"]),
    crawl,
    inspect: inspect.map(s => s.trim()).filter(s => s && !s.startsWith("#")),
    brand: str(args.brand) ?? undefined,
    updates,
    crawlDates,
  });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(r, null, 2));
  console.log(
    `google: ${r.properties.searchConsole}${r.properties.analytics ? ` and GA4 property ${r.properties.analytics}` : ""} · ${Object.keys(r.traffic).length} pages, ${r.queries.length} queries, ${r.inspection.length} URLs inspected, ${r.sitemaps.length} sitemaps, ${Object.keys(r.analytics).length} GA4 landing pages, ${r.findings.length} findings · wrote ${out}`,
  );
  for (const n of r.notes) console.log("note: " + n);
  return 0;
}

const str = v => (typeof v === "string" ? v : null);
const USAGE = `usage: node google.mjs connect [--client-file client_secret.json | --service-account key.json] [--no-browser] [--print-url] [--paste]
       node google.mjs guide | status | disconnect
       node google.mjs fetch --site https://www.example.com [--days 90] [--ga4-property <id>] [--crawl seo-audit/seo-crawl.json] [--inspect pages.txt] [--inspect-urls /a/,/b/] [--brand "Acme|Acme Ltd"] [--out seo-audit/google.json]
       node google.mjs submit-sitemap --site https://www.example.com --sitemap https://www.example.com/sitemap.xml [--yes] [--no-browser] [--print-url]`;

const COMMANDS = {
  connect,
  status,
  disconnect,
  fetch: fetchCli,
  "submit-sitemap": submitSitemap,
  guide: async () => {
    console.log(GUIDE);
    return 0;
  },
};
const FLAGS = [
  "client-file",
  "service-account",
  "site",
  "days",
  "ga4-property",
  "crawl",
  "inspect",
  "inspect-urls",
  "brand",
  "out",
  "sitemap",
];
// Exit codes as in connect-keys.mjs: 1 when Google refuses or can't be reached, or status finds nothing connected;
// 2 on bad input or no usable sign-in.
if (isMain(import.meta.url)) {
  warnProxy(); // stderr: connect --print-url keeps the link as stdout's first line
  const [cmd, ...rest] = process.argv.slice(2);
  // A word that isn't an option stops it, so a stray "yes" never counts as --yes.
  await runMain(() => {
    if (!Object.hasOwn(COMMANDS, cmd)) throw new Fail(USAGE, isHelp(cmd) ? 0 : 2);
    return COMMANDS[cmd](
      parseArgs(rest, {
        flags: FLAGS,
        booleans: ["no-browser", "print-url", "paste", "yes"],
        positionals: 0,
        usage: USAGE,
      }),
    );
  });
}
