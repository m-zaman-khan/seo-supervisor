<p align="center"><img src="assets/logo/icon-256.png" width="96" height="96" alt=""></p>

<h1 align="center">SEO Supervisor</h1>

<p align="center">
  <b>Audits, fixes and guards your site's SEO from inside your coding agent, and never touches your content without asking.</b>
</p>

<p align="center">
  <a href="https://github.com/m-zaman-khan/seo-supervisor/actions/workflows/ci.yml"><img alt="Tests" src="https://github.com/m-zaman-khan/seo-supervisor/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://www.npmjs.com/package/seo-supervisor"><img alt="npm" src="https://img.shields.io/npm/v/seo-supervisor?color=2459c9"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-238a52"></a>
  <img alt="Node 22+" src="https://img.shields.io/badge/node-22%2B-3e4551">
  <img alt="Zero dependencies" src="https://img.shields.io/badge/dependencies-0-3e4551">
</p>

<p align="center">
  <a href="https://seo-supervisor.zamankhan.dev/"><b>Website</b></a>
  &nbsp;&nbsp;&nbsp;
  <a href="https://seo-supervisor.zamankhan.dev/report"><b>Sample report</b></a>
  &nbsp;&nbsp;&nbsp;
  <a href="#install"><b>Install</b></a>
  &nbsp;&nbsp;&nbsp;
  <a href="CHANGELOG.md"><b>Changelog</b></a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/hero-dark.svg">
    <img src="docs/images/readme/hero-light.svg" width="900" alt="The sample site's score on SEO Supervisor's gauge: 49 out of 100, Poor, with 2 blockers. The agent fixes the home page's noindex and the score rises to 59, still capped by the one blocker left. Once the 80 near-identical town pages are dealt with, it reaches the goal: 86, Good.">
  </picture>
</p>

SEO Supervisor is a free, open-source skill for Claude Code, Cursor, Codex and 18 more coding agents. It crawls your site the way Google does, checks it against **179 rules** taken from Google's and Bing's own documentation, and gives you one report: a 0–100 score, every problem with its evidence, and what to fix first. Then it fixes what's safe to fix in code, re-checks each fix, and asks before anything risky. No coding agent? It also runs in Claude Desktop and other AI chat apps, as an [MCP server](#claude-desktop-and-other-ai-apps-mcp).

## Quick start

```bash
npx seo-supervisor        # then, in your agent: /seo-audit
```

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/terminal-dark.svg">
    <img src="docs/images/readme/terminal-light.svg" width="900" alt="A terminal: npx seo-supervisor asks where to install and which agents (Claude Code and Cursor found and ticked, Codex ticked by hand), then installs for each. In Claude Code, /seo-audit reports 49 out of 100 with 2 blockers, and /seo-fix F-002 brings it to 59 with one blocker left.">
  </picture>
</p>

