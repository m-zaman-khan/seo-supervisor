// @ts-check
// The installer's MCP entries: each app's settings file gets SEO Supervisor's server, and loses only that on uninstall.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, node, tmp } from "./helpers.mjs";
import { addMcp, removeMcp, mcpEntry } from "../bin/mcp-config.mjs";

const BIN = join(ROOT, "bin", "seo-supervisor.mjs");
const { version } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const ENTRY = mcpEntry("3.2.0", "linux");
const env = home => {
  const e = { ...process.env, HOME: home, USERPROFILE: home };
  for (const k of ["CLAUDE_CONFIG_DIR", "CODEX_HOME", "XDG_CONFIG_HOME", "APPDATA", "GROK_HOME", "COPILOT_HOME"])
    delete e[k];
  return e;
};
const json = f => JSON.parse(readFileSync(f, "utf8"));

test("the entry pins the version, and Windows runs npx through cmd /c", () => {
  assert.deepEqual(mcpEntry("3.2.0", "linux"), { command: "npx", args: ["-y", "seo-supervisor-mcp@3.2.0"] });
  assert.deepEqual(mcpEntry("3.2.0", "win32"), {
    command: "cmd",
    args: ["/c", "npx", "-y", "seo-supervisor-mcp@3.2.0"],
  });
});

test("each JSON format gets the entry beside a server already there, and removal restores the file", () => {
  const cases = [
    ["json-mcpServers", { mcpServers: { other: { command: "x" } } }, o => o.mcpServers["seo-supervisor"]],
    ["json-mcpServers-stdio", { mcpServers: { other: { command: "x" } } }, o => o.mcpServers["seo-supervisor"]],
    ["json-servers-stdio", { servers: { other: { type: "stdio", command: "x" } } }, o => o.servers["seo-supervisor"]],
    [
      "json-opencode",
      { mcp: { servers: { other: { type: "local", command: ["x"] } } } },
      o => o.mcp.servers["seo-supervisor"],
    ],
    [
      "json-amp",
      { "amp.mcpServers": { other: { command: "x" } }, "amp.other": 1 },
      o => o["amp.mcpServers"]["seo-supervisor"],
    ],
    [
      "json-zed",
      { theme: "One", context_servers: { other: { command: "x" } } },
      o => o.context_servers["seo-supervisor"],
    ],
  ];
  for (const [format, before, pick] of cases) {
    const dir = tmp(),
      file = join(dir, "settings.json"),
      created = [];
    writeFileSync(file, JSON.stringify(before, null, 2) + "\n");
    assert.equal(addMcp(format, file, ENTRY, created, dir), null, format);
    const added = pick(json(file));
    assert.ok(added, format);
    assert.match(JSON.stringify(added), /seo-supervisor-mcp@3\.2\.0/, format);
    if (format.endsWith("stdio")) assert.equal(added.type, "stdio", format);
    if (format === "json-opencode") assert.deepEqual(added.command, ["npx", "-y", "seo-supervisor-mcp@3.2.0"]);
    removeMcp(format, file, created, dir);
    assert.deepEqual(json(file), before, format);
  }
});

test("a file the install created is deleted when only our entry was in it", () => {
  const dir = tmp(),
    file = join(dir, "mcp.json"),
    created = [];
  assert.equal(addMcp("json-mcpServers", file, ENTRY, created, dir), null);
  assert.ok(existsSync(file));
  removeMcp("json-mcpServers", file, created, dir);
  assert.equal(existsSync(file), false);
});

test("TOML and Goose YAML get a marked block, and removal leaves the file byte for byte", () => {
  const toml = join(tmp(), "config.toml");
  const t0 = 'model = "gpt-5.5"\n\n[mcp_servers.other]\ncommand = "x"\n';
  writeFileSync(toml, t0);
  assert.equal(addMcp("toml", toml, ENTRY, [], ""), null);
  assert.match(
    readFileSync(toml, "utf8"),
    /\[mcp_servers\.seo-supervisor\]\ncommand = "npx"\nargs = \["-y","seo-supervisor-mcp@3\.2\.0"\]/,
  );
  removeMcp("toml", toml, [], "");
  assert.equal(readFileSync(toml, "utf8"), t0);
  const yaml = join(tmp(), "config.yaml");
  const y0 = "GOOSE_PROVIDER: anthropic\nextensions:\n  developer:\n    enabled: true\n    type: builtin\n";
  writeFileSync(yaml, y0);
  assert.equal(addMcp("yaml-goose", yaml, ENTRY, [], ""), null);
  const y1 = readFileSync(yaml, "utf8");
  assert.match(
    y1,
    /extensions:\n {2}# >>> seo-supervisor mcp\n {2}seo-supervisor:\n {4}name: seo-supervisor\n {4}type: stdio\n {4}cmd: "npx"/,
  );
  assert.match(y1, /timeout: 300/);
  removeMcp("yaml-goose", yaml, [], "");
  assert.equal(readFileSync(yaml, "utf8"), y0);
});

