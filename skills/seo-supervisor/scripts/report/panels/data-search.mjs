// @ts-check
// Search & AI panels from the tools' results. Each returns a view model, or null with nothing to show; report/panel.mjs
// escapes the text from logs, Search Console and the crawl.
import { fmtDate, num, obj, plural, isCount, isText, notePath } from "../format.mjs";
import { fromLine, periodOf, sameSource } from "../sources.mjs";
import { GTYPE, brandLabel, byBrandNames } from "../traffic.mjs";

const arr = x => (Array.isArray(x) ? x.filter(obj) : []);
const fin = Number.isFinite;
const pct = (was, now) =>
  was > 0 ? `${now >= was ? "+" : "−"}${Math.abs(Math.round((100 * (now - was)) / was))}%` : "";
const MD_MAX = 50; // Markdown rows, a local cap (the page shows 10)

// logScan is log-scan.json whole. User agents can be spoofed, so every count is "requests claiming to be". Only 404s
// the site doesn't link to show here, as linked ones are findings. Kinds are data/ai-bots.json's groups.
const KIND = { search: "Search", "ai-search": "AI search or answers", "ai-training": "AI training", other: "Other" };
export function logsPanel({ raw }) {
  const l = obj(raw.logScan);
  if (!l) return null;
  const bots = Object.entries(obj(l.bots) || {})
    .filter(([, b]) => obj(b) && isCount(b.requests) && b.requests > 0)
    .sort((a, b) => b[1].requests - a[1].requests);
  const ai = Object.entries(obj(l.aiReferrals) || {})
    .filter(([, r]) => obj(r) && isCount(r.visits) && r.visits > 0)
    .sort((a, b) => b[1].visits - a[1].visits);
  const g = obj(l.googleReferrals),
    google = g && isCount(g.visits) && g.visits > 0 ? g : null;
  const lost = arr(l.repeated404s).filter(r => isText(r.path) && isCount(r.requests));
  const w = obj(l.crawlWaste),
    waste = w && isCount(w.requests) && w.requests > 0 && isCount(w.wasted) ? w : null,
    never = obj(waste?.neverAsked);
  if (!bots.length && !ai.length && !google && !lost.length && !waste) return null;
  const SPENT = {
    parameters: "Parameter URLs",
    redirects: "Redirects",
    notFound: "404 or 410 (not waste)",
    soft404: "Soft 404 pages",
  };
  const tops = list =>
    arr(list)
      .filter(p => isText(p.path) && isCount(p.visits))
      .slice(0, 3)
      .flatMap((p, i) => [i ? ", " : "", { code: p.path }, ` ${num(p.visits)}`]);
  const ip = b =>
    obj(b.ipCheck) && isCount(b.ipCheck.verified)
      ? `${num(b.ipCheck.verified)} from ${b.vendor || "the vendor"}'s addresses`
      : "";
  const p = obj(l.period),
    when =
      p && [p.from, p.to].every(d => typeof d === "string" && d)
        ? ` Logs from ${fmtDate(p.from)} to ${fmtDate(p.to)}.`
        : "";
  return {
    tab: "search-ai",
    cls: "logs",
    title: "Server logs",
    count: bots.length ? plural(bots.length, "bot") : "",
    blocks: [
      {
        p: `${fromLine(raw, "logScan")}${when} User agents can be spoofed, so each count is requests claiming to be that bot. Information only: none of this changes the score.`.trim(),
      },
      bots.length && {
        head: ["Bot", "Vendor", "Kind", "Requests", "Paths"],
        align: ["---", "---", "---", "---:", "---:"],
        cap: 10,
        rows: bots
          .slice(0, MD_MAX)
          .map(([name, b]) => [
            { code: name },
            String(b.vendor ?? ""),
            KIND[b.group] || String(b.group ?? ""),
            `${num(b.requests)}${ip(b) ? ` (${ip(b)})` : ""}`,
            isCount(b.paths) ? num(b.paths) : "",
          ]),
      },
      ai.length && {
        sub: "Visits referred by AI assistants",
        heading: "Visits referred by AI assistants",
        blocks: [
          {
            rows: ai.map(([s, r]) => [
              { code: s },
              [
                `${plural(r.visits, "visit")}`,
                ...(tops(r.topPages).length ? [" · top pages: ", ...tops(r.topPages)] : []),
              ],
            ]),
          },
        ],
      },
      google && {
        sub: "Visits referred by Google Search",
        heading: "Visits referred by Google Search",
        blocks: [
          {
            p: [
              `${plural(google.visits, "visit")} with a Google Search referrer`,
              ...(tops(google.topPages).length ? [" · top pages: ", ...tops(google.topPages)] : []),
              ". Browsers and apps often drop the referrer, so Search Console's clicks are the real number.",
            ],
          },
        ],
      },
      waste && {
        sub: "Googlebot's crawl",
        heading: "Googlebot's crawl",
        blocks: [
          {
            p: `${num(waste.wasted)} of Googlebot's ${num(waste.requests)} requests (${Math.round((1000 * waste.wasted) / waste.requests) / 10}%) went to parameter URLs, redirects and soft 404 pages. Known 404 and 410 URLs are listed but not counted: Google says they don't drain crawl budget. That only matters on a large site: Google says crawl budget starts to count from roughly 10,000 pages that change daily. log-scan makes it a finding from 10,000 URLs asked and a quarter of the requests (our own lines).`,
          },
          {
            head: ["Spent on", "Requests", "Top patterns"],
            align: ["---", "---:", "---"],
            rows: Object.entries(SPENT)
              .map(([k, label]) => [label, obj(waste[k])])
              .filter(([, x]) => x && isCount(x.requests))
              .map(([label, x]) => [
                label,
                num(x.requests),
                arr(x.top)
                  .filter(t => isText(t.pattern) && isCount(t.requests))
                  .slice(0, 3)
                  .flatMap((t, i) => [i ? ", " : "", { code: t.pattern }, ` ${num(t.requests)}`]),
              ]),
          },
          never &&
            isCount(never.count) &&
            never.count > 0 && {
              p: `${num(never.count)} of the crawl's indexable pages got no request from Googlebot in these logs: new, or linked too weakly for Google to find soon.`,
            },
        ],
      },
      lost.length && {
        sub: "URLs that keep answering 404 to search crawlers",
        heading: "URLs that keep answering 404 to search crawlers",
        blocks: [
          {
            p: "The site doesn't link to these. A 404 is right for a removed page; if one moved, 301 it to its new home.",
          },
          {
            rows: lost.slice(0, MD_MAX).map(r => {
              const who = Array.isArray(r.bots) ? r.bots.filter(isText) : [];
              return [
                { code: r.path },
                `${plural(r.requests, "request")}${who.length ? ` from ${who.join(", ")}` : ""}`,
              ];
            }),
            cap: 10,
          },
        ],
      },
    ],
  };
}

