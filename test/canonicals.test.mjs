import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { serve } from "./serve.mjs";
import { SCRIPTS, node, tmp } from "./helpers.mjs";

const ORIGIN = "https://site.example";
const COPY =
  "Our engineers fix leaks, radiators and hot water faults across the city every day of the week, with a clear written estimate before any work starts and a tidy finish afterwards. ".repeat(
    2,
  );
const canonical = path => `<link rel="canonical" href="${ORIGIN}${path}">`;
const page = (title, { head = "", body = "" } = {}) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>${head}</head><body><main><h1>${title}</h1><p>${COPY}</p>${body}</main></body></html>`;
const links = paths => paths.map(p => `<a href="${p}">Go to ${p}</a>`).join(" ");

// Pages by path and query ({ "/list/?page=2": html }), crawled as ORIGIN.
async function crawlSite(pages, { args = [] } = {}) {
  const out = join(tmp(), "crawl.json");
  const site = await serve(tmp(), {
    before: (req, res) => {
      if (req.url === "/robots.txt")
        res.writeHead(200, { "Content-Type": "text/plain" }).end("User-agent: *\nAllow: /\n");
      else if (pages[req.url]) res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(pages[req.url]);
      else res.writeHead(404, { "Content-Type": "text/html" }).end("<!doctype html><title>Not found</title>");
      return true;
    },
  });
  try {
    await node([join(SCRIPTS, "seo-crawl.mjs"), "--url", site.url, "--site-origin", ORIGIN, "--out", out, ...args]);
  } finally {
    await site.close();
  }
  return JSON.parse(readFileSync(out, "utf8"));
}
const findingOf = (r, check) => r.findings.find(f => f.check === check);
const where = e => {
  const u = new URL(e.url);
  return u.pathname + u.search;
};
const pathsOf = (r, check) => (findingOf(r, check)?.evidence || []).map(where).sort();

test("most pages naming one URL as their canonical is one site-wide blocker, not a canonical-not-self per page", async () => {
  const r = await crawlSite({
    "/": page("Boiler repairs and servicing in Leeds", { head: canonical("/"), body: links(["/a/", "/b/", "/c/"]) }),
    "/a/": page("Boiler servicing for landlords", { head: canonical("/") }),
    "/b/": page("Emergency radiator repairs", { head: canonical("/") }),
    "/c/": page("Hot water cylinder fitting", { head: canonical("/") }),
  });
  assert.deepEqual(pathsOf(r, "canonical-one-url-sitewide"), ["/a/", "/b/", "/c/"]);
  const f = findingOf(r, "canonical-one-url-sitewide");
  assert.deepEqual([f.rule, f.severity], ["URL-04", "blocker"]);
  assert.match(f.evidence[0].detail, /→ https:\/\/site\.example\/$/);
  assert.ok(!findingOf(r, "canonical-not-self"));
  // 3 of 5 other pages is under 80%: each stays a canonical-not-self.
  const some = await crawlSite({
    "/": page("Boiler repairs and servicing in Leeds", {
      head: canonical("/"),
      body: links(["/a/", "/b/", "/c/", "/d/", "/e/"]),
    }),
    "/a/": page("Boiler servicing for landlords", { head: canonical("/") }),
    "/b/": page("Emergency radiator repairs", { head: canonical("/") }),
    "/c/": page("Hot water cylinder fitting", { head: canonical("/") }),
    "/d/": page("Gas safety certificates", { head: canonical("/d/") }),
    "/e/": page("Underfloor heating installs", { head: canonical("/e/") }),
  });
  assert.ok(!findingOf(some, "canonical-one-url-sitewide"));
  assert.deepEqual(pathsOf(some, "canonical-not-self"), ["/a/", "/b/", "/c/"]);
});
