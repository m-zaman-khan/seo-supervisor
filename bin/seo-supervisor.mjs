#!/usr/bin/env node
// @ts-check
// Installs the skill into the chosen coding agents, with each agent's commands, subagents and guard hook
// (bin/agents.mjs, bin/extras.mjs). No dependencies.
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";
import { AGENTS, agentByKey, allTargets, detectAgents, targetsFor } from "./agents.mjs";
import {
  RECORD,
  hashOf,
  installExtras,
  mkdirs,
  prune,
  readHashes,
  readRecord,
  removeExtras,
  writeRecord,
} from "./extras.mjs";
import { multiSelect, select } from "./prompt.mjs";
import { installMcp, mcpEntry, removeMcpFor } from "./mcp-config.mjs";
import { browserFile, findLighthouse, toolsDir } from "../skills/seo-supervisor/scripts/lib/settings-dir.mjs";
import { isNewer } from "../skills/seo-supervisor/scripts/update-check.mjs";

const NAME = "seo-supervisor";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));

// Subcommands that run a skill script directly, with no agent.
const SCRIPT = {
  doctor: "doctor.mjs",
  dashboard: "dashboard.mjs",
  "deploy-check": "deploy-check.mjs",
  issues: "issues.mjs",
}[process.argv[2]];
if (SCRIPT)
  process.exit(
    spawnSync(process.execPath, [join(ROOT, "skills", NAME, "scripts", SCRIPT), ...process.argv.slice(3)], {
      stdio: "inherit",
    }).status ?? 1,
  );

// npx seo-supervisor mcp: the MCP server's setup for an app the installer doesn't know. It writes nothing.
if (process.argv[2] === "mcp") {
  const e = mcpEntry(version, "linux");
  const pkg = `seo-supervisor-mcp@${version}`;
  console.log(
    [
      `SEO Supervisor's MCP server: npx -y ${pkg}  (on Windows: cmd /c npx -y ${pkg})`,
      "",
      "Most apps take it as JSON (an mcp.json or settings.json):",
      JSON.stringify({ mcpServers: { "seo-supervisor": e } }, null, 2),
      "",
      "Codex (~/.codex/config.toml) and Grok Build (~/.grok/config.toml) take TOML:",
      `[mcp_servers.seo-supervisor]\ncommand = "npx"\nargs = ${JSON.stringify(e.args)}`,
      "",
      `Devin's cloud agent: Customize → MCPs → New MCP, command npx, arguments -y ${pkg}.`,
      `Claude Desktop: download seo-supervisor-${version}.mcpb from the GitHub release and double-click it.`,
      "To add it to the apps on this computer for you, run npx seo-supervisor --mcp.",
    ].join("\n"),
  );
  process.exit(0);
}

// npx seo-supervisor update. A plain npx may run an old cached copy, so npm is asked for the newest version, and a newer
// one is run by its exact number; it installs over this one. With this copy the newest, or npm out of reach, it installs
// from this copy, which updates what's installed as a second run always does.
if (process.argv[2] === "update") {
  process.argv.splice(2, 1);
  const registry = (process.env.SEO_SUPERVISOR_REGISTRY || "https://registry.npmjs.org").replace(/\/$/, "");
  const latest = await fetch(`${registry}/${NAME}/latest`, { signal: AbortSignal.timeout(5000) })
    .then(r => (r.ok ? r.json() : null))
    .then((/** @type {any} */ j) => (typeof j?.version === "string" ? j.version : null))
    .catch(() => null);
  if (latest && isNewer(latest, version)) {
    console.log(`SEO Supervisor ${latest} is out (this copy is ${version}). Running it to update.`);
    // Windows starts npx.cmd only through a shell, where an argument with a space needs quotes.
    const win = process.platform === "win32",
      args = ["--yes", `${NAME}@${latest}`, ...process.argv.slice(2)].map(a => (win && /\s/.test(a) ? `"${a}"` : a));
    process.exit(spawnSync("npx", args, { stdio: "inherit", shell: win }).status ?? 1);
  }
  console.log(
    latest
      ? `This is the newest version (${version}). Updating what's installed.`
      : `Couldn't reach npm to check for a newer version, so this copy (${version}) updates what's installed.`,
  );
}

