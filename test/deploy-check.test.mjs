// @ts-check
import { test } from "node:test";
import assert from "node:assert/strict";
import { deployCheck } from "../skills/seo-supervisor/scripts/deploy-check.mjs";

const SITE = "http://site.test";
// routes: path -> [status, body, headers]; any other path answers 404.
const web = routes => async url => {
  const r = routes[new URL(url).pathname];
  return new Response(r ? r[1] : "no", {
    status: r ? r[0] : 404,
    headers: { "content-type": "text/html", ...(r?.[2] || {}) },
  });
};
const run = (routes, opts = {}) => deployCheck(SITE, { fetchFn: web(routes), ...opts });
const checkOf = async (routes, id, opts) => (await run(routes, opts)).checks.find(c => c.id === id);
const ROBOTS = [200, "User-agent: *\nAllow: /\n", { "content-type": "text/plain" }];
const home = (head = "", body = "", headers = {}) => ({
  "/": [200, `<!doctype html><html><head><title>Home</title>${head}</head><body>${body}</body></html>`, headers],
  "/robots.txt": ROBOTS,
});

test("deploy-check reads the home page's canonical from the Link header too", async () => {
  const self = `<${SITE}/>; rel="canonical"`,
    other = `<${SITE}/other/>; rel="canonical"`,
    tag = `<link rel="canonical" href="${SITE}/">`;
  let c = await checkOf(home("", "", { link: self }), "canonical");
  assert.equal(c.state, "ok", c.text);
  c = await checkOf(home("", "", { link: other }), "canonical");
  assert.equal(c.state, "warning");
  assert.match(c.text, /points to http:\/\/site\.test\/other\//);
  c = await checkOf(home(tag, "", { link: self }), "canonical");
  assert.equal(c.state, "ok", "the same URL in both is one canonical");
  c = await checkOf(home(tag, "", { link: other }), "canonical");
  assert.equal(c.state, "warning");
  assert.match(c.text, /2 canonicals/);
  c = await checkOf(home("", tag), "canonical");
  assert.equal(c.state, "warning", "Google reads a canonical only in the head");
  assert.match(c.text, /no canonical/);
  assert.match(c.text, /Link header/);
});
