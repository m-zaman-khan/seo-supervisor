// @ts-check
// The Site & content tab's tiles and charts. Paths, names and evidence come from the site or from OpenStreetMap, so
// each is escaped.
import { esc, inl, link, num, obj, plural, isCount, isText, notePath } from "./format.mjs";
import { bandOf } from "../lib/score.mjs";
import { schemaTypes } from "./panels/data-site.mjs";
import { COL, TINTS, bandCol, split, mbars, donut, ticks, kpi } from "./glance.mjs";

const arr = x => (Array.isArray(x) ? x.filter(obj) : []);
const fin = Number.isFinite;
const code = s => `<code>${esc(s)}</code>`;
const band = v => Number(String(bandOf(v)[2]).slice(1));
const dist = m => (m < 1000 ? `${num(Math.round(m))} m` : `${+(m / 1000).toFixed(1)} km`);
// The local checks' own wording for what they didn't find.
const MISSING = /^no |not shown/i;
const PRODUCT = [
  ["sku", "SKU"],
  ["brand", "Brand"],
  ["category", "Category"],
  ["gtin", "GTIN or MPN"],
  ["size", "Size"],
  ["color", "Colour"],
  ["material", "Material"],
];

/** compare.json's rows with a label and two numbers, or null. @param {any} raw */
export function compareOf(raw) {
  const rows = (Array.isArray(raw.compare?.rows) ? raw.compare.rows : []).filter(
    r => obj(r) && isText(r.label) && Number.isFinite(r.you) && Number.isFinite(r.them),
  );
  return rows.length && isText(raw.compare.rival) ? { rival: raw.compare.rival, rows } : null;
}

/**
 * @param {any} m the report model
 * @param {{ views: any, grid: { lede: string, body: string } | null }} from the score views and the rank grid
 * @param {Record<string, any>} parts blocks the panels sent to the board
 */
