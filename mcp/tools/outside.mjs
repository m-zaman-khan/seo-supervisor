// @ts-check
// seo_outside_checks (checks that contact others) and seo_outside_data (paid calls to SEO data companies): each its own
// tool, so the app asks the owner before it runs; annotations are hints, never the gate.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import * as z from "zod";
import { reply, tool } from "./tool.mjs";
import { auditFolderOf, remember } from "../where.mjs";
import { listJobs, runningJob, startJob } from "../jobs.mjs";
import { fetchOutside } from "../outside-data.mjs";

const CHECKS = {
  pagespeed: {
    flags: ["--outside"],
    says: "Google PageSpeed Insights (real-user speed, with a PSI_API_KEY) and Chrome on this computer",
  },
  render: { flags: ["--outside"], says: "Chrome on this computer, loading up to 10 pages as a browser would" },
  lighthouse: {
    flags: ["--outside", "--lighthouse"],
    says: "Lighthouse on 5 sample pages (install it with npx seo-supervisor --with-lighthouse)",
  },
  "ai-bots": {
    flags: ["--outside", "--ai-bot-probe"],
    says: "the site itself, asked as AI search and training crawlers",
  },
  "check-live": { flags: ["--check-live"], says: "the live site's certificate, its HTTPS and www redirects, and HSTS" },
  "outbound-links": {
    flags: ["--outbound-links"],
    says: "up to 100 other sites the pages link to, and sameAs profiles",
  },
  "google-index": {
    flags: [],
    says: "Google's URL Inspection, through the owner's own Search Console sign-in, about each page Google hasn't shown lately: which ones it hasn't indexed, and why. Up to 1,800 pages a run, a few minutes; a bigger site goes on the next day",
  },
  rankings: {
    flags: [],
    says: "the owner's own Search Console, read-only, for the target searches in phrases (up to 50): each one's average position day by day, now against four weeks before. Never Google's results page itself. Without phrases, the searches tracked last time",
  },
  "your-analytics": {
    flags: [],
    says: "the owner's own connected accounts: Search Console and Google Analytics, and Bing Webmaster Tools, PostHog, Matomo, Microsoft Clarity and the other keys added with seo_connect",
  },
};

/** The crawler's flags for the checks, each once, in order. @param {string[]} checks */
export const flagsFor = checks => [...new Set(checks.flatMap(c => CHECKS[c]?.flags || []))];

const CHECKS_DESCRIPTION = `Run the checks that contact more than the site itself. Ask the owner first: say which services each contacts.
checks: ${Object.entries(CHECKS)
  .map(([k, v]) => `"${k}" (${v.says})`)
  .join("; ")}.
They run in the background and return an id: poll seo_results action "status". The others crawl the site again; "your-analytics", "google-index" and "rankings" only fetch the owner's own data into the report, for the suggestions.`;

/** The connected accounts "your-analytics" reads: Google's sign-in, and the key services connect-keys fetch asks.
 * @param {string} scripts */
async function connected(scripts) {
  const lib = p => import(pathToFileURL(join(scripts, p)).href);
  const [{ googleFile }, { SERVICES }, { activeKeys }] = await Promise.all([
    lib("lib/settings-dir.mjs"),
    lib("keys/services.mjs"),
    lib("keys/store.mjs"),
  ]);
  const keys = activeKeys();
  return {
    google: existsSync(googleFile()),
    // The same services connect-keys fetch asks; YouTube needs topics, so it's left to the skill.
    keys: Object.entries(SERVICES)
      .filter(([id, s]) => !s.answers && !s.script && id !== "youtube" && keys[id])
      .map(([, s]) => s.name),
  };
}

const NONE_CONNECTED =
  'None of the owner\'s accounts is connected yet. Connect Search Console and Google Analytics with seo_connect action "google", or add a Bing Webmaster Tools, PostHog, Matomo or Microsoft Clarity key with seo_connect action "key", then run this again.';

const NO_GOOGLE =
  'Search Console isn\'t connected yet, and this check asks it. Connect it with seo_connect action "google", then run this again.';

const DATA_DESCRIPTION = `Buy SEO numbers from the owner's own account: DataForSEO or Semrush (what "keywords": volumes and difficulty), or Ahrefs (what "backlinks", "refdomains" or "organic"). It spends the owner's money or API units: call seo_results action "cost" first, tell the owner the cost, and only call this after they say yes. It refuses anything over the cap the owner set.
If this app has the company's own connector (Ahrefs, Semrush, DataForSEO), prefer it and pass its numbers to seo_save action "outside_data".`;

