// @ts-check
// SEO Supervisor's MCP server in each app's own MCP settings file, beside whatever servers are already there, and
// out again on uninstall. Formats from each app's docs (9 Dec 2026; the design spec's section 11 lists them).
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { readJson, writeJson, put, pluginOn, rel } from "./extras.mjs";

export const MCP_NAME = "seo-supervisor";
const PKG = "seo-supervisor-mcp";
const ours = v => JSON.stringify(v ?? "").includes(PKG);
const START = "# >>> seo-supervisor mcp",
  END = "# <<< seo-supervisor mcp";

/** The command apps run: npx with the exact version. Claude Code's docs say native Windows needs cmd /c for npx. */
export function mcpEntry(version, platform = process.platform) {
  const args = ["-y", `${PKG}@${version}`];
  return platform === "win32" ? { command: "cmd", args: ["/c", "npx", ...args] } : { command: "npx", args };
}

/** Where each JSON format keeps servers, and how one entry looks there. */
const JSON_FORMATS = {
  "json-mcpServers": { box: o => (o.mcpServers ??= {}), value: e => ({ command: e.command, args: e.args }) },
  "json-mcpServers-stdio": {
    box: o => (o.mcpServers ??= {}),
    value: e => ({ type: "stdio", command: e.command, args: e.args }),
  },
  "json-servers-stdio": {
    box: o => (o.servers ??= {}),
    value: e => ({ type: "stdio", command: e.command, args: e.args }),
  },
  // OpenCode V2 puts servers under mcp.servers, with the command as one array.
  "json-opencode": {
    box: o => ((o.mcp ??= {}).servers ??= {}),
    value: e => ({ type: "local", command: [e.command, ...e.args], enabled: true }),
  },
  "json-amp": { box: o => (o["amp.mcpServers"] ??= {}), value: e => ({ command: e.command, args: e.args }) },
  "json-zed": { box: o => (o.context_servers ??= {}), value: e => ({ command: e.command, args: e.args }) },
};
// The keys an emptied container leaves behind, so a removal gives back the file as it was.
const EMPTIES = {
  "json-opencode": o =>
    o.mcp?.servers &&
    !Object.keys(o.mcp.servers).length &&
    (delete o.mcp.servers, !Object.keys(o.mcp).length && delete o.mcp),
};
const containerKey = {
  "json-mcpServers": "mcpServers",
  "json-mcpServers-stdio": "mcpServers",
  "json-servers-stdio": "servers",
  "json-amp": "amp.mcpServers",
  "json-zed": "context_servers",
};

const handText = (file, e) =>
  `${file} couldn't be read as plain JSON (it may hold comments), so add it by hand: a server named "${MCP_NAME}" running ${[e.command, ...e.args].join(" ")}`;

const tomlBlock = e =>
  `${START}\n[mcp_servers.${MCP_NAME}]\ncommand = ${JSON.stringify(e.command)}\nargs = ${JSON.stringify(e.args)}\n${END}\n`;
const yamlBlock = e =>
  [
    `  ${START}`,
    `  ${MCP_NAME}:`,
    `    name: ${MCP_NAME}`,
    "    type: stdio",
    `    cmd: ${JSON.stringify(e.command)}`,
    `    args: ${JSON.stringify(e.args)}`,
    "    enabled: true",
    "    timeout: 300",
    `  ${END}`,
    "",
  ].join("\n");
const blockRe = indent => new RegExp(`${indent}${START}\\n[\\s\\S]*?${indent}${END}\\n`);

/**
 * Adds the entry. Returns null when added, else why it wasn't (a file it can't read, or a seo-supervisor entry that
 * isn't ours: both left exactly as they were). @param {string} format @param {string} file
 * @param {{ command: string, args: string[] }} entry @param {string[]} created @param {string} root
 */
