// @ts-check
// A live site's sitemaps read on their own, without a crawl: robots.txt's Sitemap: lines, else /sitemap.xml.
import { parseRobots } from "../lib/robots.mjs";
import { findSitemaps } from "../checks/sitemap.mjs";
import { VERSION } from "../update-check.mjs";
import { createFetcher } from "./fetch.mjs";

export const UA = "seo-supervisor-crawler/" + VERSION;

/** @param {string} origin @param {string[]} notes @param {string[]} [named] sitemaps to read instead */
export async function siteSitemaps(origin, notes, named = []) {
  const f = createFetcher({ startOrigin: origin, ua: UA, toCrawl: u => u });
  let urls = named;
  if (!urls.length) {
    const r = await f.follow(origin + "/robots.txt", undefined, 5);
    if (r.status === 200 && !/^\s*</.test(r.body)) urls = parseRobots(r.body).sitemaps;
  }
  return findSitemaps(urls.length ? urls : [origin + "/sitemap.xml"], urls.length > 0, {
    startOrigin: origin,
    notes,
    fetchSitemap: f.fetchSitemap,
    toCrawl: u => u,
    conc: 2,
  });
}
