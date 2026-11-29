#!/usr/bin/env node
// @ts-check
// The old site's URL list for seo-crawl.mjs --urls, from Search Console, GA4, the old sitemaps, a Pages export, the
// logs, an old crawl or, as a last resort, Common Crawl.
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createInterface } from "node:readline";
import { pipeline } from "node:stream";
import { createGunzip } from "node:zlib";
import { isMain } from "./lib/is-main.mjs";
import { parseArgs } from "./lib/args.mjs";
import { Fail, runMain, warnProxy } from "./lib/cli.mjs";
import { parseCsv } from "./lib/csv.mjs";
import { parseRobots } from "./lib/robots.mjs";
import { createFetcher, mapOrigin, slashOnly, urlOr } from "./crawl/fetch.mjs";
import { findSitemaps } from "./checks/sitemap.mjs";
import { FILE, PROBE, parseLogLines } from "./log-scan.mjs";
import { VERSION } from "./update-check.mjs";
import { crawlSuggester } from "./lib/suggest.mjs";
import { siteUrls } from "./commoncrawl.mjs";
import { GA, SCOPES, explain, session, whoOf } from "./google/session.mjs";
import {
  bare,
  daysAgo,
  daysOf,
  pagePath,
  periodOf,
  readRows,
  refused,
  searchConsole,
} from "./google/search-console.mjs";

const UA = "seo-supervisor-crawler/" + VERSION;
const GA_API = {
  name: "Google Analytics Data API",
  where: "Google Analytics → Admin → Property access management",
};
const USAGE = `usage: node old-urls.mjs --site https://www.example.com [--google [--days 480]] [--ga4 <id>]
         [--sitemap [<url>]] [--pages Pages.csv] [--logs access.log] [--crawl old-seo-crawl.json]
         [--common-crawl [--yes]] [--suggest seo-audit/seo-crawl.json]
         [--out seo-audit/old-urls.csv]

The old site's addresses, most clicked first, as a CSV for seo-crawl.mjs --urls (old,new,clicks,
and sessions with --ga4).
Fill in the new column to make it a redirect map. Give one source or more:
  --google           Search Console's pages for the last 16 months, with their clicks (sign in
                     first: node google.mjs connect)
  --days <n>         with --google or --ga4, fewer days than 480
  --ga4 <id>         the landing pages of the old site's visits in Google Analytics 4, from every
                     channel, with their sessions (the property ID: node google.mjs status)
  --sitemap [<url>]  every address in the old sitemaps: robots.txt's Sitemap: lines, else
                     /sitemap.xml, or the sitemap named. If a sitemap file won't load, what did
                     load is written, the list is said to be incomplete, and it exits 1
  --pages <file>     a Search Console Pages export (Performance, Pages, Export, Download CSV)
  --logs <file>      the old site's access log, plain or .gz (repeat for more files): each page
                     it answered with 200 or 304, most requested first
  --crawl <file>     an earlier seo-crawl.json of the old site: its pages, the images, PDFs, videos,
                     stylesheets and scripts they load or link (a move redirects those too), the
                     addresses that redirected there, and WordPress's /?p=N shortlinks, each with
                     where the old site sent it as its new address (change it where that page moved)
  --common-crawl     a last resort, used only when the other sources found nothing: the old
                     site's addresses in Common Crawl's newest crawls. This sends the domain name
                     to Common Crawl (index.commoncrawl.org), only with --yes (a dry run without
                     it), and its list is only part of a site
  --site <address>   the old site: needed for --google, --ga4, --sitemap, --logs and
                     --common-crawl; with --pages or --crawl, only its addresses are kept
  --suggest <file>   the new site's crawl: each old URL with no new address gets "suggested: " and
                     the new page whose address and title share most of its words (our own guess).
                     seo-crawl.mjs --urls skips a suggested URL until you delete "suggested: "
  --out <file>       where the list is written (default seo-audit/old-urls.csv)`;

const fileWhy = f =>
  f.status !== 200
    ? f.status
      ? `status ${f.status}`
      : "no answer"
    : f.html
      ? "an HTML page"
      : `not valid XML: ${f.invalid}`;

