// @ts-check
// seo_verify_fix: re-checks one page after a change and, when the finding is gone there, marks it fixed.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as z from "zod";
import { reply, tool } from "./tool.mjs";
import { normalSite } from "../paths.mjs";
import { auditFolderOf } from "../where.mjs";
import { inputOf, modelOf } from "../summary.mjs";
import { runScript, whyFailed } from "../run.mjs";
import { refreshKit } from "../changes.mjs";

const DESCRIPTION = `Re-check one page after a fix and update the audit. Give finding (like "C-002"), page (the address), and site or folder.
It reads that one page again. If the problem is gone there, the finding is marked fixed (or that page drops off it, when others still have it) and the report and fix kit are rebuilt. If it's still there, nothing changes.`;

// Checks that compare pages (duplicates, orphans, links, sitemaps, hreflang, redirect chains): a one-page crawl
// can't reproduce them, so it would always call them fixed.
const SITE_WIDE =
  /(-dup$|duplicate|orphan|broken|sitemap|hreflang|chain|loop|cannibal|linked|link-strength|depth|conflict)/;
/** @param {string} check */
export const siteWide = check => SITE_WIDE.test(String(check));

const same = (a, b) => {
  try {
    return new URL(a).href === new URL(b).href;
  } catch {
    return a === b;
  }
};

/** @param {any} server @param {import("./tool.mjs").Ctx} ctx */
export function register(server, ctx) {
  if (ctx.readOnly) return;
  tool(
    server,
    ctx,
    "seo_verify_fix",
    {
      title: "Re-check a page after a fix",
      description: DESCRIPTION,
      inputSchema: z.object({
        finding: z.string(),
        page: z.string(),
        site: z.string().optional(),
        folder: z.string().optional(),
      }),
      annotations: {
        title: "Re-check a page after a fix",
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: true,
      },
    },
    async args => {
      const { audit } = await auditFolderOf(args);
      const n = await normalSite(args.page);
      if (!n.ok) return reply(n.error, true);
      const { model } = await modelOf(audit);
      const f = model.findings.find(x => x.id === args.finding);
      if (!f)
        return reply(`No finding ${args.finding} in this audit. List them with seo_results action "findings".`, true);
      if (!f.check)
        return reply(
          `${f.id} comes from a judged rule, not a crawler check, so it can't be re-checked automatically. Check the page by hand.`,
          true,
        );
      if (siteWide(f.check))
        return reply(
          `${f.id} compares pages across the site (${f.check}), so one page can't confirm it. Run the audit again (seo_audit action "start") to check it.`,
          true,
        );
      const input = inputOf(audit);
      const raw = JSON.parse(readFileSync(input.file, "utf8"));
      // In a crawl the finding has no id yet: the renderer numbers them; its check and rule name it.
      const rawF = input.crawlOnly
        ? (raw.findings || []).find(x => x.check === f.check && x.rule === f.rule)
        : (raw.findings || []).find(x => x.id === f.id);
      if (!rawF) return reply(`${f.id} isn't in ${input.file}.`, true);
      mkdirSync(join(audit, "verify"), { recursive: true });
      const out = join(audit, "verify", `${f.id}.json`);
      const r = await runScript(ctx.scripts, "seo-crawl.mjs", ["--url", n.url, "--max", "1", "--fresh", "--out", out]);
      if (r.code !== 0) return reply(`Couldn't read ${n.url} again: ${whyFailed(r)}`, true);
      const after = JSON.parse(readFileSync(out, "utf8"));
      // A page that now fails or moved loses its page findings without being fixed.
      const page = (after.pages || []).find(p => same(p.url, n.url));
      if (!page || page.status !== 200) {
        const status = page?.status ?? (after.errors || []).find(e => same(e?.url, n.url))?.status;
        return reply(
          `Couldn't read ${n.url} again as a page${status ? ` (it answered ${status})` : ""}, so nothing changed.`,
          true,
        );
      }
      const still = (after.findings || []).some(
        x => x.check === f.check && (x.evidence || []).some(e => same(e?.url, n.url)),
      );
      if (still) return reply(`Still there on ${n.url}: ${f.title}. Nothing changed.`);
      const others = (rawF.evidence || []).filter(e => !same(e?.url, n.url));
      if (others.length) {
        rawF.evidence = others;
        rawF.count = others.length;
      } else {
        rawF.status = "fixed";
        rawF.verifiedOn = new Date().toISOString().slice(0, 10);
      }
      writeFileSync(input.file + ".tmp", JSON.stringify(raw, null, 2));
      renameSync(input.file + ".tmp", input.file);
      const rendered = await runScript(ctx.scripts, "render-report.mjs", [
        input.file,
        "--out",
        join(audit, "report.html"),
      ]);
      await refreshKit(ctx.scripts, audit, input.file);
      const note =
        rendered.code === 0
          ? "The report and fix kit are rebuilt."
          : `The report wasn't rebuilt: ${whyFailed(rendered)}`;
      return reply(
        others.length
          ? `Fixed on ${n.url}. ${f.title} is still open on ${others.length} other page(s). ${note}`
          : `Fixed: ${f.title} on ${n.url}. ${note}`,
      );
    },
  );
}
