# SEO Supervisor tools

SEO Supervisor's audit as tools, for Claude Code and Cowork. It audits a website's SEO on your own computer, writes an offline report and a fix kit with the steps for your website builder (WordPress, Shopify, Wix, Squarespace, Webflow), and can add Google Search Console, Ahrefs, Semrush or DataForSEO numbers. It's free and open source (MIT).

The plugin runs SEO Supervisor's MCP server, `seo-supervisor-mcp`, and a short skill that tells Claude how to use its nine tools. The coding-agent skill and commands come in the separate `seo-supervisor` plugin.

## Privacy Policy

The full policy: https://seo-supervisor.zamankhan.dev/privacy

Audits run on your computer and stay there. SEO Supervisor has no server: nothing about your site or your accounts is sent to the developer.

### What it runs

- `npx -y seo-supervisor-mcp@<version>`: the MCP server, pinned to the plugin's version, which runs SEO Supervisor's own scripts (the crawler, the report, the fix kit) as separate Node processes on your computer.
- A private page on `127.0.0.1` when you connect a key, open only until you save or for 5 minutes.

### What it sends

- Requests to the site you audit (GET and HEAD, read-only).
- Only when you ask, and after you say yes: your own keys to the services you choose (DataForSEO, Semrush, Ahrefs, Bing, Google and others), with the site's address and the keywords or pages you name.
- To Google, only when you ask: your sitemap's address (Search Console sitemap submit).

### What it fetches

- The pages of the site you audit.
- Only when you ask: real-user speed from Google PageSpeed Insights, your Search Console and Analytics data, your Bing Webmaster Tools, PostHog, Matomo and Microsoft Clarity numbers, keyword and backlink numbers from your own DataForSEO, Semrush or Ahrefs account, and the pages other sites you link to.
- npm downloads `seo-supervisor-mcp` the first time the server starts.

Keys are saved on your computer only, in `~/.seo-supervisor/keys.json`, readable by you alone where the system allows.
