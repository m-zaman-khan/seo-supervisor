// @ts-check
// scripts/data/ai-bots.json drives the robots table, ai-bots-blocked, log-scan's bot list and the AI crawler probe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SCRIPTS, SKILL, node, tmp } from "./helpers.mjs";
import { AI_BOTS, BOTS, aiRobots } from "../skills/seo-supervisor/scripts/checks/agents.mjs";
import { aiBotAccess, allowedBy, checkRobots } from "../skills/seo-supervisor/scripts/checks/robots.mjs";
import { CHECKS } from "../skills/seo-supervisor/scripts/crawl/catalog.mjs";

const DATA = JSON.parse(readFileSync(join(SCRIPTS, "data", "ai-bots.json"), "utf8"));

// The ai-bots-blocked evidence and the robots table for one robots.txt, without a crawl.
function readRobots(body) {
  const found = [],
    extra = {},
    add = (check, url, detail) => found.push({ check, detail });
  const { robots, star } = checkRobots(
    { status: 200, body },
    { add, evalRules: () => {}, startOrigin: "https://site.example" },
  );
  aiBotAccess({ robots, robotsRes: { body }, star }, { add, extra, startOrigin: "https://site.example" });
  return {
    blocked: found.filter(f => f.check === "ai-bots-blocked").map(f => f.detail),
    table: extra.aiBots,
    found,
  };
}

