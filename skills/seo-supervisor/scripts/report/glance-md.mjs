// @ts-check
// The newer topic-tab cards as Markdown lines, by tab id, from the same helpers the HTML cards use.
import { rankMd } from "./rank-cleanup.mjs";
import { cellMd, fmtDate, mdSafe, noteCode, notePath, num } from "./format.mjs";
import { weeksOf } from "./glance.mjs";
import { aiDays, slippingOf } from "./glance-search.mjs";
import { compareOf } from "./glance-site.mjs";
import { aboveCurve } from "./ctr-curve.mjs";
import { deadUrls } from "./dead-urls.mjs";
import { linkChecks } from "./links-checklist.mjs";

const pct = x => `${(x * 100).toFixed(1)}%`;

/** @param {any} m the report model @returns {Record<string, string[]>} */
export function glanceMd({ raw, findings = [] }) {
  const search = [],
    links = [],
    site = [];
  const g = raw.aiReports?.google,
    days = aiDays(g);
  if (Number.isInteger(g?.clicks) && g.clicks > 0 && days.length >= 14) {
    const weeks = weeksOf(days, "clicks");
    search.push(
      "### Clicks from Google's AI answers, by week",
      "",
      `Weeks from ${fmtDate(weeks[0].from, false)}: ${weeks.map(w => num(w.n)).join(", ")} clicks.`,
      "",
    );
  }
  search.push(...rankMd(raw));
  const slipping = slippingOf(raw);
  if (slipping.length)
    search.push(
      "### Slipping in search",
      "",
      "Searches where you were on page one and are now 3 or more places lower: our own warning. The position is Google's average over every time you showed.",
      "",
      "| Search | Was | Now | Clicks then, now |",
      "| --- | ---: | ---: | --- |",
      ...slipping.map(
        x => `| ${cellMd(mdSafe(x.query))} | ${x.was} | ${x.now} | ${num(x.clicksBefore)}, ${num(x.clicks)} |`,
      ),
      "",
    );
  const above = aboveCurve(raw.traffic || {}).slice(0, 5);
  if (above.length)
    search.push(
      "### Clicked more than usual",
      "",
      "Pages people click more often than your other pages at the same position: our own measure, from Search Console.",
      "",
      ...above.map(
        x => `- ${noteCode(x.path)} · position ${x.position} · ${pct(x.ctr)} of the times shown, usual ${pct(x.usual)}`,
      ),
      "",
    );
  const dead = deadUrls(findings);
  if (dead.length)
    links.push(
      "### Broken addresses, in one place",
      "",
      "| Address | Where it shows | Clicks | Links in | Code | Send it to |",
      "| --- | --- | ---: | ---: | --- | --- |",
      ...dead
        .slice(0, 20)
        .map(
          d =>
            `| ${noteCode(notePath(d.url))} | ${cellMd(d.where.join("; "))} | ${d.clicks == null ? "" : num(d.clicks)} | ${d.links == null ? "" : num(d.links)} | ${d.status} | ${d.to ? noteCode(notePath(d.to)) : ""} |`,
        ),
      ...(dead.length > 20 ? ["", `And ${dead.length - 20} more in the findings.`] : []),
      "",
    );
  const checks = linkChecks(raw, findings);
  if (checks.length)
    links.push(
      `### Links from other sites: ${checks.filter(c => c.ok).length} of ${checks.length} checks met`,
      "",
      ...checks.map(c => `- [${c.ok ? "x" : " "}] ${mdSafe(c.t)}`),
      "",
      "Our own checklist, from the link data you connected. Google ignores spammy links on its own, so nothing here asks you to disavow any.",
      "",
    );
  const cmp = compareOf(raw);
  if (cmp)
    site.push(
      `### You and ${mdSafe(cmp.rival)}`,
      "",
      `| Measure | You | ${cellMd(mdSafe(cmp.rival))} |`,
      "| --- | ---: | ---: |",
      ...cmp.rows.map(r => {
        const ahead = r.better && r.you !== r.them ? (r.better === "more") === r.you > r.them : null;
        return `| ${cellMd(mdSafe(r.label))} | ${num(r.you)}${ahead === null ? "" : ahead ? " (ahead)" : " (behind)"} | ${num(r.them)} |`;
      }),
      "",
    );
  return { "search-ai": search, links, "site-content": site };
}
