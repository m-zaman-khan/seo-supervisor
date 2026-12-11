// @ts-check
// seo_save: writes into the site's own audit folder only: fixes the AI wrote, rule verdicts, drafts and outside numbers.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as z from "zod";
import { reply, tool } from "./tool.mjs";
import { auditFolderOf } from "../where.mjs";
import { saveChanges } from "../changes.mjs";
import { saveJudgements } from "../full-audit.mjs";
import { redraw, saveOutside } from "../outside-data.mjs";

const DESCRIPTION = `Save work into the audit's folder on this computer (nothing leaves it).

action "changes": new titles, descriptions, schema (JSON-LD) or robots.txt you wrote for the fix kit. items: [{ page, field: "title" | "description" | "schema" | "robots", value, finding }] (finding, like "C-004", for schema).
action "draft": finished writing: items: [{ kind: "brief" | "page" | "rewrite" | "grow-plan" | "topic-coverage", slug (lowercase words joined by -, for brief, page and rewrite), text (Markdown) }]. A page is a new page or post written from its brief (seo_writing guide "write"); check it with seo_writing "check_copy" first.
action "outside_data": numbers another connector in this app fetched (Ahrefs, Semrush, DataForSEO): items: [{ source: the connector tool's name, date: "YYYY-MM-DD", kind: "backlinks" | "refdomains" | "keywords" | "positions", page (optional), value }]. The report charts refdomains given as a list of { domain, domain_rating, dofollow_links, first_seen } and keywords as a list of { keyword, volume, best_position, best_position_url }. Items without a source or date are refused. They never change the score.
action "judgements": one batch of the full audit, as seo_results action "next_rules" describes: batch, and items: [the batch's verdicts]. Verdicts outside the batch or without proof are refused.
Give site (or folder) as for seo_results.`;

/** @param {any} server @param {import("./tool.mjs").Ctx} ctx */
export function register(server, ctx) {
  if (ctx.readOnly) return;
  tool(
    server,
    ctx,
    "seo_save",
    {
      title: "Save fixes and drafts to the audit folder",
      description: DESCRIPTION,
      inputSchema: z.object({
        action: z.enum(["changes", "judgements", "draft", "outside_data"]),
        site: z.string().optional(),
        folder: z.string().optional(),
        items: z.array(z.any()).optional(),
        batch: z.string().optional().describe('For judgements: the batch next_rules named, like "1" or "lead"'),
      }),
      annotations: {
        title: "Save fixes and drafts to the audit folder",
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    async args => {
      const { audit } = await auditFolderOf(args);
      const items = Array.isArray(args.items) ? args.items : [];
      if (!items.length) return reply("Give items to save.", true);
      if (args.action === "changes") {
        const done = await saveChanges(ctx.scripts, audit, items);
        return reply(
          `Saved ${done.length}: ${done.join("; ")}. They're in the fix kit, and seo_results action "changes" shows them.`,
        );
      }
      if (args.action === "outside_data") {
        const saved = saveOutside(audit, items);
        const drawn = await redraw(ctx.scripts, audit);
        return reply(`Saved ${saved} item(s) to outside-data.json${drawn ? "; the report is rebuilt with them" : ""}.`);
      }
      if (args.action === "draft") {
        const files = saveDrafts(audit, items),
          n = items.reduce((sum, it) => sum + dashes(it?.text), 0);
        // The owner's rule: no em or en dashes in what the agent writes.
        const note = n
          ? ` It has ${n} em or en ${n === 1 ? "dash" : "dashes"}: take ${n === 1 ? "it" : "them"} out (a full stop, a comma or brackets, and "to" for ranges).`
          : "";
        return reply(`Saved ${files.join(", ")}.${note}`);
      }
      if (args.action === "judgements") {
        if (!args.batch) return reply('Give batch, as seo_results action "next_rules" named it.', true);
        return reply(await saveJudgements(ctx.scripts, audit, args.batch, items[0]));
      }
      return reply(`The "${args.action}" action isn't available in this version yet.`, true);
    },
  );
}

const ONE_FILE = ["grow-plan", "topic-coverage"]; // one per site, so no slug
const DRAFT_DIR = { brief: "briefs", page: "drafts", rewrite: "rewrites" };
const dashes = text =>
  (
    String(text ?? "")
      .replace(/^(```|~~~)[\s\S]*?^\1[^\n]*$/gm, "")
      .replace(/`[^`\n]*`/g, "")
      .match(/[—–]/g) || []
  ).length;

/** Briefs and rewrites by slug, the growth plan as one file, as the skill saves them. @param {string} audit
 * @param {any[]} items @returns {string[]} */
function saveDrafts(audit, items) {
  const done = [];
  for (const it of items) {
    const text = String(it?.text ?? "").trim();
    if (!text) throw new Error("A draft needs its text.");
    let file;
    if (ONE_FILE.includes(it.kind)) file = join(audit, `${it.kind}.md`);
    else if (DRAFT_DIR[it.kind]) {
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(it.slug || "")) || it.slug.length > 80)
        throw new Error(`"${it.slug}" isn't a slug: lowercase words joined by -, like "bike-repair".`);
      mkdirSync(join(audit, DRAFT_DIR[it.kind]), { recursive: true });
      file = join(audit, DRAFT_DIR[it.kind], `${it.slug}.md`);
    } else throw new Error(`A draft's kind is brief, page, rewrite, grow-plan or topic-coverage (got "${it.kind}").`);
    writeFileSync(file, text + "\n");
    done.push(file);
  }
  return done;
}