const HELP = `SEO Supervisor ${version}

Usage: npx seo-supervisor [options]

With no options it asks where to install and for which agents.

  --agent <keys>    Comma-separated agents, or "all". No questions about agents.
  --scope <scope>   "user" (you, in every project) or "project" (this folder, to commit for your team)
  --project         Same as --scope project
  --agents          Also install into the shared .agents folder (read by Codex, Cline, Zed, Warp and others), in the chosen scope
  --yes, -y        No questions: the agents it finds (Claude Code if none), user scope
  --uninstall       Remove what this installer added, in the chosen scope (user by default): the skill, commands,
                    subagents and guard hooks, and the folders it made for them. Your own hooks and files stay.
  --no-guard        Don't add the guard hook (it stops, or asks you first, before risky steps such as submitting
                    sitemaps, editing robots.txt or redirects, or a key pasted in chat). On by default for Claude
                    Code, Codex, Cursor, GitHub Copilot, Devin and Cline; added to their hook files (Claude Code's
                    settings.json) next to any hooks you have, and left to the Claude Code plugin when it's on.
                    Cline runs it in its CLI, SDK and Kanban only, not yet in the VS Code or JetBrains extension.
  --mcp             Also add SEO Supervisor's MCP server (npx seo-supervisor-mcp), for using it in a chat app such
                    as Cursor's or the Codex app. The skill alone needs no server. It's added beside your other
                    servers for Claude Code, Codex, Cursor, Devin, Gemini CLI, Antigravity, GitHub Copilot, OpenCode,
                    Grok Build, Cline, Amp, Goose, Zed and Warp, never twice in one app; later updates keep it current.
  --no-mcp          Take out the MCP server --mcp added
  --force           Replace a skill folder, command or subagent file that isn't SEO Supervisor's
                    (copied to ~/.seo-supervisor/backups first, as is a skill folder you changed)
  --with-lighthouse Also install the optional Lighthouse add-on (about 170 MB, in the settings folder's tools: ~/.seo-supervisor/tools, or SEO_SUPERVISOR_HOME; not your project)
  --no-lighthouse   Don't ask about Lighthouse
  --with-image-tools Also install the optional image add-on, sharp (about 20 MB, in the settings folder's tools), which scripts/images.mjs uses to convert images to WebP and AVIF
  --with-browser    Also install Chrome for Testing (in the settings folder's tools), for containers and CI with no Chrome or Edge
  --zip [file]      Only write the skill as a zip (seo-supervisor.zip), to upload to claude.ai or the Claude desktop app
  --version         Print the version

Commands that run here, with no agent:
  npx seo-supervisor update                     Update to the newest version from npm, wherever it's installed
  npx seo-supervisor mcp                        Print the MCP server's setup, for an app this installer doesn't know
  npx seo-supervisor doctor                     Check Node, Chrome or Edge, the add-ons and the connections (changes nothing)
  npx seo-supervisor dashboard [folders...]     Every audit's score, lowest first; --out dashboard.html writes a page
  npx seo-supervisor deploy-check --site <url>  A ten-second check after a deploy; exits 1 on a blocker (for CI)
  npx seo-supervisor issues --audit <file>      The audit's findings as GitHub issues: a dry run until --yes

The settings folder (~/.seo-supervisor) moves with SEO_SUPERVISOR_HOME. SEO_SUPERVISOR_CLIENT=<name> keeps a
client's logins and keys apart, in clients/<name> inside it.

Agent keys: ${AGENTS.map(a => a.key).join(", ")}
`;

