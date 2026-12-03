import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { serve } from "./serve.mjs";
import { SCRIPTS, node, tmp } from "./helpers.mjs";
import { csvOf, oldUrlList } from "../skills/seo-supervisor/scripts/old-urls.mjs";
import { parseCsv } from "../skills/seo-supervisor/scripts/lib/csv.mjs";

const CLI = join(SCRIPTS, "old-urls.mjs"),
  SITE = "https://www.example.com";
const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

// A local fake Search Console answering the page rows given, in pages of rowLimit; ga4 rows are GA4's
// [host, landing page, sessions] for property 123.
async function fakeGoogle(rows, ga4 = []) {
  const hits = [];
  const routes = {
    "POST /token": () => [200, { access_token: "fresh", expires_in: 3599 }],
    "GET /webmasters/v3/sites": () => [
      200,
      { siteEntry: [{ siteUrl: "sc-domain:example.com", permissionLevel: "siteFullUser" }] },
    ],
    "POST /webmasters/v3/sites/sc-domain:example.com/searchAnalytics/query": ({ body }) => [
      200,
      { rows: rows.slice(body.startRow, body.startRow + body.rowLimit) },
    ],
    "POST /v1beta/properties/123:runReport": () => [
      200,
      {
        rowCount: ga4.length,
        rows: ga4.map(([h, p, n]) => ({
          dimensionValues: [{ value: h }, { value: p }],
          metricValues: [{ value: String(n) }],
        })),
      },
    ],
  };
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", c => (raw += c));
    req.on("end", () => {
      const hit = {
        method: req.method,
        path: new URL(req.url, "http://x").pathname,
        body: /json/.test(req.headers["content-type"] || "") ? JSON.parse(raw) : raw,
      };
      hits.push(hit);
      const [status, json] = routes[`${hit.method} ${decodeURIComponent(hit.path)}`]?.(hit) || [404, {}];
      res.writeHead(status, { "content-type": "application/json", connection: "close" }).end(JSON.stringify(json));
    });
  });
  await new Promise(ok => server.listen(0, "127.0.0.1", () => ok(undefined)));
  const base = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
  return {
    hits,
    endpoints: { token: base + "/token", searchConsole: base + "/webmasters/v3", analyticsData: base + "/v1beta" },
    close: () =>
      new Promise(c => {
        server.closeAllConnections();
        server.close(c);
      }),
  };
}
const GA_SCOPE =
  "https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/analytics.readonly";
function signedIn(scope = "https://www.googleapis.com/auth/webmasters.readonly") {
  const home = tmp();
  mkdirSync(join(home, ".seo-supervisor"), { recursive: true });
  writeFileSync(
    join(home, ".seo-supervisor", "google.json"),
    JSON.stringify({
      method: "own-client",
      client: { id: "own-id", secret: "own-secret" },
      access_token: "fresh",
      refresh_token: "r1",
      expires_at: Date.now() + 3600e3,
      scope,
    }),
  );
  return home;
}
const row = (url, clicks) => ({ keys: [url], clicks, impressions: clicks * 10 + 1, ctr: 0.1, position: 4 });

test("Search Console's pages for 16 months, most clicked first, www and http as one path, other hosts left out", async () => {
  const g = await fakeGoogle([
    row("https://www.example.com/a/", 90),
    row("https://www.example.com/b?utm_source=x", 40),
    row("http://example.com/a/", 20),
    row("https://blog.example.com/c/", 99),
    row("https://www.example.com/d/", 0),
  ]);
  try {
    const r = await oldUrlList({ site: SITE, google: true, home: signedIn(), endpoints: g.endpoints, pageSize: 2 });
    assert.deepEqual(
      r.rows.map(x => [x.url, x.clicks]),
      [
        ["https://www.example.com/a/", 110],
        ["https://www.example.com/b", 40],
        ["https://www.example.com/d/", 0],
      ],
    );
    const asked = g.hits.filter(h => h.path.endsWith("/query")).map(h => h.body);
    assert.deepEqual(
      asked.map(b => [b.startDate, b.endDate, b.dimensions.join(), b.type, b.startRow]),
      [0, 2, 4].map(n => [day(482), day(3), "page", "web", n]),
    );
  } finally {
    await g.close();
  }
});

