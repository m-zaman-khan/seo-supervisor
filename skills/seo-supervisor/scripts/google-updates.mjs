#!/usr/bin/env node
// @ts-check
// Google ranking updates, and optionally Search Central blog posts, that overlap a period, and with --site the site's
// clicks around each. Timing only: it never says an update caused a traffic change.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { isMain } from "./lib/is-main.mjs";
import { parseArgs } from "./lib/args.mjs";
import { Fail, runMain, warnProxy } from "./lib/cli.mjs";
import {
  anomaliesIn,
  anomalyNote,
  daysAgo,
  lastFinal,
  pagePath,
  readRows,
  refused,
  searchConsole,
} from "./google/search-console.mjs";

// The Search Status Dashboard's history, in Google Cloud's status format.
export const FEED = "https://status.search.google.com/incidents.json";
// Written by npm run sources -- --update.
export const RULES_CHECKED = JSON.parse(
  readFileSync(new URL("./data/rules-checked.json", import.meta.url), "utf8"),
).checked;
// The feed holds the last 365 days only (its history pages go back further, as HTML), so an older period gets a note.
const FEED_DAYS = 365;
const ymd = t => {
  const d = new Date(t);
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

export const isRanking = i =>
  i?.service_name === "Ranking" ||
  (Array.isArray(i?.affected_products) && i.affected_products.some(p => p?.title === "Ranking"));

// A preannounced update keeps the day it was announced as its begin; a later message says when it was released, in
// its words ("Released the December 2026 core update on December 2, 2026") or by its date.
const PRE = /\bpreannounc/i,
  OUT = /\b(released|began rolling out|started rolling out)\b/i;
export const said = i =>
  (Array.isArray(i?.updates) ? i.updates : [])
    .filter(u => typeof u?.text === "string" && ymd(u.when ?? u.created))
    .sort((a, b) => String(a.when ?? a.created).localeCompare(String(b.when ?? b.created)));
/** The day the rollout began, or null for an update announced and not released yet. */
export function rolloutStart(i) {
  const all = said(i);
  if (!all.some(u => PRE.test(u.text))) return ymd(i.begin);
  const out = all.find(u => OUT.test(u.text) && !PRE.test(u.text));
  if (!out) return null;
  const on = /\bon ([A-Z][a-z]+ \d{1,2}, \d{4})\b/.exec(out.text)?.[1];
  return (on && ymd(Date.parse(`${on} UTC`))) || ymd(out.when ?? out.created);
}
const link = (i, feed) => (i.id ? new URL(`incidents/${encodeURIComponent(i.id)}`, feed).href : null);

/** Ranking incidents whose rollout overlaps from..to (inclusive dates), oldest first. */
export function rankingUpdates(incidents, { from, to, feed = FEED }) {
  return incidents
    .filter(isRanking)
    .map(i => ({
      name: String(i.external_desc || "").trim(),
      start: rolloutStart(i),
      end: i.end ? ymd(i.end) : null,
      url: link(i, feed),
    }))
    .filter(u => u.name && u.start && u.start <= to && (u.end ?? "9999-12-31") >= from)
    .sort((a, b) => a.start.localeCompare(b.start));
}

/** Ranking updates Google has announced and not released yet, with its sentence on when. */
export const announcedUpdates = (incidents, feed = FEED) =>
  incidents
    .filter(i => isRanking(i) && !i.end && rolloutStart(i) === null && String(i.external_desc || "").trim())
    .map(i => {
      const first = said(i)[0];
      return {
        name: String(i.external_desc).trim(),
        announced: ymd(first.when ?? first.created),
        said: first.text.match(/[^.]*\bscheduled\b[^.]*\./i)?.[0].trim() ?? null,
        url: link(i, feed),
      };
    });

// RSS 2.0 holding only the latest 10 posts, hence the note on older periods.
export const BLOG = "https://developers.google.com/search/blog/feed.xml";
const XML_ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unxml = s =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) =>
      e[0] === "#"
        ? (n => (n <= 0x10ffff ? String.fromCodePoint(n) : m))(
            e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : +e.slice(1),
          )
        : (XML_ENT[e] ?? m),
    )
    .trim(); // code points past U+10FFFF stay as written
