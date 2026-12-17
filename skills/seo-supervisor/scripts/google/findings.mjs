// @ts-check
// google.mjs fetch's own findings (URL Inspection, sitemaps, the weekly pages count) beside gsc-import's, and its anomaly notes.
import { gscFindings } from "../gsc-import.mjs";
import { foundOn } from "../lib/findings.mjs";
import { anomaliesIn, anomalyNote } from "./search-console.mjs";

// A catalog entry (lib/findings.mjs), shared with google.mjs index, which asks about the whole site.
export const NOT_INDEXED = [
  "CRAWL-02",
  "high",
  n => `${n} page(s) aren't in Google's index`,
  "Search Console's URL Inspection says Google hasn't indexed these pages, so they can't appear in search at all.",
  "Open each page in Search Console's URL Inspection to see the reason. Fix what it names (a noindex, a robots.txt block, a redirect, thin or duplicate content), link to the page from related pages, then click Request indexing.",
];
export const notIndexedLine = i => ({
  url: i.url,
  detail: `${i.coverageState}${i.lastCrawlTime ? `, last crawled ${i.lastCrawlTime.slice(0, 10)}` : ""}. ${i.why}`,
});

export function googleFindings(
  notes,
  inspection,
  sitemaps,
  traffic,
  pageQueries,
  urls,
  crawl,
  names,
  /** @type {{ pagesWeekly?: { before: number, now: number } | null, site?: string }} */ { pagesWeekly, site } = {},
) {
  const own = [];
  const finding = (check, rule, severity, category, title, why, fix, evidence) => {
    if (!evidence.length) return;
    own.push({
      check,
      rule,
      severity,
      category,
      title,
      what: foundOn(evidence.length, evidence[0]),
      why,
      fix,
      count: evidence.length,
      evidence,
      source: "search-console",
      status: "open",
    });
  };
  // Only pages labelled "fix" are findings; "check" and "expected" ones are notes (indexLabel).
  const labelled = label => inspection.filter(i => i.label === label),
    listed = list =>
      list
        .slice(0, 10)
        .map(i => `${i.url} (${i.coverageState || "no reason given"}): ${i.why}`)
        .join(" · ");
  if (labelled("check").length)
    notes.push(
      `URL Inspection, checked against the crawl (our own labels): ${labelled("check").length} page(s) Google left out of its index need a look: ${listed(labelled("check"))}`,
    );
  if (labelled("expected").length)
    notes.push(
      `URL Inspection, checked against the crawl (our own labels): ${labelled("expected").length} page(s) are out of Google's index as expected: ${listed(labelled("expected"))}`,
    );
  const notIndexed = labelled("fix").map(notIndexedLine);
  finding(
    "gsc-not-indexed",
    "CRAWL-02",
    "high",
    "Crawling & indexing",
    `${notIndexed.length} key page(s) aren't in Google's index`,
    NOT_INDEXED[3],
    NOT_INDEXED[4],
    notIndexed,
  );
  // 40% fewer pages with impressions, from 50 or more, week on week: a local line for an early warning.
  const w = pagesWeekly;
  finding(
    "search-pages-fell",
    "CRAWL-02",
    "high",
    "Crawling & indexing",
    "Far fewer pages showed in Google Search last week than the week before",
    "The number of the site's pages with any impressions in Google Search fell sharply from one week to the next. That's often the first sign of a change that keeps pages out of Google: a noindex or robots.txt block that shipped site-wide, a broken template, or pages that started answering errors. The 40% and 50-page lines are our own.",
    "Check what shipped in the last two weeks: the robots meta tags and X-Robots-Tag, robots.txt, canonicals and status codes on the pages that dropped out. Search Console's Page indexing report and URL Inspection show Google's view. If nothing changed on the site, compare with Google's Search Status Dashboard for an update.",
    w && site && w.before >= 50 && w.now <= 0.6 * w.before
      ? [
          {
            url: site,
            detail: `${w.before} → ${w.now} pages with impressions, the last full week against the one before`,
          },
        ]
      : [],
  );
  const canon = inspection
    .filter(i => i.googleCanonical && i.userCanonical && i.googleCanonical !== i.userCanonical)
    .map(i => ({
      url: i.url,
      detail: `Google chose ${i.googleCanonical}, the page declares ${i.userCanonical}${i.lastCrawlTime ? `; Google last crawled it on ${String(i.lastCrawlTime).slice(0, 10)}` : ""}${i.canonicalFixed ? `; Google's choice redirects to the declared canonical on the live site now, so request indexing in URL Inspection` : ""}`,
    }));
  finding(
    "gsc-canonical-differs",
    "URL-04",
    "medium",
    "URLs & canonicals",
    `${canon.length} page(s) where Google picked a different canonical than the page declares`,
    "Google ranks the URL it picked instead, so links and signals collect there and the declared page may not show.",
    "Make the canonical tag, internal links, the sitemap and redirects all point at the same URL. If the two pages are near-duplicates, make them clearly different or merge them.",
    canon,
  );
  const broken = sitemaps
    .filter(x => x.errors > 0)
    .map(x => ({
      url: x.path,
      detail: `${x.errors} errors, ${x.warnings} warnings${x.lastDownloaded ? `, last read ${x.lastDownloaded.slice(0, 10)}` : ""}`,
    }));
  finding(
    "gsc-sitemap-errors",
    "MAP-01",
    "medium",
    "Sitemaps & robots",
    `${broken.length} submitted sitemap(s) have errors in Search Console`,
    "Search Console couldn't read all of these sitemaps, so Google may miss new pages or keep old ones.",
    "Open Search Console → Indexing → Sitemaps and click each sitemap to see the error. Fix the file (valid XML, full URLs on this site, at most 50,000 URLs and 50 MB), then resubmit it.",
    broken,
  );
  // Warnings only make a rich result plainer; Google shows nothing for an item with an error.
  const rich = inspection.flatMap(i =>
    (i.richResults?.types || [])
      .filter(t => t.errors.length)
      .map(t => ({ url: i.url, detail: `${t.type}: ${t.errors.join("; ")}` })),
  );
  finding(
    "gsc-rich-result-errors",
    "SCHEMA-08",
    "medium",
    "Structured data",
    `${rich.length} rich result(s) on key pages have errors in Google's URL Inspection`,
    "Google doesn't show a rich result (stars, prices, breadcrumbs and the like) for an item with an error, so these pages show as plain results.",
    "Open each page in Search Console's URL Inspection, or Google's Rich Results Test, to see where the error is. Fix the markup in the template, then click Request indexing.",
    rich,
  );
  return [...gscFindings(traffic, pageQueries, urls, crawl, notes, names), ...own].map((f, i) => ({
    ...f,
    id: "G-" + String(i + 1).padStart(3, "0"),
  }));
}

// Google's documented logging problems in this period or the one it's compared with (Discover's only for Discover).
export function anomalyNotes(notes, trafficChange, searchTypes, startDate, endDate, prevStart) {
  const anomalies = [
    ...anomaliesIn(trafficChange ? prevStart : startDate, endDate),
    ...(searchTypes.discover ? anomaliesIn(startDate, endDate, "discover") : []),
  ];
  for (const a of anomalies)
    notes.push(anomalyNote(a, `the period read${trafficChange && !a.type ? " or the one it's compared with" : ""}`));
  return anomalies;
}
