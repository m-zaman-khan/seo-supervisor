// @ts-check
// seo_connect: keys through a private page in the browser, Google through Google's own sign-in, and what's connected.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import * as z from "zod";
import { reply, tool } from "./tool.mjs";
import { openKeyPage, savedCaps, PAID } from "../key-page.mjs";
import { openPath } from "../open.mjs";
import { startJob } from "../jobs.mjs";
import { runScript } from "../run.mjs";

const DESCRIPTION = `Connect the owner's own accounts. Never ask for a key or password in the chat: this opens a private page in the browser instead.

action "key": opens a page on this computer where the owner pastes the key for service (dataforseo, semrush, ahrefs, bing, clarity, moz, openpagerank and the others connect-keys supports). Paid services also get a spending cap per audit.
action "google": Google Search Console and Analytics. With client_file (the path of the owner's Google sign-in file) it opens Google's sign-in page; without one it gives the steps to make the file.
action "status": which services are connected (keys shown masked), and Google.`;

/** @param {any} server @param {import("./tool.mjs").Ctx} ctx */
export function register(server, ctx) {
  if (ctx.readOnly) return;
  tool(
    server,
    ctx,
    "seo_connect",
    {
      title: "Connect Google and SEO data accounts",
      description: DESCRIPTION,
      inputSchema: z.object({
        action: z.enum(["key", "google", "status"]),
        service: z.string().optional(),
        client_file: z.string().optional().describe("The Google sign-in file's path on this computer"),
      }),
      annotations: {
        title: "Connect Google and SEO data accounts",
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: true,
      },
    },
    async args => {
      const lib = p => import(pathToFileURL(join(ctx.scripts, p)).href);
      if (args.action === "key") {
        if (!args.service) return reply("Give service, like dataforseo, semrush or ahrefs.", true);
        const { SERVICES } = await lib("keys/services.mjs");
        const name = SERVICES[args.service]?.name || args.service;
        let said = "";
        const { url } = await openKeyPage(ctx.scripts, args.service, { open: u => (said = openPath(u)) });
        return reply(
          `${said || `Open it here: ${url}`}\nIt's a private page on this computer: the owner pastes the ${name} key there${PAID[args.service] ? " and sets the most to spend per audit" : ""}. It closes after saving, or after 5 minutes. Then call seo_connect action "status".`,
        );
      }
      if (args.action === "status") {
        const { activeKeys, mask } = await lib("keys/store.mjs");
        const { SERVICES } = await lib("keys/services.mjs");
        const caps = await savedCaps(ctx.scripts);
        const lines = Object.entries(activeKeys())
          .filter(([, k]) => k)
          .map(([id, k]) => {
            const where = k.from.includes("keys.json") ? "saved" : `from ${k.from}`;
            const cap = PAID[id] ? `, at most ${caps[id] ?? PAID[id].cap} ${PAID[id].unit} per audit` : "";
            return `${SERVICES[id].name}: ${where} (${mask(k.key)})${cap}`;
          });
        const g = await runScript(ctx.scripts, "google.mjs", ["status"], { timeoutMs: 15000 });
        const google = (g.stdout || g.stderr).trim().split(/\r?\n/)[0] || "Google: not connected.";
        return reply([...(lines.length ? lines : ["No service keys connected."]), google].join("\n"));
      }
      if (!args.client_file) {
        const { GUIDE } = await lib("google/connect.mjs");
        return reply(
          `${GUIDE}\n\nWhen the owner has the file, call seo_connect action "google" with client_file set to its path.`,
        );
      }
      if (!existsSync(args.client_file)) return reply(`There's no file at ${args.client_file}.`, true);
      const { loginDir } = await lib("lib/settings-dir.mjs");
      const folder = join(loginDir(), "mcp-connect");
      mkdirSync(folder, { recursive: true });
      const { id } = startJob({
        kind: "google",
        folder,
        steps: [
          {
            script: join(ctx.scripts, "google.mjs"),
            args: ["connect", "--client-file", args.client_file, "--print-url"],
          },
        ],
      });
      const log = join(folder, "mcp-jobs", `${id}.log`);
      let url = "";
      for (let i = 0; i < 40 && !url; i++) {
        await new Promise(r => setTimeout(r, 150));
        url =
          (existsSync(log) ? readFileSync(log, "utf8") : "").match(/https:\/\/accounts\.google\.com\/\S+/)?.[0] || "";
      }
      if (!url)
        return reply(
          "Google's sign-in didn't start. Check the sign-in file is the JSON Google gave for a Desktop app.",
          true,
        );
      return reply(
        `${openPath(url)}\nThe owner signs in with the Google account that sees the site in Search Console and allows read-only access. Then call seo_connect action "status".`,
      );
    },
  );
}
