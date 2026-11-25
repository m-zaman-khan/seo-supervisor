import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SCRIPTS, node, tmp } from "./helpers.mjs";
import { sitemapDiff } from "../skills/seo-supervisor/scripts/rival-sitemap.mjs";

const RIVAL = join(SCRIPTS, "rival-sitemap.mjs");
const urlset = (base, urls) =>
  `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls
    .map(([p, d]) => `<url><loc>${base}${p}</loc>${d ? `<lastmod>${d}</lastmod>` : ""}</url>`)
    .join("")}</urlset>`;

// A rival's site: robots.txt names a sitemap index, which lists one sitemap of pages.
async function rivalSite() {
  const site = { pages: [] };
  const server = createServer((req, res) => {
    const base = `http://127.0.0.1:${server.address().port}`;
    const body = {
      "/robots.txt": `User-agent: *\nAllow: /\nSitemap: ${base}/sitemap_index.xml\n`,
      "/sitemap_index.xml": `<?xml version="1.0"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${base}/pages.xml</loc></sitemap></sitemapindex>`,
      "/pages.xml": urlset(base, site.pages),
    }[req.url];
    site.hits = (site.hits || 0) + 1;
    res
      .writeHead(body ? 200 : 404, { "content-type": req.url.endsWith(".txt") ? "text/plain" : "application/xml" })
      .end(body || "not found");
  });
  await new Promise(ok => server.listen(0, "127.0.0.1", ok));
  site.url = `http://127.0.0.1:${server.address().port}`;
  site.close = () =>
    new Promise(c => {
      server.closeAllConnections();
      server.close(c);
    });
  return site;
}

test("sitemapDiff: pages added and removed, and pages whose lastmod moved, by section", () => {
  const before = [
    { loc: "https://rival.test/boilers/combi/", lastmod: "2026-10-01" },
    { loc: "https://rival.test/boilers/old-model/", lastmod: null },
    { loc: "https://rival.test/about/", lastmod: "2026-01-01" },
  ];
  const now = [
    { loc: "https://rival.test/boilers/combi/", lastmod: "2026-11-20" },
    { loc: "https://rival.test/about/", lastmod: "2026-01-01" },
    { loc: "https://rival.test/heat-pumps/air-source/", lastmod: "2026-11-21" },
    { loc: "https://rival.test/heat-pumps/grants/", lastmod: "2026-11-22" },
  ];
  assert.deepEqual(sitemapDiff(before, now), {
    added: ["https://rival.test/heat-pumps/air-source/", "https://rival.test/heat-pumps/grants/"],
    removed: ["https://rival.test/boilers/old-model/"],
    updated: ["https://rival.test/boilers/combi/"],
    sections: [
      { section: "/heat-pumps/", added: 2, removed: 0, updated: 0 },
      { section: "/boilers/", added: 0, removed: 1, updated: 1 },
    ],
  });
});

test("the dry run visits nothing; with --yes it saves the rival's sitemap and compares the next run with it", async () => {
  const home = tmp(),
    out = join(home, "seo-audit", "rivals", "rival.json"),
    site = await rivalSite();
  const run = extra => node([RIVAL, "--rival", site.url, "--out", out, ...extra]);
  try {
    const dry = await run([]);
    assert.match(dry.stdout, /dry run, nothing sent/);
    assert.match(dry.stdout, /robots\.txt and the sitemaps/);
    assert.match(dry.stdout, /Information only/);
    assert.equal(site.hits, undefined, "nothing was asked");

    site.pages = [
      ["/boilers/combi/", "2026-10-01"],
      ["/about/", null],
    ];
    const first = await run(["--yes"]);
    assert.match(first.stdout, /2 addresses in the sitemaps/);
    assert.match(first.stdout, /first snapshot/);
    const a = JSON.parse(readFileSync(out, "utf8"));
    assert.equal(a.source, "rival-sitemap");
    assert.equal(a.rival, site.url);
    assert.deepEqual(a.urls, [
      { loc: `${site.url}/boilers/combi/`, lastmod: "2026-10-01" },
      { loc: `${site.url}/about/`, lastmod: null },
    ]);
    assert.equal(a.diff, null);

    site.pages = [
      ["/boilers/combi/", "2026-11-20"],
      ["/heat-pumps/grants/", "2026-11-22"],
    ];
    const second = await run(["--yes"]);
    assert.match(second.stdout, /1 added, 1 removed, 1 with a newer lastmod since /);
    assert.match(second.stdout, /\/heat-pumps\/: 1 added/);
    const b = JSON.parse(readFileSync(out, "utf8"));
    assert.deepEqual(b.diff.added, [`${site.url}/heat-pumps/grants/`]);
    assert.deepEqual(b.diff.removed, [`${site.url}/about/`]);
    assert.equal(b.diff.since, a.date);
  } finally {
    await site.close();
  }
});

test("bad input is refused before anything is sent", async () => {
  await assert.rejects(node([RIVAL]), e => e.code === 2 && /--rival/.test(e.stderr));
  await assert.rejects(node([RIVAL, "--rival", "not a site"]), e => e.code === 2 && /--rival must be/.test(e.stderr));
});
