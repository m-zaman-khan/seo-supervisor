#!/usr/bin/env node
// @ts-check
// Issue text for the docs watch workflow: changed cited pages and Google's posts since the rules were checked.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "../../skills/seo-supervisor/scripts/lib/args.mjs";
import { runMain } from "../../skills/seo-supervisor/scripts/lib/cli.mjs";
import { isMain } from "../../skills/seo-supervisor/scripts/lib/is-main.mjs";
import { BLOG, RULES_CHECKED, blogPosts } from "../../skills/seo-supervisor/scripts/google-updates.mjs";
import { check, cited, read } from "./check.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url)),
  SEEN = fileURLToPath(new URL("seen.json", import.meta.url));
const USAGE = "usage: node test/sources/watch.mjs --out <file>   (the issue's text; none when nothing changed)";
// GitHub caps an issue's text at 65,536 characters.
const MAX = 60000;

/**
 * The issue's Markdown, or "" when there's nothing new: a page that only failed to load opens no issue.
 * @param {{ changed: string[], failed: number, by: (url: string) => string, readOn: (url: string) => string,
 *   posts: { title: string, date: string, url: string }[] | null, since: string, today: string }} x
 */
export function watchBody({ changed, failed, by, readOn, posts, since, today }) {
  if (!changed.length && !posts?.length) return "";
  const L = [`Checked ${today}. The rules were last checked against Google's pages on ${since}.`, ""];
  if (changed.length)
    L.push(
      `## Official pages our rules cite that changed (${changed.length})`,
      "",
      ...changed.map(u => `- ${u} (last read ${readOn(u)}), cited in ${by(u)}`),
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
  if (failed) L.push(`${failed} cited page(s) couldn't be read this time; the run's log lists them.`, "");
  L.push(
    "Re-read each one, update the rules and checks it changes, then run `npm run sources -- --update` and commit, so the next check starts from today.",
  );
  const text = L.join("\n") + "\n";
  return text.length > MAX ? text.slice(0, MAX) + "\n\n(cut short: the run's log has the rest)\n" : text;
}

async function main(argv) {
  const args = parseArgs(argv, { flags: ["out"], booleans: [], positionals: 0, usage: USAGE });
  if (typeof args.out !== "string") throw new Error(USAGE);
  const pages = cited(ROOT),
    seen = JSON.parse(readFileSync(SEEN, "utf8")),
    today = new Date().toISOString().slice(0, 10);
  const r = await check([...pages.keys()], seen, read, today);
  let posts = null;
  try {
    const res = await fetch(BLOG, {
      headers: { "user-agent": "seo-supervisor-sources" },
      signal: AbortSignal.timeout(20000),
    });
    if (res.ok) posts = blogPosts(await res.text(), { from: RULES_CHECKED, to: today });
  } catch {}
  const body = watchBody({
    changed: r.changed,
    failed: r.failed.length,
    by: u => [...pages.get(u)].sort().join(", "),
    readOn: u => seen[u]?.read ?? "never",
    posts,
    since: RULES_CHECKED,
    today,
  });
  for (const [u, e] of r.failed) console.log(`couldn't read ${u}: ${e}`);
  if (body) writeFileSync(args.out, body);
  console.log(body || "Nothing changed since the rules were checked.");
  return 0;
}

if (isMain(import.meta.url)) await runMain(() => main(process.argv.slice(2)));
