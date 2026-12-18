import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { ROOT, tmp } from "./helpers.mjs";
import { serve } from "./serve.mjs";
import { SKIP, connectClient } from "./mcp-client.mjs";

let site, empty, client, reports;
const text = r => r.content.map(c => c.text).join("\n");
const call = (name, args) => client.callTool({ name, arguments: args });

before(async () => {
  if (SKIP) return;
  site = await serve(join(ROOT, "test", "fixture-site"));
  empty = await serve(tmp());
  reports = join(tmp(), "Zaman Khan", "SEO Supervisor");
  client = await connectClient("legacy", [], {
    SEO_SUPERVISOR_REPORTS: reports,
    SEO_SUPERVISOR_NO_PAUSES: "1",
    SEO_SUPERVISOR_NO_OPEN: "1",
  });
});
after(async () => {
  await client?.close();
  site?.close?.();
  empty?.close?.();
});

async function finished(siteUrl, id, ms = 150000) {
  const end = Date.now() + ms;
  for (;;) {
    const r = await call("seo_results", { action: "status", site: siteUrl, id });
    if (!/Still running/.test(text(r)) || Date.now() > end) return r;
    await new Promise(res => setTimeout(res, 300));
  }
}
const idOf = r => text(r).match(/\bid ([\w-]{8})\b/)?.[1];

test(
  "a quick audit runs in the background and status reports the result",
  { skip: SKIP, timeout: 200000 },
  async () => {
    const started = await call("seo_audit", { action: "start", site: site.url });
    assert.equal(started.isError, false, text(started));
    const id = idOf(started);
    assert.ok(id, text(started));
    const done = await finished(site.url, id);
    const t = text(done);
    assert.equal(done.isError, false, t);
    assert.match(t, /SEO health score: \d+\/100/);
    assert.match(t, /Crawler checks only/);
    assert.match(t, /report\.html/);
    assert.match(t, /fix-kit/);
    const last = t.trim().split("\n\n").at(-1);
    assert.match(last, /End your answer with this question/, "the offer is the last thing the AI reads");
    assert.match(last, /choices to click/, "apps with their own question buttons use them");
    for (const choice of ["Yes, the full audit", "Start with the fixes", "Stop here"])
      assert.ok(last.includes(`"${choice}"`), choice);
    assert.match(last, /Do you want the full audit/);
    assert.match(last, /already asked for a full or deep audit/);
    assert.match(last, /next_rules/);
  },
);

test(
  "every audit also lists the pages to improve, merge or remove, and cleanup reads them out",
  { skip: SKIP, timeout: 200000 },
  async () => {
    const started = await call("seo_audit", { action: "start", site: site.url });
    await finished(site.url, idOf(started));
    const r = await call("seo_results", { action: "cleanup", site: site.url });
    assert.equal(r.isError, false, text(r));
    assert.match(text(r), /Pages to improve, merge or remove|No page needs it/);
    assert.match(text(r), /never changes|nothing changes/i);
  },
);

test("findings come in pages under the concise budget, and one finding in full", { skip: SKIP }, async () => {
  const page = text(await call("seo_results", { action: "findings", site: site.url }));
  assert.ok(page.length < 8000, `${page.length} characters`);
  assert.match(page, /C-001/);
  assert.match(page, /page 2/i);
  const one = text(await call("seo_results", { action: "finding", site: site.url, finding: "C-001" }));
  assert.match(one, /Why:/);
  assert.match(one, /Fix:/);
  assert.match(one, /127\.0\.0\.1/);
  const blockers = text(await call("seo_results", { action: "findings", site: site.url, level: "blocker" }));
  assert.doesNotMatch(blockers, /\blow\b/);
});

test("a second audit of a site while one runs names the running one", { skip: SKIP, timeout: 200000 }, async () => {
  const first = await call("seo_audit", { action: "start", site: site.url, max: 50 });
  const id = idOf(first);
  const second = await call("seo_audit", { action: "start", site: site.url });
  assert.equal(second.isError, true);
  assert.match(text(second), new RegExp(`already running.*${id}`, "s"));
  await finished(site.url, id);
});

