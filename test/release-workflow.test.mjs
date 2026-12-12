// The release: tests first, then the GitHub release and one npm job per package, so a package that can't publish yet
// never holds up the others, and a failed one can be re-run alone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./helpers.mjs";

const yml = readFileSync(join(ROOT, ".github", "workflows", "release.yml"), "utf8");
const job = name => {
  const from = yml.indexOf(`\n  ${name}:\n`);
  assert.ok(from >= 0, `a ${name} job`);
  const rest = yml.slice(from + 1);
  const end = rest.slice(1).search(/\n {2}[\w-]+:\n/);
  return end < 0 ? rest : rest.slice(0, end + 1);
};

test("the GitHub release with the Claude Desktop extension depends on the tests only", () => {
  const release = job("github-release");
  assert.match(release, /needs: test\n/);
  assert.match(release, /build:mcpb/);
  assert.match(release, /gh release create/);
  assert.match(release, /contents: write/);
  assert.doesNotMatch(release, /npm stage publish|id-token/);
});

test("each npm package is its own job, staged for approval, and skipped when that version is already out", () => {
  const npm = job("npm");
  assert.match(npm, /needs: test\n/);
  assert.match(npm, /fail-fast: false/);
  assert.match(npm, /package: \["\.", "mcp"\]/);
  assert.match(npm, /id-token: write/);
  assert.match(npm, /npm view "\$v" version/);
  assert.match(npm, /npm stage publish/);
  assert.doesNotMatch(npm, /npm publish(?!\w)/, "never a direct publish: each waits for the owner's 2FA");
  assert.match(job("test"), /npm test/);
  assert.match(yml, /^permissions:\n {2}contents: read\n/m, "each job asks only for what it needs");
});

test("the release's text is how to install, then that version's part of the changelog", async () => {
  const { notesFor } = await import("../.github/release-notes.mjs");
  const changelog = readFileSync(join(ROOT, "CHANGELOG.md"), "utf8");
  const notes = notesFor(changelog, "3.2.0");
  assert.match(notes, /seo-supervisor-3\.2\.0\.mcpb/, "the Claude Desktop file of this version");
  assert.match(notes, /npx seo-supervisor@latest/);
  assert.match(notes, /npx seo-supervisor --mcp/);
  assert.match(notes, /SEO Supervisor as an MCP server/, "the version's own summary line");
  assert.doesNotMatch(notes, /## 3\.1\.0/, "only this version");
  assert.match(notes, /blob\/v3\.2\.0\/CHANGELOG\.md/);
  assert.doesNotMatch(notes, /[\u2013\u2014]/, "no em or en dashes in what we add");
  assert.equal(notesFor(changelog, "9.9.9"), null, "a version with no entry gets the plain fallback");
  const release = yml.split("\n  github-release:\n")[1].split("\n  npm:\n")[0];
  assert.match(release, /node \.github\/release-notes\.mjs "\$GITHUB_REF_NAME" > notes\.md/);
  assert.match(release, /--notes-file notes\.md/);
});