// The brand trend needs `previous`, Google's brand label for the period before, set only when Google labelled all of
// it. The current split alone is already a search line.
const side = x => (obj(x) && fin(x.clicks) && fin(x.impressions) ? x : null);
export function brandTrendPanel({ raw }) {
  const b = obj(raw.brandSplit),
    was = obj(b?.previous);
  if (!side(b?.branded) || !side(b?.nonBranded) || !side(was?.branded) || !side(was?.nonBranded)) return null;
  const period = periodOf(raw, "brandSplit");
  const row = (label, x) => [
    label,
    num(x.branded.clicks),
    num(x.branded.impressions),
    num(x.nonBranded.clicks),
    num(x.nonBranded.impressions),
  ];
  const move = k =>
    `${num(was[k].clicks)} → ${num(b[k].clicks)} clicks${pct(was[k].clicks, b[k].clicks) ? ` (${pct(was[k].clicks, b[k].clicks)})` : ""}`;
  return {
    tab: "search-ai",
    cls: "brandtrend",
    title: "Brand and other searches over time",
    count: "2 periods",
    blocks: [
      {
        p: `${fromLine(raw, "brandSplit")} ${brandLabel(b)}: ${move("branded")}; other searches: ${move("nonBranded")}. Growth that comes only from people who already know the brand isn't new reach.${byBrandNames(b) ? " It counts only the searches Search Console lists, so the two sides don't add up to the site's total." : ""} Information only.`.trim(),
      },
      {
        head: ["Period", "Brand clicks", "Brand impressions", "Other clicks", "Other impressions"],
        align: ["---", "---:", "---:", "---:", "---:"],
        rows: [
          row(isText(was.from) && isText(was.to) ? `${was.from} to ${was.to}` : "The period before", was),
          row(isText(period) ? period : "This period", b),
        ],
      },
    ],
  };
}

