// @ts-check
// The top of each topic tab: number tiles and chart cards drawn from the audit's own numbers, page only (the Markdown
// keeps every number as text). Labels may hold markup the callers escaped; numbers are formatted here.
import { esc, fmtDate, num } from "./format.mjs";
import { bandOf } from "../lib/score.mjs";

export const COL = {
  g: "var(--c5)",
  lg: "var(--c4)",
  y: "var(--c3)",
  o: "var(--c2)",
  r: "var(--c1)",
  t: "var(--cd)",
  t2: "color-mix(in srgb,var(--cd) 55%,var(--surface))",
  t3: "color-mix(in srgb,var(--cd) 28%,var(--surface))",
  n: "var(--cl)",
  n2: "color-mix(in srgb,var(--cl) 45%,var(--surface))",
};
export const TINTS = [COL.t, COL.t2, COL.t3, COL.n, COL.n2];
/** A 0 to 100 score's band colour. @param {number} v */
export const bandCol = v => `var(--c${String(bandOf(v)[2]).slice(1)})`;
const fmt = v => (typeof v === "number" ? num(v) : v);
const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';

/**
 * A row of shares as one bar, with its key. @param {{ l: string, v: number, s?: string, c: string }[]} parts
 * @param {string} label the bar's name for screen readers
 */
export const split = (parts, label) =>
  `<div class="gsplit" role="img" aria-label="${esc(label)}">${parts.map(p => `<i style="flex:${p.v};background:${p.c}"></i>`).join("")}</div><ul class="keyl">${parts.map(p => `<li><i style="background:${p.c}"></i>${p.l} <b>${p.s ?? fmt(p.v)}</b></li>`).join("")}</ul>`;
/**
 * Labelled bars. stack: the label above its bar; max: the full bar's value (the largest row unless given).
 * @param {{ l: string, v: number, s?: string, x?: string, c?: string }[]} rows
 * @param {{ max?: number, c?: string, wide?: boolean, stack?: boolean }} [o]
 */
export const mbars = (rows, o = {}) => {
  const max = o.max || Math.max(...rows.map(r => r.v)) || 1;
  return `<ul class="mbars${o.wide ? " wide" : ""}${o.stack ? " mstack" : ""}">${rows.map(r => `<li><span class="l">${r.l}</span><span class="t"><i style="width:${Math.max(2, Math.min(100, (r.v / max) * 100)).toFixed(1)}%;background:${r.c || o.c || COL.g}"></i></span><b>${r.s ?? fmt(r.v)}${r.x ? `<small>${r.x}</small>` : ""}</b></li>`).join("")}</ul>`;
};
/**
 * Before and now, the now bar over the before bar. @param {{ l: string, a: number, b: number, u?: string, d: string,
 * dc: string, c: string }[]} rows
 */
export const ba = rows => {
  const max = Math.max(...rows.flatMap(r => [r.a, r.b])) || 1,
    w = x => ((x / max) * 100).toFixed(1);
  return `<ul class="ba">${rows.map(r => `<li><span class="bah"><span>${r.l}</span><b>${fmt(r.a)} → ${fmt(r.b)}${r.u || ""} <span class="chg ${r.dc}">${r.d}</span></b></span><span class="bt"><i class="was" style="width:${w(r.a)}%"></i><i style="width:${w(r.b)}%;background:${r.c}"></i></span></li>`).join("")}</ul><p class="cnote">Grey: before · colour: now</p>`;
};
/** A 0 to 100 ring. @param {number} v @param {string} label @param {string} [c] @param {string} [suf] */
export const donut = (v, label, c = bandCol(v), suf = "") =>
  `<div class="donutw"><div class="donut" style="--p:${v};--c:${c}" role="img" aria-label="${esc(`${label} ${v}${suf}`.trim())}"><b>${v}<small>${suf}</small></b></div>${esc(label)}</div>`;
/** Lines marked found or not. @param {{ t: string, ok: boolean }[]} items the text already escaped */
export const ticks = items =>
  `<ul class="ticks">${items.map(i => `<li${i.ok ? "" : ' class="no"'}>${i.ok ? TICK : CROSS}<span>${i.t}</span></li>`).join("")}</ul>`;
/** Status chips, red unless ok. @param {{ t: string, sub?: string, ok: boolean }[]} items */
export const chipsOf = items =>
  `<ul class="bots">${items.map(i => `<li${i.ok ? ' class="ok"' : ""}>${i.ok ? TICK : CROSS}${i.t}${i.sub ? ` <small>${i.sub}</small>` : ""}</li>`).join("")}</ul>`;
/** A row with a status pill on the right. @param {{ t: string, sub?: string, pill: string, ok: boolean }[]} rows */
export const pills = rows =>
  `<ul class="vpills">${rows.map(r => `<li><span>${r.t}${r.sub ? `<small>${r.sub}</small>` : ""}</span><span class="vp ${r.ok ? "vok" : "vbad"}">${r.pill}</span></li>`).join("")}</ul>`;

