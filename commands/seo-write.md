---
description: "Write a new page or post from a brief, in the owner's facts and plain words, checked before you see it. Answers: can you write this page for me?, write the post from this brief? Writes only a draft. For planning it first, use /seo-brief; for a page that exists, use /seo-rewrite."
argument-hint: "[topic, brief, or page to write]"
allowed-tools:
  - Bash(node ${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor/scripts/update-check.mjs)
  - Bash(node ${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor/scripts/content-scan.mjs *)
  - Bash(node ${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor/scripts/keyword-ideas.mjs *)
---
**Script paths:** here `<skill-dir>` is `${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor`. Run each script by that path exactly as written, with no `cd` first, for example `node ${CLAUDE_PLUGIN_ROOT}/skills/seo-supervisor/scripts/update-check.mjs`: that's the form this command's pre-approved scripts match, so they run without a prompt. Any other form, or a path with a space in it (quote it), still works and asks first. If that path starts with `$` (installed with npx, not as the plugin), `<skill-dir>` is the folder that holds the skill's SKILL.md, and each script asks first.

Use the **seo-supervisor** skill in **write** mode for: $ARGUMENTS

**Questions go in the question box** (`AskUserQuestion` in Claude Code), never only in the text: "Asking the owner" in SKILL.md says how. Finish with one: change the draft, write the next page, or "Stop here". Ask for the facts it still needs in chat, since they have no choices to click.

Follow `write.md` exactly.

- **A brief first:** use `seo-audit/briefs/<slug>.md` if it exists. If not, make one in brief mode and get the owner's OK on its intent and outline before writing. If a page on the site already answers the topic, say which and offer `/seo-rewrite` instead.
- **You write it yourself.** No API, and no script writes the text.
- **Facts:** only the site's, the owner's, or named sources. Anything missing is a visible `[owner: …]` placeholder. Never invent numbers, reviews, quotes, people or credentials.
- **One page, one question:** every section helps answer the one question in the brief's intent.
- **How it reads:** the voice of the site, the answer first, the target phrase where it reads naturally, specifics over general claims, plain words, and no em or en dashes.
- **Check it:** run `content-scan.mjs --md seo-audit/drafts --draft` as `write.md` says, and fix every note before showing the draft.
- **Writes only** `seo-audit/drafts/<slug>.md`. Never edit the site's code, content or CMS, and never publish.

Finish with the draft's path, its title and description, the facts it still needs from the owner, and the links to add on older pages once it's live.

For planning a page or a cluster first, use `/seo-brief`. For changing the words of a page that exists, use `/seo-rewrite`.