// Pages and period come from the same source as the queries, else the pages' own source. Searches are third-party
// text, escaped.
export function topSearchesPanel({ raw }) {
  const of = raw.queries === undefined ? "traffic" : "queries",
    traffic = obj(sameSource(raw, of, "traffic")),
    period = periodOf(raw, of);
  const byClicks = (a, b) => b.clicks - a.clicks || b.impressions - a.impressions;
  const searches = arr(raw.queries)
    .filter(q => isText(q.query) && fin(q.clicks) && fin(q.impressions))
    .sort(byClicks);
  const pages = Object.entries(traffic || {})
    .filter(([, t]) => obj(t) && fin(t.clicks) && fin(t.impressions))
    .map(([path, t]) => ({ path, ...t }))
    .sort(byClicks);
  if (!searches.length && !pages.length) return null;
  return {
    tab: "search-ai",
    cls: "topsearches",
    title: "Top searches and pages",
    count: searches.length ? plural(searches.length, "search", "searches") : plural(pages.length, "page"),
    blocks: [
      {
        p: `${fromLine(raw, of)}${isText(period) ? ` Google Search, ${period.charAt(0).toLowerCase()}${period.slice(1)}.` : ""} Google hides searches very few people make, so the searches add up to fewer clicks than the pages. Information only.`.trim(),
      },
      searches.length && {
        sub: "What people search to find you",
        heading: "What people search to find you",
        blocks: [
          {
            head: ["Search", "Clicks", "Impressions", "Position"],
            align: ["---", "---:", "---:", "---:"],
            cap: 10,
            rows: searches
              .slice(0, MD_MAX)
              .map(q => [q.query, num(q.clicks), num(q.impressions), fin(q.position) ? String(q.position) : ""]),
          },
        ],
      },
      pages.length && {
        sub: "Pages with the most clicks",
        heading: "Pages with the most clicks",
        blocks: [
          {
            card: "pages",
            head: ["Page", "Clicks", "Impressions"],
            align: ["---", "---:", "---:"],
            cap: 10,
            rows: pages.slice(0, MD_MAX).map(t => [{ code: t.path }, num(t.clicks), num(t.impressions)]),
            bars: pages.slice(0, 10).map(t => ({
              label: { code: t.path },
              pct: (100 * t.clicks) / (pages[0].clicks || 1),
              main: [{ b: num(t.clicks) }, " clicks"],
              sub: `${num(t.impressions)} impressions`,
            })),
          },
        ],
      },
    ],
  };
}

