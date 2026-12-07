// Crawler checks that fired on healthy pages in a real audit, each settled by a better reading of the page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createFindings } from "../skills/seo-supervisor/scripts/lib/findings.mjs";
import { CHECKS, RULES } from "../skills/seo-supervisor/scripts/crawl/catalog.mjs";
import { settleLazyLcp } from "../skills/seo-supervisor/scripts/crawl/outside.mjs";

test("lazy-lcp: the lab load's LCP element overrules the guess from the HTML", () => {
  const { findings, add } = createFindings(CHECKS, s => s, RULES);
  add("lazy-lcp", "https://x.example/", "/integrations/logo.svg");
  add("lazy-lcp", "https://x.example/about", "/img/team.jpg");
  add("lazy-lcp", "https://x.example/blog", "/img/hero.jpg");
  add("lazy-lcp", "https://x.example/unmeasured", "/img/a.jpg");
  const settled = settleLazyLcp(findings, [
    { url: "https://x.example/", lcpNode: { tag: "p", url: "" } }, // text: not a lazy main image
    { url: "https://x.example/about", lcpNode: { tag: "img", url: "https://x.example/img/office.jpg" } }, // another image
    { url: "https://x.example/blog", lcpNode: { tag: "img", url: "https://x.example/img/hero.jpg" } }, // the lazy one
  ]);
  assert.deepEqual(settled, ["https://x.example/", "https://x.example/about"]);
  const f = findings.get("lazy-lcp");
  assert.equal(f.count, 2);
  assert.deepEqual(
    f.evidence.map(e => e.url),
    ["https://x.example/blog", "https://x.example/unmeasured"],
  );
  // All taken back: the finding goes.
  settleLazyLcp(findings, [
    { url: "https://x.example/blog", lcpNode: { tag: "h1" } },
    { url: "https://x.example/unmeasured", lcpNode: { tag: "p" } },
  ]);
  assert.equal(findings.has("lazy-lcp"), false);
});
