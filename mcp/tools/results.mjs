// @ts-check
// seo_results: everything read-only about an audit: progress, the results, findings, and opening the report.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as z from "zod";
import { reply, tool } from "./tool.mjs";
import { reportsRoot } from "../paths.mjs";
import { jobState, listJobs } from "../jobs.mjs";
import { auditFolderOf } from "../where.mjs";
import { findingsPage, findingText, summarize } from "../summary.mjs";
import { openPath } from "../open.mjs";
import { changesText } from "../changes.mjs";
import { nextRules } from "../full-audit.mjs";
import { costText } from "../outside-data.mjs";
import { cleanupText, yourData } from "../your-data.mjs";

const STEP = {
  audit: [
    "crawling the site",
    "comparing with the last audit",
    "listing pages to improve, merge or remove",
    "writing the report",
    "writing the fix kit",
  ],
};

const DESCRIPTION = `Read an audit's progress and results. Read-only.

action "status": progress while it runs; when done, the score, the top problems, the website builder, and where the report and fix kit are. Give site (or folder) and the id seo_audit returned.
action "list": recent audits of a site, or every site audited when no site is given.
action "findings": open findings, most serious first, 25 a page. Narrow with level (blocker, high, decision, medium, low) or area; page for more.
action "finding": one finding in full (give finding, like "C-001").
action "changes": the fixes as changes for the owner's website builder (page, field, value now, new value, and whether the builder's own connector can make it or the owner pastes it), with the builder's steps. builder overrides the guess: WordPress, Yoast SEO, Rank Math, Shopify, Wix, Squarespace or Webflow. A big site comes in pages: page for more.
action "cost": a dry run of a paid request: DataForSEO or Semrush (what "keywords", with seeds or the keyword ideas) or Ahrefs (what "backlinks", "refdomains" or "organic"): what it would ask, what it costs, and the owner's cap. Nothing is sent.
action "next_rules": the full audit, after the quick one: the next batch of rules to judge, with the site's pages. Judge them, save with seo_save action "judgements", repeat until every batch is saved.
action "your_data": the owner's own numbers (Search Console searches and pages, Google Analytics, Bing, PostHog, Matomo, Microsoft Clarity) that seo_outside_checks "your-analytics" fetched, to base suggestions on.
action "cleanup": the pages to improve, merge, keep out of Google or remove, each with its facts and a suggestion; the owner decides each one.
action "open_report": opens the HTML report in the browser.
response_format "detailed" gives more per finding.`;

/** @param {any} server @param {import("./tool.mjs").Ctx} ctx */
export function register(server, ctx) {
  tool(
    server,
    ctx,
    "seo_results",
    {
      title: "Read an audit's results",
      description: DESCRIPTION,
      inputSchema: z.object({
        action: z.enum([
          "status",
          "list",
          "findings",
          "finding",
          "changes",
          "next_rules",
          "cost",
          "your_data",
          "cleanup",
          "open_report",
        ]),
        site: z.string().optional(),
        folder: z.string().optional(),
        id: z.string().optional(),
        level: z.enum(["blocker", "high", "decision", "medium", "low"]).optional(),
        area: z.string().optional(),
        page: z.number().int().min(1).optional(),
        finding: z.string().optional(),
        builder: z.string().optional().describe("The website builder, when the guess is wrong or missing"),
        service: z.enum(["dataforseo", "semrush", "ahrefs"]).optional(),
        what: z.enum(["keywords", "backlinks", "refdomains", "organic"]).optional(),
        seeds: z.string().optional(),
        country: z.string().optional(),
        response_format: z.enum(["concise", "detailed"]).optional(),
      }),
      annotations: { title: "Read an audit's results", readOnlyHint: true, openWorldHint: false },
      _meta: { "anthropic/alwaysLoad": true },
    },
    async args => {
      const format = args.response_format || "concise";
      if (args.action === "list" && !args.site && !args.folder) return reply(listSites());
      const { audit } = await auditFolderOf(args);
      switch (args.action) {
        case "status":
          return status(audit, args.id, format);
        case "list": {
          const jobs = listJobs(audit);
          return reply(
            jobs.length
              ? jobs.map(j => `${j.id} | ${j.kind} | ${j.state} | started ${j.startedAt}`).join("\n")
              : "No audits of this site yet.",
          );
        }
        case "findings":
          return reply(await findingsPage(audit, { level: args.level, area: args.area, page: args.page, format }));
        case "finding":
          if (!args.finding) return reply('Give finding, like "C-001".', true);
          return reply(await findingText(audit, args.finding));
        case "changes":
          return reply(await changesText(ctx.scripts, audit, args.builder, format, args.page));
        case "cost":
          if (!args.service) return reply("Give service: dataforseo, semrush or ahrefs.", true);
          return reply(await costText(ctx.scripts, audit, args));
        case "next_rules":
          return reply(await nextRules(ctx.scripts, audit));
        case "your_data":
          return reply(
            yourData(audit) ??
              'None of the owner\'s own numbers are here yet. Connect their accounts (seo_connect action "google" or "key"), then run seo_outside_checks with checks ["your-analytics"].',
          );
        case "cleanup":
          return reply(cleanupText(audit));
        case "open_report": {
          const file = join(audit, "report.html");
          if (!existsSync(file)) return reply(`No report yet in ${audit}. Run an audit first.`, true);
          return reply(openPath(file));
        }
        default:
          return reply(`The "${args.action}" action isn't available in this version yet.`, true);
      }
    },
  );
}

/** @param {string} audit @param {string | undefined} id @param {"concise" | "detailed"} format */
async function status(audit, id, format) {
  const job = id ? jobState(id, audit) : listJobs(audit)[0];
  if (!job) {
    const sum = await summarize(audit, format);
    return reply(sum.text, sum.isError);
  }
  const secs = Math.round((Date.parse(job.endedAt || new Date().toISOString()) - Date.parse(job.startedAt)) / 1000);
  if (job.state === "running")
    return reply(
      `Still running: step ${job.step + 1} of ${job.steps} (${job.labels?.[job.step] || STEP[job.kind]?.[job.step] || "working"}), ${secs} s so far.`,
    );
  if (job.state === "failed") return reply(`The ${job.kind} failed: ${job.reason}`, true);
  if (job.state === "stopped" || job.state === "cancelled")
    return reply(job.reason || `The ${job.kind} was ${job.state}.`, true);
  {
    const sum = await summarize(audit, format);
    const notes = (job.notes || []).map(n => `Note: ${n}`).join("\n");
    return reply(notes ? `${sum.text}\n\n${notes}` : sum.text, sum.isError);
  }
}

function listSites() {
  const root = reportsRoot();
  if (!existsSync(root)) return `No audits yet (they go in ${root}).`;
  const sites = readdirSync(root, { withFileTypes: true })
    .filter(d => d.isDirectory() && existsSync(join(root, d.name, "seo-audit")))
    .map(d => {
      const last = listJobs(join(root, d.name, "seo-audit"))[0];
      return `${d.name}${last ? ` | last audit ${last.startedAt} (${last.state}, id ${last.id})` : ""}`;
    });
  return sites.length ? `Sites audited (in ${root}):\n${sites.join("\n")}` : `No audits yet (they go in ${root}).`;
}