// ---- arguments ----
const opts = {};
const argv = process.argv.slice(2);
for (let n = 0; n < argv.length; n++) {
  const a = argv[n];
  if (a === "--agent" || a === "--scope") {
    opts[a.slice(2)] = argv[++n];
    continue;
  }
  if (a === "--with-lighthouse" || a === "--no-lighthouse") {
    opts.lighthouse = a === "--with-lighthouse";
    continue;
  }
  if (a === "--zip") {
    opts.zip = argv[n + 1] && !argv[n + 1].startsWith("-") ? argv[++n] : `${NAME}.zip`;
    continue;
  }
  const flag = {
    "--project": "project",
    "--agents": "agents",
    "--uninstall": "uninstall",
    "--no-guard": "noGuard",
    "--mcp": "mcp",
    "--no-mcp": "noMcp",
    "--force": "force",
    "--with-image-tools": "imageTools",
    "--with-browser": "browser",
    "--yes": "yes",
    "-y": "yes",
    "--help": "help",
    "-h": "help",
    "--version": "version",
    "-v": "version",
  }[a];
  if (!flag) {
    console.error(`Unknown option: ${a}\n\n${HELP}`);
    process.exit(2);
  }
  opts[flag] = true;
}
if (opts.help) {
  console.log(HELP);
  process.exit(0);
}
if (opts.version) {
  console.log(version);
  process.exit(0);
}

const c = { home: homedir(), cwd: process.cwd(), env: process.env };
const show = p => (p.startsWith(c.home) ? "~" + p.slice(c.home.length) : p).replace(/\\/g, "/");
let TOOLS; // optional add-ons, outside the package and the project
try {
  TOOLS = toolsDir(c.env, c.home);
} catch (e) {
  if (e.code !== "SEO_SETTINGS") throw e;
  console.error(e.message);
  process.exit(2);
}
let scope = opts.scope || (opts.project ? "project" : null);
if (scope && !["user", "project"].includes(scope)) {
  console.error(`Unknown scope: ${scope}. Use "user" or "project".`);
  process.exit(2);
}
if (opts.mcp && opts.noMcp) {
  console.error("--mcp adds the MCP server and --no-mcp takes it out: give one of them.");
  process.exit(2);
}

let keys = null;
if (opts.agent) {
  keys =
    opts.agent === "all"
      ? AGENTS.map(a => a.key)
      : opts.agent
          .split(",")
          .map(s => s.trim())
          .filter(Boolean);
  const bad = keys.find(k => !agentByKey(k));
  if (bad) {
    console.error(`Unknown agent: ${bad}\nAgent keys: ${AGENTS.map(a => a.key).join(", ")}`);
    process.exit(2);
  }
}

// ---- what this package owns ----
const SRC_SKILL = join(ROOT, "skills", NAME);
// Every .md in commands/ and agents/, converted per agent by extras.mjs.
const mdIn = dir =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter(f => f.endsWith(".md"))
        .sort()
    : [];
const SRC = {
  commands: mdIn(join(ROOT, "commands")).map(f => [f, readFileSync(join(ROOT, "commands", f), "utf8")]),
  subagents: mdIn(join(ROOT, "agents")).map(f => readFileSync(join(ROOT, "agents", f), "utf8")),
};
const ownsSkill = dir => {
  try {
    return /^name:\s*seo-supervisor\s*$/m.test(readFileSync(join(dir, "SKILL.md"), "utf8"));
  } catch {
    return false;
  }
};
// Copied file by file: on Windows, Node 24.12's cpSync garbles a non-ASCII path ("José" becomes "JosÃ©").
const copyDir = (src, dst) => {
  mkdirSync(dst, { recursive: true });
  for (const e of readdirSync(src, { withFileTypes: true }))
    (e.isDirectory() ? copyDir : copyFileSync)(join(src, e.name), join(dst, e.name));
};

// ---- backups: an update, --force or uninstall never loses the owner's own files ----
// An install records a hash of each file it copied. A skill folder that differs from that record or has none
// (someone else's, or an install from before 3.0), and a file --force replaces, go to <settings>/backups/<time>/ first.
let backupDir;
// Files the system drops into any folder are never the owner's edits.
const JUNK = /^(\.DS_Store|Thumbs\.db|desktop\.ini)$/i;
const filesIn = (dir, base = dir) =>
  readdirSync(dir, { withFileTypes: true })
    .filter(e => !JUNK.test(e.name))
    .flatMap(e =>
      e.isDirectory()
        ? filesIn(join(dir, e.name), base)
        : [
            join(dir, e.name)
              .slice(base.length + 1)
              .replace(/\\/g, "/"),
          ],
    );
