// Write mode (/seo-write): a new page or post from a brief, in the owner's facts, checked before the owner sees it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, SKILL } from "./helpers.mjs";

const read = p => readFileSync(join(ROOT, p), "utf8");

test("/seo-write runs the skill in write mode, from a brief, and only writes a draft", () => {
  const cmd = read("commands/seo-write.md");
  assert.match(cmd, /\*\*seo-supervisor\*\* skill in \*\*write\*\* mode/);
  assert.match(cmd, /Follow `write\.md` exactly/);
  assert.match(cmd, /seo-audit\/drafts\//);
  assert.match(cmd, /content-scan\.mjs \*\)/, "the draft check runs without a prompt");
  assert.match(cmd, /\/seo-brief/);
  assert.match(cmd, /\/seo-rewrite/);
});

test("write.md: brief first, the owner's facts only, the edit order, the draft check, never published", () => {
  const w = readFileSync(join(SKILL, "write.md"), "utf8");
  for (const [re, what] of [
    [/seo-audit\/briefs\//, "starts from a brief"],
    [/\[owner: …\]/, "missing facts are placeholders"],
    [/Read the voice first/, "learns the voice as rewrite mode does"],
    [/content-scan\.mjs --md .*--draft/, "runs the draft check"],
    [/no em or en dashes/i, "the owner's dash rule"],
    [/could a model have written/i, "the commodity test"],
    [/seo-audit\/drafts\/<slug>\.md/, "where the draft goes"],
    [/[Nn]ever publish/, "never published by the agent"],
    [/CONTENT-06/, "answer first"],
    [/BLOG-08/, "who, how and sources"],
  ])
    assert.match(w, re, what);
});

test("SKILL.md routes writing a new page to write mode", () => {
  const s = readFileSync(join(SKILL, "SKILL.md"), "utf8");
  assert.match(s, /\| \*\*write\*\* \|/);
  assert.match(s, /Writing a new page or post: `\/seo-write`/);
  assert.match(s, /write\.md/);
});
