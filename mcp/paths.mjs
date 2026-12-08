// @ts-check
// Where things live: the skill's scripts, the reports folder, one folder per site, and which addresses may be audited.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

/** The skill's scripts: the repo's own when run from a checkout, else the copy packed beside the server. */
export function scriptsDir() {
  const repo = join(HERE, "..", "skills", "seo-supervisor", "scripts");
  return existsSync(join(repo, "seo-crawl.mjs")) ? repo : join(HERE, "skills", "seo-supervisor", "scripts");
}

/** @param {Record<string, string | undefined>} [env] */
export function reportsRoot(env = process.env) {
  if (env.SEO_SUPERVISOR_REPORTS) return env.SEO_SUPERVISOR_REPORTS;
  return join(env.USERPROFILE || env.HOME || homedir(), "Documents", "SEO Supervisor");
}

/**
 * One folder per site, laid out like a project's seo-audit/ so history and decisions carry over between audits.
 * @param {string} site @param {string} [folder] a coding agent's own seo-audit folder @param {string} [root]
 */
export function siteFolder(site, folder, root = reportsRoot()) {
  const u = new URL(site);
  const host = u.hostname + (u.port ? "-" + u.port : ""); // no colon: Windows folder names can't hold one
  const dir = join(root, host);
  return { host, dir, audit: folder || join(dir, "seo-audit") };
}

const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/i;

/** @param {string} input @returns {Promise<{ ok: true, url: string } | { ok: false, error: string }>} */
export async function normalSite(input) {
  const raw = String(input ?? "").trim();
  const example = "like https://www.example.com";
  if (!raw) return { ok: false, error: `Give the site's address, ${example}.` };
  let u;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : "https://" + raw);
  } catch {
    return { ok: false, error: `"${raw}" isn't a web address. Give the site's address, ${example}.` };
  }
  if (!/^https?:$/.test(u.protocol))
    return { ok: false, error: `Only http and https addresses can be audited, ${example} (got ${u.protocol}).` };
  if (LOOPBACK.test(u.hostname)) return { ok: true, url: u.href };
  if (!u.hostname.includes("."))
    return { ok: false, error: `"${raw}" isn't a full web address. Give the site's address, ${example}.` };
  const { isPublic } = await import(pathToFileURL(join(scriptsDir(), "lib", "net.mjs")).href);
  if (!isPublic(u.href))
    return {
      ok: false,
      error: `${u.hostname} is on a private network. SEO Supervisor audits public sites, and dev servers on this computer (localhost).`,
    };
  return { ok: true, url: u.href };
}
