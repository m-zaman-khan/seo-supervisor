import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmp } from "./helpers.mjs";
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
async function run(lines, routes, extra = {}) {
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
    { urlList: list, nextManifest: null },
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
