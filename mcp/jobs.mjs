// @ts-check
// Background jobs: a tool call returns an id at once (Codex stops a call at 60 s, Claude at 240 s) and the steps run
// here, one after another, each a separate node process so nothing they print reaches the protocol's stdout.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

/** @typedef {{ script: string, args: string[] }} Step */
/** @typedef {{ id: string, kind: string, state: "running" | "done" | "failed" | "cancelled" | "stopped", pid: number,
 *   startedAt: string, endedAt?: string, step: number, steps: number, reason?: string, data?: any }} JobState */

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

const lastLine = file => {
  if (!existsSync(file)) return "";
  const lines = readFileSync(file, "utf8")
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  return lines.at(-1) || "";
};

/** @param {Step} step @param {string} folder @param {string} base @param {{ child: any }} entry @returns {Promise<number>} */
function runStep(step, folder, base, entry) {
  return new Promise(resolve => {
    const out = openSync(base + ".log", "a"),
      err = openSync(base + ".err", "a");
    const child = spawn(process.execPath, [step.script, ...step.args], {
      cwd: folder,
      stdio: ["ignore", out, err],
      windowsHide: true,
    });
    entry.child = child;
    const done = code => {
      closeSync(out);
      closeSync(err);
      entry.child = null;
      resolve(code ?? 1);
    };
    child.on("error", e => (writeFileSync(base + ".err", `${e.message}\n`, { flag: "a" }), done(1)));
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
  let state = { id, kind, state: "running", pid: process.pid, startedAt: now(), step: 0, steps: steps.length, data };
  save(folder, state);
  const entry = { child: null, cancelled: false };
  live.set(id, entry);
  const base = join(jobsDir(folder), id);
  const finish = (end, reason) => {
    state = { ...state, state: end, endedAt: now(), ...(reason ? { reason } : {}) };
    save(folder, state);
    live.delete(id);
  };
  (async () => {
    for (let i = 0; i < steps.length; i++) {
      if (entry.cancelled) break;
      state = { ...state, step: i };
      save(folder, state);
      const code = await runStep(steps[i], folder, base, entry);
      if (entry.cancelled) break;
      if (code !== 0)
        return finish("failed", lastLine(base + ".err") || lastLine(base + ".log") || `step ${i + 1} failed`);
    }
    finish(entry.cancelled ? "cancelled" : "done");
  })();
  return { id };
}

/** @param {string} id @param {string} folder @returns {JobState} */
export function jobState(id, folder) {
  const file = join(jobsDir(folder), `${id}.json`);
  if (!/^[\w-]{1,40}$/.test(id) || !existsSync(file))
    throw new Error(`No audit with id ${id} in ${folder}. Call seo_results with action "list" to see recent audits.`);
  const s = /** @type {JobState} */ (JSON.parse(readFileSync(file, "utf8")));
  if (s.state === "running" && !live.has(id) && !alive(s.pid))
    return { ...s, state: "stopped", reason: "It stopped when the app closed. Start it again." };
  return s;
}

/** @param {string} id @param {string} folder */
export function cancelJob(id, folder) {
  const entry = live.get(id);
  if (!entry || jobState(id, folder).state !== "running") return false;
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
