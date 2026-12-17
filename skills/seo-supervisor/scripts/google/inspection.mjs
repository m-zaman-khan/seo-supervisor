// @ts-check
// URL Inspection for google.mjs fetch: which key pages to inspect, and each not-indexed page's reason against the crawl.
import { Fail, Refused, explain } from "./session.mjs";
import { SC_API, bare, slashKey, inProperty } from "./search-console.mjs";

/**
 * A not-indexed page's reason against the live crawl: "fix" (the site keeps it out, or contradicts itself), "check"
 * (Google's data may be older than the site, or it's Google's choice) or "expected", with one sentence why. live is
 * the crawl's record ({ status, noindex?, inSitemap?, linksIn?, redirected? }), or null. Local rules.
 * https://support.google.com/webmasters/answer/7440203
 * @param {any} i an inspection record @param {any} live @param {boolean} hadClicks
 */
export function indexLabel(i, live, hadClicks) {
  const s = String(i.coverageState || "").toLowerCase(),
    when = i.lastCrawlTime ? ` (last crawled ${String(i.lastCrawlTime).slice(0, 10)})` : "",
    up = live?.status === 200 && !live.redirected,
    inMap = !!live?.inSitemap || i.sitemap?.length > 0,
    links = live?.linksIn || 0,
    known = i.referringUrls?.length > 0;
  const r = (label, why) => ({ label, why });
  if (/noindex/.test(s) || /^BLOCKED_BY_(META_TAG|HTTP_HEADER)$/.test(i.indexingState || "")) {
    if (!live) return r("check", "The crawl didn't reach it, so whether it still says noindex wasn't checked.");
    if (live.noindex && inMap)
      return r(
        "fix",
        "It still says noindex, yet the sitemap lists it: remove the noindex, or take it out of the sitemap if it should stay hidden.",
      );
    if (live.noindex) return r("expected", "It says noindex on the live site too, so Google is doing what it asks.");
    if (up)
      return r(
        "check",
        `It no longer says noindex on the live site, so Google's data is older than the fix${when}: request indexing in URL Inspection.`,
      );
  } else if (/robots\.txt/.test(s) || i.robotsTxtState === "DISALLOWED")
    return inMap
      ? r("fix", "robots.txt blocks a page the sitemap lists: allow it, or take it out of the sitemap.")
      : r("expected", "robots.txt blocks it, which is usually on purpose. Make sure it's meant to stay out of Search.");
  else if (!/soft 404/.test(s) && (/not found|\b404\b|\b410\b/.test(s) || i.pageFetchState === "NOT_FOUND")) {
    if (up)
      return r(
        "check",
        `It answers 200 on the live site now, so Google's data is older${when}: request indexing if it should rank.`,
      );
    const pointers = [
      inMap && "the sitemap lists it",
      links && `${links} of the site's pages link to it`,
      known && "Google knows pages that link to it",
    ].filter(Boolean);
    if (pointers.length)
      return r(
        "fix",
        `Google got a 404, yet ${pointers.join(" and ")}: redirect it to its replacement if there is one (never the home page), or fix those links.`,
      );
    return hadClicks
      ? r(
          "check",
          "Google got a 404 and nothing points to it any more, but it had clicks from Google Search: if its content moved, redirect it to the new page; if it's gone for good, it can stay a 404.",
        )
      : r(
          "expected",
          "Google got a 404, and neither the sitemap, the site's own links nor the linking pages Google knows point to it, so it can stay gone.",
        );
  } else if (/soft 404/.test(s))
    return r(
      "fix",
      "Google reads it as an empty or error page: give it real content, or return a real 404 if it's gone.",
    );
  else if (/server error|redirect error|blocked due to|4xx/.test(s)) {
    if (up)
      return r(
        "check",
        `It loads on the live site now, so Google may have met a passing error${when}: request indexing, and check the server's logs if it comes back.`,
      );
    return r(
      "fix",
      /redirect error/.test(s)
        ? "Its redirect is broken (a loop, too long a chain or an empty address): send it straight to a live page."
        : /server error/.test(s)
          ? "The server answered with an error: fix it so the page loads."
          : "The server refused Googlebot: let the page load without a login or a block.",
    );
  } else if (/page with redirect/.test(s))
    return up
      ? r(
          "check",
          `It doesn't redirect on the live site now, so Google's data is older${when}: request indexing if it should rank.`,
        )
      : r("expected", "It redirects, so Google indexes the page it points to instead.");
  else if (/alternate page with proper canonical/.test(s))
    return r("expected", "It names another page as its canonical, and Google follows that.");
  else if (/duplicate/.test(s))
    return r(
      "check",
      `Google treats it as a copy of ${i.googleCanonical || "another page"}: make the canonical tag, links and sitemap agree, or make the pages clearly different.`,
    );
  else if (/currently not indexed/.test(s))
    return inMap || links || known || hadClicks
      ? r(
          "fix",
          "Google found it but left it out, though the site wants it found (it's in the sitemap, linked or has had clicks): make it clearly more useful than similar pages, and link to it from related pages.",
        )
      : r(
          "check",
          "Google found it but left it out, which is common for pages it sees little value in: link to it from related pages if it matters.",
        );
  else if (/unknown to google/.test(s))
    return r(
      "check",
      "Google hasn't found it yet. If it's live, link to it from related pages, list it in the sitemap and request indexing.",
    );
  return r(
    "check",
    `Google gives the reason "${i.coverageState || "none"}", and the live site ${!live ? "wasn't reached by the crawl" : live.redirected ? "redirects it" : `answers ${live.status}`}: open it in URL Inspection to see more.`,
  );
}

