#!/usr/bin/env node
// @ts-check
// Backlinks, referring domains and organic keywords from the owner's own Ahrefs API v3 key. Dry run unless --yes.
// Ahrefs doesn't allow scripts to call its MCP server, so this uses the REST API (Lite plan or higher). Endpoints,
// parameters and unit prices from Ahrefs' docs, 9 Dec 2026:
//   https://docs.ahrefs.com/en/api/reference/site-explorer/get-backlinks-stats
//   https://docs.ahrefs.com/en/api/reference/site-explorer/get-domain-rating
//   https://docs.ahrefs.com/en/api/reference/site-explorer/get-refdomains
//   https://docs.ahrefs.com/en/api/reference/site-explorer/get-organic-keywords
//   https://docs.ahrefs.com/api/docs/limits-consumption.md (a request costs max(50, units per row x rows))
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { isMain } from "./lib/is-main.mjs";
import { parseArgs } from "./lib/args.mjs";
import { Fail, Refused, runMain } from "./lib/cli.mjs";
import { activeKeys, mask } from "./keys/store.mjs";

const USAGE = `Usage: node ahrefs-data.mjs --site https://www.example.com --what backlinks|refdomains|organic [--limit 100] [--country us] [--out seo-audit/ahrefs-<what>.json] [--yes]`;
const ENDPOINT = "https://api.ahrefs.com/v3/site-explorer";
const MIN = 50; // "The minimum cost for any request is 50 units"
// Units per row of each field asked for (Ahrefs' reference pages).
const REFDOMAIN_FIELDS = { domain: 1, domain_rating: 1, dofollow_links: 1, first_seen: 1 };
const KEYWORD_FIELDS = { keyword: 1, volume: 10, best_position: 1, best_position_url: 1, sum_traffic: 10 };
const sum = o => Object.values(o).reduce((a, b) => a + b, 0);
const cost = (perRow, rows) => Math.max(MIN, perRow * rows);
const num = n => n.toLocaleString("en-US");

/** The requests one --what makes, each with its price. @param {string} target @param {any} o */
export function plan(target, { what, limit, country, date }) {
  const base = { target, output: "json" };
  if (what === "backlinks")
    return [
      {
        path: "backlinks-stats",
        query: { ...base, date, mode: "subdomains" },
        units: cost(12, 1),
        says: "backlinks and referring domains, live and all-time",
      },
      { path: "domain-rating", query: { ...base, date }, units: cost(2, 1), says: "Domain Rating" },
    ];
  if (what === "refdomains") {
    const rows = limit ?? 100;
    return [
      {
        path: "refdomains",
        query: {
          ...base,
          select: Object.keys(REFDOMAIN_FIELDS).join(","),
          order_by: "domain_rating:desc",
          limit: String(rows),
          history: "live",
          mode: "subdomains",
        },
        units: cost(sum(REFDOMAIN_FIELDS), rows),
        says: `the top ${num(rows)} referring domains by Domain Rating`,
      },
    ];
  }
  if (what === "organic") {
    const rows = limit ?? 50;
    return [
      {
        path: "organic-keywords",
        query: {
          ...base,
          date,
          select: Object.keys(KEYWORD_FIELDS).join(","),
          order_by: "sum_traffic:desc",
          limit: String(rows),
          mode: "subdomains",
          ...(country ? { country: country.toLowerCase() } : {}),
        },
        units: cost(sum(KEYWORD_FIELDS), rows),
        says: `the top ${num(rows)} keywords the site ranks for, by traffic${country ? ` in ${country.toUpperCase()}` : ""}`,
      },
    ];
  }
  throw new Fail(`ahrefs-data: --what takes backlinks, refdomains or organic.\n${USAGE}`);
}