// keywordIdeas is keyword-ideas.json whole; its link ideas and missing searches have their own panels. Phrases come
// from Search Console and pages from the crawl, so both are escaped.
const IDEAS = [
  [
    "almostThere",
    "Almost there",
    "Searches at position 8 to 20 with impressions: a small improvement can bring them onto page one.",
  ],
  [
    "gaps",
    "Shown for, but no page is about it",
    "Searches below page one where no page's title or H1 holds the search's main words. A new page or a section could answer them.",
  ],
  ["questions", "Questions people search", "Each could be an FAQ entry or a section on the page that fits best."],
  [
    "siteSearch",
    "Searched on your site",
    "What people typed into the site's own search box (Google Analytics): things visitors expected the site to have.",
  ],
];
export function keywordIdeasPanel({ raw }) {
  const k = obj(raw.keywordIdeas),
    kd = obj(raw.keywordData);
  const groups = IDEAS.map(
    ([key, title, what]) =>
      /** @type {[string, string, any[]]} */ ([title, what, arr(k?.[key]).filter(i => isText(i.phrase))]),
  ).filter(([, , list]) => list.length);
  if (!groups.length) return null;
  const volume = new Map(
    arr(kd?.keywords)
      .filter(r => isText(r.keyword) && fin(r.volume))
      .map(r => [r.keyword.toLowerCase(), r.volume]),
  );
  const ev = i => {
    const e = i.evidence,
      v = volume.get(i.phrase.toLowerCase());
    const parts =
      obj(e) && fin(e.impressions)
        ? [
            `${plural(e.impressions, "impression")}${fin(e.position) ? `, position ${e.position}` : ""}`,
            ...(isText(e.page) ? [", shows ", { code: e.page }] : []),
          ]
        : obj(e) && fin(e.searches)
          ? [
              `${plural(e.searches, "search", "searches")} on the site`,
              ...(isText(e.page) ? [" · about it: ", { code: e.page }] : []),
            ]
          : [];
    return fin(v)
      ? [`${num(v)} searches a month${place ? ` in ${place}` : ""}`, ...(parts.length ? [" · ", ...parts] : [])]
      : parts.length
        ? parts
        : "";
  };
  const place = isText(kd?.location) ? kd.location.split(",").join(", ") : "";
  const volumes = volume.size
    ? `Searches a month${place ? ` in ${place}` : ""} are from your ${isText(kd.serviceName) ? kd.serviceName : "keyword data"} account; none are guessed.`
    : "There are no search volumes: those need paid data, and none are guessed.";
  return {
    tab: "search-ai",
    cls: "keywordideas",
    title: "Keyword ideas",
    count: num(groups.reduce((n, [, , list]) => n + list.length, 0)),
    blocks: [
      {
        p: `${fromLine(raw, "keywordIdeas")} From Search Console${arr(k?.siteSearch).length ? " and the site's own search, as Google Analytics records it" : ""}. You pick which ideas become targets. ${volumes} Information only.`.trim(),
      },
      ...groups.map(([title, what, list]) => ({
        sub: `${title} (${num(list.length)})`,
        heading: title,
        blocks: [{ p: what }, { rows: list.slice(0, MD_MAX).map(i => [i.phrase, ev(i), ": "]), cap: 10 }],
      })),
    ],
  };
}

const SEED_FROM = { ideas: "keyword ideas", suggestions: "keyword suggestions", related: "related keywords" };
// keywordData is keyword-data.json; text from the service is escaped.
export function keywordDataPanel({ raw }) {
  const k = obj(raw.keywordData);
  const rows = arr(k?.keywords).filter(r => isText(r.keyword)),
    rivals = arr(k?.competitors).filter(c => isText(c.domain) && arr(c.keywords).length),
    ideas = arr(k?.ideas).filter(r => isText(r.keyword));
  if (!rows.length && !rivals.length && !ideas.length) return null;
  const n = v => (fin(v) ? num(v) : "–"),
    name = isText(k.serviceName) ? k.serviceName : "keyword data";
  const country =
    isText(k.country) && /^[A-Z]{2}$/.test(k.country)
      ? new Intl.DisplayNames(["en"], { type: "region" }).of(k.country)
      : "";
  const where = [country, isText(k.language) ? `in ${k.language}` : ""].filter(Boolean).join(", ");
  const missing = (Array.isArray(k.notFound) ? k.notFound : []).filter(isText);
  const intent = r => (Array.isArray(r.intent) ? r.intent : []).filter(isText).join(", ");
  // Google Ads volumes for a place have no difficulty or intent, and no figure is "no data", never the country's.
  const place = isText(k.location) ? k.location.split(",").join(", ") : "";
  return {
    tab: "search-ai",
    cls: "keyworddata",
    title: "Keyword data",
    blocks: [
      {
        p: `${fromLine(raw, "keywordData")} From your ${name} account${
          place
            ? `, for ${place}: monthly Google searches there, from Google Ads, and cost per click in US dollars. A keyword with no figure for the place shows no data`
            : `${where ? `, for ${where}` : ""}: monthly searches, ${name}'s own difficulty score, cost per click in US dollars and search intent`
        }. Information only.`.trim(),
      },
      ...(rows.length
        ? [
            place
              ? {
                  head: ["Keyword", "Searches a month", "Cost per click"],
                  align: ["---", "--:", "--:"],
                  cap: 10,
                  rows: rows
                    .slice(0, MD_MAX)
                    .map(r => [
                      r.keyword,
                      fin(r.volume) ? num(r.volume) : "no data",
                      fin(r.cpc) ? `$${r.cpc.toFixed(2)}` : "–",
                    ]),
                }
              : {
                  head: ["Keyword", "Searches a month", "Difficulty", "Cost per click", "Intent"],
                  align: ["---", "--:", "--:", "--:", "---"],
                  cap: 10,
                  rows: rows
                    .slice(0, MD_MAX)
                    .map(r => [
                      r.keyword,
                      n(r.volume),
                      n(r.difficulty),
                      fin(r.cpc) ? `$${r.cpc.toFixed(2)}` : "–",
                      intent(r),
                    ]),
                },
          ]
        : []),
      ...(missing.length
        ? [{ p: `No data for ${plural(missing.length, "keyword")}: ${missing.slice(0, 20).join(", ")}.` }]
        : []),
      ...(ideas.length
        ? [
            {
              sub: `Ideas from your seed topics (${num(ideas.length)})`,
              heading: "Ideas from your seed topics",
              blocks: [
                {
                  p: `From ${name}'s keyword ideas and suggestions for ${(Array.isArray(k.seeds) ? k.seeds : []).filter(isText).slice(0, 10).join(", ")}: searches made around those topics, most searched first. Only the ones you pick become targets.`,
                },
                {
                  head: ["Keyword", "Searches a month", "Difficulty", "From"],
                  align: ["---", "--:", "--:", "---"],
                  cap: 10,
                  rows: ideas
                    .slice(0, MD_MAX)
                    .map(r => [r.keyword, n(r.volume), n(r.difficulty), SEED_FROM[r.from] || "–"]),
                },
              ],
            },
          ]
        : []),
      ...rivals.map(c => {
        const list = arr(c.keywords).filter(r => isText(r.keyword)),
          title = `Keywords ${c.domain} ranks for and you don't`;
        return {
          sub: `${title} (${num(list.length)})`,
          heading: title,
          blocks: [
            {
              head: ["Keyword", "Searches a month", "Their position", "Their page"],
              align: ["---", "--:", "--:", "---"],
              cap: 10,
              rows: list
                .slice(0, MD_MAX)
                .map(r => [r.keyword, n(r.volume), n(r.position), isText(r.url) ? { code: notePath(r.url) } : "–"]),
            },
          ],
        };
      }),
    ],
  };
}

