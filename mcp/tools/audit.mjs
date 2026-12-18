// @ts-check
// seo_audit: start or cancel the quick audit (crawl, report, fix kit) of one site or one page, in the background.
import { existsSync, mkdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import * as z from "zod";
import { reply, tool } from "./tool.mjs";
import { normalSite, siteFolder } from "../paths.mjs";
import { cancelJob, runningJob, startJob } from "../jobs.mjs";
import { auditFolderOf, remember } from "../where.mjs";

const DESCRIPTION = `Start or cancel an SEO audit of a website (or one page), run on this computer.

action "start": crawls the site (up to max pages, default 500), checks it, writes the report and the fix kit, in the background. Returns an audit id at once. Then call seo_results with action "status" (and the same site) every 20 to 30 seconds until it's done.
action "cancel": stops a running audit (give site and id).

Give site as the address, like "https://www.example.com". page audits one page only. folder: a coding agent's own seo-audit folder (otherwise each site gets one under Documents/SEO Supervisor). It contacts only the site being audited.`;

/** A new quick audit would hide behind an older full audit's file, so that one moves to history/ with its verdicts.
 * @param {string} audit */
function fileOldFullAudit(audit) {
  const full = join(audit, "seo-audit.json");
  if (!existsSync(full)) return;
  const to = join(audit, "history", `full-audit-${new Date().toISOString().replace(/[:.]/g, "-")}`);
  mkdirSync(to, { recursive: true });
  renameSync(full, join(to, "seo-audit.json"));
  if (existsSync(join(audit, "judge"))) renameSync(join(audit, "judge"), join(to, "judge"));
}

/** @param {any} server @param {import("./tool.mjs").Ctx} ctx */
export function register(server, ctx) {
  tool(
    server,
    ctx,
    "seo_audit",
    {
      title: "Audit a website's SEO",
      description: DESCRIPTION,
      inputSchema: z.object({
        action: z.enum(["start", "cancel"]),
        site: z.string().optional().describe('The site\'s address, like "https://www.example.com"'),
        page: z.string().optional().describe("Audit this one page instead of the whole site"),
        max: z.number().int().min(1).max(1000).optional().describe("Most pages to crawl (default 500)"),
        folder: z.string().optional().describe("Write into this seo-audit folder instead"),
        id: z.string().optional().describe("The audit to cancel"),
      }),
      annotations: { title: "Audit a website's SEO", readOnlyHint: false, destructiveHint: false, openWorldHint: true },
      _meta: { "anthropic/alwaysLoad": true },
    },
    async args => {
      if (args.action === "cancel") {
        const { audit } = await auditFolderOf(args);
        const id = args.id || runningJob(audit, "audit");
        if (!id) return reply("No audit is running for that site.", true);
        return cancelJob(id, audit)
          ? reply(`Cancelled the audit ${id}.`)
          : reply(`The audit ${id} isn't running.`, true);
      }
      const n = await normalSite(args.page || args.site || "");
      if (!n.ok) return reply(n.error, true);
      const where = siteFolder(n.url, args.folder);
      // A page audit gets a folder of its own, so it never replaces the whole site's crawl, report and fix kit.
      const slug =
        new URL(n.url).pathname
          .replace(/^\/+|\/+$/g, "")
          .replace(/[^\w.-]+/g, "-")
          .slice(0, 80) || "home";
      const audit = args.page && !args.folder ? join(where.dir, "pages", slug) : where.audit;
      const busy = runningJob(audit, "audit");
      if (busy)
        return reply(
          `An audit of this site is already running (id ${busy}). Wait for it with seo_results action "status", or cancel it with seo_audit action "cancel".`,
          true,
        );
      mkdirSync(audit, { recursive: true });
      fileOldFullAudit(audit);
      const max = args.page ? 1 : args.max || 500;
      const s = ctx.scripts,
        crawl = join(audit, "seo-crawl.json");
      const { id } = startJob({
        kind: "audit",
        folder: audit,
        data: { url: n.url, max, quick: true },
        steps: [
          { script: join(s, "seo-crawl.mjs"), args: ["--url", n.url, "--max", String(max), "--out", crawl] },
          // "Since last audit": the crawler files the previous crawl in history/, seo-diff compares the two.
          {
            script: join(s, "seo-diff.mjs"),
            args: ["--history", join(audit, "history"), crawl, "--out", join(audit, "seo-diff.json")],
          },
          { script: join(s, "page-cleanup.mjs"), args: ["--crawl", crawl] },
          { script: join(s, "render-report.mjs"), args: [crawl, "--out", join(audit, "report.html"), "--with-data"] },
          { script: join(s, "fix-kit.mjs"), args: ["--audit", crawl, "--out", join(audit, "fix-kit")] },
        ],
      });
      remember(id, audit);
      return reply(
        `Started the audit of ${n.url} (id ${id}). It runs in the background: call seo_results with action "status", ${args.folder || args.page ? `folder "${audit}"` : `site "${n.url}"`} and id "${id}" every 20 to 30 seconds.`,
      );
    },
  );
}