// Google allows 2,000 inspections a day per property and 600 a minute; 200 stays under the minute's limit and leaves
// most of the day's.
// https://developers.google.com/webmaster-tools/limits
export const INSPECT_MAX = 200;
export const pathOnly = u => {
  try {
    const x = new URL(u);
    return x.pathname + x.search;
  } catch {
    return null;
  }
};

/**
 * The labeller for a crawl: each record against what the crawl saw of that path.
 * @param {any} crawl @param {URL} origin
 */
export function liveLabels(crawl, origin) {
  // The live view of each crawled path: its page, else the error or redirect the crawl met there.
  const live = new Map(),
    put = (u, v) => {
      const k = pathOnly(u);
      if (k && !live.has(slashKey(k))) live.set(slashKey(k), v);
    };
  for (const p of crawl?.pages || [])
    put(p.url, { status: p.status, noindex: !!p.noindex, inSitemap: !!p.inSitemap, linksIn: p.linksIn || 0 });
  for (const e of crawl?.errors || []) put(e.url, { status: e.status });
  for (const x of crawl?.redirects || []) put(x.from, { status: x.status, redirected: true });
  // Without a live crawl, only a fix that hangs on the live page (a 404, a server error) softens to check.
  const crawledHost = crawl?.startUrl ? new URL(crawl.startUrl).host : null,
    liveCrawl = !crawledHost || bare(new URL(crawl.startUrl).hostname) === bare(origin.hostname),
    unjudged = (rec, hadClicks) => {
      const l = indexLabel(rec, null, hadClicks);
      return l.label === "fix" && indexLabel(rec, { status: 200 }, hadClicks).label !== "fix"
        ? {
            label: "check",
            why: `${l.why} The crawl is of ${crawledHost}, not the live site, so whether it still holds wasn't checked.`,
          }
        : l;
    };
  return {
    liveCrawl,
    /** @param {any} rec @param {boolean} hadClicks */
    label: (rec, hadClicks) =>
      rec.verdict !== "FAIL" && rec.verdict !== "NEUTRAL"
        ? { label: null, why: null }
        : liveCrawl
          ? indexLabel(rec, live.get(slashKey(pathOnly(rec.url) || "")) ?? null, hadClicks)
          : unjudged(rec, hadClicks),
  };
}

// referringUrls link to the URL directly or not; sitemap lists the sitemaps Google knows hold it. 10 of each kept.
// https://developers.google.com/webmaster-tools/v1/urlInspection.index/UrlInspectionResult
/** One page asked in URL Inspection: the index record and the whole answer. @param {any} c @param {string} url */
export async function inspectUrl({ g, E, prop }, url) {
  const r =
      (await g.call(`${E.inspection}/urlInspection/index:inspect`, { inspectionUrl: url, siteUrl: prop }))
        .inspectionResult || {},
    x = r.indexStatusResult || {};
  return {
    r,
    rec: {
      url,
      verdict: x.verdict ?? null,
      coverageState: x.coverageState ?? null,
      indexingState: x.indexingState ?? null,
      robotsTxtState: x.robotsTxtState ?? null,
      pageFetchState: x.pageFetchState ?? null,
      googleCanonical: x.googleCanonical ?? null,
      userCanonical: x.userCanonical ?? null,
      lastCrawlTime: x.lastCrawlTime ?? null,
      crawledAs: x.crawledAs ?? null,
      referringUrls: Array.isArray(x.referringUrls) ? x.referringUrls.slice(0, 10) : [],
      sitemap: Array.isArray(x.sitemap) ? x.sitemap.slice(0, 10) : [],
    },
  };
}
// A usage limit (429), a lost connection or a refused sign-in would fail every page after it, so those stop a run.
export const stops = e => e.status === 429 || e instanceof Fail || e instanceof Refused;
export const unread = (url, e) =>
  `${url} (Google answered ${e.status || "with an error"}${/^HTTP \d+$/.test(e.message) ? "" : `: ${e.message}`})`;

