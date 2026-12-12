// @ts-check
// The GitHub release's text: how to install this version, then its section of CHANGELOG.md. Run by release.yml:
// node .github/release-notes.mjs v3.2.0 > notes.md
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = "https://github.com/m-zaman-khan/seo-supervisor";

/** The release text, or null when the changelog has no section for the version. @param {string} changelog @param {string} version */
export function notesFor(changelog, version) {
  const lines = changelog.split(/\r?\n/);
  const at = lines.findIndex(l => l === `## ${version}` || l.startsWith(`## ${version} `));
  if (at < 0) return null;
  const next = lines.findIndex((l, i) => i > at && l.startsWith("## "));
  const body = lines
    .slice(at + 1, next < 0 ? undefined : next)
    .join("\n")
    .trim();
  return [
    "### Install or update",
    `**Claude Desktop:** download \`seo-supervisor-${version}.mcpb\` below and double-click it, then ask "Audit mysite.com". Claude Desktop warns that the extension isn't verified by Anthropic; it shows that for every extension installed from a file.`,
    "**Coding agents** (Claude Code, Cursor, Codex, GitHub Copilot and more): `npx seo-supervisor@latest`",
    "**The MCP server in other AI apps** (Cursor, Codex, Gemini CLI, GitHub Copilot and more): `npx seo-supervisor --mcp`",
    "### What's new",
    body,
    `Full details: [CHANGELOG.md](${REPO}/blob/v${version}/CHANGELOG.md)`,
  ].join("\n\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const version = String(process.argv[2] || "").replace(/^v/, "");
  const changelog = readFileSync(fileURLToPath(new URL("../CHANGELOG.md", import.meta.url)), "utf8");
  process.stdout.write((notesFor(changelog, version) ?? "See CHANGELOG.md.") + "\n");
}
