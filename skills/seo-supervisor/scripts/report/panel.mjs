// @ts-check
// Topic-tab panels, each built once as a view model and drawn by panelHtml and panelMd, so the page and the Markdown
// can't drift apart. Escaping happens here, the same way for every panel. A panel with nothing to show is null.
import { cellMd, esc, inl, mdSafe, noteCode, noteMd, num } from "./format.mjs";

/**
 * Text: a string (escaped), { code } (a code span), { b } (bold), { id } (a finding's id: a link on the page, plain in
 * the Markdown), { inl } (report text with `code` in it: inl on the page, mdSafe in the Markdown), { html, md }
 * (already written for each, where the two differ), or a list of these, joined.
 * @typedef {any} Text
 * A block, one of:
 *   { quiet }               a quiet line (outside a collapsed panel), a paragraph in the Markdown
 *   { p }                   a paragraph
 *   { rows, cap, bold }     a list of [key, value?, sep?] rows: "- key value" in the Markdown (sep, " " unless
 *                           given, goes between; bold: the key is bold there); on the page a value left out has no
 *                           <span>; cap: the page shows that many, the Markdown all
 *   { head, align, rows, cap } a table (align: the Markdown's alignment row, like "---:")
 *   { bars, head, align, rows, cap } the same table drawn on the page as bars: bars is [{ label, pct, cls?, main,
 *                           sub? }], pct the bar's width, cls its band colour (b1 to b5, green unless given)
 *   { sub, heading, blocks } a list inside a panel: a plain <details> on the page (sub its summary), ### in the
 *                           Markdown
 *   { panel }               a whole panel after this one's lines: its own collapsed panel on the page, ### in the
 *                           Markdown
 *   { page }                a paragraph only the page shows (the Markdown lists everything, so it needs no "more in")
 *   any block with card     drawn in that chart card at the top of the tab instead of in the panel (role: "lede" or
 *                           "note" for the card's first or last line); the Markdown keeps it in place
 *   { md }, { html, md }    lines only the Markdown has; or markup and lines already written for each (a credit
 *                           with a link)
 *   any block with mdOnly   left off the page (the page shows the first few, the Markdown all)
 * @typedef {any} Block
 * @typedef {{ cls?: string, title: string, summary?: Text, fold?: Text, count?: Text, blocks: (Block | false | null | undefined | "" | 0)[] } | null} Panel
 *   cls: the collapsed panel's hook class (left out: the blocks sit on the page as they are); summary: the page's
 *   summary when it isn't the title; fold: a topic tab's row name when it isn't the title; count: the chip beside it.
 */

// Anything that isn't an object (a string, or a number or nothing read from the audit file) is text.
/** @param {Text} t */
const H = t =>
  typeof t !== "object" || t === null
    ? esc(t)
    : Array.isArray(t)
      ? t.map(H).join("")
      : "code" in t
        ? `<code>${esc(t.code)}</code>`
        : "b" in t
          ? `<b>${esc(t.b)}</b>`
          : "id" in t
            ? `<a href="#${esc(t.id)}">${esc(t.id)}</a>`
            : "inl" in t
              ? inl(t.inl)
              : t.html;
/** @param {Text} t */
const M = t =>
  typeof t !== "object" || t === null
    ? noteMd(t)
    : Array.isArray(t)
      ? t.map(M).join("")
      : "code" in t
        ? noteCode(t.code)
        : "b" in t
          ? `**${noteMd(t.b)}**`
          : "id" in t
            ? noteMd(t.id)
            : "inl" in t
              ? mdSafe(t.inl)
              : t.md;
const capped = b => (b.cap ? b.rows.slice(0, b.cap) : b.rows);

const CHEV = '<svg class="fchev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
/** A topic tab's closed row. @param {string} cls @param {Text} title @param {Text} count @param {string} body */
const foldHtml = (cls, title, count, body) =>
  `\n    <details class="fold how${cls ? ` ${cls}` : ""}"><summary><span>${H(title)}</span>${count ? `<span class="n">${H(count)}</span>` : ""}${CHEV}</summary><div class="fb">${body}</div></details>`;
// More than 4 lists in a panel start closed, so a long run of them (one per page) reads as a list of names.
/** @param {(Block | false | null | undefined | "" | 0)[]} blocks */
const blocksHtml = blocks => {
  const list = blocks.filter(Boolean),
    open = list.filter(b => "sub" in b && !b.mdOnly).length <= 4;
  return list.map(b => blockHtml(b, open)).join("");
};

