#!/usr/bin/env node
// @ts-check
// SEO Supervisor's MCP server over stdio. Both MCP eras: initialize (2025-11-25, 2025-06-18) and server/discover
// (2026-07-28), chosen per connection by the official library. stdout carries protocol messages only.
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createServer } from "./create-server.mjs";

const readOnly = process.argv.includes("--read-only");
serveStdio(() => createServer({ readOnly }), {
  legacy: "serve",
  onerror: e => process.stderr.write(`seo-supervisor-mcp: ${e?.message || e}\n`),
});