const hashesOf = dir =>
  Object.fromEntries(filesIn(dir).flatMap(f => (f === RECORD ? [] : [[f, hashOf(readFileSync(join(dir, f)))]])));
/** Why a skill folder needs a backup before it's replaced or removed; "" when it holds only what was installed. */
function changedWhy(dir) {
  if (!ownsSkill(dir)) return "it wasn't SEO Supervisor's";
  const was = readHashes(dir);
  if (!was) return "installed before 3.0, kept in case you changed it";
  const now = hashesOf(dir),
    n = new Set([...Object.keys(was), ...Object.keys(now)]).size,
    same = Object.keys(now).filter(f => was[f] === now[f]).length;
  return n > same ? `${n - same} file(s) differ from what was installed` : "";
}
function backUp(path, why) {
  backupDir ||= join(dirname(TOOLS), "backups", new Date().toISOString().replace(/[:.]/g, "-")); // to the ms: runs never share one
  const at = path.startsWith(c.cwd + sep)
    ? join("project", path.slice(c.cwd.length + 1))
    : path.startsWith(c.home + sep)
      ? path.slice(c.home.length + 1)
      : path.replace(/[:\\/]+/g, "_");
  const to = join(backupDir, at);
  mkdirSync(dirname(to), { recursive: true });
  (statSync(path).isDirectory() ? copyDir : copyFileSync)(path, to);
  console.log(`backup   ${show(path)} → ${show(to)}  (${why})`);
}

// ---- --zip: the skill for claude.ai and the Claude desktop app, which take an uploaded zip ----
// The skill folder sits at the zip's root, named like the skill.
// https://support.claude.com/en/articles/12512198
// https://support.claude.com/en/articles/12512180
// Deflated entries with UTF-8 names, per PKWARE APPNOTE 4.3.
const CRC = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = b => {
  let x = ~0;
  for (const v of b) x = CRC[(x ^ v) & 255] ^ (x >>> 8);
  return ~x >>> 0;
};
function zipFolder(src, root, out) {
  const files = /** @type {string[]} */ (readdirSync(src, { recursive: true }))
    .filter(f => statSync(join(src, f)).isFile())
    .map(f => f.split(sep).join("/"))
    .sort();
  const d = new Date(),
    time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const parts = [],
    dir = [];
  let at = 0;
  for (const f of files) {
    const data = readFileSync(join(src, f)),
      packed = deflateRawSync(data),
      name = Buffer.from(`${root}/${f}`),
      crc = crc32(data);
    // version needed 2.0, flags: UTF-8 names, method 8 (deflate), time, date, CRC-32, sizes, name length
    const common = [
      [20, 2],
      [0x0800, 2],
      [8, 2],
      [time, 2],
      [date, 2],
      [crc, 4],
      [packed.length, 4],
      [data.length, 4],
      [name.length, 2],
    ];
    const head = (sig, extra) => {
      const b = Buffer.alloc(sig === 0x04034b50 ? 30 : 46);
      let o = 0;
      const put = ([v, n]) => {
        n === 2 ? b.writeUInt16LE(v, o) : b.writeUInt32LE(v, o);
        o += n;
      };
      put([sig, 4]);
      extra.forEach(put);
      return b;
    };
    parts.push(head(0x04034b50, [...common, [0, 2]]), name, packed);
    dir.push(head(0x02014b50, [[20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]]), name);
    at += 30 + name.length + packed.length;
  }
  const cd = Buffer.concat(dir),
    end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(at, 16);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, Buffer.concat([...parts, cd, end]));
  return files.length;
}
if (opts.zip) {
  const out = resolve(opts.zip),
    n = zipFolder(SRC_SKILL, NAME, out);
  console.log(`Wrote ${show(out)}: the ${NAME} skill folder, ${n} files.

To use it in Claude on the web (claude.ai) or in the Claude desktop app:
  1. Turn on code execution: Settings → Capabilities → "Code execution and file creation" (or "Create and edit files").
     On a Team or Enterprise plan, an owner may have to allow skills first.
  2. Open Customize → Skills, click +, then Create skill → Upload a skill, and choose ${show(out)}.
  3. Ask: "audit the SEO of https://www.example.com".

Skills uploaded there don't sync with Claude Code or other agents (install those with npx seo-supervisor), and they
don't update themselves: upload a new zip after an update. There, the crawler reaches your site only if your code
execution settings allow network access, it can't reach a site running on your own computer, and the checks that
need Chrome or Edge may not run.`);
  process.exit(0);
}

