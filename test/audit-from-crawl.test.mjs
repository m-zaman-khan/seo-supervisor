import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SCRIPTS, node, tmp } from "./helpers.mjs";
import { auditFromCrawl } from "../skills/seo-supervisor/scripts/audit-from-crawl.mjs";

const crawl = {
  tool: "seo-supervisor-crawler",
  version: "3.2.0",
  crawledAt: "2026-12-09T10:00:00.000Z",
  startUrl: "https://www.example.com/",
  siteOrigin: "https://www.example.com",
  stats: { fetched: 3, capped: false, htmlPages: 3 },
  findings: [
    {
      check: "title-missing",
      rule: "META-01",
      severity: "high",
      category: "Metadata",
      title: "1 page(s) have no title",
      what: "Found on `https://www.example.com/a/`.",
      why: "w",
      fix: "f",
      evidence: [{ url: "https://www.example.com/a/", detail: "no <title>" }],
      count: 1,
    },
    {
      check: "no-hsts",
      rule: "TRUST-03",
      severity: "low",
      category: "Trust & security",
      title: "No HSTS header",
      what: "w",
      why: "w",
      fix: "f",
      evidence: [],
      count: 1,
    },
  ],
  passed: [{ rule: "URL-04", title: "Canonicals", category: "URLs & canonicals", source: "crawler" }],
  notChecked: [{ area: "Core Web Vitals field data", reason: "No PageSpeed key." }],
  notes: ["A note from the crawl."],
  speed: { pages: [] },
  trustSignals: { about: true },
  images: { count: 2 },
  aiBots: { blocked: [] },
  platform: { name: "Wix" },
  pages: [{ url: "https://www.example.com/" }],
};

test("auditFromCrawl keeps every finding with stable ids and copies the crawl's data", () => {
  const a = auditFromCrawl(crawl, "2026-12-09");
  assert.deepEqual(
    a.findings.map(f => f.id),
    ["F-001", "F-002"],
  );
  assert.equal(a.findings[0].check, "title-missing");
  assert.equal(a.findings[0].status, "open");
  assert.deepEqual(a.passed, crawl.passed);
  assert.deepEqual(a.notChecked, crawl.notChecked);
  assert.deepEqual(a.speed, crawl.speed);
  assert.deepEqual(a.trustSignals, crawl.trustSignals);
  assert.deepEqual(a.images, crawl.images);
  assert.deepEqual(a.aiBots, crawl.aiBots);
  assert.equal(a.platform.name, "Wix");
  assert.equal(a.run.mode, "audit");
  assert.equal(a.run.scope, "live");
  assert.equal(a.run.date, "2026-12-09");
  assert.equal(a.run.pagesCrawled, 3);
  assert.equal(a.site.url, "https://www.example.com");
  assert.ok(a.summary.length > 10);
  assert.equal(a.pages, undefined, "pages stay in the crawl file");
});

test("the script writes the audit, refuses to overwrite one, and the report renders it as a full audit", async () => {
  const dir = tmp();
  const c = join(dir, "seo-crawl.json"),
    out = join(dir, "seo-audit.json");
  writeFileSync(c, JSON.stringify(crawl));
  await node([join(SCRIPTS, "audit-from-crawl.mjs"), "--crawl", c, "--out", out]);
  assert.equal(JSON.parse(readFileSync(out, "utf8")).findings.length, 2);
  await assert.rejects(node([join(SCRIPTS, "audit-from-crawl.mjs"), "--crawl", c, "--out", out]), /already exists/);
  const r = await node([join(SCRIPTS, "render-report.mjs"), out, "--out", join(dir, "report.html")]);
  assert.doesNotMatch(r.stdout, /Crawler checks only/);
});
