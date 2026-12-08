import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, node, tmp } from "./helpers.mjs";
import { SKIP, connectClient } from "./mcp-client.mjs";

const manifest = JSON.parse(readFileSync(join(ROOT, "mcp", "manifest.json"), "utf8"));
const pkg = JSON.parse(readFileSync(join(ROOT, "mcp", "package.json"), "utf8"));
const MCPB = join(ROOT, "mcp", "node_modules", "@anthropic-ai", "mcpb", "dist", "cli", "cli.js");

test("the extension's manifest carries the package's version", () => {
  assert.equal(manifest.version, pkg.version);
});

test("the manifest lists the tools the server serves, in the same order", { skip: SKIP }, async () => {
  const client = await connectClient("legacy");
  const { tools } = await client.listTools();
  await client.close();
  assert.deepEqual(
    manifest.tools.map(t => t.name),
    tools.map(t => t.name),
  );
});

test("every setting the server's launch uses has a default, so it starts in Cowork too", () => {
  const used = [...JSON.stringify(manifest.server).matchAll(/\$\{user_config\.(\w+)\}/g)].map(m => m[1]);
  assert.ok(used.length);
  for (const k of used) assert.ok(manifest.user_config[k]?.default !== undefined, k);
});

test(
  "Anthropic's mcpb CLI accepts the manifest",
  { skip: existsSync(MCPB) ? false : "mcpb not installed" },
  async () => {
    const r = await node([MCPB, "validate", join(ROOT, "mcp", "manifest.json")]);
    assert.match(r.stdout + r.stderr, /valid/i);
  },
);

test("copySkill copies the skill beside the server without node_modules or .git", async () => {
  const { copySkill } = await import("../mcp/copy-skill.mjs");
  const dest = tmp();
  const to = copySkill(dest);
  assert.ok(existsSync(join(to, "scripts", "seo-crawl.mjs")));
  assert.ok(existsSync(join(to, "rules")));
  assert.equal(existsSync(join(to, "node_modules")), false);
  assert.equal(existsSync(join(to, ".git")), false);
});