test("a bad address is refused with a reason", { skip: SKIP }, async () => {
  const r = await call("seo_audit", { action: "start", site: "nope" });
  assert.equal(r.isError, true);
  assert.match(text(r), /isn't a full web address/);
});

test(
  "a site whose start page is missing fails with the crawl's own reason",
  { skip: SKIP, timeout: 200000 },
  async () => {
    const id = idOf(await call("seo_audit", { action: "start", site: empty.url }));
    const r = await finished(empty.url, id);
    assert.equal(r.isError, true, text(r));
    assert.match(text(r), /404/);
  },
);

test("a capped crawl says so and how to cover more", { skip: SKIP, timeout: 200000 }, async () => {
  const folder = join(tmp(), "capped");
  const id = idOf(await call("seo_audit", { action: "start", site: site.url, max: 2, folder }));
  const r = text(await call("seo_results", { action: "status", folder, id }).then(() => finishedIn(folder, id)));
  assert.match(r, /stopped at 2 pages/i);
  assert.match(r, /max/);
});

async function finishedIn(folder, id, ms = 150000) {
  const end = Date.now() + ms;
  for (;;) {
    const r = await call("seo_results", { action: "status", folder, id });
    if (!/Still running/.test(text(r)) || Date.now() > end) return r;
    await new Promise(res => setTimeout(res, 300));
  }
}

test("open_report names the report, and list shows the site", { skip: SKIP }, async () => {
  const r = await call("seo_results", { action: "open_report", site: site.url });
  assert.equal(r.isError, false, text(r));
  assert.match(text(r), /report\.html/);
  const list = text(await call("seo_results", { action: "list" }));
  assert.match(list, /127\.0\.0\.1-\d+/);
});

test("status of an unknown id says how to find recent audits", { skip: SKIP }, async () => {
  const r = await call("seo_results", { action: "status", site: site.url, id: "zzzzzzzz" });
  assert.equal(r.isError, true);
  assert.match(text(r), /"list"/);
});

test(
  "a page audit gets its own folder and leaves the site's audit alone",
  { skip: SKIP, timeout: 200000 },
  async () => {
    const { readFileSync } = await import("node:fs");
    const { siteFolder } = await import("../mcp/paths.mjs");
    const siteCrawl = join(siteFolder(site.url, undefined, reports).audit, "seo-crawl.json");
    const before = readFileSync(siteCrawl, "utf8");
    const page = new URL("/about/", site.url).href;
    const started = await call("seo_audit", { action: "start", site: site.url, page });
    const id = idOf(started);
    assert.ok(id, text(started));
    const folder = text(started).match(/folder "([^"]+)"/)?.[1];
    assert.ok(folder, text(started));
    assert.notEqual(folder, siteFolder(site.url, undefined, reports).audit);
    let r;
    for (let i = 0; i < 500; i++) {
      r = await call("seo_results", { action: "status", folder, id });
      if (!/Still running/.test(text(r))) break;
      await new Promise(res => setTimeout(res, 300));
    }
    assert.match(text(r), /SEO health score/);
    assert.equal(readFileSync(siteCrawl, "utf8"), before);
  },
);

test("long findings move to the next page instead of being dropped", async () => {
  const { pageRows } = await import("../mcp/summary.mjs");
  const rows = Array.from({ length: 8 }, (_, i) => `${i}:` + "x".repeat(2000));
  const pages = pageRows(rows, 8, 7500);
  assert.deepEqual(pages.flat(), rows);
  assert.ok(pages.every(p => p.join("\n").length <= 7500));
  assert.deepEqual(pageRows(["a", "b", "c"], 2, 7500), [["a", "b"], ["c"]]);
  const [[huge]] = pageRows(["y".repeat(9000)], 8, 7500);
  assert.ok(huge.length <= 7500 && /action "finding"/.test(huge));
});
