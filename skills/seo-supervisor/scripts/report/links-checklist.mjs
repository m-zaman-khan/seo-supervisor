// @ts-check
// The Links tab's checklist of links from other sites: only facts the audit measured, each shown when its data is
// there. Our own check: never "toxic", never a push to disavow, and no claim about rankings. Google says its systems
// ignore spammy links on their own (developers.google.com/search/docs/essentials/spam-policies#link-spam).
import { plural } from "./format.mjs";

const arr = v => (Array.isArray(v) ? v : []);
const open = f => !["fixed", "wont-fix"].includes(f?.status);

/** Plain text, for the caller to escape. @param {any} raw the audit @param {any[]} findings
 * @returns {{ t: string, ok: boolean }[]} */
export function linkChecks(raw, findings) {
  const sites = arr(raw.links?.sites).filter(s => typeof s?.domain === "string" && Number(s.links) > 0),
    pages = arr(raw.links?.pages).filter(p => typeof p?.url === "string"),
    known = raw.backlinks && Number(raw.backlinks.checked) > 0 ? raw.backlinks : null;
  const out = [];
  if (pages.length) {
    // Listed only when found: without --crawl, links-import doesn't check, and the audit can't tell.
    const broken = findings.find(f => f.check === "linked-page-broken" && open(f));
    if (broken)
      out.push({
        t: `${Number.isInteger(broken.count) ? plural(broken.count, "page") : "Some pages"} other sites link to ${broken.count === 1 ? "doesn't" : "don't"} load`,
        ok: false,
      });
    out.push({
      t: pages.some(p => !/^https?:\/\/[^/]+\/?$/.test(p.url))
        ? "Pages beyond the home page get links"
        : "Only the home page gets links from other sites",
      ok: pages.some(p => !/^https?:\/\/[^/]+\/?$/.test(p.url)),
    });
  }
  // Null means no drop or no earlier import, so only a measured drop is listed.
  const drop = raw.linksChange;
  if (drop && Number.isFinite(drop.before) && Number.isFinite(drop.after))
    out.push({
      t: `${drop.what === "bingPages" ? "Your pages with links in Bing" : "Sites linking to you"} fell from ${drop.before} to ${drop.after} since the last import`,
      ok: false,
    });
  if (sites.length >= 2) {
    const total = sites.reduce((s, x) => s + Number(x.links), 0),
      top = sites.reduce((a, b) => (Number(b.links) > Number(a.links) ? b : a)),
      share = Number(top.links) / total;
    // More than half from one site is our own line.
    out.push({
      t:
        share > 0.5
          ? `${top.domain} gives ${Math.round(share * 100)}% of your links`
          : `No single site gives most of your links (the most: ${top.domain}, ${Math.round(share * 100)}%)`,
      ok: share <= 0.5,
    });
  }
  if (known) {
    const gone = arr(known.gone).length;
    out.push({
      t: gone
        ? `${gone} of the ${plural(Number(known.checked), "known link")} ${gone === 1 ? "is" : "are"} gone`
        : Number(known.live) === Number(known.checked)
          ? `All ${known.checked} known links are still there`
          : `${Number(known.live) || 0} of the ${known.checked} known links are still there; the rest couldn't be checked`,
      ok: !gone,
    });
  }
  return out;
}
