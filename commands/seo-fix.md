---
description: "Fix SEO findings from the last audit (the IDs you give, or the ones you pick). Answers: can you fix these SEO problems?, fix F-012 for me? For building SEO a site doesn't have yet, use /seo-setup; for page wording, use /seo-rewrite."
argument-hint: "[finding IDs, e.g. F-001 F-004]"
disable-model-invocation: true
allowed-tools:
  - Bash(node ${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor/scripts/update-check.mjs)
  - Bash(node ${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor/scripts/doctor.mjs *)
  - Bash(node ${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor/scripts/seo-crawl.mjs *)
  - Bash(node ${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor/scripts/fix-kit.mjs *)
  - Bash(node ${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor/scripts/seo-diff.mjs *)
  - Bash(node ${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor/scripts/content-scan.mjs *)
  - Bash(node ${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor/scripts/schema-check.mjs *)
  - Bash(node ${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor/scripts/render-report.mjs *)
---
**Script paths:** here `<skill-dir>` is `${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor`. Run each script by that path exactly as written, with no `cd` first, for example `node ${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor/scripts/update-check.mjs`: that's the form this command's pre-approved scripts match, so they run without a prompt. Any other form, or a path with a space in it (quote it), still works and asks first. If that path starts with `$` (installed with npx, not as the plugin), `<skill-dir>` is the folder that holds the skill's SKILL.md, and each script asks first.

Use the **seo-supervisor** skill in **fix** mode for this project.

**Questions go in the question box** (`AskUserQuestion` in Claude Code), never only in the text: "Asking the owner" in SKILL.md says how. Finish with one: the fixes still open, the open decisions, GitHub issues for the rest, or "Stop here".

- If `seo-audit/seo-audit.json` doesn't exist yet, run the audit first, show the results, and ask which findings to fix before changing anything.
- Otherwise fix these findings: $ARGUMENTS. If none are named, ask once which to fix, with the number in each: "All the ones I can fix in code (Recommended)", "Only blockers and high", "Let me pick" or "Not now". With nobody there to answer, running this command is the yes for all the ones you can fix in code, most serious first.
- Follow the skill's fix rules:
  - Fix the cause in the shared place.
  - **Ask first, and wait for the owner's go-ahead in this conversation, before:**
    - editing or publishing content in a CMS or content database
    - removing, merging, holding, unpublishing or noindexing pages
    - changing a live URL (it needs a redirect plan)
    - touching robots or noindex in production
    - setting AI crawler policy (which AI bots robots.txt lets in)
    - changing the title or H1 of a page in Search Console's top 3 for a search (name the searches it could lose, as "Defend the top 3" in `rewrite.md` says)
    - anything under "Decisions"

    Without an answer, leave the finding open as **Needs you**, and say what fixing it unlocks. Never get around it with a code change that has the same effect.
  - **Host or CDN** findings (`fixBy: "host"`) are never fixed by a code change alone. Change the setting where the project's files hold it, or give the owner the exact setting for their host or CDN, and leave the finding open until the deployed site passes the re-check.
  - Re-check every fix, then update and re-render the same report.
- At the end, offer GitHub issues for what's still open (`issues.mjs`, a dry run first).

For building SEO the site doesn't have yet, use `/seo-setup`. For rewriting a page's wording, use `/seo-rewrite`. For finding new problems, use `/seo-audit`.
