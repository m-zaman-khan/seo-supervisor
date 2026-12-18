#!/usr/bin/env node
// @ts-check
// Pages to improve, merge, keep out of Google or remove, from the files an audit already wrote. Reads local files only.
// Google: "deleting the unhelpful content can help the good content on your site perform better", but "Deleting
// content is a last resort": so removal is suggested only for a page nothing points to and nobody finds, and the
// owner decides each one. https://developers.google.com/search/docs/appearance/core-updates
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isMain } from "./lib/is-main.mjs";
import { parseArgs } from "./lib/args.mjs";
import { runMain } from "./lib/cli.mjs";
import { slashKey } from "./google/search-console.mjs";

// Pages visitors need whatever search says; never suggested for removal. A local list.
const UTILITY =
  /(^|\/)(contact|about|privacy|terms|legal|cookies?|imprint|impressum|cart|basket|checkout|account|login|log-in|sign-?in|sign-?up|register|search)(\/|$|\.|-)/i;
const NEW_DAYS = 90, // younger pages haven't had time to be found (local line)
  MANY_LINKS = 10; // linked from this many of the site's pages, visitors use it (local line)
const ORDER = ["remove", "merge", "noindex", "improve"];
const pathOf = u => {
  try {
    const x = new URL(u);
    return slashKey(x.pathname + x.search);
  } catch {
    return null;
  }
};
const n = x => (Number.isFinite(Number(x)) ? Number(x) : 0);
const plural = (k, w) => `${k.toLocaleString("en-US")} ${w}${k === 1 ? "" : "s"}`;

/**
 * @param {{ crawl: any, google?: any, index?: any, links?: any, keys?: any }} files the audit's own files, parsed
 * @returns {{ source: string, site: string | null, date: string, counts: Record<string, number>, pages: any[], notes: string[] }}
 */
