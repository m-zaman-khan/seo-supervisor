// @ts-check
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SCRIPTS, node, tmp } from "./helpers.mjs";
import { CHECKS, HOST_OR_CDN } from "../skills/seo-supervisor/scripts/crawl/catalog.mjs";
import { render } from "../skills/seo-supervisor/scripts/render-report.mjs";

const F = (id, severity, extra = {}) => ({
  id,
  severity,
  status: "open",
  category: "Trust & security",
  rule: "TRUST-07",
  title: `Title ${id}`,
  what: "w",
  fix: "f",
  ...extra,
});
const draw = findings =>
  render(
    { site: { name: "S", url: "https://example.com" }, run: { date: "2026-11-20" }, passed: [], findings },
    { dir: tmp(), mdFile: "seo-audit.md" },
  );
const section = (html, id) => {
  const s = html.slice(html.indexOf(`id="${id}"`));
  return s.slice(0, s.indexOf("</section>"));
};

test("the host and CDN list names only real checks, and only ones fixed outside the site's code", () => {
  assert.deepEqual(
    [...HOST_OR_CDN].filter(k => !CHECKS[k]),
    [],
  );
  for (const k of ["cert-expired", "http-not-redirected", "host-not-redirected", "no-hsts", "googlebot-firewall"])
    assert.ok(HOST_OR_CDN.has(k), k);
  // A local crawl's googlebot-blocked is the app's own code (prerender middleware, bot detection).
  for (const k of ["googlebot-blocked", "sec-headers", "title-missing", "secret-key-exposed"])
    assert.ok(!HOST_OR_CDN.has(k), k);
});

test("the report labels host or CDN work, keeps it out of Fix first, and never calls it fixed by a code change", () => {
  const { html, md } = draw([
    F("F-001", "blocker", { fixBy: "host", title: "The HTTPS certificate has expired" }),
    F("F-002", "high", { rule: "CRAWL-07", category: "Crawling & indexing" }),
    F("F-003", "medium", { fixBy: "owner" }),
  ]);
  assert.doesNotMatch(section(html, "h-first"), /F-001/, "Fix first is what the agent can fix in code");
  assert.match(section(html, "h-you"), /href="#F-001"/);
  const card = html.slice(html.indexOf('id="F-001"'), html.indexOf('id="F-002"'));
  assert.match(card, /class="own">Host or CDN</);
  assert.doesNotMatch(card, /Needs you/);
  assert.match(card, /host or CDN settings/);
  assert.match(card, /deployed site passes the re-check/);
  assert.match(html.slice(html.indexOf('id="F-003"')), /class="own">Needs you</, "owner findings keep their label");
  assert.match(section(html, "h-score"), /F-001<\/a> needs a change in the host or CDN settings/);
  assert.match(md, /### F-001 · Blocker · Host or CDN · The HTTPS certificate has expired/);
  assert.match(md, /F-001 needs a change in the host or CDN settings/);
  assert.match(md, /### F-003 · Medium · Needs you ·/);
});

test("the crawler marks its host or CDN findings, and only those", async t => {
  const page = title =>
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title></head><body><h1>${title}</h1><a href="/b/">B</a></body></html>`;
  const pages = { "/": page("Home"), "/b/": page("B") };
  // Not 127.0.0.1, so the crawler reads a refusal of Googlebot as a firewall's.
  const server = createServer((req, res) => {
    const path = new URL(req.url || "/", "http://x").pathname;
    if (/Googlebot/.test(req.headers["user-agent"] || "")) res.writeHead(403).end("Access denied");
    else if (pages[path]) res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(pages[path]);
    else res.writeHead(404).end("Not found");
  });
  try {
    await new Promise((ok, fail) => server.once("error", fail).listen(0, "127.0.0.2", () => ok(undefined)));
  } catch {
    t.skip("127.0.0.2 isn't available here");
    return;
  }
  const out = join(tmp(), "crawl.json");
  try {
    await node([
      join(SCRIPTS, "seo-crawl.mjs"),
      "--url",
      `http://127.0.0.2:${/** @type {any} */ (server.address()).port}`,
      "--out",
      out,
    ]);
  } finally {
    await new Promise(ok => server.close(ok));
  }
  const { findings } = JSON.parse(readFileSync(out, "utf8"));
  assert.equal(findings.find(f => f.check === "googlebot-firewall")?.fixBy, "host");
  assert.deepEqual(
    findings.filter(f => f.fixBy && !HOST_OR_CDN.has(f.check)),
    [],
  );
  assert.ok(
    findings.some(f => !f.fixBy),
    "the rest stay unmarked",
  );
});
