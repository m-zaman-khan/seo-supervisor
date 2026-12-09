import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SCRIPTS, tmp } from "./helpers.mjs";
import { SKIP, connectClient } from "./mcp-client.mjs";

const home = tmp("seo-supervisor-keys-");
let openKeyPage, client;
const text = r => r.content.map(c => c.text).join("\n");
const keysFile = () => join(home, "keys.json");

before(async () => {
  process.env.SEO_SUPERVISOR_HOME = home;
  ({ openKeyPage } = await import("../mcp/key-page.mjs"));
  if (!SKIP) client = await connectClient("legacy", [], { SEO_SUPERVISOR_HOME: home, SEO_SUPERVISOR_NO_OPEN: "1" });
});
after(async () => client?.close());

const post = (url, body, headers = {}) =>
  fetch(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
    body: new URLSearchParams(body),
  });

test("the key page saves a key and closes", async () => {
  let opened = null;
  const page = await openKeyPage(SCRIPTS, "semrush", { open: u => (opened = u) });
  assert.equal(opened, page.url);
  assert.match(page.url, /^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{32}$/);
  const form = await (await fetch(page.url)).text();
  assert.match(form, /Semrush/);
  assert.match(form, /type="password"/);
  const saved = await post(page.url, { key: "abcdef123456semrush", cap: "3000" });
  assert.equal(saved.status, 200);
  assert.equal(await page.done, "saved");
  assert.equal(JSON.parse(readFileSync(keysFile(), "utf8")).semrush, "abcdef123456semrush");
  assert.equal(JSON.parse(readFileSync(join(home, "caps.json"), "utf8")).semrush, 3000);
  await assert.rejects(fetch(page.url));
});

test("a wrong token or a foreign Host gets 403 and saves nothing", async () => {
  const page = await openKeyPage(SCRIPTS, "moz", { open: () => {} });
  const bad = page.url.replace(/[0-9a-f]{32}$/, "0".repeat(32));
  assert.equal((await post(bad, { key: "zzzzzzzzzzzzzz" })).status, 403);
  const { port, pathname } = new URL(page.url);
  const status = await new Promise(res =>
    request({ host: "127.0.0.1", port, path: pathname, method: "GET", headers: { Host: "evil.example" } }, r =>
      res(r.statusCode),
    ).end(),
  );
  assert.equal(status, 403);
  const keys = existsSync(keysFile()) ? JSON.parse(readFileSync(keysFile(), "utf8")) : {};
  assert.equal(keys.moz, undefined);
  page.close();
});

test("a bad key is refused on the page, which stays open", async () => {
  const page = await openKeyPage(SCRIPTS, "clarity", { open: () => {} });
  const r = await post(page.url, { key: "short-code" });
  assert.equal(r.status, 400);
  assert.match(await r.text(), /Clarity API token/);
  assert.equal((await fetch(page.url)).status, 200);
  page.close();
});

test("when the browser can't be opened the link is still given", async () => {
  const page = await openKeyPage(SCRIPTS, "bing", {
    open: () => {
      throw new Error("no browser");
    },
  });
  assert.match(page.url, /^http:\/\/127\.0\.0\.1/);
  page.close();
});

test(
  "seo_connect key returns the private link, never a key, and status shows what's saved",
  { skip: SKIP },
  async () => {
    const r = await client.callTool({ name: "seo_connect", arguments: { action: "key", service: "openpagerank" } });
    assert.equal(r.isError, false, text(r));
    const url = text(r).match(/http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{32}/)?.[0];
    assert.ok(url, text(r));
    await post(url, { key: "opr-secret-key-0042" });
    const s = text(await client.callTool({ name: "seo_connect", arguments: { action: "status" } }));
    assert.match(s, /Open PageRank: saved \(…0042\)/);
    assert.doesNotMatch(s, /opr-secret-key/);
  },
);

test("seo_connect google without a sign-in file gives the steps to make one", { skip: SKIP }, async () => {
  const t = text(await client.callTool({ name: "seo_connect", arguments: { action: "google" } }));
  assert.match(t, /auth\/overview\/personal/);
  assert.match(t, /Desktop app/);
});

test("the key page shows the saved spending cap, so saving a new key keeps it", async () => {
  const { writeFileSync } = await import("node:fs");
  writeFileSync(join(home, "caps.json"), JSON.stringify({ semrush: 1200 }));
  const page = await openKeyPage(SCRIPTS, "semrush", { open: () => {} });
  try {
    const form = await (await fetch(page.url)).text();
    assert.match(form, /id="cap" name="cap" inputmode="decimal" value="1200"/);
    assert.equal((await post(page.url, { key: "abcdef123456semrush", cap: "" })).status, 200);
    await page.done;
    assert.equal(JSON.parse(readFileSync(join(home, "caps.json"), "utf8")).semrush, 1200);
  } finally {
    page.close();
  }
});
