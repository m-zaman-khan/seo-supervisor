// @ts-check
// Where each coding agent reads skills from, and how to tell it's installed. Skill paths follow the open skills CLI.
// https://github.com/vercel-labs/skills
import { existsSync } from "node:fs";
import { join } from "node:path";

const config = c => c.env.XDG_CONFIG_HOME || join(c.home, ".config");
const claudeHome = c => c.env.CLAUDE_CONFIG_DIR || join(c.home, ".claude");
const codexHome = c => c.env.CODEX_HOME || join(c.home, ".codex");
const grokHome = c => c.env.GROK_HOME || join(c.home, ".grok");
// COPILOT_HOME moves ~/.copilot.
// https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-hooks-reference
const copilotHome = c => c.env.COPILOT_HOME || join(c.home, ".copilot");
// https://docs.devin.ai/cli/extensibility/skills
const devinHome = c => (c.env.APPDATA ? join(c.env.APPDATA, "devin") : join(config(c), "devin"));
const shared = c => join(c.home, ".agents", "skills"); // read by Codex, Cline, Goose, Zed, Warp and others
// Claude Code keeps user MCP servers in ~/.claude.json (in CLAUDE_CONFIG_DIR when set). https://code.claude.com/docs/en/mcp
const claudeJson = c =>
  c.env.CLAUDE_CONFIG_DIR ? join(c.env.CLAUDE_CONFIG_DIR, ".claude.json") : join(c.home, ".claude.json");

// An agent that keeps everything in ~/<dir>, with skills in <dir>/skills.
const plain = (key, name, dir, more = {}) => ({
  key,
  name,
  detect: c => [join(c.home, dir)],
  user: c => join(c.home, dir, "skills"),
  project: `${dir}/skills`,
  ...more,
});

