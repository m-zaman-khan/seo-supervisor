#!/usr/bin/env node
// @ts-check
// Search Console and GA4 data for the audit. Read-only, except submit-sitemap, which writes only with --yes.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isMain } from "./lib/is-main.mjs";
import { isHelp, parseArgs } from "./lib/args.mjs";
import { runMain, warnProxy } from "./lib/cli.mjs";
import { withSiteName } from "./links-import.mjs";
import { Fail, fail, explain } from "./google/session.mjs";
import {
  anomaliesIn,
  httpUrl,
  refused,
  pickProperty,
  pagePath,
  slashKey,
  scSession,
  searchConsole,
  periodOf,
  periodBefore,
  daysOf,
  readRows,
  onSite,
  bare,
  inProperty,
  SC_API,
} from "./google/search-console.mjs";
import { connect, status, disconnect, submitSitemap, GUIDE, str } from "./google/connect.mjs";
import { inspectPages } from "./google/inspection.mjs";
import {
  readPerformance,
  pagesNeverShown,
  readSiteTotals,
  readTrafficChange,
  readPagesWeekly,
  readDropStart,
  readQueryChanges,
  readSearchTypes,
  readAppearances,
  readDeviceAndCountry,
  readBrandSplit,
  readSitemaps,
  readGenerativeAi,
} from "./google/search-reads.mjs";
import {
  readAnalytics,
  readAnalyticsDetail,
  readSiteSearch,
  readKeyEvents,
  pagesWithoutVisits,
  analyticsQuality,
} from "./google/analytics.mjs";
import { googleFindings, anomalyNotes } from "./google/findings.mjs";
import { clickGain } from "./google/click-gain.mjs";
import { readHistory, yearly } from "./google/history.mjs";
import { A_RUN, checkIndex, wantedPages } from "./google/index-coverage.mjs";
import { siteSitemaps } from "./crawl/site-sitemaps.mjs";

export { dropStartOf, dropReason, dropNear } from "./google/search-reads.mjs";

export { indexLabel } from "./google/inspection.mjs";

export { pkce, challengeFor } from "./google/connect.mjs";

// Re-exported for the tests.
export { Fail, anomaliesIn, pagePath, searchConsole };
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

// ---------- fetch ----------
// crawl, a parsed seo-crawl.json, lets URL Inspection sample key pages with no search traffic yet. inspect (paths or
// URLs) replaces the default sample. brand ("Acme|Acme Ltd", else the crawl's --brand) splits searches Google leaves
// unlabelled. updates (google-updates.mjs's googleUpdates) and crawlDates (YYYY-MM-DD) are lined up with a click drop.
// history is the search history filed so far (null for none yet); given, the answer carries the new one as `history`.
/** @param {{ site?: string, days?: number | string, ga4Property?: string, crawl?: any, inspect?: string[], brand?: string, pageSize?: number, home?: string, endpoints?: any, updates?: any, crawlDates?: string[], history?: any }} [opts] */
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
  history,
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
  // A domain property covers every subdomain.
  const sa = body =>
    g.call(
      `${scBase}/searchAnalytics/query`,
      onSite(prop, origin, { startDate, endDate, type: "web", dimensions: [], ...body }),
    );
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
  const filed = history === undefined ? null : await readHistory(c, history);
  const pagesWeekly = await readPagesWeekly(c);
  const { newQueries, lostQueries, slippingQueries, before } = await readQueryChanges(
    c,
    days,
    queries,
    queriesRead,
    prevStart,
    prevEnd,
  );
  const was = 2 * days + 2 <= 482 ? { startDate: prevStart, endDate: prevEnd } : null;
  const { searchTypes, typeChange } = await readSearchTypes(c, was, siteTotals?.clicks);
  const searchAppearance = await readAppearances(c);
  const { byDevice, byCountry, deviceChange, countryChange } = await readDeviceAndCountry(c, was);
  const names = withSiteName(brand ?? crawl?.options?.brand, h);
  const brandSplit = await readBrandSplit(c, days, prevStart, prevEnd, queries, queriesRead, names, before);
  const inspection = await inspectPages(c, crawl, inspect, traffic, urls, trafficChange?.drops);
  const sitemaps = await readSitemaps(c);
  const aiReports = await readGenerativeAi(c);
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
    clickGain: clickGain(traffic, pageQueries, names, days),
    trafficChange,
    newQueries,
    lostQueries,
    slippingQueries,
    searchTypes,
    searchAppearance,
    neverShown: pagesNeverShown(crawl, traffic, pagesRead, pagesCut),
    dropStart,
    yearly: filed && yearly(filed, startDate, endDate),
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
    aiReports,
    anomalies,
    findings,
    notes,
    ...(filed && { history: filed }),
  };
}

