// @ts-check
// seo_submit_sitemap: the one write to Google. Without confirm it's google.mjs's own dry run; with it, the submit.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import * as z from "zod";
import { reply, tool } from "./tool.mjs";
import { runScript, whyFailed } from "../run.mjs";
import { jobState, startJob } from "../jobs.mjs";
import { openPath } from "../open.mjs";

const DESCRIPTION = `Submit the site's sitemap to Google Search Console, the one change this makes at Google. Ask the owner first.
Without confirm it's a dry run: it names the Search Console property and the sitemap. With confirm: true it submits, and the first time Google asks the owner for that one permission in the browser. Needs Google connected (seo_connect action "google") with Owner or Full permission on the property.`;

/** @param {any} server @param {import("./tool.mjs").Ctx} ctx */
export function register(server, ctx) {
  if (ctx.readOnly) return;
  tool(
    server,
    ctx,
    "seo_submit_sitemap",
    {
      title: "Submit the sitemap to Google",
      description: DESCRIPTION,
      inputSchema: z.object({
        site: z.string().describe('The site\'s address, like "https://www.example.com"'),
        sitemap: z.string().describe("The sitemap's address"),
        confirm: z.boolean().optional(),
      }),
      annotations: {
        title: "Submit the sitemap to Google",
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: true,
      },
    },
    async args => {
      // --flag=value, so a value that looks like a flag stays a value.
      const argv = ["submit-sitemap", `--site=${args.site}`, `--sitemap=${args.sitemap}`];
      const notConnected = 'Google isn\'t connected yet. Connect it with seo_connect action "google", then try again.';
      if (!args.confirm) {
        const r = await runScript(ctx.scripts, "google.mjs", argv, { timeoutMs: 30000 });
        const said = (r.stdout + r.stderr).trim();
        if (r.code === 0) return reply(said);
        return reply(/not connected/i.test(said) ? notConnected : `The dry run failed: ${whyFailed(r)}`, true);
      }
      // The first submit waits for the owner to grant one permission in the browser: longer than a tool call may take.
      const { loginDir } = await import(pathToFileURL(join(ctx.scripts, "lib", "settings-dir.mjs")).href);
      const folder = join(loginDir(), "mcp-connect");
      mkdirSync(folder, { recursive: true });
      const { id } = startJob({
        kind: "sitemap",
        folder,
        steps: [{ script: join(ctx.scripts, "google.mjs"), args: [...argv, "--yes", "--print-url"] }],
      });
      const log = join(folder, "mcp-jobs", `${id}.log`);
      for (let i = 0; i < 60; i++) {
        await new Promise(r => setTimeout(r, 150));
        const said = existsSync(log) ? readFileSync(log, "utf8") : "";
        const url = said.match(/https:\/\/accounts\.google\.com\/\S+/)?.[0];
        if (url)
          return reply(
            `${openPath(url)}\nThe owner allows "submit sitemaps" for this one property; the submit then goes ahead.`,
          );
        const state = jobState(id, folder);
        if (state.state !== "running")
          return reply(
            state.state === "done"
              ? said.trim()
              : /not connected/i.test(said)
                ? notConnected
                : `The sitemap wasn't submitted: ${state.reason}`,
            state.state !== "done",
          );
      }
      return reply('The submit is still running. Ask again in a minute with seo_connect action "status".');
    },
  );
}