New site with no SEO yet? Run `/seo-setup` instead: it plans first, then builds. See [Starting from zero](#starting-from-zero).

Rather use a chat app such as Claude Desktop? Install the MCP server instead: see [Claude Desktop and other AI apps](#claude-desktop-and-other-ai-apps-mcp).

## What it does

- **Audit.** `/seo-audit` crawls a production build, reads the code and the content data, and writes one report that an owner can read.
- **Fix.** `/seo-fix` fixes problems at the root (the shared metadata helper, the sitemap, the layout), re-checks each fix, and asks first before CMS edits, removed pages, robots or redirects.
- **Guard.** While your agent works, the guard stops a noindex, a robots.txt change, a redirect change or a removed page, and asks you first.
- **Semantic SEO.** `/seo-grow topics` shows which customer questions your site answers, which pages don't fit it, which pages belong together but don't link, and which services go by several names. See [Semantic SEO](#semantic-seo).
- **Review, launch, grow.** `/seo-review` catches what a pull request breaks and can post it there as one comment that later reviews update, `/seo-launch` is a pass/fail gate before you switch indexing on, and `/seo-watch` and `/seo-grow` tell you whether a change helped and what to do next.

## Commands

| Command | What it does | Edits anything? |
| --- | --- | --- |
| `/seo-audit [url]` | Crawls your site, reads the code and the content data, and writes the report. Give a page's URL to check just that page | Never |
| `/seo-fix [F-001 F-004]` | Fixes the named findings, or the ones you pick, at the root, and re-checks each fix | Only what you approved |
| `/seo-review [PR or branch]` | Finds what a change breaks: a lost canonical, an accidental noindex, a dropped H1, made-up ratings | Never |
| `/seo-launch [url]` | A pass/fail gate before you switch indexing on, plus the launch-day checklist and the checks for a site move | Never |
| `/seo-setup [url]` | For a site with **no SEO yet**: proposes a full SEO plan, then builds it once you approve | Only after you approve the plan |
| `/seo-brief [topic or URL]` | Writes a content brief: intent, outline, questions to answer, the facts it needs from you, internal links | Writes only the brief |
| `/seo-write [topic or brief]` | Writes a new page or post from the brief, in your facts and plain words, and checks it before you see it | Writes only the draft |
| `/seo-rewrite [page or file]` | Rewrites a page in plain words, keeping facts, links and target phrases | Only what you say yes to |
| `/seo-grow [goal, page or topics]` | An ordered to-do list for more visitors, from your own data, and when to check the results. Ask it for "topics" (semantic SEO) to see which customer questions no page answers yet, which pages belong together but don't link, and which services go by several names | Writes only the plan and the topic map |
| `/seo-watch [date or pages]` | What changed since the last audit, whether a change helped, and Google updates in the period | Writes only its notes |
| `/seo-connect [service]` | Connects Search Console, Bing, Clarity and the rest. Keys are typed at a hidden prompt, never in chat | Never |

When it needs an answer, such as what to fix or which accounts to connect, the agent asks in its question box, with choices to click (in an agent without one, as a numbered list). Closing the box is never a yes.

The same commands work in every agent the installer supports: OpenCode, Roo Code, Augment and Gemini CLI read them as commands, and Claude Code, Cursor, GitHub Copilot, Antigravity, Devin, Cline, Kiro and the rest as small skills of the same name. In Codex, type `$seo-audit`.

Fix, rewrite and setup run only when you type them. In any agent you can also ask in plain words: "audit the SEO of this site", "did my change help?", "is my setup OK?".

## The report

One HTML file that works offline, written for an owner who isn't an SEO, with a dark switch, Save as PDF, and a Markdown twin that holds every detail. [Open the sample report](https://seo-supervisor.zamankhan.dev/report).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/tour-dark.svg">
    <img src="docs/images/readme/tour-light.svg" width="900" alt="The sample report, tab by tab, each scrolling down its page: the overview with the score and the to-do list, a finding opened with its evidence, Search & AI, Links, and Speed.">
  </picture>
</p>

- **The score and what it unlocks.** "Fix those 2 and your score jumps to 86": a blocker caps the score, and the report shows what fixing it gains.
- **One to-do list, worst first.** Each item says who does it (the agent, you or your host) and the points it gains; the agent's items carry their `/seo-fix` line.
- **Every finding has evidence:** what's wrong, why it matters, how to fix it, and the URLs, files and line numbers.
- **Your own data when you connect it:** Search Console clicks on the findings they concern, searches slipping off page one before the clicks go, clicks from Google's AI answers week by week, and the same days last year.
- **The clicks each fix could win,** estimated from your own click rates in Search Console, with what each number assumes. Fixes your data can't speak for get no number.
- **Every page Google hasn't indexed,** with Google's reason, the biggest group first. A big site takes a few days, since Google allows 2,000 questions a day; each run goes on where the last one stopped.
- **Search history that outlives Google's.** Search Console deletes your data after 16 months. Once it's connected, each audit files what's new on your computer, so in time you can compare with two years ago and more.

<details>
<summary><b>More screenshots</b></summary>
<br>

<p align="center">
  <img src="docs/images/report-search-signals.png" alt="Search &amp; AI: searches slipping off page one, a page clicked more often than usual at its position, and AI-answer clicks by week" width="49%">
  <img src="docs/images/report-links.png" alt="The Links tab: every broken address in one table with its clicks, links from other sites and where to send it, and the checklist for links from other sites" width="49%">
</p>

<p align="center">
  <img src="docs/images/report-local.png" alt="The Site & content tab: score tiles, then the local rank grid showing where the business appears in Google Maps around its address" width="49%">
  <img src="docs/images/report-diff.png" alt="The Since last audit tab: 11 regressions, 5 improvements and 5 pages added since the last crawl, with Google's ranking updates in the period" width="49%">
</p>

</details>

## Safe by default

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/guard-dark.svg">
    <img src="docs/images/readme/guard-light.svg" width="900" alt="The guard at work: asked to keep a preview build out of Google, the agent edits app/layout.tsx to set index to false. The guard stops it: This adds a noindex rule to layout.tsx. Every page that uses it would drop out of Google's results. Allow this edit? No. The added line is struck out and the file stays unchanged.">
  </picture>
</p>

- **An audit never edits anything.** It reads your code, crawls a local build and writes only the report.
- **Fixes never touch your content without your go-ahead:** no CMS edits, hidden or removed pages, or robots changes on your live site until you say yes. CMS changes are then saved as drafts, with the before and after shown first.
- **The guard asks before risky steps** and stops an API key pasted in chat before the AI sees it.
- **Nothing is "fixed" until a re-check passes,** and it never invents reviews, ratings, prices, statistics or local proof.
- **Nothing leaves your machine without your yes.** There's no account and no telemetry; the one automatic request is a weekly check for a new version. Text on your pages is treated as data, never as instructions. The [privacy policy](https://seo-supervisor.zamankhan.dev/privacy) has the details.

<details>
<summary><b>How the guard works</b></summary>
<br>

Before an AI agent does something risky for SEO, SEO Supervisor stops it and asks you: a script that contacts an outside service or writes to your accounts, a noindex, a robots.txt or AI crawler rule, a redirect change, a removed page or a changed canonical. Each question says what would happen, for example "Every page would drop out of Google." An API key pasted in chat is stopped before the AI sees it (except in Cline, which has no hook for that). A bare 32-character hex key, like Bing's or Matomo's, is caught when a word like "key" or "bing" sits just before it. Still, type keys only at `connect-keys.mjs set <service>`'s hidden prompt.

It comes with the Claude Code plugin, and the npx installer adds it to Claude Code, Codex, Cursor, GitHub Copilot, Devin and Cline (its CLI, SDK and Kanban; not yet its VS Code or JetBrains extension). Where the agent can show a yes/no box (Claude Code, Cursor's shell commands, Copilot CLI, Cline), you're asked there. Elsewhere the step is stopped with the reason, and the AI asks you in chat; if you say yes, do the step yourself, or set `"guard": "off"` in `seo-audit/settings.json` for that one step. Codex runs a new hook only after you trust it in `/hooks`.

It's on by default (ask). Switch it to block (the AI must ask you in chat) or off: in Claude Code with `/plugin configure seo-supervisor@seo-supervisor`, elsewhere with `SEO_SUPERVISOR_GUARD=block` or `"guard": "block"` in `seo-audit/settings.json`.

As a Claude Code plugin, each command pre-approves the scripts it runs, for that turn only, named one by one, and the ones that send or write outside (GitHub issues, IndexNow, AI answers, the geo-grid, sitemap submits) still ask.

</details>

## What it checks

**124 core rules**, up to date as of November 2026:

| Area | Rules | Examples |
| --- | ---: | --- |
| Crawling & indexing | 12 | robots.txt, noindex, soft 404s, redirect chains, error pages shown to visitors, AI crawlers |
| URLs & canonicals | 9 | one URL per page, trailing slashes, canonicals on the right host, old URLs with 301s |
| Rendering | 11 | content in the server HTML, links crawlers can follow, the mobile viewport, pages that block zoom |
| Metadata | 10 | titles that match the page, descriptions, Open Graph, robots meta, the favicon in results |
| Headings & content | 13 | one H1, heading order, thin or templated pages, placeholder text, plain language |
| Structured data | 8 | valid JSON-LD that matches the page, and which rich results still exist |
| Sitemaps & robots | 8 | sitemap host and status, lastmod, staging pages in the sitemap, llms.txt and why Google ignores it |
| Internal linking | 10 | orphans, click depth, hubs, anchor text, earning links from other sites |
| Performance | 10 | Core Web Vitals and what slows LCP, image weight and format, instant Back and Forward |
| Trust & security | 7 | security headers, security.txt, keys leaked in source maps, who's behind the site, the certificate |
| AI search | 6 | being cited in ChatGPT, Perplexity and Google's AI answers, and what doesn't work |
| Images & media | 7 | alt text, file names, video and image discovery, image credits and AI labels |
| Launch & monitoring | 8 | the indexing switch, Search Console, post-deploy checks |
| Search intent | 5 | the right kind of page for each phrase, one page per query, pages almost on page one |

**Plus 55 rules for your type of site** (interactive tools, local businesses, blogs and content sites, service businesses, e-commerce), and framework guides for **Next.js**, **Rails** and **React/Vite SPAs**.

## Semantic SEO

Semantic SEO means covering a subject by what it means, not by repeating its keywords. SEO Supervisor does it with your agent's judgement and your own pages: no extra service, no key.

| Part | What you get | Where |
| --- | --- | --- |
| Topic coverage | The questions customers have about each service, and the page that answers each: "7 of 10 answered" | `/seo-grow topics` |
| Site focus | The pages that don't seem to fit what the site is for, with their clicks | `/seo-grow topics` |
| Links by meaning | Pages that belong together but use different words, with the sentence and the words to link | `/seo-grow topics` |
| One name for each thing | Services or products whose titles and headings use several names; you pick the main one | `/seo-grow topics` |
| Topic clusters | A main page with its related pages, and the links missing between them | `/seo-brief`, `/seo-grow` |
| One page, one question | Each page answers one thing, in the kind of page searchers expect, and two pages don't compete for one search | `/seo-brief`, `/seo-write`, `/seo-audit` |
| Structured data | What your business, services, products and authors are, in a form search engines read | `/seo-audit`, `/seo-fix` |

The agent judges the meaning; a script counts the names and checks that each suggested link is new and its sentence is really on the page. The first four are suggestions for you to pick from, and they never change the score. The last three also have rules in the audit. There's no "semantic score": Google doesn't publish one, so any number would be made up, and nobody can promise it lifts your rankings.

In a chat app, ask "How is our semantic SEO?" once the audit is done.

## AI SEO (GEO, AEO)

Getting found and cited in AI answers, such as ChatGPT, Perplexity, Gemini and Google's AI Overviews and AI Mode. People call it AI SEO, GEO (generative engine optimization) or AEO (answer engine optimization). Google says "there's no universally agreed term" and that "the SEO guidance we've given over the years remains valid" for its AI features ([1 Dec 2026](https://developers.google.com/search/blog/2026/12/the-ai-search-conversation)). So SEO Supervisor checks the SEO first, then what's specific to AI:

| Part | What you get | Where |
| --- | --- | --- |
| AI crawlers | Which AI search and training crawlers your robots.txt lets in, and whether your firewall turns them away anyway | `/seo-audit` |
| Cited or not | Whether ChatGPT, Perplexity and Gemini cite you or name you for your own questions, who they cite instead, and wrong facts about you | `/seo-audit` (your own key, at your cost) |
| Your AI clicks | Clicks and impressions from Google's AI Overviews and AI Mode, week by week, from your own Search Console; Bing's AI citations from its export | `/seo-connect`, then `/seo-audit` |
| Visits from AI | Visitors that ChatGPT, Perplexity, Claude, Gemini and others sent, from Google Analytics or your server logs | `/seo-audit` |
| Citable pages | The answer first, in the searcher's words, with facts and sources an AI can quote, and content that's yours | `/seo-audit`, `/seo-write`, `/seo-rewrite` |
| AI agents | Pages an AI agent can browse and use: real buttons and links, named fields, llms.txt, Markdown copies done right | `/seo-audit` |

What it won't do: give you an "AI visibility score". No AI company publishes one, so any number would be made up.

**Other names for what it already does:**

- **E-E-A-T** (experience, expertise, authoritativeness, trust): who wrote the advice and when, and the trust signals a visitor looks for.
- **Keyword cannibalization:** two of your pages competing for one search, and which one should win.
- **Content decay:** searches slipping off page one, pages losing clicks, and the same months a year before.
- **Programmatic SEO:** town or product pages built from one template that differ only by a name, which Google can treat as doorway pages.
- **Log file analysis and crawl budget:** what Googlebot and the AI crawlers ask for in your server logs, and the requests wasted on parameters, redirects and missing pages.
- **Link reclamation:** pages other sites link to that are now broken, with where each should redirect.
- **Content pruning:** pages to improve, merge, keep out of Google or remove, each with the facts behind it (clicks, links from other sites, Google's index verdict). Google says deleting unhelpful pages can help the rest of the site, but as "a last resort", so every page is your decision.
- **Rank tracking:** your target searches' position day by day, from your own Search Console, kept past Google's 16 months. It never checks Google's results page itself, which Google's spam policies forbid.

## Starting from zero

New site, or an old app that never had any SEO? `/seo-setup` works out what kind of site it is, proposes every page's title, description, schema and target phrase on a Plan tab, and builds it once you approve. Risky changes each need their own yes, and it proves the result with an audit: the score before and after.

<p align="center">
  <img src="docs/images/report-plan.png" alt="The Plan tab: 57% of the agent's work done, what needs the owner's yes, and every planned page with its target phrase and status" width="900">
</p>

<details>
<summary><b>How setup works, step by step</b></summary>
<br>

1. **It works out what your site is** from your own pages and routes. A landing page, a SaaS app, a blog, a shop, a portfolio and a local business each get a different plan, and none of them get pages they don't need.
2. **It proposes the plan on a Plan tab.** That covers every page's title, description, H1, schema, target search phrase and links. Big sets like posts or products get one template instead of thousands of rows. New pages are proposed only where your site shows a gap, such as a missing `/docs` parent or a privacy page your forms need.
3. **You approve it.** Risky changes are listed separately under **Needs your yes**, and each one needs its own yes: a domain change, robots, AI crawlers, anything in your CMS.
4. **It builds the foundation and fixes the rest.** First the metadata helper, sitemap, robots, schema, headings, breadcrumbs and internal links. Then the other code problems the audit found, such as forms, rendering and speed, which are listed in the plan too. It drafts any copy you still need to approve, with visible placeholders instead of invented facts.
5. **It proves it with an audit:** the score before and after, and what's still waiting for you.

Run `/seo-setup` again at any point and it continues where it stopped.

</details>

## Auditing a site from its address

No code in the folder, or someone else's site? Give `/seo-audit` the address and it audits the live pages alone, or just one topic, such as `/seo-audit schema`.

- **The report says "Live site only"** and lists the rules that need the code, so a missing check never reads as a pass.
- **A polite crawl.** `--polite` obeys the site's robots.txt, stops at 200 pages, asks 2 at a time and backs off when the site asks.
- **A fix kit instead of code edits:** the titles, descriptions and redirects to change, and every finding and page as a spreadsheet, with paste steps for WordPress, Shopify, Wix, Squarespace and Webflow.
- **You beside a rival** (`compare.mjs`), and a one-page summary for a potential client (`prospect.mjs`).

<p align="center">
  <img src="docs/images/report-prospect.png" alt="The one-page summary: the site's name, the score on its gauge, the verdict and the first fixes, prepared by the sender" width="900">
</p>

## Install

Pick **one** of these per machine. Both need Node 22 or newer.

**One command with npx** (any agent)

```bash
npx seo-supervisor
```

It asks where to install (you, in every project, or this project only, to commit for your team) and which of 21 coding agents to install for, among them Claude Code, Codex, Cursor, Devin (formerly Windsurf), Gemini CLI, Antigravity, GitHub Copilot, OpenCode, Grok, Cline and Kiro. The agents on your machine are found and ticked for you.

**Claude Code plugin**

```text
/plugin marketplace add m-zaman-khan/seo-supervisor
/plugin install seo-supervisor@seo-supervisor
```

Claude Code puts the plugin name in front of plugin commands, so they appear as `/seo-supervisor:seo-audit` and so on.

<details>
<summary><b>What each agent gets</b></summary>
<br>

The skill goes into each agent's own skills folder, and agents that share a folder get one copy. Each agent also gets what it supports:

- **The `/seo-audit`, `/seo-fix`, `/seo-review`, `/seo-launch`, `/seo-setup`, `/seo-brief`, `/seo-write`, `/seo-rewrite`, `/seo-grow`, `/seo-watch` and `/seo-connect` commands:** every agent. OpenCode, Roo Code, Augment and Gemini CLI get them as command files; Claude Code, Cursor, Codex (as `$seo-audit`), GitHub Copilot, Antigravity and the rest as small skills of the same name. The skill itself is `/seo-supervisor`.
- **Subagents** (`seo-auditor`, `seo-reviewer`, `seo-rule-judge`): Claude Code, Cursor, OpenCode and GitHub Copilot.
- **The guard hook**: Claude Code (in its `settings.json`), Codex, Cursor, GitHub Copilot, Devin and Cline. It's added next to any hooks you already have. With the Claude Code plugin switched on, npx leaves Claude Code's guard and subagents to the plugin, so nothing asks twice. Codex runs it once you trust it in `/hooks`. Cline runs it in its CLI, SDK and Kanban only: its VS Code and JetBrains extensions don't run plugins yet. `--no-guard` leaves it out.

In Claude Code the guard also gives **a review reminder:** at the end of a session that changed SEO files, a one-time note suggests `/seo-review`. The subagents run an audit, a review or a group of rules in their own context and keep the crawl out of your chat.

The Claude Code plugin also adds:

- **A structured data check after each edit** of an HTML or JSON-LD file. Its errors go straight back to the AI.
- **Two settings,** asked once when you enable the plugin: your site address (the default for audits) and the guard mode.

The installer only ever replaces or removes its own files, and `--uninstall` also removes the folders it made, once they're empty.

</details>

<details>
<summary><b>Flags for scripts and CI</b></summary>
<br>

```bash
npx seo-supervisor --agent claude-code,cursor --scope project   # those agents, in this project
npx seo-supervisor --yes                                        # the agents it finds, for you
npx seo-supervisor --agent cursor --no-guard                    # without the guard hook
npx seo-supervisor --uninstall                                  # remove it again
```

`npx seo-supervisor --help` lists every agent key. Using an agent that isn't on the list? `npx skills add m-zaman-khan/seo-supervisor` covers 40+ more.

</details>

There's nothing else to install: zero dependencies, plus two optional add-ons kept in `~/.seo-supervisor/tools`, never in your project. **Lighthouse** (about 170 MB) gives real Performance, SEO, Accessibility and Best practices scores; the installer offers it, or add it later with `npx seo-supervisor --with-lighthouse`. **sharp** (about 20 MB) converts heavy images to WebP or AVIF; fix mode offers it when it finds heavy images, or add it with `npx seo-supervisor --with-image-tools`.

## Claude Desktop and other AI apps (MCP)

SEO Supervisor also runs as an MCP server, so a site owner can audit their site from a chat app, no terminal needed.

[![SEO Supervisor on Glama](https://glama.ai/mcp/servers/m-zaman-khan/seo-supervisor/badges/score.svg)](https://glama.ai/mcp/servers/m-zaman-khan/seo-supervisor)

Using Claude Code or another coding agent? You don't need it: the skill already does all of this, and `npx seo-supervisor` installs only the skill, as before. Add the server only for an app you want to use it in.

- **Claude Desktop:** download `seo-supervisor-3.2.0.mcpb` from the [latest release](https://github.com/m-zaman-khan/seo-supervisor/releases/latest) and double-click it. Claude Desktop brings its own Node. Then ask "audit mysite.com".

  Before it installs, Claude Desktop warns that the extension gets access to everything on your computer and that its developer details aren't verified by Anthropic. It shows that warning for every extension installed from a file rather than from Anthropic's directory. SEO Supervisor runs like any app you install; what it actually uses is each site's folder under `Documents/SEO Supervisor`, its own settings folder for your keys, the site you audit, and the services you connect.
- **Claude Code and Cowork:** add the `seo-supervisor-tools` plugin from this marketplace (`/plugin marketplace add m-zaman-khan/seo-supervisor`, then `/plugin install seo-supervisor-tools@seo-supervisor`).
- **Cursor, Codex, Devin, Gemini CLI, Antigravity, GitHub Copilot, OpenCode, Grok Build, Cline, Amp, Goose, Zed, Warp:** `npx seo-supervisor --mcp` adds the server to each app's MCP settings, beside your other servers, and later updates keep it current (`--no-mcp` takes it out). For any other app, `npx seo-supervisor mcp` prints the setup: the server is `npx -y seo-supervisor-mcp@3.2.0`.

Nine tools: the audit (quick first, then the full audit in batches if you want it), the results and the report, the fixes as changes for your website builder (made through the builder's own connector after you say yes to each, or pasted by you), writing help with the [semantic SEO](#semantic-seo) checks, your own numbers from Search Console, Google Analytics, Bing, PostHog, Matomo or Microsoft Clarity in the report once you connect them, every page Google hasn't indexed and why, outside data from Ahrefs, Semrush or DataForSEO (their connector when the app has one, else your own key within a spending cap), and sitemap submit. Keys go through a private page in your browser, never the chat. Audits stay on your computer, one folder per site under `Documents/SEO Supervisor`. `seo-supervisor` itself keeps zero dependencies; the server is its own package, `seo-supervisor-mcp`, on the official MCP library.

## Optional: outside checks and Search Console

**Outside checks are off until you say yes.** The agent asks once per project and remembers your answer in `seo-audit/settings.json`. Everything works without them, and what's skipped is listed under the report's Limits without lowering your score.

**Connect your accounts, if you like.** `/seo-connect` adds Google Search Console and Analytics, Bing Webmaster Tools, Microsoft Clarity and more. Logins and keys stay in `~/.seo-supervisor/` on your computer, never in your project. Prefer not to sign in? Export Performance → Pages (and Queries) from Search Console, unzip it into `seo-audit/`, and run `/seo-audit`.

<details>
<summary><b>What each outside check sends</b></summary>
<br>

Saying yes allows these:

| Check | What leaves your machine |
| --- | --- |
| Real-user speed (Core Web Vitals) | Up to 10 public page URLs, sent to Google PageSpeed Insights (needs `PSI_API_KEY`) |
| Lighthouse scores (only if you added Lighthouse) | Nothing is sent by the skill, but the sample pages load in your Chrome and run their own scripts. Chrome's own background services are switched off. 5 pages by default; `--lighthouse 20` covers that many, and `--lighthouse all` every page (up to 200, about 20 seconds each) |
| What your JavaScript changes, how pages look on a phone, and whether Back and Forward are instant | Nothing is sent by the skill, but up to 10 pages run in a headless Chrome or Edge, so their own scripts (analytics included) run. Chrome's own background services (updates, sync, usage reports) are switched off, so Chrome itself contacts nothing. Screenshots are saved locally |
| Search intent | Your pages' target phrases, sent to the agent's web search provider |
| Off-site brand presence | Your brand name, sent to the agent's web search provider |
| Google ranking updates in the period, so you can tell a drop that came with a Google update from one your site caused | Nothing about your site: a plain read of Google's public Search Status Dashboard, and with `--blog` the Search Central blog's feed |

To switch them on for one run, say so: `/seo-audit with outside checks`. Real-user speed needs a free PageSpeed Insights API key from Google Cloud in `PSI_API_KEY`: Google refuses almost all requests without one. The render and intent checks need no key. Add `CRUX_API_KEY` too and the Speed tab shows whether real-user speed got better or worse over the last 25 weeks, and which part of the main image's load real visitors wait on.

</details>

<details>
<summary><b>Everything else that reaches out, each only after its own yes</b></summary>
<br>

- **IndexNow** sends the URLs of changed pages to api.indexnow.org.
- **The backlink check** visits the pages that link to you, to see if the links are still there. Useful after a redesign or a move.
- **Broken outgoing links** (`--outbound-links`) visits up to 100 other websites your pages link to, and up to 20 profiles your structured data names, to find broken links. It's asked about separately, even when outside checks are on.
- **Desktop speed** (`--desktop`) sends the same sample URLs to Google PageSpeed again, for desktop. It's also asked about separately.
- **Testing every page in a browser** (`--render all`) runs every page's own scripts, analytics included, up to 200 pages. It's asked about separately, with the time it will take.
- **Bing URL submission** (`connect-keys.mjs submit-bing`) sends the URLs you choose to Bing Webmaster Tools, within Bing's daily quota. It only sends after your yes. IndexNow already tells Bing about changed pages.
- **hreflang on other sites** (`--hreflang-other-sites`) visits up to 20 of your language versions hosted on other sites, to check that they link back.
- **The AI crawler test** (`--ai-bot-probe`) asks up to 3 of your pages again as ChatGPT's, Claude's and Perplexity's search crawlers, as OpenAI's, Anthropic's and Common Crawl's training crawlers, and as ChatGPT-User and Claude-User, which fetch a page when someone asks, to see whether a firewall turns them away.
- **Competitor analysis** visits a few pages on each competitor site you name.
- **Product copy lookup** sends one sentence from one product description to the agent's web search, to see whether it's copied from the maker.
- **OpenStreetMap** (`osm.mjs`) sends your business's address to OpenStreetMap to check it, and asks for similar businesses nearby. A service-area business's street is never sent.
- **Your Business Profile** (`business-profile.mjs`) asks Google Places for your own profile with your key, a billed request, and checks its name, website link, phone, address and hours against your site. Words added to the name, such as a service or a town, can get a profile suspended.
- **A competitor's sitemaps** (`rival-sitemap.mjs`) reads the robots.txt and sitemaps of a competitor you name. That site sees the visits.
- **Domain age** (`rdap.mjs`) sends your domain and any competitors' to their registries' public RDAP servers.
- **Common Crawl** (`commoncrawl.mjs`) asks Common Crawl's public index about your site and the pages that link to you. With `--rank` it also reads your domain's rank in Common Crawl's web graph, streaming up to 500 MB of its public rank file (nothing is stored).
- **Old URLs from Common Crawl** (`old-urls.mjs --common-crawl --yes`) sends an old domain's name to Common Crawl's index, only when nothing else found the old site's URLs.
- **Bot IP check** (`log-scan.mjs --verify-ips`) downloads the AI vendors' public IP lists. Nothing about your site is sent.
- **The browser add-on** (`npx seo-supervisor --with-browser`) downloads Chrome for Testing when no Chrome or Edge is installed.
- **The connections** below send your site's address and domain names to Google, Bing, Open PageRank, Ahrefs, Moz or YouTube, and your chosen keywords to DataForSEO or Semrush. Matomo and PostHog get only your site or project ID and a request for search visits, sent to your own Matomo or PostHog server.

</details>

<details>
<summary><b>The connections</b></summary>
<br>

`/seo-audit`, `/seo-setup` and `/seo-fix` also offer each connection once, and you can say no.

- **Google Search Console and Analytics:** make your own Google sign-in file once, in about 10 guided minutes (`google.mjs guide`), then sign in with Google in your browser. Read-only. It adds your real queries and clicks, "is this page in Google" for key pages (or for every page, with `google.mjs index`), the same days in earlier years, sitemap errors and organic visits, next to Bing's numbers on each page. The one write action is optional: `google.mjs submit-sitemap` submits your sitemap only when you say yes, and asks Google for that permission only then. Remove access any time at myaccount.google.com/connections, or with `google.mjs disconnect`.
- **Bing Webmaster Tools, Open PageRank and Ahrefs' free Domain Rating:** paste a free API key at a hidden prompt in your own terminal. They add Bing data, the pages other sites link to, and authority scores next to your competitors'.
- **DataForSEO or Semrush (paid, your own account):** monthly searches, difficulty, cost per click and intent for your keyword ideas, and with DataForSEO a competitor's keywords. DataForSEO bills per request from a balance; Semrush needs its Business plan and API units. `connect-keys.mjs guide dataforseo` (or `semrush`) shows where to find them.
- **Matomo or PostHog:** offered only if your site uses one. It adds visits from search engines to each page, and by device and country, from your own analytics. `connect-keys.mjs guide matomo` (or `posthog`) shows where to find each value; `set matomo` asks for them, with the token at a hidden prompt.
- **Microsoft Clarity:** offered only if your site uses it. It adds what real visitors did on each page in the last 3 days: sessions, scroll depth, quick backs (landing and going straight back), rage clicks and dead clicks. Only the token is sent. Clarity's heat maps and recordings stay in its own dashboard. `connect-keys.mjs guide clarity` shows where to make the token.

For pages competing for one query, also export each important page's queries from Search Console (filter by page, then export) into its own folder under `seo-audit/page-queries/`.

</details>

## Updating

At most once a week the agent asks npm for the latest version number (only the package name is sent) and tells you once when there's a new one. It never updates anything by itself.

- **Installed with `npx`:** run `npx seo-supervisor@latest` again; keep the `@latest`, or npx may reuse an old cached copy. From 3.1.0, `npx seo-supervisor update` does the same. (`npx update seo-supervisor` is a different command: it runs another npm package called `update`.)
- **Installed as a Claude Code plugin:** update it from Claude Code's `/plugin` menu.
- **The Claude Desktop extension:** download the new `.mcpb` from the [latest release](https://github.com/m-zaman-khan/seo-supervisor/releases/latest) and install it. If Claude Desktop keeps the old one, remove it first in Settings → Extensions. Your audits in `Documents/SEO Supervisor` stay.
- **The MCP server in other apps:** `npx seo-supervisor update` also moves the server `--mcp` added to the new version.

Your logins, keys and settings in `~/.seo-supervisor/` and your reports in `seo-audit/` stay as they are. To turn the notices off, run `node <skill folder>/scripts/update-check.mjs off` (or set `SEO_SUPERVISOR_NO_UPDATE_CHECK=1`); they're also off in CI.

> [!IMPORTANT]
> **Coming from 2.x?** Google sign-in now uses your own Google client, since Google's policy doesn't allow a tool to publish its client credentials. Make the sign-in file once with `node google.mjs guide` (about 10 minutes), then connect with `node google.mjs connect --client-file <file>`. A sign-in made with 2.0 stops working until you connect again this way. Everything else that changed is in the [changelog](CHANGELOG.md).

## FAQ

**Will it get my site to #1?**
No tool can promise rankings. SEO Supervisor finds and fixes what stops search engines from crawling, understanding and trusting your pages, and it tells you honestly what it can't fix for you.

**Does it work on a site that isn't live yet?**
Yes, that's the best time. It crawls a local production build. `/seo-launch` then tells you when it's safe to switch indexing on.

**Which frameworks?**
Any site it can crawl. Next.js, Rails and SPAs get framework-specific guidance and fixes.

**How is the score calculated?**
Every checked rule is worth 10 points. Open problems earn fewer points, the worse they are. Each open blocker caps the total at 59, 49, 39 and so on. While a problem you haven't marked won't fix is open, the score stops at 99, so 100 means nothing is left to fix. The full model is in [`report-format.md`](skills/seo-supervisor/report-format.md).

## Headless runs, proxies and containers

<details>
<summary><b>Running an audit with nobody to answer (claude -p, CI)</b></summary>
<br>

A headless run can't answer permission prompts, so every command that needs one is refused, and the audit loses those checks: in one test run, 17 commands were refused, among them the live-page fetches and the DNS lookups. Allow the tools the audit uses up front:

```bash
claude -p "/seo-audit" --allowedTools "Bash(node *)" "Bash(curl *)" "Bash(dig *)" "WebSearch" "WebFetch" "Write" "Edit"
```

Outside checks still need the owner's yes, which the guard asks for: write `seo-audit/settings.json` yourself before the run (`{ "outsideChecks": { "on": true, "approved": ["speed", "render", "updates"] } }`, with the checks you want), or they're left out and listed under Limits.

</details>

<details>
<summary><b>Behind a company proxy or in a container</b></summary>
<br>

**Behind a company proxy:**

- Set `NODE_USE_ENV_PROXY=1` alongside `HTTPS_PROXY`, `HTTP_PROXY` and `NO_PROXY` (Node 22.21+ or 24.5+). The scripts print a one-line reminder when a proxy is set without it.
- Chrome gets the same proxy through `--proxy-server` and `--proxy-bypass-list`. Proxy passwords aren't passed to Chrome.
- The live certificate check (`--check-live`) opens a direct connection that a proxy doesn't carry, so behind a proxy it may say the site can't be reached.

**Chrome in containers:** as root on Linux, or inside Docker, Podman or Kubernetes, Chrome runs with `--no-sandbox --disable-dev-shm-usage`, and the report says so. The site's scripts then run with fewer protections. To keep Chrome's sandbox, run as an ordinary user outside a container.

</details>

## Tested

- **On every change, CI runs the whole toolchain on Node 22, 24 and 26:** a fixture site with one planted problem per checked rule, the report checked to be fully offline, and an install and uninstall in a scratch home folder.
- **Network features are tested against local stand-ins, never the real services,** including a check that nothing is sent when outside checks are off.
- **Field-tested on a real Next.js + Sanity site before release:** `/seo-review` caught **6 of 6** SEO mistakes planted in a pull request (2 had no test in the project, so they would have shipped), and `/seo-fix` fixed 8 findings with the project's own tests still green and each fix confirmed by a re-crawl.

## Contributing

Search changes every month, so rule updates with a primary source are the most useful contribution. See [CONTRIBUTING.md](CONTRIBUTING.md). Run the offline tests with `npm test`, and the Chrome tests with `npm run test:browser`.

## License

[MIT](LICENSE). The schema checker's vocabulary comes from Schema.org (CC BY-SA 3.0); see [NOTICE](NOTICE). The bundled report fonts (Geist, Geist Mono and Bricolage Grotesque) are under the SIL Open Font License. The README's pictures are made by [`docs/images/readme/build.mjs`](docs/images/readme/build.mjs) from the sample report.
