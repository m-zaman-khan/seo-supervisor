#!/usr/bin/env node
// @ts-check
// The fix kit for an audit of a site whose code isn't here: what to change, in files the owner pastes into their
// website builder. Reads the audit (and the crawl beside it), writes a folder; it never contacts the site.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isMain } from "./lib/is-main.mjs";
import { parseArgs } from "./lib/args.mjs";
import { Fail, runMain } from "./lib/cli.mjs";
import { parseCsv, toCsv } from "./lib/csv.mjs";
import { loadSources } from "./report/sources.mjs";
import { buildModel } from "./report/model.mjs";
import { csvFiles } from "./report/csv-export.mjs";

const USAGE = `Usage: node fix-kit.mjs --audit seo-audit/seo-audit.json [--platform <name>] [--out seo-audit/fix-kit]

--platform   WordPress, Shopify, Wix, Squarespace or Webflow, when the guess from the crawl is wrong or missing`;
const STEPS = JSON.parse(readFileSync(new URL("./data/platform-steps.json", import.meta.url), "utf8"));
const NAMES = Object.keys(STEPS.platforms);

const open = f => !["fixed", "wontfix", "won't fix"].includes(String(f.status || "open").toLowerCase());
const urlsOf = f => (Array.isArray(f.evidence) ? f.evidence : []).map(e => e?.url).filter(Boolean);

/** The kit's files, by name. @param {any} raw the audit with the result files beside it @param {string} dir
 * @param {string | null} [platformName] @param {Map<string, { title?: string, description?: string }>} [written]
 *   new titles and descriptions already written for pages, kept in the rebuilt kit */
export function fixKit(raw, dir, platformName = null, written = new Map()) {
  const model = buildModel(raw, dir),
    findings = (model.findings || []).filter(open);
  const guess = raw.platform && typeof raw.platform.name === "string" ? raw.platform : null;
  const platform = platformName
    ? { name: platformName, plugin: null, confirmed: true }
    : guess && { ...guess, confirmed: false };
  const pages = Array.isArray(raw.pages) ? raw.pages : [];
  const files = { ...csvFiles(model, raw) };

  // Titles and descriptions: the pages a title or description finding names, with an empty column for the new text.
  const meta = findings.filter(f => /^META-0[129]$/.test(String(f.rule)));
  const problems = new Map();
  for (const f of meta) for (const u of urlsOf(f)) problems.set(u, [...(problems.get(u) || []), f.title]);
  if (problems.size)
    files["titles-and-descriptions.csv"] = toCsv([
      ["page", "title now", "characters", "description now", "characters", "problems", "new title", "new description"],
      ...[...problems].map(([u, why]) => {
        const p = pages.find(x => x.url === u) || {};
        return [
          u,
          p.title ?? "",
          (p.title || "").length,
          p.description ?? "",
          (p.description || "").length,
          why.join("; "),
          written.get(u)?.title ?? "",
          written.get(u)?.description ?? "",
        ];
      }),
    ]);

  // Redirects: each address a finding suggests a new home for, and the old URLs that don't redirect yet.
  const moves = [];
  for (const f of findings)
    for (const e of Array.isArray(f.evidence) ? f.evidence : []) {
      const to = /suggested: (\S+)/.exec(String(e?.detail || ""))?.[1];
      if (e?.url && (to || f.rule === "URL-07")) moves.push([e.url, to || "", f.title]);
    }
  if (moves.length) files["redirects.csv"] = toCsv([["old address", "new address", "why"], ...moves]);

  const schema = findings.filter(
    f => /^SCHEMA-|^LOCAL-/.test(String(f.rule)) && /schema|structured/i.test(f.title || ""),
  );
  files["README.md"] = readme({
    platform,
    files: Object.keys(files),
    schema,
    robots: findings.some(f => String(f.rule).startsWith("CRAWL-01")),
  });
  return files;
}

function readme({ platform, files, schema, robots }) {
  const L = [
    "# Fix kit",
    "",
    "Your site's code isn't part of this audit, so instead of changing it, this kit lists each fix to paste into your website builder.",
    "",
  ];
  if (platform)
    L.push(
      platform.confirmed
        ? `**Built with:** ${platform.name}.`
        : `**Built with:** ${platform.name}${platform.plugin ? `, with ${platform.plugin}` : ""}, guessed from the site's code. Check it's right before you follow the steps below.`,
      "",
    );
  L.push("## In this kit", "");
  const what = {
    "findings.csv": "every open problem, worst first, with its pages and the fix",
    "pages.csv": "every page read, with its title, description and status",
    "titles-and-descriptions.csv": "pages whose title or description needs work; the agent fills the two new columns",
    "redirects.csv": "old addresses and where each should send visitors",
  };
  for (const f of files.filter(f => what[f])) L.push(`- \`${f}\`: ${what[f]}.`);
  if (schema.length)
    L.push(`- \`schema/\`: structured data for: ${schema.map(f => f.title).join("; ")}. The agent writes these files.`);
  if (robots) L.push("- `robots.txt`: a corrected file; the agent writes it.");
  L.push("");
  const names = platform ? [platform.name, platform.plugin].filter(n => n && STEPS.platforms[n]) : NAMES;
  if (!platform) L.push("The builder couldn't be recognised, so the steps for each one follow.", "");
  for (const n of names) {
    const s = STEPS.platforms[n];
    L.push(
      `## Where it goes in ${n}`,
      "",
      `- **Titles and descriptions:** ${s.titles}`,
      `- **Structured data:** ${s.schema}`,
      `- **robots.txt:** ${s.robots}`,
      `- **Redirects:** ${s.redirects}`,
      `- **Hiding a page from search:** ${s.noindex}`,
      "",
      `Sources (checked ${STEPS.checked}): ${s.sources.join(", ")}`,
      "",
    );
  }
  return L.join("\n");
}

const main = argv => {
  const a = parseArgs(argv, { flags: ["audit", "platform", "out"], positionals: 0, usage: USAGE });
  if (typeof a.audit !== "string") throw new Fail(USAGE);
  const name = typeof a.platform === "string" ? NAMES.find(n => n.toLowerCase() === a.platform.toLowerCase()) : null;
  if (typeof a.platform === "string" && !name) throw new Fail(`fix-kit: --platform takes ${NAMES.join(", ")}.`);
  const file = resolve(a.audit),
    dir = dirname(file);
  let raw;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new Fail(`fix-kit: can't read ${a.audit} (${e.message}).`);
  }
  const out = resolve(typeof a.out === "string" ? a.out : join(dir, "fix-kit"));
  // A rebuild keeps the new titles and descriptions already written in the kit, for the pages still in it.
  const prev = join(out, "titles-and-descriptions.csv");
  const written = new Map(
    (existsSync(prev) ? parseCsv(readFileSync(prev, "utf8")) : [])
      .filter(r => r["new title"] || r["new description"])
      .map(r => [r.page, { title: r["new title"], description: r["new description"] }]),
  );
  const files = fixKit(loadSources(raw, dir).raw, dir, name, written);
  mkdirSync(out, { recursive: true });
  for (const [n, text] of Object.entries(files)) writeFileSync(join(out, n), text);
  console.log(`fix-kit: wrote ${Object.keys(files).join(", ")} to ${out}`);
};

if (isMain(import.meta.url)) await runMain(() => main(process.argv.slice(2)));
