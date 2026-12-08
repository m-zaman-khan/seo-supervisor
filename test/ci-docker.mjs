#!/usr/bin/env node
// Runs the jobs of .github/workflows/ci.yml in Docker on this computer, on Linux with GitHub's 2 CPUs and 7 GB, so a
// failure shows up here before a push makes it public. Tests the working copy as it is, committed or not; changes
// nothing in it. Needs Docker running.
//   node test/ci-docker.mjs [offline|browser|all] [--node 22,24,26] [--repeat 3]
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const job = args.find(a => !a.startsWith("--")) || "all";
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const nodes = opt("node", "22,24,26").split(",");
const repeat = Math.max(1, Number(opt("repeat", "1")) || 1);
if (!["offline", "browser", "all"].includes(job)) {
  console.error("Usage: node test/ci-docker.mjs [offline|browser|all] [--node 22,24,26] [--repeat 3]");
  process.exit(2);
}

// Like GitHub's ubuntu runners: Linux, 2 CPUs, 7 GB. The working copy is copied in without node_modules or .git.
const LIMITS = ["--cpus", "2", "--memory", "7g", "--shm-size", "2g"];
const COPY =
  "mkdir -p /work && tar -C /src --exclude=./node_modules --exclude=./mcp/node_modules --exclude=./mcp/skills --exclude=./dist --exclude=./.git -cf - . | tar -C /work -xf - && cd /work";
const docker = (cmd, input) =>
  spawnSync("docker", cmd, { stdio: input ? ["pipe", "inherit", "inherit"] : "inherit", input });
const run = (image, script) =>
  docker(["run", "--rm", ...LIMITS, "-v", `${ROOT}:/src:ro`, image, "bash", "-c", `set -e; ${COPY}; ${script}`]).status;

if (docker(["version", "--format", "{{.Server.Version}}"]).status !== 0) {
  console.error("ci-docker: Docker isn't running. Start Docker Desktop (or the Docker service) and try again.");
  process.exit(2);
}

const results = [];
if (job !== "browser")
  for (const v of nodes) {
    console.log(`\n=== Node ${v}: syntax, types, formatting, offline tests ===`);
    const code = run(
      `node:${v}-bookworm`,
      'for f in bin/*.mjs skills/seo-supervisor/scripts/*.mjs; do node --check "$f"; done; npm ci --no-audit --no-fund; npm ci --prefix mcp --no-audit --no-fund; npm run typecheck; npm run format:check; npm test',
    );
    results.push([`Node ${v}`, code]);
  }

if (job !== "offline") {
  // The Chrome job runs on GitHub's Ubuntu image, which ships Google Chrome; this image adds the same to Node 22.
  const IMAGE = "seo-supervisor-ci-chrome";
  const DOCKERFILE = `FROM node:22-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends wget ca-certificates fonts-liberation fonts-noto-cjk fonts-noto-color-emoji \\
 && wget -q -O /tmp/chrome.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb \\
 && apt-get install -y --no-install-recommends /tmp/chrome.deb && rm /tmp/chrome.deb && rm -rf /var/lib/apt/lists/*`;
  console.log("\n=== Building the Chrome image (cached after the first time) ===");
  if (docker(["build", "-q", "-t", IMAGE, "-"], DOCKERFILE).status !== 0) results.push(["Chrome image", 1]);
  else
    for (let i = 1; i <= repeat; i++) {
      console.log(`\n=== Chrome tests (Node 22)${repeat > 1 ? `, run ${i} of ${repeat}` : ""} ===`);
      results.push([
        `Chrome tests${repeat > 1 ? ` #${i}` : ""}`,
        run(IMAGE, "npm ci --no-audit --no-fund; npm run test:browser"),
      ]);
    }
}

if (job !== "browser") {
  // ci.yml's mcp-inspector job: the MCP project's own Inspector, in each protocol era.
  console.log("\n=== MCP server, official Inspector (Node 24) ===");
  const era = `npx -y @modelcontextprotocol/inspector@2.18.0 --cli --protocol-era "$era" node mcp/server.mjs --method tools/list`;
  results.push([
    "MCP Inspector",
    run(
      "node:24-bookworm",
      `npm ci --prefix mcp --no-audit --no-fund; for era in legacy auto modern; do ${era} > "/tmp/i-$era.json"; grep -q seo_audit "/tmp/i-$era.json" || { echo "no seo_audit in the $era era"; exit 1; }; echo "$era: ok"; done`,
    ),
  ]);
}

console.log("\n=== Summary ===");
for (const [name, code] of results) console.log(`${code === 0 ? "pass" : "FAIL"}  ${name}`);
process.exit(results.every(([, code]) => code === 0) ? 0 : 1);
