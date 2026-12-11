// The server inside Claude Desktop: its built-in Node can't start a second Node, its own folder can't be written, and
// an unset reports folder arrives as the raw "${HOME}/…" text.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, tmp } from "./helpers.mjs";
import { serve } from "./serve.mjs";
import { SKIP, connectClient, emptyHome } from "./mcp-client.mjs";

const MANIFEST = JSON.parse(readFileSync(join(ROOT, "mcp", "manifest.json"), "utf8"));
const text = r => r.content.map(c => c.text).join("\n");
let site, client, home, cwd;
const call = (name, args) => client.callTool({ name, arguments: args });

before(async () => {
  if (SKIP) return;
  site = await serve(join(ROOT, "test", "fixture-site"));
  cwd = tmp();
  const h = emptyHome();
  home = h.home;
  client = await connectClient(
    "legacy",
    [],
    {
      ...h.env,
      SEO_SUPERVISOR_REPORTS: MANIFEST.user_config.reports_folder.default,
      SEO_SUPERVISOR_NO_PAUSES: "1",
      SEO_SUPERVISOR_NO_OPEN: "1",
      NODE_OPTIONS: `--import ${pathToFileURL(join(ROOT, "test", "built-in-node.mjs")).href}`,
    },
    cwd,
  );
});
after(async () => {
  await client?.close();
  site?.close?.();
});

const started = async args => {
  const r = await call("seo_audit", { action: "start", site: site.url, ...args });
  assert.equal(r.isError, false, text(r));
  return text(r).match(/\bid ([\w-]{8})\b/)[1];
};

test("a whole audit runs on the built-in Node, into Documents", { skip: SKIP, timeout: 200000 }, async () => {
  const id = await started();
  let t;
  for (const end = Date.now() + 150000; ;) {
    t = text(await call("seo_results", { action: "status", site: site.url, id }));
    if (!/Still running/.test(t) || Date.now() > end) break;
    await new Promise(res => setTimeout(res, 300));
  }
  assert.match(t, /SEO health score: \d+\/100/);
  const reports = join(home, "Documents", "SEO Supervisor");
  const audit = join(reports, readdirSync(reports)[0], "seo-audit");
  for (const f of ["seo-crawl.json", "report.html", "fix-kit"]) assert.ok(existsSync(join(audit, f)), f);
  assert.deepEqual(readdirSync(cwd), [], "nothing lands in the app's own folder");
});

test("short calls run there too, with the script's own answer", { skip: SKIP, timeout: 60000 }, async () => {
  const ideas = text(await call("seo_writing", { action: "keyword_ideas", site: site.url }));
  assert.doesNotMatch(ideas, /ENOENT|refused|failed/i);
  const copy = await call("seo_writing", {
    action: "check_copy",
    site: site.url,
    draft: "# Bikes\n\nLorem ipsum dolor.",
  });
  assert.match(text(copy), /placeholder/i);
});

test("a running audit can be cancelled, and the server stays up", { skip: SKIP, timeout: 60000 }, async () => {
  const id = await started({ max: 50 });
  assert.match(text(await call("seo_audit", { action: "cancel", site: site.url, id })), /Cancelled/);
  let t;
  for (const end = Date.now() + 10000; ;) {
    t = text(await call("seo_results", { action: "status", site: site.url, id }));
    if (!/Still running/.test(t) || Date.now() > end) break;
    await new Promise(res => setTimeout(res, 100));
  }
  assert.match(t, /cancel/i);
});

test("a thread gives a script's output, exit code and error like a process does", { skip: SKIP }, async () => {
  const { startThread } = await import("../mcp/start-node.mjs");
  const dir = tmp();
  const run = (name, code, args = []) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, name), code);
    return new Promise(resolve => {
      const child = startThread(join(dir, name), args, ["ignore", "pipe", "pipe"]);
      let out = "",
        err = "";
      child.stdout.setEncoding("utf8").on("data", d => (out += d));
      child.stderr.setEncoding("utf8").on("data", d => (err += d));
      child.on("error", e => (err += e.message));
      child.on("close", code => resolve({ code, out, err }));
    });
  };
  const ok = await run("a step.mjs", 'console.log(process.argv.slice(2).join("|")); process.exitCode = 3;', [
    "a b",
    "--yes",
  ]);
  assert.deepEqual(ok, { code: 3, out: "a b|--yes\n", err: "" });
  const bad = await run("bad.mjs", 'console.error("note"); throw new Error("the crawl broke here");');
  assert.equal(bad.code, 1);
  assert.match(bad.err, /note[\s\S]*the crawl broke here/);
});

test("Lighthouse runs on the computer's own Node, since the app can't start its own", { skip: SKIP }, async () => {
  const src = readFileSync(join(ROOT, "skills", "seo-supervisor", "scripts", "checks", "lighthouse.mjs"), "utf8");
  assert.match(src, /process\.versions\.electron \? "node" : process\.execPath/);
});
