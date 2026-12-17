// @ts-check
// A finding's estimated clicks a month, from google.json's clickGain. Only for fixes Google Search shows: a better
// title or snippet wins the usual click rate, a fix that helps ranking one step up, and a page about to be lost keeps
// the clicks it has. Every other fix has no estimate. The split is our own.
import { num, plural } from "./format.mjs";
import { byPath } from "./traffic.mjs";

const KIND = {
  rate: ["META-01", "META-02", "META-09", "INTENT-03"],
  step: [
    "INTENT-01",
    "INTENT-02",
    "INTENT-04",
    "LINK-02",
    "LINK-03",
    "CONTENT-03",
    "CONTENT-04",
    "CONTENT-05",
    "CONTENT-06",
  ],
  keep: ["search-page-dead", "search-page-noindex", "search-page-blocked"],
};
const NOISE = 5; // an estimate under this many clicks a month says nothing (local line)
/** @param {any} raw @param {any} f @returns {{ kind: string, clicks: number } | null} */
export function gainOf(raw, f) {
  const map = raw?.clickGain?.pages,
    kind = ["keep", "step", "rate"].find(k => KIND[k].includes(k === "keep" ? f?.check : f?.rule));
  if (!map || !kind) return null;
  const pages = new Set((f.evidence || []).map(e => byPath(map, e?.url)).filter(Boolean)),
    clicks = [...pages].reduce((s, p) => s + (Number(p[kind === "keep" ? "now" : kind]) || 0), 0);
  return clicks >= (kind === "keep" ? 1 : NOISE) ? { kind, clicks } : null;
}
// Two figures are as exact as an estimate gets: 213 reads "210".
const about = n => num(n < 10 ? n : Number(n.toPrecision(2)));
/** "about +85 clicks a month"; on a card under "Clicks", without the word. */
export const gainShort = ({ kind, clicks }, word = " clicks") =>
  kind === "keep" ? `saves about ${about(clicks)}${word} a month` : `about +${about(clicks)}${word} a month`;
/** The number alone, with its unit, as the section draws it. */
export const gainFigure = ({ kind, clicks }) =>
  kind === "keep" ? [about(clicks), "at risk"] : [`+${about(clicks)}`, "a month"];
/** What the number assumes, in one line. */
export const gainIf = ({ kind }, check) =>
  kind === "keep"
    ? `You get these clicks now, and lose them while ${check === "search-page-dead" ? "the pages are broken" : "Google is kept out"}`
    : kind === "rate"
      ? "If they were clicked as often as your other pages at that position"
      : "If they moved one step up the results";
/** For a finding's own card: the number, then what it rests on. @returns {[string, string]} */
export const gainLine = ({ kind, clicks }, check) =>
  kind === "keep"
    ? [
        `Clicks at risk: about ${about(clicks)} a month.`,
        `These pages still get that many from Google, and lose them while ${check === "search-page-dead" ? "they're broken" : "Google is kept out"}.`,
      ]
    : [
        `Could win about ${about(clicks)} more clicks a month.`,
        `That's if these pages ${kind === "rate" ? "were clicked as often as your other pages at the same position" : "moved one step up the results and were clicked as often as your pages there"}. An estimate, not a promise.`,
      ];
/** The to-do items with an estimate, most clicks first. @param {any} raw @param {any[]} todo */
export const gainsOf = (raw, todo) =>
  todo
    .map(x => ({ x, g: x.f && gainOf(raw, x.f) }))
    .filter(y => y.g)
    .sort((a, b) => b.g.clicks - a.g.clicks);
export const GAIN_SUB =
  "The fixes that could bring the most visitors from Google, each month. Estimates from your own click rates.";
/** @param {boolean} others whether open fixes are left without a number */
export const gainNote = others =>
  `Don't add these up: one page can be in several fixes.${others ? " The other open fixes have no number, because nothing in your data says what they'd bring." : ""}`;
