import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { serve } from "./serve.mjs";
import { SCRIPTS, node, tmp } from "./helpers.mjs";
import { CHECKS } from "../skills/seo-supervisor/scripts/crawl/catalog.mjs";
import { oldUrls } from "../skills/seo-supervisor/scripts/checks/links.mjs";
import { deployCheck } from "../skills/seo-supervisor/scripts/deploy-check.mjs";

const O = "https://site.example";
const store = () => {
  const findings = new Map(),
    notes = [];
  return {
    findings,
    notes,
    evalRules: () => {},
    add: (k, url, detail) => {
      const f = findings.get(k) || findings.set(k, { count: 0, evidence: [] }).get(k);
      f.count++;
      f.evidence.push(detail == null ? { url } : { url, detail });
    },
  };
};
// routes: URL or path -> [status, target]; any other URL answers 200 itself.
const stubFollow = routes => async u => {
  const r = routes[u] ?? routes[new URL(u).pathname];
  if (!r) return { status: 200, finalUrl: u, chain: [{ url: u, status: 200 }] };
  const to = new URL(r[1], u).href;
  return {
    status: 200,
    finalUrl: to,
    chain: [
      { url: u, status: r[0] },
      { url: to, status: 200 },
    ],
  };
};
async function run(lines, routes, { earlier, oldOrigin, ...extra } = {}) {
  const list = join(tmp(), "old.txt");
  writeFileSync(list, lines.join("\n"));
  const st = store();
  await oldUrls(
    {
      pages: new Map(),
      all: [],
      byPage: new Map(),
      add: st.add,
      evalRules: st.evalRules,
      notes: st.notes,
      startOrigin: O,
      expectOrigin: O,
      toCrawl: u => u,
      follow: stubFollow(routes),
      ...extra,
    },
    { urlList: list, nextManifest: null, earlier, oldOrigin },
  );
  const at = k => (st.findings.get(k)?.evidence || []).map(e => e.url.replace(O, ""));
  return { ...st, at };
}

test("each old URL that redirects to the home page is flagged once; the home page's own addresses aren't", async () => {
  const r = await run(["/old-a", "/old-b/", "/index.html", "/home", "/en/", "/"], {
    "/old-a": [301, "/"],
    "/old-a/": [301, "/"],
    "/old-b": [301, "/"],
    "/old-b/": [301, "/"],
    "/index.html": [301, "/"],
    "/home": [301, "/"],
    "/home/": [301, "/"],
    "/en/": [301, "/"],
    "/en": [301, "/"],
  });
  assert.deepEqual(r.at("old-url-to-home"), ["/old-a", "/old-b/"]);
  assert.match(r.findings.get("old-url-to-home").evidence[0].detail, /^301 → 200 → https:\/\/site\.example\/$/);
  assert.deepEqual(CHECKS["old-url-to-home"].slice(0, 2), ["URL-07", "medium"]);
  assert.ok(!r.findings.has("old-urls-same-target"), "the home page is judged URL by URL");
});

test("a home page that redirects to /en/ is still the home page", async () => {
  const home = { finalUrl: O + "/en/" };
  const r = await run(["/old-a"], { "/old-a": [301, "/en/"], "/old-a/": [301, "/en/"] }, { home, start: new URL(O) });
  assert.deepEqual(r.at("old-url-to-home"), ["/old-a"]);
});

test("5 old URLs landing on one other page are a catch-all; 4 are a merge", async () => {
  const five = Array.from({ length: 5 }, (_, i) => `/m${i}`),
    four = Array.from({ length: 4 }, (_, i) => `/t${i}`);
  const routes = {};
  for (const p of five) routes[p] = routes[p + "/"] = [301, "/merged/"];
  for (const p of four) routes[p] = routes[p + "/"] = [301, "/two/"];
  const r = await run([...five, ...four, "/kept"], { ...routes, "/kept": [301, "/kept/"] });
  assert.deepEqual(r.at("old-urls-same-target"), ["/merged/"]);
  assert.match(r.findings.get("old-urls-same-target").evidence[0].detail, /^5 old URLs redirect here, e\.g\. \/m0/);
  assert.match(CHECKS["old-urls-same-target"][3], /5 or more old URLs \(our own line\)/);
});