test("a seo-supervisor entry that isn't ours, and a file with comments, are left alone with a reason", () => {
  const dir = tmp(),
    own = join(dir, "own.json");
  const mine = { mcpServers: { "seo-supervisor": { command: "node", args: ["/my/own/server.js"] } } };
  writeFileSync(own, JSON.stringify(mine));
  assert.match(String(addMcp("json-mcpServers", own, ENTRY, [], dir)), /isn't SEO Supervisor's/);
  assert.deepEqual(json(own), mine);
  removeMcp("json-mcpServers", own, [], dir);
  assert.deepEqual(json(own), mine);
  const jsonc = join(dir, "settings.json");
  writeFileSync(jsonc, '{\n  // my settings\n  "theme": "One"\n}\n');
  assert.match(String(addMcp("json-zed", jsonc, ENTRY, [], dir)), /add it by hand/);
  assert.equal(readFileSync(jsonc, "utf8"), '{\n  // my settings\n  "theme": "One"\n}\n');
});

test("--mcp adds the server to Cursor and Codex, and --no-mcp takes it out", async () => {
  const home = tmp(),
    cwd = tmp();
  mkdirSync(join(home, ".cursor"));
  mkdirSync(join(home, ".codex"));
  const r = await node([BIN, "--agent", "cursor,codex", "--scope", "user", "--mcp"], { env: env(home), cwd });
  assert.match(r.stdout, /mcp {6}/);
  const cursor = json(join(home, ".cursor", "mcp.json")).mcpServers["seo-supervisor"];
  assert.equal(cursor.type, "stdio");
  assert.ok(JSON.stringify(cursor).includes(`seo-supervisor-mcp@${version}`));
  assert.match(readFileSync(join(home, ".codex", "config.toml"), "utf8"), /\[mcp_servers\.seo-supervisor\]/);
  await node([BIN, "--agent", "cursor,codex", "--scope", "user", "--no-mcp"], { env: env(home), cwd });
  assert.equal(existsSync(join(home, ".cursor", "mcp.json")), false);
  const toml = join(home, ".codex", "config.toml");
  assert.ok(!existsSync(toml) || !readFileSync(toml, "utf8").includes("seo-supervisor-mcp"));
  await node([BIN, "--agent", "cursor", "--scope", "user", "--mcp"], { env: env(home), cwd });
  await node([BIN, "--uninstall", "--scope", "user"], { env: env(home), cwd });
  assert.equal(existsSync(join(home, ".cursor", "mcp.json")), false);
});

