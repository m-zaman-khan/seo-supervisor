// @ts-check
// The amounts of money a page shows in its body text.
import { stripNonContent, textOf } from "./html.mjs";

// Parses a shown amount whatever its thousands and decimal separators.
const toNum = s => {
  s = s.replace(/\s/g, "");
  const i = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
  return i >= 0 && s.length - i - 1 !== 3
    ? Number(s.slice(0, i).replace(/[.,]/g, "") + "." + s.slice(i + 1))
    : Number(s.replace(/[.,]/g, ""));
};
// A number is grouped in threes ("1 299,00", "10.000", "1,299.00") or plain ("29.99"), and "$49 99" (superscript
// cents) reads as 49.99 too. Every reading is kept, so a mismatch needs all of them to differ from the schema.
const NUM = String.raw`\d{1,3}(?:[.,\s  ]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?`,
  CUR = String.raw`[$€£¥₹]|\b(?:USD|EUR|GBP|CAD|AUD|INR)\b`;
const AMOUNT = new RegExp(
  `(?:${CUR})\\s?(${NUM})(?:\\s(\\d{2})(?!\\d))?|(${NUM})\\s?(?:[€£]|\\b(?:USD|EUR|GBP|CAD|AUD|INR)\\b)`,
  "g",
);

/** Every reading of every amount in the page's body. Comments are dropped outright, as a browser draws nothing for
 * them: React's server rendering writes £8.50 as `£<!-- -->8<!-- -->.<!-- -->50`.
 * @param {string} html @returns {number[]} */
export function shownAmounts(html) {
  const body = html.slice(Math.max(0, html.search(/<body\b/i))).replace(/<!--[\s\S]*?-->/g, "");
  return [...textOf(stripNonContent(body)).matchAll(AMOUNT)]
    .flatMap(m => {
      const n = toNum(m[1] ?? m[3]);
      return m[2] && !/[.,]\d{1,2}$/.test(m[1]) ? [n, n + Number(m[2]) / 100] : [n];
    })
    .filter(x => !isNaN(x));
}