/** A list drawn as bars. @param {{ label: Text, pct: number, cls?: string, main: Text, sub?: Text }[]} bars */
export const barsHtml = bars =>
  `<ol class="bars">${bars
    .map(
      r =>
        `<li><span class="bl">${H(r.label)}</span><span class="bt ${r.cls || "b5"}" aria-hidden="true"><i style="width:${Math.max(2, Math.min(100, +r.pct.toFixed(1)))}%"></i></span><span class="bv ${r.cls || "b5"}">${H(r.main)}${r.sub ? `<small>${H(r.sub)}</small>` : ""}</span></li>`,
    )
    .join("")}</ol>`;

/** @param {Block} b @param {boolean} [open] a list inside starts open @returns {string} */
function blockHtml(b, open = true) {
  if (b.mdOnly || b.card) return "";
  if ("quiet" in b) return `\n    <p class="quiet">${H(b.quiet)}</p>`;
  if ("bars" in b) return barsHtml(b.cap ? b.bars.slice(0, b.cap) : b.bars);
  if ("p" in b || "page" in b) return `<p>${H(b.p ?? b.page)}</p>`;
  if ("head" in b)
    return `<div class="tablewrap"><table><thead><tr>${b.head.map(h => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${capped(
      b,
    )
      .map(r => `<tr>${r.map(c => `<td>${H(c)}</td>`).join("")}</tr>`)
      .join("")}</tbody></table></div>`;
  if ("rows" in b)
    return b.rows.length
      ? `<ul class="lim">${capped(b)
          .map(([k, v]) => `<li><b>${H(k)}</b>${v === undefined ? "" : `<span>${H(v)}</span>`}</li>`)
          .join("")}</ul>`
      : "";
  if ("sub" in b) {
    const inner = blocksHtml(b.blocks);
    return inner ? `<details${open ? " open" : ""}><summary>${H(b.sub)}</summary>${inner}</details>` : "";
  }
  if ("panel" in b) return panelHtml(b.panel, true);
  return b.html ?? "";
}
/**
 * @param {Block} b
 * @param {string} level the panel's heading: a list or panel inside it sits one level below
 * @returns {string[]}
 */
function blockMd(b, level) {
  if ("quiet" in b || "p" in b) return [M(b.quiet ?? b.p), ""];
  if ("head" in b)
    return [
      `| ${b.head.join(" | ")} |`,
      `| ${b.align.join(" | ")} |`,
      ...b.rows.map(r => `| ${r.map(c => cellMd(M(c))).join(" | ")} |`),
      "",
    ];
  if ("rows" in b)
    return b.rows.length
      ? [
          ...b.rows.map(
            ([k, v, sep = " "]) => `- ${b.bold ? `**${M(k)}**` : M(k)}${v === undefined || v === "" ? "" : sep + M(v)}`,
          ),
          "",
        ]
      : [];
  if ("sub" in b)
    return [
      `${level}# ${M(b.heading ?? b.sub)}`,
      "",
      ...b.blocks.filter(Boolean).flatMap(x => blockMd(x, `${level}#`)),
    ];
  if ("panel" in b) return panelMd(b.panel, `${level}#`);
  if ("md" in b) return deeper(b.md, level.length - 2);
  return [];
}
/**
 * Markdown written for a ## panel, its headings n levels down (a panel on a topic tab is ###).
 * @param {string[]} lines @param {number} n
 */
