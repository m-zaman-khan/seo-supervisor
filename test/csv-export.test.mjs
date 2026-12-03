import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { SCRIPTS, SKILL, node, tmp } from "./helpers.mjs";
import { parseCsv } from "../skills/seo-supervisor/scripts/lib/csv.mjs";

test("render-report --csv writes the findings and the pages as spreadsheets, page text guarded", async () => {
  const dir = tmp(),
    data = JSON.parse(readFileSync(join(SKILL, "examples", "sample-audit.json"), "utf8"));
  data.pages = [
    {
      url: "https://security.example/",
      status: 200,
      title: "=cmd|' /C calc'!A0",
      description: "Home",
      h1Text: "Hi",
      words: 300,
      inSitemap: true,
    },
    { url: "https://security.example/r/8f2k1/", status: 200, title: "Report", noindex: false, words: 40 },
  ];
  data.traffic = { "/": { clicks: 12, impressions: 400 } };
  writeFileSync(join(dir, "a.json"), JSON.stringify(data));
  await node([
    join(SCRIPTS, "render-report.mjs"),
    join(dir, "a.json"),
    "--out",
    join(dir, "r.html"),
    "--csv",
    join(dir, "csv"),
  ]);
  const findings = parseCsv(readFileSync(join(dir, "csv", "findings.csv"), "utf8"));
  assert.equal(findings.length, data.findings.length);
  assert.ok(findings.every(f => f.id && f.severity && f.title));
  assert.match(findings[0]["first page"], /^https:\/\//);
  const pages = parseCsv(readFileSync(join(dir, "csv", "pages.csv"), "utf8"));
  assert.equal(pages[0].title, "'=cmd|' /C calc'!A0", "a formula in a title stays text");
  assert.equal(pages[0].clicks, "12");
  assert.equal(pages[1].clicks, "");
  // Without --csv nothing extra is written.
  await node([join(SCRIPTS, "render-report.mjs"), join(dir, "a.json"), "--out", join(dir, "r2.html")]);
  assert.equal(existsSync(join(dir, "findings.csv")), false);
});
