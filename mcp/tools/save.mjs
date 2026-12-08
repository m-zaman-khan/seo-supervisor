// @ts-check
// seo_save: writes into the site's own audit folder only: fixes the AI wrote, rule verdicts, drafts and outside numbers.
import * as z from "zod";
import { reply, tool } from "./tool.mjs";
import { auditFolderOf } from "../where.mjs";
import { saveChanges } from "../changes.mjs";
import { saveJudgements } from "../full-audit.mjs";

const DESCRIPTION = `Save work into the audit's folder on this computer (nothing leaves it).

action "changes": new titles, descriptions, schema (JSON-LD) or robots.txt you wrote for the fix kit. items: [{ page, field: "title" | "description" | "schema" | "robots", value, finding }] (finding, like "C-004", for schema).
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
      if (args.action === "judgements") {
        if (!args.batch) return reply('Give batch, as seo_results action "next_rules" named it.', true);
        return reply(await saveJudgements(ctx.scripts, audit, args.batch, items[0]));
      }
      return reply(`The "${args.action}" action isn't available in this version yet.`, true);
    },
  );
}
