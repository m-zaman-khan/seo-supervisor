// @ts-check
// Where things live: the skill's scripts, the reports folder, one folder per site, and which addresses may be audited.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

/** The skill's scripts: the repo's own when run from a checkout, else the copy packed beside the server. */
export function scriptsDir() {
  const repo = join(HERE, "..", "skills", "seo-supervisor", "scripts");
  return existsSync(join(repo, "seo-crawl.mjs")) ? repo : join(HERE, "skills", "seo-supervisor", "scripts");
}

/** @param {Record<string, string | undefined>} [env] */
export function reportsRoot(env = process.env) {
  const set = env.SEO_SUPERVISOR_REPORTS;
  // Claude Desktop passes a folder nobody changed as the raw "${HOME}/…" text.
  if (set && !set.includes("${")) return set;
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
  return { host, dir, audit: folder ? fullFolder(folder) : join(dir, "seo-audit") };
}

/** A folder an AI names must be a full path: a relative one would land wherever the app started the server.
 * @param {string} folder */
export function fullFolder(folder) {
  if (isAbsolute(folder)) return folder;
  const like = process.platform === "win32" ? "C:\\Users\\you\\site\\seo-audit" : "/Users/you/site/seo-audit";
  throw new Error(`folder must be a full path, like ${like}; "${folder}" isn't one.`);
}

/** @param {string} input @returns {Promise<{ ok: boolean, url?: string, error?: string }>} */
export async function normalSite(input) {
  const raw = String(input ?? "").trim();
  const example = "like https://www.example.com";
  if (!raw) return { ok: false, error: `Give the site's address, ${example}.` };
  const { isPublic, loopback } = await import(pathToFileURL(join(scriptsDir(), "lib", "net.mjs")).href);
  let u;
  try {
    const bare = !/^[a-z][a-z0-9+.-]*:\/\//i.test(raw);
    // A bare address on this computer is a dev server, which serves http.
    u = new URL(bare ? "https://" + raw : raw);
    if (bare && loopback(u.hostname)) u = new URL("http://" + raw);
  } catch {
    return { ok: false, error: `"${raw}" isn't a web address. Give the site's address, ${example}.` };
  }
  if (!/^https?:$/.test(u.protocol))
    return { ok: false, error: `Only http and https addresses can be audited, ${example} (got ${u.protocol}).` };
  if (loopback(u.hostname)) return { ok: true, url: u.href };
  if (!u.hostname.includes("."))
    return { ok: false, error: `"${raw}" isn't a full web address. Give the site's address, ${example}.` };
  if (!isPublic(u.href))
    return {
      ok: false,
      error: `${u.hostname} is on a private network. SEO Supervisor audits public sites, and dev servers on this computer (localhost).`,
    };
  return { ok: true, url: u.href };
}
