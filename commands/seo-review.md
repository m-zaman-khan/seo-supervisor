---
description: "Review current changes or a PR for SEO problems. Answers: will this change hurt my SEO?, did this PR break a canonical, noindex, title or schema? For the whole site, use /seo-audit."
argument-hint: "[PR number, branch or files]"
allowed-tools:
  - Bash(node ${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor/scripts/update-check.mjs)
  - Bash(node ${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor/scripts/seo-crawl.mjs *)
  - Bash(node ${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor/scripts/seo-diff.mjs *)
  - Bash(node ${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor/scripts/schema-check.mjs *)
---
**Script paths:** here `<skill-dir>` is `${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor`. Run each script by that path exactly as written, with no `cd` first, for example `node ${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor/scripts/update-check.mjs`: that's the form this command's pre-approved scripts match, so they run without a prompt. Any other form, or a path with a space in it (quote it), still works and asks first. If that path starts with `$` (installed with npx, not as the plugin), `<skill-dir>` is the folder that holds the skill's SKILL.md, and each script asks first.

Use the **seo-supervisor** skill in **review** mode. Review: $ARGUMENTS. If nothing is named, review the uncommitted changes plus the current branch's changes against its base branch.

**Questions go in the question box** (`AskUserQuestion` in Claude Code), never only in the text: "Asking the owner" in SKILL.md says how. Finish with one: when there are regressions, fix them all, fix only the serious ones (both with `/seo-fix`), or "Stop here". When the review is of a pull request, "Post it on the pull request" is a choice too, saying that everyone who can see it will see the review. With no regressions and no pull request, there's nothing to ask.

- **Before and after:** if the site runs (or builds to a static folder, crawled with `--dir out`), crawl the changed pages with `--out seo-audit/review-crawl.json`, so the branch's crawl stays out of the history. When there's an earlier crawl (a committed one, or the newest in `seo-audit/history/`), compare it with the branch's: `seo-diff.mjs <earlier crawl> seo-audit/review-crawl.json --out seo-audit/review-diff.json`, and include its regressions.
- **Structured data:** when the change touches JSON-LD or a template that builds it, run `schema-check.mjs` on the built page or the running server's URL, and report its errors.

- **On the pull request:** only on that yes. Write the review to `seo-audit/review.md`, then run `pr-comment.mjs --pr <number or address>` (a dry run) and again with `--yes`. It uses the owner's own `gh` login, and the next review changes the same comment instead of adding one (SKILL.md, Review mode).

Report only SEO regressions and new problems those changes introduce, with file:line evidence and how to fix each. Don't edit anything.

For the whole site, use `/seo-audit`. For fixing what this finds, use `/seo-fix`.
