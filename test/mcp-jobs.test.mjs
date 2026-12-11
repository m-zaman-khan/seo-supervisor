import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmp } from "./helpers.mjs";
import { normalSite, siteFolder, reportsRoot } from "../mcp/paths.mjs";
import { startJob, jobState, cancelJob, runningJob, listJobs } from "../mcp/jobs.mjs";

const until = async (id, folder, ms = 10000) => {
  const end = Date.now() + ms;
  for (;;) {
    const s = jobState(id, folder);
    if (s.state !== "running" || Date.now() > end) return s;
    await new Promise(r => setTimeout(r, 50));
  }
};

test("normalSite adds https to a bare host and keeps a path", async () => {
  assert.deepEqual(await normalSite("example.com"), { ok: true, url: "https://example.com/" });
  assert.equal((await normalSite("https://www.example.com/blog/post")).url, "https://www.example.com/blog/post");
});

test("normalSite allows this computer's own dev servers", async () => {
  assert.equal((await normalSite("http://localhost:3000")).ok, true);
  assert.equal((await normalSite("http://127.0.0.1:8080/")).ok, true);
});

test("normalSite refuses other schemes, private networks and junk with a reason", async () => {
  for (const bad of [
    "ftp://x.example",
    "http://192.168.1.10",
    "http://10.0.0.5/",
    "http://printer.local/",
    "nope",
    "",
  ]) {
    const r = await normalSite(bad);
    assert.equal(r.ok, false, bad);
    assert.match(r.error, /\S{10}/, bad);
  }
});

test("reportsRoot defaults to Documents/SEO Supervisor and honours SEO_SUPERVISOR_REPORTS", () => {
  assert.equal(reportsRoot({ HOME: "/h", USERPROFILE: "/h" }), join("/h", "Documents", "SEO Supervisor"));
  assert.equal(reportsRoot({ SEO_SUPERVISOR_REPORTS: "/r" }), "/r");
  // Claude Desktop passes a folder setting nobody changed as raw text.
  for (const raw of ["${HOME}/Documents/SEO Supervisor", "${user_config.reports_folder}"])
    assert.equal(
      reportsRoot({ HOME: "/h", USERPROFILE: "/h", SEO_SUPERVISOR_REPORTS: raw }),
      join("/h", "Documents", "SEO Supervisor"),
    );
});

test("a step that can't start ends the job with the reason, and the server lives on", async () => {
  const folder = tmp(),
    real = process.execPath;
  process.execPath = join(folder, "no-such-node");
  try {
    const { id } = startJob({ kind: "audit", folder, steps: [{ script: "-e", args: ["1"] }] });
    const s = await until(id, folder);
    assert.equal(s.state, "failed");
    assert.match(s.reason, /no-such-node/);
    await new Promise(r => setTimeout(r, 200));
  } finally {
    process.execPath = real;
  }
});

test("siteFolder keeps one folder per host, under a root with a space", () => {
  const root = join(tmp(), "Zaman Khan", "SEO Supervisor");
  const f = siteFolder("https://www.example.com/blog/", undefined, root);
  assert.equal(f.host, "www.example.com");
  assert.equal(f.dir, join(root, "www.example.com"));
  assert.equal(f.audit, join(root, "www.example.com", "seo-audit"));
  assert.equal(siteFolder("https://www.example.com/", "/proj/seo-audit", root).audit, "/proj/seo-audit");
  // A colon can't be in a Windows folder name.
  assert.equal(siteFolder("http://localhost:3000/", undefined, root).host, "localhost-3000");
});

test("a two-step job runs in order and ends done", async () => {
  const folder = tmp();
  const out = join(folder, "order.txt");
  const { id } = startJob({
    kind: "audit",
    folder,
    steps: [
      { script: "-e", args: [`require("fs").appendFileSync(${JSON.stringify(out)}, "one;")`] },
      { script: "-e", args: [`require("fs").appendFileSync(${JSON.stringify(out)}, "two;")`] },
    ],
  });
  const s = await until(id, folder);
  assert.equal(s.state, "done");
  assert.equal(readFileSync(out, "utf8"), "one;two;");
  assert.equal(listJobs(folder)[0].id, id);
});

test("a failing step ends failed with its last stderr line as the reason", async () => {
  const folder = tmp();
  const { id } = startJob({
    kind: "audit",
    folder,
    steps: [
      {
        script: "-e",
        args: ['console.error("noise"); console.error("seo-crawl: the site answered 404"); process.exit(1)'],
      },
      { script: "-e", args: ["0"] },
    ],
  });
  const s = await until(id, folder);
  assert.equal(s.state, "failed");
  assert.equal(s.reason, "seo-crawl: the site answered 404");
});

test("cancelJob stops a running job, and runningJob names it while it runs", async () => {
  const folder = tmp();
  const { id } = startJob({ kind: "audit", folder, steps: [{ script: "-e", args: ["setTimeout(() => {}, 60000)"] }] });
  assert.equal(runningJob(folder), id);
  assert.equal(cancelJob(id, folder), true);
  assert.equal((await until(id, folder)).state, "cancelled");
  assert.equal(runningJob(folder), null);
});

