// @ts-check
// Two owner-facing parts from local files: the target searches card (rankings.json from rank-track.mjs) on Search & AI,
// and the page cleanup questions (page-cleanup.json) on Decisions. Text from the files is escaped here.
import { cellMd, esc, fmtDate, noteCode, noteMd, notePath, num, obj } from "./format.mjs";

const arr = x => (Array.isArray(x) ? x.filter(obj) : []);
const fin = Number.isFinite;

// ---------- target searches ----------
const searches = raw => arr(obj(raw.rankings)?.phrases).filter(p => typeof p.phrase === "string" && p.phrase.trim());
const daysIn = raw => /^Last (\d+) days/.exec(String(obj(raw.rankings)?.period || ""))?.[1] ?? null;
// Under half a place either way is no change (our own line).
const moved = p =>
  !fin(p.position) || !fin(p.before)
    ? null
    : Math.abs(p.before - p.position) < 0.5
      ? { cls: "", text: "no change", md: "no change" }
      : p.position < p.before
        ? {
            cls: " up",
            text: `↑ ${(p.before - p.position).toFixed(1)}`,
            md: `up ${(p.before - p.position).toFixed(1)}`,
          }
        : {
            cls: " dn",
            text: `↓ ${(p.position - p.before).toFixed(1)}`,
            md: `down ${(p.position - p.before).toFixed(1)}`,
          };
// Position 1 at the top, so a line that climbs is a search that rose.
function spark(p, days) {
  const s = arr(p.daily)
    .map(d => Number(d.position))
    .filter(fin);
  if (!s.length) return `<span class="nodata">no data</span>`;
  const w = 160,
    h = 36,
    max = Math.max(...s, 10),
    min = 1,
    n = Math.max(1, s.length - 1);
  const pts = (s.length > 1 ? s : [s[0], s[0]])
    .map((v, i) => `${((w * i) / n).toFixed(1)},${(((v - min) / (max - min)) * (h - 4) + 2).toFixed(1)}`)
    .join(" ");
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" role="img" aria-label="Position from ${s[0]} to ${s.at(-1)}${days ? ` over ${days} days` : ""}"><polyline points="${pts}"/></svg>`;
}
/** The card for the Search & AI board, or null. */
export function rankCard(raw) {
  const list = searches(raw);
  if (!list.length) return null;
  const days = daysIn(raw),
    since = list
      .map(p => p.since)
      .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(String(d)))
      .sort()[0];
  const rows = list
    .map(p => {
      const c = moved(p),
        now = fin(p.position) ? p.position : null;
      return `<li><span class="q">${esc(p.phrase)}${now == null ? "<small>Search Console has no data for this exact search</small>" : `<small>${typeof p.page === "string" ? `<code>${esc(notePath(p.page))}</code> · ` : ""}${num(Number(p.clicks) || 0)} clicks</small>`}</span>${spark(p, days)}${c ? `<span class="chg${c.cls}">${c.text}</span>` : ""}<span class="pos">${now ?? ""}<small>${now != null ? "now" : ""}</small></span></li>`;
    })
    .join("");
  return {
    t: "Your target searches",
    lede: `Google's average position${days ? `, last ${days} days` : ""}. Up the list is better. From your Search Console${since ? `, kept on your computer since ${fmtDate(since)}` : ""}.`,
    body: `<ol class="rk">${rows}</ol>`,
    note: "An average over everyone who saw your site, not one results page: what one person sees in one place can differ.",
    span: 6,
  };
}
/** @returns {string[]} */
export function rankMd(raw) {
  const list = searches(raw);
  if (!list.length) return [];
  return [
    "### Your target searches",
    "",
    `Google's average position${daysIn(raw) ? `, last ${daysIn(raw)} days` : ""}, from your Search Console. An average over everyone who saw your site, not one results page.`,
    "",
    "| Search | Now | 4 weeks ago | Change | Page |",
    "| --- | ---: | ---: | --- | --- |",
    ...list.map(
      p =>
        `| ${cellMd(noteMd(p.phrase))} | ${fin(p.position) ? p.position : "no data"} | ${fin(p.before) ? p.before : ""} | ${moved(p)?.md ?? ""} | ${typeof p.page === "string" ? noteCode(notePath(p.page)) : ""} |`,
    ),
    "",
  ];
}

// ---------- page cleanup ----------
export const CLEANUP_WHY =
  'Google: "deleting the unhelpful content can help the good content on your site perform better", but "Deleting content is a last resort". Each page is your decision; nothing changes until you say which.';
const CHOICES = [
  ["improve", "Improve"],
  ["merge", "Merge"],
  ["noindex", "Keep out of Google"],
  ["remove", "Remove"],
];
const SHOWN = 20; // cards on the page (local cap); the Markdown and the file have every page
export const cleanupPages = raw =>
  arr(obj(raw.pageCleanup)?.pages).filter(p => typeof p.path === "string" && CHOICES.some(([a]) => a === p.action));
/** The Decisions tab's section, or "". head is the tab's own heading builder. */
export function cleanupHtml(raw, head) {
  const list = cleanupPages(raw);
  if (!list.length) return "";
  const card = (p, i) =>
    `<article class="panel qcard dcard"><div class="qhead"><span class="qmark" aria-hidden="true">${i + 1}</span><div><h3>What should happen to <code>${esc(p.path)}</code>?</h3><p class="ctx">${(Array.isArray(p.facts) ? p.facts : []).map(esc).join(" · ")}</p></div></div><ul class="opts">${CHOICES.map(
      ([a, label], k) =>
        `<li class="opt${a === p.action ? " rec" : ""}"><span class="tagrow"><span class="olbl">Option ${"ABCD"[k]}</span>${a === p.action ? '<span class="st ok">Suggested</span>' : ""}</span>${label}${a === "merge" && typeof p.into === "string" ? ` into <code>${esc(p.into)}</code>` : ""}</li>`,
    ).join("")}</ul></article>`;
  return `${head("Pages to improve, merge or remove", CLEANUP_WHY)}<div class="cards qcards">${list.slice(0, SHOWN).map(card).join("")}</div>${list.length > SHOWN ? `<p class="quiet">${num(list.length - SHOWN)} more in <code>seo-audit/page-cleanup.json</code>.</p>` : ""}\n`;
}
/** @returns {string[]} */
export function cleanupMd(raw) {
  const list = cleanupPages(raw);
  if (!list.length) return [];
  const label = p =>
    p.action === "merge" && typeof p.into === "string"
      ? `merge into ${noteCode(p.into)}`
      : CHOICES.find(([a]) => a === p.action)[1]
          .replace(/^./, c => c.toLowerCase())
          .replace("google", "Google");
  return [
    "### Pages to improve, merge or remove",
    "",
    noteMd(CLEANUP_WHY),
    "",
    ...list.map(
      p =>
        `- ${noteCode(p.path)}: ${(Array.isArray(p.facts) ? p.facts : []).map(noteMd).join(" · ")}. Suggested: ${label(p)}.`,
    ),
    "",
  ];
}
