// @ts-check
// Search Console reads for google.mjs fetch: pages, totals, the period before, drops, searches and sitemaps.
import { addTraffic } from "../gsc-import.mjs";
import { hasBrand } from "../links-import.mjs";
import { updatesIn } from "../google-updates.mjs";
import { SC_API, anomaliesIn } from "./search-console.mjs";

export const metrics = r => ({
  clicks: r.clicks,
  impressions: r.impressions,
  ctr: Math.round(r.ctr * 10000) / 10000,
  position: Math.round(r.position * 10) / 10,
});
export const ci = r => ({ clicks: r.clicks, impressions: r.impressions });
export const total = (m, k) => Object.values(m).reduce((s, x) => s + x[k], 0);

// Fatal on failure: without these there's nothing to report.
export async function readPerformance({ attempt, prop, rowsFor, pathOf }) {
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
export function pagesNeverShown(crawl, traffic, pagesRead, pagesCut) {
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
export async function readSiteTotals({ attempt, prop, sa }, queries, queriesRead) {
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
export const dropped = (before, after) => before - after >= 20 && after <= before * 0.7;
export async function readTrafficChange(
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
export const MIN_BEFORE = 14,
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
export const shiftDay = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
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
export async function readPagesWeekly({ attempt, rowsFor, endDate }) {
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
export async function readDropStart({ attempt, notes, sa, startDate, endDate }, days, prevStart, updates, crawlDates) {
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
export async function readQueryChanges(
  { attempt, notes, prop, rowsFor },
  days,
  queries,
  queriesRead,
  prevStart,
  prevEnd,
) {
  let newQueries = null,
    lostQueries = null,
    slippingQueries = null,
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
      // Early warning: on page one with 5+ clicks before, now 3 or more places lower but still shown. Our own lines;
      // the position is Google's average over every time the site showed.
      const was = new Map(before.map(r => [r.keys[0], metrics(r)]));
      slippingQueries = queries
        .map(q => ({ q, b: was.get(q.query) }))
        .filter(({ q, b }) => b && b.clicks >= 5 && b.position <= 10 && q.position - b.position >= 3)
        .map(({ q, b }) => ({
          query: q.query,
          was: b.position,
          now: q.position,
          clicksBefore: b.clicks,
          clicks: q.clicks,
        }))
        .sort((a, b) => b.clicksBefore - a.clicksBefore)
        .slice(0, 20);
      if (before.length >= 25000 && newQueries.length)
        notes.push(
          "Only the period before's top 25,000 searches could be read, so some of the new searches may have been searched then too.",
        );
      if (queries.length >= 25000 && lostQueries.length)
        notes.push(
          "Only this period's top 25,000 searches could be read, so some of the searches that stopped may still show the site now and then.",
        );
    });
  return { newQueries, lostQueries, slippingQueries, before };
}

// Clicks per key in this period and the one before, from [key, clicks] lists, the 10 that changed most first.
export const changeOf = (now, was) => {
  const m = new Map(now.map(([key, after]) => [key, { key, before: 0, after }]));
  for (const [key, before] of was) (m.get(key) || m.set(key, { key, before: 0, after: 0 }).get(key)).before = before;
  return [...m.values()]
    .filter(x => x.before || x.after)
    .sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before) || b.before - a.before)
    .slice(0, 10);
};
export const clicksOf = rows => rows.map(r => [r.keys[0], r.clicks]);

// Only the page dimension, which every type allows: Discover and Google News have no queries. Totals are the
// property's, other subdomains included. was: the period before's dates, to compare each type's clicks with, and
// webClicks this period's web search clicks (readSiteTotals), when read.
// https://developers.google.com/search/docs/monitor-debug/debugging-search-traffic-drops
export async function readSearchTypes({ attempt, sa, pathOf }, was, webClicks) {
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
export async function readAppearances({ attempt, sa, pathOf }) {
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
export async function readDeviceAndCountry({ attempt, sa }, was) {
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
export const BRAND_FROM = "2026-02-21";
export async function readBrandSplit(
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

// Google's AI features in web search (AI Overviews, AI Mode): clicks and impressions with no position or searches, from
// 18 May 2026, in gsc-import's AI report shape. No rows means no AI impressions, so no report.
// https://developers.google.com/search/blog/2026/12/search-console-api-ai-platforms
export const AI_FROM = "2026-05-18";
export async function readGenerativeAi({ attempt, notes, sa, pathOf, startDate, endDate }) {
  if (endDate < AI_FROM) return null;
  const from = startDate < AI_FROM ? AI_FROM : startDate,
    ai = body => sa({ startDate: from, scope: "generativeAi", ...body });
  let report = null;
  await attempt("the clicks from Google's AI features in Search Console", SC_API, async () => {
    const t = (await ai({})).rows?.[0];
    if (!t?.impressions) return;
    const pages = {};
    for (const r of (await ai({ dimensions: ["page"], rowLimit: 1000 })).rows || []) {
      const p = pathOf(r.keys[0]);
      if (p)
        pages[p] = {
          impressions: (pages[p]?.impressions || 0) + r.impressions,
          clicks: (pages[p]?.clicks || 0) + r.clicks,
        };
    }
    const daily = ((await ai({ dimensions: ["date"], rowLimit: 25000 })).rows || [])
      .map(r => ({ date: r.keys[0], clicks: r.clicks, impressions: r.impressions }))
      .sort((a, b) => a.date.localeCompare(b.date));
    report = {
      google: { clicks: t.clicks, impressions: t.impressions, pages, daily, from, source: "search-console-api" },
    };
    if (from !== startDate)
      notes.push(
        `Search Console has the clicks from Google's AI features (AI Overviews and AI Mode) from 18 May 2026 only, so those numbers start then, not on ${startDate}.`,
      );
  });
  return report;
}

export async function readSitemaps({ g, attempt, notes, prop, scBase }) {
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
