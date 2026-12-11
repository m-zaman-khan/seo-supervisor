// @ts-check
// Starts one of the skill's scripts: its own process, or a thread inside Claude Desktop, whose built-in Node (Electron)
// refuses to start a second Node.
import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { writeSync } from "node:fs";
import { finished } from "node:stream/promises";
import { SHARE_ENV, Worker } from "node:worker_threads";

/** @typedef {["ignore", number | "pipe", number | "pipe"]} Stdio */

/** @param {string} script @param {string[]} args @param {{ cwd?: string, stdio: Stdio }} opts @returns {any} */
export function startNode(script, args, { cwd, stdio }) {
  if (process.versions.electron) return startThread(script, args, stdio);
  return spawn(process.execPath, [script, ...args], { cwd, stdio, windowsHide: true });
}

/**
 * A thread that answers like a child process: stdout, stderr, kill(), "error" and "close". It shares the server's
 * working folder, so a script's file arguments must be full paths.
 * @param {string} script @param {string[]} args @param {Stdio} stdio
 */
export function startThread(script, args, stdio) {
  const w = new Worker(script, { argv: args, env: SHARE_ENV, stdout: true, stderr: true });
  const child = Object.assign(new EventEmitter(), { stdout: w.stdout, stderr: w.stderr, kill: () => w.terminate() });
  for (const [to, from] of /** @type {const} */ ([
    [stdio[1], w.stdout],
    [stdio[2], w.stderr],
  ]))
    if (typeof to === "number") from.on("data", d => writeSync(to, d));
  let crash;
  w.on("error", e => (crash = e));
  w.on("exit", async code => {
    await Promise.allSettled([finished(w.stdout), finished(w.stderr)]); // its last words first
    if (crash) child.emit("error", new Error(crash.stack || String(crash)));
    child.emit("close", code);
  });
  return child;
}
