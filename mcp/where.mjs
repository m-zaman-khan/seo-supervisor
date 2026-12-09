// @ts-check
// Which audit folder a call means: a folder given, else the site's folder, else one this session started by id.
import { fullFolder, normalSite, siteFolder } from "./paths.mjs";

/** @type {Map<string, string>} */
const seen = new Map();
/** @param {string} id @param {string} audit */
export const remember = (id, audit) => void seen.set(id, audit);

/** @param {{ site?: string, folder?: string, id?: string }} args @returns {Promise<{ audit: string, url?: string }>} */
export async function auditFolderOf({ site, folder, id }) {
  if (folder) return { audit: fullFolder(folder) };
  if (site) {
    const n = await normalSite(site);
    if (!n.ok) throw new Error(n.error);
    return { audit: siteFolder(n.url).audit, url: n.url };
  }
  if (id && seen.has(id)) return { audit: /** @type {string} */ (seen.get(id)) };
  throw new Error('Name the site, like site: "https://www.example.com", or the audit\'s folder.');
}
