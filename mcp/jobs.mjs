// @ts-check
// Background jobs: a tool call returns an id at once (Codex stops a call at 60 s, Claude at 240 s) and the steps run
// here, one after another, each with its own output so nothing they print reaches the protocol's stdout.
import { randomUUID } from "node:crypto";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { lastSaid } from "./run.mjs";
import { startNode } from "./start-node.mjs";

/** soft: a failure becomes a note and the job goes on; label: the step's name in status and notes.
 * @typedef {{ script: string, args: string[], soft?: boolean, label?: string }} Step */
/** @typedef {{ id: string, kind: string, state: "running" | "done" | "failed" | "cancelled" | "stopped", pid: number,
 *   childPid?: number, startedAt: string, endedAt?: string, step: number, steps: number, reason?: string, data?: any,
 *   labels?: string[], notes?: string[] }} JobState */

/** @type {Map<string, { child: import("node:child_process").ChildProcess | null, cancelled: boolean }>} */
const live = new Map();
const jobsDir = folder => join(folder, "mcp-jobs");
const now = () => new Date().toISOString();

/** @param {string} folder @param {JobState} state */
function save(folder, state) {
  const file = join(jobsDir(folder), `${state.id}.json`);
  writeFileSync(file + ".tmp", JSON.stringify(state, null, 2));
  renameSync(file + ".tmp", file); // never a half-written state for a status call to read
}

const alive = pid => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e?.code === "EPERM";
  }
};

const sizeOf = file => (existsSync(file) ? statSync(file).size : 0);
// What a step wrote to a log the job's steps share: the part after where it began.
const after = (file, at) => (existsSync(file) ? readFileSync(file).subarray(at).toString("utf8") : "");

/** @param {Step} step @param {string} folder @param {string} base @param {{ child: any }} entry
 * @param {(pid: number) => void} started @returns {Promise<number>} */
function runStep(step, folder, base, entry, started) {
  return new Promise(resolve => {
    const out = openSync(base + ".log", "a"),
      err = openSync(base + ".err", "a");
    const child = startNode(step.script, step.args, { cwd: folder, stdio: ["ignore", out, err] });
    entry.child = child;
    if (child.pid) started(child.pid);
    let over = false;
    const done = code => {
      if (over) return; // a step that can't start gives "error" and then "close"
      over = true;
      closeSync(out);
      closeSync(err);
      entry.child = null;
      resolve(code ?? 1);
    };
    child.on("error", e => {
      try {
        writeFileSync(base + ".err", `${e.message}\n`, { flag: "a" });
      } catch {}
      done(1);
    });
    child.on("close", done);
  });
}

/**
 * Starts steps in the background. @param {{ kind: string, steps: Step[], folder: string, data?: any }} job
 * @returns {{ id: string }}
 */
export function startJob({ kind, steps, folder, data }) {
  const id = randomUUID().slice(0, 8);
  mkdirSync(jobsDir(folder), { recursive: true });
  /** @type {JobState} */
  let state = {
    id,
    kind,
    state: "running",
    pid: process.pid,
    startedAt: now(),
    step: 0,
    steps: steps.length,
    data,
    ...(steps.some(s => s.label) ? { labels: steps.map(s => s.label || "") } : {}),
  };
  save(folder, state);
  const entry = { child: null, cancelled: false };
  live.set(id, entry);
  const base = join(jobsDir(folder), id);
  // A state file that can't be written (a folder deleted, a virus scanner holding it) must never crash the server.
  const keep = () => {
    try {
      save(folder, state);
    } catch {}
  };
  const finish = (end, reason) => {
    state = { ...state, state: end, endedAt: now(), ...(reason ? { reason } : {}) };
    keep();
    live.delete(id);
  };
  (async () => {
    for (let i = 0; i < steps.length; i++) {
      if (entry.cancelled) break;
      state = { ...state, step: i };
      keep();
      const from = [sizeOf(base + ".err"), sizeOf(base + ".log")];
      // The step's own pid: if the app closes, the step may still run, and status must say so.
      const code = await runStep(steps[i], folder, base, entry, pid => ((state = { ...state, childPid: pid }), keep()));
      if (entry.cancelled) break;
      if (code === 0) continue;
      const why = lastSaid(after(base + ".err", from[0])) || lastSaid(after(base + ".log", from[1]));
      if (!steps[i].soft) return finish("failed", why || `step ${i + 1} failed`);
      const name = steps[i].label || `Step ${i + 1}`;
      state = { ...state, notes: [...(state.notes || []), `${name} didn't answer${why ? `: ${why}` : "."}`] };
    }
    finish(entry.cancelled ? "cancelled" : "done");
  })().catch(e => finish("failed", e?.message || String(e)));
  return { id };
}

/** @param {string} id @param {string} folder @returns {JobState} */
export function jobState(id, folder) {
  const file = join(jobsDir(folder), `${id}.json`);
  if (!/^[\w-]{1,40}$/.test(id) || !existsSync(file))
    throw new Error(`No audit with id ${id} in ${folder}. Call seo_results with action "list" to see recent audits.`);
  const s = /** @type {JobState} */ (JSON.parse(readFileSync(file, "utf8")));
  if (s.state === "running" && !live.has(id) && !alive(s.pid)) {
    // The app closed, but its step may still be running: then a second audit would write the same folder.
    if (s.childPid && alive(s.childPid)) return { ...s, reason: "Still running from before the app closed." };
    return { ...s, state: "stopped", reason: "It stopped when the app closed. Start it again." };
  }
  return s;
}

/** @param {string} id @param {string} folder */
export function cancelJob(id, folder) {
  const entry = live.get(id);
  const s = jobState(id, folder);
  if (s.state !== "running") return false;
  if (!entry) {
    // A step left from before the app closed: stop it, and the job with it.
    if (!s.childPid) return false;
    try {
      process.kill(s.childPid);
    } catch {}
    save(folder, { ...s, state: "cancelled", endedAt: now(), reason: "Cancelled." });
    return true;
  }
  entry.cancelled = true;
  entry.child?.kill();
  return true;
}

/** @param {string} folder @returns {JobState[]} newest first */
export function listJobs(folder) {
  if (!existsSync(jobsDir(folder))) return [];
  return readdirSync(jobsDir(folder))
    .filter(f => f.endsWith(".json"))
    .map(f => jobState(f.slice(0, -5), folder))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/** @param {string} folder @param {string} [kind] */
export function runningJob(folder, kind) {
  return listJobs(folder).find(s => s.state === "running" && (!kind || s.kind === kind))?.id ?? null;
}
