// @ts-check
// Slash commands, subagents and the guard hook, each in the agent's own format (bin/agents.mjs). Every path an install
// creates is recorded in the skill folder, so --uninstall removes exactly that. A hook entry is ours only if it runs
// this skill's guard.mjs.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative } from "node:path";

export const NAME = "seo-supervisor";
// Command names from earlier versions, so uninstall removes those files too when they're ours.
export const RETIRED_COMMANDS = [];
export const RECORD = ".seo-supervisor-install.json";
const OURS = /seo-supervisor[\\/]+scripts[\\/]+guard\.mjs/;
const mine = text => typeof text === "string" && text.includes(NAME);

// Recorded paths are relative to the scope's root (home or project), so a committed project install can be removed on
// another machine.
export function readRecord(skillDir) {
  try {
    return JSON.parse(readFileSync(join(skillDir, RECORD), "utf8")).created || [];
  } catch {
    return [];
  }
}
// A file's hash for the install record, line endings aside: a checkout with Windows line endings is the same file.
export const hashOf = bytes =>
  createHash("sha256")
    .update(Buffer.from(Buffer.from(bytes).toString("latin1").replace(/\r\n/g, "\n"), "latin1"))
    .digest("hex")
    .slice(0, 16);
// files: a hash of each file the install copied into the skill folder, and extras: of each command and subagent file it
// wrote (by path from the scope's root), so the next update can tell the owner's edits from ours.
export const writeRecord = (skillDir, created, files, extras) =>
  writeFileSync(
    join(skillDir, RECORD),
    JSON.stringify({ created: [...new Set(created)], files, extras }, null, 2) + "\n",
  );
/** The hashes an install recorded (key: files or extras), or null for an install from before 3.0 (or none). */
export function readHashes(skillDir, key = "files") {
  try {
    return JSON.parse(readFileSync(join(skillDir, RECORD), "utf8"))[key] || null;
  } catch {
    return null;
  }
}
// One of our command or subagent files that differs from what the install wrote: the owner changed it.
const editedOurs = (file, known, root) => {
  const was = known?.[rel(root, file)];
  return !!was && hashOf(readFileSync(file)) !== was;
};

/** Makes a folder, remembering each folder that wasn't there before. */
export function mkdirs(dir, created, root) {
  const missing = [];
  for (let d = dir; !existsSync(d) && dirname(d) !== d; d = dirname(d)) missing.unshift(d);
  mkdirSync(dir, { recursive: true });
  for (const d of missing) created.push(rel(root, d));
}
export const rel = (root, p) => {
  const r = relative(root, p);
  return r.startsWith("..") || isAbsolute(r) ? p : r.split("\\").join("/");
};
const abs = (root, p) => (isAbsolute(p) ? p : join(root, p));
/** Writes a file, remembering it (and its new folders) when it's new. */
export function put(file, text, created, root) {
  mkdirs(dirname(file), created, root);
  if (!existsSync(file)) created.push(rel(root, file));
  writeFileSync(file, text);
}

/** Removes recorded folders once they're empty, deepest first. Files are left alone: a created file that's still
 * there may have gained someone else's hooks since. */
export function prune(created, root) {
  for (const p of [...new Set(created)].map(x => abs(root, x)).sort((a, b) => b.length - a.length)) {
    try {
      if (readdirSync(p).length === 0) rmdirSync(p);
    } catch {}
  }
}