// URL Inspection verdicts as Google defines them; coverageState is Google's own text.
// https://developers.google.com/webmaster-tools/v1/urlInspection.index/UrlInspectionResult
const VERDICT = {
  PASS: "Valid",
  FAIL: "Error",
  NEUTRAL: "Excluded",
  PARTIAL: "Partial",
  VERDICT_UNSPECIFIED: "Unknown",
};
const LABEL = { fix: "Fix", check: "Check", expected: "Expected" };
export function indexVerdictPanel({ raw }) {
  const pages = arr(raw.inspection).filter(i => isText(i.url));
  if (!pages.length) return null;
  const n = {};
  for (const i of pages) n[VERDICT[i.verdict] || "Unknown"] = (n[VERDICT[i.verdict] || "Unknown"] || 0) + 1;
  const count = Object.entries(n)
    .map(([v, k]) => `${num(k)} ${v.toLowerCase()}`)
    .join(" · ");
  // A google.json without labels gets no label column.
  const label = i => (LABEL[i.label] && isText(i.why) ? [{ b: LABEL[i.label] }, `: ${i.why}`] : ""),
    labelled = pages.some(label);
  return {
    tab: "search-ai",
    cls: "indexverdict",
    title: "Google's index verdict on key pages",
    count: plural(pages.length, "page"),
    blocks: [
      {
        p: `${fromLine(raw, "inspection")} Search Console's URL Inspection, for ${plural(pages.length, "page")}: ${count}. ${labelled ? "Each page Google left out is checked against the crawl and marked fix, check or expected (our own labels); the ones to fix are also findings." : "Pages Google hasn't indexed are also findings."} Information only.`.trim(),
      },
      {
        head: ["Page", "Verdict", "Google says", "Last crawled", ...(labelled ? ["Checked against the crawl"] : [])],
        align: ["---", "---", "---", "---", ...(labelled ? ["---"] : [])],
        cap: 10,
        rows: pages.map(i => [
          { code: notePath(i.url) },
          VERDICT[i.verdict] || "Unknown",
          [
            String(i.coverageState ?? ""),
            isText(i.googleCanonical) && isText(i.userCanonical) && i.googleCanonical !== i.userCanonical
              ? `; Google chose ${notePath(i.googleCanonical)} as the canonical`
              : "",
          ],
          isText(i.lastCrawlTime) ? fmtDate(i.lastCrawlTime) : "",
          ...(labelled ? [label(i)] : []),
        ]),
      },
    ],
  };
}

