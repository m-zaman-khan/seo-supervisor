import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { serve } from "./serve.mjs";
import { SCRIPTS, node, tmp } from "./helpers.mjs";

const O = "https://site.example";
const COPY =
  "Our engineers fix leaks, radiators and hot water faults across the city every day of the week, with a clear written estimate before any work starts. ".repeat(
    2,
  );
const page = (title, body = "", head = "") =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>${head}</head><body><main><h1>${title}</h1><p>${COPY}</p>${body}</main></body></html>`;
const links = (...paths) => paths.map(p => `<a href="${p}">${p}</a>`).join(" ");
const urlset = (...paths) => ({
  type: "application/xml",
  body: Buffer.from(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map(p => `<url><loc>${O}${p}</loc></url>`).join("")}</urlset>`,
  ),
});

// Pages ({ "/path/": html }) served from a temp folder and crawled as O.
async function crawlSite(pages, { robots = "User-agent: *\nAllow: /\n", args = [], ...serveOpts } = {}) {
  const dir = tmp(),
    out = join(tmp(), "crawl.json");
  for (const [p, html] of Object.entries(pages)) {
    mkdirSync(join(dir, p), { recursive: true });
    writeFileSync(join(dir, p, "index.html"), html);
  }
  if (robots != null) writeFileSync(join(dir, "robots.txt"), robots);
  const site = await serve(dir, serveOpts);
  try {
    await node([join(SCRIPTS, "seo-crawl.mjs"), "--url", site.url, "--site-origin", O, "--out", out, ...args]);
  } finally {
    await site.close();
  }
  return JSON.parse(readFileSync(out, "utf8"));
}
const findingOf = (r, check) => r.findings.find(f => f.check === check);
const pathsOf = (r, check) => (findingOf(r, check)?.evidence || []).map(e => new URL(e.url).pathname).sort();

test("pages robots.txt blocks for Googlebot are judged as blocked, not as content", async () => {
  const pages = {
    "/": page("Boiler repairs in Leeds", links("/cart/", "/account/", "/app/", "/hidden/")),
    "/cart/": page("Your basket"),
    "/account/": page("Your basket"),
    // Drawn by JavaScript, but Google never fetches it.
    "/app/": `<!doctype html><html><head><title>App</title></head><body><div id="root"></div><script src="/app.js"></script></body></html>`,
    "/hidden/": page("Hidden", "", '<meta name="robots" content="noindex">'),
  };
  const robots = "User-agent: *\nDisallow: /cart/\nDisallow: /account/\nDisallow: /app/\nDisallow: /hidden/\n";
  const r = await crawlSite(pages, { robots, files: { "/sitemap.xml": urlset("/", "/cart/") } });
  for (const check of ["title-dup", "thin-page", "desc-missing", "canonical-missing", "client-rendered", "h1-missing"])
    assert.deepEqual(
      pathsOf(r, check).filter(p => p !== "/"),
      [],
      check,
    );
  assert.deepEqual(pathsOf(r, "desc-missing"), ["/"], "the pages Google can crawl are still checked");
  assert.deepEqual(pathsOf(r, "noindex-blocked"), ["/hidden/"]);
  assert.deepEqual(pathsOf(r, "sitemap-url-disallowed"), ["/cart/"]);
  assert.match(r.notes.find(n => /robots\.txt blocks for Googlebot/.test(n)) || "", /^4 crawled page/);
  // A staging copy that blocks everything is still checked page by page.
  const staging = await crawlSite(pages, { robots: "User-agent: *\nDisallow: /\n" });
  assert.ok(findingOf(staging, "robots-blocks-all"));
  assert.deepEqual(pathsOf(staging, "title-dup"), ["/account/", "/cart/"]);
});
