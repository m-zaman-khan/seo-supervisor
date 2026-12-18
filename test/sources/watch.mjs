#!/usr/bin/env node
// @ts-check
// Issue text for the docs watch workflow: Google's ranking updates, its blog posts and the cited pages that changed
// since the rules were checked.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "../../skills/seo-supervisor/scripts/lib/args.mjs";
import { runMain } from "../../skills/seo-supervisor/scripts/lib/cli.mjs";
import { isMain } from "../../skills/seo-supervisor/scripts/lib/is-main.mjs";
import {
  BLOG,
  FEED,
  RULES_CHECKED,
  blogPosts,
  isRanking,
  rolloutStart,
  said,
} from "../../skills/seo-supervisor/scripts/google-updates.mjs";
import { check, cited, read } from "./check.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url)),
  SEEN = fileURLToPath(new URL("seen.json", import.meta.url));
const USAGE =
  "usage: node test/sources/watch.mjs --out <file> [--title-out <file>]   (the issue's text and title; none when nothing changed)";
// GitHub caps an issue's text at 65,536 characters.
const MAX = 60000;
const day = t => new Date(t).toISOString().slice(0, 10);
// Google's own pages come first; the rest (specs, other companies' docs) change often and matter less.
const isGoogle = u => /(^|\.)google\.com$|^web\.dev$/.test(new URL(u).hostname);

/** Ranking updates Google announced, released or finished since a date, from its status feed, oldest first. */
export const updateNews = (incidents, since, feed = FEED) =>
  incidents
    .filter(i => isRanking(i) && String(i.external_desc || "").trim())
    .filter(i => said(i).some(u => day(u.when ?? u.created) >= since) || day(i.begin) >= since)
    .map(i => {
      const start = rolloutStart(i),
        end = i.end ? day(i.end) : null,
        first = said(i)[0];
      return {
        name: String(i.external_desc).trim(),
        state: end
          ? `rolled out from ${start} to ${end}`
          : start
            ? `rolling out since ${start}`
            : `announced on ${day(first?.when ?? i.begin)}, not rolling out yet`,
        said: start ? null : (first?.text.match(/[^.]*\bscheduled\b[^.]*\./i)?.[0].trim() ?? null),
        url: i.id ? new URL(`incidents/${encodeURIComponent(i.id)}`, feed).href : null,
        sort: start ?? day(i.begin),
      };
    })
    .sort((a, b) => a.sort.localeCompare(b.sort))
    .map(({ sort, ...u }) => u);

/** The issue's title: the news first. */
export function watchTitle({ updates, posts, google }) {
  const parts = [
    updates.length > 2 ? `${updates.length} ranking updates` : updates.map(u => u.name).join(" and "),
    posts.length && `${posts.length} blog post${posts.length === 1 ? "" : "s"}`,
    google && `${google} of Google's pages changed`,
  ].filter(Boolean);
  return parts.length ? `Google: ${parts.join(", ")}` : "Pages our rules cite changed";
}

/**
 * The issue's Markdown, or "" when there's nothing new: a page that only failed to load opens no issue.
 * @param {{ changed: string[], failed: number, by: (url: string) => string, readOn: (url: string) => string,
 *   posts: { title: string, date: string, url: string }[] | null, updates?: { name: string, state: string,
 *   said?: string | null, url: string | null }[], since: string, today: string }} x
 */
export function watchBody({ changed, failed, by, readOn, posts, updates = [], since, today }) {
  if (!changed.length && !posts?.length && !updates.length) return "";
  const L = [`Checked ${today}. The rules were last checked against Google's pages on ${since}.`, ""];
  const page = u => `- ${u} (last read ${readOn(u)}), cited in ${by(u)}`,
    google = changed.filter(isGoogle),
    other = changed.filter(u => !isGoogle(u));
  if (updates.length)
    L.push(
      `## Google's ranking updates since ${since} (${updates.length})`,
      "",
      ...updates.map(u => `- ${u.url ? `[${u.name}](${u.url})` : u.name}: ${u.state}.${u.said ? ` ${u.said}` : ""}`),
      "",
    );
  if (posts?.length)
    L.push(
      `## New on Google's Search Central blog since ${since} (${posts.length})`,
      "",
      ...posts.map(p => `- ${p.date}: [${p.title.replace(/[[\]]/g, "")}](${p.url})`),
      "",
    );
  if (posts === null) L.push("Google's Search Central blog couldn't be read this time.", "");
  if (google.length)
    L.push(`## Google's pages our rules cite that changed (${google.length})`, "", ...google.map(page), "");
  if (other.length)
    L.push(
      `<details><summary>Other cited pages that changed (${other.length})</summary>`,
      "",
      ...other.map(page),
      "",
      "</details>",
      "",
    );
  if (failed) L.push(`${failed} cited page(s) couldn't be read this time; the run's log lists them.`, "");
  L.push(
    "Re-read each one, update the rules and checks it changes, then run `npm run sources -- --update` and commit, so the next check starts from today.",
  );
  const text = L.join("\n") + "\n";
  return text.length > MAX ? text.slice(0, MAX) + "\n\n(cut short: the run's log has the rest)\n" : text;
}

const get = async url => {
  try {
    const r = await fetch(url, {
      headers: { "user-agent": "seo-supervisor-sources" },
      signal: AbortSignal.timeout(20000),
    });
    return r.ok ? await r.text() : null;
  } catch {
    return null;
  }
};

async function main(argv) {
  const args = parseArgs(argv, { flags: ["out", "title-out"], booleans: [], positionals: 0, usage: USAGE });
  if (typeof args.out !== "string") throw new Error(USAGE);
  const pages = cited(ROOT),
    seen = JSON.parse(readFileSync(SEEN, "utf8")),
    today = new Date().toISOString().slice(0, 10);
  const r = await check([...pages.keys()], seen, read, today);
  const xml = await get(BLOG),
    posts = xml == null ? null : blogPosts(xml, { from: RULES_CHECKED, to: today });
  let updates = [];
  try {
    updates = updateNews(JSON.parse((await get(FEED)) ?? "[]"), RULES_CHECKED);
  } catch {}
  const body = watchBody({
    changed: r.changed,
    failed: r.failed.length,
    by: u => [...pages.get(u)].sort().join(", "),
    readOn: u => seen[u]?.read ?? "never",
    posts,
    updates,
    since: RULES_CHECKED,
    today,
  });
  for (const [u, e] of r.failed) console.log(`couldn't read ${u}: ${e}`);
  if (body) {
    writeFileSync(args.out, body);
    if (typeof args["title-out"] === "string")
      writeFileSync(
        args["title-out"],
        watchTitle({ updates, posts: posts || [], google: r.changed.filter(isGoogle).length }),
      );
  }
  console.log(body || "Nothing changed since the rules were checked.");
  return 0;
}

if (isMain(import.meta.url)) await runMain(() => main(process.argv.slice(2)));
