// What npm, the MCP Registry and the app stores show: short enough to show whole, the words people search, and one
// author everywhere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./helpers.mjs";

const json = p => JSON.parse(readFileSync(join(ROOT, p), "utf8"));
const AUTHOR = "Muhammad Zaman Khan",
  SITE = "https://zamankhan.dev";

test("npm shows the whole description, and finds the package by what people type", () => {
  const pkg = json("package.json");
  // npm cuts a description at 255 characters; search results show about the first 150.
  assert.ok(pkg.description.length <= 170, `${pkg.description.length} characters`);
  assert.match(pkg.description, /^SEO audits and safe fixes for AI coding agents\./);
  assert.match(pkg.description, /Zero dependencies\.$/);
  assert.deepEqual(pkg.dependencies ?? {}, {}, "it says zero dependencies");
  for (const k of [
    "seo-checker",
    "website-audit",
    "local-seo",
    "json-ld",
    "cursor",
    "codex",
    "mcp",
    "ai-seo",
    "geo",
    "aeo",
  ])
    assert.ok(pkg.keywords.includes(k), k);
  assert.deepEqual(pkg.author, { name: AUTHOR, url: SITE });
});

test("the MCP package can be listed in the official MCP Registry", () => {
  const pkg = json("mcp/package.json"),
    server = json("mcp/server.json");
  assert.equal(pkg.mcpName, "io.github.m-zaman-khan/seo-supervisor");
  assert.equal(server.name, pkg.mcpName, "the Registry checks that they match");
  assert.match(server.$schema, /^https:\/\/static\.modelcontextprotocol\.io\/schemas\/[\d-]+\/server\.schema\.json$/);
  assert.ok(server.description.length <= 100, `the Registry refuses more than 100: ${server.description.length}`);
  assert.equal(server.version, pkg.version);
  assert.deepEqual(server.packages, [
    { registryType: "npm", identifier: pkg.name, version: pkg.version, transport: { type: "stdio" } },
  ]);
  assert.ok(pkg.description.length <= 170, `${pkg.description.length} characters`);
  for (const k of [
    "model-context-protocol",
    "claude-desktop",
    "seo-tool",
    "website-audit",
    "ahrefs",
    "semrush",
    "ai-seo",
  ])
    assert.ok(pkg.keywords.includes(k), k);
});

test("one author, with the same name and site, wherever the package is listed", () => {
  assert.equal(json("mcp/package.json").author, `${AUTHOR} (${SITE})`);
  for (const p of [
    ".claude-plugin/plugin.json",
    "mcp/manifest.json",
    "plugins/seo-supervisor-tools/.claude-plugin/plugin.json",
  ])
    assert.deepEqual(json(p).author, { name: AUTHOR, url: SITE }, p);
  assert.equal(json(".claude-plugin/marketplace.json").owner.name, AUTHOR);
  assert.deepEqual(json(".cursor-plugin/plugin.json").author, { name: AUTHOR });
});
