// @ts-check
// Pure escaping and formatting helpers for the report.

export const SEV_LABEL = {
  blocker: "Blocker",
  high: "High",
  "needs-decision": "Decision",
  medium: "Medium",
  low: "Low",
};
export const STATUS_LABEL = {
  open: "Open",
  fixed: "Fixed",
  "wont-fix": "Won't fix",
  "needs-decision": "Needs decision",
  "in-progress": "In progress",
};

// inl escapes too, then turns `code` and **bold** into tags.
export const esc = s =>
  String(s ?? "").replace(
    /[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
export const inl = s =>
  esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
// Every link built from the audit file goes through this: only a full http(s) URL becomes a link, so javascript:,
// data: and the like stay plain text and a click can't run a script.
export const safeHref = u => (typeof u === "string" && /^https?:\/\//i.test(u) && URL.canParse(u) ? u : null);
// html: the link's text, already escaped. In Markdown, the few characters that would end the link are %-encoded.
export const link = (u, html) => (safeHref(u) ? `<a href="${esc(u)}" rel="noopener">${html}</a>` : html);
export const mdLink = (u, md) =>
  safeHref(u)
    ? `[${md}](${u.replace(/[\s()<>]/g, c => ({ "(": "%28", ")": "%29" })[c] || encodeURIComponent(c))})`
    : md;
// A YYYY-MM-DD prefix is that calendar day on every machine, whatever its time zone; other times are shown in UTC.
export const fmtDate = (d, year = true) => {
  if (d == null || d === "") return "";
  const day = /^\d{4}-\d{2}-\d{2}/.exec(String(d ?? ""))?.[0],
    x = new Date(day ? day + "T00:00:00Z" : d || Date.now());
  return isNaN(x.getTime())
    ? String(d)
    : x.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        ...(year && { year: "numeric" }),
        timeZone: "UTC",
      });
};
export const num = n => Number(n).toLocaleString("en-US");
export const obj = x => (x && typeof x === "object" ? x : null);
export const plural = (n, w, p = w + "s") => `${num(n)} ${n === 1 ? w : p}`;
export const firstSentence = s => {
  const m = String(s || "").match(/^.*?[.!?](\s|$)/);
  return m ? m[0].trim() : String(s || "");
};
// A 24px line icon; the stylesheet sets its stroke.
const ic = (name, d) => `<svg class="ic i-${name}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ICON = {
  chevron:
    '<svg class="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 3.5 10 8l-4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  check:
    '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  arrow:
    '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9.5M8.5 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  search:
    '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m10.5 10.5 3 3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  agent: ic("agent", '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7.5 9.5l3 2.5-3 2.5M13 15h3.5"/>'),
  user: ic("user", '<circle cx="12" cy="8" r="4"/><path d="M4.5 21c0-4 3.4-6.5 7.5-6.5s7.5 2.5 7.5 6.5"/>'),
  host: ic(
    "host",
    '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
  ),
  copy: ic("copy", '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>'),
  info: ic("info", '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
  down: ic("down", '<path d="M6 9l6 6 6-6"/>'),
  go: ic("go", '<path d="M5 12h14M13 6l6 6-6 6"/>'),
  tick: ic("tick", '<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  print: ic(
    "print",
    '<path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z"/>',
  ),
  sun: ic(
    "sun",
    '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  ),
  moon: ic("moon", '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'),
};
export const dot = s => `<i class="dot d-${s}" aria-hidden="true"></i>`;

// The Markdown escapers the report, the plan and issues.mjs share. mdSafe is inl's twin for text that may quote pages
// or other sites: its `code` and **bold** stay, URLs outside code become code spans, and the rest is escaped, so none
// of it can render as a link, an image or a tag.
export const noteMd = s =>
  String(s ?? "")
    .replace(/\s+/g, " ")
    .replace(/[\\`*_[\]<>]/g, "\\$&");
export const noteCode = s => "`" + String(s ?? "").replace(/[`\r\n]/g, " ") + "`";
export const notePath = u => {
  try {
    const x = new URL(u);
    return x.pathname + x.search;
  } catch {
    return String(u ?? "");
  }
};
export const cellMd = s =>
  String(s ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ");
const urlsCoded = (s, text) =>
  s
    .split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)'])/)
    .map((q, j) => (j % 2 ? noteCode(q) : text(q)))
    .join("");
export const mdSafe = (s, text = noteMd) =>
  String(s ?? "")
    .replace(/\s+/g, " ")
    .split(/(`[^`]+`)/)
    .map((p, i) =>
      i % 2
        ? p
        : p
            .split(/\*\*([^*]+)\*\*/)
            .map((q, j) => (j % 2 ? `**${urlsCoded(q, text)}**` : urlsCoded(q, text)))
            .join(""),
    )
    .join("");

// Validators for values read from the audit file.
export const isCount = x => Number.isInteger(x) && x >= 0;
export const isText = x => typeof x === "string" && x !== "";
// fixed.verified, with where it was checked (fixed.verifiedOn) in words.
const CHECKED_ON = {
  local: "checked on this computer only",
  preview: "checked on a preview deploy",
  production: "checked on the live site",
};
export const verifiedOf = fixed => [fixed?.verified, CHECKED_ON[fixed?.verifiedOn]].filter(x => isText(x)).join(" · ");

// When to look again for a fix's effect in search. Google says recrawling takes "anywhere from a few days to a few
// weeks"; two weeks is our own pick within that, four for a site move, which Google says takes longer.
// https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl
/** @param {any} f a fixed finding @param {string | undefined} date the audit's date (YYYY-MM-DD) */
export function againOf(f, date) {
  const on = f?.fixed?.verifiedOn;
  if (on === "local" || on === "preview")
    return "Once it's live, re-crawl the live site with --fresh, then look again in Search Console two weeks later.";
  if (on !== "production" || !/^\d{4}-\d{2}-\d{2}/.test(String(date))) return "";
  const days = /^URL-07$/.test(String(f.rule)) ? 28 : 14,
    when = new Date(Date.parse(String(date).slice(0, 10)) + days * 864e5);
  return `Look again in Search Console from ${when.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}: Google recrawls a changed page within a few days to a few weeks.`;
}
