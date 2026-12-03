// @ts-check
// The saved logins and keys stay out of the conversation: the agent may not read the settings folder, only our scripts
// do. Its tools/ subfolder (add-ons, Chrome's path) holds nothing secret and stays readable.
import { relative, isAbsolute, resolve, sep } from "node:path";
import { settingsDir } from "../lib/settings-dir.mjs";

const REASON =
  "That would show your saved keys or Google sign-in in this conversation. SEO Supervisor's scripts read them for you; to check a connection, run node <skill-dir>/scripts/doctor.mjs.";
const hit = () => ({ rule: "key", reason: REASON });

// The folder named in a command: ~/.seo-supervisor in any spelling, or $SEO_SUPERVISOR_HOME read (not set) in sh,
// cmd or PowerShell. What follows it, if anything, is captured.
const FOLDER =
  /(?:\.seo-supervisor(?=$|[\\/"'\s;|&)])|\$\{?SEO_SUPERVISOR_HOME\}?|%SEO_SUPERVISOR_HOME%|\$env:SEO_SUPERVISOR_HOME(?!\s*=))([\\/][^\s"';|&)]*)?/gi;
// Commands that print, copy or send a file's text. Listing the folder is fine: names aren't secrets.
const READS =
  /\b(cat|type|gc|get-content|more|less|head|tail|grep|egrep|rg|findstr|select-string|sls|sed|awk|cp|copy|xcopy|robocopy|mv|move|tar|zip|7z|compress-archive|base64|certutil|xxd|od|strings|node|python3?|py|ruby|perl|php|curl|wget|scp|rsync|code|notepad|vim?|nano|open|start|invoke-item|ii|import-csv|convertfrom-json)\b/i;

/** A shell command that reads the key store, or null. @param {string} command */
export function keyStoreCommand(command) {
  const rests = [...command.matchAll(FOLDER)].map(m => (m[1] || "").replace(/\\/g, "/"));
  if (!rests.length) return null;
  // The folder itself counts: grep -r or cp -r on it reads every key.
  const secret = rests.some(r => !/^\/tools(\/|$)/i.test(r));
  return secret && READS.test(command) ? hit() : null;
}

/** A Read or Grep target inside the key store (tools/ aside), or null. @param {string} file */
export function keyStoreRead(file) {
  let root;
  try {
    root = settingsDir();
  } catch {
    return null; // a bad SEO_SUPERVISOR_HOME: there's no store to protect
  }
  const r = relative(resolve(root), resolve(file));
  if (r.startsWith("..") || isAbsolute(r)) return null;
  return r.split(sep)[0].toLowerCase() === "tools" ? null : hit();
}
