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
