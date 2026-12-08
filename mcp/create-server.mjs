// @ts-check
// One McpServer per connection; serveStdio calls this once per era it serves, and for Claude Desktop's probe-only copy,
// so nothing here may touch a file, a port or a process.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { McpServer } from "@modelcontextprotocol/server";
import { INSTRUCTIONS } from "./instructions.mjs";
import { nodeProblem } from "./node-check.mjs";
import { registerTools } from "./tools/index.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const VERSION = JSON.parse(readFileSync(join(HERE, "package.json"), "utf8")).version;

/** The skill's scripts: the repo's own when run from a checkout, else the copy packed beside the server. */
export function scriptsDir() {
  const repo = join(HERE, "..", "skills", "seo-supervisor", "scripts");
  return existsSync(join(repo, "seo-crawl.mjs")) ? repo : join(HERE, "skills", "seo-supervisor", "scripts");
}

/** @param {{ readOnly?: boolean }} [opts] */
export function createServer({ readOnly = false } = {}) {
  const server = new McpServer(
    { name: "seo-supervisor", version: VERSION },
    { capabilities: { tools: {} }, instructions: INSTRUCTIONS },
  );
  registerTools(server, { scripts: scriptsDir(), readOnly, problem: nodeProblem() });
  return server;
}
