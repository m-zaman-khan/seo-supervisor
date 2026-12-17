// @ts-check
// What each page could win in Google Search clicks, from this site's own click rates: an estimate, never a promise.
import { hasBrand } from "../links-import.mjs";
import { BANDS, median } from "../report/ctr-curve.mjs";

const MONTH = 30;
const LOWER = [...BANDS, [11, 21, "11 to 20"], [21, Infinity, "21 and on"]];

/**
 * The site's usual click rate by position, and for each page the clicks a month it gets now (`now`), could add at that
 * usual rate (`rate`), and could add one step up at the rate there (`step`). Rows are a page's searches without the
 * brand, else the page's own row. Our own lines, as in the report's click curve: 100 impressions a page, 3 pages a
 * position, the middle page's rate.
 * @param {any} traffic @param {any} pageQueries @param {string} brand
 * @param {number} days
 */
export function clickGain(traffic, pageQueries, brand, days) {
  const listed = Object.keys(pageQueries).length > 0,
    rows = path =>
      (listed ? pageQueries[path] || [] : [traffic[path]]).filter(
        r => r.impressions > 0 && r.position >= 1 && !(listed && hasBrand(r.query, brand)),
      ),
    band = r => LOWER.findIndex(([lo, hi]) => r.position >= lo && r.position < hi);
  const sums = Object.keys(traffic).map(path => {
    const by = new Map();
    for (const r of rows(path)) {
      const b = by.get(band(r)) || { clicks: 0, impressions: 0 };
      by.set(band(r), { clicks: b.clicks + r.clicks, impressions: b.impressions + r.impressions });
    }
    return { path, by };
  });
  const rates = LOWER.map(([, , position], i) => {
    const seen = sums.map(s => s.by.get(i)).filter(b => b?.impressions >= 100);
    return {
      position,
      rate: seen.length < 3 ? null : median(seen.map(b => b.clicks / b.impressions)),
      pages: seen.length,
    };
  });
  const month = n => Math.max(0, Math.round((n * MONTH) / days)),
    pages = {};
  for (const { path, by } of sums) {
    let atRate = 0,
      oneUp = 0;
    for (const [i, b] of by) {
      const usual = rates[i].rate,
        up = rates[i - 1]?.rate;
      if (usual === null) continue;
      atRate += b.impressions * usual - b.clicks;
      if (up > usual) oneUp += b.impressions * up - b.clicks;
    }
    const p = { now: month(traffic[path].clicks), rate: month(atRate), step: month(oneUp) };
    if (p.now || p.rate || p.step) pages[path] = p;
  }
  return { days: MONTH, rates: rates.filter(r => r.rate !== null), pages };
}
