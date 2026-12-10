import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, node, tmp } from "./helpers.mjs";

const BIN = join(ROOT, "bin", "seo-supervisor.mjs");
const COMMANDS = [
  "seo-audit",
  "seo-fix",
  "seo-review",
  "seo-launch",
  "seo-setup",
  "seo-brief",
  "seo-rewrite",
  "seo-grow",
  "seo-watch",
  "seo-write",
  "seo-connect",
];
const withHome = home => {
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  for (const k of ["CLAUDE_CONFIG_DIR", "CODEX_HOME", "XDG_CONFIG_HOME", "APPDATA", "GROK_HOME"]) delete env[k];
  return { env };
};

test("npx seo-supervisor installs, updates and uninstalls cleanly", async () => {
  const home = tmp();
  const skill = join(home, ".claude", "skills", "seo-supervisor");

  await node([BIN], withHome(home));
  assert.ok(existsSync(join(skill, "SKILL.md")));
  assert.ok(existsSync(join(skill, "scripts", "seo-crawl.mjs")));
  assert.ok(existsSync(join(skill, "scripts", "fonts", "geist.woff2")));
  assert.ok(existsSync(join(skill, "rewrite.md")), "rewrite mode's instructions");
  for (const c of COMMANDS) assert.ok(existsSync(join(home, ".claude", "commands", `${c}.md`)), `/${c}`);

  await node([BIN], withHome(home)); // running it again updates in place

  await node([BIN, "--uninstall"], withHome(home));
  assert.ok(!existsSync(skill));
  for (const c of COMMANDS) assert.ok(!existsSync(join(home, ".claude", "commands", `${c}.md`)));
});

test("--project installs into ./.claude, and the old --agents flag adds the shared .agents folder in the same scope", async () => {
  const home = tmp(),
    project = tmp();
  await node([BIN, "--project", "--agents"], { ...withHome(home), cwd: project });
  assert.ok(existsSync(join(project, ".claude", "skills", "seo-supervisor", "SKILL.md")));
  assert.ok(existsSync(join(project, ".claude", "commands", "seo-audit.md")));
  assert.ok(existsSync(join(project, ".agents", "skills", "seo-supervisor", "SKILL.md")));
  assert.ok(!existsSync(join(home, ".claude")), "--project leaves ~/.claude alone");
});

test("it never overwrites someone else's command or skill without --force", async () => {
  const home = tmp();
  const commands = join(home, ".claude", "commands");
  mkdirSync(commands, { recursive: true });
  writeFileSync(join(commands, "seo-audit.md"), "my own audit command\n");

  await assert.rejects(node([BIN], withHome(home)), "exits non-zero when it skips something");
  assert.equal(readFileSync(join(commands, "seo-audit.md"), "utf8"), "my own audit command\n");
  assert.ok(existsSync(join(commands, "seo-fix.md")), "the other commands still install");

  await node([BIN, "--uninstall"], withHome(home));
  assert.equal(
    readFileSync(join(commands, "seo-audit.md"), "utf8"),
    "my own audit command\n",
    "uninstall leaves it alone too",
  );

  await node([BIN, "--force"], withHome(home));
  assert.match(readFileSync(join(commands, "seo-audit.md"), "utf8"), /seo-supervisor/);
});

test("unknown options fail with the usage text", async () => {
  await assert.rejects(node([BIN, "--nope"]), err => /Usage: npx seo-supervisor/.test(err.stderr));
});

