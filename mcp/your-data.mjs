// @ts-check
// The owner's own numbers that seo_outside_checks "your-analytics" fetched (google.json, keys.json), in a few lines a
// chat AI can base its suggestions on. They explain the report; they never change the score.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const BUDGET = 6000; // characters, well under a tool result's limit
const TOP = 6;

const read = f => {
  try {
    return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
  } catch {
    return null;
  }
};
const num = n => Number(n).toLocaleString("en-US");
const pathOf = u => {
  try {
    const x = new URL(u);
    return x.pathname + x.search;
  } catch {
    return String(u);
  }
};
/** The pages with the most of key, as [page, row]. @param {any} map @param {string} key */
const top = (map, key) =>
  Object.entries(map && typeof map === "object" ? map : {})
    .filter(([, v]) => Number(v?.[key]) > 0)
    .sort((a, b) => b[1][key] - a[1][key])
    .slice(0, TOP);
const sum = (map, key) => Object.values(map || {}).reduce((s, v) => s + (Number(v?.[key]) || 0), 0);
const pct = (a, b) => `${b >= a ? "+" : ""}${Math.round((100 * (b - a)) / a)}%`;
const searchRow = q =>
  `"${q.query}": ${num(q.clicks)} clicks, shown ${num(q.impressions)} times${Number.isFinite(q.position) ? `, position ${q.position}` : ""}`;
const titles = list => (Array.isArray(list) ? list.map(f => f?.title).filter(Boolean) : []);

/** @param {string} audit @returns {string | null} */
export function yourData(audit) {
  const g = read(join(audit, "google.json")),
    k = read(join(audit, "keys.json")),
    x = read(join(audit, "google-index.json")),
    ranks = Array.isArray(read(join(audit, "rankings.json"))?.phrases) ? read(join(audit, "rankings.json")) : null;
  if (!g && !k && !x?.counts && !ranks) return null;
  const L = [
    "The owner's own numbers, fetched from their accounts. They explain the report; they never change the score.",
  ];
  if (g) {
    const now = g.trafficChange?.current,
      was = g.trafficChange?.previous;
    const clicks = now?.clicks ?? sum(g.traffic, "clicks"),
      shown = now?.impressions ?? sum(g.traffic, "impressions");
    L.push(
      "",
      `Search Console (${g.period || "the last 90 days"}): ${num(clicks)} clicks, shown ${num(shown)} times${was?.clicks ? `; clicks ${pct(was.clicks, clicks)} against ${was.from} to ${was.to}` : ""}.`,
    );
    const [year, ...before] = Array.isArray(g.yearly?.years) ? g.yearly.years : [];
    if (before.length)
      L.push(
        `The same days in earlier years: ${before.map(y => `${num(y.clicks)} clicks in ${String(y.to).slice(0, 4)}${y.clicks ? ` (${pct(y.clicks, year.clicks)} since)` : ""}`).join("; ")}.`,
      );
    const lost = (Array.isArray(g.yearly?.pages?.drops) ? g.yearly.pages.drops : []).slice(0, TOP);
    if (lost.length)
      L.push(
        `Pages with fewer clicks than a year before: ${lost.map(d => `${d.path} ${num(d.before)} to ${num(d.after)}`).join(", ")}.`,
      );
    const searches = (Array.isArray(g.queries) ? g.queries : []).slice(0, TOP);
    if (searches.length) L.push("Top searches:", ...searches.map(q => `- ${searchRow(q)}`));
    const pages = top(g.traffic, "clicks");
    if (pages.length)
      L.push(
        "Top pages:",
        ...pages.map(([p, v]) => `- ${pathOf(p)}: ${num(v.clicks)} clicks, shown ${num(v.impressions)} times`),
      );
    const slipping = (Array.isArray(g.slippingQueries) ? g.slippingQueries : []).map(q => q?.query).filter(Boolean);
    if (slipping.length) L.push(`Searches slipping down the results: ${slipping.slice(0, TOP).join(", ")}.`);
    const visits = top(g.analytics, "sessions");
    if (visits.length)
      L.push(
        "Google Analytics, visits from search by landing page:",
        ...visits.map(([p, v]) => `- ${pathOf(p)}: ${num(v.sessions)}`),
      );
    const seen = titles(g.findings);
    if (seen.length) L.push("What Search Console shows:", ...seen.slice(0, 8).map(t => `- ${t}`));
  }
  if (ranks) {
    const moved = p =>
      Number.isFinite(p.change) && p.change
        ? `, ${p.change > 0 ? "up" : "down"} ${Math.abs(p.change)} in four weeks`
        : "";
    L.push(
      "",
      `Target searches (Google's average position, ${ranks.date}):`,
      ...ranks.phrases
        .slice(0, 20)
        .map(
          p =>
            `- "${p.phrase}": ${Number.isFinite(p.position) ? `${p.position}${moved(p)}${p.page ? `, ${pathOf(p.page)}` : ""}` : "no data"}`,
        ),
    );
  }
  if (x?.counts) {
    const n = x.counts;
    L.push(
      "",
      `Pages in Google (${x.date}): ${num(n.indexed)} of ${num(n.pages)} pages are, ${num(n.notIndexed)} aren't${n.left ? `, ${num(n.left)} not asked yet (run google-index again)` : ""}.`,
      ...(x.reasons || []).slice(0, TOP).map(
        r =>
          `- ${num(r.count)}: ${r.reason}, like ${(r.pages || [])
            .slice(0, 3)
            .map(p => pathOf(p.url))
            .join(", ")}`,
      ),
    );
  }
  if (k) {
    const bing = k.bing;
    if (bing) {
      const pages = top(bing.traffic, "clicks");
      L.push("", `Bing: ${num(sum(bing.traffic, "clicks"))} clicks.`);
      if (Array.isArray(bing.queries) && bing.queries.length)
        L.push("Top Bing searches:", ...bing.queries.slice(0, TOP).map(q => `- ${searchRow(q)}`));
      if (pages.length) L.push("Top Bing pages:", ...pages.map(([p, v]) => `- ${pathOf(p)}: ${num(v.clicks)} clicks`));
    }
    for (const [id, name] of [
      ["posthog", "PostHog"],
      ["matomo", "Matomo"],
    ]) {
      const pages = top(k[id]?.traffic, "visits");
      if (pages.length)
        L.push(
          "",
          `${name}, visits from search by page:`,
          ...pages.map(([p, v]) => `- ${pathOf(p)}: ${num(v.visits)}`),
        );
    }
    const clarity = k.clarity;
    const busy = top(clarity?.traffic, "sessions");
    if (busy.length) {
      const extra = v =>
        [
          ["rageClicks", "rage clicks"],
          ["deadClicks", "dead clicks"],
          ["quickBacks", "quick backs"],
          ["scrollDepth", "% scrolled"],
        ]
          .filter(([f]) => Number.isFinite(v[f]))
          .map(([f, w]) => (f === "scrollDepth" ? `${v[f]}${w}` : `${num(v[f])} ${w}`));
      L.push(
        "",
        `Microsoft Clarity (last ${clarity.days || 3} days): ${busy
          .map(([p, v]) => [`${pathOf(p)}: ${num(v.sessions)} sessions`, ...extra(v)].join(", "))
          .join("; ")}.`,
      );
    }
    const seen = titles(k.findings);
    if (seen.length) L.push("", "What the other accounts show:", ...seen.slice(0, 8).map(t => `- ${t}`));
  }
  const notes = [...(x?.notes || []), ...(g?.notes || []), ...(k?.notes || [])]
    .filter(n => typeof n === "string")
    .slice(0, 4);
  if (notes.length) L.push("", "Notes:", ...notes.map(n => `- ${n.length > 220 ? n.slice(0, 219) + "…" : n}`));
  const text = L.join("\n");
  return text.length > BUDGET ? text.slice(0, BUDGET - 1) + "…" : text;
}

