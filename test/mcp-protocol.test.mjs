import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { SKIP, startServer, connectClient, emptyHome, initialize, discover } from "./mcp-client.mjs";

const initialized = { jsonrpc: "2.0", method: "notifications/initialized" };

test("legacy initialize 2025-11-25 is answered with 2025-11-25 and tools/list works", { skip: SKIP }, async () => {
  const s = startServer();
  s.send(initialize(1));
  const init = await s.next(1);
  assert.equal(init.result.protocolVersion, "2025-11-25");
  assert.equal(init.result.serverInfo.name, "seo-supervisor");
  assert.match(init.result.instructions, /SEO/);
  assert.match(init.result.instructions, /ask whether they want the full audit too/);
  assert.match(init.result.instructions, /choices to click/);
  s.send(initialized);
  s.send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.ok(Array.isArray((await s.next(2)).result.tools));
  await s.close();
});

test("legacy initialize 2025-06-18 (Codex's fallback) is answered with 2025-06-18", { skip: SKIP }, async () => {
  const s = startServer();
  s.send(initialize(1, "2025-06-18"));
  assert.equal((await s.next(1)).result.protocolVersion, "2025-06-18");
  await s.close();
});

test("modern client (official client, 2026-07-28) lists tools", { skip: SKIP }, async () => {
  const client = await connectClient("modern");
  const { tools } = await client.listTools();
  assert.ok(Array.isArray(tools));
  await client.close();
});

test("legacy client (official client, initialize) lists tools", { skip: SKIP }, async () => {
  const client = await connectClient("legacy");
  assert.ok(Array.isArray((await client.listTools()).tools));
  await client.close();
});

test("initialize after server/discover on the same connection is served (Copilot CLI)", { skip: SKIP }, async () => {
  const s = startServer();
  s.send(discover(1));
  await s.next(1);
  s.send(initialize(2));
  const init = await s.next(2);
  assert.equal(init.result?.protocolVersion, "2025-11-25", JSON.stringify(init));
  await s.close();
});

test("an unknown method gets a JSON-RPC error and the server keeps answering", { skip: SKIP }, async () => {
  const s = startServer();
  s.send(initialize(1));
  await s.next(1);
  s.send(initialized);
  s.send({ jsonrpc: "2.0", id: 2, method: "foo/bar" });
  assert.ok((await s.next(2)).error, "foo/bar must get an error");
  s.send({ jsonrpc: "2.0", id: 3, method: "ping" });
  assert.deepEqual((await s.next(3)).result, {});
  await s.close();
});

test("nothing is written at start-up or by a probe", { skip: SKIP }, async () => {
  const { home, env } = emptyHome();
  const s = startServer([], env);
  s.send(discover(1));
  await s.next(1);
  await s.close();
  assert.deepEqual(readdirSync(home), []);
});

test("stdout carries only JSON-RPC lines", { skip: SKIP }, async () => {
  const s = startServer();
  s.send(initialize(1));
  await s.next(1);
  s.send(initialized);
  s.send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  await s.next(2);
  await s.close();
  assert.ok(s.lines.length >= 2);
  for (const line of s.lines) assert.equal(JSON.parse(line).jsonrpc, "2.0", line);
});

test("nodeProblem names the version, Node 22 and the built-in Node switch", { skip: SKIP }, async () => {
  const { nodeProblem } = await import("../mcp/node-check.mjs");
  const text = nodeProblem("20.11.0");
  assert.match(text, /20\.11\.0/);
  assert.match(text, /Node(\.js)? 22/);
  assert.match(text, /Use built-in Node\.js for MCP/);
  assert.equal(nodeProblem("22.0.0"), null);
  assert.equal(nodeProblem("26.1.0"), null);
});
