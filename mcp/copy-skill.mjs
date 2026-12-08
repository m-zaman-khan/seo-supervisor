#!/usr/bin/env node
// @ts-check
// Copies the skill (scripts, rules, data) beside the server, so the npm package and the Claude Desktop extension carry
// the scripts of their own version. Runs before npm pack (prepack) and in build-mcpb.mjs.
import { cpSync, existsSync, rmSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SKIP = new Set(["node_modules", ".git"]);

/** @param {string} [dest] the folder to hold skills/seo-supervisor (default: beside this file) */
export function copySkill(dest = HERE) {
  const from = join(HERE, "..", "skills", "seo-supervisor"),
    to = join(dest, "skills", "seo-supervisor");
  if (!existsSync(join(from, "scripts", "seo-crawl.mjs"))) throw new Error(`copy-skill: no skill at ${from}`);
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true, filter: src => !SKIP.has(basename(src)) });
  return to;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) console.log(`copy-skill: ${copySkill()}`);
