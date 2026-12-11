// Talks to mcp/server.mjs the way an MCP app does: raw JSON-RPC lines, or the official client in one era.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { ROOT, tmp } from "./helpers.mjs";

export const SERVER = join(ROOT, "mcp", "server.mjs");
// The MCP tests need mcp/'s own packages; CI installs them with npm ci --prefix mcp.
export const MCP_READY = existsSync(join(ROOT, "mcp", "node_modules", "@modelcontextprotocol", "server"));
export const SKIP = MCP_READY ? false : "mcp/ packages not installed: run npm ci --prefix mcp";

/** A home with nothing in it, so a test sees every file the server writes. */
export function emptyHome() {
  const home = tmp("seo-supervisor-mcp-home-");
  return {
    home,
    env: { HOME: home, USERPROFILE: home, SEO_SUPERVISOR_HOME: join(home, ".seo-supervisor") },
  };
}

export function startServer(args = [], env = {}) {
  const child = spawn(process.execPath, [SERVER, ...args], {
    env: { ...process.env, ...env },
    stdio: ["pipe", "pipe", "pipe"],
  });
  const lines = [],
    stderr = [],
    waiting = new Map();
  let buf = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", d => {
    buf += d;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      lines.push(line);
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      waiting.get(msg.id)?.(msg);
      waiting.delete(msg.id);
    }
  });
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", d => stderr.push(d));
  const exited = new Promise(r => child.on("exit", code => r(code)));
  return {
    lines,
    stderr,
    send: msg => child.stdin.write(JSON.stringify(msg) + "\n"),
    next: (id, ms = 10000) =>
      new Promise((res, rej) => {
        const t = setTimeout(() => rej(new Error(`no answer to ${id} in ${ms} ms: ${stderr.join("")}`)), ms);
        waiting.set(id, m => (clearTimeout(t), res(m)));
      }),
    close: async () => {
      child.stdin.end();
      const t = setTimeout(() => child.kill(), 5000);
      const code = await exited;
      clearTimeout(t);
      return code;
    },
  };
}

/** The official client, legacy (initialize) or modern (server/discover, 2026-07-28). */
export async function connectClient(era, args = [], env = {}, cwd = undefined) {
  const req = createRequire(join(ROOT, "mcp", "package.json"));
  const { Client } = req("@modelcontextprotocol/client");
  const { StdioClientTransport } = req("@modelcontextprotocol/client/stdio");
  const client = new Client(
    { name: "seo-supervisor-test", version: "1.0.0" },
    { versionNegotiation: { mode: era === "modern" ? { pin: "2026-07-28" } : "legacy" } },
  );
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [SERVER, ...args],
      env: { ...process.env, ...env },
      cwd,
      stderr: "pipe",
    }),
  );
  return client;
}

export const initialize = (id, protocolVersion = "2025-11-25") => ({
  jsonrpc: "2.0",
  id,
  method: "initialize",
  params: { protocolVersion, capabilities: {}, clientInfo: { name: "seo-supervisor-test", version: "1.0.0" } },
});

export const discover = id => ({
  jsonrpc: "2.0",
  id,
  method: "server/discover",
  params: {
    _meta: {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {},
      "io.modelcontextprotocol/clientInfo": { name: "seo-supervisor-test", version: "1.0.0" },
    },
  },
});
