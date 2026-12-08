import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./helpers.mjs";

const read = p => readFileSync(join(ROOT, p), "utf8");
const root = JSON.parse(read("package.json")).version;

test("the MCP package, the extension and the tools plugin carry the root package's version", () => {
  assert.equal(JSON.parse(read("mcp/package.json")).version, root);
  assert.equal(JSON.parse(read("mcp/manifest.json")).version, root);
  assert.equal(JSON.parse(read("plugins/seo-supervisor-tools/.claude-plugin/plugin.json")).version, root);
});

test("every pinned seo-supervisor-mcp@<version> in the repo is the root version", () => {
  for (const f of ["plugins/seo-supervisor-tools/.mcp.json", "README.md", "CHANGELOG.md"]) {
    for (const [, v] of read(f).matchAll(/seo-supervisor-mcp@(\d+\.\d+\.\d+)/g)) assert.equal(v, root, f);
  }
});
