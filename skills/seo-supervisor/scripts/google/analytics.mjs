// @ts-check
// Google Analytics 4 reads for google.mjs fetch: visits by page and channel, site search and key events.
import { readFileSync } from "node:fs";
import { FILE_EXT } from "../lib/html.mjs";
import { ADMIN_API, DATA_API, GA } from "./session.mjs";
import { bare, slashKey } from "./search-console.mjs";

// GA4: --ga4-property, else the one property whose web stream is this site (even when it's the only one).
export async function readAnalytics({ g, E, attempt, notes, h, startDate, endDate, runReport }, scope, ga4Property) {
  const analytics = {};
  let gaProp = ga4Property ? String(ga4Property).replace(/^properties\//, "") : null,
    gaRead = false,
    gaCut = false;
  if (!scope.includes(GA))
    notes.push(
      "Google Analytics wasn't included when you signed in, so there's no visit data. To add it, run node google.mjs connect again and leave the Google Analytics box ticked.",
    );
  else {
    if (!gaProp)
      await attempt("the Google Analytics property list", ADMIN_API, async () => {
        const props = (
          (await g.call(`${E.analyticsAdmin}/accountSummaries?pageSize=200`)).accountSummaries || []
        ).flatMap(a => (a.propertySummaries || []).map(p => ({ id: p.property.split("/")[1], name: p.displayName })));
        if (!props.length) {
          notes.push(
            "The connected account can't see any Google Analytics 4 property, so there's no visit data. Add it under " +
              ADMIN_API.where +
              ".",
          );
          return;
        }
        // Only the first 50 properties' web streams are checked; accounts with more pass --ga4-property.
        const hostOf = u => {
          try {
            return bare(new URL(/^https?:/.test(u) ? u : "https://" + u).hostname);
          } catch {
            return null;
          }
        };
        const matches = [],
          name = p => `${p.name} (${p.id})`;
        for (const p of props.slice(0, 50))
          if (
            ((await g.call(`${E.analyticsAdmin}/properties/${p.id}/dataStreams`)).dataStreams || []).some(
              d => hostOf(d.webStreamData?.defaultUri || "") === bare(h),
            )
          )
            matches.push(p);
        if (matches.length === 1) gaProp = matches[0].id;
        else if (props.length === 1)
          notes.push(
            `The only Google Analytics 4 property this account can see, ${name(props[0])}, has no web stream for ${h}, so its visits weren't used. If it is this site's property, run fetch again with --ga4-property ${props[0].id}.`,
          );
        else
          notes.push(
            `${matches.length ? "Several" : "None of the"} Google Analytics 4 properties ${matches.length ? "match" : "matches"} ${h}. Pick one with --ga4-property <id>: ${(matches.length ? matches : props).slice(0, 10).map(name).join(", ")}.`,
          );
      });
    // keyEvents counts the events the property marks as key events, from when each was marked.
    // https://developers.google.com/analytics/devguides/reporting/data/v1/api-schema
    if (gaProp)
      await attempt(`Google Analytics property ${gaProp}`, DATA_API, async () => {
        const rep = await runReport(gaProp, "the organic landing pages", {
          dateRanges: [{ startDate, endDate }],
          dimensions: [{ name: "landingPage" }],
          metrics: [{ name: "sessions" }, { name: "engagedSessions" }, { name: "keyEvents" }],
          dimensionFilter: {
            filter: {
              fieldName: "sessionDefaultChannelGroup",
              stringFilter: { matchType: "EXACT", value: "Organic Search" },
            },
          },
          limit: 25000,
        });
        for (const r of rep.rows || []) {
          const p = r.dimensionValues?.[0]?.value;
          if (p && p !== "(not set)")
            analytics[p] = {
              sessions: Number(r.metricValues[0].value),
              engaged: Number(r.metricValues[1].value),
              keyEvents: Number(r.metricValues[2]?.value) || 0,
            };
        }
        if (rep.rowCount > 25000)
          notes.push(`Google Analytics has ${rep.rowCount} organic landing pages; only the top 25,000 are included.`);
        gaCut = rep.rowCount > 25000 || rep.metadata?.dataLossFromOtherRow === true;
        gaRead = true;
      });
  }
  return { analytics, gaProp, gaRead, gaCut };
}

// AI assistants' addresses (and their subdomains), matched against GA4's session source as RE2 FULL_REGEXP.
export const AI_SOURCES = `(.*\\.)?(${JSON.parse(
  readFileSync(new URL("../data/ai-referrers.json", import.meta.url), "utf8"),
)
  .map(h => h.replace(/\./g, "\\."))
  .join("|")})`;
export const DETAIL = {
  "": "the organic totals",
  date: "the organic sessions by day",
  deviceCategory: "the organic sessions by device",
  country: "the organic sessions by country",
  sessionSource: "the AI Assistant channel",
};
// Runs only after the landing pages were read: a refusal or a used-up quota there would only repeat here.
export async function readAnalyticsDetail({ attempt, startDate, endDate, runReport }, gaProp, gaRead) {
  let analyticsDetail = null;
  if (gaRead)
    await attempt(
      `Google Analytics property ${gaProp} (users, days, devices, countries and AI assistants)`,
      DATA_API,
      async () => {
        const rows = async (dimension, value = "Organic Search") =>
          (
            (
              await runReport(gaProp, DETAIL[dimension ?? ""], {
                dateRanges: [{ startDate, endDate }],
                ...(dimension ? { dimensions: [{ name: dimension }] } : {}),
                metrics: [{ name: "sessions" }, { name: "totalUsers" }],
                dimensionFilter: {
                  filter: { fieldName: "sessionDefaultChannelGroup", stringFilter: { matchType: "EXACT", value } },
                },
                limit: 1000,
              })
            ).rows || []
          ).map(r => [
            r.dimensionValues?.[0]?.value,
            Number(r.metricValues?.[0]?.value) || 0,
            Number(r.metricValues?.[1]?.value) || 0,
          ]);
        const byName = (list, n = list.length) =>
          Object.fromEntries(
            list
              .filter(([k, s]) => typeof k === "string" && k && k !== "(not set)" && s > 0)
              .sort((a, b) => b[1] - a[1])
              .slice(0, n)
              .map(([k, sessions, users]) => [k, { sessions, users }]),
          );
        const [[, sessions = 0, users = 0] = []] = await rows();
        const daily = Object.fromEntries(
          (await rows("date"))
            .filter(([d]) => /^\d{8}$/.test(d))
            .sort()
            .map(([d, s, u]) => [`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`, { sessions: s, users: u }]),
        );
        const byDevice = byName(await rows("deviceCategory")),
          byCountry = byName(await rows("country"), 10);
        // GA4's default channel group files ChatGPT, Gemini, Copilot and the like under "AI Assistant".
        // https://support.google.com/analytics/answer/9756891
        const ai = Object.entries(byName(await rows("sessionSource", "AI Assistant"), 10)).map(
          ([k, v]) => /** @type {const} */ ([k, { sessions: v.sessions }]),
        );
        // The channel takes only the referrers on Google's own AI list, so other assistants land in Referral or
        // Unassigned. Its own rows are skipped here, so no session counts twice.
        const outside = {};
        for (const r of (
          await runReport(gaProp, "the AI assistants in other channels", {
            dateRanges: [{ startDate, endDate }],
            dimensions: [{ name: "sessionSource" }, { name: "sessionDefaultChannelGroup" }],
            metrics: [{ name: "sessions" }],
            dimensionFilter: {
              filter: { fieldName: "sessionSource", stringFilter: { matchType: "FULL_REGEXP", value: AI_SOURCES } },
            },
            limit: 1000,
          })
        ).rows || []) {
          const [source, channel] = (r.dimensionValues || []).map(d => d?.value),
            n = Number(r.metricValues?.[0]?.value) || 0;
          if (!source || !channel || channel === "AI Assistant" || n <= 0) continue;
          const s = (outside[source] ||= { sessions: 0, channels: {} });
          s.sessions += n;
          s.channels[channel] = (s.channels[channel] || 0) + n;
        }
        const elsewhere = Object.entries(outside)
          .sort((a, b) => b[1].sessions - a[1].sessions)
          .slice(0, 10);
        analyticsDetail = {
          sessions,
          users,
          daily,
          byDevice,
          byCountry,
          aiAssistant: { sessions: ai.reduce((s, [, v]) => s + v.sessions, 0), bySource: Object.fromEntries(ai) },
          aiOutsideChannel: {
            sessions: elsewhere.reduce((s, [, v]) => s + v.sessions, 0),
            bySource: Object.fromEntries(elsewhere),
          },
        };
      },
    );
  return analyticsDetail;
}

// Enhanced measurement's site search sends view_search_results, its search_term filling searchTerm. Every visit counts,
// not only organic ones. null: not read.
// https://support.google.com/analytics/answer/9216061
export async function readSiteSearch({ attempt, notes, startDate, endDate, runReport }, gaProp, gaRead) {
  let siteSearch = null;
  if (gaRead)
    await attempt(`the site-search terms in Google Analytics property ${gaProp}`, DATA_API, async () => {
      const rep = await runReport(gaProp, "the site-search terms", {
        dateRanges: [{ startDate, endDate }],
        dimensions: [{ name: "searchTerm" }],
        metrics: [{ name: "eventCount" }],
        dimensionFilter: {
          filter: { fieldName: "eventName", stringFilter: { matchType: "EXACT", value: "view_search_results" } },
        },
        orderBys: [{ metric: { metricName: "eventCount" }, desc: true }],
        limit: 200,
      });
      siteSearch = (rep.rows || [])
        .map(r => ({ term: r.dimensionValues?.[0]?.value, searches: Number(r.metricValues?.[0]?.value) || 0 }))
        .filter(t => typeof t.term === "string" && t.term.trim() && t.term !== "(not set)" && t.searches > 0)
        .sort((a, b) => b.searches - a.searches);
      if (!siteSearch.length)
        notes.push(
          "Google Analytics has no site-search terms for this period. The site may have no search box, Enhanced measurement's Site search may be off (Admin → Data streams → your web stream → Enhanced measurement), or the search box may use a query parameter it doesn't look for. An empty list doesn't mean visitors aren't looking for anything.",
        );
    });
  return siteSearch;
}

// The names of the events the property marks as key events; null: not read. The list takes the analytics.readonly
// scope connect asks for, and is empty when none are marked. The first 200 are enough to tell.
// https://developers.google.com/analytics/devguides/config/admin/v1/rest/v1beta/properties.keyEvents/list
// https://support.google.com/analytics/answer/13128484
export async function readKeyEvents({ g, E, attempt, notes }, gaProp, gaRead) {
  let keyEventNames = null;
  if (gaRead)
    await attempt(`the key events of Google Analytics property ${gaProp}`, ADMIN_API, async () => {
      keyEventNames = (
        (await g.call(`${E.analyticsAdmin}/properties/${gaProp}/keyEvents?pageSize=200`)).keyEvents || []
      )
        .map(k => k?.eventName)
        .filter(n => typeof n === "string" && n);
      if (!keyEventNames.length)
        notes.push(
          `Google Analytics property ${gaProp} marks no key events, so every page's key events read 0 and the report can't put the pages that bring sales, sign-ups or calls first. Mark the actions that matter as key events under Admin → Data display → Events (Mark as key event). They count from the day they're marked.`,
        );
    });
  return keyEventNames;
}

// Pages with MISSING_CLICKS or more Search Console clicks and no organic landing in GA4, where the tag may be missing.
// Files are left out: Analytics may not measure non-HTML pages. GA4's landingPage has no query string, and either
// side may percent-encode the path. Not when GA4's landing pages were cut short or folded into "(other)".
// https://developers.google.com/search/docs/monitor-debug/google-analytics-search-console
export const MISSING_CLICKS = 10; // local cut-off
export function pagesWithoutVisits(notes, traffic, analytics, gaRead, gaCut) {
  if (!gaRead || gaCut) return null;
  const key = p => {
    const s = slashKey(p.split("?")[0]);
    try {
      return decodeURI(s);
    } catch {
      return s;
    }
  };
  const landed = new Set(Object.keys(analytics).map(key));
  const pages = Object.entries(traffic)
    .filter(([p, t]) => t.clicks >= MISSING_CLICKS && !FILE_EXT.test(p.split("?")[0]) && !landed.has(key(p)))
    .map(([path, t]) => ({ path, clicks: t.clicks }))
    .sort((a, b) => b.clicks - a.clicks || a.path.localeCompare(b.path));
  const listed = pages
    .slice(0, 10)
    .map(p => `${p.path} (${p.clicks} clicks)`)
    .join(", ");
  if (pages.length)
    notes.push(
      `${landed.size ? "" : "Google Analytics recorded no organic sessions in this period, while Search Console has clicks: the tag may be missing from the whole site, or the property may not be this site's. "}${pages.length} page(s) with ${MISSING_CLICKS} or more clicks from Google Search (our own line) had no organic sessions landing on them in Google Analytics: ${listed}${pages.length > 10 ? ` and ${pages.length - 10} more` : ""}. The Analytics tag may be missing on them. Visitors who turn down cookies, and Search Console counting clicks under Google's canonical URL while Analytics counts the address visited, also leave gaps, so check the tag on each page before acting.`,
    );
  return { minClicks: MISSING_CLICKS, count: pages.length, pages: pages.slice(0, 20) };
}

// One note per kind of gap GA4 flags in a report's metadata, naming the reports.
// https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/ResponseMetaData
export function analyticsQuality(reports) {
  const which = (pick, label = r => r.what) => [...new Set(reports.filter(pick).map(label))].join(", ");
  // samplesReadCount and samplingSpaceSize are int64 strings, one pair per date range.
  const read = r => {
    const s = Array.isArray(r.meta.samplingMetadatas) ? r.meta.samplingMetadatas : [];
    const x = Math.min(
      ...s.map(m => Number(m?.samplesReadCount) / Number(m?.samplingSpaceSize)).filter(Number.isFinite),
    );
    return x < 1 ? x : null;
  };
  const cut = new Map();
  for (const r of reports)
    for (const t of Array.isArray(r.meta.dataTruncationReasons) ? r.meta.dataTruncationReasons : []) {
      const why =
        typeof t?.dataTruncationMessage === "string" && t.dataTruncationMessage.trim()
          ? t.dataTruncationMessage.trim()
          : `${t?.dataTruncationType || "no reason given"}${t?.dataTruncationDate ? `, data before ${t.dataTruncationDate}` : ""}`;
      cut.set(why, [...new Set([...(cut.get(why) || []), r.what])]);
    }
  const thresholded = which(r => r.meta.subjectToThresholding === true),
    other = which(r => r.meta.dataLossFromOtherRow === true),
    sampled = which(
      r => read(r) != null,
      r => `${r.what} (${Math.round(1000 * read(r)) / 10}% of the events)`,
    );
  return [
    thresholded &&
      `Google Analytics applied its privacy thresholds to ${thresholded}, so rows with too few users may be left out: small pages, countries or search terms can be missing. A report under thresholds can still be complete.`,
    other &&
      `Google Analytics folded the rarest rows of ${other} into one "(other)" row, as the property has too many different values for one report, so some pages or values are missing and their sessions count under "(other)".`,
    sampled && `Google Analytics sampled ${sampled}, so those numbers are estimates.`,
    ...[...cut].map(
      ([why, what]) => `Google Analytics cut short ${what.join(", ")}: ${why}${/[.!?]$/.test(why) ? "" : "."}`,
    ),
  ].filter(Boolean);
}
