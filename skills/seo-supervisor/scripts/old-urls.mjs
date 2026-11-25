#!/usr/bin/env node
// @ts-check
// The old site's URL list for seo-crawl.mjs --urls, from Search Console, the old sitemaps, a Pages export, the logs
// or an old crawl.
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
import { bare, daysOf, pagePath, periodOf, readRows, refused, searchConsole } from "./google/search-console.mjs";

const UA = "seo-supervisor-crawler/" + VERSION;
const USAGE = `usage: node old-urls.mjs --site https://www.example.com [--google [--days 480]] [--sitemap [<url>]]
         [--pages Pages.csv] [--logs access.log] [--crawl old-seo-crawl.json]
         [--suggest seo-audit/seo-crawl.json] [--out seo-audit/old-urls.csv]

The old site's addresses, most clicked first, as a CSV for seo-crawl.mjs --urls (old,new,clicks).
Fill in the new column to make it a redirect map. Give one source or more:
  --google           Search Console's pages for the last 16 months, with their clicks (sign in
                     first: node google.mjs connect)
  --days <n>         with --google, fewer days than 480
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
  --site <address>   the old site: needed for --google, --sitemap and --logs; with --pages or
                     --crawl, only its addresses are kept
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

/** rows: { url, clicks, to?, suggested? }, most clicked first, one per host and path (www and http variants as one);
 * to is the new address an old crawl gave, and suggested the new crawl's guess where there's none. incomplete says why
 * the sitemaps don't cover the old site, or is null.
 * @param {{ site?: string | null, google?: boolean, days?: number | string, sitemap?: string | boolean | null, pages?: string | null, logs?: string[], crawl?: string | null, suggest?: string | null, home?: string, endpoints?: any, pageSize?: number }} o */
export async function oldUrlList({
  site = null,
  google = false,
  days = 480,
  sitemap = null,
  pages = null,
  logs = [],
  crawl = null,
  suggest = null,
  home,
  endpoints,
  pageSize = 25000,
}) {
  const host = site ? new URL(site).hostname : null,
    byPath = new Map(),
    notes = [],
    counts = { google: 0, sitemap: 0, pages: 0, logs: 0, crawl: 0, files: 0 };
  // Variants of one page add up within a source; across sources the larger count stands.
  const put = (u, clicks, from, to = null) => {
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
      byPath.set(key, { url: x.origin + path, clicks, from, to });
      counts[from]++;
      return true;
      return true;
    } else if (clicks != null)
      had.clicks = had.from === from ? (had.clicks ?? 0) + clicks : Math.max(had.clicks ?? 0, clicks);
    if (had && to) had.to ??= to;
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
  let pick = /** @type {(old: string) => string | null} */ (() => null);
  if (suggest) pick = crawlSuggester(readCrawl(suggest, "--suggest", "the new site's"));
  const rows = [...byPath.values()]
    .sort((a, b) => (b.clicks ?? -1) - (a.clicks ?? -1))
    .map(({ url, clicks, to }) => ({ url, clicks, ...(to ? { to } : {}), suggested: to ? null : pick(url) }));
  if (rows.length > 1000)
    notes.push(
      "seo-crawl.mjs tests up to 2,000 addresses: the first 1,000 old URLs here, each with and without its trailing slash (2,000 with --old-origin). They're sorted by clicks, so the most clicked come first.",
    );
  return { rows, counts, notes, incomplete };
}

const cell = s => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
// The old site's own redirect target wins over a suggestion.
const newOf = r => r.to ?? (r.suggested ? `suggested: ${r.suggested}` : "");
export const csvOf = rows =>
  ["old,new,clicks", ...rows.map(r => `${cell(r.url)},${cell(newOf(r))},${r.clicks ?? ""}`)].join("\n") + "\n";

if (isMain(import.meta.url))
  await runMain(async () => {
    const a = parseArgs(process.argv.slice(2), {
      flags: ["site", "days", "sitemap", "pages", "crawl", "suggest", "out"],
      booleans: ["google"],
      lists: ["logs"],
      positionals: 0,
      usage: USAGE,
    });
    const str = k => (typeof a[k] === "string" ? a[k] : null),
      site = str("site"),
      web = site && URL.canParse(site) && /^https?:$/.test(new URL(site).protocol),
      logs = a.logs || [];
    if (logs.some(v => typeof v !== "string")) throw new Fail(USAGE);
    if (
      !(a.google || a.sitemap || str("pages") || str("crawl") || logs.length) ||
      ((a.google || a.sitemap || logs.length || site) && !web)
    )
      throw new Fail(USAGE);
    warnProxy();
    const r = await oldUrlList({
      site,
      google: !!a.google,
      days: a.days ?? 480,
      sitemap: a.sitemap ?? null,
      pages: str("pages"),
      logs,
      crawl: str("crawl"),
      suggest: str("suggest"),
    });
    const out = resolve(str("out") || "seo-audit/old-urls.csv");
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, csvOf(r.rows));
    const from = [
      a.google && `Search Console ${r.counts.google}`,
      str("pages") && `the Pages export ${r.counts.pages}`,
      logs.length && `the server logs ${r.counts.logs}`,
      str("crawl") && `the old crawl ${r.counts.crawl}${r.counts.files ? `, ${r.counts.files} of them files` : ""}`,
      a.sitemap && `the sitemaps ${r.counts.sitemap}${r.incomplete ? "" : ", every sitemap file loaded"}`,
    ].filter(Boolean);
    const sug = str("suggest") ? `, ${r.rows.filter(x => x.suggested).length} with a suggested new URL` : "";
    console.log(`old-urls: ${r.rows.length} old URLs (${from.join("; ")})${sug} · wrote ${out}`);
    for (const n of r.notes) console.log("note: " + n);
    if (r.incomplete) {
      console.log(`old-urls: ${r.incomplete}`);
      return 1;
    }
    return 0;
  });
