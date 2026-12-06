// The one-page summary for a potential client: score, verdict, the first five fixes, and the sender's name.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SCRIPTS, SKILL, node, tmp } from "./helpers.mjs";

test("prospect: the first fixes in the report's order, the sender's name, and nothing unescaped", async () => {
  const dir = tmp(),
    a = JSON.parse(readFileSync(join(SKILL, "examples", "sample-audit.json"), "utf8"));
  a.run = { ...a.run, scope: "live" };
  writeFileSync(join(dir, "seo-audit.json"), JSON.stringify(a));
  await node([
    join(SCRIPTS, "prospect.mjs"),
    "--audit",
    join(dir, "seo-audit.json"),
    "--prepared-by",
    "Zara <Studio>",
    "--contact",
    "zara@example.com",
  ]);
  const html = readFileSync(join(dir, "prospect.html"), "utf8");
  assert.match(html, /Prepared by Zara &lt;Studio&gt; · zara@example\.com/);
  assert.match(html, /<h2>The first (?:fix|\d fixes)<\/h2>/);
  assert.ok((html.match(/<li><b>/g) || []).length <= 5);
  assert.match(html, /From the live site only/);
  assert.match(html, /Content-Security-Policy" content="default-src 'none'; style-src 'sha256-/);
  await assert.rejects(node([join(SCRIPTS, "prospect.mjs"), "--audit", join(dir, "seo-audit.json")]), e =>
    /prepared-by/.test(e.stderr),
  );
});
