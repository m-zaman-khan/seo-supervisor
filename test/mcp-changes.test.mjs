import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmp } from "./helpers.mjs";
import { serve } from "./serve.mjs";
import { SKIP, connectClient } from "./mcp-client.mjs";

// A two-page site: the home page has no meta description and a short title; the about page is fine.
const page = (title, desc, body) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>${desc ? `<meta name="description" content="${desc}">` : ""}<link rel="canonical" href="/"></head><body><main><h1>${title}</h1><p>${body}</p><a href="/about/">About us</a> <a href="/">Home</a></main></body></html>`;
const words =
  "Plain words about fixing bicycles in town, with prices, opening hours and how to book a repair slot. ".repeat(6);

let siteDir, site, client, folder;
const text = r => r.content.map(c => c.text).join("\n");
const call = (name, args) => client.callTool({ name, arguments: args });

before(async () => {
  if (SKIP) return;
  siteDir = tmp();
  mkdirSync(join(siteDir, "about"), { recursive: true });
  writeFileSync(join(siteDir, "index.html"), page("Home", "", words));
  writeFileSync(
    join(siteDir, "about", "index.html"),
    page(
      "About the bicycle repair workshop in town",
      "Who fixes your bicycle, where the workshop is and when it opens.",
      words,
    ),
  );
  site = await serve(siteDir);
  folder = join(tmp(), "seo-audit");
  client = await connectClient("legacy", [], { SEO_SUPERVISOR_NO_PAUSES: "1", SEO_SUPERVISOR_NO_OPEN: "1" });
  const id = text(await call("seo_audit", { action: "start", site: site.url, folder })).match(/\bid ([\w-]{8})\b/)[1];
  for (let i = 0; i < 400; i++) {
    if (!/Still running/.test(text(await call("seo_results", { action: "status", folder, id })))) break;
    await new Promise(r => setTimeout(r, 300));
  }
});
after(async () => {
  await client?.close();
  site?.close?.();
});

const findingId = async re => {
  const list = text(await call("seo_results", { action: "findings", folder, response_format: "concise" }));
  return list
    .split("\n")
    .find(l => re.test(l))
    ?.split(" | ")[0];
};

test(
  "changes lists the missing description with a blank new value and the rules for writing it",
  { skip: SKIP },
  async () => {
    const t = text(await call("seo_results", { action: "changes", folder }));
    assert.match(t, new RegExp(`${site.url}\\S* \\| description \\| now: \\(none\\) \\| new: \\(blank`));
    assert.match(t, /META-02/);
  },
);

test("the builder decides connector or paste, with the builder's own steps", { skip: SKIP }, async () => {
  const wix = text(await call("seo_results", { action: "changes", folder, builder: "Wix" }));
  assert.match(wix, /\| how: connector/);
  const sq = text(await call("seo_results", { action: "changes", folder, builder: "Squarespace" }));
  assert.match(sq, /\| how: paste/);
  assert.match(sq, /Squarespace/);
});

test("seo_save changes keeps a written description, and changes shows it", { skip: SKIP }, async () => {
  const home = site.url;
  const saved = await call("seo_save", {
    action: "changes",
    folder,
    items: [{ page: home, field: "description", value: "Bicycle repairs in town: prices, opening hours and booking." }],
  });
  assert.equal(saved.isError, false, text(saved));
  const csv = readFileSync(join(folder, "fix-kit", "titles-and-descriptions.csv"), "utf8");
  assert.match(csv, /Bicycle repairs in town: prices, opening hours and booking\./);
  assert.match(text(await call("seo_results", { action: "changes", folder })), /new: Bicycle repairs in town/);
});

test("seo_save changes refuses a page or field the fix kit doesn't have", { skip: SKIP }, async () => {
  const r = await call("seo_save", {
    action: "changes",
    folder,
    items: [{ page: "https://elsewhere.example/", field: "description", value: "x" }],
  });
  assert.equal(r.isError, true);
  assert.match(text(r), /isn't in the fix kit/);
});

test("seo_verify_fix marks a fixed finding fixed and updates the report", { skip: SKIP, timeout: 120000 }, async () => {
  const id = await findingId(/description/i);
  assert.ok(id, "a description finding");
  writeFileSync(
    join(siteDir, "index.html"),
    page("Home", "Bicycle repairs in town: prices, opening hours and booking.", words),
  );
  const r = await call("seo_verify_fix", { folder, finding: id, page: site.url });
  assert.equal(r.isError, false, text(r));
  assert.match(text(r), /^Fixed/);
  const status = text(await call("seo_results", { action: "status", folder }));
  assert.match(status, /fixed: [1-9]/);
  assert.notEqual(await findingId(/description/i), id);
});

test("seo_verify_fix on a page that's still broken changes nothing", { skip: SKIP, timeout: 120000 }, async () => {
  const id = await findingId(/title/i);
  assert.ok(id, "a title finding");
  const before = readFileSync(join(folder, "seo-crawl.json"), "utf8");
  const r = await call("seo_verify_fix", { folder, finding: id, page: site.url });
  assert.match(text(r), /Still there/);
  assert.equal(readFileSync(join(folder, "seo-crawl.json"), "utf8"), before);
});

test("findings that compare pages across the site aren't judged from one page", { skip: SKIP }, async () => {
  const { siteWide } = await import("../mcp/tools/verify.mjs");
  for (const c of ["title-dup", "desc-dup", "near-duplicate", "redirect-chain", "hreflang-missing-return"])
    assert.equal(siteWide(c), true, c);
  for (const c of ["title-short", "desc-missing", "client-rendered", "h1-missing"]) assert.equal(siteWide(c), false, c);
});

test("a page that no longer answers 200 isn't marked fixed", { skip: SKIP, timeout: 120000 }, async () => {
  const id = await findingId(/title/i);
  const { renameSync } = await import("node:fs");
  const before = readFileSync(join(folder, "seo-crawl.json"), "utf8");
  renameSync(join(siteDir, "index.html"), join(siteDir, "index.bak"));
  try {
    const r = await call("seo_verify_fix", { folder, finding: id, page: site.url });
    assert.equal(r.isError, true, text(r));
    assert.match(text(r), /404/);
    assert.equal(readFileSync(join(folder, "seo-crawl.json"), "utf8"), before);
  } finally {
    renameSync(join(siteDir, "index.bak"), join(siteDir, "index.html"));
  }
});

test("changes on a big site comes in pages that fit a tool result", { skip: SKIP }, async () => {
  const { mkdtempSync, cpSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const big = mkdtempSync(join(tmpdir(), "seo-mcp-big-"));
  cpSync(folder, big, { recursive: true });
  const head = "page,title now,characters,description now,characters,problems,new title,new description\n";
  const rows = Array.from(
    { length: 300 },
    (_, i) => `https://shop.example/product-${i}/,Product ${i},9,,0,No meta description,,\n`,
  );
  writeFileSync(join(big, "fix-kit", "titles-and-descriptions.csv"), head + rows.join(""));
  const one = text(await call("seo_results", { action: "changes", folder: big }));
  assert.ok(one.length < 10000, `page 1 is ${one.length} characters`);
  assert.match(one, /Page 1 of \d+/);
  const two = text(await call("seo_results", { action: "changes", folder: big, page: 2 }));
  assert.match(two, /Page 2 of/);
  assert.notEqual(one, two);
});