// A site whose robots.txt names a sitemap index with two children; broken: the second child answers 404.
async function oldSite(broken) {
  const dir = tmp();
  let origin = "";
  const site = await serve(dir, {
    before(req, res) {
      const p = new URL(req.url, "http://x").pathname;
      const xml = {
        "/robots.txt": `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap_index.xml\n`,
        "/sitemap_index.xml": `<?xml version="1.0"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${origin}/pages.xml</loc></sitemap><sitemap><loc>${origin}/posts.xml</loc></sitemap></sitemapindex>`,
        "/pages.xml": `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${origin}/about/</loc></url><url><loc>${origin}/a,b/</loc></url></urlset>`,
        "/posts.xml": broken
          ? null
          : `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${origin}/blog/x/</loc></url></urlset>`,
      }[p];
      if (xml == null) return false;
      res.writeHead(200, { "Content-Type": p.endsWith(".txt") ? "text/plain" : "application/xml" }).end(xml);
      return true;
    },
  });
  origin = site.url;
  return site;
}

test("--sitemap writes every URL in the old sitemaps, read from robots.txt, as a list --urls reads", async () => {
  const site = await oldSite(false),
    out = join(tmp(), "old-urls.csv");
  try {
    const { stdout } = await node([CLI, "--site", site.url, "--sitemap", "--out", out]);
    assert.match(stdout, /3 old URLs/);
    assert.match(stdout, /every sitemap file loaded/);
  } finally {
    await site.close();
  }
  const text = readFileSync(out, "utf8");
  assert.match(text, /^﻿old,new,clicks\n/, "with the BOM Excel needs for UTF-8");
  assert.deepEqual(
    parseCsv(text).map(r => [r.old.replace(site.url, ""), r.new, r.clicks]),
    [
      ["/about/", "", ""],
      ["/a,b/", "", ""],
      ["/blog/x/", "", ""],
    ],
    "a comma in a URL is quoted",
  );
});

