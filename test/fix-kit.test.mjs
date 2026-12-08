// The fix kit: for an audit of a live site whose code isn't here, files to paste into the website builder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { SCRIPTS, SKILL, node, tmp } from "./helpers.mjs";
import { parseCsv } from "../skills/seo-supervisor/scripts/lib/csv.mjs";

const audit = () => {
  const a = JSON.parse(readFileSync(join(SKILL, "examples", "sample-audit.json"), "utf8"));
  a.run = { ...a.run, scope: "live" };
  a.pages = [
    { url: "https://security.example/", status: 200, title: "Home", description: "" },
    { url: "https://security.example/old/", status: 404, title: null },
  ];
  a.findings = [
    {
      id: "F-101",
      rule: "META-02",
      severity: "medium",
      status: "open",
      title: "Pages have no meta description",
      fix: "Write one",
      evidence: [{ url: "https://security.example/" }],
    },
    {
      id: "F-102",
      rule: "URL-07",
      severity: "high",
      status: "open",
      title: "Old pages answer 404",
      fix: "Redirect",
      evidence: [{ url: "https://security.example/old/", detail: "404 · suggested: https://security.example/new/" }],
    },
    {
      id: "F-103",
      rule: "SCHEMA-02",
      severity: "medium",
      status: "open",
      title: "No Organization schema",
      fix: "Add it",
      evidence: [{ url: "https://security.example/" }],
    },
  ];
  return a;
};

test("fix-kit: titles, redirects, the to-do lists and the builder's steps, from the audit and the crawl's guess", async () => {
  const dir = tmp();
  writeFileSync(join(dir, "seo-audit.json"), JSON.stringify(audit()));
  // The crawl beside the audit carries the platform guess.
  writeFileSync(
    join(dir, "seo-crawl.json"),
    JSON.stringify({
      tool: "seo-supervisor-crawler",
      crawledAt: new Date().toISOString(),
      siteOrigin: "https://security.example",
      platform: { name: "WordPress", plugin: "Yoast SEO" },
    }),
  );
  await node([join(SCRIPTS, "fix-kit.mjs"), "--audit", join(dir, "seo-audit.json")]);
  const kit = join(dir, "fix-kit");
  const titles = parseCsv(readFileSync(join(kit, "titles-and-descriptions.csv"), "utf8"));
  assert.equal(titles.length, 1);
  assert.equal(titles[0].page, "https://security.example/");
  assert.match(titles[0].problems, /no meta description/);
  const moves = parseCsv(readFileSync(join(kit, "redirects.csv"), "utf8"));
  assert.deepEqual(
    [moves[0]["old address"], moves[0]["new address"]],
    ["https://security.example/old/", "https://security.example/new/"],
  );
  assert.ok(existsSync(join(kit, "findings.csv")) && existsSync(join(kit, "pages.csv")));
  const readme = readFileSync(join(kit, "README.md"), "utf8");
  assert.match(readme, /WordPress, with Yoast SEO, guessed/);
  assert.match(readme, /## Where it goes in WordPress/);
  assert.match(readme, /## Where it goes in Yoast SEO/);
  assert.doesNotMatch(readme, /## Where it goes in Shopify/);
  assert.match(readme, /No Organization schema/);
});

test("fix-kit: --platform overrides the guess, and with no guess every builder's steps are listed", async () => {
  const dir = tmp();
  writeFileSync(join(dir, "seo-audit.json"), JSON.stringify(audit()));
  await node([join(SCRIPTS, "fix-kit.mjs"), "--audit", join(dir, "seo-audit.json"), "--platform", "squarespace"]);
  let readme = readFileSync(join(dir, "fix-kit", "README.md"), "utf8");
  assert.match(readme, /\*\*Built with:\*\* Squarespace\./);
  assert.match(readme, /can't be edited/);
  await node([join(SCRIPTS, "fix-kit.mjs"), "--audit", join(dir, "seo-audit.json"), "--out", join(dir, "k2")]);
  readme = readFileSync(join(dir, "k2", "README.md"), "utf8");
  for (const n of ["WordPress", "Shopify", "Wix", "Squarespace", "Webflow"])
    assert.match(readme, new RegExp(`Where it goes in ${n}`));
  await assert.rejects(
    node([join(SCRIPTS, "fix-kit.mjs"), "--audit", join(dir, "seo-audit.json"), "--platform", "joomla"]),
    e => /takes WordPress/.test(e.stderr),
  );
});

test("fix-kit keeps the new titles and descriptions already written, for pages still in the kit", async () => {
  const dir = tmp();
  writeFileSync(join(dir, "seo-audit.json"), JSON.stringify(audit()));
  const out = join(dir, "fix-kit"),
    csv = join(out, "titles-and-descriptions.csv");
  await node([join(SCRIPTS, "fix-kit.mjs"), "--audit", join(dir, "seo-audit.json"), "--out", out]);
  const rows = parseCsv(readFileSync(csv, "utf8"));
  assert.ok(rows.length);
  const page = rows[0].page;
  const edited = readFileSync(csv, "utf8").replace(
    /,,\r?\n/,
    ",Written by the owner,A description written by the owner.\n",
  );
  writeFileSync(csv, edited);
  await node([join(SCRIPTS, "fix-kit.mjs"), "--audit", join(dir, "seo-audit.json"), "--out", out]);
  const again = parseCsv(readFileSync(csv, "utf8")).find(r => r.page === page);
  assert.equal(again["new title"], "Written by the owner");
  assert.equal(again["new description"], "A description written by the owner.");
});
