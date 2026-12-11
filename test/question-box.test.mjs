// Every question to the owner goes in the agent's question box, in every command, guide and subagent: an owner who
// skims the summary still sees it. A closed box is never a yes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT, SKILL } from "./helpers.mjs";
import { INSTRUCTIONS } from "../mcp/instructions.mjs";

const read = (...p) => readFileSync(join(...p), "utf8");
const skill = read(SKILL, "SKILL.md");
const part = (text, heading) => {
  const at = text.indexOf(`\n${heading}\n`);
  assert.ok(at >= 0, `has ${heading}`);
  const level = heading.match(/^#+/)[0].length;
  const rest = text.slice(at + heading.length + 2);
  const end = rest.search(new RegExp(`^#{1,${level}} `, "m"));
  return end < 0 ? rest : rest.slice(0, end);
};

test("SKILL.md says how to ask: the box, standing on its own, with a way out, and no answer is a no", () => {
  const ask = part(skill, "## Asking the owner");
  for (const [re, what] of [
    [/Every question goes in the question box/, "every question"],
    [/`AskUserQuestion`/, "names Claude Code's tool"],
    [/whatever tool this agent has/, "other agents use their own"],
    [/read nothing else/, "stands on its own"],
    [/2 to 4 choices/, "the box's limits"],
    [/"Not now"/, "a way out"],
    [/tick several/, "lists"],
    [/already answers/, "never asks twice"],
    [/never counts as a yes/, "a closed box or a timeout"],
    [/keep working while a question is open/, "Cursor's tool doesn't stop the agent"],
    [/[Kk]eys and passwords/, "never in the box"],
    [/numbered list/, "agents without a box"],
    [/CI/, "nobody there to answer"],
    [/Subagents can't open the box/, "the main agent asks for them"],
  ])
    assert.match(ask, re, what);
  const risky = ask.split("\n").find(l => /Risky steps/.test(l));
  assert.match(risky, /a question each/);
  assert.match(risky, /"fix all"/, "never bundled into a bigger yes");
  assert.ok(skill.indexOf("## Asking the owner") < skill.indexOf("## Workflow"), "read before any mode starts");
});

test("every command asks in the box and finishes with one", () => {
  const files = readdirSync(join(ROOT, "commands")).filter(f => f.endsWith(".md"));
  assert.equal(files.length, 11);
  for (const f of files) {
    const line = read(ROOT, "commands", f)
      .split("\n")
      .find(l => l.startsWith("**Questions go in the question box**"));
    assert.ok(line, `${f} says so`);
    assert.match(line, /`AskUserQuestion` in Claude Code/, f);
    assert.match(line, /Asking the owner/, f);
    assert.match(line, /Finish with one: /, `${f} names its next steps`);
    assert.match(line, /"Stop here"|"Not now"/, `${f} gives a way out`);
  }
});

test("the steps with the most to ask say what goes in the box", () => {
  for (const [text, re, what] of [
    [skill, /Which of these do you use\?/, "connections, ticked together"],
    [skill, /Let me pick/, "outside checks"],
    [part(skill, "### 5. Fix (fix mode only)"), /one question each in the box/, "risky fixes and decisions"],
    [part(skill, "### 4. Write the report"), /question box/, "after an audit"],
    [read(SKILL, "planning.md"), /question box/, "plan approval"],
    [read(SKILL, "grow.md"), /question box/, "missing data, picks and where to start"],
    [read(SKILL, "audience.md"), /question box/, "audiences"],
    [read(SKILL, "rewrite.md"), /question box/, "which paragraphs"],
    [read(SKILL, "write.md"), /question box/, "the brief's OK"],
    [read(SKILL, "strategy.md"), /question box/, "topics, ideas and competitors"],
  ])
    assert.match(text, re, what);
  assert.doesNotMatch(read(SKILL, "planning.md"), /yes or no to each numbered item/, "no typed list of answers");
});

test("subagents hand back their questions with choices", () => {
  for (const a of ["seo-auditor.md", "seo-reviewer.md"])
    assert.match(read(ROOT, "agents", a), /can't ask the owner anything[\s\S]*2 to 4 choices/, a);
});

test("the chat apps get the same rule, before anything an app might cut off", () => {
  assert.match(INSTRUCTIONS, /Every question/);
  assert.match(INSTRUCTIONS, /never a yes/);
  assert.ok(INSTRUCTIONS.length < 4096, `${INSTRUCTIONS.length} characters`);
  for (const t of ["choices to click", "Never ask for an API key"])
    assert.ok(INSTRUCTIONS.indexOf(t) < 2048, `${t}: older Claude Code versions read 2,048 characters`);
});