test("--sitemap fails closed: a sitemap file that won't load is named, and it exits 1", async () => {
  const site = await oldSite(true),
    out = join(tmp(), "old-urls.csv");
  try {
    await assert.rejects(node([CLI, "--site", site.url, "--sitemap", "--out", out]), e => {
      assert.equal(e.code, 1);
      assert.match(e.stdout, /posts\.xml/);
      assert.match(e.stdout, /doesn't cover the whole old site/);
      return true;
    });
  } finally {
    await site.close();
  }
  assert.equal(parseCsv(readFileSync(out, "utf8")).length, 2, "what did load is still written");
});

test("--pages reads a Search Console Pages export, sorted by clicks, and refuses a file that isn't one", async () => {
  const dir = tmp(),
    out = join(dir, "old-urls.csv");
  writeFileSync(
    join(dir, "Pages.csv"),
    '\uFEFFTop pages,Clicks,Impressions,CTR,Position\nhttps://www.example.com/x/,3,40,7.5%,6\nhttps://example.com/y/,"1,204",9000,13%,2\nhttps://other.example/z/,50,60,1%,1\n',
  );
  await node([CLI, "--pages", join(dir, "Pages.csv"), "--site", SITE, "--out", out]);
  assert.deepEqual(
    parseCsv(readFileSync(out, "utf8")).map(r => [r.old, r.clicks]),
    [
      ["https://example.com/y/", "1204"],
      ["https://www.example.com/x/", "3"],
    ],
  );
  writeFileSync(join(dir, "bad.csv"), "Query,Clicks\nboilers,4\n");
  await assert.rejects(
    node([CLI, "--pages", join(dir, "bad.csv"), "--out", out]),
    e => e.code === 2 && /isn't a Search Console Pages export/.test(e.stderr),
  );
});

test("--logs lists the pages the old site's access logs show it serving, most requested first", async () => {
  const dir = tmp(),
    out = join(dir, "old-urls.csv");
  const l = (path, status = 200, method = "GET") =>
    `203.0.113.5 - - [12/Nov/2026:10:00:00 +0000] "${method} ${path} HTTP/1.1" ${status} 100 "-" "Mozilla/5.0"`;
  writeFileSync(
    join(dir, "access.log"),
    [
      l("/b/"),
      l("/a/"),
      l("/b/"),
      l("/a/", 304),
      l("/b/?utm_source=news"),
      JSON.stringify({ time: "2026-11-12T10:00:00Z", url: "https://example.com/b/", status: 200, method: "HEAD" }),
      l("/style.css"),
      l("/img/x.png"),
      l("/gone/", 404),
      l("/moved/", 301),
      l("/form/", 200, "POST"),
      l("/wp-login.php"),
      l("/.env"),
      "junk",
    ].join("\n"),
  );
  writeFileSync(join(dir, "access.log.1.gz"), gzipSync(l("/c.html") + "\n"));
  const { stdout } = await node([
    CLI,
    "--site",
    SITE,
    "--logs",
    join(dir, "access.log"),
    "--logs",
    join(dir, "access.log.1.gz"),
    "--out",
    out,
  ]);
  assert.match(stdout, /3 old URLs \(the server logs 3\)/);
  assert.deepEqual(
    parseCsv(readFileSync(out, "utf8")).map(r => [r.old, r.clicks]),
    [
      ["https://www.example.com/b/", ""],
      ["https://www.example.com/a/", ""],
      ["https://www.example.com/c.html", ""],
    ],
    "files, errors, redirects, POSTs and probe paths are left out; logs have requests, not clicks",
  );

  writeFileSync(join(dir, "Pages.csv"), "Top pages,Clicks\nhttps://www.example.com/a/,7\n");
  const both = await oldUrlList({ site: SITE, logs: [join(dir, "access.log")], pages: join(dir, "Pages.csv") });
  assert.deepEqual(
    both.rows.map(x => [x.url, x.clicks]),
    [
      ["https://www.example.com/a/", 7],
      ["https://www.example.com/b/", null],
    ],
    "pages with clicks first, then the logs' pages by requests",
  );
  assert.deepEqual(both.counts.logs, 1);

  writeFileSync(join(dir, "notes.txt"), "hello\nworld\n");
  await assert.rejects(
    node([CLI, "--site", SITE, "--logs", join(dir, "notes.txt"), "--out", out]),
    e => e.code === 2 && /isn't an access log/.test(e.stderr),
  );
  await assert.rejects(
    node([CLI, "--site", SITE, "--logs", join(dir, "missing.log"), "--out", out]),
    e => e.code === 2 && /missing\.log/.test(e.stderr),
  );
});

test("--crawl adds the old crawl's redirects and WordPress /?p=N shortlinks, each with where the old site sent it", async () => {
  const dir = tmp(),
    out = join(dir, "old-urls.csv"),
    local = "http://127.0.0.1:4000";
  writeFileSync(
    join(dir, "old.json"),
    JSON.stringify({
      startUrl: local + "/",
      siteOrigin: SITE,
      redirects: [
        { from: local + "/old-post", to: local + "/new-post/", status: 301 },
        { from: local + "/about", to: local + "/about/", status: 301 },
        { from: local + "/shop", to: "https://shop.example.net/", status: 302 },
        { from: local + "/loop", to: null, status: 301 },
      ],
      pages: [
        { url: local + "/new-post/", shortlink: SITE + "/?p=12" },
        { url: local + "/x/", shortlink: "https://wp.me/p1Ab-2" },
        { url: local + "/y/", shortlink: SITE + "/?page_id=3&p=4" },
        { url: local + "/z/" },
      ],
    }),
  );
  const { stdout } = await node([CLI, "--crawl", join(dir, "old.json"), "--out", out]);
  assert.match(stdout, /8 old URLs \(the old crawl 8\)/);
  assert.deepEqual(
    parseCsv(readFileSync(out, "utf8")).map(r => [r.old, r.new]),
    [
      [SITE + "/old-post", "/new-post/"],
      [SITE + "/shop", "https://shop.example.net/"],
      [SITE + "/loop", ""],
      [SITE + "/?p=12", "/new-post/"],
      ...["/new-post/", "/x/", "/y/", "/z/"].map(p => [SITE + p, ""]),
    ],
    "a slash-only redirect is the page itself; the old crawl's pages follow",
  );
  writeFileSync(join(dir, "bad.json"), "{}");
  await assert.rejects(
    node([CLI, "--crawl", join(dir, "bad.json"), "--out", out]),
    e => e.code === 2 && /isn't a seo-crawl\.json/.test(e.stderr),
  );
});

test("--suggest fills the new column with a suggested new URL from the new site's crawl, marked so --urls skips it", async () => {
  const dir = tmp(),
    out = join(dir, "old-urls.csv");
  writeFileSync(
    join(dir, "Pages.csv"),
    "Top pages,Clicks\nhttps://www.example.com/combi-boilers.html,30\nhttps://www.example.com/zzz/,2\n",
  );
  writeFileSync(
    join(dir, "new.json"),
    JSON.stringify({
      siteOrigin: "https://new.example",
      pages: [
        { url: "http://localhost:3000/", status: 200, title: "Home" },
        { url: "http://localhost:3000/boilers/combi/", status: 200, title: "Combi boilers" },
      ],
    }),
  );
  const { stdout } = await node([
    CLI,
    "--pages",
    join(dir, "Pages.csv"),
    "--suggest",
    join(dir, "new.json"),
    "--out",
    out,
  ]);
  assert.match(stdout, /1 with a suggested new URL/);
  assert.deepEqual(
    parseCsv(readFileSync(out, "utf8")).map(r => [r.old, r.new]),
    [
      ["https://www.example.com/combi-boilers.html", "suggested: https://new.example/boilers/combi/"],
      ["https://www.example.com/zzz/", ""],
    ],
  );
  await assert.rejects(
    node([CLI, "--pages", join(dir, "Pages.csv"), "--suggest", join(dir, "Pages.csv"), "--out", out]),
    e => e.code === 2 && /isn't a crawl from seo-crawl\.mjs/.test(e.stderr),
  );
  const local = "http://127.0.0.1:4000";
  writeFileSync(
    join(dir, "old.json"),
    JSON.stringify({
      startUrl: local + "/",
      siteOrigin: SITE,
      redirects: [{ from: local + "/combi-boilers.html", to: local + "/combi/", status: 301 }],
      pages: [],
    }),
  );
  const r = await oldUrlList({ crawl: join(dir, "old.json"), suggest: join(dir, "new.json") });
  assert.deepEqual(
    r.rows.map(x => [x.url, x.to, x.suggested]),
    [[SITE + "/combi-boilers.html", "/combi/", null]],
    "the old site's own redirect target wins",
  );
});

test("--crawl adds the old site's crawled pages and the files they load or link, on its public origin", async () => {
  const dir = tmp(),
    out = join(dir, "old-urls.csv");
  writeFileSync(
    join(dir, "old.json"),
    JSON.stringify({
      startUrl: "http://localhost:3000/",
      siteOrigin: "https://www.example.com",
      pages: [
        { url: "http://localhost:3000/", status: 200 },
        { url: "http://localhost:3000/about/", status: 200 },
      ],
      files: [
        { url: "http://localhost:3000/img/team.jpg", kind: "image" },
        { url: "http://localhost:3000/docs/prices.pdf", kind: "pdf" },
      ],
    }),
  );
  const { stdout } = await node([CLI, "--crawl", join(dir, "old.json"), "--out", out]);
  assert.match(stdout, /4 old URLs \(the old crawl 4, 2 of them files\)/);
  assert.deepEqual(
    parseCsv(readFileSync(out, "utf8")).map(r => r.old),
    [
      "https://www.example.com/",
      "https://www.example.com/about/",
      "https://www.example.com/img/team.jpg",
      "https://www.example.com/docs/prices.pdf",
    ],
  );
});

test("--ga4 adds the old host's GA4 landing pages from every channel, by sessions after the clicked pages", async () => {
  const g = await fakeGoogle(
    [row("https://www.example.com/a/", 5)],
    [
      ["www.example.com", "/b/?utm_source=x", 40],
      ["example.com", "/a/", 9],
      ["new.example", "/c/", 99],
      ["www.example.com", "(not set)", 3],
    ],
  );
  try {
    const r = await oldUrlList({
      site: SITE,
      google: true,
      ga4: "123",
      home: signedIn(GA_SCOPE),
      endpoints: g.endpoints,
    });
    assert.deepEqual(
      r.rows.map(x => [x.url, x.clicks, x.sessions]),
      [
        ["https://www.example.com/a/", 5, 9],
        ["https://www.example.com/b/", null, 40],
      ],
    );
    const body = g.hits.find(h => h.path.endsWith(":runReport")).body;
    assert.deepEqual(
      [
        body.dimensions.map(d => d.name),
        body.metrics.map(m => m.name),
        body.dimensionFilter,
        body.dateRanges[0].endDate,
      ],
      [["hostName", "landingPagePlusQueryString"], ["sessions"], undefined, day(1)],
      "every channel, to yesterday",
    );
    assert.equal(r.counts.ga4, 1);
    assert.match(csvOf(r.rows), /^﻿old,new,clicks,sessions\nhttps:\/\/www\.example\.com\/a\/,,5,9\n/);
    await assert.rejects(
      oldUrlList({ site: SITE, ga4: "123", home: signedIn(), endpoints: g.endpoints }),
      /Google Analytics wasn't included when you signed in/,
    );
  } finally {
    await g.close();
  }
  assert.doesNotMatch(csvOf([{ url: SITE + "/a/", clicks: 2 }]), /sessions/, "no GA4, no sessions column");
});

// A local Common Crawl index: three crawls, newest first; index answers by crawl id (404: no captures).
async function fakeCommonCrawl(index) {
  const hits = [];
  const server = createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    hits.push(u.pathname + u.search);
    if (u.pathname === "/collinfo.json")
      return res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify(
          ["CC-MAIN-2026-47", "CC-MAIN-2026-43", "CC-MAIN-2026-39"].map(id => ({
            id,
            name: id.slice(8),
            "cdx-api": `${base}/${id}-index`,
          })),
        ),
      );
    const lines = index[u.pathname.slice(1, -6)];
    if (!lines) return res.writeHead(404).end();
    res.writeHead(200, { "content-type": "text/x-ndjson" }).end(lines.map(l => JSON.stringify(l)).join("\n") + "\n");
  });
  await new Promise(ok => server.listen(0, "127.0.0.1", () => ok(undefined)));
  const base = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
  return { hits, cc: { collinfo: base + "/collinfo.json", pause: 0 }, close: () => new Promise(c => server.close(c)) };
}

