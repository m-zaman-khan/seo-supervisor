// @ts-check
// The speed and image panels, with Lighthouse's details and accessibility checks.
import { BANDS, band, passes } from "../../checks/speed.mjs";
import { ICON, esc, fmtDate, inl, noteCode, noteMd, notePath, num, obj, plural } from "../format.mjs";
import { LCP_PART } from "../overview-lines.mjs";
import { listedIn } from "../panel.mjs";

export function speedPanels({ raw, mdFile, lighthouse }) {
  // Images ranked by what converting or resizing them would save, top 15. Crawled text is escaped.
  const imageRows = (Array.isArray(raw.images) ? raw.images : [])
    .filter(i => obj(i) && typeof i.url === "string" && Number.isFinite(i.bytes) && i.estSaving > 0)
    .sort((a, b) => b.estSaving - a.estSaving)
    .slice(0, 15);
  const kbOf = n => `${num(Math.round(n / 1024))} KB`;
  const imageWhat = i => [i.format, i.width && i.height && `${i.width} × ${i.height} px`].filter(Boolean).join(" · ");
  const IMAGES_INTRO =
    "A rough estimate of what WebP and resizing to 1,600 px wide would save: Google measured lossy WebP 25–34% smaller than JPEG and lossless WebP 26% smaller than PNG, and the low end is used. Information only: it never changes the score. With your yes, scripts/images.mjs converts the JPEG and PNG ones and keeps the originals (it needs the optional image add-on: npx seo-supervisor --with-image-tools).";
  const images = () =>
    imageRows.length && {
      cls: "images",
      title: "Images by possible saving",
      blocks: [
        { p: IMAGES_INTRO },
        {
          head: ["Image", "Size", "Format", "Possible saving"],
          align: ["---", "---:", "---", "---:"],
          rows: imageRows.map(i => [
            { code: notePath(i.url) },
            kbOf(i.bytes),
            imageWhat(i),
            `about ${kbOf(i.estSaving)}`,
          ]),
        },
      ],
    };

  // Every failed audit except accessibility ones, which the accessibility panel lists, so none shows twice. Titles come
  // from Lighthouse (Markdown backticks included) and files from the site, so both are escaped.
  const isA11y = a => a.category === "Accessibility";
  const lhRuns = lighthouse
    .map(x => ({ path: notePath(x.url), audits: x.detail.filter(a => !isA11y(a)) }))
    .filter(x => x.audits.length);
  const LH_INTRO =
    "Every audit each Lighthouse run failed, with the files or page elements it names (10 at most). The accessibility ones are under Lighthouse's accessibility checks. Information only: Lighthouse's lab results don't change the score.";
  // Lighthouse titles carry `code`: shown as code on the page, escaped in the Markdown.
  const auditTitle = a => ({ html: inl(a.title), md: noteMd(a.title) });
  const codesOf = a => ({
    html: a.items.map(s => `<code>${esc(s)}</code>`).join(", "),
    md: a.items.map(noteCode).join(", "),
  });
  // Each page a list of its own (### in the Markdown); the page shows the first 10 pages, the Markdown all.
  const lighthouseDetail = () =>
    lhRuns.length && {
      cls: "lhdetail",
      title: "Lighthouse details",
      count: plural(lhRuns.length, "page"),
      blocks: [
        { p: LH_INTRO },
        ...lhRuns.map((x, i) => ({
          mdOnly: i >= 10,
          sub: [{ code: x.path }, ` · ${plural(x.audits.length, "failed audit")}`],
          heading: { code: x.path },
          blocks: [
            {
              rows: x.audits.map(a => [
                auditTitle(a),
                {
                  html: `${esc(a.category || "")}${a.items.length ? ` · ${codesOf(a).html}` : ""}`,
                  md: `${a.category ? ` (${noteMd(a.category)})` : ""}${a.items.length ? `: ${codesOf(a).md}` : ""}`,
                },
                "",
              ]),
            },
          ],
        })),
        lhRuns.length > 10 && listedIn(lhRuns.length, mdFile),
      ],
    };

  // Speed and image details, in one collapsed panel. Crawled and third-party text (paths, element labels, hosts,
  // versions) is escaped by the two callers.
  const mediaNums = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
  const mediaPair = (k, [a, b]) =>
    k === "cls"
      ? `CLS ${a} → ${b}`
      : k === "inp"
        ? `INP ${Math.round(a)} → ${Math.round(b)} ms`
        : `LCP ${(a / 1000).toFixed(1)} → ${(b / 1000).toFixed(1)} s`;
  const mediaPairs = (o, keys = ["lcp", "inp", "cls"]) =>
    keys
      .filter(k => mediaNums(o?.[k], 2))
      .map(k => mediaPair(k, o[k]))
      .join(" · ");
  const mediaDay = (s, year = false) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? fmtDate(s, year) : null);
  const mediaList = (xs, f, max = 5) =>
    xs.slice(0, max).map(f).join(" · ") + (xs.length > max ? ` and ${num(xs.length - max)} more` : "");
  const mediaLines = () => {
    const s = obj(raw.speed),
      m = obj(raw.media) || {},
      L = [],
      arr = x => (Array.isArray(x) ? x.filter(obj) : []),
      str = x => typeof x === "string" && x !== "";
    const samples = arr(s?.samples),
      v = obj(samples.find(x => obj(x.origin))?.origin) || obj(samples.find(x => obj(x.field))?.field);
    const KEYS = ["lcp", "inp", "cls", "fcp", "ttfb"],
      pct = x => `${Math.round(x * 100)}%`;
    const shares = KEYS.filter(k => mediaNums(v?.shares?.[k], 3)).map(
      k => `${k.toUpperCase()} ${v.shares[k].map(pct).join(" / ")}`,
    );
    if (shares.length) L.push(`Share of real visits that were good / needs improvement / poor: ${shares.join(" · ")}.`);
    const other = ["fcp", "ttfb"]
      .filter(k => Number.isFinite(v?.[k]))
      .map(k => `${k.toUpperCase()} ${(v[k] / 1000).toFixed(1)} s (${band(k, v[k])})`);
    if (other.length)
      L.push(
        `Other real-user numbers, not Core Web Vitals: ${other.join(" · ")}. Google's lines: FCP good up to 1.8 s, poor over 3 s; TTFB good up to 0.8 s, poor over 1.8 s, as a rough guide.`,
      );
    const t = obj(s?.trend),
      p = obj(t?.period),
      weeks = Number.isInteger(t?.weeks) ? t.weeks : 0;
    if (p && mediaDay(p.from) && mediaDay(p.to))
      L.push(`Real-user data period: CrUX's latest 28 days, ${mediaDay(p.from)} – ${mediaDay(p.to, true)}.`);
    else if (v && (v.shares || v.fcp != null || v.ttfb != null))
      L.push("Real-user data period: PageSpeed's numbers cover the last 28 days of Chrome visits.");
    const nav = obj(t?.navigation),
      navShare = k => (Number.isFinite(nav?.[k]) && nav[k] >= 0 && nav[k] <= 1 ? nav[k] : null),
      navPct = x => `${(100 * x).toFixed(x < 0.1 ? 1 : 0)}%`;
    const navParts = [
      ["back_forward_cache", "straight from the back/forward cache"],
      ["back_forward", "Back or Forward visits that loaded again"],
      ["prerender", "prerendered"],
    ].filter(([k]) => navShare(k) != null);
    if (navParts.length)
      L.push(
        `How real Chrome visits reached the pages (CrUX): ${navParts.map(([k, w]) => `${navPct(navShare(k))} ${w}`).join(", ")}. Back and Forward visits that load again are the ones the back/forward cache could make instant (PERF-10); prerendering comes from speculation rules (PERF-09).`,
      );
    const late = mediaPairs(t, ["inp", "cls"]),
      avg = mediaPairs(obj(t?.avg4));
    if (weeks && (late || avg))
      L.push(
        [
          late && `Over ${weeks} weeks (first week → latest): ${late}.`,
          avg && `4-week averages: ${avg} (the first four weeks against the last four).`,
        ]
          .filter(Boolean)
          .join(" "),
      );
    const pt = obj(s?.pageTrend),
      ptw = mediaPairs(obj(pt?.trend));
    if (ptw && str(pt.url))
      L.push(
        `${notePath(pt.url) === "/" ? "Home page" : notePath(pt.url)} alone: ${ptw} over ${num(pt.trend.weeks || 0)} weeks.`,
      );
    const tab = obj(s?.tablet),
      tl = obj(tab?.trend)?.lcp,
      tb = obj(tab?.lcpBreakdown);
    if (mediaNums(tl, 2)) {
      const [k] = Object.keys(LCP_PART).sort((x, y) => (tb?.[y] || 0) - (tb?.[x] || 0));
      L.push(
        `Tablet (whole site): ${mediaPair("lcp", tl)} over ${num(tab.trend.weeks || 0)} weeks${tb && Number.isFinite(tb[k]) ? `; most of the LCP goes on ${LCP_PART[k][0]} (${(tb[k] / 1000).toFixed(1)} s)` : ""}.`,
      );
    }
    const heroes = arr(m.heroImages).filter(h => str(h.url) && str(h.element));
    if (heroes.length)
      L.push(
        `Largest paint in the lab (the LCP element): ${mediaList(heroes, h => `${notePath(h.url)} → ${str(h.src) ? `${h.src} (${h.element})` : h.element}${str(h.source) ? `, ${h.source}` : ""}`)}.`,
      );
    const shifts = arr(raw.labSpeed).filter(x => str(x.url) && Array.isArray(x.shifted) && x.shifted.some(str));
    if (shifts.length)
      L.push(
        `Layout shifts in the lab (the elements that moved most in the worst burst): ${mediaList(shifts, x => `${notePath(x.url)} → ${x.shifted.filter(str).join(", ")}`)}.`,
      );
    const med = obj(m.lighthouseMedians),
      medParts = [
        ["Performance", "performance"],
        ["SEO", "seo"],
        ["Accessibility", "accessibility"],
        ["Best practices", "bestPractices"],
      ]
        .filter(([, k]) => Number.isFinite(med?.[k]))
        .map(([n, k]) => `${n} ${med[k]}`);
    if (medParts.length && Number.isInteger(med.pages))
      L.push(`Lighthouse medians across ${num(med.pages)} pages: ${medParts.join(" · ")}.`);
    const runs = lighthouse.filter(x => Number.isInteger(x.passed)),
      ver = runs.find(x => str(x.version))?.version;
    if (runs.length)
      L.push(
        `Lighthouse${ver ? ` ${ver}` : ""}: ${mediaList(runs, x => `${notePath(x.url)} passed ${num(x.passed)} audits, failed ${num(x.detail.length)}`)}.`,
      );
    const psiVer = samples.map(x => obj(x.lab)?.version).find(str);
    if (psiVer) L.push(`PageSpeed's lab runs used Lighthouse ${psiVer}.`);
    const st = obj(m.serverTimes),
      slow = arr(st?.slow).filter(x => str(x.url) && Number.isFinite(x.ms));
    if (st && [st.pages, st.median, st.p95].every(Number.isFinite))
      L.push(
        `Server response time, one request per page from this machine, ${num(st.pages)} pages: median ${num(st.median)} ms, the slowest 5% from ${num(st.p95)} ms.${slow.length ? ` Over 0.8 s (web.dev's “good” time to first byte for real visitors): ${mediaList(slow, x => `${notePath(x.url)} ${(x.ms / 1000).toFixed(1)} s`)}.` : ""}`,
      );
    const ds = obj(m.domShape),
      deep = arr(ds?.deep).filter(d => str(d.url) && Number.isFinite(d.depth)),
      wide = arr(ds?.wide).filter(d => str(d.url) && str(d.tag) && Number.isFinite(d.children));
    if (deep.length)
      L.push(
        `Nested more than 32 levels deep (our own line, from older Lighthouse advice): ${mediaList(deep, d => `${notePath(d.url)} ${d.depth} levels`)}. Deep nesting usually means wrapper elements that could go.`,
      );
    if (wide.length)
      L.push(
        `An element with more than 60 children (our own line): ${mediaList(wide, d => `${notePath(d.url)} ${d.tag} (${num(d.children)})`)}. Long lists can load in parts.`,
      );
    const cr = obj(m.imageCredits);
    if (cr && Number.isInteger(cr.read) && cr.read > 0) {
      const ai = (Array.isArray(cr.ai) ? cr.ai : []).filter(str),
        aiN = Number.isInteger(cr.aiCount) ? cr.aiCount : ai.length,
        none = (Array.isArray(cr.noCreator) ? cr.noCreator : []).filter(str);
      L.push(
        `Image credits, read from ${plural(cr.read, "image")}: ${num(cr.creator || 0)} name a creator, ${num(aiN)} ${aiN === 1 ? "is" : "are"} labelled as made with AI${ai.length ? ` (${mediaList(ai, notePath)})` : ""}, ${num(cr.c2pa || 0)} carry Content Credentials (C2PA).${none.length ? ` No creator: ${mediaList(none, notePath)}.` : ""}`,
      );
    }
    const ca = obj(m.imageCache),
      unc = (Array.isArray(ca?.uncached) ? ca.uncached : []).filter(str),
      hosts = Object.entries(obj(ca?.otherHosts) || {}).filter(([h, n]) => str(h) && Number.isInteger(n));
    const uncN = Number.isInteger(ca?.uncachedCount) ? ca.uncachedCount : unc.length;
    if (ca && ((Number.isInteger(ca.checked) && ca.checked > 0) || hosts.length))
      L.push(
        [
          ca.checked > 0 &&
            (uncN
              ? `Image caching: ${num(uncN)} of ${plural(ca.checked, "image")} are sent with no cache lifetime${unc.length ? ` (${mediaList(unc, notePath)})` : ""}, so browsers download them again on every visit.`
              : `Image caching: ${ca.checked === 1 ? "the 1 image checked is" : `all ${num(ca.checked)} images checked are`} sent with a cache lifetime.`),
          str(ca.cdn) && `They come through ${ca.cdn}.`,
          hosts.length && `Images on other hosts: ${mediaList(hosts, ([h, n]) => `${h} (${num(n)})`)}.`,
        ]
          .filter(Boolean)
          .join(" "),
      );
    return L;
  };
  const MEDIA_INTRO = "Information only: none of this changes the score.";
  const speedDetails = () => {
    const L = mediaLines();
    return (
      L.length && { cls: "media", title: "Speed and image details", blocks: [MEDIA_INTRO, ...L].map(p => ({ p })) }
    );
  };

  // lighthouse.mjs keeps each failed audit with its category title, "Accessibility" in the English runs it starts.
  // Accessibility audits are pass or fail, and some checks, such as trapped focus, need a manual review.
  // https://developer.chrome.com/docs/lighthouse/accessibility/scoring
  const a11yRuns = lighthouse
    .map(x => ({
      path: notePath(x.url),
      score: Number.isInteger(x.scores?.accessibility) ? x.scores.accessibility : null,
      audits: x.detail.filter(isA11y),
    }))
    .filter(x => x.audits.length);
  const A11Y_INTRO =
    "Lighthouse's own accessibility checks that failed on each page it ran, with the page elements it names (10 at most). Each check is pass or fail. They're Lighthouse's checks, not SEO Supervisor's, and they can't find everything: some problems, such as keyboard focus that gets trapped, only a person can check. Information only: they don't change the score.";
  const a11yHead = x =>
    `${x.score != null ? `Accessibility ${x.score} · ` : ""}${plural(x.audits.length, "failed check")}`;
  // The summary is written into the page as is ("Lighthouse's").
  const a11y = () =>
    a11yRuns.length && {
      cls: "a11y",
      title: "Lighthouse's accessibility checks",
      summary: { html: `Lighthouse's accessibility checks · ${plural(a11yRuns.length, "page")} with failed checks` },
      fold: { html: "Lighthouse's accessibility checks" },
      count: plural(a11yRuns.length, "page"),
      blocks: [
        { p: A11Y_INTRO },
        ...a11yRuns.map((x, i) => ({
          mdOnly: i >= 10,
          sub: [{ code: x.path }, ` · ${a11yHead(x)}`],
          heading: [{ code: x.path }, ` (${a11yHead(x)})`],
          blocks: [
            {
              rows: x.audits.map(a => [
                auditTitle(a),
                { html: codesOf(a).html, md: a.items.length ? `: ${codesOf(a).md}` : "" },
                "",
              ]),
            },
          ],
        })),
        a11yRuns.length > 10 && listedIn(a11yRuns.length, mdFile),
      ],
    };
  return { images, lighthouseDetail, speedDetails, a11y };
}