// indexCoverage is google-index.json whole (google.mjs index): every page the site wants in Google, by Google's reason.
export function indexCoveragePanel({ raw }) {
  const x = obj(raw.indexCoverage),
    n = obj(x?.counts);
  if (!n || ![n.pages, n.indexed, n.notIndexed, n.left].every(isCount)) return null;
  const RANK = ["fix", "check", "expected"],
    WORDS = { fix: "to fix", check: "to check", expected: "as expected" };
  const reasons = arr(x.reasons)
    .filter(r => isText(r.reason) && isCount(r.count))
    .map(r => ({
      ...r,
      pages: arr(r.pages)
        .filter(p => isText(p.url))
        .sort((a, b) => RANK.indexOf(a.label) - RANK.indexOf(b.label)),
      split: RANK.filter(l => isCount(r.labels?.[l]) && r.labels[l] > 0)
        .map(l => `${num(r.labels[l])} ${WORDS[l]}`)
        .join(", "),
    }));
  return {
    tab: "search-ai",
    cls: "indexcoverage",
    title: "Pages Google hasn't indexed",
    count: plural(n.notIndexed, "page"),
    blocks: [
      {
        p: `${fromLine(raw, "indexCoverage")} ${num(n.indexed)} of ${num(n.pages)} pages the site wants in Google are there: Google showed them in the last 4 weeks, or its URL Inspection says they're indexed. ${num(n.notIndexed)} aren't${n.left ? `, and ${num(n.left)} haven't been asked about yet` : ""}. The split into fix, check and expected is our own, from what the crawl saw. Information only: the pages to fix are also a finding.`.trim(),
      },
      reasons.length > 0 && {
        head: ["Google's reason", "Pages", "Checked against the crawl"],
        align: ["---", "--:", "---"],
        rows: reasons.map(r => [r.reason, num(r.count), r.split]),
      },
      ...reasons.map(r => ({
        sub: `${r.reason} (${num(r.count)})`,
        heading: `${r.reason} (${num(r.count)})`,
        blocks: [
          {
            cap: 10,
            rows: r.pages
              .slice(0, MD_MAX)
              .map(p => [{ code: notePath(p.url) }, isText(p.why) ? p.why : undefined, ": "]),
          },
          r.pages.length > 10 && {
            page: [`${num(r.pages.length - 10)} more in `, { code: "seo-audit/google-index.json" }, "."],
          },
        ],
      })),
    ],
  };
}