test("an update, --force or uninstall backs up the owner's own changes first, and leaves an unchanged install alone", async () => {
  const home = tmp(),
    env = withHome(home);
  const skill = join(home, ".claude", "skills", "seo-supervisor"),
    backups = join(home, ".seo-supervisor", "backups");
  const saved = () => (existsSync(backups) ? readdirSync(backups) : []);
  await node([BIN], env);
  const again = await node([BIN], env);
  assert.deepEqual(saved(), [], "an unchanged install needs no backup");
  assert.doesNotMatch(again.stdout, /^backup/m);

  writeFileSync(join(skill, "rules", "content.md"), "my own rule\n");
  const update = await node([BIN], env);
  assert.match(
    update.stdout,
    /^backup .*\.claude\/skills\/seo-supervisor .*\(1 file\(s\) differ from what was installed\)/m,
  );
  const [first] = saved();
  const kept = join(backups, first, ".claude", "skills", "seo-supervisor", "rules", "content.md");
  assert.equal(readFileSync(kept, "utf8"), "my own rule\n");
  assert.notEqual(
    readFileSync(join(skill, "rules", "content.md"), "utf8"),
    "my own rule\n",
    "the update itself went in",
  );

  const commands = join(home, ".claude", "commands");
  writeFileSync(join(commands, "seo-audit.md"), "my own audit command\n");
  writeFileSync(join(skill, "notes.md"), "mine\n");
  await new Promise(ok => setTimeout(ok, 1100)); // a new second, so a new backup folder
  const forced = await node([BIN, "--force"], env);
  assert.match(forced.stdout, /^backup .*commands\/seo-audit\.md .*\(it wasn't SEO Supervisor's\)/m);
  assert.match(forced.stdout, /^backup .*seo-supervisor .*\(1 file\(s\) differ/m, "a file added by the owner");

  writeFileSync(join(skill, "SKILL.md"), readFileSync(join(skill, "SKILL.md"), "utf8") + "\nmy note\n");
  await new Promise(ok => setTimeout(ok, 1100));
  const gone = await node([BIN, "--uninstall"], env);
  assert.match(gone.stdout, /^backup .*seo-supervisor/m);
  assert.ok(!existsSync(skill));
  assert.equal(saved().length, 3, "one backup folder per run that changed something");
});

test("Windows line endings and system files aren't changes; an edited command of ours is backed up first", async () => {
  const home = tmp(),
    env = withHome(home);
  const skill = join(home, ".claude", "skills", "seo-supervisor"),
    backups = join(home, ".seo-supervisor", "backups");
  const saved = () => (existsSync(backups) ? readdirSync(backups) : []);
  await node([BIN], env);
  const md = join(skill, "SKILL.md");
  writeFileSync(md, readFileSync(md, "utf8").replace(/\r?\n/g, "\r\n")); // a checkout with core.autocrlf
  writeFileSync(join(skill, ".DS_Store"), "x");
  writeFileSync(join(skill, "rules", "Thumbs.db"), "x");
  assert.doesNotMatch((await node([BIN], env)).stdout, /^backup/m);
  assert.deepEqual(saved(), []);

  const audit = join(home, ".claude", "commands", "seo-audit.md");
  writeFileSync(audit, readFileSync(audit, "utf8") + "\nAlways crawl staging first.\n");
  const update = await node([BIN], env);
  assert.match(update.stdout, /^backup .*commands\/seo-audit\.md .*\(you changed it since it was installed\)/m);
  const [run] = saved();
  assert.match(readFileSync(join(backups, run, ".claude", "commands", "seo-audit.md"), "utf8"), /crawl staging first/);
  assert.doesNotMatch(readFileSync(audit, "utf8"), /crawl staging first/, "the update itself went in");
  assert.match(run, /T\d\d-\d\d-\d\d-\d{3}Z$/, "named to the millisecond");
});

test("npx seo-supervisor update: a newer version from npm runs by its exact number; else this copy updates in place", async () => {
  const { createServer } = await import("node:http");
  const { version } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  let latest = "99.0.0";
  const npm = createServer((req, res) =>
    req.url === "/seo-supervisor/latest"
      ? res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ version: latest }))
      : res.writeHead(404).end(),
  );
  await new Promise(ok => npm.listen(0, "127.0.0.1", ok));
  // A stand-in npx first on PATH, which only says what it was asked to run.
  const bin = tmp();
  writeFileSync(join(bin, "npx"), '#!/bin/sh\necho "NPX $*"\n', { mode: 0o755 });
  writeFileSync(join(bin, "npx.cmd"), "@echo NPX %*\r\n");
  const run = async (home, registry) => {
    const { env } = withHome(home);
    env.PATH = `${bin}${process.platform === "win32" ? ";" : ":"}${env.PATH ?? env.Path ?? ""}`;
    delete env.Path;
    env.SEO_SUPERVISOR_REGISTRY = registry;
    return (await node([BIN, "update", "--agent", "claude-code"], { env })).stdout;
  };
  try {
    const home = tmp(),
      registry = `http://127.0.0.1:${npm.address().port}`;
    const newer = await run(home, registry);
    assert.match(newer, /SEO Supervisor 99\.0\.0 is out \(this copy is [\d.]+\)\. Running it to update\./);
    assert.match(newer, /NPX --yes seo-supervisor@99\.0\.0 --agent claude-code/);
    assert.ok(!existsSync(join(home, ".claude", "skills", "seo-supervisor")), "the newer one installs, not this copy");

    latest = version;
    const same = await run(home, registry);
    assert.match(same, /This is the newest version/);
    assert.ok(existsSync(join(home, ".claude", "skills", "seo-supervisor", "SKILL.md")), "installed from this copy");

    const away = await run(tmp(), "http://127.0.0.1:1");
    assert.match(away, /Couldn't reach npm to check for a newer version/);
  } finally {
    npm.close();
  }
});
