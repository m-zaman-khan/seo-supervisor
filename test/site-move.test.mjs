import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { serve } from "./serve.mjs";
import { SCRIPTS, node, tmp } from "./helpers.mjs";
import { CHECKS } from "../skills/seo-supervisor/scripts/crawl/catalog.mjs";
import { oldUrls } from "../skills/seo-supervisor/scripts/checks/links.mjs";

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
// routes: path -> [status, target path]; any other path answers 200 itself.
const stubFollow = routes => async u => {
  const r = routes[new URL(u).pathname];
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
// Pages ({ "/path/": html }) served from a temp folder, with redirects ({ path: [status, to] }), crawled as O.
async function crawl(pages, redirects, args, out = join(tmp(), "seo-crawl.json")) {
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

test("with no earlier crawl of the old pages, a note says the pages weren't compared", async () => {
  const r = await run(["/a"], { "/a": [301, "/new-a"], "/a/": [301, "/new-a"] }, { earlier: () => [] });
  assert.ok(
    r.notes.some(n => /weren't compared/.test(n) && /before the move/.test(n)),
    r.notes.join("\n"),
  );
});