test("--common-crawl is a last resort: asked only when the other sources found nothing, newest crawl first", async () => {
  const s = await fakeCommonCrawl({
    "CC-MAIN-2026-43": [
      { url: "https://www.example.com/a/", status: "200" },
      { url: "https://example.com/docs/b.pdf", status: "301" },
      { url: "https://www.example.com/x", status: "404" },
      { url: "https://blog.example.com/c", status: "200" },
    ],
  });
  try {
    const r = await oldUrlList({ site: SITE, commonCrawl: true, yes: true, cc: s.cc });
    assert.deepEqual(
      r.rows.map(x => x.url),
      ["https://www.example.com/a/", "https://example.com/docs/b.pdf"],
    );
    assert.deepEqual(
      s.hits.map(h => h.split("?")[0]),
      ["/collinfo.json", "/CC-MAIN-2026-47-index", "/CC-MAIN-2026-43-index"],
      "stops at the first crawl with captures",
    );
    const q = new URLSearchParams(s.hits[1].split("?")[1]);
    assert.deepEqual([q.get("url"), q.get("matchType"), q.get("output")], ["example.com", "domain", "json"]);
    assert.ok(
      r.notes.some(n => /Common Crawl's 2026-43/.test(n) && /isn't the whole old site/.test(n)),
      r.notes.join("\n"),
    );

    const dir = tmp();
    writeFileSync(join(dir, "Pages.csv"), "Top pages,Clicks\nhttps://www.example.com/kept/,3\n");
    const asked = s.hits.length,
      other = await oldUrlList({ site: SITE, pages: join(dir, "Pages.csv"), commonCrawl: true, yes: true, cc: s.cc });
    assert.equal(s.hits.length, asked, "not asked");
    assert.ok(other.notes.some(n => /Common Crawl wasn't asked/.test(n)));
  } finally {
    await s.close();
  }
});

test("old-urls needs a source, and --site for Search Console, the sitemaps and the logs", async () => {
  for (const args of [
    [],
    ["--site", SITE],
    ["--google"],
    ["--sitemap"],
    ["--logs", "access.log"],
    ["--ga4", "123"],
    ["--common-crawl"],
    ["--site", "example.com", "--google"],
  ])
    await assert.rejects(
      node([CLI, ...args], { cwd: tmp() }),
      e => e.code === 2 && /usage: node old-urls\.mjs/.test(e.stderr + e.stdout),
      args.join(" "),
    );
  const { stdout } = await node([CLI, "--help"]);
  assert.match(stdout, /^usage: node old-urls\.mjs/);
  for (const line of stdout.split("\n")) assert.ok(line.length <= 100, line);
});

test("--common-crawl without --yes is a dry run that names what it would send", async () => {
  const s = await fakeCommonCrawl({ "CC-MAIN-2026-43": [{ url: "https://www.example.com/a/", status: "200" }] });
  try {
    const r = await oldUrlList({ site: SITE, commonCrawl: true, cc: s.cc });
    assert.deepEqual(s.hits, [], "nothing sent");
    assert.deepEqual(r.rows, []);
    assert.ok(
      r.notes.some(
        n => /dry run/.test(n) && /example\.com/.test(n) && /index\.commoncrawl\.org/.test(n) && /--yes/.test(n),
      ),
      r.notes.join("\n"),
    );
  } finally {
    await s.close();
  }
});

test("a rerun keeps the new URLs the owner filled in, and the old URLs it no longer finds", async () => {
  const dir = tmp(),
    out = join(dir, "old-urls.csv");
  writeFileSync(join(dir, "Pages.csv"), "Top pages,Clicks\nhttps://example.com/y/,9\nhttps://example.com/x/,3\n");
  writeFileSync(
    out,
    "old,new,clicks\nhttps://example.com/y/,/new-y/,5\nhttps://example.com/x/,suggested: /x2/,3\nhttps://example.com/gone/,/kept/,\n",
  );
  const { stdout } = await node([CLI, "--pages", join(dir, "Pages.csv"), "--site", SITE, "--out", out]);
  assert.deepEqual(
    parseCsv(readFileSync(out, "utf8")).map(r => [r.old, r.new, r.clicks]),
    [
      ["https://example.com/y/", "/new-y/", "9"],
      ["https://example.com/x/", "", "3"],
      ["https://example.com/gone/", "/kept/", ""],
    ],
  );
  assert.match(stdout, /kept the 2 new URLs already filled in/);
});
