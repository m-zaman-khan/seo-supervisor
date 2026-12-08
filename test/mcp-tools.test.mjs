import { test } from "node:test";
import assert from "node:assert/strict";
import { tmp } from "./helpers.mjs";
import { SKIP, connectClient } from "./mcp-client.mjs";

const NINE = [
  "seo_audit",
  "seo_results",
  "seo_writing",
  "seo_save",
  "seo_verify_fix",
  "seo_outside_checks",
  "seo_outside_data",
  "seo_connect",
  "seo_submit_sitemap",
];

test(
  "tools/list gives the nine tools in a fixed order, each labelled and under 4,096 characters",
  { skip: SKIP },
  async () => {
    for (const era of ["legacy", "modern"]) {
      const client = await connectClient(era);
      const { tools } = await client.listTools();
      assert.deepEqual(
        tools.map(t => t.name),
        NINE,
        era,
      );
      for (const t of tools) {
        assert.ok(t.title, `${t.name} has a title`);
        assert.equal(typeof t.annotations?.readOnlyHint, "boolean", `${t.name} readOnlyHint`);
        assert.equal(typeof t.annotations?.openWorldHint, "boolean", `${t.name} openWorldHint`);
        assert.ok(t.description.length < 4096, `${t.name}: ${t.description.length} characters`);
      }
      await client.close();
    }
  },
);

test("--read-only lists only the audit, the results and the writing help", { skip: SKIP }, async () => {
  const client = await connectClient("legacy", ["--read-only"]);
  assert.deepEqual(
    (await client.listTools()).tools.map(t => t.name),
    ["seo_audit", "seo_results", "seo_writing"],
  );
  await client.close();
});

test("seo_submit_sitemap without a Google sign-in says how to connect, and sends nothing", { skip: SKIP }, async () => {
  const home = tmp("seo-supervisor-sitemap-");
  const client = await connectClient("legacy", [], { SEO_SUPERVISOR_HOME: home, HOME: home, USERPROFILE: home });
  const r = await client.callTool({
    name: "seo_submit_sitemap",
    arguments: { site: "https://www.example.com", sitemap: "https://www.example.com/sitemap.xml" },
  });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /seo_connect/);
  await client.close();
});