test("every row of the data file is well formed", () => {
  const names = DATA.map(b => b.name.toLowerCase());
  assert.equal(new Set(names).size, names.length, "no name twice");
  for (const b of DATA) {
    assert.ok(b.vendor && (b.kind || b.group), b.name);
    if (b.kind) assert.match(b.kind, /^(search|training|user|other)$/, b.name);
    if (b.group) {
      assert.match(b.group, /^(search|ai-search|ai-training|other)$/, b.name);
      assert.ok(b.purpose, b.name);
    }
    for (const u of b.ips || []) assert.match(u, /^https:\/\//, b.name);
  }
});

test("the robots table is the data file's AI crawlers, in its order", () => {
  assert.deepEqual(BOTS, DATA);
  assert.deepEqual(
    AI_BOTS.map(b => b[0]),
    DATA.filter(b => b.kind).map(b => b.name),
  );
  assert.deepEqual(
    DATA.filter(b => b.probeUa).map(b => b.name),
    ["OAI-SearchBot", "Claude-SearchBot", "PerplexityBot", "ChatGPT-User", "Claude-User"],
    "the probe's user agents: three AI search crawlers and two fetchers for users",
  );
});

test("ai-bots-blocked names exactly the bots the table shows as blocked by their own group", () => {
  const { blocked, table } = readRobots(
    [
      "User-agent: MistralAI-Index",
      "Disallow: /",
      "",
      "User-agent: YandexAdditional",
      "Disallow: /",
      "",
      "User-agent: GPTBot",
      "Disallow: /",
      "",
      "User-agent: Googlebot",
      "Disallow: /",
      "",
      "User-agent: *",
      "Disallow: /private/",
    ].join("\n"),
  );
  assert.deepEqual(
    blocked,
    table.filter(b => b.robots === "blocked").map(b => b.bot),
  );
  assert.deepEqual(
    blocked.toSorted(),
    ["GPTBot", "MistralAI-Index", "YandexAdditionalBot"],
    "by name or the second name Yandex accepts; Applebot's Googlebot fallback isn't its own group",
  );
});

test("Meta's WebIndexer and ExternalAds crawlers are listed; YandexAdditional doesn't follow User-agent: *", () => {
  const row = name => DATA.find(b => b.name === name);
  assert.deepEqual([row("Meta-WebIndexer")?.kind, row("Meta-WebIndexer")?.group], ["search", "ai-search"]);
  assert.deepEqual([row("Meta-ExternalAds")?.kind, row("Meta-ExternalAds")?.group], ["other", "other"]);
  const { table, blocked } = readRobots("User-agent: *\nDisallow: /\n");
  const bot = name => table.find(b => b.bot === name);
  assert.equal(bot("YandexAdditionalBot").robots, "allowed", "Yandex: it reads only a group that names it");
  assert.equal(bot("Meta-WebIndexer").robots, "blocked-by-star");
  assert.equal(bot("Meta-ExternalAds").robots, "blocked-by-star");
  assert.deepEqual(blocked, [], "a * block is robots-blocks-all, not this finding");
  assert.ok(
    aiRobots("User-agent: Meta-ExternalFetcher\nDisallow: /\n", allowedBy).conflicts.some(c =>
      c.startsWith("Meta-WebIndexer, Meta's AI search crawler, is allowed"),
    ),
    "Meta's search crawler and its fetcher are a pair",
  );
});

test("Anthropic's retired names aren't rows; a group naming only them, with no ClaudeBot group, is flagged", () => {
  assert.ok(!DATA.some(b => /^(anthropic-ai|claude-web)$/i.test(b.name)));
  const old = readRobots("User-agent: anthropic-ai\nUser-agent: Claude-Web\nDisallow: /\n");
  assert.deepEqual(old.blocked, []);
  assert.deepEqual(
    old.found.filter(f => f.check === "anthropic-old-names").map(f => f.detail),
    ["User-agent: anthropic-ai, Claude-Web, and no group names ClaudeBot"],
  );
  const both = readRobots("User-agent: anthropic-ai\nUser-agent: ClaudeBot\nDisallow: /\n");
  assert.ok(!both.found.some(f => f.check === "anthropic-old-names"), "ClaudeBot is named");
  const open = readRobots("User-agent: Claude-Web\nAllow: /\n");
  assert.ok(!open.found.some(f => f.check === "anthropic-old-names"), "nothing kept out");
  const [, sev, , why, fix] = CHECKS["anthropic-old-names"];
  assert.equal(sev, "low");
  assert.match(why, /ClaudeBot, Claude-SearchBot and Claude-User/);
  assert.match(fix, /User-agent: ClaudeBot/);
});

test("YouBot is a search crawler, and robots.txt blocking Meta's link preview crawler is flagged", () => {
  const you = DATA.find(b => b.name === "YouBot");
  assert.deepEqual([you?.vendor, you?.kind, you?.group], ["You.com", "search", "ai-search"]);
  const share = f => f.found.filter(x => x.check === "share-crawler-blocked").map(x => x.detail);
  assert.deepEqual(share(readRobots("User-agent: facebookexternalhit\nDisallow: /\n")), [
    "User-agent: facebookexternalhit disallows /",
  ]);
  assert.deepEqual(share(readRobots("User-agent: *\nDisallow: /private/\n")), []);
  assert.deepEqual(share(readRobots("User-agent: facebookexternalhit\nDisallow: /private/\n")), []);
  const [rule, sev, , why] = CHECKS["share-crawler-blocked"];
  assert.deepEqual([rule, sev], ["META-04", "low"]);
  assert.match(why, /inferred/);
});

test("robots.txt blocking X's or LinkedIn's link preview crawler is flagged too, and PetalBot is a search crawler", () => {
  const share = f => f.found.filter(x => x.check === "share-crawler-blocked").map(x => x.detail);
  assert.deepEqual(share(readRobots("User-agent: Twitterbot\nDisallow: /\n\nUser-agent: LinkedInBot\nDisallow: /\n")), [
    "User-agent: Twitterbot disallows /",
    "User-agent: LinkedInBot disallows /",
  ]);
  assert.deepEqual(share(readRobots("User-agent: *\nDisallow: /\n")), [], "a site-wide block is robots-blocks-all's");
  const [, , title, why] = CHECKS["share-crawler-blocked"];
  assert.match(title(), /link preview/);
  assert.match(why, /Twitterbot/);
  assert.match(why, /LinkedIn/);
  for (const [name, vendor, group] of [
    ["PetalBot", "Huawei", "search"],
    ["Twitterbot", "X", "other"],
    ["LinkedInBot", "LinkedIn", "other"],
  ]) {
    const b = DATA.find(x => x.name === name);
    assert.deepEqual([b?.vendor, b?.group], [vendor, group], name);
    assert.ok(b.purpose, name);
  }
});

test("log-scan's bots are the data file's bots that visit, with their vendor, group and purpose", async () => {
  const visiting = DATA.filter(b => b.group),
    dir = tmp(),
    log = join(dir, "access.log"),
    out = join(dir, "log-scan.json");
  writeFileSync(
    log,
    visiting
      .map(
        (b, i) =>
          `1.2.3.4 - - [12/Nov/2026:10:00:${String(i % 60).padStart(2, "0")} +0000] "GET / HTTP/1.1" 200 100 "-" "Mozilla/5.0 (compatible; ${b.name}/1.1)"`,
      )
      .join("\n") + "\n",
  );
  await node([join(SCRIPTS, "log-scan.mjs"), "--log", log, "--out", out]);
  const r = JSON.parse(readFileSync(out, "utf8"));
  for (const b of visiting)
    assert.deepEqual(
      [r.bots[b.name]?.vendor, r.bots[b.name]?.group, r.bots[b.name]?.purpose],
      [b.vendor, b.group, b.purpose],
      b.name,
    );
  assert.equal(Object.keys(r.bots).length, visiting.length, "robots.txt-only names never match a visit");
});

test("the AI search lines follow Google's pages, and the rendering line claims nothing vendors don't say", () => {
  const ai = readFileSync(join(SKILL, "rules", "ai-search.md"), "utf8").split("\n");
  const training = ai.find(l => l.includes("**Training** crawlers")) || "";
  assert.match(training, /support\.google\.com\/webmasters\/answer\/16908024/);
  assert.match(training, /doesn't remove the site from AI Overviews or AI Mode/);
  const preferred = ai.find(l => l.includes("preferred sources")) || "";
  assert.match(preferred, /Search generative AI/);
  assert.match(preferred, /subdomain/);
  assert.doesNotMatch(
    readFileSync(join(SKILL, "rules", "rendering.md"), "utf8").split("\n")[2],
    /don't render it at all/,
  );
});