// googleUpdates.updates[].impact, from google-updates.mjs --site: timing beside each update, never a cause.
const signedPct = p => `${p > 0 ? "+" : p < 0 ? "−" : ""}${num(Math.abs(p))}%`;
export function updateImpactPanel({ raw }) {
  const list = arr(obj(raw.googleUpdates)?.updates).filter(u => isText(u.name) && isText(obj(u.impact)?.verdict));
  if (!list.length) return null;
  const moves = l =>
    arr(l)
      .filter(x => isText(x.key) && fin(x.before) && fin(x.after) && x.after !== x.before)
      .map(x => `${x.key} ${x.after > x.before ? "+" : "−"}${num(Math.abs(x.after - x.before))}`)
      .join(" · ");
  const side = s =>
    ["folders", "pages", "queries"]
      .map(k => [k === "queries" ? "searches" : k, moves(obj(s)?.[k])])
      .filter(([, t]) => t)
      .map(([k, t]) => `${k}: ${t}`)
      .join("; ");
  const summary = i => {
    const why = isText(i.reason) ? `: ${i.reason}` : "";
    if (i.verdict === "too early") return `too early to tell${why}.`;
    const b = obj(i.before),
      a = obj(i.after),
      n = obj(i.normal);
    if (
      !["outside normal", "within normal"].includes(i.verdict) ||
      ![i.change, i.weeks, b?.clicks, a?.clicks, n?.low, n?.high, n?.comparisons].every(fin)
    )
      return `can't tell${why}.`;
    const w = plural(i.weeks, "week");
    return `clicks ${num(b.clicks)} → ${num(a.clicks)} (${signedPct(i.change)}) in the ${w} after it ended against the ${w} before it began, ${i.verdict === "outside normal" ? "outside" : "within"} the site's normal movement (${signedPct(n.low)} to ${signedPct(n.high)} over ${n.comparisons} earlier comparisons).`;
  };
  return {
    tab: "search-ai",
    cls: "updateimpact",
    title: "Google updates and your clicks",
    blocks: [
      {
        p: "The site's Google Search clicks around each Google ranking update: whole weeks after it ended against as many weeks before it began, since Google says to wait at least a full week after an update ends. The normal movement is how much the clicks changed between such blocks of weeks before the update (our own range). This is timing, not cause: a change can also come from the site, the season or what people search for. Information only.",
      },
      { rows: list.map(u => [u.name, summary(u.impact), ": "]), bold: true },
      ...list
        .filter(u => side(u.impact.lost) || side(u.impact.gained))
        .map(u => ({
          sub: `What moved most around the ${u.name}`,
          blocks: [
            {
              rows: [
                side(u.impact.lost) && ["Lost most", side(u.impact.lost), ": "],
                side(u.impact.gained) && ["Gained most", side(u.impact.gained), ": "],
              ].filter(Boolean),
              bold: true,
            },
          ],
        })),
    ],
  };
}

// dropStart, from google.mjs fetch: the day clicks dropped and what happened within 3 days of it. Never a cause.
const NEAR_KIND = { update: "Google ranking update", anomaly: "Google's data anomaly", crawl: "Crawl" };
export function dropStartPanel({ raw }) {
  const d = obj(raw.dropStart),
    b = obj(d?.before),
    a = obj(d?.after),
    isDay = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
  if (!isDay(d?.date) || !fin(b?.perDay) || !fin(a?.perDay)) return null;
  const near = arr(d.near).filter(x => NEAR_KIND[x.kind] && isText(x.what) && isDay(x.from));
  const when = x =>
    x.to === x.from ? fmtDate(x.from) : `${fmtDate(x.from)} to ${isDay(x.to) ? fmtDate(x.to) : "still rolling out"}`;
  return {
    tab: "search-ai",
    cls: "dropstart",
    title: "When the drop started",
    blocks: [
      {
        p: `${fromLine(raw, "dropStart")} Google Search clicks fell from about ${num(b.perDay)} a day to about ${num(a.perDay)} a day, starting around ${fmtDate(d.date)}. The start is where the daily clicks split into the two most different averages (our own rule). This is timing, not cause. Information only.`.trim(),
      },
      { p: near.length ? "Within 3 days of it:" : "Nothing we know of happened within 3 days of it." },
      near.length && { rows: near.map(x => [NEAR_KIND[x.kind], `${x.what} (${when(x)})`, ": "]), bold: true },
      d.updatesChecked !== true && {
        p: "Google's ranking updates weren't compared, as google-updates.json doesn't cover these dates. Run google-updates.mjs for them, then fetch again.",
      },
    ],
  };
}

