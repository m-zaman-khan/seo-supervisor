// @ts-check
// Runs one of the skill's scripts and waits for it, for calls short enough to answer inline.
import { spawn } from "node:child_process";
import { join } from "node:path";

/**
 * @param {string} scripts @param {string} name @param {string[]} args
 * @param {{ cwd?: string, timeoutMs?: number, env?: Record<string, string> }} [opts]
 * @returns {Promise<{ code: number, stdout: string, stderr: string }>}
 */
export function runScript(scripts, name, args, { cwd, timeoutMs = 45000, env } = {}) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [join(scripts, name), ...args], {
      cwd,
      env: env ? { ...process.env, ...env } : process.env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "",
      stderr = "";
    child.stdout.setEncoding("utf8").on("data", d => (stdout += d));
    child.stderr.setEncoding("utf8").on("data", d => (stderr += d));
    // ponytail: one fixed limit under Codex's 60 s; a slower step belongs in a background job.
    const t = setTimeout(() => child.kill(), timeoutMs);
    child.on("error", e => (clearTimeout(t), resolve({ code: 1, stdout, stderr: stderr + e.message })));
    child.on("close", code => (clearTimeout(t), resolve({ code: code ?? 1, stdout, stderr })));
  });
}

/** A script's last own line: a crash prints its stack and Node's version below the error. @param {string} text */
export const lastSaid = text =>
  String(text || "")
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l && l !== "^" && !/^at\s/.test(l) && !/^Node\.js v\d/.test(l))
    .at(-1) || "";

/** The last line a failed script wrote, for the owner. @param {{ stderr: string, stdout: string }} r */
export const whyFailed = r => lastSaid(r.stderr) || lastSaid(r.stdout) || "it stopped without saying why";
