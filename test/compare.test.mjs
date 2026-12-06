// The site beside a rival: numbers both crawls measured the same way, and the card that shows them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { compareCrawls } from "../skills/seo-supervisor/scripts/compare.mjs";

const crawl = (origin, pages, extra = {}) => ({ tool: "seo-supervisor-crawler", siteOrigin: origin, pages, ...extra });
const page = (o = {}) => ({
  status: 200,
  description: "d",
  h1Text: "h",
  mainWords: 400,
  schema: ["Organization"],
  ...o,
});

test("compare: the same measures for both sites, and which way is better", () => {
  const you = crawl(
    "https://you.example",
    [page(), page({ description: "" }), page({ noindex: true }), page({ status: 404 })],
    {
      findings: [{ severity: "high" }, { severity: "low" }],
    },
  );
  const them = crawl("https://www.rival.example", [page(), page({ schema: [], mainWords: 900 })], {
    aiBots: [{ bot: "GPTBot", robots: "blocked" }],
  });
  const r = compareCrawls(you, them);
  assert.equal(r.rival, "www.rival.example");
  const row = l => r.rows.find(x => x.label.startsWith(l));
  assert.deepEqual(row("Pages that can"), { label: "Pages that can be indexed", you: 2, them: 2 });
  assert.deepEqual(row("Pages with a meta"), {
    label: "Pages with a meta description (%)",
    you: 50,
    them: 100,
    better: "more",
  });
  assert.equal(row("Words").them, 400, "the middle page, the lower of two");
  assert.equal(row("Pages with structured").them, 50);
  assert.equal(row("AI crawlers").them, 1);
  assert.deepEqual(row("Blocker"), {
    label: "Blocker and high findings the crawl found",
    you: 1,
    them: 0,
    better: "less",
  });
});

test("compare.json beside the audit shows as a table on the Site tab", async () => {
  const { readFileSync, writeFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { SCRIPTS, SKILL, node, tmp } = await import("./helpers.mjs");
  const dir = tmp();
  writeFileSync(
    join(dir, "you.json"),
    JSON.stringify(crawl("https://you.example", [page({ description: "" }), page()])),
  );
  writeFileSync(join(dir, "them.json"), JSON.stringify(crawl("https://rival.example", [page(), page()])));
  await node([
    join(SCRIPTS, "compare.mjs"),
    "--crawl",
    join(dir, "you.json"),
    "--rival",
    join(dir, "them.json"),
    "--out",
    join(dir, "compare.json"),
  ]);
  writeFileSync(join(dir, "seo-audit.json"), readFileSync(join(SKILL, "examples", "sample-audit.json")));
  await node([join(SCRIPTS, "render-report.mjs"), join(dir, "seo-audit.json"), "--out", join(dir, "r.html")]);
  const html = readFileSync(join(dir, "r.html"), "utf8");
  assert.match(html, /You and rival\.example/);
  assert.match(
    html,
    /<td>Pages with a meta description \(%\)<\/td><td class="nw">50 <small class="behind">behind<\/small><\/td><td class="nw">100<\/td>/,
  );
});
