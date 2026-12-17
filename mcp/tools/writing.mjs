// @ts-check
// seo_writing: what a chat AI needs to write well for the site: the skill's guidance, a page's own words, keyword
// ideas and the content checks on a draft. Reads only; page_text may fetch one page of the audited site.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import * as z from "zod";
import { reply, tool } from "./tool.mjs";
import { normalSite } from "../paths.mjs";
import { auditFolderOf } from "../where.mjs";
import { guide } from "../guides.mjs";
import { runScript, whyFailed } from "../run.mjs";
import { pageRows } from "../summary.mjs";

const DESCRIPTION = `Help for writing a page, a content brief, a rewrite or a growth plan, from the site's own audit.

action "guide": the skill's guidance. topic: growth, brief, write (a new page from the brief), rewrite or strategy (topic clusters, and "What the site covers", for semantic SEO: the topic coverage map, the site focus check, links by meaning and one name for each thing). Without section it lists the sections; with section it gives that one.
action "pages": every page the audit read, with its title, H1 and H2s, to match topics to pages (part for more).
action "page_text": a page's title, description, headings and main text (give page, an address on the audited site).
action "keyword_ideas": ideas from the site's pages, and from Search Console when Google is connected.
action "check_topics": the facts for two of those. names: each service or product with every name the site uses for it, to count the pages and titles that use each. links: links you suggest between pages, to leave out any that exists already or whose sentence isn't on the page (leave sentence out when none fits yet). Show the person only what it confirms.
action "check_copy": the content checks (placeholder text, banned words and others) on a draft you give as draft (Markdown).
Give site or folder for the audit. Save finished work with seo_save action "draft".`;

const TEXT_CAP = 8000;
const PAGE_MAX = 2_000_000; // bytes of HTML read from one page

/** A response body, cut at PAGE_MAX. @param {import("node:http").IncomingMessage} r */
const capped = r =>
  new Promise(res => {
    let size = 0;
    const parts = [];
    r.on("data", c => {
      size += c.length;
      if (size > PAGE_MAX) r.destroy();
      else parts.push(c);
    });
    r.on("close", () => res({ status: r.statusCode, html: Buffer.concat(parts).toString("utf8") }));
  });

/** A page on this computer: redirects are followed by hand, only on the same host. @param {string} url @param {string} host */
async function localGet(url, host) {
  let u = url;
  for (let hop = 0; hop <= 5; hop++) {
    let r;
    try {
      r = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(15000) });
    } catch (e) {
      return { reason: `couldn't connect (${e.cause?.code || e.message})` };
    }
    const to = r.status >= 300 && r.status < 400 && r.headers.get("location");
    if (!to) return { status: r.status, html: (await r.text()).slice(0, PAGE_MAX) };
    u = new URL(to, u).href;
    if (new URL(u).host !== host)
      return { reason: `it redirects to ${u}, off the audited site, so that wasn't visited` };
  }
  return { reason: "it redirects more than 5 times" };
}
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
        action: z.enum(["guide", "pages", "page_text", "keyword_ideas", "check_topics", "check_copy"]),
        topic: z.enum(["growth", "brief", "write", "rewrite", "strategy"]).optional(),
        section: z.string().optional(),
        page: z.string().optional(),
        part: z.number().int().min(1).optional(),
        draft: z.string().optional(),
        names: z.array(z.object({ thing: z.string(), names: z.array(z.string()) })).optional(),
        links: z
          .array(
            z.object({
              from: z.string(),
              to: z.string(),
              sentence: z.string().optional(),
              anchor: z.string().optional(),
            }),
          )
          .optional(),
        site: z.string().optional(),
        folder: z.string().optional(),
      }),
      annotations: { title: "Writing help from the audit", readOnlyHint: true, openWorldHint: true },
    },
    async args => {
      if (args.action === "guide") {
        if (!args.topic) return reply("Give topic: growth, brief, write, rewrite or strategy.", true);
        return reply(guide(ctx.scripts, args.topic, args.section));
      }
      const { audit } = await auditFolderOf(args);
      const crawlFile = join(audit, "seo-crawl.json");
      if (!existsSync(crawlFile)) return reply('There\'s no audit yet. Start one with seo_audit action "start".', true);
      const crawl = JSON.parse(readFileSync(crawlFile, "utf8"));
      if (args.action === "pages") return reply(pageList(crawl, args.part));
      if (args.action === "page_text") return pageText(ctx.scripts, crawl, args.page);
      if (args.action === "keyword_ideas") return keywordIdeas(ctx.scripts, audit, crawlFile);
      if (args.action === "check_topics") return checkTopics(ctx.scripts, crawlFile, args.names, args.links);
      return checkCopy(ctx.scripts, args.draft, audit);
    },
  );
}