// Extras besides the skill: commands from commands/*.md ("md" as is, "roo" without $ARGUMENTS, "toml" for Gemini CLI),
// subagents from agents/*.md, and hooks that run scripts/guard.mjs, each in the agent's own format.
/** @typedef {{ user: string | ((c: any) => string), project: string, format: string, was?: { user: (c: any) => string, project: string } }} Place */
// mcp: the app's MCP settings file (bin/mcp-config.mjs). projectFormat when the project file differs; alsoReads: other
// apps' files it reads too, so it isn't given the server twice; plugin: Claude Code's folder, to check the plugins.
/** @typedef {Place & { projectFormat?: string, alsoReads?: { user: (c: any) => string[], project: string[] }, plugin?: (c: any) => string }} McpPlace */
/** @type {{ key: string, name: string, aliases?: string[], detect: (c: any) => string[], user: string | ((c: any) => string), project: string, commands?: Place, subagents?: Place, hooks?: Place, mcp?: McpPlace }[]} */
export const AGENTS = [
  {
    key: "claude-code",
    name: "Claude Code",
    detect: c => [claudeHome(c)],
    user: c => join(claudeHome(c), "skills"),
    project: ".claude/skills",
    // Commands as skills, the format Claude Code now prefers: Cursor reads ~/.claude/commands too, and would list a
    // command and the other agents' skill of the same name twice. was: where 3.1.0 put them; an update takes ours out.
    // https://code.claude.com/docs/en/skills
    commands: {
      user: c => join(claudeHome(c), "skills"),
      project: ".claude/skills",
      format: "claude-skill",
      was: { user: c => join(claudeHome(c), "commands"), project: ".claude/commands" },
    },
    // https://code.claude.com/docs/en/sub-agents
    subagents: { user: c => join(claudeHome(c), "agents"), project: ".claude/agents", format: "claude" },
    // https://code.claude.com/docs/en/hooks
    hooks: { user: c => join(claudeHome(c), "settings.json"), project: ".claude/settings.json", format: "claude" },
    mcp: { user: claudeJson, project: ".mcp.json", format: "json-mcpServers", plugin: claudeHome },
  },
  // Codex reads a project's .codex/hooks.json only once the project is trusted.
  // https://learn.chatgpt.com/docs/hooks
  {
    key: "codex",
    name: "Codex",
    detect: c => [codexHome(c)],
    user: shared,
    project: ".agents/skills",
    hooks: { user: c => join(codexHome(c), "hooks.json"), project: ".codex/hooks.json", format: "codex" },
    // https://learn.chatgpt.com/docs/extend/mcp
    mcp: { user: c => join(codexHome(c), "config.toml"), project: ".codex/config.toml", format: "toml" },
  },
  // https://cursor.com/docs/hooks
  // https://cursor.com/docs/subagents
  {
    key: "cursor",
    name: "Cursor",
    detect: c => [join(c.home, ".cursor")],
    user: c => join(c.home, ".cursor", "skills"),
    project: ".agents/skills",
    hooks: { user: c => join(c.home, ".cursor", "hooks.json"), project: ".cursor/hooks.json", format: "cursor" },
    subagents: { user: c => join(c.home, ".cursor", "agents"), project: ".cursor/agents", format: "cursor" },
    // cursor.com's MCP docs now redirect to docs.grok.com/build/agents-window/mcp
    mcp: {
      user: c => join(c.home, ".cursor", "mcp.json"),
      project: ".cursor/mcp.json",
      format: "json-mcpServers-stdio",
    },
  },
  // Devin replaced Windsurf, whose docs redirect to docs.devin.ai. Project hooks own the whole .devin/hooks.v1.json;
  // user hooks sit under the "hooks" key of config.json.
  {
    key: "devin",
    aliases: ["windsurf"],
    name: "Devin (formerly Windsurf)",
    detect: c => [devinHome(c), join(c.home, ".codeium", "windsurf")],
    user: c => join(devinHome(c), "skills"),
    project: ".devin/skills",
    hooks: { user: c => join(devinHome(c), "config.json"), project: ".devin/hooks.v1.json", format: "devin" },
    // https://docs.devin.ai/cli/extensibility/mcp/configuration
    mcp: {
      user: c => join(devinHome(c), "mcp_config.json"),
      project: ".devin/mcp_config.json",
      format: "json-mcpServers",
    },
  },
  // https://geminicli.com/docs/cli/custom-commands
  {
    key: "gemini-cli",
    name: "Gemini CLI",
    detect: c => [join(c.home, ".gemini")],
    user: c => join(c.home, ".gemini", "skills"),
    project: ".agents/skills",
    commands: { user: c => join(c.home, ".gemini", "commands"), project: ".gemini/commands", format: "toml" },
    // https://geminicli.com/docs/tools/mcp-server/
    mcp: {
      user: c => join(c.home, ".gemini", "settings.json"),
      project: ".gemini/settings.json",
      format: "json-mcpServers",
    },
  },
  // The app and the CLI both read ~/.gemini/config/skills.
  // https://antigravity.google/docs/customization-discovery
  {
    key: "antigravity",
    name: "Antigravity",
    detect: c => ["config", "antigravity", "antigravity-cli"].map(d => join(c.home, ".gemini", d)),
    user: c => join(c.home, ".gemini", "config", "skills"),
    project: ".agents/skills",
    // https://antigravity.google/docs/mcp
    mcp: {
      user: c => join(c.home, ".gemini", "config", "mcp_config.json"),
      project: ".agents/mcp_config.json",
      format: "json-mcpServers",
    },
  },
  // Copilot CLI loads every *.json in its hooks folders, and custom agents as *.agent.md.
  // https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-hooks-reference
  {
    key: "github-copilot",
    name: "GitHub Copilot",
    detect: c => [copilotHome(c)],
    user: c => join(copilotHome(c), "skills"),
    project: ".agents/skills",
    hooks: {
      user: c => join(copilotHome(c), "hooks", "seo-supervisor-guard.json"),
      project: ".github/hooks/seo-supervisor-guard.json",
      format: "copilot",
    },
    subagents: { user: c => join(copilotHome(c), "agents"), project: ".github/agents", format: "copilot" },
    // https://code.visualstudio.com/docs/agents/reference/mcp-configuration
    mcp: {
      user: c => join(copilotHome(c), "mcp-config.json"),
      project: ".vscode/mcp.json",
      format: "json-mcpServers-stdio",
      projectFormat: "json-servers-stdio",
    },
  },
  // https://opencode.ai/docs/commands
  // https://opencode.ai/docs/agents
  {
    key: "opencode",
    name: "OpenCode",
    detect: c => [join(config(c), "opencode")],
    user: c => join(config(c), "opencode", "skills"),
    project: ".agents/skills",
    commands: { user: c => join(config(c), "opencode", "commands"), project: ".opencode/commands", format: "md" },
    subagents: { user: c => join(config(c), "opencode", "agents"), project: ".opencode/agents", format: "opencode" },
    // https://opencode.ai/docs/mcp-servers/
    mcp: { user: c => join(config(c), "opencode", "opencode.json"), project: "opencode.json", format: "json-opencode" },
  },
  {
    key: "grok",
    name: "Grok Build",
    detect: c => [grokHome(c)],
    user: c => join(grokHome(c), "skills"),
    project: ".grok/skills",
    // Grok Build also reads Claude Code's and Cursor's files. https://docs.grok.com/build/features/mcp-servers
    mcp: {
      user: c => join(grokHome(c), "config.toml"),
      project: ".grok/config.toml",
      format: "toml",
      alsoReads: {
        user: c => [claudeJson(c), join(c.home, ".cursor", "mcp.json")],
        project: [".mcp.json", ".cursor/mcp.json"],
      },
    },
  },
  // https://docs.cline.bot/customization/plugins
  {
    key: "cline",
    name: "Cline",
    detect: c => [join(c.home, ".cline")],
    user: shared,
    project: ".agents/skills",
    hooks: {
      user: c => join(c.home, ".cline", "plugins", "seo-supervisor-guard.js"),
      project: ".cline/plugins/seo-supervisor-guard.js",
      format: "cline",
    },
    // https://docs.cline.bot/mcp/configuring-mcp-servers (no project file)
    mcp: {
      user: c => join(c.home, ".cline", "data", "settings", "cline_mcp_settings.json"),
      project: null,
      format: "json-mcpServers",
    },
  },
  // The IDE and the CLI both read these folders.
  // https://kiro.dev/docs/skills
  plain("kiro-cli", "Kiro", ".kiro", { aliases: ["kiro"] }),
  // Roo commands have no argument placeholder.
  // https://roocodeinc.github.io/Roo-Code/features/slash-commands
  plain("roo", "Roo Code", ".roo", {
    commands: { user: c => join(c.home, ".roo", "commands"), project: ".roo/commands", format: "roo" },
  }),
  // Continue's docs don't describe SKILL.md skills. The row keeps --agent continue working, labelled as unconfirmed.
  // https://docs.continue.dev
  plain("continue", "Continue (unconfirmed folder)", ".continue"),
  {
    key: "amp",
    name: "Amp",
    detect: c => [join(config(c), "amp")],
    user: c => join(config(c), "agents", "skills"),
    project: ".agents/skills",
    // https://ampcode.com/docs/customize/mcp
    mcp: { user: c => join(config(c), "amp", "settings.json"), project: ".amp/settings.json", format: "json-amp" },
  },
  // https://goose-docs.ai/docs/guides/context-engineering/using-skills
  {
    key: "goose",
    name: "Goose",
    detect: c => [join(config(c), "goose")],
    user: shared,
    project: ".agents/skills",
    // https://goose-docs.ai/docs/guides/config-files (no project file)
    mcp: {
      user: c =>
        c.env.APPDATA
          ? join(c.env.APPDATA, "Block", "goose", "config", "config.yaml")
          : join(config(c), "goose", "config.yaml"),
      project: null,
      format: "yaml-goose",
    },
  },
  plain("junie", "Junie", ".junie"),
  plain("qwen-code", "Qwen Code", ".qwen"),
  plain("trae", "Trae", ".trae"),
  // https://docs.augmentcode.com/cli/skills
  // https://docs.augmentcode.com/cli/custom-commands
  plain("augment", "Augment", ".augment", {
    commands: { user: c => join(c.home, ".augment", "commands"), project: ".augment/commands", format: "md" },
  }),
  {
    key: "zed",
    name: "Zed",
    detect: c => [join(config(c), "zed"), ...(c.env.APPDATA ? [join(c.env.APPDATA, "Zed")] : [])],
    user: shared,
    project: ".agents/skills",
    // https://zed.dev/docs/ai/mcp (settings.json may hold comments: then it's added by hand)
    mcp: {
      user: c =>
        c.env.APPDATA ? join(c.env.APPDATA, "Zed", "settings.json") : join(config(c), "zed", "settings.json"),
      project: null,
      format: "json-zed",
    },
  },
  {
    key: "warp",
    name: "Warp",
    detect: c => [join(c.home, ".warp")],
    user: shared,
    project: ".agents/skills",
    // Warp also reads Claude Code's, Codex's and the shared files. https://docs.warp.dev/agent-platform/capabilities/mcp
    mcp: {
      user: c => join(c.home, ".warp", ".mcp.json"),
      project: ".warp/.mcp.json",
      format: "json-mcpServers",
      alsoReads: {
        user: c => [claudeJson(c), join(codexHome(c), "config.toml"), join(c.home, ".agents", ".mcp.json")],
        project: [".mcp.json"],
      },
    },
  },
  {
    key: "other",
    name: "Other agents (shared .agents folder)",
    detect: () => [],
    user: shared,
    project: ".agents/skills",
  },
];