/** The page cleanup list (page-cleanup.mjs) as text for the chat, each page the owner's decision. @param {string} audit */
export function cleanupText(audit) {
  const c = read(join(audit, "page-cleanup.json"));
  if (!Array.isArray(c?.pages)) return 'There\'s no cleanup list yet. Run an audit first (seo_audit action "start").';
  const notes = (c.notes || []).filter(n => typeof n === "string").map(n => `Note: ${n}`);
  if (!c.pages.length)
    return [
      "No page needs it: no page is thin, a near copy, competing with another or left out of Google.",
      ...notes,
    ].join("\n");
  const say = p =>
    p.action === "merge" && p.into ? `merge into ${p.into}` : p.action === "noindex" ? "keep out of Google" : p.action;
  const text = [
    `Pages to improve, merge or remove (${c.pages.length}). Suggestions only: nothing changes until the owner picks.`,
    ...c.pages.slice(0, 40).map(p => `- ${p.path}: ${say(p)}. ${(p.facts || []).join(" · ")}`),
    ...(c.pages.length > 40 ? [`And ${c.pages.length - 40} more in page-cleanup.json.`] : []),
    "",
    'Google says "deleting the unhelpful content can help the good content on your site perform better", but that "Deleting content is a last resort": offer improving first. Ask the owner about each page in the app\'s question tool (improve, merge, keep out of Google or remove, the suggestion first), and change nothing without their yes.',
    ...notes,
  ].join("\n");
  return text.length > BUDGET ? text.slice(0, BUDGET - 1) + "…" : text;
}

/** One line for the status summary. @param {string} audit */
export const yourDataNote = audit =>
  ["google.json", "keys.json", "google-index.json", "rankings.json"].some(f => existsSync(join(audit, f)))
    ? 'The owner\'s own numbers (Search Console, Analytics and the other connected accounts) are in the report; seo_results action "your_data" gives them, to base suggestions on.'
    : null;
