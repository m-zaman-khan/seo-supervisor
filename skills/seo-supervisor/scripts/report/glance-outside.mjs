// @ts-check
// Other companies' numbers on the Search & AI tab: the sites that link to the site, and the searches it ranks for.
// They come from outside-data.json (another app's connector, or the owner's own key), so everything is escaped, and
// each card names its source and date. They never change the score.
import { esc, fmtDate, num, obj, plural, notePath } from "./format.mjs";
import { barsHtml } from "./panel.mjs";

const NOTE = "Other companies' estimates, shown with their source and date. They never change the score.";
const COMPANIES = [
  [/ahrefs/i, "Ahrefs"],
  [/semrush/i, "Semrush"],
  [/dataforseo/i, "DataForSEO"],
];
const TOP = 5;
const fin = Number.isFinite;

/** "From Ahrefs through this app's Ahrefs connector, 9 Dec 2026." @param {{ source: string, date: string }} item */
function fromLine(item) {
  const co = COMPANIES.find(([re]) => /** @type {RegExp} */ (re).test(item.source))?.[1];
  const how = !co
    ? ""
    : /own(er's)? key/i.test(item.source)
      ? " with your own key"
      : ` through this app's ${co} connector`;
  return `From ${esc(co || item.source)}${how}, ${esc(fmtDate(item.date))}.`;
}

/** The newest saved list of these kinds; of two on one day, the one saved last. @param {any[]} items @param {string[]} kinds */
const newest = (items, kinds) =>
  items
    .map((it, i) => ({ it, i }))
    .filter(({ it }) => kinds.includes(it?.kind) && Array.isArray(it.value) && it.value.length)
    .sort((a, b) => String(b.it.date).localeCompare(String(a.it.date)) || b.i - a.i)[0]?.it;

const monthYear = d => {
  const x = new Date(String(d ?? ""));
  return isNaN(x.getTime()) ? "" : x.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
};
// A site name wraps after its dots and hyphens, never mid-word.
const host = d => ({ html: `<code>${esc(d).replace(/([.-])/g, "$1<wbr>")}</code>`, md: d });

/** @param {any} raw @returns {import("./glance.mjs").Card[]} */
export function outsideCards(raw) {
  const items = Array.isArray(obj(raw.outsideData)?.items) ? raw.outsideData.items.filter(obj) : [];
  const cards = [];
  const ref = newest(items, ["refdomains"]);
  const sites = (ref?.value || [])
    .filter(obj)
    .map(r => ({
      domain: r.domain,
      dr: Number(r.domain_rating),
      links: Number(r.dofollow_links ?? r.links),
      since: r.first_seen,
    }))
    .filter(r => typeof r.domain === "string" && r.domain && fin(r.dr))
    .sort((a, b) => b.dr - a.dr)
    .slice(0, TOP);
  if (sites.length)
    cards.push({
      t: "Sites that link to you",
      lede: `Top referring domains by Domain Rating. ${fromLine(ref)}`,
      body: barsHtml(
        sites.map(r => ({
          label: host(r.domain),
          pct: (100 * r.dr) / (sites[0].dr || 1),
          main: [{ b: num(r.dr) }, " DR"],
          sub: [fin(r.links) && plural(r.links, "link"), monthYear(r.since) && `since ${monthYear(r.since)}`]
            .filter(Boolean)
            .join(", "),
        })),
      ),
      note: NOTE,
      span: 3,
    });
  const kw = newest(items, ["keywords", "positions"]);
  const searches = (kw?.value || [])
    .filter(obj)
    .map(r => ({
      keyword: r.keyword,
      volume: Number(r.volume),
      position: Number(r.best_position ?? r.position),
      url: r.best_position_url ?? r.url,
    }))
    .filter(r => typeof r.keyword === "string" && r.keyword && fin(r.volume))
    .sort((a, b) => b.volume - a.volume)
    .slice(0, TOP);
  if (searches.length)
    cards.push({
      t: "Searches you rank for",
      lede: `Top keywords by searches a month. ${fromLine(kw)}`,
      body: barsHtml(
        searches.map(r => ({
          label: { code: r.keyword },
          pct: (100 * r.volume) / (searches[0].volume || 1),
          main: [{ b: num(r.volume) }, " a month"],
          sub: [fin(r.position) && `position ${r.position}`, typeof r.url === "string" && r.url && notePath(r.url)]
            .filter(Boolean)
            .join(", "),
        })),
      ),
      note: NOTE,
      span: 3,
    });
  return cards;
}