test("old,new pairs: a redirect to another page and an old URL still answering itself are flagged", async () => {
  const r = await run(
    ["old,new,clicks", "/a,/new-a,40", "/b,/new-b", '"/c",/new-c', "/d,https://site.example/new-d", "/e,,12", "/f,/f/"],
    {
      "/a": [301, "/new-a"],
      "/a/": [301, "/new-a"],
      "/b": [301, "/other"],
      "/b/": [301, "/other"],
      "/d": [308, "/new-d/"],
      "/d/": [308, "/new-d/"],
      "/f": [301, "/f/"],
    },
  );
  assert.deepEqual(r.at("redirect-wrong-target"), ["/b"]);
  assert.match(
    r.findings.get("redirect-wrong-target").evidence[0].detail,
    /\/other, not https:\/\/site\.example\/new-b$/,
  );
  assert.deepEqual(r.at("old-url-not-redirected"), ["/c"], "/e has no new URL, and /f's new URL is itself");
  assert.match(
    r.findings.get("old-url-not-redirected").evidence[0].detail,
    /^answers 200 itself; its new URL is .*\/new-c$/,
  );
  assert.deepEqual(
    ["redirect-wrong-target", "old-url-not-redirected"].map(k => CHECKS[k].slice(0, 2)),
    [
      ["URL-07", "medium"],
      ["URL-07", "high"],
    ],
  );
});

test("old,new pairs from JSON: from/to, source/destination and an object of old to new", async () => {
  for (const json of [
    [
      { from: "/b", to: "/new-b" },
      { source: "/c", destination: "/new-c" },
    ],
    { "/b": "/new-b", "/c": { status: 301 } },
  ]) {
    const list = join(tmp(), "old.json");
    writeFileSync(list, JSON.stringify(json));
    const st = store();
    await oldUrls(
      {
        pages: new Map(),
        all: [],
        byPage: new Map(),
        ...st,
        startOrigin: O,
        expectOrigin: O,
        toCrawl: u => u,
        follow: stubFollow({ "/b": [301, "/elsewhere"], "/b/": [301, "/elsewhere"] }),
      },
      { urlList: list, nextManifest: null },
    );
    assert.equal(st.findings.get("redirect-wrong-target")?.count, 1, JSON.stringify(json));
    assert.equal(st.findings.get("old-url-not-redirected")?.count, Array.isArray(json) ? 1 : undefined);
  }
});

const newPage = (path, over = {}) => [
  O + path,
  { finalUrl: O + path, html: true, title: "", headings: [], h1Count: 0, types: [], noindex: false, ...over },
];
test("a new page that lost its old page's title, H1, structured data or indexing is flagged, from an earlier crawl", async () => {
  const earlier = [
    { pages: [{ url: "https://old.example/x", status: 200, title: "X", h1: 1, schema: ["Product"] }] },
    {
      pages: [
        {
          url: "https://old.example/a/",
          status: 200,
          title: "Boiler A",
          h1: 1,
          schema: ["Product", "BreadcrumbList", "HowTo"],
          noindex: false,
        },
        { url: "https://old.example/b", status: 200, title: "B", h1: 1, schema: [] },
      ],
    },
  ];
  const byPage = new Map([
    newPage("/new-a", { types: ["BreadcrumbList"], noindex: true }),
    newPage("/new-b", { title: "B", h1Count: 1, headings: [{ level: 1, text: "B" }] }),
  ]);
  const routes = {
    "/a": [301, "/new-a"],
    "/a/": [301, "/new-a"],
    "/b": [301, "/new-b"],
    "/b/": [301, "/new-b"],
    "/x": [301, "/new-x"],
  };
  const r = await run(["/a,/new-a", "/b", "/x"], routes, { byPage, earlier: () => earlier });
  assert.deepEqual(r.at("moved-page-lost"), ["/new-a"], "HowTo is retired; /new-x wasn't crawled");
  assert.equal(
    r.findings.get("moved-page-lost").evidence[0].detail,
    "replaces /a; lost the title, the H1, Product structured data, and it's noindex now",
  );
  assert.deepEqual(CHECKS["moved-page-lost"].slice(0, 2), ["URL-07", "medium"]);
  const pre = await run(["/a"], routes, { byPage, earlier: () => earlier, ignoreNoindex: true });
  assert.doesNotMatch(pre.findings.get("moved-page-lost").evidence[0].detail, /noindex/, "expected before launch");
});

