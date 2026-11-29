// @ts-check
// Every crawler check is named in a test, and the ones the fixture site doesn't plant are planted here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { serve } from "./serve.mjs";
import { ROOT, SCRIPTS, node, tmp } from "./helpers.mjs";
import { CHECKS } from "../skills/seo-supervisor/scripts/crawl/catalog.mjs";

const ORIGIN = "https://site.example";
const TEXT = "Our engineers fix leaks, radiators and hot water faults across the city, with a written estimate first. ";
const page = (path, { title = `Page ${path} | Acme`, body = "", head = "" } = {}) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<meta name="description" content="Plumbing help in Leeds: leaks, radiators and boilers, with a written estimate before any work starts.">
<link rel="canonical" href="${ORIGIN}${path}">${head}</head><body><main><h1>${title.split(" | ")[0]}</h1>
<p>${TEXT.repeat(4)}</p>${body}</main></body></html>`;
const faq = q =>
  `<script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: [{ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: "Within the hour." } }],
  })}</script>`;

test("each check the fixture site doesn't plant fires on a page made for it", async () => {
  const dir = tmp(),
    out = join(tmp(), "crawl.json");
  const pages = {
    "/": page("/", {
      title: "Plumbers in Leeds | Acme",
      body: [
        "/Old_Page/",
        "/services/",
        "/faq-a/",
        "/faq-b/",
        "/big/",
        "/about",
        "/2024/launch.html",
        "/contact.php",
        "/%C3%BCber-uns/",
      ]
        .map(p => `<a href="${p}">Read about ${p}</a>`)
        .join(" "),
    }),
    "/Old_Page/": page("/Old_Page/"),
    "/services/": page("/services/", {
      title: "Boilers | Acme | Acme",
      body: "<p>We answer 24/7, all year.</p><p>Open day venue: TBD</p>",
    }),
    "/über-uns/": page("/%C3%BCber-uns/"),
    "/faq-a/": page("/faq-a/", { head: faq("How fast can you come out?") }),
    "/faq-b/": page("/faq-b/", { head: faq("How fast can you come out?") }),
    "/big/": page("/big/", { body: `<!-- ${"x".repeat(600 * 1024)} -->` }),
  };
  for (const [p, html] of Object.entries(pages)) {
    mkdirSync(join(dir, p), { recursive: true });
    writeFileSync(join(dir, p, "index.html"), html);
  }
  writeFileSync(join(dir, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${ORIGIN}/sitemap.xml\n`);
  const locs = [...Object.keys(pages).map(p => ORIGIN + p), "https://staging.site.example/old/"];
  writeFileSync(
    join(dir, "sitemap.xml"),
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locs
      .map(l => `<url><loc>${l}</loc></url>`)
      .join("")}</urlset>`,
  );
  // A page without the trailing slash the rest of the site uses.
  const site = await serve(dir, {
    files: Object.fromEntries(
      ["/about", "/2024/launch.html", "/contact.php"].map(p => [
        p,
        { type: "text/html; charset=utf-8", body: Buffer.from(page(p)) },
      ]),
    ),
  });
  try {
    await node([
      join(SCRIPTS, "seo-crawl.mjs"),
      ...["--url", site.url, "--site-origin", ORIGIN, "--brand", "Acme", "--verify", "24/7"],
      ...["--trailing-slash", "always", "--out", out],
    ]);
  } finally {
    await site.close();
  }
  const r = JSON.parse(readFileSync(out, "utf8"));
  const at = check =>
    (r.findings.find(f => f.check === check)?.evidence || []).map(e => e.url.replace(/^https?:\/\/[^/]+/, ""));
  assert.ok(at("url-format").includes("/Old_Page/"), "url-format");
  assert.ok(!at("url-format").includes("/%C3%BCber-uns/"), "percent escapes aren't uppercase letters");
  assert.ok(!at("placeholder-text").includes("/services/"), "Venue: TBD is ordinary text");
  assert.ok(at("trailing-slash-mixed").includes("/about"), "trailing-slash-mixed");
  for (const file of ["/2024/launch.html", "/contact.php"])
    assert.ok(!at("trailing-slash-mixed").includes(file), `a page named like a file has no slash style: ${file}`);
  assert.ok(at("title-brand-twice").includes("/services/"), "title-brand-twice");
  assert.ok(at("unconfirmed-claim").includes("/services/"), "unconfirmed-claim");
  assert.equal(at("faq-reused").length, 1, "faq-reused: once, on the first page");
  assert.ok(at("html-size").includes("/big/"), "html-size");
  assert.ok(at("sitemap-origin").includes("/old/"), "sitemap-origin");
});

test("every check in the catalog is named in a test's code, so none can break unnoticed", () => {
  // Code only: a check named in a comment isn't tested.
  const tests = readdirSync(join(ROOT, "test"), { recursive: true })
    .map(String)
    .filter(f => f.endsWith(".test.mjs"))
    .map(f => readFileSync(join(ROOT, "test", f), "utf8").replace(/^\s*\/\/.*$/gm, ""))
    .join("\n");
  const unnamed = Object.keys(CHECKS).filter(id => !new RegExp(`(^|[^a-z0-9-])${id}($|[^a-z0-9-])`, "m").test(tests));
  assert.deepEqual(unnamed, [], "add a test that makes each of these fire");
});
