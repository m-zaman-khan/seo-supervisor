import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { MARKER, commentBody, postComment } from "../skills/seo-supervisor/scripts/pr-comment.mjs";
import { SCRIPTS, node, tmp } from "./helpers.mjs";
import { checkAction } from "../skills/seo-supervisor/scripts/guard/rules.mjs";

const PR = "https://github.com/acme/shop/pull/12";
// gh as a function: comments is what the pull request has, fail[name] an error text for a step.
function fakeGh(comments = [], fail = {}) {
  const calls = [];
  const run = async (args, input) => {
    calls.push({ args, input });
    const step = args[0] === "pr" ? "view" : args.includes("PATCH") ? "edit" : "create";
    if (fail[step]) return { code: 1, stdout: "", stderr: fail[step] };
    if (step === "view") return { code: 0, stdout: JSON.stringify({ url: PR, comments }), stderr: "" };
    return { code: 0, stdout: JSON.stringify({ html_url: `${PR}#issuecomment-99` }), stderr: "" };
  };
  const log = [];
  return { run, calls, log: l => log.push(l), said: () => log.join("\n") };
}
const comment = (id, body, viewerDidAuthor = true) => ({ url: `${PR}#issuecomment-${id}`, body, viewerDidAuthor });

test("the comment starts with a hidden marker, names nobody by accident and fits GitHub's limit", () => {
  const b = commentBody("Found `@media` and @someone, mail a@b.test\n```\n@import x\n```\n");
  assert.ok(b.startsWith(MARKER + "\n"));
  assert.ok(b.includes("`@media`") && b.includes("@import x") && b.includes("a@b.test"), "code and emails stay");
  assert.ok(!b.includes("@someone") && b.includes("@\u200bsomeone"));
  const long = commentBody("x".repeat(80000));
  assert.ok(long.length <= 65536);
  assert.match(long, /cut here/);
});

test("without --yes nothing is sent: it shows the comment and where it would go", async () => {
  const g = fakeGh();
  assert.equal(await postComment("hello", { pr: "12", run: g.run, log: g.log }), 0);
  assert.equal(g.calls.length, 0);
  assert.match(g.said(), /Dry run.*pull request 12[\s\S]*--yes[\s\S]*hello/);
});

test("the first review posts a comment; the next one changes that same comment", async () => {
  const first = fakeGh([comment(1, "Looks good to me")]);
  assert.equal(await postComment("review one", { pr: "12", yes: true, run: first.run, log: first.log }), 0);
  const made = first.calls.at(-1);
  assert.deepEqual(first.calls[0].args, ["pr", "view", "12", "--json", "url,comments"]);
  assert.deepEqual(made.args, [
    "api",
    "--hostname",
    "github.com",
    "--method",
    "POST",
    "repos/acme/shop/issues/12/comments",
    "--input",
    "-",
  ]);
  assert.equal(JSON.parse(made.input).body, commentBody("review one"));
  assert.match(first.said(), /Posted.*issuecomment-99/);

  const next = fakeGh([comment(1, "Looks good"), comment(7, commentBody("review one")), comment(8, "thanks")]);
  assert.equal(await postComment("review two", { pr: "12", yes: true, run: next.run, log: next.log }), 0);
  assert.ok(next.calls.at(-1).args.includes("PATCH"));
  assert.ok(next.calls.at(-1).args.includes("repos/acme/shop/issues/comments/7"));
  assert.match(next.said(), /Updated/);
});

test("someone else's comment is never changed, even one that copies the marker, and the same text isn't sent again", async () => {
  const g = fakeGh([comment(5, commentBody("theirs"), false), comment(6, `quoting ${MARKER} here`)]);
  await postComment("mine", { pr: "12", yes: true, run: g.run, log: g.log });
  assert.ok(g.calls.at(-1).args.includes("POST"));
  const same = fakeGh([comment(7, commentBody("same"))]);
  assert.equal(await postComment("same", { pr: "12", yes: true, run: same.run, log: same.log }), 0);
  assert.equal(same.calls.length, 1);
  assert.match(same.said(), /already says this/);
});

test("with no pull request named, gh finds the branch's own; a refusal says why and posts nothing", async () => {
  const g = fakeGh();
  await postComment("x", { yes: true, repo: "acme/shop", run: g.run, log: g.log });
  assert.deepEqual(g.calls[0].args, ["pr", "view", "--json", "url,comments", "--repo=acme/shop"]);
  const none = fakeGh([], { view: "no pull requests found for branch main" });
  assert.equal(await postComment("x", { yes: true, run: none.run, log: none.log }), 1);
  assert.match(none.said(), /no pull requests found/);
  const refused = fakeGh([], { create: "HTTP 403: token ghp_0123456789abcdefghij0123456789abcdef refused" });
  assert.equal(await postComment("x", { yes: true, run: refused.run, log: refused.log }), 1);
  assert.match(refused.said(), /403/);
  assert.ok(!refused.said().includes("ghp_0123456789"), "a token in gh's words is masked");
});

test("a bad pull request, repository or file stops with what's wrong", async () => {
  for (const o of [{ pr: "--web" }, { pr: "12; rm" }, { pr: "12", repo: "--x" }])
    await assert.rejects(postComment("x", { ...o, run: fakeGh().run, log() {} }), /--pr|--repo/);
  const dir = tmp(),
    cli = join(SCRIPTS, "pr-comment.mjs");
  await assert.rejects(node([cli, "--file", join(dir, "no.md")]), e => e.code === 2 && /no\.md/.test(e.stderr));
  writeFileSync(join(dir, "empty.md"), " \n");
  await assert.rejects(node([cli, "--file", join(dir, "empty.md")]), e => e.code === 2 && /empty/.test(e.stderr));
});

test("the guard asks before a review is posted, and lets the dry run through", () => {
  const ask = command => checkAction({ kind: "bash", command });
  assert.match(ask("node scripts/pr-comment.mjs --pr 12 --yes").reason, /pull request/);
  assert.equal(ask("node scripts/pr-comment.mjs --pr 12").decision, "allow");
});