export const deeper = (lines, n) => (n > 0 ? lines.map(l => (/^#{2,5} /.test(l) ? "#".repeat(n) + l : l)) : lines);

/**
 * The panel on the page: its quiet lines as they are, or a <details>: on a topic tab a closed row with its count, else
 * open. @param {Panel} p @param {boolean} [fold] on a topic tab
 */
export function panelHtml(p, fold = false) {
  if (!p) return "";
  const body = blocksHtml(p.blocks);
  if (!p.cls || !body) return body;
  return fold
    ? foldHtml(p.cls, p.fold ?? p.summary ?? p.title, p.count, body)
    : `\n    <details class="how ${p.cls}" open><summary>${H(p.summary ?? p.title)}</summary>${body}</details>`;
}
// The blocks a panel sends to a chart card, lists included: [card, role, html].
/** @param {(Block | false | null | undefined | "" | 0)[]} blocks @returns {[string, string, string][]} */
const partsOf = blocks =>
  blocks
    .filter(Boolean)
    .flatMap(b =>
      b.card
        ? [[b.card, b.role || "body", b.role ? H(b.p ?? b.page ?? b.quiet) : blockHtml({ ...b, card: "" })]]
        : "sub" in b
          ? partsOf(b.blocks)
          : [],
    );
/** The panel in the Markdown: a ## section (### when level is given). @param {Panel} p @param {string} [level] */
export function panelMd(p, level = "##") {
  return p ? [`${level} ${p.title}`, "", ...p.blocks.filter(Boolean).flatMap(b => blockMd(b, level))] : [];
}

/**
 * @typedef {{ card: string | null, html: string, md: string[], parts: [string, string, string][], loose: boolean,
 *   bare: boolean, title?: Text, count?: Text }} Item
 * parts: blocks for the chart cards; loose: a panel of plain lines; bare: one whose lines all went to a card, so only
 * its own panels show.
 */
const NOT_TOPIC = ["since", "limits", "findings"];
/**
 * Groups panels by tab. Each entry is [tab, card, panel]: a view model function, or a [page, Markdown] pair for one
 * drawn its own way. A view model's own `tab` wins, else "site-content". Panels in one card share a group on the page
 * (null: none). A panel with nothing to show is left out.
 * @param {[string | null, string | null, (() => any) | [() => string, () => string[]]][]} entries
 * @returns {Record<string, Item[]>}
 */
export function byTab(entries) {
  const tabs = /** @type {Record<string, Item[]>} */ ({});
  for (const [tab, card, x] of entries) {
    const p = Array.isArray(x) ? null : x() || null,
      id = p?.tab || tab || "site-content",
      [html, md] = Array.isArray(x) ? [x[0](), x[1]()] : [panelHtml(p, !NOT_TOPIC.includes(id)), panelMd(p, "###")],
      parts = p ? partsOf(p.blocks) : [],
      loose = !!p && !p.cls;
    if (html || md.length || parts.length)
      (tabs[id] ||= []).push({
        card,
        html,
        md,
        parts,
        loose,
        bare: loose && !p.blocks.some(b => b && !b.card && !b.mdOnly && !("panel" in b)),
        title: p?.fold ?? p?.title,
        count: p?.count,
      });
  }
  return tabs;
}
/**
 * The chart cards' blocks from a tab's panels: { card: { lede, body, note } }, each html.
 * @param {Item[]} items @returns {Record<string, { lede: string, body: string, note: string }>}
 */
export const cardParts = (items = []) => {
  const out = /** @type {Record<string, any>} */ ({});
  for (const [card, role, html] of items.flatMap(x => x.parts)) {
    const c = (out[card] ||= { lede: "", body: "", note: "" });
    c[role] = c[role] ? `${c[role]}${role === "body" ? "" : " "}${html}` : html;
  }
  return out;
};
/**
 * A topic tab below its note: what has no group (the speed readings), the tiles and charts, then "The details": each
 * group's closed rows under its name. alias puts a group's rows at the end of another; order sets the groups' order;
 * more gathers a group's plain lines into one row of that name, else each panel of lines is its own row.
 * @param {Item[]} items @param {string} glance
 * @param {{ alias?: Record<string, string>, order?: string[], more?: Record<string, string> }} [o]
 */
export function topicHtml(items = [], glance = "", { alias = {}, order = [], more = {} } = {}) {
  const top = items
    .filter(x => x.card == null)
    .map(x => x.html)
    .join("");
  const groups = new Map(order.map(g => [g, { own: [], moved: [] }]));
  for (const x of items) {
    if (x.card == null || !x.html) continue;
    const name = alias[x.card] ?? x.card,
      g = groups.get(name) || groups.set(name, { own: [], moved: [] }).get(name);
    (alias[x.card] ? g.moved : g.own).push(x);
  }
  const folds = [...groups]
    .map(([name, g]) => {
      const out = [],
        lines = [];
      let at = 0;
      for (const x of [...g.own, ...g.moved]) {
        if (!x.loose || x.bare) out.push(x.html);
        else if (more[name]) {
          lines.push(x);
          at = out.length;
        } else out.push(foldHtml("", x.title, x.count, x.html));
      }
      if (lines.length)
        out.splice(at, 0, foldHtml("", more[name], lines.find(x => x.count)?.count, lines.map(x => x.html).join("")));
      return out.length
        ? `
  <div class="folds"><h3 class="fg">${esc(name)}</h3>${out.join("")}
  </div>`
        : "";
    })
    .join("");
  return `<div class="tv">${top}${glance}${folds ? `\n  <h2 class="gh">The details</h2>${folds}` : ""}</div>`;
}
/**
 * One tab's panels on the page: a box per card, in the order the cards first appear.
 * @param {{ card: string | null, html: string }[]} items
 */
export function cardsHtml(items = []) {
  const cards = new Map();
  items.forEach((x, i) =>
    cards.set(x.card ?? i, { card: x.card, html: (cards.get(x.card ?? i)?.html || "") + x.html }),
  );
  return [...cards.values()]
    .map(c =>
      c.card == null ? c.html : `\n  <section class="panel topic"><h2>${esc(c.card)}</h2>${c.html}\n  </section>`,
    )
    .join("");
}
/** The page's note under a capped list: the Markdown has every row. @param {number} n @param {string | null} mdFile */
export const listedIn = (n, mdFile) =>
  mdFile && { page: [`All ${num(n)} pages are listed in `, { code: mdFile }, "."] };