export function siteGlance({ raw, lighthouse }, from, parts) {
  const cmp = compareOf(raw);
  const v = from.views,
    area = label => v?.list.find(x => x.label === label)?.a,
    areaTile = (label, a) =>
      kpi({
        k: label,
        v: String(a.value),
        small: "/100",
        c: band(a.value),
        bar: a.value,
        ctx: a.top.length ? inl(a.top[0].title) : "All checks pass",
      });
  const lc = s => (/^\p{Lu}\p{Ll}/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
  const schema = schemaTypes(raw);
  const kpis = [
    area("Local SEO") && areaTile("Local SEO", area("Local SEO")),
    v?.t.value != null &&
      kpi({
        k: "Trust signals",
        v: String(v.t.value),
        small: "/100",
        c: band(v.t.value),
        bar: v.t.value,
        ctx: esc(
          `${v.t.found} of ${v.t.applicable} found${v.t.missing.length ? ` · missing ${v.t.missing.map(s => lc(String(s.label || s.id || ""))).join(", ")}` : ""}`,
        ),
      }),
    area("Content quality") && areaTile("Content quality", area("Content quality")),
    schema &&
      kpi({
        k: "Structured data",
        v: num(schema.typed.length),
        small: `of ${plural(schema.pages, "page")}`,
        ctx: esc(
          `${plural(schema.types.length, "type")}: ${schema.types
            .slice(0, 2)
            .map(([t]) => t)
            .join(", ")}${schema.types.length > 2 ? ` and ${num(schema.types.length - 2)} more` : ""}`,
        ),
      }),
  ].filter(Boolean);

  const lb = obj(raw.localBusiness),
    evidence = (Array.isArray(lb?.evidence) ? lb.evidence.filter(isText) : []).slice(0, 6);
  const nb = (x => (x && [x.count, x.radiusM, x.perKm2].every(fin) ? x : null))(obj(raw.nearby)),
    places = arr(nb?.places)
      .filter(p => isText(p.name) && fin(p.distanceM))
      .slice(0, 10);
  const kw = obj(raw.keywordUse)?.counts,
    kwParts = obj(kw)
      ? [
          ["Natural", "natural", COL.g],
          ["Missing", "missing", COL.y],
          ["Repetitive", "repetitive", COL.o],
          ["Forced", "forced", COL.r],
        ].map(([l, k, c]) => ({ l, v: Number.isInteger(kw[k]) && kw[k] >= 0 ? kw[k] : 0, c }))
      : [],
    kwTotal = kwParts.reduce((s, p) => s + p.v, 0);
  const notes = arr(raw.writingNotes).filter(x => isText(x.url)),
    long = notes
      .filter(x => Number(x.longSentences) > 0)
      .sort((a, b) => b.longSentences - a.longSentences)
      .slice(0, 5);
  const td = (t =>
    t && Number.isInteger(t.pages) && Number.isInteger(t.templated) && t.templated > 0 && t.pages >= t.templated
      ? t
      : null)(obj(raw.templatedDescriptions));
  const cluster =
    td?.verdict === "cluster"
      ? arr(td.clusters).find(c => isText(c.section) && Number.isInteger(c.templated) && Number.isInteger(c.pages))
      : null;
  const pf = obj(raw.productFields),
    pfOk = pf && isCount(pf.products) && pf.products > 0 && PRODUCT.every(([k]) => isCount(pf[k]));
  const z = obj(raw.siteSize),
    zOk = z && [z.crawled, z.known, z.sitemapUrls].every(isCount),
    ix = obj(raw.indexing),
    ixOk = ix && [ix.indexed, ix.notIndexed, ix.crawlIndexable].every(isCount);
  const sections = arr(raw.sections)
    .filter(s => isText(s.path) && isCount(s.pages) && fin(s.share))
    .sort((a, b) => b.pages - a.pages);
  const a11y = lighthouse
    .filter(x => Number.isInteger(x.scores?.accessibility) && x.detail.some(a => a.category === "Accessibility"))
    .map(x => ({ path: notePath(x.url), score: x.scores.accessibility }));
  const low = [...a11y].sort((a, b) => a.score - b.score).slice(0, 10);
  const seen = arr(raw.renderSample).filter(p => isText(p.url) && !p.gate && obj(p.h1) && obj(p.cta));
  const frac = (a, b) =>
    `<span class="frac" style="--c:${a === b ? COL.g : COL.y}"><b>${a} of ${b}</b><span class="t"><i style="width:${((a / b) * 100).toFixed(1)}%"></i></span></span>`;
  const h1 = d => seen.filter(p => p.h1[d] === true).length,
    cta = d => seen.filter(p => isText(p.cta[d])).length;

  return {
    kpis,
    cards: [
      from.grid && { t: "Where you show in Google Maps", lede: from.grid.lede, body: from.grid.body, span: 6 },
      evidence.length && {
        t: "Your local basics",
        body: ticks(evidence.map(e => ({ t: esc(e), ok: !MISSING.test(e) }))),
        span: 3,
      },
      nb && {
        t: isText(nb.label)
          ? `${esc(nb.label.charAt(0).toUpperCase() + nb.label.slice(1))} nearby`
          : "Similar places nearby",
        body: `<p class="big">${num(nb.count)}<small>within ${dist(nb.radiusM)} · about ${nb.perKm2} per km²</small></p>${
          places.length
            ? `<div class="distline" role="img" aria-label="${esc(`Distances of the ${plural(places.length, "closest place")}`)}">${places.map(p => `<i style="left:${Math.min(100, (100 * p.distanceM) / nb.radiusM).toFixed(1)}%"></i>`).join("")}<span class="youdot"></span><span class="youl">You</span></div><div class="distl"><span>0</span><span>${dist(nb.radiusM / 2)}</span><span>${dist(nb.radiusM)}</span></div>`
            : ""
        }`,
        note: `${places.length ? `Closest: ${esc(places[0].name)}, ${dist(places[0].distanceM)}. ` : ""}From OpenStreetMap, which can miss or keep closed places. Map data ${link("https://www.openstreetmap.org/copyright", "© OpenStreetMap contributors")}.`,
        span: 3,
      },
      parts.pagescores && {
        t: "Page scores",
        lede: parts.pagescores.lede,
        body: parts.pagescores.body,
        note: parts.pagescores.note,
        span: 4,
        rows: 2,
      },
      kwTotal > 0 && {
        t: "Keyword use",
        body: split(kwParts, "Keyword use"),
        note: `${num(kwTotal)} English pages`,
        span: 2,
      },
      schema && {
        t: "Structured data",
        body: `<div class="donutrow">${donut(Math.round((100 * schema.typed.length) / (schema.pages || 1)), "", COL.g, "%")}<p><b>${num(schema.typed.length)} of ${num(schema.pages)}</b> crawled pages have structured data.</p></div><div class="gchips">${schema.types
          .slice(0, 5)
          .map(([t, k]) => `<span>${esc(t)} <b>${num(k)}</b></span>`)
          .join("")}</div>`,
        span: 2,
      },
      long.length && {
        t: "Long sentences",
        body: mbars(
          long.map(x => ({
            l: code(notePath(x.url)),
            v: Number(x.longSentences),
            x: fin(x.readingEase) ? `ease ${x.readingEase}` : "",
          })),
          { c: COL.y, stack: true },
        ),
        note: `Sentences over 35 words · reading ease 0 to 100, higher is easier. ${plural(notes.length, "page")} in all.`,
        span: 3,
      },
      td && {
        t: "Descriptions",
        body: `<div class="donutrow">${donut(Math.round((100 * td.templated) / td.pages), "", COL.o, "%")}<p><b>${num(td.templated)} of ${num(td.pages)}</b> descriptions end in a stock call to action or a line other pages share.${cluster ? ` Most are on ${code(cluster.section)} (${num(cluster.templated)} of ${num(cluster.pages)} pages).` : ""}</p></div>`,
        span: 3,
      },
      pfOk && {
        t: "Product details in the schema",
        body: mbars(
          PRODUCT.map(([k, l]) => ({ l, v: pf[k], c: pf[k] * 2 >= pf.products ? COL.g : COL.y })).sort(
            (a, b) => b.v - a.v,
          ),
          { max: pf.products },
        ),
        note: `Of ${plural(pf.products, "product")}. Google wants each one the product has.`,
        span: 3,
      },
      (zOk || ixOk) && {
        t: "Pages found and indexed",
        lede: parts.coverage?.lede || "",
        body: mbars(
          [
            zOk && { l: "Known URLs", v: Math.max(z.known, z.sitemapUrls), c: COL.n },
            zOk && { l: "Crawled", v: z.crawled, c: COL.t },
            ixOk && { l: "Google indexed", v: ix.indexed, c: COL.g },
            ixOk && { l: "Not indexed", v: ix.notIndexed, c: COL.r },
          ].filter(Boolean),
        ),
        span: 3,
      },
      sections.length > 1 && {
        t: "Where the pages are",
        body: split(
          sections
            .slice(0, 5)
            .map((s, i) => ({ l: esc(s.path), v: s.pages, s: `${Math.round(s.share * 100)}%`, c: TINTS[i] })),
          "Pages by section",
        ),
        note: `${num(sections.reduce((s, x) => s + x.pages, 0))} crawled pages`,
        span: 3,
      },
      low.length && {
        t: "Accessibility (Lighthouse)",
        body: mbars(
          low.map(x => ({ l: code(x.path), v: x.score, c: bandCol(x.score) })),
          { max: 100, wide: true },
        ),
        note: `${plural(a11y.length, "page")} with failed checks${a11y.length > 10 ? "; the 10 lowest" : ""}`,
        span: 3,
      },
      seen.length && {
        t: "The first screen",
        body: `<div class="matrix"><span></span><span class="h">Phone</span><span class="h">Desktop</span><span>H1 shows</span>${frac(h1("phone"), seen.length)}${frac(h1("desktop"), seen.length)}<span>A button shows</span>${frac(cta("phone"), seen.length)}${frac(cta("desktop"), seen.length)}</div>`,
        note: "Sample pages loaded again in Chrome",
        span: 3,
      },
      cmp && {
        t: `You and ${esc(cmp.rival)}`,
        id: "rival",
        lede: "Both sites crawled the same way, on the pages each lets search engines index.",
        body: `<div class="tablewrap"><table><thead><tr><th scope="col">Measure</th><th scope="col">You</th><th scope="col">${esc(cmp.rival)}</th></tr></thead><tbody>${cmp.rows
          .map(r => {
            const ahead = r.better && r.you !== r.them ? (r.better === "more") === r.you > r.them : null;
            return `<tr><td>${esc(r.label)}</td><td class="nw">${num(r.you)}${ahead === null ? "" : ` <small class="${ahead ? "ahead" : "behind"}">${ahead ? "ahead" : "behind"}</small>`}</td><td class="nw">${num(r.them)}</td></tr>`;
          })
          .join("")}</tbody></table></div>`,
        span: 3,
      },
    ],
  };
}
