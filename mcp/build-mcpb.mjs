#!/usr/bin/env node
// @ts-check
// Builds dist/seo-supervisor-<version>.mcpb, the Claude Desktop extension: the server, its packages (npm ci), the
// skill, and the manifest, packed with Anthropic's mcpb CLI (a pinned dev dependency, never shipped). Release time only.
import { execFileSync, execSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { copySkill } from "./copy-skill.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const { version } = JSON.parse(readFileSync(join(HERE, "package.json"), "utf8"));
const MCPB = join(HERE, "node_modules", "@anthropic-ai", "mcpb", "dist", "cli", "cli.js");
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: "inherit" });
// npm is npm.cmd on Windows, which starts only through a shell; one plain command line needs no quoting.
const npmCi = cwd => execSync("npm ci --omit=dev --ignore-scripts --no-audit --no-fund", { cwd, stdio: "inherit" });

const stage = join(tmpdir(), `seo-supervisor-mcpb-${process.pid}`);
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
try {
  for (const f of readdirSync(HERE).filter(f => f.endsWith(".mjs") && !/^(build-mcpb|copy-skill)\.mjs$/.test(f)))
    copyFileSync(join(HERE, f), join(stage, f));
  for (const f of ["package.json", "package-lock.json", "manifest.json"]) copyFileSync(join(HERE, f), join(stage, f));
  cpSync(join(HERE, "tools"), join(stage, "tools"), { recursive: true });
  copyFileSync(join(HERE, "icon.png"), join(stage, "icon.png"));
  copySkill(stage);
  npmCi(stage);
  run(process.execPath, [MCPB, "validate", join(stage, "manifest.json")], stage);
  const out = join(HERE, "..", "dist", `seo-supervisor-${version}.mcpb`);
  mkdirSync(dirname(out), { recursive: true });
  run(process.execPath, [MCPB, "pack", stage, out], stage);
  console.log(`build-mcpb: ${out}`);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