// ---- uninstall ----
if (opts.uninstall) {
  scope ||= "user";
  const root = scope === "project" ? c.cwd : c.home,
    created = [];
  let removed = 0;
  for (const t of allTargets(scope, c)) {
    const dir = join(t.skills, NAME),
      record = readRecord(dir);
    created.push(...record);
    for (const [what, file] of removeExtras(t, {
      src: SRC,
      created: record,
      root,
      known: readHashes(dir, "extras"),
      backup: backUp,
    })) {
      console.log(
        what === "kept" ? `kept     ${show(file)}  (the guard is out; your own hooks stay)` : `removed  ${show(file)}`,
      );
      removed++;
    }
    for (const [, file] of removeMcpFor(t, { created: record, root })) {
      console.log(`removed  the MCP server from ${show(file)}`);
      removed++;
    }
    if (ownsSkill(dir)) {
      const why = changedWhy(dir);
      if (why) backUp(dir, why);
      rmSync(dir, { recursive: true, force: true });
      console.log(`removed  ${show(dir)}`);
      removed++;
    }
  }
  prune(created, root); // folders the install made, once empty
  console.log(removed ? "\nSEO Supervisor uninstalled." : `\nNothing to remove in the ${scope} scope.`);
  if (existsSync(TOOLS))
    console.log(
      `The optional add-ons (Lighthouse, about 170 MB; sharp for images, about 20 MB; Chrome for Testing) stay in ${show(TOOLS)}, shared by every install. To remove them too, delete that folder: ${TOOLS}`,
    );
  process.exit(0);
}

// ---- questions (only in a real terminal, and only for what flags didn't settle) ----
const interactive = !opts.yes && process.stdin.isTTY && process.stdout.isTTY && !process.env.CI;
const detected = detectAgents(c);
const fallback = detected.length ? detected : ["claude-code"];
try {
  if (interactive) console.log(`\nSEO Supervisor ${version}\n`);
  if (!scope) {
    scope = interactive
      ? await select({
          message: "Install for",
          items: [
            { value: "user", label: "Me, in every project", hint: "each agent's folder in your home directory" },
            { value: "project", label: "This project only", hint: `${show(c.cwd)}, to commit for your team` },
          ],
        })
      : "user";
  }
  if (!keys) {
    if (interactive) {
      const order = [...AGENTS].sort((a, b) => Number(detected.includes(b.key)) - Number(detected.includes(a.key)));
      const where = a => show(targetsFor([a.key], scope, c)[0].skills);
      keys = await multiSelect({
        message: "Which agents?",
        items: order.map(a => ({
          value: a.key,
          label: a.name.padEnd(36),
          hint: `${detected.includes(a.key) ? "found · " : ""}${where(a)}`,
        })),
        selected: opts.agents ? [...fallback, "other"] : fallback,
      });
    } else keys = opts.agents ? [...fallback, "other"] : fallback;
  } else if (opts.agents && !keys.includes("other")) keys.push("other");
  // A Lighthouse already on this computer is used as it is, so the download is offered only without one.
  const haveLighthouse =
    opts.lighthouse === undefined && interactive && findLighthouse(c.env, c.home, process.platform, c.cwd);
  if (haveLighthouse)
    console.log(`Lighthouse is already on this computer (${show(haveLighthouse)}); the crawler will use it.`);
  else if (opts.lighthouse === undefined && interactive) {
    opts.lighthouse = await select({
      message: `Add Lighthouse for speed and quality scores? It's optional, about 170 MB, installed in ${show(TOOLS)} (not your project).`,
      items: [
        { value: false, label: "No" },
        { value: true, label: "Yes, install it" },
      ],
    });
  }
} catch (e) {
  if (e.code === "CANCELLED") {
    console.log("\nCancelled. Nothing was installed.");
    process.exit(130);
  }
  throw e;
}

