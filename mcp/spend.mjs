// @ts-check
// Spending caps per service per audit run: the owner sets them on the key page; no tool argument can raise them.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PAID, savedCaps } from "./key-page.mjs";
import { listJobs } from "./jobs.mjs";

/** @param {string} scripts @param {string} service @returns {Promise<{ amount: number, unit: string }>} */
export async function capOf(scripts, service) {
  const caps = await savedCaps(scripts);
  const p = PAID[service];
  return { amount: Number.isFinite(caps[service]) ? caps[service] : p.cap, unit: p.unit };
}

const file = audit => join(audit, "outside-spend.json");
const read = audit => (existsSync(file(audit)) ? JSON.parse(readFileSync(file(audit), "utf8")) : {});
// One run = the site's latest finished seo_audit start and the calls after it. Outside checks and cancelled audits
// share that run, so neither resets the cap.
const runOf = audit =>
  listJobs(audit).find(j => j.kind === "audit" && j.data?.quick && j.state === "done")?.id || "manual";

/** @param {string} audit @param {string} service */
export const spent = (audit, service) => read(audit)[runOf(audit)]?.[service] ?? 0;

/** @param {string} audit @param {string} service @param {number} amount */
export function record(audit, service, amount) {
  const all = read(audit),
    run = runOf(audit);
  all[run] = { ...all[run], [service]: Math.round(((all[run]?.[service] ?? 0) + amount) * 1e6) / 1e6 };
  writeFileSync(file(audit) + ".tmp", JSON.stringify(all, null, 2));
  renameSync(file(audit) + ".tmp", file(audit));
}

/** Total spent per service in the current run, for summaries. @param {string} audit */
export const spentThisRun = audit => read(audit)[runOf(audit)] || {};
