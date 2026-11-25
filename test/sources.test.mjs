// test/sources/check.mjs, the maintainers' watch on cited pages, without the network: what counts as cited, and how a
// read is compared with seen.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmp } from "./helpers.mjs";
import { check, cited } from "./sources/check.mjs";

test("cited pages: links in docs and data, bare links to a host also cited in full, and links in code comments only", () => {
  const root = tmp(),
    put = (p, s) => {
      mkdirSync(join(root, p, ".."), { recursive: true });
      writeFileSync(join(root, p), s);
    };
  put(
    "skills/s/rules/a.md",
    [
      "LCP ≤ 2.5 s (https://developers.google.com/search/docs/appearance/core-web-vitals#lcp, read 22 Nov).",
      "CLS is a burst (web.dev/articles/cls, read 22 Nov 2026), see **https://web.dev/articles/inp**.",
      "Not a citation: https://www.example.com/page, https://staging.security.example/x, http://localhost:3000/.",
      "A template: https://www.googleapis.com/webmasters/v3/sites/${site}, the console at https://console.cloud.google.com/apis.",
      "```json",
      '{ "@context": "https://schema.org", "@type": "https://schema.org/Product" }',
      "```",
      "Also `https://example.org/in-code` and seo-audit/keyword-ideas.json.",
    ].join("\n"),
  );
  put(
    "skills/s/scripts/b.mjs",
    [
      "// https://developers.google.com/search/docs/crawling-indexing/robots/intro",
      " * https://schema.org/Attorney",
      'const API = "https://searchconsole.googleapis.com/v1/urlInspection";',
      'fetch("https://web.dev/not-cited-in-code");',
    ].join("\n"),
  );
  put("skills/s/scripts/data/bots.json", '[{ "doc": "https://platform.openai.com/docs/bots" }]');
  put("skills/s/scripts/data/schema-vocab.json", '["https://schema.org/Thing"]');
  put("commands/c.md", "See https://web.dev/articles/cls.");
  const c = cited(root);
  assert.deepEqual([...c.keys()].sort(), [
    "https://developers.google.com/search/docs/appearance/core-web-vitals",
    "https://developers.google.com/search/docs/crawling-indexing/robots/intro",
    "https://platform.openai.com/docs/bots",
    "https://schema.org/Attorney",
    "https://web.dev/articles/cls",
    "https://web.dev/articles/inp",
  ]);
  assert.deepEqual([...c.get("https://web.dev/articles/cls")].sort(), ["commands/c.md", "skills/s/rules/a.md"]);
});

test("a read against seen.json: changed, new, unreadable, changing on every load and no longer cited", async () => {
  const seen = {
    "https://a.dev/same": { sha256: "1", read: "2026-11-01" },
    "https://a.dev/changed": { sha256: "1", read: "2026-11-01" },
    "https://a.dev/noisy": { sha256: "1", read: "2026-11-01" },
    "https://a.dev/down": { sha256: "1", read: "2026-11-01" },
    "https://a.dev/dropped": { sha256: "1", read: "2026-11-01" },
  };
  const loads = new Map();
  const get = async url => {
    const n = (loads.get(url) || 0) + 1;
    loads.set(url, n);
    if (url.endsWith("/down")) return { error: "HTTP 503" };
    if (url.endsWith("/noisy")) return { sha256: String(n + 1) };
    return { sha256: url.endsWith("/same") ? "1" : "2" };
  };
  const urls = ["same", "changed", "noisy", "down", "new"].map(p => `https://a.dev/${p}`);
  const r = await check(urls, seen, get, "2026-11-25");
  assert.deepEqual(r.changed, ["https://a.dev/changed"]);
  assert.deepEqual(r.fresh, ["https://a.dev/new"]);
  assert.deepEqual(r.failed, [["https://a.dev/down", "HTTP 503"]]);
  assert.deepEqual(r.unstable, ["https://a.dev/noisy"]);
  assert.deepEqual(r.gone, ["https://a.dev/dropped"]);
  assert.equal(loads.get("https://a.dev/changed"), 2, "a changed page is read twice, so noise isn't reported");
  assert.equal(loads.get("https://a.dev/same"), 1);
  assert.deepEqual(r.record, {
    "https://a.dev/changed": { sha256: "2", read: "2026-11-25" },
    "https://a.dev/down": { sha256: "1", read: "2026-11-01" },
    "https://a.dev/new": { sha256: "2", read: "2026-11-25" },
    "https://a.dev/noisy": { sha256: "3", read: "2026-11-25" },
    "https://a.dev/same": { sha256: "1", read: "2026-11-01" },
  });
});