/** @param {any} server @param {import("./tool.mjs").Ctx} ctx */
export function register(server, ctx) {
  if (ctx.readOnly) return;
  tool(
    server,
    ctx,
    "seo_outside_checks",
    {
      title: "Run checks that contact other services",
      description: CHECKS_DESCRIPTION,
      inputSchema: z.object({
        checks: z.array(z.enum(/** @type {[string, ...string[]]} */ (Object.keys(CHECKS)))).min(1),
        site: z.string().optional(),
        folder: z.string().optional(),
        phrases: z
          .array(z.string())
          .max(50)
          .optional()
          .describe('For "rankings": the target searches, like "boiler repair leeds"'),
      }),
      annotations: {
        title: "Run checks that contact other services",
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: true,
      },
    },
    async args => {
      const { audit } = await auditFolderOf(args);
      const last = listJobs(audit).find(j => j.kind === "audit" && j.data?.url);
      if (!last) return reply('Run the audit first (seo_audit action "start").', true);
      const busy = runningJob(audit);
      if (busy) return reply(`Something is already running for this site (id ${busy}). Wait for it first.`, true);
      const s = ctx.scripts,
        crawl = join(audit, "seo-crawl.json"),
        // A finished full audit stays the report's source; the new crawl data reaches it as a result file beside it.
        input = existsSync(join(audit, "seo-audit.json")) ? join(audit, "seo-audit.json") : crawl;
      const { url, max } = last.data;
      const recrawl = args.checks.some(c => CHECKS[c].flags.length);
      if (!recrawl && !existsSync(crawl)) return reply('Run the audit first (seo_audit action "start").', true);
      /** @type {import("../jobs.mjs").Step[]} */
      const data = [];
      const says = args.checks.filter(c => c !== "your-analytics").map(c => CHECKS[c].says);
      if (args.checks.includes("your-analytics")) {
        const has = await connected(s),
          site = `--site=${new URL(url).origin}`;
        if (!has.google && !has.keys.length) return reply(NONE_CONNECTED, true);
        // Soft: an account that doesn't answer is a note, and the others still reach the report.
        if (has.google)
          data.push({
            script: join(s, "google.mjs"),
            args: ["fetch", site, `--crawl=${crawl}`, `--out=${join(audit, "google.json")}`],
            soft: true,
            label: "Search Console and Google Analytics",
          });
        if (has.keys.length)
          data.push({
            script: join(s, "connect-keys.mjs"),
            args: ["fetch", site, `--out=${join(audit, "keys.json")}`, "--yes"],
            soft: true,
            label: has.keys.join(", "),
          });
        says.push(`the owner's own accounts: ${data.map(d => d.label).join(", ")}`);
      }
      if (args.checks.includes("rankings")) {
        if (!(await connected(s)).google) return reply(NO_GOOGLE, true);
        let phrases = (args.phrases || []).map(p => p.replace(/\|/g, " ").trim()).filter(Boolean);
        if (!phrases.length)
          try {
            phrases = JSON.parse(readFileSync(join(audit, "rankings.json"), "utf8")).phrases.map(p => p.phrase);
          } catch {}
        if (!phrases.length)
          return reply(
            'Give phrases: the searches to track, like ["boiler repair leeds", "combi boiler price"]. Ask the owner which searches matter most to them.',
            true,
          );
        data.push({
          script: join(s, "rank-track.mjs"),
          args: [
            `--site=${new URL(url).origin}`,
            `--phrases=${phrases.join("|")}`,
            `--out=${join(audit, "rankings.json")}`,
          ],
          soft: true,
          label: "the target searches in Search Console",
        });
      }
      if (args.checks.includes("google-index")) {
        if (!(await connected(s)).google) return reply(NO_GOOGLE, true);
        data.push({
          script: join(s, "google.mjs"),
          args: [
            "index",
            `--site=${new URL(url).origin}`,
            `--crawl=${crawl}`,
            `--out=${join(audit, "google-index.json")}`,
          ],
          soft: true,
          label: "Google's URL Inspection",
        });
      }
      const { id } = startJob({
        kind: "audit",
        folder: audit,
        data: { url, max, outside: args.checks },
        steps: [
          ...(recrawl
            ? [
                {
                  script: join(s, "seo-crawl.mjs"),
                  args: ["--url", url, "--max", String(max), ...flagsFor(args.checks), "--out", crawl],
                  label: "crawling the site",
                },
                {
                  script: join(s, "seo-diff.mjs"),
                  args: ["--history", join(audit, "history"), crawl, "--out", join(audit, "seo-diff.json")],
                  label: "comparing with the last audit",
                },
              ]
            : []),
          ...data,
          ...(data.length ? [{ script: join(s, "page-cleanup.mjs"), args: ["--crawl", crawl] }] : []),
          {
            script: join(s, "render-report.mjs"),
            args: [input, "--out", join(audit, "report.html"), "--with-data"],
            label: "writing the report",
          },
          ...(recrawl
            ? [
                {
                  script: join(s, "fix-kit.mjs"),
                  args: ["--audit", input, "--out", join(audit, "fix-kit")],
                  label: "writing the fix kit",
                },
              ]
            : []),
        ],
      });
      remember(id, audit);
      return reply(
        `Started (id ${id}). It contacts: ${says.join("; ")}. Poll seo_results action "status" with this id.`,
      );
    },
  );
  tool(
    server,
    ctx,
    "seo_outside_data",
    {
      title: "Buy SEO data from the owner's own account",
      description: DATA_DESCRIPTION,
      inputSchema: z.object({
        service: z.enum(["dataforseo", "semrush", "ahrefs"]),
        what: z.enum(["keywords", "backlinks", "refdomains", "organic"]).optional(),
        seeds: z.string().optional().describe('Topics, comma-separated, like "bike repair, bicycle service"'),
        country: z.string().optional(),
        site: z.string().optional(),
        folder: z.string().optional(),
      }),
      annotations: {
        title: "Buy SEO data from the owner's own account",
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: true,
      },
    },
    async args => {
      const { audit } = await auditFolderOf(args);
      return reply(await fetchOutside(ctx.scripts, audit, args));
    },
  );
}