// Default sample: pages that lost clicks since the period before, the home page, up to 10 crawled pages (shallowest,
// most linked), then top pages by clicks, 20 in all. The crawl may be of a local build, so only its paths are used.
export async function inspectPages({ g, E, who, notes, origin, prop }, crawl, inspect, traffic, urls, drops = []) {
  const crawled = (crawl?.pages || [])
    .filter(p => p.status === 200 && !p.noindex)
    .sort((a, b) => (a.depth ?? 99) - (b.depth ?? 99) || (b.linksIn || 0) - (a.linksIn || 0))
    .map(p => pathOnly(p.url))
    .filter(Boolean);
  const top = Object.entries(traffic)
    .sort((a, b) => b[1].clicks - a[1].clicks || b[1].impressions - a[1].impressions)
    .map(([p]) => p);
  const lost = drops.map(d => d.path);
  let picked = [...new Set([...lost, "/", ...crawled.slice(0, 10), ...top])]
    .slice(0, 20)
    .map(p => urls[p] || new URL(p, origin).href);
  const hadClicks = new Set([...lost, ...top.filter(p => traffic[p].clicks > 0)].map(slashKey));
  const { liveCrawl, label } = liveLabels(crawl, origin);
  if (inspect?.length) {
    const on = [],
      off = [];
    for (const u of inspect) {
      let x;
      try {
        x = new URL(u, origin);
      } catch {}
      (x && /^https?:$/.test(x.protocol) && inProperty(prop, x) ? on : off).push(x?.href || u);
    }
    picked = [...new Set(on)];
    if (off.length)
      notes.push(
        `${off.length} of the pages to inspect aren't in the Search Console property ${prop}, so they were skipped: ${off.slice(0, 10).join(", ")}.`,
      );
    if (picked.length > INSPECT_MAX)
      notes.push(
        `URL Inspection checked the first ${INSPECT_MAX} of ${picked.length} pages you listed. Google allows 2,000 a day per property (600 a minute), so run fetch again later with the rest.`,
      );
  }
  const inspection = [];
  const issues = (d, severity) => [
    ...new Set(
      (d.items || [])
        .flatMap(i => i.issues || [])
        .filter(i => i.severity === severity)
        .map(i => i.issueMessage),
    ),
  ];
  // Each page on its own, so one error loses only that page; one that stops the run keeps what was read.
  const toInspect = picked.slice(0, INSPECT_MAX),
    failed = [];
  for (const url of toInspect) {
    let r, rec;
    try {
      ({ r, rec } = await inspectUrl({ g, E, prop }, url));
    } catch (e) {
      if (stops(e)) {
        notes.push(
          `${explain(e, "URL Inspection in Search Console", SC_API, who)} URL Inspection stopped after ${inspection.length + failed.length} of ${toInspect.length} pages; the ones it read are kept.`,
        );
        break;
      }
      failed.push(unread(url, e));
      continue;
    }
    const rr = r.richResultsResult;
    const path = slashKey(pathOnly(url) || "");
    // Google's pick, where it differs, already redirecting to the declared canonical on the live site: Google's data
    // is older than the fix. https://support.google.com/webmasters/answer/9012289
    const key = u => (u ? slashKey(pathOnly(u) || "") : null),
      fixed =
        liveCrawl &&
        rec.googleCanonical &&
        rec.userCanonical &&
        rec.googleCanonical !== rec.userCanonical &&
        (crawl?.redirects || []).some(
          x => key(x.from) === key(rec.googleCanonical) && key(x.to) === key(rec.userCanonical),
        );
    inspection.push({
      ...rec,
      ...(fixed ? { canonicalFixed: true } : {}),
      ...label(rec, hadClicks.has(path)),
      link: r.inspectionResultLink ?? null,
      richResults: rr
        ? {
            verdict: rr.verdict ?? null,
            types: (rr.detectedItems || []).map(d => ({
              type: d.richResultType,
              items: (d.items || []).length,
              errors: issues(d, "ERROR"),
              warnings: issues(d, "WARNING"),
            })),
          }
        : null,
    });
  }
  if (failed.length)
    notes.push(
      `URL Inspection couldn't read ${failed.length} of ${toInspect.length} pages, so they're left out: ${failed.slice(0, 5).join(", ")}${failed.length > 5 ? ` and ${failed.length - 5} more` : ""}.`,
    );
  return inspection;
}
