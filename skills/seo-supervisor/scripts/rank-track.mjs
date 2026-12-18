#!/usr/bin/env node
// @ts-check
// The owner's target searches, day by day, from their own Search Console: Google's average position, never a check of
// Google's results page, which Google's spam policies forbid ("scraping results for rank-checking purposes").
// https://developers.google.com/search/docs/essentials/spam-policies
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isMain } from "./lib/is-main.mjs";
import { parseArgs } from "./lib/args.mjs";
import { Fail, runMain, warnProxy } from "./lib/cli.mjs";
import { bare, daysOf, periodOf, refused, searchConsole } from "./google/search-console.mjs";
import { shiftDay } from "./google/search-reads.mjs";

const MAX = 50; // searches a run, a local cap
const WEEK = 7,
  BACK = 28; // the week compared with: the one that ended four weeks earlier

// Position weighted by impressions, as Search Console averages it, to one decimal.
const average = rows => {
  const shown = rows.reduce((s, r) => s + r.impressions, 0);
  return shown ? Math.round((10 * rows.reduce((s, r) => s + r.position * r.impressions, 0)) / shown) / 10 : null;
};

/**
 * Each search's daily position, its page and its week against four weeks before. query is a Search Analytics call.
 * @param {(body: any) => Promise<any>} query @param {string[]} phrases @param {{ startDate: string, endDate: string }} dates
 */
export async function trackPhrases(query, phrases, { startDate, endDate }) {
  const out = [];
  for (const phrase of [...new Set(phrases.map(p => p.trim().replace(/\s+/g, " ").toLowerCase()).filter(Boolean))]) {
    const body = dimensions => ({
      startDate,
      endDate,
      type: "web",
      dimensions,
      dimensionFilterGroups: [{ filters: [{ dimension: "query", operator: "equals", expression: phrase }] }],
      rowLimit: dimensions[0] === "page" ? 1 : 25000,
    });
    const daily = ((await query(body(["date"]))).rows || [])
      .map(r => ({
        date: r.keys[0],
        position: Math.round(r.position * 10) / 10,
        clicks: r.clicks,
        impressions: r.impressions,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
    if (!daily.length) {
      out.push({
        phrase,
        position: null,
        daily,
        note: "Search Console has no data for this exact search: the site didn't show for it, or it's searched so rarely that Google hides it.",
      });
      continue;
    }
    const within = (to, n) => daily.filter(d => d.date > shiftDay(to, -n) && d.date <= to),
      position = average(within(endDate, WEEK)),
      before = average(within(shiftDay(endDate, -BACK), WEEK));
    out.push({
      phrase,
      page: (await query(body(["page"]))).rows?.[0]?.keys?.[0] ?? null,
      position,
      before,
      change: position != null && before != null ? Math.round((before - position) * 10) / 10 : null,
      clicks: daily.reduce((s, d) => s + d.clicks, 0),
      impressions: daily.reduce((s, d) => s + d.impressions, 0),
      daily,
    });
  }
  return out;
}

/** The tracking file with this run's days added; no day read before is dropped. */
export function mergeTrack(old, tracked) {
  const phrases = { ...old?.phrases };
  for (const t of tracked) {
    phrases[t.phrase] = { ...phrases[t.phrase] };
    for (const d of t.daily) phrases[t.phrase][d.date] = [d.position, d.clicks, d.impressions];
  }
  return { ...old, source: "rankings-history", phrases };
}

const USAGE = `usage: node rank-track.mjs --site https://www.example.com (--phrases "boiler repair|combi boiler" | --phrases-file targets.txt) [--days 90] [--out seo-audit/rankings.json]
  Your target searches' average position in Google Search, day by day, from your own Search Console (read-only).
  Each run adds its days to seo-audit/history/rankings-<host>.json, so the trend outlives Google's 16 months.`;
async function main(argv) {
  const args = parseArgs(argv, {
    flags: ["site", "phrases", "phrases-file", "days", "out"],
    booleans: [],
    positionals: 0,
    usage: USAGE,
  });
  const str = k => (typeof args[k] === "string" && args[k].trim() ? args[k] : null);
  const phrases = [
    ...(str("phrases") || "").split("|"),
    ...(str("phrases-file") ? readFileSync(args["phrases-file"], "utf8").split(/\r?\n/) : []),
  ]
    .map(s => s.trim())
    .filter(s => s && !s.startsWith("#"));
  if (!str("site") || !phrases.length)
    throw new Fail(`rank-track: name the searches to track with --phrases or --phrases-file.\n${USAGE}`, 2);
  if (new Set(phrases.map(p => p.toLowerCase())).size > MAX)
    throw new Fail(
      `rank-track: at most ${MAX} searches a run (our own cap; got ${phrases.length}). Track the ones that matter most.`,
      2,
    );
  const days = daysOf(args.days ?? 90, "rank-track"),
    { startDate, endDate } = periodOf(days),
    out = resolve(str("out") || "seo-audit/rankings.json");
  const sc = await searchConsole({ site: args.site });
  let tracked;
  try {
    tracked = await trackPhrases(sc.query, phrases, { startDate, endDate });
  } catch (e) {
    throw refused(e, sc.explain(e));
  }
  const file = join(dirname(out), "history", `rankings-${bare(sc.origin.hostname)}.json`);
  let old = null;
  try {
    old = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
  } catch {
    throw new Fail(
      `rank-track: ${file} can't be read, so nothing was added to it. Restore it from a copy, or move it away to start a new one.`,
      1,
    );
  }
  const history = mergeTrack(old, tracked);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file + ".tmp", JSON.stringify({ ...history, site: sc.origin.origin }));
  renameSync(file + ".tmp", file);
  const since = p => Object.keys(history.phrases[p.phrase] || {}).sort()[0] ?? null;
  writeFileSync(
    out,
    JSON.stringify(
      {
        source: "rankings",
        site: sc.origin.origin,
        property: sc.prop,
        date: endDate,
        period: `Last ${days} days, ${startDate} to ${endDate}`,
        phrases: tracked.map(p => ({ ...p, since: since(p) })),
      },
      null,
      2,
    ),
  );
  for (const p of tracked)
    console.log(
      p.position == null
        ? `  ${p.phrase}: no data`
        : `  ${p.phrase}: position ${p.position}${p.change ? ` (${p.change > 0 ? "up" : "down"} ${Math.abs(p.change)} in four weeks)` : ""} · ${p.clicks} clicks`,
    );
  console.log(
    `rank-track: ${tracked.length} searches from ${sc.prop}, Google's average position over everyone who saw the site · wrote ${out} and ${file}`,
  );
  return 0;
}

if (isMain(import.meta.url)) {
  warnProxy();
  await runMain(() => main(process.argv.slice(2)));
}
