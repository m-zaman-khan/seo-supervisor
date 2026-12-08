// @ts-check
// seo_writing: what a chat AI needs to write well for the site: the skill's guidance, a page's own words, keyword
// ideas and the content checks on a draft. Reads only; page_text may fetch one page of the audited site.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import * as z from "zod";
import { reply, tool } from "./tool.mjs";
import { normalSite } from "../paths.mjs";
import { auditFolderOf } from "../where.mjs";
import { guide } from "../guides.mjs";
import { runScript, whyFailed } from "../run.mjs";

const DESCRIPTION = `Help for writing a page, a content brief, a rewrite or a growth plan, from the site's own audit.

action "guide": the skill's guidance. topic: growth, brief, rewrite or strategy. Without section it lists the sections; with section it gives that one.
action "page_text": a page's title, description, headings and main text (give page, an address on the audited site).
action "keyword_ideas": ideas from the site's pages, and from Search Console when Google is connected.
action "check_copy": the content checks (placeholder text, banned words and others) on a draft you give as draft (Markdown).
Give site or folder for the audit. Save finished work with seo_save action "draft".`;

const TEXT_CAP = 8000;
// The page's own words, as the crawler reads them (crawl/page.mjs): <main>, else the body without its chrome.
const CHROME = /<(header|nav|footer|aside)\b[\s\S]*?<\/\1>/gi;
const ownPart = html =>
  /<main\b[\s\S]*?<\/main>/i.exec(html)?.[0] ??
  (/<body\b[\s\S]*<\/body>/i.exec(html)?.[0] ?? html).replace(CHROME, " ");

/** @param {any} server @param {import("./tool.mjs").Ctx} ctx */
export function register(server, ctx) {
  tool(
    server,
    ctx,
    "seo_writing",
    {
      title: "Writing help from the audit",
      description: DESCRIPTION,
      inputSchema: z.object({
        action: z.enum(["guide", "page_text", "keyword_ideas", "check_copy"]),
        topic: z.enum(["growth", "brief", "rewrite", "strategy"]).optional(),
        section: z.string().optional(),
        page: z.string().optional(),
        draft: z.string().optional(),
        site: z.string().optional(),
        folder: z.string().optional(),
      }),
      annotations: { title: "Writing help from the audit", readOnlyHint: true, openWorldHint: true },
    },
    async args => {
      if (args.action === "guide") {
        if (!args.topic) return reply("Give topic: growth, brief, rewrite or strategy.", true);
        return reply(guide(ctx.scripts, args.topic, args.section));
      }
      const { audit } = await auditFolderOf(args);
      const crawlFile = join(audit, "seo-crawl.json");
      if (!existsSync(crawlFile)) return reply('There\'s no audit yet. Start one with seo_audit action "start".', true);
      const crawl = JSON.parse(readFileSync(crawlFile, "utf8"));
      if (args.action === "page_text") return pageText(ctx.scripts, crawl, args.page);
      if (args.action === "keyword_ideas") return keywordIdeas(ctx.scripts, audit, crawlFile);
      return checkCopy(ctx.scripts, args.draft);
    },
  );
}

/** @param {string} scripts @param {any} crawl @param {string | undefined} wanted */
async function pageText(scripts, crawl, wanted) {
  const n = await normalSite(wanted || "");
  if (!n.ok) return reply(n.error, true);
  const host = new URL(crawl.startUrl).host;
  if (new URL(n.url).host !== host) return reply(`page_text reads only pages of ${host}, the audited site.`, true);
  const rec = (crawl.pages || []).find(p => p.url === n.url) || {};
  const { stripNonContent, textOf } = await import(pathToFileURL(join(scripts, "lib", "html.mjs")).href);
  let body = "";
  try {
    const res = await fetch(n.url, { signal: AbortSignal.timeout(15000), redirect: "follow" });
    body = textOf(ownPart(stripNonContent(await res.text())))
      .replace(/\s+/g, " ")
      .trim();
  } catch (e) {
    body = `(couldn't read the page now: ${e?.message || e})`;
  }
  return reply(
    [
      `Page: ${n.url}`,
      `Title: ${rec.title ?? "(not in the crawl)"}`,
      `Description: ${rec.description ?? "(none)"}`,
      `H1: ${rec.h1Text ?? "(not in the crawl)"}`,
      ...(Array.isArray(rec.h2s) && rec.h2s.length ? [`H2s: ${rec.h2s.join(" | ")}`] : []),
      "",
      body.length > TEXT_CAP ? `${body.slice(0, TEXT_CAP)} … (cut at ${TEXT_CAP} characters)` : body,
    ].join("\n"),
  );
}

/** @param {string} scripts @param {string} audit @param {string} crawlFile */
async function keywordIdeas(scripts, audit, crawlFile) {
  const google = join(audit, "google.json"),
    out = join(audit, "keyword-ideas.json");
  const args = existsSync(google) ? ["--google", google, "--crawl", crawlFile] : ["--crawl", crawlFile];
  const r = await runScript(scripts, "keyword-ideas.mjs", [...args, "--out", out]);
  if (r.code !== 0) return reply(`Couldn't make keyword ideas: ${whyFailed(r)}`, true);
  const note = existsSync(google)
    ? ""
    : '\n\nThese come from the site\'s own pages. With Search Console connected (seo_connect action "google"), ideas come from the searches people really make.';
  const said = r.stdout.trim();
  return reply(`${said.length > 6000 ? said.slice(0, 6000) + " …" : said}\nAll ideas: ${out}${note}`);
}

/** @param {string} scripts @param {string | undefined} draft */
async function checkCopy(scripts, draft) {
  if (!draft?.trim()) return reply("Give the draft as draft (Markdown).", true);
  const dir = join(tmpdir(), `seo-supervisor-draft-${process.pid}-${Date.now()}`);
  mkdirSync(join(dir, "md"), { recursive: true });
  writeFileSync(join(dir, "md", "draft.md"), draft);
  const out = join(dir, "scan.json");
  const r = await runScript(scripts, "content-scan.mjs", ["--md", join(dir, "md"), "--out", out]);
  if (!existsSync(out)) return reply(`Couldn't check the draft: ${whyFailed(r)}`, true);
  const scan = JSON.parse(readFileSync(out, "utf8"));
  const found = (scan.findings || []).map(f => `- ${f.severity}: ${f.title}. ${f.fix || ""}`.trim());
  return reply(
    found.length ? `The content checks found:\n${found.join("\n")}` : "The content checks found nothing to fix.",
  );
}
