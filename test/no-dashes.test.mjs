// The owner's rule: nothing the tool tells an AI to write, and no example it gives, uses an em or en dash. A dash named
// as a character inside `code` is fine.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { ROOT } from "./helpers.mjs";

const SKILL = join(ROOT, "skills", "seo-supervisor");
const mdFiles = dir =>
  readdirSync(dir).flatMap(f => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "scripts" || f === "node_modules" ? [] : mdFiles(p);
    return f.endsWith(".md") && !/^sample-report\.md$/.test(f) ? [p] : [];
  });

test("the guidance and examples an AI reads have no em or en dashes", () => {
  const files = [
    ...mdFiles(SKILL),
    ...mdFiles(join(ROOT, "commands")),
    join(ROOT, "plugins", "seo-supervisor-tools", "skills", "seo-supervisor-tools", "SKILL.md"),
    join(ROOT, "mcp", "instructions.mjs"),
  ];
  const found = files.flatMap(f =>
    readFileSync(f, "utf8")
      .split("\n")
      .flatMap((line, i) =>
        /[—–]/.test(line.replace(/`[^`]*`/g, "")) ? [`${relative(ROOT, f)}:${i + 1}: ${line.trim().slice(0, 90)}`] : [],
      ),
  );
  assert.deepEqual(found, []);
});