export function cleanupList({ crawl, google = null, index = null, links = null, keys = null }) {
  const notes = [],
    by = (m, f) =>
      new Map(Object.entries(m || {}).map(([k, v]) => [pathOf(new URL(k, "https://x.invalid").href), f(v)]));
  const traffic = by(google?.traffic, v => v),
    ga = by(google?.analytics, v => v),
    // Over 25,000 pages Search Console's list is cut, so a page missing from it may have impressions.
    seen = google?.traffic && Object.keys(google.traffic).length < 25000;
  if (!google)
    notes.push(
      "Search Console isn't connected, so no page is suggested for removal: without its numbers nothing shows that a page goes unfound.",
    );
  const verdicts = new Map(Object.entries(index?.pages || {}).map(([u, v]) => [pathOf(u), v]));
  const outside = new Map(),
    addLinks = (u, k) => {
      const p = pathOf(u);
      if (p) outside.set(p, (outside.get(p) || 0) + Math.max(1, n(k)));
    };
  for (const r of links?.links?.pages || []) addLinks(r?.url, r?.links ?? r?.count);
  for (const r of keys?.bing?.backlinks?.pages || []) addLinks(r?.url, r?.count);
  const ev = check =>
    [...(crawl.findings || []), ...(google?.findings || [])]
      .filter(f => f?.check === check)
      .flatMap(f => f.evidence || []);
  const thin = new Set(["thin-page", "no-own-text"].flatMap(ev).map(e => pathOf(e.url)));
  // Pairs: near-duplicates name the other page; competing pages list every page sharing the search.
  const partner = new Map(),
    pair = (a, b, why) => {
      if (a && b && a !== b) {
        partner.set(a, partner.get(a) || { other: b, why });
        partner.set(b, partner.get(b) || { other: a, why });
      }
    };
  for (const e of ev("near-duplicate")) {
    const m = /(\d+)% shared with (\S+)/.exec(e.detail || "");
    if (m) pair(pathOf(e.url), pathOf(m[2]), `${m[1]}% the same as`);
  }
  for (const e of ev("query-competition")) {
    const q = /^“([^”]+)”/.exec(e.detail || "")?.[1],
      paths = [...String(e.detail || "").matchAll(/(\/[^\s(]*) \(/g)].map(m => slashKey(m[1]));
    for (const p of paths.slice(1)) pair(paths[0], p, `competes for “${q}” with`);
  }
  // Matched without the trailing slash; shown as the crawl wrote it.
  const real = new Map(
      (crawl.pages || []).map(pg => [pathOf(pg.url), new URL(pg.url).pathname + new URL(pg.url).search]),
    ),
    shown = k => real.get(k) ?? k;
  const crawled = new Date(crawl.crawledAt || Date.now()).getTime(),
    clicksOf = p => n(traffic.get(p)?.clicks);
  const pages = [];
  for (const pg of crawl.pages || []) {
    const p = pathOf(pg.url);
    if (!p || p === "/" || UTILITY.test(p) || pg.status !== 200 || pg.noindex) continue;
    if (pg.canonical && pathOf(pg.canonical) !== p) continue;
    if (pg.lastmod && crawled - Date.parse(pg.lastmod) < NEW_DAYS * 864e5) continue;
    const t = traffic.get(p),
      v = verdicts.get(p),
      left = v && v.verdict !== "PASS",
      twin = partner.get(p),
      isThin = thin.has(p);
    if (!isThin && !twin && !left) continue;
    const impressions = n(t?.impressions),
      backlinks = outside.get(p) || 0,
      keyEvents = n(ga.get(p)?.keyEvents);
    const facts = [
      google &&
        (t
          ? `${plural(clicksOf(p), "click")} and ${plural(impressions, "impression")} in Google in ${String(google.period || "the period").toLowerCase()}`
          : seen
            ? `no impressions in Google in ${String(google.period || "the period").toLowerCase()}`
            : null),
      isThin && `${plural(n(pg.mainWords ?? pg.words), "word")} of its own`,
      left && `Google: ${v.coverageState || "not indexed"}`,
      twin && `${twin.why} ${shown(twin.other)}`,
      backlinks && plural(backlinks, "link") + " from other sites",
      n(pg.linksIn) && `${n(pg.linksIn)} of the site's pages link to it`,
      keyEvents && `Google Analytics: ${plural(keyEvents, "key event")}`,
    ].filter(Boolean);
    let action;
    if (twin && clicksOf(twin.other) > clicksOf(p)) action = "merge";
    else if (twin)
      continue; // the stronger of the two stays; the other is listed
    else if (clicksOf(p) || impressions || backlinks || keyEvents) action = "improve";
    else if (n(pg.linksIn) >= MANY_LINKS) action = "noindex";
    else if (!google || !seen) action = "improve";
    else action = "remove";
    pages.push({ path: shown(p), url: pg.url, action, ...(action === "merge" && { into: shown(twin.other) }), facts });
  }
  pages.sort((a, b) => ORDER.indexOf(a.action) - ORDER.indexOf(b.action) || a.path.localeCompare(b.path));
  const counts = Object.fromEntries(ORDER.map(a => [a, pages.filter(p => p.action === a).length]));
  return {
    source: "page-cleanup",
    site: crawl.siteOrigin || null,
    date: String(crawl.crawledAt || new Date().toISOString()).slice(0, 10),
    counts,
    pages,
    notes,
  };
}

const USAGE = "usage: node page-cleanup.mjs [--crawl seo-audit/seo-crawl.json] [--out seo-audit/page-cleanup.json]";
async function main(argv) {
  const args = parseArgs(argv, { flags: ["crawl", "out"], booleans: [], positionals: 0, usage: USAGE }),
    crawlFile = resolve(typeof args.crawl === "string" ? args.crawl : "seo-audit/seo-crawl.json"),
    dir = dirname(crawlFile),
    read = f => {
      try {
        return JSON.parse(readFileSync(join(dir, f), "utf8"));
      } catch {
        return null;
      }
    };
  const crawl = read(crawlFile.slice(dir.length + 1));
  if (!Array.isArray(crawl?.pages))
    throw new Error(`page-cleanup: there's no crawl at ${crawlFile}. Run seo-crawl.mjs first.`);
  const r = cleanupList({
    crawl,
    google: read("google.json"),
    index: read("google-index.json"),
    links: read("links.json"),
    keys: read("keys.json"),
  });
  const out = resolve(typeof args.out === "string" ? args.out : join(dir, "page-cleanup.json"));
  writeFileSync(out, JSON.stringify(r, null, 2));
  const c = r.counts;
  console.log(
    `page-cleanup: ${c.remove} to remove, ${c.merge} to merge, ${c.noindex} to keep out of Google, ${c.improve} to improve · wrote ${out}`,
  );
  console.log("Each one is your decision: nothing is changed until you say which.");
  for (const x of r.notes) console.log("note: " + x);
  return 0;
}

if (isMain(import.meta.url)) await runMain(() => main(process.argv.slice(2)));
