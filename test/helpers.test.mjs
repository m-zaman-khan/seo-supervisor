import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { node, ROOT } from "./helpers.mjs";

test("helpers: tmp() folders are removed when the test process exits", async () => {
  const url = new URL("./helpers.mjs", import.meta.url).href;
  const { stdout } = await node(
    [
      "--input-type=module",
      "-e",
      `import { tmp } from ${JSON.stringify(url)}; const d = tmp(); (await import("node:fs")).writeFileSync(d + "/x.txt", "x"); console.log(d);`,
    ],
    { cwd: ROOT },
  );
  const dir = stdout.trim();
  assert.ok(dir.includes("seo-supervisor-test-"), dir);
  assert.equal(existsSync(dir), false, "the folder outlived its process");
});
