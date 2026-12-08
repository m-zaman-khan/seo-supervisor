import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SCRIPTS, node, tmp } from "./helpers.mjs";

const CLI = join(SCRIPTS, "ahrefs-data.mjs");
const KEY = "ahrefs-test-key-9999";
const ANSWERS = {
  "/se/backlinks-stats": [
    200,
    { metrics: { all_time: 1500, all_time_refdomains: 200, live: 1200, live_refdomains: 150 } },
    50,
  ],
  "/se/domain-rating": [200, { domain_rating: { domain_rating: 45.5, ahrefs_rank: 123456 } }, 50],
  "/se/refdomains": [
    200,
    { refdomains: [{ domain: "news.example", domain_rating: 61, dofollow_links: 3, first_seen: "2025-04-01" }] },
    50,
  ],
  "/se/organic-keywords": [
    200,
    {
      keywords: [
        {
          keyword: "bike repair",
          volume: 900,
          best_position: 4,
          best_position_url: "https://www.example.com/",
          sum_traffic: 120,
        },
      ],
    },
    50,
  ],
};

async function fake(answers = ANSWERS) {
  const hits = [];
  const server = createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    hits.push({ path: u.pathname, query: Object.fromEntries(u.searchParams), auth: req.headers.authorization });
    const [status, body, units] = answers[u.pathname] || [404, { error: "no fake route" }, 0];
    res
      .writeHead(status, {
        "content-type": "application/json",
        "x-api-units-cost-total-actual": String(units),
        connection: "close",
      })
      .end(JSON.stringify(body));
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  return {
    url: `http://127.0.0.1:${server.address().port}/se`,
    hits,
    close: () => (server.closeAllConnections(), server.close()),
  };
}
const envFor = (home, srv, extra = {}) => ({
  env: {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    SEO_SUPERVISOR_HOME: join(home, ".seo-supervisor"),
    AHREFS_KEY: KEY,
    AHREFS_SITE_EXPLORER_ENDPOINT: srv.url,
    ...extra,
  },
});
const site = ["--site", "https://www.example.com"];

test("the dry run sends nothing and prices each request from Ahrefs' per-field units", async () => {
  const srv = await fake(),
    home = tmp();
  try {
    const b = await node([CLI, ...site, "--what", "backlinks", "--out", join(home, "a.json")], envFor(home, srv));
    assert.match(b.stdout, /dry run, nothing sent/);
    assert.match(b.stdout, /100 units in all/);
    const r = await node([CLI, ...site, "--what", "refdomains", "--out", join(home, "a.json")], envFor(home, srv));
    assert.match(r.stdout, /400 units in all/);
    const o = await node([CLI, ...site, "--what", "organic", "--out", join(home, "a.json")], envFor(home, srv));
    assert.match(o.stdout, /1,150 units in all/);
    assert.equal(srv.hits.length, 0);
  } finally {
    srv.close();
  }
});

test("with --yes it asks Ahrefs with the key and writes what came back", async () => {
  const srv = await fake(),
    home = tmp(),
    out = join(home, "ahrefs.json");
  try {
    const r = await node([CLI, ...site, "--what", "backlinks", "--yes", "--out", out], envFor(home, srv));
    assert.equal(srv.hits.length, 2);
    for (const h of srv.hits) {
      assert.equal(h.auth, `Bearer ${KEY}`);
      assert.equal(h.query.target, "www.example.com");
      assert.match(h.query.date, /^\d{4}-\d\d-\d\d$/);
      assert.equal(h.query.output, "json");
    }
    const saved = JSON.parse(readFileSync(out, "utf8"));
    assert.equal(saved.what, "backlinks");
    assert.equal(saved.metrics.live_refdomains, 150);
    assert.equal(saved.domainRating, 45.5);
    assert.match(r.stdout, /used 100 API units/);
  } finally {
    srv.close();
  }
});

test("a refused key names where to fix it, and a spent allowance gives Ahrefs' own words", async () => {
  const home = tmp();
  const no = await fake({ "/se/backlinks-stats": [401, { error: "Unauthorized" }, 0] });
  try {
    const e = await node(
      [CLI, ...site, "--what", "backlinks", "--yes", "--out", join(home, "x.json")],
      envFor(home, no),
    ).catch(x => x);
    assert.equal(e.code, 1);
    assert.match(e.stdout, /API keys/);
    assert.match(e.stdout, /Lite/);
  } finally {
    no.close();
  }
  const spent = await fake({ "/se/organic-keywords": [403, { error: "API units limit reached." }, 0] });
  try {
    const e = await node(
      [CLI, ...site, "--what", "organic", "--yes", "--out", join(home, "x.json")],
      envFor(home, spent),
    ).catch(x => x);
    assert.equal(e.code, 1);
    assert.match(e.stdout, /API units limit reached/);
  } finally {
    spent.close();
  }
});

test("without a key it says how to add one", async () => {
  const srv = await fake(),
    home = tmp();
  try {
    const e = await node(
      [CLI, ...site, "--what", "backlinks", "--out", join(home, "x.json")],
      envFor(home, srv, { AHREFS_KEY: "" }),
    ).catch(x => x);
    assert.equal(e.code, 2);
    assert.match(e.stderr, /connect-keys\.mjs set ahrefs|seo_connect/);
  } finally {
    srv.close();
  }
});