// changeBy, from google.mjs fetch: the property's clicks by device, country and search type in both periods.
const TYPE_NAME = { web: "Web search", ...GTYPE };
/** @type {[string, string, (k: string) => string][]} */
const CHANGE_BY = [
  ["device", "Device", k => k.toLowerCase()],
  ["country", "Country", k => k.toUpperCase()],
  ["searchType", "Search type", k => (Object.hasOwn(TYPE_NAME, k) ? TYPE_NAME[k] : k)],
];
export function changeByPanel({ raw }) {
  const c = obj(raw.changeBy),
    isDay = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const parts = CHANGE_BY.map(([k, head, name]) => {
    const rows = arr(c?.[k]).filter(x => isText(x.key) && fin(x.before) && fin(x.after));
    return (
      rows.length && {
        sub: `By ${head.toLowerCase()}`,
        heading: `By ${head.toLowerCase()}`,
        blocks: [
          {
            head: [head, "Clicks before", "Clicks now", "Change"],
            align: ["---", "---:", "---:", "---:"],
            rows: rows.map(x => [name(x.key), num(x.before), num(x.after), x.before ? pct(x.before, x.after) : "new"]),
          },
        ],
      }
    );
  }).filter(Boolean);
  if (!parts.length || !isDay(c.from) || !isDay(c.to)) return null;
  const period = periodOf(raw, "changeBy");
  return {
    tab: "search-ai",
    cls: "changeby",
    title: "Where search clicks changed",
    blocks: [
      {
        p: `${fromLine(raw, "changeBy")} Google Search clicks for the whole Search Console property${isText(period) ? `, ${period.charAt(0).toLowerCase()}${period.slice(1)},` : ""} against the period before (${c.from} to ${c.to}). Google suggests checking whether a change happened only on some devices, in some countries or in one search type, and looking at each search type on its own. The countries are the 10 that changed most. Information only.`.trim(),
      },
      ...parts,
    ],
  };
}

// neverShown: indexable sitemap pages with no Search Console row in the period, fewest links in first.
export function neverShownPanel({ raw }) {
  const n = obj(raw.neverShown),
    pages = arr(n?.pages).filter(p => isText(p.path) && fin(p.linksIn));
  if (!pages.length || !isCount(n.sitemapPages)) return null;
  const period = periodOf(raw, "neverShown");
  return {
    tab: "search-ai",
    cls: "nevershown",
    title: "Pages Google didn't show",
    blocks: [
      {
        p: `${fromLine(raw, "neverShown")} ${num(pages.length)}${pages.length >= 100 ? " or more" : ""} of the ${plural(n.sitemapPages, "page")} in the sitemap that are open to indexing had no impressions in Google Search${isText(period) ? ` (${period.charAt(0).toLowerCase()}${period.slice(1)})` : ""}. Google may not have indexed them yet, or doesn't show them for any search. A page few of the site's other pages link to is harder for Google to find and to judge, so linking to it from related pages is a good first step. This is a list to look at, not pages to delete. Information only.`.trim(),
      },
      {
        head: ["Page", "Links in from the site"],
        align: ["---", "---:"],
        cap: 10,
        rows: pages.slice(0, MD_MAX).map(p => [{ code: p.path }, num(p.linksIn)]),
      },
    ],
  };
}

// searchAppearance: Google's type codes (REVIEW_SNIPPET and the like), shown as words; pages most clicks first.
const appearanceName = k => (/^[A-Z0-9_]+$/.test(k) ? k.charAt(0) + k.slice(1).toLowerCase().replace(/_/g, " ") : k);
export function appearancePanel({ raw }) {
  const types = Object.entries(obj(raw.searchAppearance) || {})
    .filter(([, t]) => obj(t) && fin(t.clicks) && fin(t.impressions))
    .sort((a, b) => b[1].clicks - a[1].clicks || b[1].impressions - a[1].impressions);
  if (!types.length) return null;
  const period = periodOf(raw, "searchAppearance");
  const top = pages =>
    Object.entries(obj(pages) || {})
      .filter(([, x]) => obj(x) && fin(x.clicks))
      .sort((a, b) => b[1].clicks - a[1].clicks)
      .slice(0, 3)
      .flatMap(([p, x], i) => [i ? " · " : "", { code: p }, ` ${num(x.clicks)}`]);
  return {
    tab: "search-ai",
    cls: "appearance",
    title: "Rich results in Google Search",
    blocks: [
      {
        p: `${fromLine(raw, "searchAppearance")} How Google showed the site in web search${isText(period) ? `, ${period.charAt(0).toLowerCase()}${period.slice(1)}` : ""}: review stars, videos, product details and the like, as Search Console's search appearance names them. A result can show in more than one way, so these overlap. Information only.`.trim(),
      },
      {
        head: ["Appearance", "Clicks", "Impressions", "Top pages by clicks"],
        align: ["---", "---:", "---:", "---"],
        cap: 10,
        rows: types.map(([k, t]) => [appearanceName(k), num(t.clicks), num(t.impressions), top(t.pages)]),
      },
    ],
  };
}
