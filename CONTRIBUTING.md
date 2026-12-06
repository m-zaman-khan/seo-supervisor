# Contributing

Thanks for helping. The most valuable contributions are rule updates when search changes, new checks, and framework guides.

## Setup

```bash
git clone https://github.com/m-zaman-khan/seo-supervisor
cd seo-supervisor
npm test               # Node 22+, no dependencies to install
npm run typecheck      # needs `npm ci` once, for TypeScript (dev only)
npm run test:browser   # the tests that launch Chrome or Edge (slow; Chrome must be installed)
npm run test:slow      # npm test plus its slow cases (every shell with odd folder names); run it when you change the installer
npm run ci:docker      # CI's jobs in Docker, on Linux with GitHub's 2 CPUs and 7 GB (Docker must be running; about 40 min)
claude plugin eval .   # does the skill run on plain owner questions (evals/)? Calls the model on your own account
```

[ARCHITECTURE.md](ARCHITECTURE.md) explains how the pieces fit together and where each one lives.

The tests crawl a small fixture site (`test/fixture-site/`) that has one planted problem per checked rule. They also scan sample content, render the report and run the installer in a temporary home folder. `npm test` runs offline: `test/offline.mjs` refuses any connection or DNS lookup off this machine and any browser start, and fails the run if one is tried. After a change that alters output on purpose, rewrite the golden snapshots with `node test/golden/update.mjs` and check the diff. `node test/bench/run.mjs` times a 500-page crawl.

## Where things live

| Path | What it is |
| --- | --- |
| `skills/seo-supervisor/SKILL.md` | The workflow the agent follows |
| `skills/seo-supervisor/rules/*.md` | Rules by area. Each has an ID, a severity, how to check it and how to fix it |
| `skills/seo-supervisor/site-types/`, `frameworks/` | Extra rules per site type, and how to apply them per framework |
| `skills/seo-supervisor/scripts/` | The crawler, the checks, the guard, the report renderer and the other tools |
| `commands/`, `agents/`, `hooks/` | The slash commands, the subagents and the plugin's hooks |
| `test/` | One test file per feature; `test/browser/` needs Chrome |

## Changing a rule

1. Cite a primary source (Google Search Central, Bing Webmaster, a spec or an official announcement) and its date in the PR.
   - `npm run sources` (needs the network) lists the cited official pages whose text changed since `test/sources/seen.json` recorded it. Re-read each one, fix what it changes, then run `npm run sources -- --update`. That also records the day as `scripts/data/rules-checked.json`, from which the skill's `google-updates.mjs --news` lists Google's newer posts. The Google docs watch workflow runs the same check on the 1st and 15th of each month and opens an issue (GitHub emails it to the repo's watchers) when a cited page changed or Google posted something newer.
   - `test/doc-facts.test.mjs` fails when a doc states a retired fact as current (FID as a Core Web Vital, FAQ rich results, the sitelinks search box). Add a row when Google retires another.
2. Keep the rule's ID. Add new rules at the end of their file.
3. If the crawler checks it, add a planted case to `test/fixture-site/` and the rule ID to `test/crawl.test.mjs`.

## Changing the report

The renderer is in `scripts/report/`: one module per tab or topic, and the Overview's panels in `panels/`. Their order is the `panels` list in `render-report.mjs`. `styles.css` and `client.js` are read at run time and inlined, so every byte ships and neither can hold a comment. `render()` from `render-report.mjs` gives the HTML and Markdown in-process, which panel tests can use instead of spawning the script.

A panel on the Overview is a view model (`{ cls, title, blocks }`) that `report/panel.mjs` draws as HTML and as Markdown, so the two can't drift: add the function to the `panels` list in `render-report.mjs`. Text in it is escaped there, the same way for every panel.

Run `npm run demo` afterwards. It refreshes `docs/index.html` (the live demo) and the bundled sample, and a test checks that they're current. Keep the report one offline file: no external scripts, styles or fonts.

## Code style

- **No runtime dependencies.** Use Node's standard library.
- **Mark new scripts `// @ts-check`,** and keep `npm run typecheck` clean.
- **Comments say why, not what.** Cite the official source for a rule or a threshold as a link above the code it governs. Leave out anything the code already says.
- **Use LF line endings and two-space indentation.** `.editorconfig` sets both.
- **Format with Prettier.** Run `npm run format` before you commit; CI runs `npm run format:check`.
- **One job per file, under 1,000 lines.** `test/file-size.test.mjs` fails past that.
  - **The command files** (`seo-crawl.mjs`, `google.mjs`, `render-report.mjs`) keep their options, the order of their steps and their output. The steps live in modules beside them: `crawl/`, `checks/`, `google/` and `report/`.
  - **When a file nears the limit,** split it by job and move the code unchanged; the golden outputs must stay identical.
  - **The one exception is `crawl/catalog.mjs`,** the findings' own text, capped at 2,000 lines.

## Pull requests

- Keep each one focused, and add a line to `CHANGELOG.md`.
- Write the commit message as a short, plain summary of the change, in the imperative ("Add a check for …").
- `npm test` must pass (CI runs it on Node 22, 24 and 26). Run `npm run test:browser` when you change Chrome code, and `npm run ci:docker` before you push to `main`: it runs the same jobs on Linux, so a failure shows up on your machine first. `npm run ci:docker -- offline --node 22` is the quick one.

Report security problems privately, as [SECURITY.md](SECURITY.md) describes. Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
