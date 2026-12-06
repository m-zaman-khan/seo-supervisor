// @ts-check
// Every broken address the audit found, once, whichever check found it: what Search Console still shows, what other
// sites and the site's own pages link to, and old URLs whose redirect fails. Built from the findings' evidence, so it
// only regroups what the audit already says.
const SOURCES = {
  "search-page-dead": "Google still shows it",
  "linked-page-broken": "other sites link to it",
  "broken-internal-link": "your pages link to it",
  "redirect-broken": "its redirect is broken",
};
const open = f => !["fixed", "wont-fix"].includes(f?.status);
const count = s => (s ? Number(s.replace(/,/g, "")) : null);

/** @param {any[]} findings
 * @returns {{ url: string, where: string[], clicks: number | null, links: number | null, status: string, to: string }[]} */
export function deadUrls(findings) {
  const rows = new Map();
  for (const f of findings) {
    const where = SOURCES[f?.check];
    if (!where || !open(f)) continue;
    for (const e of Array.isArray(f.evidence) ? f.evidence : []) {
      const d = String(e?.detail || "");
      // An internal link's evidence is the page with the link; the broken address is the one it names.
      const url = f.check === "broken-internal-link" ? /links to (\S+?)(?: via \S+)?: status/.exec(d)?.[1] : e?.url;
      if (typeof url !== "string" || !url) continue;
      const r = rows.get(url) || { url, where: [], clicks: null, links: null, status: "", to: "" };
      if (!r.where.includes(where)) r.where.push(where);
      const clicks = count(/([\d,]+) clicks?\b/.exec(d)?.[1]),
        links = count(/([\d,]+) links? from other sites/.exec(d)?.[1]);
      if (clicks != null) r.clicks = Math.max(r.clicks ?? 0, clicks);
      if (links != null) r.links = Math.max(r.links ?? 0, links);
      r.status ||=
        /(?:status|answers|returns) (\d{3})/.exec(d)?.[1] ||
        (/redirects in a loop|, a loop$/.test(d) ? "loop" : /redirects to the home page/.test(d) ? "to home page" : "");
      r.to ||= /suggested: (\S+)/.exec(d)?.[1] || "";
      rows.set(url, r);
    }
  }
  return [...rows.values()].sort(
    (a, b) => (b.clicks ?? 0) - (a.clicks ?? 0) || (b.links ?? 0) - (a.links ?? 0) || b.where.length - a.where.length,
  );
}