// Whole or not at all: these files are added to over months, so a run that dies while writing mustn't cut one short.
const replaceFile = (file, text) => {
  writeFileSync(file + ".tmp", text);
  renameSync(file + ".tmp", file);
};

// The search history filed beside the crawls, one file per site. One that can't be read is left as it is.
function historyFile(dir, site) {
  const file = join(
    dir,
    "history",
    `search-console-${bare(httpUrl(site, "--site", "https://www.example.com").hostname)}.json`,
  );
  if (!existsSync(file)) return { file, history: null };
  try {
    const history = JSON.parse(readFileSync(file, "utf8"));
    if (history?.source === "search-console-history") return { file, history };
  } catch {}
  return { file, history: undefined };
}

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
  const crawls = join(dirname(crawlPath), "history"),
    crawlDates = [
      ...(typeof crawl?.crawledAt === "string" ? [crawl.crawledAt.slice(0, 10)] : []),
      ...(existsSync(crawls) ? readdirSync(crawls) : [])
        .map(f => f.match(/^(\d{4}-\d{2}-\d{2}).*-seo-crawl\.json$/)?.[1])
        .filter(Boolean),
    ];
  const { file, history: old } = historyFile(dirname(out), args.site);
  const { history, ...r } = await fetchGoogle({
    site: args.site,
    days: args.days ?? 90,
    ga4Property: str(args["ga4-property"]),
    crawl,
    inspect: inspect.map(s => s.trim()).filter(s => s && !s.startsWith("#")),
    brand: str(args.brand) ?? undefined,
    updates,
    crawlDates,
    history: old,
  });
  mkdirSync(dirname(out), { recursive: true });
  const months = Object.keys(history?.months || {}).sort();
  if (Object.keys(history?.days || {}).length) {
    mkdirSync(dirname(file), { recursive: true });
    replaceFile(file, JSON.stringify({ ...history, site: r.site }));
  } else if (old === undefined)
    r.notes.push(
      `${file} can't be read, so the search history wasn't added to and the file was left as it is. Restore it from a copy, or move it away to start a new one.`,
    );
  writeFileSync(out, JSON.stringify(r, null, 2));
  console.log(
    `google: ${r.properties.searchConsole}${r.properties.analytics ? ` and GA4 property ${r.properties.analytics}` : ""} · ${Object.keys(r.traffic).length} pages, ${r.queries.length} queries, ${r.inspection.length} URLs inspected, ${r.sitemaps.length} sitemaps, ${Object.keys(r.analytics).length} GA4 landing pages, ${r.findings.length} findings · wrote ${out}`,
  );
  if (months.length)
    console.log(
      `search history: ${months.length} full months kept, ${months[0]} to ${months.at(-1)} · ${file} (Google deletes this data after 16 months, so keep the file)`,
    );
  for (const n of r.notes) console.log("note: " + n);
  return 0;
}

