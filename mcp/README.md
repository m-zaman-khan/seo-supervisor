# seo-supervisor-mcp

[SEO Supervisor](https://github.com/m-zaman-khan/seo-supervisor) as an MCP server: audit a website's SEO on your own computer from Claude Desktop, Cursor, Codex, Devin, Gemini CLI, GitHub Copilot or any MCP app, get the fixes for its website builder (WordPress, Shopify, Wix, Squarespace, Webflow), and add Google Search Console, Ahrefs, Semrush or DataForSEO numbers. Free and open source (MIT).

## Use it

- **Claude Desktop:** download `seo-supervisor-<version>.mcpb` from the [latest release](https://github.com/m-zaman-khan/seo-supervisor/releases/latest) and double-click it.
- **Coding agents:** `npx seo-supervisor` installs the skill, which needs no server; `npx seo-supervisor --mcp` also adds this server to each app's MCP settings.
- **Any other MCP app:** run `npx -y seo-supervisor-mcp@<version>` as a stdio server (`npx seo-supervisor mcp` prints the JSON and TOML entries).

`--read-only` serves only the audit, the results and the writing help.

## The tools

`seo_audit`, `seo_results`, `seo_writing`, `seo_save`, `seo_verify_fix`, `seo_outside_checks`, `seo_outside_data`, `seo_connect`, `seo_submit_sitemap`. The audit runs in the background and reports through `seo_results`; anything that contacts other services, spends money or writes to Google is its own tool, so the app asks you first. Keys go through a private page in your browser, never the chat.

After an audit, ask "Which pages should I improve, merge or remove?": each comes with its facts and a suggestion, and you decide. With Search Console connected, ask "How are my target searches doing?" for each search's position day by day, from your own account.

With Search Console connected, ask "Which of my pages isn't Google indexing?" to get every page Google left out, grouped by its reason. A big site takes a few days, since Google allows 2,000 questions a day.

Semantic SEO is part of `seo_writing`. Ask "How is our semantic SEO?" after an audit to see which customer questions the site answers, which pages don't fit it, which pages belong together but don't link, and which services go by several names. They're suggestions and never change the score.

It speaks both MCP versions apps use today (2025-11-25 and 2026-07-28), on the official MCP library.

## Privacy

Audits run on your computer and stay there; there's no SEO Supervisor server. The policy: https://seo-supervisor.zamankhan.dev/privacy