// ---- install ----
let problems = 0;
const names = [];
if (interactive) console.log("");
const root = scope === "project" ? c.cwd : c.home;
for (const t of targetsFor(keys, scope, c)) {
  const dir = join(t.skills, NAME);
  if (existsSync(dir) && !ownsSkill(dir) && !opts.force) {
    console.error(`skipped  ${show(dir)}: it exists and isn't SEO Supervisor (use --force to replace it)`);
    problems++;
    continue; // its commands and hooks would point at a skill that isn't SEO Supervisor's
  }
  const created = readRecord(dir); // keeps what an earlier install made on the uninstall list
  const known = readHashes(dir, "extras"),
    wrote = {};
  const why = existsSync(dir) && changedWhy(dir);
  if (why) backUp(dir, why);
  rmSync(dir, { recursive: true, force: true });
  mkdirs(t.skills, created, root);
  copyDir(SRC_SKILL, dir);
  const hashes = hashesOf(dir);
  console.log(`skill    ${show(dir)}  (${t.agents.join(", ")})`);
  names.push(...t.agents);
  const r = installExtras(t, {
    src: SRC,
    guard: !opts.noGuard,
    force: opts.force,
    scope,
    root,
    created,
    show,
    backup: backUp,
    known,
    wrote,
  });
  for (const line of r.lines) console.log(line);
  for (const p of r.problems) {
    console.error(`skipped  ${p}`);
    problems++;
  }
  const mode = opts.noMcp ? "remove" : opts.mcp ? "add" : "update";
  const m = installMcp(t, { mode, entry: mcpEntry(version), created, root, show });
  for (const line of m.lines) console.log(line);
  for (const n of m.notes) console.log(`note     ${n}`);
  prune(created, root); // a folder emptied by --no-guard
  writeRecord(dir, created, hashes, wrote);
}

