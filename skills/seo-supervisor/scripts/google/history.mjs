// @ts-check
// Search Console deletes data after 16 months, so each fetch files it on this computer: clicks for every day, and the
// top pages and searches of every full month. Nothing filed is ever dropped.
import { addTraffic } from "../gsc-import.mjs";
import { SC_API } from "./search-console.mjs";
import { dropped, metrics, shiftDay } from "./search-reads.mjs";

const TOP = 1000; // pages and searches kept per month, most clicks first (local cap)
const KEPT = 480; // days asked for; Google keeps 16 months
// A year is 52 weeks here, so the same weekdays are compared.
const YEAR = 364;
const lastDay = m => shiftDay(shiftDay(`${m}-28`, 4).slice(0, 8) + "01", -1);
const row = (key, m) => [key, m.clicks, m.impressions, m.position];

/**
 * The history with this fetch's days and any full month it lacks added. old is the parsed file, or null.
 * @param {any} c fetchGoogle's shared reads @param {any} old
 */
export async function readHistory({ attempt, notes, sa, pathOf, endDate, prop }, old) {
  const h = {
    source: "search-console-history",
    ...old,
    property: prop,
    days: { ...old?.days },
    months: { ...old?.months },
  };
  if (old?.property && old.property !== prop)
    notes.push(
      `The saved search history was read from ${old.property} until now, and this fetch reads ${prop}. Their numbers can differ a little, so a change between the two may not be real.`,
    );
  // Google asks not to read the same data again, so a month already filed isn't.
  // https://developers.google.com/webmaster-tools/limits
  await attempt("the search history in Search Console", SC_API, async () => {
    const startDate = shiftDay(endDate, 1 - KEPT),
      got = new Map(
        ((await sa({ startDate, endDate, dimensions: ["date"], rowLimit: 25000 })).rows || []).map(r => [
          r.keys[0],
          metrics(r),
        ]),
      ),
      first = [...got.keys()].sort()[0];
    if (!first) return;
    for (let d = first; d <= endDate; d = shiftDay(d, 1)) {
      const m = got.get(d);
      h.days[d] = m ? [m.clicks, m.impressions, m.position] : [0, 0, null];
    }
    for (let d = first; d <= endDate; d = shiftDay(lastDay(d.slice(0, 7)), 1)) {
      const month = d.slice(0, 7),
        dates = { startDate: `${month}-01`, endDate: lastDay(month), rowLimit: TOP };
      if (h.months[month] || d !== dates.startDate || dates.endDate > endDate) continue;
      const pages = {};
      for (const r of (await sa({ ...dates, dimensions: ["page"] })).rows || []) {
        const p = pathOf(r.keys[0]);
        if (p) addTraffic(pages, p, metrics(r));
      }
      const searches = (await sa({ ...dates, dimensions: ["query"] })).rows || [];
      h.months[month] = {
        pages: Object.entries(pages).map(([p, m]) => row(p, m)),
        searches: searches.map(r => row(r.keys[0], metrics(r))),
      };
    }
  });
  return h;
}

/**
 * This period beside the same days of each earlier year filed in full, and the pages that lost most over the last full
 * months against the same months a year before. null when no earlier year is filed.
 * @param {any} history @param {string} from @param {string} to
 */
export function yearly(history, from, to) {
  const days = (Date.parse(to) - Date.parse(from)) / 864e5 + 1,
    oldest = Object.keys(history.days).sort()[0],
    years = [];
  if (days > YEAR) return null;
  for (let back = 0; oldest && shiftDay(from, -back) >= oldest; back += YEAR) {
    const start = shiftDay(from, -back),
      list = Array.from({ length: days }, (_, i) => history.days[shiftDay(start, i)]);
    if (list.every(Boolean))
      years.push({
        from: start,
        to: shiftDay(to, -back),
        clicks: list.reduce((s, d) => s + d[0], 0),
        impressions: list.reduce((s, d) => s + d[1], 0),
      });
  }
  return years.length > 1 && years[0].from === from ? { years, pages: pagesYearly(history.months) } : null;
}

function pagesYearly(all) {
  const before = m => `${Number(m.slice(0, 4)) - 1}${m.slice(4)}`,
    months = Object.keys(all)
      .sort()
      .slice(-3)
      .filter(m => all[before(m)]);
  if (!months.length) return null;
  const now = months.map(m => all[m].pages),
    then = months.map(m => all[before(m)].pages);
  // A page under the cut had at most as many clicks as the last one kept.
  const clicks = (lists, path) =>
    lists.reduce(
      (s, l) => s + (l.find(([p]) => p === path)?.[1] ?? (l.length >= TOP ? Math.min(...l.map(x => x[1])) : 0)),
      0,
    );
  const drops = [...new Set(then.flat().map(([p]) => p))]
    .map(path => ({
      path,
      before: then.reduce((s, l) => s + (l.find(([p]) => p === path)?.[1] ?? 0), 0),
      after: clicks(now, path),
    }))
    .filter(d => dropped(d.before, d.after))
    .sort((a, b) => b.before - b.after - (a.before - a.after))
    .slice(0, 10);
  return { months, drops };
}
