// @ts-check
// A finding's estimated clicks a month, from google.json's clickGain. Only for fixes Google Search shows: a better
// title or snippet wins the usual click rate, a fix that helps ranking one step up, and a page about to be lost keeps
// the clicks it has. Every other fix has no estimate. The split is our own.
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
/** @param {any} raw @param {any} f @returns {{ kind: string, clicks: number } | null} */
export function gainOf(raw, f) {
  const map = raw?.clickGain?.pages,
    kind = ["keep", "step", "rate"].find(k => KIND[k].includes(k === "keep" ? f?.check : f?.rule));
  if (!map || !kind) return null;
  const pages = new Set((f.evidence || []).map(e => byPath(map, e?.url)).filter(Boolean)),
    clicks = [...pages].reduce((s, p) => s + (Number(p[kind === "keep" ? "now" : kind]) || 0), 0);
  return clicks > 0 ? { kind, clicks } : null;
}