// Asks URL Inspection about every page the site wants in Google, over several runs (google/index-coverage.mjs).
async function indexCli(args) {
  if (!str(args.site)) throw new Fail(USAGE);
  const max = args.max === undefined ? A_RUN : Number(args.max);
  if (!(Number.isInteger(max) && max >= 1 && max <= 2000))
    fail(
      `google: --max must be a whole number from 1 to 2,000, Google's daily limit for a property (got ${args.max}).`,
    );
  const origin = httpUrl(args.site, "--site must be the site's address", "https://www.example.com"),
    crawlPath = str(args.crawl) || "seo-audit/seo-crawl.json",
    out = resolve(str(args.out) || "seo-audit/google-index.json"),
    notes = [];
  let crawl = null,
    saved = null;
  try {
    crawl = JSON.parse(readFileSync(crawlPath, "utf8"));
  } catch {}
  if (!Array.isArray(crawl?.pages)) {
    if (str(args.crawl)) fail(`google: there's no crawl to read at ${crawlPath}. Run seo-crawl.mjs first.`);
    crawl = { pages: [] };
    notes.push(
      "There's no crawl to compare with, so the pages come from the sitemap alone, and Google's reasons weren't checked against the site. Run seo-crawl.mjs first for a fuller answer.",
    );
  }
  const { g, who } = scSession(),
    prop = await pickProperty(g, origin, who);
  // A crawl that read the whole site read its sitemap's pages too.
  const listed =
    !crawl.pages.length || crawl.stats?.capped || crawl.section
      ? (await siteSitemaps(origin.origin, notes)).entries.map(e => e.loc)
      : [];
  const all = wantedPages(crawl, origin, listed),
    wanted = all.filter(u => inProperty(prop, new URL(u)));
  if (!wanted.length)
    fail(
      `google: found no page of ${origin.origin} to ask about${all.length ? `: none of its ${all.length} pages is in the Search Console property ${prop}` : ", in the crawl or the sitemap"}.`,
    );
  // Google files impressions under pages in its index, so the pages shown in the last 4 weeks needn't be asked about.
  const shown = new Set();
  try {
    const url = `${g.E.searchConsole}/sites/${encodeURIComponent(prop)}/searchAnalytics/query`,
      sa = body => g.call(url, onSite(prop, origin, { ...periodOf(28), type: "web", ...body }));
    for (const r of await readRows(sa, ["page"])) {
      const p = pagePath(r.keys[0], origin.hostname);
      if (p && r.impressions > 0) shown.add(slashKey(p));
    }
  } catch (e) {
    throw refused(e, explain(e, `${prop} in Search Console`, SC_API, who));
  }
  try {
    const old = JSON.parse(readFileSync(out, "utf8"));
    if (old?.source === "google-index" && old.site === origin.origin) saved = old;
  } catch {}
  mkdirSync(dirname(out), { recursive: true });
  const r = await checkIndex(
      { g, E: g.E, prop, who, notes, origin },
      { crawl, wanted, shown, saved, max, save: x => replaceFile(out, JSON.stringify(x, null, 2)) },
    ),
    n = r.counts;
  console.log(
    `google: ${prop} · ${n.pages} pages: ${n.indexed} in Google (${n.shown} of them showed in Search in the last 4 weeks), ${n.notIndexed} not, ${n.left} not asked yet · wrote ${out}`,
  );
  for (const x of r.reasons) console.log(`  ${x.count} · ${x.reason}`);
  for (const x of r.notes) console.log("note: " + x);
  return 0;
}

const USAGE = `usage: node google.mjs connect [--client-file client_secret.json | --service-account key.json] [--no-browser] [--print-url] [--paste]
       node google.mjs guide | status | disconnect
       node google.mjs fetch --site https://www.example.com [--days 90] [--ga4-property <id>] [--crawl seo-audit/seo-crawl.json] [--inspect pages.txt] [--inspect-urls /a/,/b/] [--brand "Acme|Acme Ltd"] [--out seo-audit/google.json]
       node google.mjs index --site https://www.example.com [--crawl seo-audit/seo-crawl.json] [--max 1800] [--out seo-audit/google-index.json]
       node google.mjs submit-sitemap --site https://www.example.com --sitemap https://www.example.com/sitemap.xml [--yes] [--no-browser] [--print-url]`;

const COMMANDS = {
  connect,
  status,
  disconnect,
  fetch: fetchCli,
  index: indexCli,
  "submit-sitemap": args => submitSitemap(args, USAGE),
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
  "max",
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