export function addMcp(format, file, entry, created, root) {
  if (format === "toml") {
    const text = existsSync(file) ? readFileSync(file, "utf8").replace(blockRe(""), "") : "";
    // Every TOML spelling of the key: a second definition makes the file invalid, and the app won't start.
    const key = `["']?${MCP_NAME}["']?`;
    const theirs = new RegExp(
      `^\\s*\\[\\s*mcp_servers\\s*\\.\\s*${key}\\s*[\\].]|(^\\s*(mcp_servers\\s*\\.\\s*)?|[{,]\\s*)${key}\\s*[=.]`,
      "m",
    );
    if (theirs.test(text)) return `${file} has a "${MCP_NAME}" server that isn't SEO Supervisor's; left as it is`;
    put(file, text + (text && !text.endsWith("\n") ? "\n" : "") + tomlBlock(entry), created, root);
    return null;
  }
  if (format === "yaml-goose") {
    let text = existsSync(file) ? readFileSync(file, "utf8").replace(blockRe("  "), "") : "";
    if (new RegExp(`^ {2}${MCP_NAME}:`, "m").test(text))
      return `${file} has a "${MCP_NAME}" extension that isn't SEO Supervisor's; left as it is`;
    if (/^extensions:[ \t]*\{\s*\}[ \t]*$/m.test(text))
      text = text.replace(/^extensions:[ \t]*\{\s*\}[ \t]*$/m, "extensions:");
    if (/^extensions:[ \t]*$/m.test(text))
      text = text.replace(/^extensions:[ \t]*\r?\n?/m, m => (m.endsWith("\n") ? m : m + "\n") + yamlBlock(entry));
    else if (/^extensions:/m.test(text))
      return handText(file, entry).replace(
        "as plain JSON (it may hold comments)",
        "(its extensions are written inline)",
      );
    else text = text + (text && !text.endsWith("\n") ? "\n" : "") + "extensions:\n" + yamlBlock(entry);
    put(file, text, created, root);
    return null;
  }
  const f = JSON_FORMATS[format];
  if (!f) throw new Error(`no MCP format ${format}`);
  let r;
  try {
    r = readJson(file) ?? { o: {}, look: undefined };
  } catch {
    return handText(file, entry);
  }
  const box = f.box(r.o);
  if (box[MCP_NAME] && !ours(box[MCP_NAME]))
    return `${file} has a "${MCP_NAME}" server that isn't SEO Supervisor's; left as it is`;
  box[MCP_NAME] = f.value(entry);
  put(file, writeJson(r.o, r.look), created, root);
  return null;
}

/** Takes our entry out; a file the install made goes when nothing else is in it. Returns [what, file] pairs. */
export function removeMcp(format, file, created, root) {
  if (!existsSync(file)) return [];
  const made = created.includes(rel(root, file));
  if (format === "toml" || format === "yaml-goose") {
    const text = readFileSync(file, "utf8");
    const left = text.replace(blockRe(format === "toml" ? "" : "  "), "");
    if (left === text) return [];
    const rest = left.trim();
    if (made && (rest === "" || rest === "extensions:")) rmSync(file);
    else writeFileSync(file, left);
    return [["removed", file]];
  }
  let r;
  try {
    r = readJson(file);
  } catch {
    return [];
  }
  if (!r) return [];
  const f = JSON_FORMATS[format];
  const box = f.box(r.o);
  if (!box[MCP_NAME] || !ours(box[MCP_NAME])) {
    tidy(format, r.o);
    return [];
  }
  delete box[MCP_NAME];
  tidy(format, r.o);
  if (made && !Object.keys(r.o).length) rmSync(file);
  else writeFileSync(file, writeJson(r.o, r.look));
  return [["removed", file]];
}

// An emptied container we may have added goes, so the file is as it was before the install.
function tidy(format, o) {
  if (EMPTIES[format]) return EMPTIES[format](o);
  const k = containerKey[format];
  if (k && o[k] && typeof o[k] === "object" && !Object.keys(o[k]).length) delete o[k];
}

/** Whether a settings file already names our server. @param {string} file */
export const holdsOurs = file => existsSync(file) && readFileSync(file, "utf8").includes(PKG);

/**
 * One target's MCP entries. mode "add" (--mcp), "update" (a plain install: only moves an entry already ours to this
 * version, so the skill alone costs no server) or "remove" (--no-mcp). @param {any} t a target from targetsFor
 * @param {{ mode: "add" | "update" | "remove", entry: { command: string, args: string[] }, created: string[], root: string,
 *   show: (p: string) => string }} o
 */
export function installMcp(t, { mode, entry, created, root, show }) {
  const lines = [],
    notes = [];
  for (const x of t.extras.filter(x => x.kind === "mcp")) {
    if (mode === "remove") {
      for (const [, f] of removeMcp(x.format, x.path, created, root))
        lines.push(`removed  the MCP server from ${show(f)} (--no-mcp)`);
      continue;
    }
    if (mode === "update") {
      if (holdsOurs(x.path) && !addMcp(x.format, x.path, entry, created, root))
        lines.push(`mcp      ${show(x.path)} (updated)`);
      continue;
    }
    // Only the tools plugin brings the server; the main plugin is the skill alone.
    if (x.pluginDir && pluginOn(x.pluginDir, `${MCP_NAME}-tools`)) {
      lines.push("skipped  the MCP server for Claude Code: the SEO Supervisor Tools plugin is on, and brings it");
      continue;
    }
    const twin = (x.alsoReads || []).find(holdsOurs);
    if (twin) {
      lines.push(`skipped  ${x.name}: it already reads SEO Supervisor's MCP server from ${show(twin)}`);
      continue;
    }
    const why = addMcp(x.format, x.path, entry, created, root);
    if (why) notes.push(why);
    else lines.push(`mcp      ${show(x.path)}`);
  }
  return { lines, notes };
}

/** @param {any} t @param {{ created: string[], root: string }} o */
export const removeMcpFor = (t, { created, root }) =>
  t.extras.filter(x => x.kind === "mcp").flatMap(x => removeMcp(x.format, x.path, created, root));
