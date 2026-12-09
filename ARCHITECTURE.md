# Architecture

SEO Supervisor is a skill for coding agents: Markdown instructions the agent follows, plus Node scripts it runs.
- There's no server and no build step.
- Everything runs from source on Node 22+, with no runtime dependencies.

## The flow

An audit has three steps:

1. **Crawl.** `scripts/seo-crawl.mjs` fetches the site (a local dev server by default), reads each page and runs the checks. It writes `seo-audit/seo-crawl.json`, holding the pages, findings, passed rules and notes.
2. **Judge.** The agent follows `SKILL.md` and the rule files, read as one digest of the rules that apply (`scripts/rules-digest.mjs`), to review what a crawler can't decide: the code behind each finding, content quality, and choices only the site owner can make.
3. **Report.** `scripts/render-report.mjs` turns the audit into one offline HTML file, plus a Markdown copy, in `seo-audit/`.

The fix, review, launch and other modes reuse the same crawl and report.

## Codemap

### `bin/`

The npm entry point, `seo-supervisor.mjs`. It installs the skill into each coding agent, along with whatever that agent supports besides skills: the `/seo-*` commands, the subagents and the guard hooks.
- `agents.mjs` says where each agent keeps these.
- `extras.mjs` writes them in each agent's own format.

### `skills/seo-supervisor/`

The skill itself. Agents copy it as one folder.

- **`SKILL.md`:** the workflow the agent follows, mode by mode.
- **`rules/`:** one file per area. Each rule has an ID (like `MAP-03`), a severity, how to check it, how to fix it, and its source.
- **`site-types/`, `frameworks/` and the other guides:** extra rules per kind of site, and how to apply fixes per framework.
- **`scripts/`:** everything the agent runs.
  - **`seo-crawl.mjs` and `crawl/`:**
    - `seo-crawl.mjs` holds the options, the order of the crawl's steps and the output.
    - `crawl/` holds the rest:
      - fetching and the page queue;
      - reading a page (`page.mjs`, and `light.mjs` for pages fetched again);
      - the catalog of finding IDs and severities (`catalog.mjs`);
      - the help text and option lists (`options.mjs`);
      - the outside checks (`outside.mjs`);
      - what can't be judged (`not-checked.mjs`).
  - **`checks/`:** one module per area: technical, content, links, structured data, speed, AI crawlers, local businesses, security and more. Each one reads the crawled pages and adds findings.
  - **`render-report.mjs` and `report/`:** one module per tab, the Overview's panels in `report/panels/`, and `report/panel.mjs`, which draws each panel as both HTML and Markdown so the two never drift.
  - **`guard.mjs` and `guard/`:** the guard.
    - `guard/rules.mjs` decides allow, ask or deny for an action.
    - `guard/adapters/` translates each agent's hook format.
    - `guard.mjs` is what the hooks run.
  - **`keys/` and `google/`:** the optional connections (Search Console, Analytics, Bing and others).
    - `keys/` has one module per service, and `connect-keys.mjs` is their command line.
    - `google.mjs` is the Google command line and the order of a fetch. `google/` holds the parts:
      - `session.mjs`: the saved sign-in and its calls;
      - `connect.mjs`: sign-in, status and submit-sitemap;
      - `search-console.mjs`: Search Console paging and periods;
      - `search-reads.mjs`: the Search Console reads;
      - `inspection.mjs`: URL Inspection;
      - `analytics.mjs`: the GA4 reads;
      - `findings.mjs`: the findings.
  - **`lib/`:** shared helpers: arguments, HTTP, the private-address guard, HTML reading and findings.
  - **The other top-level scripts** are single tools: the content scan, the schema check, the log scan, comparing two audits, and so on. Each prints its usage with `--help`.
- **`examples/`:** a sample audit and its rendered report, plus opt-in hook examples.

### Plugin files

- `commands/`: the `/seo-*` slash commands.
- `agents/`: the `seo-auditor`, `seo-reviewer` and `seo-rule-judge` subagents. The installer copies them for agents that take subagents.
- `hooks/hooks.json`: the guard and schema-check hooks for the Claude Code plugin. The installer copies its guard entries into Claude Code's `settings.json` for an npx install.
- `.claude-plugin/`: the plugin and marketplace manifests, and the icon.
- `mcp/`: the `seo-supervisor-mcp` npm package, the MCP server for chat apps and every MCP agent, on the official MCP library (its only dependencies; `seo-supervisor` keeps none). `server.mjs` serves both MCP eras; `tools/` holds the nine tools, each running the skill's scripts as child processes, slow work as background jobs (`jobs.mjs`) in one folder per site (`paths.mjs`). `manifest.json` and `build-mcpb.mjs` make the Claude Desktop extension; `copy-skill.mjs` packs the skill beside the server.
- `plugins/seo-supervisor-tools/`: the second Claude plugin, carrying the MCP server and a short chat skill.
- `bin/mcp-config.mjs` adds the server to each app's own MCP settings file with `--mcp`, keeps an entry it added current on later installs, and takes it out with `--no-mcp` or on uninstall.
- `.cursor-plugin/`: the Cursor plugin's manifest, and the guard's hooks in Cursor's format (Cursor would read `hooks/hooks.json` as its own).
- `skills/seo-supervisor/agents/openai.yaml`: how Codex and the ChatGPT app show the skill. It's in the skill folder, so every install copies it.
- `evals/`: plain owner questions for `claude plugin eval`, each checking that the skill runs (and one that it stays out of an unrelated request).

### `test/`

`node:test` suites, one file per feature.
- `test/fixture-site/` is a small site with one planted problem per checked rule.
- `test/golden/` holds snapshot outputs.
- `test/browser/` holds the tests that need Chrome, which run separately with `npm run test:browser`.

### `docs/` and `assets/logo/`

- `docs/` holds the sample report (`index.html`, with its drafts and fonts), the report screenshots and the README's pictures (`images/readme/`, made by `build.mjs` there from the sample report). The website, seo-supervisor.zamankhan.dev, is a separate project: it serves a copy of the sample report at /report and holds the privacy policy at /privacy.
- `assets/logo/` holds the logo sources, the GitHub social preview (`social.png`) and the script that renders its PNGs.

## Rules that hold everywhere

- **No runtime dependencies.** The scripts use Node's standard library only. TypeScript is a dev dependency, used only to type-check the files marked `// @ts-check`. Nothing is compiled.
- **Nothing leaves the machine without a yes.** The crawl talks only to the site you point it at. Outside services (PageSpeed, Google, Bing and the rest) run only with `--outside`, a connected key, or a command you run. The one exception is a weekly npm version check, which can be turned off.
- **The guard fails open.** If the guard itself errors, it answers "allow" in the agent's own format, so a bug in the guard never blocks your work.
- **Information never moves the score.** Findings have a severity and count towards the score. Notes and information-only data are shown, but never scored.
- **Tests run offline.** `npm test` loads `test/offline.mjs`, which refuses any outside connection, DNS lookup or browser start.

## Why the scripts live inside the skill

The Agent Skills format keeps a skill's scripts next to its `SKILL.md`, so the skill still works when an agent copies the folder on its own. That's why there's no top-level `src/`.
