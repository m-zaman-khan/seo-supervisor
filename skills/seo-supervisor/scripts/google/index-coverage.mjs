// @ts-check
// google.mjs index: every page the site wants in Google, asked in URL Inspection over as many runs as Google's daily
// limit needs, with the ones Google left out grouped by its reason. Google's Page indexing report has no API.
import { setTimeout as sleep } from "node:timers/promises";
import { explain } from "./session.mjs";
import { SC_API, bare, slashKey } from "./search-console.mjs";
import { inspectUrl, liveLabels, pathOnly, stops, unread } from "./inspection.mjs";
import { NOT_INDEXED, notIndexedLine } from "./findings.mjs";
import { findingOf } from "../lib/findings.mjs";

// Google allows 2,000 a day per property and 600 a minute. 200 a day are left for fetch and the owner; four workers
// that each wait half a second make at most 480 a minute.
// https://developers.google.com/webmaster-tools/limits
export const A_RUN = 1800;
const WORKERS = 4,
  FRESH = 30, // days an indexed page's answer is kept (local line)
  SAVE_EVERY = 100;
const key = u => slashKey(pathOnly(u) || "");

/**
 * The pages the site wants in Google, as live addresses, shallowest and most linked first: crawled pages that answer
 * 200, allow indexing and name no other canonical, then the sitemap's pages the crawl never read.
 * @param {any} crawl @param {URL} origin @param {string[]} [listed] the sitemap's addresses
 */
export function wantedPages(crawl, origin, listed = []) {
  const read = new Set(
      [...crawl.pages, ...(crawl.errors || []), ...(crawl.redirects || []).map(r => ({ url: r.from }))].map(p =>
        key(p.url),
      ),
    ),
    open = crawl.pages
      .filter(p => p.status === 200 && !p.noindex && (!p.canonical || key(p.canonical) === key(p.url)))
      .sort((a, b) => (a.depth ?? 99) - (b.depth ?? 99) || (b.linksIn || 0) - (a.linksIn || 0))
      .map(p => pathOnly(p.url)),
    more = listed
      .filter(u => URL.canParse(u) && bare(new URL(u).hostname) === bare(origin.hostname) && !read.has(key(u)))
      .map(pathOnly);
  return [...new Set([...open, ...more])].filter(Boolean).map(p => new URL(String(p), origin).href);
}

/**
 * @param {any} c { g, E, prop, who, notes, origin }
 * @param {{ crawl: any, wanted: string[], shown?: Set<string>, saved?: any, max?: number, today?: string, pause?: number, save?: (r: any) => void }} o
 *   shown: the slash-less paths Google showed lately; saved: the last run's result; save: called as it goes.
 */
export async function checkIndex(
  c,
  {
    crawl,
    wanted,
    shown = new Set(),
    saved = null,
    max = A_RUN,
    today = new Date().toISOString().slice(0, 10),
    pause = 500,
    save = () => {},
  },
) {
  const { prop, who, notes, origin } = c,
    { label } = liveLabels(crawl, origin),
    inSearch = u => shown.has(key(u)),
    pages = Object.fromEntries(wanted.filter(u => saved?.pages?.[u]).map(u => [u, saved.pages[u]]));
  // Never asked first, then pages that were out of Google before today, then old answers.
  const due = u => {
    const p = pages[u];
    if (!p) return 0;
    if (p.verdict !== "PASS") return p.checked < today ? 1 : 3;
    return Date.parse(today) - Date.parse(p.checked) > FRESH * 864e5 ? 2 : 3;
  };
  const todo = wanted
      .filter(u => !inSearch(u) && due(u) < 3)
      .sort((a, b) => due(a) - due(b))
      .slice(0, max),
    failed = [];
  let next = 0,
    read = 0,
    stopped = null;
  const result = () => {
    const asked = Object.entries(pages)
        .filter(([u]) => !inSearch(u))
        .map(([url, p]) => ({ url, ...p })),
      out = asked.filter(p => p.verdict !== "PASS"),
      by = Map.groupBy(out, p => p.coverageState || "no reason given"),
      fix = out.filter(p => p.label === "fix").map(notIndexedLine);
    const n = wanted.filter(inSearch).length;
    return {
      source: "google-index",
      site: origin.origin,
      property: prop,
      date: today,
      counts: {
        pages: wanted.length,
        shown: n,
        checked: asked.length,
        indexed: n + asked.length - out.length,
        notIndexed: out.length,
        left: wanted.length - n - asked.length,
      },
      reasons: [...by]
        .map(([reason, list]) => ({
          reason,
          count: list.length,
          labels: Object.fromEntries(
            ["fix", "check", "expected"]
              .map(l => [l, list.filter(p => p.label === l).length])
              .filter(([, count]) => count),
          ),
          pages: list.map(({ url, label: l, why, lastCrawlTime }) => ({ url, label: l, why, lastCrawlTime })),
        }))
        .sort((a, b) => b.count - a.count),
      findings: fix.length
        ? [
            {
              ...findingOf(
                "gsc-not-indexed",
                NOT_INDEXED,
                { count: fix.length, evidence: fix.slice(0, 100) },
                { source: "search-console", category: "Crawling & indexing" },
              ),
              id: "I-001",
            },
          ]
        : [],
      pages,
      notes,
    };
  };
  const worker = async () => {
    while (!stopped && next < todo.length) {
      const url = todo[next++],
        wait = sleep(pause);
      try {
        const { rec } = await inspectUrl(c, url);
        pages[url] = {
          verdict: rec.verdict,
          coverageState: rec.coverageState,
          ...label(rec, false),
          lastCrawlTime: rec.lastCrawlTime,
          googleCanonical: rec.googleCanonical,
          userCanonical: rec.userCanonical,
          checked: today,
        };
        if (++read % SAVE_EVERY === 0) save(result());
      } catch (e) {
        // Access refused for one page is refused for all of them.
        if (stops(e) || e.status === 403) stopped ??= e;
        else failed.push(unread(url, e));
      }
      await wait;
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));
  if (stopped)
    notes.push(`${explain(stopped, "URL Inspection in Search Console", SC_API, who)} The pages it read are kept.`);
  if (failed.length)
    notes.push(
      `URL Inspection couldn't read ${failed.length} page(s), so they're asked again next time: ${failed.slice(0, 5).join(", ")}${failed.length > 5 ? ` and ${failed.length - 5} more` : ""}.`,
    );
  const { left } = result().counts;
  if (left)
    notes.push(
      `${left} page(s) haven't been asked yet. Google allows 2,000 a day for each property, so run it again ${stopped || read >= 1000 ? "tomorrow" : "to go on"}: it starts where this run stopped.`,
    );
  const r = result();
  save(r);
  return r;
}