/** Looks an agent up by key or alias (windsurf finds devin). */
export const agentByKey = key => AGENTS.find(a => a.key === key || a.aliases?.includes(key));

/** Keys of the agents whose home folder exists, in table order. */
export function detectAgents(c, exists = existsSync) {
  return AGENTS.filter(a => a.detect(c).some(p => exists(p))).map(a => a.key);
}

const resolve = (where, c) => (typeof where === "function" ? where(c) : join(c.cwd, ...where.split("/")));

/** One install target per skills folder, so agents that share a folder get one copy. Each extra is
 * { key, kind: "commands" | "subagents" | "hooks", path, format }. */
export function targetsFor(keys, scope, c) {
  const byDir = new Map();
  for (const key of keys) {
    const a = agentByKey(key);
    const skills = resolve(scope === "project" ? a.project : a.user, c);
    const t = byDir.get(skills) || byDir.set(skills, { skills, agents: [], extras: [] }).get(skills);
    if (t.agents.includes(a.name)) continue;
    t.agents.push(a.name);
    for (const kind of ["commands", "subagents", "hooks", "mcp"]) {
      const place = a[kind] && (scope === "project" ? a[kind].project : a[kind].user);
      if (!place) continue; // an app with no project file for it
      const x = {
        key: a.key,
        kind,
        path: resolve(place, c),
        format: (scope === "project" && a[kind].projectFormat) || a[kind].format,
      };
      if (a[kind].was) x.was = resolve(scope === "project" ? a[kind].was.project : a[kind].was.user, c);
      if (kind === "mcp") {
        const also = a.mcp.alsoReads;
        x.name = a.name;
        if (also) x.alsoReads = scope === "project" ? also.project.map(p => resolve(p, c)) : also.user(c);
        if (a.mcp.plugin) x.pluginDir = a.mcp.plugin(c);
      }
      t.extras.push(x);
    }
    // Agents that make skills into slash commands but read no command files get each command as a skill.
    if (!a.commands && !t.extras.some(x => x.format === "skill"))
      t.extras.push({ key: a.key, kind: "commands", path: skills, format: "skill" });
  }
  return [...byDir.values()];
}

// Windsurf's and Goose's own skills folders, used by v1.x. Uninstall still removes the skill from them.
const LEGACY = [
  { user: c => join(c.home, ".codeium", "windsurf", "skills"), project: ".windsurf/skills" },
  { user: c => join(config(c), "goose", "skills"), project: ".goose/skills" },
];

/** Every skills folder any agent could use in this scope, plus the legacy ones, for uninstall. */
export function allTargets(scope, c) {
  return [
    ...targetsFor(
      AGENTS.map(a => a.key),
      scope,
      c,
    ),
    ...LEGACY.map(l => ({ skills: resolve(scope === "project" ? l.project : l.user, c), agents: [], extras: [] })),
  ];
}