test("an app that already reads the server from another app's file isn't given it twice", async () => {
  const home = tmp(),
    cwd = tmp();
  mkdirSync(join(home, ".grok"));
  writeFileSync(join(home, ".claude.json"), JSON.stringify({ mcpServers: { "seo-supervisor": mcpEntry(version) } }));
  const r = await node([BIN, "--agent", "grok", "--scope", "user", "--mcp"], { env: env(home), cwd });
  assert.match(r.stdout, /already reads SEO Supervisor's MCP server/);
  const grok = join(home, ".grok", "config.toml");
  assert.ok(!existsSync(grok) || !readFileSync(grok, "utf8").includes("seo-supervisor-mcp"));
});

test("with an SEO Supervisor plugin on, Claude Code gets no second copy", async () => {
  const home = tmp(),
    cwd = tmp();
  mkdirSync(join(home, ".claude"), { recursive: true });
  writeFileSync(
    join(home, ".claude", "settings.json"),
    JSON.stringify({ enabledPlugins: { "seo-supervisor-tools@seo-supervisor": true } }),
  );
  await node([BIN, "--agent", "claude-code", "--scope", "user", "--mcp"], { env: env(home), cwd });
  const cfg = join(home, ".claude.json");
  assert.ok(!existsSync(cfg) || !readFileSync(cfg, "utf8").includes("seo-supervisor-mcp"));
});

test("npx seo-supervisor mcp prints the setup for any app and writes nothing", async () => {
  const home = tmp(),
    cwd = tmp();
  const { readdirSync } = await import("node:fs");
  const r = await node([BIN, "mcp"], { env: env(home), cwd });
  assert.match(r.stdout, new RegExp(`seo-supervisor-mcp@${version.replace(/\./g, "\\.")}`));
  assert.match(r.stdout, /"mcpServers"/);
  assert.match(r.stdout, /\[mcp_servers\.seo-supervisor\]/);
  assert.match(r.stdout, /Customize → MCPs/);
  assert.match(r.stdout, /\.mcpb/);
  assert.deepEqual(readdirSync(home), []);
  assert.deepEqual(readdirSync(cwd), []);
});

test("a TOML seo-supervisor entry written another way is found, and the file is left alone", () => {
  const forms = [
    '[mcp_servers."seo-supervisor"]\ncommand = "mine"\n',
    '[mcp_servers]\nseo-supervisor = { command = "mine" }\n',
    'mcp_servers = { "seo-supervisor" = { command = "mine" } }\n',
    'mcp_servers.seo-supervisor.command = "mine"\n',
    "[mcp_servers.'seo-supervisor'.env]\nKEY = \"1\"\n",
  ];
  for (const t0 of forms) {
    const toml = join(tmp(), "config.toml");
    writeFileSync(toml, t0);
    assert.match(String(addMcp("toml", toml, ENTRY, [], "")), /isn't SEO Supervisor's/, t0);
    assert.equal(readFileSync(toml, "utf8"), t0);
  }
  const other = join(tmp(), "config.toml");
  writeFileSync(other, '[mcp_servers.docs]\nargs = ["-y", "seo-supervisor-mcp"]\n');
  assert.equal(addMcp("toml", other, ENTRY, [], ""), null);
});

test("with only the main SEO Supervisor plugin on, Claude Code still gets the MCP server", async () => {
  const home = tmp(),
    cwd = tmp();
  mkdirSync(join(home, ".claude"), { recursive: true });
  writeFileSync(
    join(home, ".claude", "settings.json"),
    JSON.stringify({ enabledPlugins: { "seo-supervisor@seo-supervisor": true } }),
  );
  await node([BIN, "--agent", "claude-code", "--scope", "user", "--mcp"], { env: env(home), cwd });
  assert.match(readFileSync(join(home, ".claude.json"), "utf8"), /seo-supervisor-mcp/);
});

test("a plain install adds no MCP server, as 3.1.0 did, and says how to get one", async () => {
  const home = tmp(),
    cwd = tmp();
  mkdirSync(join(home, ".cursor"));
  mkdirSync(join(home, ".codex"));
  mkdirSync(join(home, ".claude"));
  const r = await node([BIN, "--agent", "cursor,codex,claude-code", "--scope", "user"], { env: env(home), cwd });
  assert.equal(existsSync(join(home, ".cursor", "mcp.json")), false);
  const toml = join(home, ".codex", "config.toml");
  assert.ok(!existsSync(toml) || !readFileSync(toml, "utf8").includes("seo-supervisor-mcp"));
  const cfg = join(home, ".claude.json");
  assert.ok(!existsSync(cfg) || !readFileSync(cfg, "utf8").includes("seo-supervisor-mcp"));
  assert.match(r.stdout, /--mcp/);
});

test("a plain update moves a server added earlier with --mcp to the new version", async () => {
  const home = tmp(),
    cwd = tmp();
  mkdirSync(join(home, ".cursor"));
  writeFileSync(
    join(home, ".cursor", "mcp.json"),
    JSON.stringify({ mcpServers: { "seo-supervisor": mcpEntry("3.1.0") } }),
  );
  await node([BIN, "--agent", "cursor", "--scope", "user"], { env: env(home), cwd });
  const entry = JSON.stringify(json(join(home, ".cursor", "mcp.json")).mcpServers["seo-supervisor"]);
  assert.ok(entry.includes(`seo-supervisor-mcp@${version}`), entry);
});