/**
 * A number tile. c: a band (1 to 5) for the number's colour and bar; bar: a 0 to 100 meter; d and dc: a change chip
 * ("dn" red with a down arrow, "up" green).
 * @param {{ k: string, v: string, small?: string, c?: number, bar?: number, d?: string, dc?: string, ctx?: string }} o
 */
export const kpi = o =>
  `<div class="kpi"${o.c ? ` style="--t:var(--t${o.c});--c:var(--c${o.c})"` : ""}><span class="k">${o.k}</span><span class="v">${o.v}${o.small ? `<small>${o.small}</small>` : ""}</span>${o.bar != null ? `<span class="kbar"><i style="width:${o.bar}%"></i></span>` : ""}${o.d ? `<span class="chg ${o.dc}">${o.dc === "dn" ? "↓" : "↑"} ${o.d}</span>` : ""}${o.ctx ? `<span class="ctx">${o.ctx}</span>` : ""}</div>`;

/**
 * @typedef {{ t: string, body: string, lede?: string, note?: string, span?: number, rows?: number, id?: string }} Card
 * span: columns of 6 (2, 3, 4 or 6); rows: a 4-wide card's height in small cards beside it; id: an anchor for a
 * link to the card. Text already escaped.
 */
const cardHtml = (/** @type {Card} */ c, span, rows = 0) =>
  `<article class="gcard s${span}${rows > 1 ? ` r${rows}` : ""}"${c.id ? ` id="${c.id}"` : ""}><h3>${c.t}</h3>${c.lede ? `<p class="clede">${c.lede}</p>` : ""}<div class="cb">${c.body}</div>${c.note ? `<p class="cnote">${c.note}</p>` : ""}</article>`;

/**
 * Lays the cards out in rows of 6 columns with no gaps: a 4-wide card takes small cards beside it, one per row it
 * spans (none left: it goes full width), and the last card of a short row widens to fill it.
 * @param {(Card | null | false | undefined | "" | 0)[]} list
 */
export function board(list) {
  const cards = /** @type {Card[]} */ (list.filter(Boolean)),
    out = [];
  let row = [];
  const flush = () => {
    if (!row.length) return;
    const used = row.reduce((s, x) => s + x.span, 0);
    row.at(-1).span += 6 - used;
    out.push(...row.map(x => cardHtml(x.c, x.span)));
    row = [];
  };
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i];
    if (c.span === 4 && c.rows) {
      flush();
      const side = [];
      while (side.length < c.rows && cards[i + 1]?.span === 2) side.push(cards[++i]);
      if (!side.length) out.push(cardHtml(c, 6));
      else out.push(cardHtml(c, 4, side.length), ...side.map(s => cardHtml(s, 2)));
      continue;
    }
    const span = c.span || 3;
    if (row.reduce((s, x) => s + x.span, 0) + span > 6) flush();
    row.push({ c, span });
  }
  flush();
  return out.length ? `<div class="board">${out.join("")}</div>` : "";
}
/** The tiles and the board, or nothing. @param {{ kpis?: string[], cards?: (Card | null | false | undefined | "" | 0)[] }} g */
export const glanceHtml = g =>
  `${g.kpis?.length ? `<div class="kpis">${g.kpis.join("")}</div>` : ""}${board(g.cards || [])}`;

/** Daily rows summed into weeks of 7, oldest first. @param {{ date: string }[]} days @param {string} key */
export function weeksOf(days, key) {
  const weeks = [];
  for (let i = 0; i < days.length; i += 7) {
    const w = days.slice(i, i + 7);
    weeks.push({ from: w[0].date, n: w.reduce((s, d) => s + (Number(d[key]) || 0), 0) });
  }
  return weeks;
}

/** The weeks as columns scaled to the busiest one. @param {{ date: string }[]} days @param {string} key
 * @param {string} what the chart's words for screen readers, like "AI clicks" */
export function weekCols(days, key, what) {
  const weeks = weeksOf(days, key);
  const max = Math.max(1, ...weeks.map(w => w.n));
  return `<div class="wcols" role="img" aria-label="${esc(what)} by week, from ${weeks[0]?.from} to ${weeks.at(-1)?.from}: ${weeks.map(w => w.n).join(", ")}">${weeks.map(w => `<i style="height:${Math.max(3, Math.round((100 * w.n) / max))}%" title="Week of ${fmtDate(w.from, false)}: ${w.n}"></i>`).join("")}</div><p class="wcap"><span>${fmtDate(weeks[0]?.from, false)}</span><span>${fmtDate(weeks.at(-1)?.from, false)}</span></p>`;
}