test("a job left running by a process that's gone reads as stopped", () => {
  const folder = tmp();
  mkdirSync(join(folder, "mcp-jobs"), { recursive: true });
  const state = {
    id: "dead0001",
    kind: "audit",
    state: "running",
    pid: 2147480000,
    startedAt: new Date().toISOString(),
    step: 0,
    steps: 3,
  };
  writeFileSync(join(folder, "mcp-jobs", "dead0001.json"), JSON.stringify(state));
  const s = jobState("dead0001", folder);
  assert.equal(s.state, "stopped");
  assert.match(s.reason, /app closed/);
  assert.equal(runningJob(folder), null);
});

test("arguments with spaces reach the step unchanged", async () => {
  const folder = join(tmp(), "Zaman Khan");
  const out = join(folder, "args.json");
  const { id } = startJob({
    kind: "audit",
    folder,
    steps: [
      {
        script: "-e",
        args: [
          `require("fs").writeFileSync(process.argv[1], JSON.stringify(process.argv.slice(2)))`,
          out,
          "C:\\Users\\Zaman Khan\\a b",
          "x",
        ],
      },
    ],
  });
  assert.equal((await until(id, folder)).state, "done");
  assert.deepEqual(JSON.parse(readFileSync(out, "utf8")), ["C:\\Users\\Zaman Khan\\a b", "x"]);
});

test("an unknown id is a clear error", () => {
  assert.throws(() => jobState("nope1234", tmp()), /No audit with id nope1234/);
});

test("a crawl still running after the app closed counts as running, and can be cancelled", async () => {
  const { spawn } = await import("node:child_process");
  const folder = tmp();
  const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], { stdio: "ignore" });
  try {
    mkdirSync(join(folder, "mcp-jobs"), { recursive: true });
    const state = {
      id: "orph0001",
      kind: "audit",
      state: "running",
      pid: 2147480000,
      childPid: child.pid,
      startedAt: new Date().toISOString(),
      step: 0,
      steps: 4,
    };
    writeFileSync(join(folder, "mcp-jobs", "orph0001.json"), JSON.stringify(state));
    assert.equal(jobState("orph0001", folder).state, "running");
    assert.equal(runningJob(folder), "orph0001");
    assert.equal(cancelJob("orph0001", folder), true);
    await new Promise(r => child.once("exit", r));
    assert.equal(jobState("orph0001", folder).state, "cancelled");
  } finally {
    child.kill();
  }
});

test("a job's own state file failing to save never crashes the server", async () => {
  const folder = tmp();
  let crashed = null;
  const onCrash = e => (crashed = e);
  process.on("unhandledRejection", onCrash);
  try {
    const jobs = join(folder, "mcp-jobs");
    startJob({
      kind: "audit",
      folder,
      steps: [
        { script: "-e", args: [`require("fs").rmSync(${JSON.stringify(jobs)}, { recursive: true, force: true })`] },
        { script: "-e", args: ["0"] },
      ],
    });
    await new Promise(r => setTimeout(r, 1500));
    assert.equal(crashed, null, String(crashed));
  } finally {
    process.off("unhandledRejection", onCrash);
  }
});

test("a bare address on this computer means http, as dev servers serve", async () => {
  assert.equal((await normalSite("localhost:3000")).url, "http://localhost:3000/");
  assert.equal((await normalSite("127.0.0.1:8080/shop")).url, "http://127.0.0.1:8080/shop");
  assert.equal((await normalSite("www.example.com")).url, "https://www.example.com/");
});

test("a step that crashes gives its error as the reason, not Node's version line", async () => {
  const folder = tmp();
  const { id } = startJob({
    kind: "audit",
    folder,
    steps: [{ script: "-e", args: ['throw new Error("the crawl broke here")'] }],
  });
  const s = await until(id, folder);
  assert.equal(s.state, "failed");
  assert.match(s.reason, /the crawl broke here/);
  const { whyFailed } = await import("../mcp/run.mjs");
  const crash =
    'file:///x.mjs:1\nthrow new Error("boom")\n^\n\nError: boom\n    at file:///x.mjs:1:7\n\nNode.js v26.14.0\n';
  assert.equal(whyFailed({ stderr: crash, stdout: "" }), "Error: boom");
});

test("a folder must be a full path, since the server's own working folder isn't the owner's", async () => {
  const { auditFolderOf } = await import("../mcp/where.mjs");
  assert.throws(() => siteFolder("https://www.example.com/", "seo-audit"), /full path/);
  await assert.rejects(auditFolderOf({ folder: "./seo-audit" }), /full path/);
  const full = join(tmp(), "seo-audit");
  assert.equal(siteFolder("https://www.example.com/", full).audit, full);
  assert.equal((await auditFolderOf({ folder: full })).audit, full);
});

test("a soft step that fails becomes a note, and the steps after it still run", async () => {
  const folder = tmp();
  const { id } = startJob({
    kind: "audit",
    folder,
    steps: [
      { script: "-e", args: ['console.error("an earlier warning")'] },
      {
        script: "-e",
        args: ['console.log("PostHog: the key was refused"); process.exit(1)'],
        soft: true,
        label: "PostHog",
      },
      { script: "-e", args: ['require("fs").writeFileSync("after.txt", "ran")'] },
    ],
  });
  const s = await until(id, folder);
  assert.equal(s.state, "done");
  assert.deepEqual(s.notes, ["PostHog didn't answer: PostHog: the key was refused"]);
  assert.equal(readFileSync(join(folder, "after.txt"), "utf8"), "ran");
  assert.deepEqual(s.labels, ["", "PostHog", ""]);
});