/** rows: { url, clicks, sessions, to?, suggested }, most clicked first, one per host and path (www and http variants
 * as one); sessions come from GA4, to is the new address an old crawl gave, and suggested the new crawl's guess where
 * there's none. incomplete says why the sitemaps don't cover the old site, or is null.
 * @param {{ site?: string | null, google?: boolean, days?: number | string, ga4?: string | null, sitemap?: string | boolean | null, pages?: string | null, logs?: string[], crawl?: string | null, commonCrawl?: boolean, yes?: boolean, cc?: any, suggest?: string | null, home?: string, endpoints?: any, pageSize?: number }} o */
export async function oldUrlList({
  site = null,
  google = false,
  days = 480,
  ga4 = null,
  sitemap = null,
  pages = null,
  logs = [],
  crawl = null,
  commonCrawl = false,
  yes = false,
  cc = {},
  suggest = null,
  home,
  endpoints,
  pageSize = 25000,
}) {
  const host = site ? new URL(site).hostname : null,
    byPath = new Map(),
    notes = [],
    counts = { google: 0, ga4: 0, sitemap: 0, pages: 0, logs: 0, crawl: 0, files: 0, commoncrawl: 0 };
  // Variants of one page add up within a source; across sources the larger count stands. Sessions come from GA4 only.
  const put = (u, clicks, from, to = null, sessions = null) => {
    let x;
    try {
      x = new URL(u);
    } catch {
      return;
    }
    const path = /^https?:$/.test(x.protocol) ? pagePath(u, host || x.hostname) : null;
    if (path == null) return;
    const key = bare(x.hostname) + path,
      had = byPath.get(key);
    if (!had) {
      byPath.set(key, { url: x.origin + path, clicks, sessions, from, to });
      counts[from]++;
      return true;
    }
    if (clicks != null) had.clicks = had.from === from ? (had.clicks ?? 0) + clicks : Math.max(had.clicks ?? 0, clicks);
    if (sessions != null) had.sessions = (had.sessions ?? 0) + sessions;
    if (to) had.to ??= to;
  };
  const readCrawl = (file, flag, which) => {
    let c = null;
    try {
      c = JSON.parse(readFileSync(file, "utf8"));
    } catch {}
    if (!Array.isArray(c?.pages))
      throw new Fail(`old-urls: ${file} isn't a crawl from seo-crawl.mjs. Give ${flag} ${which} seo-crawl.json.`);
    return c;
  };
  if (google) {
    days = daysOf(days, "old-urls");
    const sc = await searchConsole({ site, home, endpoints }),
      { startDate, endDate } = periodOf(days);
    let rows;
    try {
      rows = await readRows(
        body => sc.query({ startDate, endDate, type: "web", ...body }),
        ["page"],
        {},
        pageSize,
        notes,
      );
    } catch (e) {
      throw refused(e, sc.explain(e));
    }
    for (const r of rows) put(r.keys[0], r.clicks, "google");
  }
  // Every channel: bookmarks and other sites' links bring visitors to old URLs too. GA4 gives the host and path only.
  // https://developers.google.com/search/docs/crawling-indexing/site-move-with-url-changes#prepare-url-mapping
  // https://developers.google.com/analytics/devguides/reporting/data/v1/api-schema
  if (ga4) {
    days = daysOf(days, "old-urls");
    const g = session({ home, endpoints }),
      s = g.store(),
      prop = String(ga4).replace(/^properties\//, "");
    if (!(s.scope || SCOPES.join(" ")).includes(GA))
      throw new Fail(
        "old-urls: Google Analytics wasn't included when you signed in. Run node google.mjs connect again and leave the Google Analytics box ticked.",
      );
    if (!/^\d+$/.test(prop))
      throw new Fail(
        `old-urls: --ga4 needs the GA4 property's ID, a number (node google.mjs status lists them; got ${ga4}).`,
      );
    let rep;
    try {
      rep = await g.call(`${g.E.analyticsData}/properties/${prop}:runReport`, {
        dateRanges: [{ startDate: daysAgo(days), endDate: daysAgo(1) }],
        dimensions: [{ name: "hostName" }, { name: "landingPagePlusQueryString" }],
        metrics: [{ name: "sessions" }],
        orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
        limit: 25000,
      });
    } catch (e) {
      throw refused(e, explain(e, `Google Analytics property ${prop}`, GA_API, whoOf(s)));
    }
    const scheme = new URL(site).protocol;
    for (const r of rep.rows || []) {
      const [h, p] = (r.dimensionValues || []).map(v => v?.value);
      if (h && p?.startsWith("/"))
        put(`${scheme}//${h}${p}`, null, "ga4", null, Number(r.metricValues?.[0]?.value) || 0);
    }
    if (rep.rowCount > 25000)
      notes.push(
        `Google Analytics has ${rep.rowCount} landing pages for the period; only the 25,000 most visited were read.`,
      );
  }
  if (pages) {
    const rows = parseCsv(readFileSync(pages, "utf8")).map(r => Object.values(r));
    if (!rows.length || !rows.every(v => /^https?:\/\//i.test(v[0] || "")))
      throw new Fail(
        `old-urls: ${pages} isn't a Search Console Pages export. Expected a column of page addresses first, then Clicks, as Search Console's Export → Download CSV writes it.`,
      );
    // Clicks only when the second column is a count: the Page indexing export has dates there.
    for (const v of rows) put(v[0], /^[\d.,\s]+$/.test(v[1] || "") ? Number(v[1].replace(/\D/g, "")) : null, "pages");
  }
  if (logs.length) {
    // Google's site-move guide names server logs as the place to find the most visited URLs.
    // https://developers.google.com/search/docs/crawling-indexing/site-move-with-url-changes
    const origin = new URL(site).origin,
      requests = new Map();
    let read = 0;
    for (const f of logs) {
      if (!existsSync(f)) throw new Fail(`old-urls: ${f} doesn't exist. Pass an access log or a .gz of one.`);
      const input = f.endsWith(".gz") ? pipeline(createReadStream(f), createGunzip(), () => {}) : createReadStream(f);
      try {
        for await (const line of createInterface({ input, crlfDelay: Infinity }))
          for (const r of parseLogLines(line)) {
            read++;
            const page = r.path.split("?")[0],
              p = pagePath(origin + r.path, host);
            if (p == null || FILE.test(page) || PROBE.test(page) || !/^(GET|HEAD)?$/i.test(r.method ?? "")) continue;
            if ((r.status >= 200 && r.status < 300) || r.status === 304) requests.set(p, (requests.get(p) || 0) + 1);
          }
      } catch (e) {
        throw new Fail(`old-urls: couldn't read ${f}: ${e.message}`);
      }
    }
    if (!read)
      throw new Fail(
        `old-urls: ${logs.join(", ")} isn't an access log: no line is Apache/Nginx combined or common log format, or JSON lines with a path or url and a status.`,
      );
    // Requests aren't clicks, so the column stays empty; the stable sort by clicks below keeps this order.
    for (const [p] of [...requests].sort((a, b) => b[1] - a[1])) put(origin + p, null, "logs");
  }
  // WordPress answers each /?p=N shortlink with a 301 to its post, so they're old URLs too. The new address is where
  // the old site sent each one, on its public origin.
  // https://developer.wordpress.org/reference/functions/wp_get_shortlink/
  // https://developer.wordpress.org/reference/functions/redirect_canonical/
  if (crawl) {
    let c = null;
    try {
      c = JSON.parse(readFileSync(crawl, "utf8"));
    } catch (e) {
      if (e.code) throw e; // a file that can't be opened: runMain says why
    }
    if (!Array.isArray(c?.pages))
      throw new Fail(
        `old-urls: ${crawl} isn't a seo-crawl.json. Crawl the old site first: node seo-crawl.mjs --url <old site>.`,
      );
    const crawled = urlOr(c.startUrl)?.origin ?? "",
      origin = c.siteOrigin || (site ? new URL(site).origin : crawled),
      pub = u => mapOrigin(u, crawled, origin),
      newOf = u => {
        const x = urlOr(pub(u));
        return !x ? null : x.origin === origin ? x.pathname + x.search : x.href;
      };
    for (const r of c.redirects || [])
      if (typeof r?.from === "string" && !(r.to && slashOnly(r.from, r.to)))
        put(pub(r.from), null, "crawl", r.to ? newOf(r.to) : null);
    for (const p of c.pages) {
      const s = typeof p?.shortlink === "string" && urlOr(pub(p.shortlink));
      if (s && /^\?p=\d+$/.test(s.search) && bare(s.hostname) === bare(urlOr(pub(p.url))?.hostname ?? ""))
        put(s.href, null, "crawl", newOf(p.url));
    }
    for (const p of c.pages) if ((p.status ?? 200) === 200) put(pub(p.url), null, "crawl");
    for (const f of Array.isArray(c.files) ? c.files : [])
      if (typeof f?.url === "string" && put(pub(f.url), null, "crawl")) counts.files++;
  }
  let incomplete = null;
  if (sitemap) {
    const origin = new URL(site).origin,
      f = createFetcher({ startOrigin: origin, ua: UA, toCrawl: u => u });
    let urls = typeof sitemap === "string" ? [new URL(sitemap, origin).href] : [];
    if (!urls.length) {
      const r = await f.follow(origin + "/robots.txt", undefined, 5);
      if (r.status === 200 && !/^\s*</.test(r.body)) urls = parseRobots(r.body).sitemaps;
    }
    const sm = await findSitemaps(urls.length ? urls : [origin + "/sitemap.xml"], urls.length > 0, {
      startOrigin: origin,
      notes,
      fetchSitemap: f.fetchSitemap,
      toCrawl: u => u,
      conc: 2,
    });
    for (const e of sm.entries) put(e.loc, null, "sitemap");
    // Fail closed: a sitemap file that didn't load holds an unknown number of old URLs.
    const why = [
      ...sm.files.filter(x => x.status !== 200 || x.invalid || x.html).map(x => `${x.url} (${fileWhy(x)})`),
      sm.filesLeft && "sitemap files past the first 60, which weren't read",
      sm.cut && "addresses past the first 200,000, which weren't read",
      !sm.entries.length && "no sitemap listed any address",
    ].filter(Boolean);
    if (why.length)
      incomplete = `The old sitemaps didn't all load: ${why.join("; ")}. So this list is missing their addresses and doesn't cover the whole old site. Fix the sitemap, or name one that loads with --sitemap <url>, or add --google or --pages.`;
  }
  if (commonCrawl && byPath.size)
    notes.push(
      `Common Crawl wasn't asked: the other sources found ${byPath.size} old URLs, and it's only a last resort.`,
    );
  else if (commonCrawl && !yes)
    notes.push(
      `Common Crawl wasn't asked (dry run): with --yes it sends ${new URL(site).hostname.replace(/^www\./, "")} to Common Crawl's index (index.commoncrawl.org) to list the addresses it saved. Re-run with --yes once the owner agrees.`,
    );
  else if (commonCrawl) {
    const r = await siteUrls(site, cc);
    for (const u of r.urls) put(u, null, "commoncrawl");
    notes.push(...r.notes);
    if (r.crawl)
      notes.push(
        `Common Crawl's ${r.crawl} crawl had ${counts.commoncrawl} of the old site's addresses${r.capped ? " in the first index lines read" : ""}. Its crawler saves only part of a site, so this list isn't the whole old site.`,
      );
  }
  let pick = /** @type {(old: string) => string | null} */ (() => null);
  if (suggest) pick = crawlSuggester(readCrawl(suggest, "--suggest", "the new site's"));
  const rows = [...byPath.values()]
    .sort((a, b) => (b.clicks ?? -1) - (a.clicks ?? -1) || (b.sessions ?? -1) - (a.sessions ?? -1))
    .map(({ url, clicks, sessions, to }) => ({
      url,
      clicks,
      sessions,
      ...(to ? { to } : {}),
      suggested: to ? null : pick(url),
    }));
  if (rows.length > 1000)
    notes.push(
      "seo-crawl.mjs tests up to 2,000 addresses: the first 1,000 old URLs here, each with and without its trailing slash (2,000 with --old-origin). They're sorted by clicks, so the most clicked come first.",
    );
  return { rows, counts, notes, incomplete };
}

const cell = s => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
// The old site's own redirect target wins over a suggestion.
const newOf = r => r.to ?? (r.suggested ? `suggested: ${r.suggested}` : "");
export const csvOf = rows => {
  const ga = rows.some(r => r.sessions != null);
  return (
    [
      ga ? "old,new,clicks,sessions" : "old,new,clicks",
      ...rows.map(r => `${cell(r.url)},${cell(newOf(r))},${r.clicks ?? ""}${ga ? `,${r.sessions ?? ""}` : ""}`),
    ].join("\n") + "\n"
  );
};

if (isMain(import.meta.url))
  await runMain(async () => {
    const a = parseArgs(process.argv.slice(2), {
      flags: ["site", "days", "ga4", "sitemap", "pages", "crawl", "suggest", "out"],
      booleans: ["google", "common-crawl", "yes"],
      lists: ["logs"],
      positionals: 0,
      usage: USAGE,
    });
    const str = k => (typeof a[k] === "string" ? a[k] : null),
      site = str("site"),
      web = site && URL.canParse(site) && /^https?:$/.test(new URL(site).protocol),
      logs = a.logs || [];
    if (logs.some(v => typeof v !== "string")) throw new Fail(USAGE);
    const online = a.google || "ga4" in a || a.sitemap || a["common-crawl"] || logs.length;
    if (!(online || str("pages") || str("crawl")) || ((online || site) && !web)) throw new Fail(USAGE);
    warnProxy();
    const r = await oldUrlList({
      site,
      google: !!a.google,
      days: a.days ?? 480,
      ga4: str("ga4"),
      sitemap: a.sitemap ?? null,
      pages: str("pages"),
      logs,
      crawl: str("crawl"),
      commonCrawl: !!a["common-crawl"],
      yes: !!a.yes,
      suggest: str("suggest"),
    });
    const out = resolve(str("out") || "seo-audit/old-urls.csv");
    // The owner fills in the new column: a rerun keeps what they wrote, and the old URLs this run didn't find.
    const kept = existsSync(out)
        ? parseCsv(readFileSync(out, "utf8")).filter(x => x.old && x.new && !x.new.startsWith("suggested:"))
        : [],
      given = new Map(kept.map(x => [x.old, x.new])),
      found = new Set(r.rows.map(x => x.url));
    const rows = [
      ...r.rows.map(x => (given.has(x.url) ? { ...x, to: given.get(x.url) } : x)),
      ...kept
        .filter(x => !found.has(x.old))
        .map(x => ({ url: x.old, to: x.new, clicks: x.clicks || null, sessions: x.sessions || null })),
    ];
    if (kept.length) r.notes.push(`kept the ${kept.length} new URLs already filled in ${out}`);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, csvOf(rows));
    const from = [
      a.google && `Search Console ${r.counts.google}`,
      str("ga4") && `GA4 ${r.counts.ga4}`,
      str("pages") && `the Pages export ${r.counts.pages}`,
      logs.length && `the server logs ${r.counts.logs}`,
      str("crawl") && `the old crawl ${r.counts.crawl}${r.counts.files ? `, ${r.counts.files} of them files` : ""}`,
      a.sitemap && `the sitemaps ${r.counts.sitemap}${r.incomplete ? "" : ", every sitemap file loaded"}`,
      a["common-crawl"] && `Common Crawl ${r.counts.commoncrawl}`,
    ].filter(Boolean);
    const sug = str("suggest") ? `, ${r.rows.filter(x => x.suggested).length} with a suggested new URL` : "";
    console.log(`old-urls: ${rows.length} old URLs (${from.join("; ")})${sug} · wrote ${out}`);
    for (const n of r.notes) console.log("note: " + n);
    if (r.incomplete) {
      console.log(`old-urls: ${r.incomplete}`);
      return 1;
    }
    return 0;
  });