const tag = (item, name) => unxml(item.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, "i"))?.[1] ?? "");
// Event posts (Search Central Live and its Deep Dives) are left out by title; every other post counts.
const EVENT = /\bSearch Central Live\b|\bDeep Dive\b/i;
const feedPosts = xml =>
  [...String(xml).matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)]
    .map(m => ({ title: tag(m[1], "title"), date: ymd(tag(m[1], "pubDate")), url: tag(m[1], "link") }))
    .filter(p => p.title && p.date)
    .sort((a, b) => a.date.localeCompare(b.date));
/** Blog posts dated from..to (inclusive), events left out, oldest first. */
export const blogPosts = (xml, { from, to }) =>
  feedPosts(xml).filter(p => p.date >= from && p.date <= to && !EVENT.test(p.title));

// --site: Google says to wait at least a full week after an update ends, then compare with the weeks before it began.
// https://developers.google.com/search/docs/appearance/core-updates
// Local rules: up to 4 whole weeks a side; the site's normal movement is the change between the same-length blocks of
// weeks before the update, over up to 8 such comparisons (at least 4 for a range).
const MAX_WEEKS = 4,
  COMPARISONS = 8,
  MIN_COMPARISONS = 4,
  TOP = 5;
const shift = (d, n) => ymd(Date.parse(d) + n * 864e5);
/** A path's top folder ("/blog/" for /blog/post/), or "/" for a page at the top (/about, /pricing/). */
export const sectionOf = p => p.match(/^(\/[^/?#]+\/)[^?#]/)?.[1] ?? "/";
/** The updates in a googleUpdates that overlap from..to, and whether its window covers all of from..to. */
export const updatesIn = (g, from, to) => ({
  covered: typeof g?.from === "string" && typeof g.to === "string" && g.from <= from && g.to >= to,
  updates: (Array.isArray(g?.updates) ? g.updates : []).filter(
    u => typeof u?.name === "string" && u.start <= to && (u.end ?? "9999-12-31") >= from,
  ),
});
// The keys that lost or gained the most clicks between two { key: clicks } maps.
const moved = (b, a) => {
  const all = [...new Set([...Object.keys(b), ...Object.keys(a)])].map(key => ({
    key,
    before: b[key] || 0,
    after: a[key] || 0,
  }));
  const by = sign =>
    all
      .filter(x => Math.sign(x.after - x.before) === sign)
      .sort((x, y) => sign * (y.after - y.before - (x.after - x.before)) || x.key.localeCompare(y.key))
      .slice(0, TOP);
  return { lost: by(-1), gained: by(1) };
};

/**
 * Each update with `impact`: web search clicks in the whole weeks after it ended against as many before it began,
 * the site's normal movement, and the folders, pages and searches that moved most. notes gets Search Console's notes.
 * @param {any[]} updates from rankingUpdates
 * @param {{ site?: string, home?: string, endpoints?: any, pageSize?: number, notes?: string[] }} opts
 */
export async function updateImpact(updates, { site, home, endpoints, pageSize = 25000, notes = [] }) {
  const sc = await searchConsole({ site, home, endpoints }),
    host = sc.origin.hostname,
    last = lastFinal(),
    oldest = daysAgo(482);
  const sa = async body => {
    try {
      return await sc.query({ type: "web", ...body });
    } catch (e) {
      throw refused(e, sc.explain(e));
    }
  };
  const one = async u => {
    if (!u.end) return { verdict: "too early", reason: "it's still rolling out" };
    if (last < shift(u.end, 7))
      return {
        verdict: "too early",
        reason: `Google says to wait at least a full week after it ends, and Search Console's numbers for that week are final from ${shift(u.end, 10)}`,
      };
    const weeks = Math.min(MAX_WEEKS, Math.floor((Date.parse(last) - Date.parse(u.end)) / (7 * 864e5))),
      span = 7 * weeks;
    const before = { from: shift(u.start, -span), to: shift(u.start, -1) },
      after = { from: shift(u.end, 1), to: shift(u.end, span) };
    const k = Math.max(
      0,
      Math.min(COMPARISONS, Math.floor((Date.parse(before.from) - Date.parse(oldest)) / (span * 864e5))),
    );
    const daily = new Map(
      (
        (
          await sa({
            startDate: shift(before.from, -span * k),
            endDate: after.to,
            dimensions: ["date"],
            rowLimit: 25000,
          })
        ).rows || []
      ).map(r => [r.keys?.[0], Number(r.clicks) || 0]),
    );
    const clicks = (from, to) => {
      let t = 0;
      for (let d = from; d <= to; d = shift(d, 1)) t += daily.get(d) || 0;
      return t;
    };
    const b = clicks(before.from, before.to),
      a = clicks(after.from, after.to),
      pct = (x, y) => Math.round((y / x - 1) * 100);
    // Block j holds the span days ending the day before block j - 1 starts; block 0 is the window before.
    const blockClicks = j => clicks(shift(before.from, -span * j), shift(before.from, -span * (j - 1) - 1));
    const moves = [];
    for (let j = 1; j <= k; j++) {
      const older = blockClicks(j),
        newer = j === 1 ? b : blockClicks(j - 1);
      if (older > 0) moves.push(pct(older, newer));
    }
    const normal =
      moves.length >= MIN_COMPARISONS
        ? { low: Math.min(...moves), high: Math.max(...moves), comparisons: moves.length }
        : null;
    const change = b > 0 ? pct(b, a) : null;
    const byKey = async (dims, w, keyOf) => {
      const out = {};
      for (const r of await readRows(
        sa,
        dims,
        { startDate: w.from, endDate: w.to },
        pageSize,
        notes,
        `${w.from} to ${w.to}`,
      )) {
        const key = keyOf(r.keys?.[0]);
        if (key != null) out[key] = (out[key] || 0) + (Number(r.clicks) || 0);
      }
      return out;
    };
    const pathOf = u => pagePath(u, host);
    const [pb, pa, qb, qa] = [
      await byKey(["page"], before, pathOf),
      await byKey(["page"], after, pathOf),
      await byKey(["query"], before, q => q),
      await byKey(["query"], after, q => q),
    ];
    const folders = m => {
      const out = {};
      for (const [p, c] of Object.entries(m)) out[sectionOf(p)] = (out[sectionOf(p)] || 0) + c;
      return out;
    };
    const f = moved(folders(pb), folders(pa)),
      p = moved(pb, pa),
      q = moved(qb, qa);
    for (const x of anomaliesIn(before.from, after.to)) notes.push(anomalyNote(x, `the weeks compared for ${u.name}`));
    return {
      verdict:
        change == null || !normal
          ? "not enough data"
          : change < normal.low || change > normal.high
            ? "outside normal"
            : "within normal",
      ...(change == null
        ? { reason: "the site had no Google Search clicks in the weeks before it" }
        : !normal
          ? { reason: "too few earlier weeks with clicks to tell the site's normal movement" }
          : {}),
      weeks,
      before: { ...before, clicks: b },
      after: { ...after, clicks: a },
      change,
      normal,
      lost: { folders: f.lost, pages: p.lost, queries: q.lost },
      gained: { folders: f.gained, pages: p.gained, queries: q.gained },
    };
  };
  const out = [];
  for (const u of updates) out.push({ ...u, impact: await one(u) });
  return out;
}

const signed = p => `${p > 0 ? "+" : ""}${p}%`;
const listed = l => l.map(x => `${x.key} (${x.after - x.before > 0 ? "+" : ""}${x.after - x.before})`).join(", ");
const impactLines = i => {
  if (i.verdict === "too early") return [`    too early to tell: ${i.reason}.`];
  if (i.change == null || !i.normal) return [`    can't tell: ${i.reason}.`];
  const w = `${i.weeks} week${i.weeks === 1 ? "" : "s"}`,
    side = s =>
      ["folders", "pages", "queries"]
        .filter(k => i[s][k].length)
        .map(k => `${k === "queries" ? "searches" : k} ${listed(i[s][k])}`);
  return [
    `    clicks ${i.before.clicks} → ${i.after.clicks} (${signed(i.change)}) in the ${w} after it against the ${w} before it, ${i.verdict === "outside normal" ? "outside" : "within"} the site's normal movement (${signed(i.normal.low)} to ${signed(i.normal.high)} over ${i.normal.comparisons} earlier comparisons, our own range).`,
    side("lost").length && `    lost most: ${side("lost").join("; ")}`,
    side("gained").length && `    gained most: ${side("gained").join("; ")}`,
  ].filter(Boolean);
};

/** @type {(msg: string, code?: number) => never} */
const fail = (msg, code = 2) => {
  throw new Fail("google-updates: " + msg, code);
};

const USAGE =
  "usage: node google-updates.mjs [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--since YYYY-MM-DD] [--site https://www.example.com] [--out seo-audit/google-updates.json] [--endpoint url] [--blog [url]] [--news] [--yes]\n  --news  also lists the Search Central blog's posts since this version's rules were checked against Google's pages";
async function main(argv) {
  const args = parseArgs(argv, {
    flags: ["from", "to", "since", "out", "endpoint", "blog", "site"],
    booleans: ["yes", "news"],
    positionals: 0,
    usage: USAGE,
  });
  // A date, or the date part of a timestamp; "2026-02-30" isn't one.
  const day = k => {
    if (args[k] == null) return null;
    const s = String(args[k]).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || ymd(s + "T00:00:00Z") !== s)
      fail(`--${k} needs a date as YYYY-MM-DD (got ${args[k]}).`);
    return s;
  };
  const today = ymd(Date.now()),
    back = n => ymd(Date.now() - n * 864e5);
  const to = day("to") || today,
    from = day("from") || day("since") || back(90);
  if (from > to) fail(`the period starts (${from}) after it ends (${to}); the start must come before the end.`);
  // --endpoint, GOOGLE_STATUS_ENDPOINT and a URL after --blog point at the tests' feeds.
  const feed = typeof args.endpoint === "string" ? args.endpoint : process.env.GOOGLE_STATUS_ENDPOINT || FEED;
  const OUT = resolve(typeof args.out === "string" ? args.out : "seo-audit/google-updates.json");
  const blog = args.blog ? (typeof args.blog === "string" ? args.blog : BLOG) : args.news ? BLOG : null;
  if (args.site === true) fail("--site needs the site's address, like --site https://www.example.com.");
  const site = typeof args.site === "string" ? args.site : null;

  if (!args.yes) {
    console.log(
      `google-updates: dry run, nothing fetched. With --yes it reads ${feed} (Google's public status feed: one plain GET, nothing about your site is sent)${blog ? ` and ${blog} (the Google Search Central blog's feed, the same way)` : ""} and lists Google's ranking updates${blog ? " and blog posts" : ""} from ${from} to ${to} in ${OUT}.${site ? ` With --site, it also reads ${site}'s Google Search clicks from Search Console with your Google sign-in (read-only), to compare the weeks before and after each update.` : ""}`,
    );
    return 0;
  }
  let r, list;
  try {
    r = await fetch(feed, {
      headers: { "user-agent": "seo-supervisor-google-updates" },
      signal: AbortSignal.timeout(20000),
    });
  } catch (e) {
    fail(`couldn't reach ${feed} (${e.cause?.code || e.message}). Nothing was written.`, 1);
  }
  if (!r.ok) fail(`${feed} returned ${r.status}. Nothing was written.`, 1);
  try {
    list = await r.json();
  } catch {}
  if (!Array.isArray(list)) fail(`${feed} isn't the list of incidents it used to be. Nothing was written.`, 1);
  // Google announces several ranking updates a year, so a year of incidents with none marked Ranking means the labels
  // changed, not a quiet year. Writing an empty list would make the report say none were announced.
  if (list.length && !list.some(isRanking))
    fail(
      `none of the ${list.length} incidents in ${feed} is marked Ranking, so the feed's format may have changed. Nothing was written.`,
      1,
    );

  let updates = rankingUpdates(list, { from, to, feed });
  const announced = announcedUpdates(list, feed);
  // The feed holds 12 months; claim no more.
  const covered = from < back(FEED_DAYS) ? back(FEED_DAYS) : from;
  const notes =
    from < back(FEED_DAYS)
      ? [`Google's feed covers the last 12 months, so updates before ${back(FEED_DAYS)} aren't listed.`]
      : [];
  if (site) updates = await updateImpact(updates, { site, notes });
  // The blog is extra: when its feed fails, the ranking updates are still written, with a note instead of posts.
  let posts = null,
    news = null;
  if (blog) {
    let xml = null,
      why;
    try {
      const b = await fetch(blog, {
        headers: { "user-agent": "seo-supervisor-google-updates" },
        signal: AbortSignal.timeout(20000),
      });
      if (b.ok) xml = await b.text();
      else why = `returned ${b.status}`;
    } catch (e) {
      why = `couldn't be reached (${e.cause?.code || e.message})`;
    }
    const all = xml == null ? [] : feedPosts(xml);
    if (xml != null && !all.length) why = "had no posts in the format it used to have";
    if (why) notes.push(`Google's Search Central blog's feed ${why}, so its posts aren't listed.`);
    else {
      if (args.news) news = { since: RULES_CHECKED, posts: blogPosts(xml, { from: RULES_CHECKED, to: today }) };
      posts = args.blog ? blogPosts(xml, { from, to }) : null;
      const oldest = all[0].date,
        day = new Date(oldest + "T00:00:00Z").toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        });
      if (posts && oldest > from)
        notes.push(
          `The Search Central blog's feed holds its latest posts only, back to ${day}, so earlier posts aren't listed.`,
        );
    }
  }
  const note = notes.join(" ") || null;
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(
    OUT,
    JSON.stringify(
      {
        googleUpdates: {
          from: covered,
          to,
          updates,
          ...(announced.length ? { announced } : {}),
          ...(posts ? { posts } : {}),
          ...(news ? { news } : {}),
          ...(note ? { note } : {}),
        },
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    `google-updates: ${updates.length} Google ranking update${updates.length === 1 ? "" : "s"} from ${covered} to ${to}${updates.length ? ":" : "."}`,
  );
  for (const u of updates) {
    console.log(`  ${u.name}: ${u.start}${u.end ? ` to ${u.end}` : ", still rolling out"}`);
    if (u.impact) console.log(impactLines(u.impact).join("\n"));
  }
  for (const u of announced)
    console.log(`  announced on ${u.announced}, not rolling out yet: ${u.name}.${u.said ? ` ${u.said}` : ""}`);
  if (site && updates.length)
    console.log(
      "These are dates and numbers, not causes: a change can come from the site, the season or the searches.",
    );
  if (posts)
    console.log(
      `google-updates: ${posts.length} Search Central blog post${posts.length === 1 ? "" : "s"} in the period${posts.length ? ":" : "."}`,
    );
  for (const p of posts || []) console.log(`  ${p.date}: ${p.title}`);
  if (news)
    console.log(
      `google-updates: ${news.posts.length} Search Central blog post${news.posts.length === 1 ? "" : "s"} since this version's rules were checked against Google's pages (${news.since})${news.posts.length ? ". Read each one: this version's checks don't cover what's new." : "."}`,
    );
  for (const p of news?.posts || []) console.log(`  ${p.date}: ${p.title} ${p.url}`);
  if (note) console.log("note: " + note);
  console.log("wrote " + OUT);
  return 0;
}

if (isMain(import.meta.url)) {
  warnProxy(); // once, before any request
  await runMain(() => main(process.argv.slice(2)));
}