// Lighthouse's mobile bands for Total Blocking Time:
// https://developer.chrome.com/docs/lighthouse/performance/lighthouse-total-blocking-time
const TBT = [200, 600];
const RATE = { good: ["Good", "b5"], "needs improvement": ["Needs improvement", "b3"], poor: ["Poor", "b1"] };
const rateOf = (metric, v) =>
  RATE[metric === "tbt" ? (v <= TBT[0] ? "good" : v <= TBT[1] ? "needs improvement" : "poor") : band(metric, v)];
// Each metric's scale runs to half again its poor limit, so the marker has room past it.
/** @type {[string, string, string, (v: number) => string[], (x: number) => string][]} */
const VITALS = [
  ["lcp", "LCP", "main content shows", v => [num(+(v / 1000).toFixed(1)), "s"], ms => `${num(ms / 1000)} s`],
  ["inp", "INP", "reacts to taps", v => [num(Math.round(v)), "ms"], ms => `${num(ms)} ms`],
  ["cls", "CLS", "layout stays still", v => [String(Math.round(v * 100) / 100), ""], x => String(x)],
];
/** Core Web Vitals for real visitors as three readings on their bands, then each page's lab test. */
export function vitalsHtml(raw) {
  const sp = obj(raw.speed);
  const samples = (Array.isArray(sp?.samples) ? sp.samples : []).filter(obj);
  const strategy = esc(sp?.strategy || "mobile");
  const site = samples.find(x => obj(x.origin))?.origin;
  const v = site || samples.find(x => obj(x.field))?.field;
  const field = obj(v) && Number.isFinite(v.lcp);
  const ok = field && passes(v);
  const vitals = field
    ? `<div class="pass-banner ${ok ? "b5" : "b1"}">${ok ? ICON.tick : ICON.info}<div><b>${ok ? "Passes" : "Fails"} Core Web Vitals</b><p>Real visitors (${strategy}) on ${site ? "the whole site" : "this page"}. ${ok ? "All three are in Google's good range." : "At least one is outside Google's good range."}</p></div></div>
  <div class="vitals">${VITALS.filter(([k]) => Number.isFinite(v[k]))
    .map(([k, name, says, fmt, lim]) => {
      const [good, poor] = BANDS[k],
        max = poor * 1.5,
        [n, unit] = fmt(v[k]),
        [word, cls] = rateOf(k, v[k]);
      return `<div class="panel vital"><span class="eyebrow">${name} · ${says}</span><span class="v">${n}${unit ? `<small>${unit}</small>` : ""}</span><span class="chip ${cls}">${word}</span><div class="range" style="--g:${+((100 * good) / max).toFixed(2)}fr;--n:${+((100 * (poor - good)) / max).toFixed(2)}fr;--p:${+((100 * (max - poor)) / max).toFixed(2)}fr" aria-hidden="true"><i></i><i></i><i></i><b style="left:calc(${+((100 * Math.min(v[k], max)) / max).toFixed(1)}% - 2px)"></b></div><div class="range-l"><span>Good up to ${lim(good)}</span><span>Poor over ${lim(poor)}</span></div></div>`;
    })
    .join("")}</div>`
    : "";
  const labs = samples.filter(x => obj(x.lab) && Number.isFinite(x.lab.lcp)).slice(0, 3);
  const path = u => {
    try {
      return new URL(u).pathname;
    } catch {
      return String(u || "");
    }
  };
  const lab = labs.length
    ? `<section class="panel labcard"><h2>Lab test</h2><p class="card-sub">Lighthouse (${strategy}, lab): one load per page, a guide to what changed rather than what visitors see.</p>${labs
        .map(
          x =>
            `<div class="labrow">${labs.length > 1 || x.url ? `<code>${esc(path(x.url))}</code>` : ""}<dl class="labnums">${
              /** @type {[string, string, string[]][]} */ ([
                ["lcp", "LCP", [num(+(x.lab.lcp / 1000).toFixed(1)), "s"]],
                ["cls", "CLS", [String(Math.round(x.lab.cls * 100) / 100), ""]],
                ["tbt", "TBT (Total Blocking Time)", [num(Math.round(x.lab.tbt)), "ms"]],
              ])
                .filter(([k]) => Number.isFinite(x.lab[k]))
                .map(([k, name, [n, unit]]) => {
                  const [word, cls] = rateOf(k, x.lab[k]);
                  return `<div><dt>${name}</dt><dd>${n}${unit ? `<small>${unit}</small>` : ""}</dd><span class="chip ${cls}">${word}</span></div>`;
                })
                .join("")
            }</dl></div>`,
        )
        .join("")}</section>`
    : "";
  return vitals + lab;
}
