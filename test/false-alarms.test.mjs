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

test("lab speed: Lighthouse's live slow-4G preset, and TBT from FCP by each long task's part over 50 ms", async () => {
  const { SLOW_4G, LAB_READ } = await import("../skills/seo-supervisor/scripts/checks/chrome-load.mjs");
  // Lighthouse's DevTools mobile preset: 562.5 ms, 1,474.56 Kbps down, 675 Kbps up (docs/throttling.md).
  assert.deepEqual(SLOW_4G, {
    offline: false,
    latency: 562.5,
    downloadThroughput: (1474.56 * 1024) / 8,
    uploadThroughput: (675 * 1024) / 8,
  });
  globalThis.__seoLab = {
    lcp: 2400,
    fcp: 1000,
    shifts: [],
    tbt: 0,
    // Before FCP: none of it counts. Across FCP: only its part after FCP (150 ms, so 100). After: 90 → 40; 40 → 0.
    tasks: [
      [100, 300],
      [950, 200],
      [1200, 90],
      [1500, 40],
    ],
  };
  try {
    assert.equal((await eval(LAB_READ)).tbt, 140);
  } finally {
    delete globalThis.__seoLab;
  }
});
