import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./helpers.mjs";

const read = p => readFileSync(join(ROOT, p), "utf8");
const DIR = "plugins/seo-supervisor-tools";
const mcpVersion = JSON.parse(read("mcp/package.json")).version;

test("the marketplace lists the main plugin and the tools plugin", () => {
  const m = JSON.parse(read(".claude-plugin/marketplace.json"));
  assert.deepEqual(
    m.plugins.map(p => p.name),
    ["seo-supervisor", "seo-supervisor-tools"],
  );
  const tools = m.plugins[1];
  assert.equal(tools.source, `./${DIR}`);
  assert.ok(existsSync(join(ROOT, DIR, ".claude-plugin", "plugin.json")));
});

test("the tools plugin pins the server's version and asks for no settings, so it loads in Cowork", () => {
  const p = JSON.parse(read(`${DIR}/.claude-plugin/plugin.json`));
  assert.equal(p.name, "seo-supervisor-tools");
  assert.equal(p.version, mcpVersion);
  assert.equal(p.license, "MIT");
  const mcp = read(`${DIR}/.mcp.json`);
  assert.deepEqual(JSON.parse(mcp).mcpServers["seo-supervisor"], {
    command: "npx",
    args: ["-y", `seo-supervisor-mcp@${mcpVersion}`],
  });
  assert.doesNotMatch(mcp + JSON.stringify(p), /user_config|userConfig/);
});

test("its README meets the directory's checklist: privacy policy, and what it runs, sends and fetches", () => {
  const r = read(`${DIR}/README.md`);
  assert.ok(r.split(/\s+/).length >= 40);
  assert.match(r, /^## Privacy Policy$/m);
  assert.match(r, /https:\/\/seo-supervisor\.zamankhan\.dev\/privacy/);
  for (const h of ["What it runs", "What it sends", "What it fetches"])
    assert.match(r, new RegExp(`^### ${h}$`, "m"), h);
});

test("its chat skill names itself and stays short", () => {
  const s = read(`${DIR}/skills/seo-supervisor-tools/SKILL.md`);
  assert.match(s, /^---\nname: seo-supervisor-tools\ndescription: .{40,}\n---\n/);
  assert.ok(s.split(/\s+/).length < 3000);
  assert.match(s, /seo_audit/);
  assert.match(s, /\.mcpb/);
});
