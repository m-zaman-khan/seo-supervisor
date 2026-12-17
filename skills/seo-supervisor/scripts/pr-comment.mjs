#!/usr/bin/env node
// @ts-check
// Posts a review on its pull request through the gh CLI, as one comment that later reviews change.
import { readFileSync } from "node:fs";
import { isMain } from "./lib/is-main.mjs";
import { parseArgs } from "./lib/args.mjs";
import { Fail, runMain } from "./lib/cli.mjs";
import { REPO, gh, noPing, tidy } from "./issues.mjs";

export const MARKER = "<!-- seo-supervisor:review -->";
const MAX = 65536, // GitHub's limit for a comment, in characters
  CUT = "\n\n(The review is longer than GitHub allows in a comment, so it's cut here.)";
const PR_URL = /^https:\/\/([^/\s]+)\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)\/?$/;

/** The review as a comment: the hidden marker, then the text, where no @name outside code notifies anyone. */
export function commentBody(text) {
  const body = `${MARKER}\n${String(text)
    .trim()
    .split(/(```[\s\S]*?```|`[^`\n]*`)/)
    .map((part, i) => (i % 2 ? part : noPing(part)))
    .join("")}`;
  return body.length > MAX ? body.slice(0, MAX - CUT.length) + CUT : body;
}

/**
 * Prints the dry run, or with yes posts the comment, or changes the one this login posted before. 0 when done.
 * @param {string} text
 * @param {{ pr?: string | null, repo?: string | null, yes?: boolean, run?: typeof gh, log?: (line: string) => void }} [options]
 */
export async function postComment(text, { pr = null, repo = null, yes = false, run = gh, log = console.log } = {}) {
  if (pr != null && !/^\d+$/.test(pr) && !PR_URL.test(pr))
    throw new Fail(`pr-comment: --pr takes a number or the pull request's address, not "${pr}".`);
  if (repo != null && !REPO.test(repo))
    throw new Fail(`pr-comment: --repo takes owner/name (or host/owner/name), not "${repo}".`);
  const body = commentBody(text);
  if (!yes) {
    log(
      `Dry run: this would be posted on ${pr ? `pull request ${pr}` : "this branch's pull request"}${repo ? ` in ${repo}` : ""}, or change the review comment already there. Nothing was sent. Run again with --yes to post it with your own gh login.\n\n${body}`,
    );
    return 0;
  }
  // https://cli.github.com/manual/gh_pr_view
  const seen = await run([
    "pr",
    "view",
    ...(pr ? [pr] : []),
    "--json",
    "url,comments",
    ...(repo ? [`--repo=${repo}`] : []),
  ]);
  let found = null;
  try {
    found = seen.code === 0 ? JSON.parse(seen.stdout) : null;
  } catch {}
  const [, host, name, number] = PR_URL.exec(found?.url ?? "") || [];
  if (!host) {
    log(
      `gh couldn't open the pull request, so nothing was posted: ${tidy(seen.stderr)}. Check gh auth status and --pr.`,
    );
    return 1;
  }
  const old = (Array.isArray(found.comments) ? found.comments : []).findLast(
      c => c?.viewerDidAuthor === true && typeof c.body === "string" && c.body.startsWith(MARKER),
    ),
    id = /#issuecomment-(\d+)$/.exec(old?.url ?? "")?.[1];
  if (id && old.body.replace(/\r\n/g, "\n") === body) {
    log(`The review comment already says this: ${old.url}`);
    return 0;
  }
  // https://docs.github.com/en/rest/issues/comments
  const sent = await run(
    [
      "api",
      "--hostname",
      host,
      "--method",
      ...(id ? ["PATCH", `repos/${name}/issues/comments/${id}`] : ["POST", `repos/${name}/issues/${number}/comments`]),
      "--input",
      "-",
    ],
    JSON.stringify({ body }),
  );
  if (sent.code !== 0) {
    log(`GitHub didn't take the comment, so nothing was posted: ${tidy(sent.stderr)}`);
    return 1;
  }
  let url = old?.url ?? found.url;
  try {
    url = JSON.parse(sent.stdout).html_url || url;
  } catch {}
  log(`${id ? "Updated the review comment" : "Posted the review"}: ${url}`);
  return 0;
}

const USAGE =
  "usage: node pr-comment.mjs [--file seo-audit/review.md] [--pr <number or address>] [--repo owner/name] [--yes]";
async function main(argv) {
  const args = parseArgs(argv, { flags: ["file", "pr", "repo"], booleans: ["yes"], positionals: 0, usage: USAGE }),
    str = k => (typeof args[k] === "string" ? args[k] : null),
    file = str("file") || "seo-audit/review.md";
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch (e) {
    throw new Fail(`pr-comment: can't read ${file} (${e.code || e.message}). Write the review there first.`);
  }
  if (!text.trim()) throw new Fail(`pr-comment: ${file} is empty, so there's nothing to post.`);
  return postComment(text, { pr: str("pr"), repo: str("repo"), yes: args.yes === true });
}

if (isMain(import.meta.url)) await runMain(() => main(process.argv.slice(2)));
