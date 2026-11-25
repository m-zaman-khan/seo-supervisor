// @ts-check
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { serve } from "./serve.mjs";
import { SCRIPTS, node, tmp } from "./helpers.mjs";
import { actionLink } from "../skills/seo-supervisor/scripts/crawl/queue.mjs";

const ORIGIN = "https://site.example";
const COPY =
  "Our engineers fix leaks, radiators and hot water faults across the city every day of the week, with a clear written estimate before any work starts and a tidy finish afterwards. ".repeat(
    2,
  );
const page = (title, body = "") =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body><main><h1>${title}</h1><p>${COPY}</p>${body}</main></body></html>`;
const links = (...hrefs) => hrefs.map(h => `<a href="${h.replace(/&/g, "&amp;")}">Read more</a>`).join(" ");
const xml = body => ({ type: "application/xml", body: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>${body}`) });

/** Pages ({ "/path/": html }) served from a temp folder and crawled as ORIGIN.
 * @param {Record<string, string>} pages
 * @param {{ robots?: string, args?: string[], url?: (origin: string) => string, before?: Function, files?: any }} [o] */
async function crawlSite(pages, { robots = "User-agent: *\nAllow: /\n", args = [], url = u => u, ...serveOpts } = {}) {
  const dir = tmp(),
    out = join(tmp(), "crawl.json");
  for (const [p, html] of Object.entries(pages)) {
    mkdirSync(join(dir, p), { recursive: true });
    writeFileSync(join(dir, p, "index.html"), html);
  }
  writeFileSync(join(dir, "robots.txt"), robots);
  const site = await serve(dir, serveOpts);
  try {
    await node([
      join(SCRIPTS, "seo-crawl.mjs"),
      "--url",
      url(site.url),
      "--site-origin",
      ORIGIN,
      "--out",
      out,
      ...args,
    ]);
  } finally {
    await site.close();
  }
  return JSON.parse(readFileSync(out, "utf8"));
}
const pathOf = u => {
  const x = new URL(u, "http://x");
  return x.pathname + x.search;
};

test("links that act rather than show a page are recognised by path or query", () => {
  for (const u of [
    "/logout",
    "/account/log-out/",
    "/auth/signout",
    "/user/sign_out.php",
    "/logoff.aspx",
    "/cart/delete/12",
    "/wishlist/remove/",
    "/add-to-cart/",
    "/shop/?add-to-cart=99",
    "/cart/add?id=123",
    "/cart/?remove_item=abc&_wpnonce=f00",
    "/wp-login.php?action=logout",
    "/page?do=delete",
    "/verify?token=abc123",
    "/reset?reset_token=abc",
    "/?logout=1",
  ])
    assert.ok(actionLink(`https://site.example${u}`), u);
  for (const u of [
    "/",
    "/blog/how-to-remove-stains/",
    "/blog/sign-out-of-every-device/",
    "/deleted-scenes/",
    "/cart/",
    "/tokens/",
    "/products/?sort=price",
    "/search?q=logout",
  ])
    assert.ok(!actionLink(`https://site.example${u}`), u);
});

test("the crawl never asks for a log-out, delete, add-to-cart or token link, and says what it left out", async () => {
  const asked = [];
  let loggedIn = true;
  const r = await crawlSite(
    {
      "/": page(
        "Boiler repairs in Leeds",
        links("/about/", "/account/logout/", "/basket/remove/", "/shop/?add-to-cart=7", "/confirm/?token=abc123"),
      ),
      "/about/": page("About our Leeds heating engineers"),
      "/account/logout/": page("Signed out"),
      "/basket/remove/": page("Removed"),
      "/shop/": page("Shop"),
      "/confirm/": page("Confirmed"),
    },
    {
      args: ["--include-query"],
      robots: `User-agent: *\nAllow: /\nSitemap: ${ORIGIN}/sitemap.xml\n`,
      files: {
        "/sitemap.xml": xml(
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${ORIGIN}/</loc></url><url><loc>${ORIGIN}/account/logout/</loc></url></urlset>`,
        ),
      },
      before: req => {
        asked.push(req.url);
        if (/logout/.test(req.url)) loggedIn = false;
        return false;
      },
    },
  );
  assert.ok(loggedIn, `a log-out link was asked for: ${asked.join(", ")}`);
  assert.deepEqual(
    asked.filter(u => /logout|remove|add-to-cart|token/.test(u)),
    [],
  );
  assert.ok(r.pages.some(p => pathOf(p.url) === "/about/"));
  assert.ok(!r.findings.some(f => f.check === "broken-internal-link"));
  const note = r.notes.find(n => /look like actions/.test(n)) ?? assert.fail(r.notes.join("\n"));
  assert.match(note, /^4 link\(s\)/);
  assert.match(note, /account\/logout/);
});
