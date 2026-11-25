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

test("deploy-check judges Bing by Bingbot's own robots.txt group, else User-agent: *", async () => {
  const state = txt => checkOf({ ...home(), "/robots.txt": [200, txt, ROBOTS[2]] }, "robots");
  let c = await state("User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nAllow: /\n");
  assert.equal(c.state, "warning");
  assert.match(c.text, /Bingbot/);
  c = await state("User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nAllow: /\n\nUser-agent: Bingbot\nAllow: /\n");
  assert.equal(c.state, "warning", "other search engines are still kept out");
  assert.match(c.text, /Googlebot and Bingbot have their own groups/);
  c = await state("User-agent: *\nAllow: /\n\nUser-agent: bingbot\nDisallow: /\n");
  assert.equal(c.state, "warning", "Bing's own group blocks it even when * allows everything");
  assert.match(c.text, /blocks Bingbot from the whole site \(its own User-agent: Bingbot group\)/);
  c = await state("User-agent: *\nDisallow: /private\n");
  assert.equal(c.state, "ok");
});

test("deploy-check warns on a noindex that only Bing obeys", async () => {
  const noindex = (head, headers) => checkOf(home(head, "", headers), "noindex");
  let c = await noindex('<meta name="bingbot" content="noindex">');
  assert.equal(c.state, "warning");
  assert.match(c.text, /noindex for Bing only: a meta tag says <meta name="bingbot"/);
  c = await noindex("", { "x-robots-tag": "bingbot: noindex" });
  assert.equal(c.state, "warning");
  assert.match(c.text, /the X-Robots-Tag header says bingbot: noindex/);
  c = await noindex('<meta name="robots" content="noindex">');
  assert.equal(c.state, "blocker", "everyone's noindex is still a blocker");
  c = await noindex('<meta name="googlebot" content="noindex"><meta name="bingbot" content="noindex">');
  assert.equal(c.state, "blocker");
  c = await noindex('<meta name="bingbot" content="nosnippet">');
  assert.equal(c.state, "ok");
});
