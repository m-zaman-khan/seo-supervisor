// @ts-check
// Compression and cache validators on the HTML a staging or live server sends.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { SCRIPTS, node, tmp } from "./helpers.mjs";

const COPY = "Our engineers repair boilers, radiators and leaking pipes across Leeds with a written estimate first. ";
const page = (title, links = "", repeat = 120) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body><main><h1>${title}</h1><p>${COPY.repeat(repeat)}</p>${links}</main></body></html>`;
// /: compressed with an ETag. /plain/: 12 KB sent as is, with a Last-Modified. /small/: under 10 KB, no validator.
const PAGES = {
  "/": [page("Boiler repairs in Leeds", '<a href="/plain/">Plain</a> <a href="/small/">Small</a>'), { ETag: '"a1"' }],
  "/plain/": [page("Boiler servicing"), { "Last-Modified": "Mon, 23 Nov 2026 10:00:00 GMT" }],
  "/small/": [page("Radiator repairs", "", 5), {}],
};

async function crawl(t, host) {
  let askedGzip = false;
  const server = createServer((req, res) => {
    const path = new URL(req.url || "/", "http://x").pathname,
      [html, headers] = PAGES[path] || [];
    if (!html) return res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
    const gzip = path === "/" && /gzip/.test(String(req.headers["accept-encoding"]));
    askedGzip ||= gzip;
    res
      .writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        ...headers,
        ...(gzip ? { "Content-Encoding": "gzip" } : {}),
      })
      .end(gzip ? gzipSync(html) : html);
  });
  try {
    await new Promise((ok, fail) => server.once("error", fail).listen(0, host, () => ok(null)));
  } catch {
    t.skip(`${host} isn't available here`);
    return null;
  }
  const out = join(tmp(), "crawl.json");
  try {
    const { port } = /** @type {import("node:net").AddressInfo} */ (server.address());
    await node([join(SCRIPTS, "seo-crawl.mjs"), "--url", `http://${host}:${port}`, "--out", out]);
  } finally {
    await new Promise(ok => server.close(ok));
  }
  return { askedGzip, ...JSON.parse(readFileSync(out, "utf8")) };
}
const paths = (r, key) =>
  (r.findings.find(f => f.check === key)?.evidence || []).map(e => new URL(e.url).pathname).sort();

test("on a staging or live server, HTML of 10 KB or more sent uncompressed and HTML with no ETag or Last-Modified are flagged", async t => {
  const r = await crawl(t, "127.0.0.2");
  if (!r) return;
  assert.ok(r.askedGzip, "the crawler asks for compression, and / answers gzipped");
  assert.deepEqual(paths(r, "html-uncompressed"), ["/plain/"]);
  assert.deepEqual(paths(r, "html-no-validators"), ["/small/"]);
  const [gz, val] = ["html-uncompressed", "html-no-validators"].map(k => r.findings.find(f => f.check === k));
  assert.deepEqual([gz.rule, gz.severity, val.rule, val.severity], ["PERF-06", "low", "CRAWL-12", "low"]);
  assert.match(gz.evidence[0].detail, /^\d+ KB, with no Content-Encoding$/);
  assert.match(gz.why, /our own/);
  assert.match(val.why, /ETag/);
});

test("a local dev server's missing compression and validators aren't flagged: production often adds them", async t => {
  const r = await crawl(t, "127.0.0.1");
  if (!r) return;
  for (const key of ["html-uncompressed", "html-no-validators"]) assert.deepEqual(paths(r, key), [], key);
});
