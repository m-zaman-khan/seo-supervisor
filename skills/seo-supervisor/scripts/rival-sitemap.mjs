#!/usr/bin/env node
// @ts-check
// A competitor's sitemap URLs saved as a snapshot, and what changed since the last one. Dry run unless --yes.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isMain } from "./lib/is-main.mjs";
import { parseArgs } from "./lib/args.mjs";
import { Fail, runMain, warnProxy } from "./lib/cli.mjs";
import { parseRobots } from "./lib/robots.mjs";
import { createFetcher } from "./crawl/fetch.mjs";
import { findSitemaps } from "./checks/sitemap.mjs";
import { sectionOf } from "./checks/content.mjs";
import { VERSION } from "./update-check.mjs";

const UA = "seo-supervisor-crawler/" + VERSION,
  KEEP = 500; // added and removed URLs kept in the file, a local cap
const USAGE = `usage: node rival-sitemap.mjs --rival https://www.rival.com [--out seo-audit/rivals/<host>.json] [--yes]
  Saves the URLs in the rival's sitemaps, and compares them with the snapshot already at --out.`;
const fail = msg => {
  throw new Fail("rival-sitemap: " + msg);
};

/** What changed between two snapshots' URL lists: added, removed, a newer lastmod, and the count per section. */
export function sitemapDiff(before, now) {
  const was = new Map(before.map(u => [u.loc, u.lastmod])),
    is = new Set(now.map(u => u.loc));
  const added = now.filter(u => !was.has(u.loc)).map(u => u.loc),
    removed = before.filter(u => !is.has(u.loc)).map(u => u.loc),
    updated = now
      .filter(u => u.lastmod && was.get(u.loc) && Date.parse(u.lastmod) > Date.parse(was.get(u.loc)))
      .map(u => u.loc);
  const by = new Map(),
    count = (list, key) => {
      for (const loc of list) {
        const s = sectionOf(loc) || "/";
        const row = by.get(s) || by.set(s, { section: s, added: 0, removed: 0, updated: 0 }).get(s);
        row[key]++;
      }
    };
  count(added, "added");
  count(removed, "removed");
  count(updated, "updated");
  const sections = [...by.values()].sort((a, b) => b.added - a.added || b.removed + b.updated - a.removed - a.updated);
  return { added, removed, updated, sections };
}

async function main(argv) {
  const args = parseArgs(argv, { flags: ["rival", "out"], booleans: ["yes"], positionals: 0, usage: USAGE });
  if (typeof args.rival !== "string") throw new Fail(USAGE);
  let origin;
  try {
    origin = new URL(/^https?:\/\//i.test(args.rival) ? args.rival : `https://${args.rival}`).origin;
  } catch {}
  if (!origin || !/^https?:\/\/[^/]*[.:]/.test(origin))
    fail(`--rival must be the competitor's address, like https://www.rival.com (got ${args.rival}).`);
  const out = resolve(
    typeof args.out === "string" ? args.out : join("seo-audit", "rivals", `${new URL(origin).hostname}.json`),
  );
  if (args.yes !== true) {
    console.log(
      [
        `rival-sitemap: dry run, nothing sent. With --yes it would read robots.txt and the sitemaps of ${origin} (up to 60 sitemap files), as ${UA}. That site sees the visits; no page is opened.`,
        `It saves each address and its lastmod in ${out}, and lists what was added, removed or given a newer lastmod since the snapshot already there. Information only: a rival's sitemap says what it publishes, not how it ranks.`,
        "Re-run with --yes once the owner agrees.",
      ].join("\n"),
    );
    return 0;
  }
  const f = createFetcher({ startOrigin: origin, ua: UA, toCrawl: u => u }),
    notes = [];
  const robots = await f.follow(origin + "/robots.txt", undefined, 5);
  const listed = robots.status === 200 && !/^\s*</.test(robots.body) ? parseRobots(robots.body).sitemaps : [];
  const sm = await findSitemaps(listed.length ? listed : [origin + "/sitemap.xml"], listed.length > 0, {
    startOrigin: origin,
    notes,
    fetchSitemap: f.fetchSitemap,
    toCrawl: u => u,
    conc: 2,
  });
  const urls = [...new Map(sm.entries.map(e => [e.loc, { loc: e.loc, lastmod: e.lastmod || null }])).values()];
  if (!urls.length) notes.push(`No sitemap of ${origin} listed any address.`);
  let before = null;
  try {
    before = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : null;
  } catch {}
  const same = before?.source === "rival-sitemap" && before.rival === origin && Array.isArray(before.urls);
  const d = same && urls.length ? sitemapDiff(before.urls, urls) : null;
  const date = new Date().toISOString().slice(0, 10);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(
    out,
    JSON.stringify(
      {
        source: "rival-sitemap",
        date,
        rival: origin,
        urls,
        diff: d && {
          since: before.date,
          added: d.added.slice(0, KEEP),
          removed: d.removed.slice(0, KEEP),
          updated: d.updated.length,
          sections: d.sections.slice(0, 20),
        },
        ...(sm.cut && { incomplete: true }),
        notes,
      },
      null,
      2,
    ),
  );
  console.log(
    [
      `rival-sitemap: ${urls.length.toLocaleString("en-US")} addresses in the sitemaps of ${origin}.`,
      d
        ? `rival-sitemap: ${d.added.length} added, ${d.removed.length} removed, ${d.updated.length} with a newer lastmod since ${before.date}.`
        : "rival-sitemap: this is the first snapshot; the next run compares with it.",
      ...(d?.sections || [])
        .slice(0, 10)
        .map(
          s =>
            `  ${s.section}: ${[s.added && `${s.added} added`, s.removed && `${s.removed} removed`, s.updated && `${s.updated} updated`].filter(Boolean).join(", ")}`,
        ),
      ...(d?.added || []).slice(0, 10).map(u => `  new: ${u}`),
      ...notes.map(n => "rival-sitemap: " + n),
      `rival-sitemap: wrote ${out}`,
    ].join("\n"),
  );
  return 0;
}

if (isMain(import.meta.url)) {
  warnProxy();
  await runMain(() => main(process.argv.slice(2)));
}