const html = (title, h1 = title, body = "") =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title></head><body><main>${h1 ? `<h1>${h1}</h1>` : ""}<p>${"Boiler repairs and servicing across the city, with a written price first. ".repeat(8)}</p>${body}</main></body></html>`;
// Pages ({ "/path/": html }) served from a temp folder, with redirects ({ path: [status, to] }), crawled as O. started
// gets the server's address before the crawl.
async function crawl(pages, redirects, args, out = join(tmp(), "seo-crawl.json"), started = u => u) {
  const dir = tmp();
  for (const [p, body] of Object.entries(pages)) {
    mkdirSync(join(dir, p), { recursive: true });
    writeFileSync(join(dir, p, "index.html"), body);
  }
  writeFileSync(join(dir, "robots.txt"), "User-agent: *\nAllow: /\n");
  const site = await serve(dir, {
    before(req, res) {
      const to = redirects[new URL(req.url, "http://x").pathname];
      if (!to) return false;
      res.writeHead(to[0], { Location: to[1] }).end();
      return true;
    },
  });
  started(site.url);
  try {
    await node([join(SCRIPTS, "seo-crawl.mjs"), "--url", site.url, "--site-origin", O, "--out", out, ...args]);
  } finally {
    await site.close();
  }
  return JSON.parse(readFileSync(out, "utf8"));
}

test("the crawl compares a moved page with the old page in the crawl it replaces, then files that crawl", async () => {
  const out = join(tmp(), "seo-crawl.json"),
    list = join(tmp(), "old.csv");
  writeFileSync(
    out,
    JSON.stringify({
      crawledAt: "2026-10-01T00:00:00.000Z",
      pages: [{ url: `${O}/boilers.html`, status: 200, title: "Boilers", h1: 1, schema: ["Product"] }],
    }),
  );
  writeFileSync(list, `old,new\n${O}/boilers.html,${O}/boilers/\n`);
  const r = await crawl(
    {
      "/": html("Boiler repairs in Leeds", undefined, '<a href="/boilers/">Boilers</a>'),
      "/boilers/": html("Boilers", ""),
    },
    { "/boilers.html": [301, "/boilers/"] },
    ["--urls", list],
    out,
  );
  const f = r.findings.find(x => x.check === "moved-page-lost");
  assert.deepEqual(
    f?.evidence.map(e => [new URL(e.url).pathname, e.detail]),
    [["/boilers/", "replaces /boilers.html; lost the H1, Product structured data"]],
  );
  assert.ok(existsSync(join(out, "..", "history", "2026-10-01-seo-crawl.json")), "the replaced crawl is in history/");
});

const OLD = "https://old.example";
test("--old-origin asks each old path on the old domain, which must redirect to the same path or its new URL", async () => {
  const asked = [],
    all = [];
  const routes = {
    [OLD + "/a"]: [301, O + "/a"],
    [OLD + "/b"]: [301, O + "/"],
    [OLD + "/d"]: [301, O + "/new-d"],
    [OLD + "/e"]: [302, O + "/e"],
    [OLD + "/f"]: [301, O + "/f"],
  };
  const follow = stubFollow(routes);
  const r = await run(["/a", "/b", "/c", "/d,/new-d", "/e", `${OLD}/f`, "/g"], routes, {
    oldOrigin: OLD,
    all,
    follow: async u => {
      asked.push(u);
      return u.endsWith("/g") ? { status: 0, error: "old.example isn't a public address", chain: [] } : follow(u);
    },
  });
  assert.deepEqual(
    asked,
    ["/a", "/b", "/c", "/d", "/e", "/f", "/g"].map(p => OLD + p),
    "the old domain only, each path as listed",
  );
  const urls = k => (r.findings.get(k)?.evidence || []).map(e => e.url);
  assert.deepEqual(urls("redirect-wrong-target"), [OLD + "/b"]);
  assert.match(
    r.findings.get("redirect-wrong-target").evidence[0].detail,
    /site\.example\/, not https:\/\/site\.example\/b$/,
  );
  assert.deepEqual(urls("old-url-not-redirected"), [OLD + "/c"]);
  assert.deepEqual(urls("old-url-temporary"), [OLD + "/e"]);
  assert.ok(!r.findings.has("redirect-broken"), "a refused address isn't an error page");
  assert.ok(
    r.notes.some(n => /old\.example\/g/.test(n) && /public address/.test(n)),
    r.notes.join("\n"),
  );
  assert.deepEqual(all, [], "the old domain's answers stay out of this site's records");
});

test("--old-origin end to end: the old server is asked, and its redirects are judged against the crawled site", async () => {
  const dir = tmp(),
    list = join(tmp(), "old.txt");
  writeFileSync(list, "/a/\n/c/\n");
  let newOrigin = "";
  const old = await serve(dir, {
    before(req, res) {
      if (req.url === "/a/") res.writeHead(301, { Location: newOrigin + "/a/" }).end();
      else res.writeHead(200, { "Content-Type": "text/html" }).end(html("Old page C"));
      return true;
    },
  });
  try {
    const r = await crawl(
      { "/": html("Boiler repairs in Leeds", undefined, '<a href="/a/">A</a>'), "/a/": html("Boilers") },
      {},
      ["--urls", list, "--old-origin", old.url],
      undefined,
      u => (newOrigin = u),
    );
    const urls = k => (r.findings.find(f => f.check === k)?.evidence || []).map(e => e.url);
    assert.deepEqual(urls("old-url-not-redirected"), [old.url + "/c/"]);
    assert.deepEqual(urls("redirect-wrong-target"), []);
    assert.match(r.notes.join("\n"), new RegExp(`Tested 2 old URLs on ${old.url.replace(/[.]/g, "\\.")}`));
  } finally {
    await old.close();
  }
});

test("--old-origin needs --urls, and a full address that isn't the crawled site", async () => {
  for (const [args, why] of [
    [["--old-origin", OLD], /--old-origin needs --urls/],
    [["--old-origin", "old.example", "--urls", "x.txt"], /--old-origin needs a full web address/],
  ])
    await assert.rejects(
      node([join(SCRIPTS, "seo-crawl.mjs"), "--url", "http://127.0.0.1:9", ...args], { cwd: tmp() }),
      e => e.code === 2 && why.test(e.stderr),
      args.join(" "),
    );
});

test("with no earlier crawl of the old pages, a note says the pages weren't compared", async () => {
  const r = await run(["/a"], { "/a": [301, "/new-a"], "/a/": [301, "/new-a"] }, { earlier: () => [] });
  assert.ok(
    r.notes.some(n => /weren't compared/.test(n) && /before the move/.test(n)),
    r.notes.join("\n"),
  );
});

// ---------- deploy-check --staging ----------
// sites: origin -> path -> [status, body, headers]; a missing origin doesn't resolve.
const fakeWeb = sites => async url => {
  const x = new URL(url);
  if (!sites[x.origin]) throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } });
  const r = sites[x.origin][x.pathname];
  return new Response(r ? r[1] : "", {
    status: r ? r[0] : 404,
    headers: { "content-type": "text/html", ...(r?.[2] || {}) },
  });
};
const LIVE = {
  "/": [200, `<html><head><link rel="canonical" href="http://site.test/"></head></html>`],
  "/robots.txt": [200, "User-agent: *\nAllow: /\n"],
};
const stagingOf = async (home, robots = "User-agent: *\nAllow: /\n") => {
  const r = await deployCheck("http://site.test", {
    staging: "http://staging.test/some/page",
    fetchFn: fakeWeb({
      "http://site.test": LIVE,
      ...(home && { "http://staging.test": { "/": home, "/robots.txt": [200, robots] } }),
    }),
  });
  return r.checks.find(c => c.id === "staging");
};
test("deploy-check --staging warns while the staging copy can still be indexed", async () => {
  const open = await stagingOf([200, "<html><title>Staging</title></html>"]);
  assert.equal(open.state, "warning");
  assert.match(open.text, /\(http:\/\/staging\.test\) answers 200 and can be indexed/);
  assert.match(open.text, /login/);
  const blocked = await stagingOf([200, "<html></html>"], "User-agent: *\nDisallow: /\n");
  assert.equal(blocked.state, "warning", "robots.txt alone doesn't keep a page out of Google");
  assert.match(blocked.text, /robots\.txt blocks Googlebot, but/);
});

test("deploy-check --staging is fine when the staging copy is gone, behind a login, redirected or noindex", async () => {
  const cases = [
    [null, /doesn't answer/],
    [[401, ""], /asks for a login \(401\)/],
    [[410, ""], /answers 410/],
    [[301, "", { location: "http://site.test/" }], /redirects to http:\/\/site\.test\//],
    [[200, '<meta name="robots" content="noindex, nofollow">'], /is noindex: a meta tag/],
    [[200, "<html></html>", { "x-robots-tag": "noindex" }], /is noindex: the X-Robots-Tag header/],
    [[200, '<form><input name="p" type="password"></form>'], /shows a login form/],
  ];
  for (const [home, text] of cases) {
    const c = await stagingOf(home);
    assert.equal(c.state, "ok", c.text);
    assert.match(c.text, text);
  }
  const none = await deployCheck("http://site.test", { fetchFn: fakeWeb({ "http://site.test": LIVE }) });
  assert.ok(!none.checks.some(c => c.id === "staging"), "only with --staging");
});

test("deploy-check --staging needs another full address", async () => {
  const cli = join(SCRIPTS, "deploy-check.mjs");
  for (const s of ["staging.example.com", "https://www.example.com/x"])
    await assert.rejects(
      node([cli, "--site", "https://www.example.com", "--staging", s], { cwd: tmp() }),
      e => e.code === 2 && /--staging needs/.test(e.stderr),
      s,
    );
});