// ---- optional add-ons in TOOLS: a failure never fails the install, since the skill works without them ----
// error is null on success, else the reason. capture also returns npm's stdout, still printing it.
function npm(args, capture = false) {
  const bin = c.env.SEO_SUPERVISOR_NPM || "npm",
    o = /** @type {import("node:child_process").SpawnSyncOptionsWithStringEncoding} */ ({
      stdio: capture ? ["inherit", "pipe", "inherit"] : "inherit",
      encoding: "utf8",
    });
  // A .js bin runs with this Node. On Windows npm is npm.cmd, which only starts through a shell. Only parts with spaces
  // are quoted: cmd gives a quoted batch name found on PATH the wrong %~dp0, and npm.cmd then can't find npm.
  const r = /\.[cm]?js$/i.test(bin)
    ? spawnSync(process.execPath, [bin, ...args], o)
    : process.platform === "win32"
      ? spawnSync([bin, ...args].map(a => (/\s/.test(a) ? `"${a}"` : a)).join(" "), { ...o, shell: true })
      : spawnSync(bin, args, o);
  if (capture && r.stdout) process.stdout.write(r.stdout);
  return {
    error: r.status === 0 ? null : r.error ? r.error.message : `npm exited with code ${r.status}`,
    stdout: r.stdout || "",
  };
}
// Returns null on success, else the reason.
const npmInstall = spec => npm(["install", "--prefix", TOOLS, spec, "--no-audit", "--no-fund"]).error;
if (opts.lighthouse) {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 19))
    console.error(
      `\nLighthouse wasn't installed: Lighthouse 13 needs Node 22.19 or later, this is ${process.versions.node}. The skill works without it.`,
    );
  else {
    console.log(`\nInstalling Lighthouse into ${show(TOOLS)} (about 170 MB, usually a minute or two)...`);
    const err = npmInstall("lighthouse@13");
    if (!err) console.log(`lighthouse ${show(TOOLS)}  (the crawler runs it with --outside --lighthouse)`);
    else
      console.error(
        `Lighthouse wasn't installed (${err}). The skill works without it; try again later with npx seo-supervisor --with-lighthouse, or npm i -g lighthouse.`,
      );
  }
}
// sharp is never prompted for: fix mode offers it when an audit finds heavy images. Each 0.x minor of sharp is a
// breaking release, so 0.35 is pinned. It's about 1 MB plus an 18–20 MB prebuilt libvips.
if (opts.imageTools) {
  console.log(`\nInstalling sharp, the image add-on, into ${show(TOOLS)} (about 20 MB)...`);
  const err = npmInstall("sharp@0.35");
  if (!err) console.log(`sharp    ${show(TOOLS)}  (scripts/images.mjs converts images with it, only after your yes)`);
  else
    console.error(
      `sharp wasn't installed (${err}). The skill works without it; try again later with npx seo-supervisor --with-image-tools.`,
    );
}
// Chrome for Testing for containers and CI without Chrome or Edge, from the Chrome team's @puppeteer/browsers run with
// npm exec, never as a dependency. It prints "chrome@<build> <executable>"; settings-dir.mjs reads the saved path.
// --install-deps adds Chrome's system libraries; it needs root and works on Debian and Ubuntu.
// https://pptr.dev/browsers-api
if (opts.browser) {
  console.log(`\nInstalling Chrome for Testing into ${show(join(TOOLS, "browsers"))}...`);
  const deps = process.platform === "linux" && process.getuid?.() === 0 ? ["--install-deps"] : [];
  const r = npm(
    [
      "exec",
      "--yes",
      "--",
      "@puppeteer/browsers@3",
      "install",
      "chrome@stable",
      "--path",
      join(TOOLS, "browsers"),
      ...deps,
    ],
    true,
  );
  const exe = r.stdout.match(/^chrome@\S+ (.+?)\s*$/m)?.[1];
  if (!r.error && exe) {
    mkdirSync(TOOLS, { recursive: true });
    writeFileSync(browserFile(c.env, c.home), exe + "\n");
    console.log(`chrome   ${exe}  (Chrome for Testing; the scripts also use it when CHROME_PATH points to it)`);
  } else
    console.error(
      `The browser wasn't installed (${r.error || "npm didn't say where it went"}). The skill works without it: the checks that need Chrome or Edge are listed under Limits. ${deps.length || process.platform !== "linux" ? "" : "On Linux, Chrome also needs system libraries: run this as root on Debian or Ubuntu, or install them with your package manager. "}Try again later with npx seo-supervisor --with-browser.`,
    );
}

const usesClaude = keys.includes("claude-code");
console.log(`\nSEO Supervisor ${version} installed for ${names.join(", ") || "nothing"}.`);
console.log(
  usesClaude
    ? `In Claude Code run /seo-audit (or /seo-setup for a site with no SEO yet).${names.length > 1 ? ' In the other agents, ask: "audit the SEO of this site".' : ""}`
    : `Open your agent and ask: "audit the SEO of this site".`,
);
if (!opts.mcp && !opts.noMcp)
  console.log(
    "To use it in a chat app: Claude Desktop takes the .mcpb from the GitHub release; Cursor's chat, the Codex app and the rest, npx seo-supervisor --mcp. See https://github.com/m-zaman-khan/seo-supervisor#claude-desktop-and-other-ai-apps-mcp",
  );
// Codex runs a new or changed hook only once it's trusted in /hooks. https://learn.chatgpt.com/docs/hooks
if (!opts.noGuard && keys.some(k => agentByKey(k).key === "codex"))
  console.log("Codex runs the guard hook once you trust it: type /hooks in Codex.");
// Cline plugins run only in its SDK, CLI and Kanban. https://docs.cline.bot/customization/plugins
if (!opts.noGuard && keys.some(k => agentByKey(k).key === "cline"))
  console.log(
    "Cline runs the guard in its CLI, SDK and Kanban only, not yet in the VS Code or JetBrains extension (they don't run plugins), so there the guard is off.",
  );
process.exit(problems ? 1 : 0);