/** The crawled pages with their headings, in parts that fit a tool result. @param {any} crawl @param {number} [part] */
function pageList(crawl, part = 1) {
  const rows = (crawl.pages || []).map(p => {
    const h2s = (p.h2s || []).slice(0, 10).map(h => String(h).slice(0, 80));
    const seen = [p.noindex && "noindex", p.status !== 200 && `answers ${p.status}`].filter(Boolean);
    return [
      `${p.url}${seen.length ? ` (${seen.join(", ")})` : ""}`,
      `  Title: ${p.title || "(none)"}`,
      `  H1: ${p.h1Text || "(none)"}`,
      ...(h2s.length ? [`  H2s: ${h2s.join(" | ")}`] : []),
    ].join("\n");
  });
  if (!rows.length) return "The last audit read no pages.";
  const parts = pageRows(rows, 60, 8000),
    n = Math.min(part, parts.length);
  const next = n < parts.length ? ` Next: part ${n + 1}.` : "";
  return `${parts[n - 1].join("\n")}\n\nPart ${n} of ${parts.length} (${rows.length} pages read).${next}`;
}

/** @param {string} scripts @param {any} crawl @param {string | undefined} wanted */
async function pageText(scripts, crawl, wanted) {
  const n = await normalSite(wanted || "");
  if (!n.ok) return reply(n.error, true);
  const host = new URL(crawl.startUrl).host;
  if (new URL(n.url).host !== host) return reply(`page_text reads only pages of ${host}, the audited site.`, true);
  const rec = (crawl.pages || []).find(p => p.url === n.url) || {};
  const { stripNonContent, textOf } = await import(pathToFileURL(join(scripts, "lib", "html.mjs")).href);
  const { pinnedGet, isPublic, loopback } = await import(pathToFileURL(join(scripts, "lib", "net.mjs")).href);
  // Every hop stays on the audited host; a public site also gets the crawler's public-only, DNS-pinned request.
  const got = loopback(new URL(n.url).hostname)
    ? await localGet(n.url, host)
    : await pinnedGet(n.url, { allow: u => new URL(u).host === host && isPublic(u), read: capped });
  const body = got.reason
    ? `(couldn't read the page now: ${got.reason})`
    : textOf(ownPart(stripNonContent(got.html)))
        .replace(/\s+/g, " ")
        .trim();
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

/** @param {string} scripts @param {string} crawlFile @param {any[]} [names] @param {any[]} [links] */
async function checkTopics(scripts, crawlFile, names = [], links = []) {
  if (!names.length && !links.length) return reply("Give names or links to check.", true);
  const ask = join(tmpdir(), `seo-supervisor-topics-${process.pid}-${Date.now()}.json`);
  try {
    writeFileSync(ask, JSON.stringify({ names, links }));
    const r = await runScript(scripts, "topic-facts.mjs", ["--crawl", crawlFile, "--in", ask]);
    return r.code === 0 ? reply(r.stdout.trim()) : reply(`Couldn't check them: ${whyFailed(r)}`, true);
  } finally {
    rmSync(ask, { force: true });
  }
}

/** @param {string} scripts @param {string | undefined} draft @param {string} audit the site's folder, whose
 * settings.json holds the owner's banned and unconfirmed wording */
async function checkCopy(scripts, draft, audit) {
  if (!draft?.trim()) return reply("Give the draft as draft (Markdown).", true);
  const lib = p => import(pathToFileURL(join(scripts, p)).href);
  const [{ profileArgs }, { noteParts }] = await Promise.all([lib("lib/args.mjs"), lib("checks/writing.mjs")]);
  // The scan reads settings.json beside its output, which is a temp folder here, so the site's lists are passed on.
  const profile = profileArgs(audit);
  const dir = join(tmpdir(), `seo-supervisor-draft-${process.pid}-${Date.now()}`);
  let scan;
  try {
    mkdirSync(join(dir, "md"), { recursive: true });
    writeFileSync(join(dir, "md", "draft.md"), draft);
    const out = join(dir, "scan.json");
    const r = await runScript(scripts, "content-scan.mjs", [
      "--md",
      join(dir, "md"),
      "--out",
      out,
      "--draft",
      ...["banned", "verify"].filter(k => profile[k]).map(k => `--${k}=${profile[k]}`),
    ]);
    if (!existsSync(out)) return reply(`Couldn't check the draft: ${whyFailed(r)}`, true);
    scan = JSON.parse(readFileSync(out, "utf8"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const found = (scan.findings || []).map(f => `- ${f.severity}: ${f.title}. ${f.fix || ""}`.trim());
  const notes = (scan.writingNotes || []).flatMap(noteParts);
  return reply(
    [
      found.length ? `The content checks found:\n${found.join("\n")}` : "The content checks found nothing to fix.",
      notes.length &&
        `\nWriting notes (they help the writing; they never change the score):\n${notes.map(n => `- ${n}`).join("\n")}`,
    ]
      .filter(Boolean)
      .join("\n"),
  );
}
