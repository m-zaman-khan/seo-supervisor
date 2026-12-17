// The topic coverage map, the site focus check, one question per page, and the link and pace advice: owner decisions
// and guidance, never a score.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, SKILL } from "./helpers.mjs";

const read = p => readFileSync(join(SKILL, p), "utf8");
const cmd = n => readFileSync(join(ROOT, "commands", `${n}.md`), "utf8");
/** A heading's text, up to the next heading of its level or higher. */
const section = (text, heading) => {
  const level = heading.match(/^#+/)[0].length,
    from = text.indexOf(`${heading}\n`);
  assert.ok(from >= 0, `has ${heading}`);
  const rest = text.slice(from + heading.length + 1),
    end = rest.search(new RegExp(`^#{1,${level}} `, "m"));
  return end < 0 ? rest : rest.slice(0, end);
};

test("the topic coverage map counts answered customer questions, on the owner's list, and is never a score", () => {
  const map = section(read("strategy.md"), "### The topic coverage map");
  for (const [re, what] of [
    [/7 of 10 answered/, "shows the count"],
    [/owner checks the list/i, "the owner confirms the questions before counting"],
    [/`searched`/, "labels a question with evidence"],
    [/`our suggestion`/, "labels a question without evidence"],
    [/A heading alone isn't an answer/, "reads the page before calling it answered"],
    [/never .*score/i, "not a score"],
    [/not per wording/, "one question per need, not per wording"],
    [/INTENT-05/, "gaps are the owner's decision"],
    [/CONTENT-11/, "no page for every variation"],
  ])
    assert.match(map, re, what);
  assert.match(read("strategy.md"), /`seo-audit\/topic-coverage\.md`/);
});

test("the site focus check lists pages for the owner to decide on, with their numbers", () => {
  const focus = section(read("strategy.md"), "### The site focus check");
  assert.match(focus, /"Does your site have a primary purpose or focus\?"/);
  assert.match(focus, /one sentence/, "the site's purpose is stated and shown to the owner");
  assert.match(focus, /If in doubt, leave it off/);
  assert.match(focus, /clicks/);
  assert.match(focus, /owner decides/i);
  assert.match(focus, /isn't a penalty/);
  assert.match(read("site-types/content.md").split("### BLOG-08 ·")[1], /site focus check/);
});

test("briefs and new pages keep to one question, and plan links in both directions", () => {
  const s = read("strategy.md"),
    write = read("write.md");
  assert.match(section(s, "#### Outline"), /the page's one question/);
  assert.match(write, /the page's one question/);
  assert.match(cmd("seo-brief"), /one question/);
  assert.match(cmd("seo-write"), /one question/);
  const links = section(s, "#### Internal links in and out");
  assert.match(links, /no set number/);
  assert.match(links, /\*\*In:\*\*/);
  assert.match(links, /\*\*Out:\*\*/);
  assert.match(write, /links to add on older pages/, "the draft ends with the links that should point to it");
});

test("grow mode reads the map, suggests a pace the owner can keep, and hands new pages to write mode", () => {
  const grow = read("grow.md");
  assert.match(section(grow, "## Stage 0 · Take stock"), /`seo-audit\/topic-coverage\.md`/);
  assert.match(section(grow, "## Stage 2 · What they search for"), /topic coverage map/);
  const plan = grow.split("## Stage 4 ·")[1].split("\n## Stage 5")[0];
  assert.match(plan, /pace the owner can keep/);
  assert.match(plan, /don't say it lifts rankings/);
  assert.match(grow.split("## Stage 5 ·")[1].split("\n## Stage 6")[0], /\/seo-write/);
  assert.match(cmd("seo-grow"), /which topics are we missing\?/);
  assert.match(read("SKILL.md"), /"which topics are we missing\?"/);
});

test("links by meaning and one name for each thing: the agent judges, the script proves, the owner decides", () => {
  const s = read("strategy.md"),
    links = section(s, "### Links by meaning"),
    names = section(s, "### One name for each thing");
  for (const t of [links, names]) {
    assert.match(t, /topic-facts\.mjs/, "the facts come from the script");
    assert.match(t, /question box/, "the owner picks");
    assert.match(t, /[Nn]ever say/, "no ranking claim");
  }
  assert.match(links, /different words/);
  assert.match(links, /would want the second/, "a reason for the reader, not only a shared subject");
  assert.match(links, /LINK-05/);
  assert.match(names, /never count by eye/i);
  assert.match(names, /can stay in the text/, "variation in the text is natural");
  assert.match(names, /are different services/, "near names aren't merged");
  assert.match(names, /Defend the top 3/);
  assert.match(read("SKILL.md"), /"semantic SEO"/, "people ask for it by this name");
  assert.match(cmd("seo-grow"), /topic-facts\.mjs/);
  assert.match(read("grow.md"), /Links by meaning/);
  const readme = readFileSync(join(ROOT, "README.md"), "utf8"),
    semantic = section(readme, "## Semantic SEO");
  for (const part of ["Topic coverage", "Site focus", "Links by meaning", "One name for each thing"])
    assert.ok(semantic.includes(`| ${part} |`), `the README names ${part}`);
  assert.match(semantic, /never change the score/);
  assert.match(semantic, /no "semantic score"/);
  for (const f of ["package.json", "mcp/package.json", ".claude-plugin/plugin.json"])
    assert.ok(JSON.parse(readFileSync(join(ROOT, f), "utf8")).keywords.includes("semantic-seo"), f);
});