/** Ahrefs' own reason for a refusal, with where to fix it. @param {number} status @param {any} body */
function refusal(status, body) {
  const said = typeof body?.error === "string" ? body.error : "";
  if (status === 401)
    return `Ahrefs refused the key (401${said ? `: ${said}` : ""}). Make one in Ahrefs: Account settings → API keys. The Site Explorer endpoints need the Lite plan or higher.`;
  if (status === 403) return `Ahrefs refused the request (403): ${said || "no reason given"}.`;
  if (status === 429) return "Ahrefs is rate-limiting (60 requests a minute by default). Try again in a minute.";
  return `Ahrefs answered ${status}${said ? `: ${said}` : ""}.`;
}

const main = async argv => {
  const a = parseArgs(argv, {
    flags: ["site", "what", "limit", "country", "out"],
    booleans: ["yes"],
    positionals: 0,
    usage: USAGE,
  });
  if (typeof a.site !== "string" || typeof a.what !== "string") throw new Fail(USAGE);
  let target;
  try {
    target = new URL(a.site).hostname;
  } catch {
    throw new Fail(`ahrefs-data: --site must be an address, like https://www.example.com (got ${a.site}).`);
  }
  const limit = a.limit === undefined ? undefined : Number(a.limit);
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 1000))
    throw new Fail("ahrefs-data: --limit takes 1 to 1000.");
  const key = activeKeys().ahrefs?.key;
  if (!key)
    throw new Fail(
      'ahrefs-data: no Ahrefs key. Add one with node connect-keys.mjs set ahrefs (or seo_connect action "key", service "ahrefs" in an AI app), or set AHREFS_KEY.',
    );
  const date = new Date().toISOString().slice(0, 10);
  const steps = plan(target, { what: a.what, limit, country: typeof a.country === "string" ? a.country : null, date });
  const endpoint = (process.env.AHREFS_SITE_EXPLORER_ENDPOINT || ENDPOINT).replace(/\/+$/, "");
  const total = steps.reduce((n, s) => n + s.units, 0);
  if (a.yes !== true) {
    console.log(
      [
        `ahrefs-data: dry run, nothing sent. With --yes it would ask Ahrefs, with your key ${mask(key)}, about ${target}:`,
        ...steps.map(s => `  GET ${endpoint}/${s.path}: ${s.says} (at most ${num(s.units)} units)`),
        `  Ahrefs takes API units from your plan: at most ${num(total)} units in all.`,
        "Re-run with --yes once the owner agrees.",
      ].join("\n"),
    );
    return;
  }
  const out = resolve(typeof a.out === "string" ? a.out : `seo-audit/ahrefs-${a.what}.json`);
  const result = {
    tool: "ahrefs-data",
    site: a.site,
    target,
    what: a.what,
    fetchedAt: new Date().toISOString(),
    unitsUsed: 0,
  };
  for (const s of steps) {
    const url = `${endpoint}/${s.path}?${new URLSearchParams(s.query)}`;
    let r;
    try {
      r = await fetch(url, {
        headers: { authorization: `Bearer ${key}`, accept: "application/json" },
        redirect: "manual",
        signal: AbortSignal.timeout(30000),
      });
    } catch (e) {
      throw new Refused(`couldn't reach Ahrefs (${e.cause?.code || e.message}). Check the internet connection.`);
    }
    const text = await r.text();
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {}
    result.unitsUsed += Number(r.headers.get("x-api-units-cost-total-actual") || 0);
    if (!r.ok) throw new Refused(refusal(r.status, body));
    if (s.path === "backlinks-stats") result.metrics = body?.metrics ?? null;
    if (s.path === "domain-rating") result.domainRating = body?.domain_rating?.domain_rating ?? null;
    if (s.path === "refdomains") result.refdomains = Array.isArray(body?.refdomains) ? body.refdomains : [];
    if (s.path === "organic-keywords") result.keywords = Array.isArray(body?.keywords) ? body.keywords : [];
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
  console.log(`ahrefs-data: wrote ${out}\nahrefs-data: used ${num(result.unitsUsed)} API units.`);
};

if (isMain(import.meta.url)) await runMain(() => main(process.argv.slice(2)));
