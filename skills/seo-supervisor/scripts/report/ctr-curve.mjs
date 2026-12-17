// @ts-check
// Pages people click more often than the site's own pages at the same position: titles and snippets that work, to
// learn from. Our own measure, from Search Console alone. Pages under 100 impressions, and positions with fewer than 3
// pages to compare, are left out; "more often" is half as much again as the middle page there. All three are our own
// lines.
export const BANDS = /** @type {[number, number, string][]} */ ([
  [1, 2, "1"],
  [2, 3, "2"],
  [3, 4, "3"],
  [4, 6, "4 to 5"],
  [6, 11, "6 to 10"],
]);
export const median = a => {
  const s = [...a].sort((x, y) => x - y);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/** @param {Record<string, { clicks?: number, impressions?: number, position?: number }>} traffic by path */
export function aboveCurve(traffic) {
  const rows = Object.entries(traffic || {})
    .map(([path, t]) => ({ path, c: Number(t?.clicks), i: Number(t?.impressions), p: Number(t?.position) }))
    .filter(r => r.i >= 100 && r.c >= 0 && r.p >= 1 && Number.isFinite(r.p));
  const out = [];
  for (const [lo, hi, label] of BANDS) {
    const band = rows.filter(r => r.p >= lo && r.p < hi);
    if (band.length < 3) continue;
    const usual = median(band.map(r => r.c / r.i));
    for (const r of band)
      if (usual > 0 && r.c / r.i >= 1.5 * usual)
        out.push({ path: r.path, ctr: r.c / r.i, usual, position: label, ratio: r.c / r.i / usual });
  }
  return out.sort((a, b) => b.ratio - a.ratio);
}