// ---- commands ----
const frontmatter = md => {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  return { head: m ? m[1] : "", body: m ? md.slice(m[0].length) : md };
};
const field = (head, k) => head.match(new RegExp(`^${k}:[^\\n]*(?:\\n[ \\t]+[^\\n]*)*`, "m"))?.[0];
const unquote = v => {
  const s = v.trim();
  return /^["'].*["']$/.test(s) ? s.slice(1, -1) : s;
};
/** A command file in one agent's format: { name, text }. Roo has no argument placeholder, so its text points at what
 * follows the command. Gemini CLI gets TOML with {{args}}; a JSON string is a valid TOML basic string. */
export function commandFile(file, md, format) {
  const base = file.replace(/\.md$/, "");
  if (format === "roo") return { name: `${base}.md`, text: md.replaceAll("$ARGUMENTS", "the text after the command") };
  if (format !== "toml") return { name: `${base}.md`, text: md };
  const { head, body } = frontmatter(md),
    desc = field(head, "description");
  return {
    name: `${base}.toml`,
    text: `${desc ? `description = ${JSON.stringify(unquote(desc.slice(12)))}\n` : ""}prompt = ${JSON.stringify(body.trim().replaceAll("$ARGUMENTS", "{{args}}"))}\n`,
  };
}

/** A command as a skill of its own, for agents that make skills into slash commands but read no command files: its
 * SKILL.md runs only when typed, and agents/openai.yaml tells Codex the same. [{ name, text }], by path in the skills
 * folder. */
export function commandSkill(file, md, skillRef = "", format = "skill") {
  const id = file.replace(/\.md$/, ""),
    { head, body } = frontmatter(md),
    keep = ["description", "argument-hint"].map(k => field(head, k)).filter(Boolean),
    note = `\n\n<!-- Installed by ${NAME}; npx ${NAME} --uninstall removes it. -->\n`;
  // Claude Code reads every field a command has, so its skill keeps them all, with the scripts' real path.
  if (format === "claude-skill")
    return [
      {
        name: `${id}/SKILL.md`,
        text: `---\nname: ${id}\n${head}\n---\n${body.trimEnd()}${note}`.replaceAll(
          "${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor",
          skillRef,
        ),
      },
    ];
  const text = body
    .replace(
      /^\*\*Script paths:\*\*[^\n]*\n+/m,
      `Read \`${skillRef}/SKILL.md\` first: it's the SEO Supervisor skill, and its \`<skill-dir>\` is \`${skillRef}\`.\n\n`,
    )
    .replaceAll("${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor", skillRef)
    .replaceAll("$ARGUMENTS", "the text typed after the command")
    .trimEnd();
  return [
    {
      name: `${id}/SKILL.md`,
      text: `---\nname: ${id}\n${keep.join("\n")}\ndisable-model-invocation: true\n---\n${text}${note}`,
    },
    {
      name: `${id}/agents/openai.yaml`,
      text: `# Installed by ${NAME}.\npolicy:\n  allow_implicit_invocation: false\n`,
    },
  ];
}

// ---- subagents ----
/** A Claude Code subagent (agents/*.md) in another agent's format: { name, text }, or null without a name. Only name,
 * description and instructions carry over, since tool and model names differ per agent. ${CLAUDE_PLUGIN_ROOT} becomes
 * skillDir, and the plugin-only site setting is replaced with a note. */
export function subagentFile(md, format, skillDir = "") {
  const { head, body } = frontmatter(md),
    name = field(head, "name"),
    desc = field(head, "description");
  if (!name) return null;
  const id = unquote(name.slice(5)),
    note = `\n\n<!-- Installed by ${NAME}; npx ${NAME} --uninstall removes it. -->\n`;
  const fm =
    format === "claude"
      ? [head]
      : { cursor: [name, desc, "model: inherit"], opencode: [desc, "mode: subagent"], copilot: [name, desc] }[
          format
        ].filter(Boolean);
  const text = body
    .trimEnd()
    .replaceAll("${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor", skillDir)
    .replaceAll("`${user_config.site_url}`", "(only in the Claude Code plugin)");
  return {
    name: format === "copilot" ? `${id}.agent.md` : `${id}.md`,
    text: `---\n${fm.join("\n")}\n---\n${text}${note}`,
  };
}

// ---- the guard's hook entries ----
// The guard's path is always quoted for the shell that runs it, so ' & ( ) or a space in a home folder can't break the
// command. sh writes ' as '\''; PowerShell doubles ' and the curly quotes it also reads as '; cmd needs only "…", as a
// Windows path can't hold a ". Known gap, rare in home folders: % under cmd, or $ and ` where PowerShell reads "…".
// Codex runs $SHELL -lc, or cmd via commandWindows on Windows; Cursor runs PowerShell on Windows, else sh; Copilot has
// bash and powershell fields. Devin's docs don't say, so Windows gets "…", read alike by cmd, PowerShell and Git Bash.
// https://learn.chatgpt.com/docs/hooks
// https://cursor.com/docs/hooks
const QUOTE = {
  sh: p => `'${p.replaceAll("'", "'\\''")}'`,
  ps: p => `'${p.replace(/['‘’‚‛]/g, "$&$&")}'`,
  cmd: p => `"${p}"`,
};
// A project install is committed and the agent may start in a subfolder. Cursor runs project hooks from the project
// root and Copilot takes a cwd relative to the repo root, so a relative path works there. Codex runs hooks from the
// session's folder and Devin sets DEVIN_PROJECT_DIR, each under a shell that varies by machine, so for those two node
// walks up from DEVIN_PROJECT_DIR or the cwd to the first folder holding the guard. The script has no " $ ` % ! or \,
// so sh, cmd and PowerShell all pass it to node unchanged.
// https://docs.devin.ai/cli/extensibility/hooks/overview
const finder = (rel, format, event) =>
  `node -e "const p=require('path'),f=require('fs');let d=${format === "devin" ? "process.env.DEVIN_PROJECT_DIR||" : ""}process.cwd(),g;for(;;d=p.dirname(d)){g=p.join(d,'${rel}');if(f.existsSync(g)||p.dirname(d)==d)break}process.exitCode=require('child_process').spawnSync(process.execPath,[g,'--agent','${format}','--event','${event}'],{stdio:'inherit'}).status??1"`;
// Claude Code gets the plugin's own guard entries (hooks/hooks.json) with their if filters, run from the installed skill
// in shell form, since settings.json has no ${CLAUDE_PLUGIN_ROOT}. A project install names the guard from
// $CLAUDE_PROJECT_DIR, as the session may start in a subfolder.
// https://code.claude.com/docs/en/hooks
function claudeEntries(guard, project) {
  const command = `node "${project ? `$CLAUDE_PROJECT_DIR/${guard}` : guard}" --agent claude-code`;
  const { hooks } = JSON.parse(readFileSync(new URL("../hooks/hooks.json", import.meta.url), "utf8"));
  const out = {};
  for (const [event, groups] of Object.entries(hooks)) {
    const kept = groups
      .map(g => ({
        ...g,
        hooks: g.hooks
          .filter(h => /guard\.mjs$/.test(h.args?.[0] || ""))
          .map(({ args, command: _, ...h }) => ({ ...h, command })),
      }))
      .filter(g => g.hooks.length);
    if (kept.length) out[event] = kept;
  }
  return out;
}
/** The hook entries for one agent, by event. guard is absolute, or relative to the project for a project install. */
function entries(format, guard, project) {
  if (format === "claude") return claudeEntries(guard, project);
  const win = process.platform === "win32",
    found = project && (format === "codex" || format === "devin");
  const run = (event, shell) =>
    found ? finder(guard, format, event) : `node ${QUOTE[shell](guard)} --agent ${format} --event ${event}`;
  if (format === "cursor") {
    const c = e => ({ command: run(e, win ? "ps" : "sh") });
    return {
      beforeShellExecution: [c("beforeShellExecution")],
      preToolUse: [{ ...c("preToolUse"), matcher: "Write|Delete" }],
      beforeSubmitPrompt: [c("beforeSubmitPrompt")],
    };
  }
  if (format === "copilot") {
    // Copilot's preToolUse denies the tool when a command hook fails, so a missing node must still exit 0.
    const cp = event => ({
      type: "command",
      bash: `${run(event, "sh")} || true`,
      powershell: `${run(event, "ps")}; exit 0`,
      ...(project ? { cwd: "." } : {}),
      timeoutSec: 10,
    });
    return {
      preToolUse: [{ ...cp("preToolUse"), matcher: "bash|powershell|edit|create|str_replace_editor|apply_patch" }],
      userPromptTransformed: [cp("userPromptTransformed")],
    };
  }
  const hook = event =>
    format === "codex"
      ? {
          type: "command",
          command: run(event, "sh"),
          ...(found ? {} : { commandWindows: run(event, "cmd") }),
          statusMessage: "SEO Supervisor guard",
        }
      : { type: "command", command: run(event, win ? "cmd" : "sh"), timeout: 10 };
  const group = (event, matcher) => ({ ...(matcher !== undefined ? { matcher } : {}), hooks: [hook(event)] });
  if (format === "codex")
    return { PreToolUse: [group("PreToolUse", "^(Bash|apply_patch)$")], UserPromptSubmit: [group("UserPromptSubmit")] };
  return {
    PreToolUse: [group("PreToolUse", "^(exec|edit|write|apply_patch)$")],
    UserPromptSubmit: [group("UserPromptSubmit", "")],
  };
}
// Cline runs plugins in a worker, so the plugin runs the guard in a child process and returns what it prints. A
// missing node, a crash or a timeout lets the call through, so the guard can't lock up the agent. A relative guard path
// resolves from the project root, two folders above .cline/plugins, whatever folder the session started in.
// https://docs.cline.bot/sdk/plugins
const clinePlugin =
  guard => `// SEO Supervisor's guard for Cline. Installed by npx ${NAME}; npx ${NAME} --uninstall removes it.
// Cline runs plugins in its CLI, SDK and Kanban, not yet in the VS Code or JetBrains extension.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
const GUARD = ${JSON.stringify(guard)};
let cwd = process.cwd(), root = "";
try { root = fileURLToPath(new URL("../..", import.meta.url)); } catch {}
export default {
  name: "seo-supervisor-guard",
  manifest: { capabilities: ["hooks"] },
  setup(api, ctx) { if (ctx && ctx.cwd) cwd = ctx.cwd; },
  hooks: {
    beforeTool(context) {
      const guard = isAbsolute(GUARD) ? GUARD : [root, cwd].filter(Boolean).map(d => join(d, GUARD)).find(p => existsSync(p)) || GUARD;
      const r = spawnSync("node", [guard, "--agent", "cline", "--event", "beforeTool"], { cwd, encoding: "utf8", timeout: 2500,
        input: JSON.stringify({ tool: context && context.toolCall && context.toolCall.name, input: context && context.input, cwd }) });
      try { return r.status === 0 && r.stdout.trim() ? JSON.parse(r.stdout) : undefined; } catch { return undefined; }
    },
  },
};
`;

// Where the events live in each JSON hook file: the whole file (Devin's hooks.v1.json) or its "hooks" key.
const eventsOf = (format, file, o) =>
  format === "devin" && file.endsWith("hooks.v1.json")
    ? o
    : (o.hooks = o.hooks && typeof o.hooks === "object" ? o.hooks : {});
const fresh = format => (format === "cursor" ? { version: 1, hooks: {} } : format === "codex" ? { hooks: {} } : {});
/** Takes the guard's entries out of an events map, keeping every other hook, including those in a shared group. */
function strip(events) {
  for (const [event, list] of Object.entries(events)) {
    if (!Array.isArray(list) || !OURS.test(JSON.stringify(list))) continue;
    const kept = [];
    for (const item of list) {
      if (!Array.isArray(item?.hooks)) {
        if (!OURS.test(JSON.stringify(item))) kept.push(item);
        continue;
      }
      const hooks = item.hooks.filter(h => !OURS.test(JSON.stringify(h)));
      if (hooks.length) kept.push({ ...item, hooks });
    }
    if (kept.length) events[event] = kept;
    else delete events[event];
  }
}
/** A JSON object file plus its formatting (BOM, indent, line ending, final newline), so a rewrite changes only the
 * guard's entries. Some Windows editors add a UTF-8 BOM, which JSON.parse alone rejects. */
export function readJson(file) {
  if (!existsSync(file)) return null;
  const text = readFileSync(file, "utf8"),
    body = text.replace(/^﻿/, ""),
    o = JSON.parse(body);
  if (!o || typeof o !== "object" || Array.isArray(o)) throw new Error("not a JSON object");
  // No indented line: a one-line file stays one line, an empty {} gets two spaces.
  return {
    o,
    look: {
      bom: text === body ? "" : "﻿",
      indent: /^[ \t]+(?=\S)/m.exec(body)?.[0] ?? (/^\{\s*\}$|\n/.test(body.trim()) ? 2 : 0),
      eol: body.includes("\r\n") ? "\r\n" : "\n",
      end: /\n$/.test(body),
    },
  };
}
const NEW = { bom: "", indent: /** @type {string | number} */ (2), eol: "\n", end: true };
export const writeJson = (o, look = NEW) =>
  look.bom + JSON.stringify(o, null, look.indent).replaceAll("\n", look.eol) + (look.end ? look.eol : "");

// Codex warns when one folder declares hooks in both hooks.json and config.toml, so when config.toml holds the hooks
// the guard's go there too, as inline TOML tables between marker lines. JSON strings are valid TOML basic strings.
// https://learn.chatgpt.com/docs/hooks
const BLOCK = /\n# >>> seo-supervisor guard[^\n]*\n[\s\S]*?# <<< seo-supervisor guard\n/;
const tomlBlock = events =>
  `\n# >>> seo-supervisor guard (npx ${NAME} --uninstall removes this block)\n${Object.entries(events)
    .flatMap(([ev, groups]) =>
      groups.flatMap(g => [
        `[[hooks.${ev}]]`,
        ...(g.matcher !== undefined ? [`matcher = ${JSON.stringify(g.matcher)}`] : []),
        ...g.hooks.flatMap(h => [
          `[[hooks.${ev}.hooks]]`,
          ...Object.entries(h).map(([k, v]) => `${k} = ${JSON.stringify(v)}`),
        ]),
      ]),
    )
    .join("\n")}\n# <<< seo-supervisor guard\n`;
const readText = f => {
  try {
    return readFileSync(f, "utf8");
  } catch {
    return null;
  }
};
/** Codex's config.toml beside hooks.json when the guard belongs there, else null: it declares hooks, hooks.json has
 * none, and they aren't plain arrays (PreToolUse = [...]) that a table can't be added to. */
function codexToml(file) {
  const toml = join(dirname(file), "config.toml"),
    text = readText(toml)?.replace(BLOCK, "");
  if (!text || !/^[ \t]*\[\[?hooks[.\]]/m.test(text) || /^[ \t]*(PreToolUse|UserPromptSubmit)[ \t]*=/m.test(text))
    return null;
  let r;
  try {
    r = readJson(file);
  } catch {
    return null;
  } // the JSON path reports an invalid hooks.json
  if (r) strip(eventsOf("codex", file, r.o));
  return !r || !Object.keys(r.o.hooks).length ? toml : null;
}
/** Takes the guard's block out of the config.toml beside a Codex hooks.json: [["kept", path]], or [] if it had none. */
function untoml(file) {
  const toml = join(dirname(file), "config.toml"),
    text = readText(toml);
  if (text === null || !BLOCK.test(text)) return [];
  writeFileSync(toml, text.replace(BLOCK, ""));
  return [["kept", toml]];
}

/** Adds the guard for one agent (replacing an older copy). project: guard is relative to the project root.
 * Returns a problem message, or null. */
export function addHooks(format, file, guard, created, root, project = false) {
  if (format === "copilot")
    return (put(file, writeJson({ version: 1, hooks: entries(format, guard, project) }), created, root), null);
  if (format === "cline") return (put(file, clinePlugin(guard), created, root), null);
  const toml = format === "codex" ? codexToml(file) : null;
  if (toml) {
    removeHooks(format, file, created, root); // an older copy, in either file
    const text = readFileSync(toml, "utf8");
    writeFileSync(toml, text + (text.endsWith("\n") ? "" : "\n") + tomlBlock(entries(format, guard, project)));
    return null;
  }
  if (format === "codex") untoml(file); // hooks moved to hooks.json, so the guard's follow
  let r;
  try {
    r = readJson(file) ?? { o: fresh(format), look: NEW };
  } catch {
    return `${file} isn't valid JSON, so the guard wasn't added to it`;
  }
  // Cursor requires "version". https://cursor.com/docs/hooks
  if (format === "cursor" && r.o.version === undefined) r.o = { version: 1, ...r.o };
  const events = eventsOf(format, file, r.o);
  strip(events);
  for (const [event, list] of Object.entries(entries(format, guard, project)))
    events[event] = [...(Array.isArray(events[event]) ? events[event] : []), ...list];
  put(file, writeJson(r.o, r.look), created, root);
  return null;
}

/** Takes the guard out of one agent's hook file (and Codex's config.toml), deleting a file the install created once
 * nothing else is left. Returns [what, file] pairs: "removed", or "kept" when other hooks remain. */
export function removeHooks(format, file, created, root) {
  const out = format === "codex" ? untoml(file) : [];
  if (!existsSync(file)) return out;
  if (format === "copilot" || format === "cline") {
    if (OURS.test(readFileSync(file, "utf8"))) {
      rmSync(file);
      out.push(["removed", file]);
    }
    return out;
  }
  let r;
  try {
    r = readJson(file);
  } catch {
    return out;
  }
  if (!r || !OURS.test(JSON.stringify(r.o))) return out;
  const o = r.o;
  strip(eventsOf(format, file, o));
  // Devin's user config.json and Claude Code's settings.json hold other settings too: an emptied "hooks" key goes.
  if ((format === "devin" || format === "claude") && o.hooks && !Object.keys(o.hooks).length) delete o.hooks;
  const ours = created.includes(rel(root, file)),
    empty = JSON.stringify(o) === JSON.stringify(fresh(format));
  if (ours && empty) rmSync(file);
  else writeFileSync(file, writeJson(o, r.look));
  return [...out, [ours && empty ? "removed" : "kept", file]];
}

// Claude Code lists a switched-on plugin in settings.json's enabledPlugins as "name@marketplace": true.
// https://code.claude.com/docs/en/settings
export function pluginOn(claudeDir, name = NAME) {
  try {
    const on = JSON.parse(readFileSync(join(claudeDir, "settings.json"), "utf8").replace(/^\uFEFF/, "")).enabledPlugins;
    return !!on && Object.entries(on).some(([k, v]) => v === true && k.startsWith(`${name}@`));
  } catch {
    return false;
  }
}

/** Installs one target's extras. src: { commands: [[file, md]], subagents: [md] }. guard: false skips the hook (and
 * takes an older one out). Returns lines to print and problems. */
export function installExtras(t, { src, guard, force, scope, root, created, show, backup, known = null, wrote = {} }) {
  const lines = [],
    problems = [];
  const ref = p => (scope === "project" ? rel(root, p) : p.split("\\").join("/")); // a committed project install names its own files
  const skillRef = ref(join(t.skills, NAME)),
    guardRef = `${skillRef}/scripts/guard.mjs`;
  let pluginSaid = false;
  for (const x of t.extras) {
    if (x.kind === "mcp") continue; // bin/mcp-config.mjs installs these
    if (x.format === "claude" && pluginOn(dirname(x.path))) {
      if (!pluginSaid)
        lines.push(
          `skipped  the guard and subagents for Claude Code: the SEO Supervisor plugin is on, and has its own`,
        );
      pluginSaid = true;
      continue;
    }
    if (x.kind === "hooks") {
      if (!guard) {
        for (const [, f] of removeHooks(x.format, x.path, created, root))
          lines.push(`removed  the guard from ${show(f)} (--no-guard)`);
        continue;
      }
      const err = addHooks(x.format, x.path, guardRef, created, root, scope === "project" && !isAbsolute(guardRef));
      if (err) problems.push(err);
      else lines.push(`guard    ${show((x.format === "codex" && codexToml(x.path)) || x.path)}`);
      continue;
    }
    const files =
      x.kind === "commands"
        ? src.commands.flatMap(([f, md]) =>
            SKILLS.has(x.format) ? commandSkill(f, md, skillRef, x.format) : [commandFile(f, md, x.format)],
          )
        : src.subagents.map(md => subagentFile(md, x.format, skillRef)).filter(Boolean);
    const added = new Set(),
      theirs = new Set();
    for (const { name, text } of files) {
      const file = join(x.path, name);
      const folder = name.includes("/") && join(x.path, name.split("/")[0]);
      if (folder && theirs.has(folder)) continue;
      // The owner's own command file of that name: a skill of ours would hide it, so it's left out.
      const own = folder && x.was && join(x.was, `${name.split("/")[0]}.md`);
      if (own && existsSync(own) && !mine(readFileSync(own, "utf8"))) {
        if (!force) {
          problems.push(`${show(own)}: your own command has this name, so SEO Supervisor's is left out`);
          theirs.add(folder);
          continue;
        }
        backup?.(own, "it wasn't SEO Supervisor's");
        rmSync(own);
      }
      // A command skill's folder holding someone else's skill is skipped whole, or with --force replaced whole.
      const ours = existsSync(file) && mine(readFileSync(file, "utf8"));
      if (folder && name.endsWith("/SKILL.md") && !ours && existsSync(folder) && readdirSync(folder).length) {
        if (!force) {
          problems.push(`${show(folder)}: a different one exists (use --force to replace it)`);
          theirs.add(folder);
          continue;
        }
        backup?.(folder, "it wasn't SEO Supervisor's");
        rmSync(folder, { recursive: true, force: true });
      }
      if (existsSync(file) && !mine(readFileSync(file, "utf8")) && !force) {
        problems.push(`${show(file)}: a different one exists (use --force to replace it)`);
        continue;
      }
      if (existsSync(file) && !mine(readFileSync(file, "utf8"))) backup?.(file, "it wasn't SEO Supervisor's");
      else if (existsSync(file) && editedOurs(file, known, root))
        backup?.(file, "you changed it since it was installed");
      put(file, text, created, root);
      wrote[rel(root, file)] = hashOf(Buffer.from(text));
      added.add(name.split("/")[0].replace(/(\.agent)?\.(md|toml)$/, ""));
    }
    if (added.size)
      lines.push(
        `${x.kind === "commands" ? "commands" : "agents  "} ${[...added].map(n => (x.kind === "commands" ? "/" : "") + n).join(" ")}  (${show(x.path)})`,
      );
    const old = x.was ? dropOld(x, src, { root, known, backup }) : [];
    if (old.length)
      lines.push(`removed  ${old.map(f => "/" + basename(f, ".md")).join(" ")} from ${show(x.was)}  (now skills)`);
  }
  return { lines, problems };
}

const SKILLS = new Set(["skill", "claude-skill"]);
/** Removes our command files from where an earlier version put them (x.was); the owner's own stay. */
function dropOld(x, src, { root, known, backup }) {
  const gone = [];
  for (const f of [...src.commands.map(([n]) => n), ...RETIRED_COMMANDS.map(n => `${n}.md`)]) {
    const file = join(x.was, f);
    try {
      if (!mine(readFileSync(file, "utf8"))) continue;
      if (editedOurs(file, known, root)) backup?.(file, "you changed it since it was installed");
      rmSync(file);
      gone.push(file);
    } catch {}
  }
  return gone;
}

/** Removes one target's extras: its commands (current and retired names), subagents and guard entries. Returns
 * [what, file] pairs: "removed", or "kept" for a hook file that only lost the guard. */
export function removeExtras(t, { src, created, root, known = null, backup }) {
  const gone = [];
  for (const x of t.extras) {
    if (x.kind === "mcp") continue; // bin/mcp-config.mjs removes these
    if (x.kind === "hooks") {
      gone.push(...removeHooks(x.format, x.path, created, root));
      continue;
    }
    const names =
      x.kind === "commands"
        ? [...src.commands.map(([f]) => f), ...RETIRED_COMMANDS.map(n => `${n}.md`)].flatMap(f =>
            SKILLS.has(x.format)
              ? commandSkill(f, "", "", x.format).map(s => s.name)
              : [commandFile(f, "", x.format).name],
          )
        : src.subagents.map(md => subagentFile(md, x.format)?.name).filter(Boolean);
    if (x.was) gone.push(...dropOld(x, src, { root, known, backup }).map(f => ["removed", f]));
    for (const name of names) {
      const file = join(x.path, name);
      try {
        if (mine(readFileSync(file, "utf8"))) {
          if (editedOurs(file, known, root)) backup?.(file, "you changed it since it was installed");
          rmSync(file);
          gone.push(["removed", file]);
        }
      } catch {}
    }
  }
  return gone;
}
