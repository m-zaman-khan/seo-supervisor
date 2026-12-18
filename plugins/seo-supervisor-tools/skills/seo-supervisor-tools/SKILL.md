---
name: seo-supervisor-tools
description: Use when someone asks to audit or check a website's SEO, why a site isn't on Google, what to fix first and how to fix it in their website builder, for Google Search Console data, for Ahrefs, Semrush or DataForSEO numbers, or for help writing a page, a brief or a growth plan, and the seo-supervisor tools (seo_audit, seo_results and the rest) are available.
---

# SEO Supervisor tools

SEO Supervisor audits a website's SEO on this computer and writes an offline report and a fix kit. These tools run it from a chat. Speak plainly: the person is usually a site owner, not a developer.

## When the tools aren't there

In Claude Desktop chat, a plugin's own tools don't run. If `seo_audit` isn't available, tell the person to install SEO Supervisor's Claude Desktop extension: download `seo-supervisor-<version>.mcpb` from https://github.com/m-zaman-khan/seo-supervisor/releases and double-click it. In a coding agent, the `seo-supervisor` skill can do the same work with the scripts.

## An audit

1. Ask for the site's address if you don't have it. `seo_audit` with `action: "start"` and `site`. It returns an id at once and runs in the background.
2. Every 20 to 30 seconds, `seo_results` with `action: "status"`, the same `site` and the id, until it's done.
3. Explain the result in plain words: the score, the two or three things that matter most and why, and where the report is. `seo_results` with `action: "open_report"` opens it.
4. This is the quick audit, the crawler's checks. End your answer by asking whether they want the full audit too, before you offer any other check. If the app has a question tool with choices to click, every question goes there, here and everywhere below: 2 to 4 choices with a way out, written for someone who hasn't read your answer. A closed box is never a yes. On a yes, or if they already asked for a full or deep audit, `seo_results` with `action: "next_rules"` gives one batch of rules at a time with the site's pages. Judge each rule from what the tools show (`seo_writing` with `action: "page_text"` reads a page). A rule you can't see goes in `notChecked` with the reason. Save each batch with `seo_save`, `action: "judgements"`, until every batch is saved.

## Fixes

- `seo_results` with `action: "changes"` lists each fix for the site's website builder: the page, the field, the value now, the new value, and whether the builder's own connector can make it or the person pastes it.
- Blank new values are for you to write, from the page's own content and by the rules it gives. Save them with `seo_save`, `action: "changes"`.
- If this app has the website builder's own connector (WordPress, Wix, Webflow and others), make one change at a time, only after the person says yes to that change, then call `seo_verify_fix` for that page. Never change a site without that yes.

## Outside data

- If this app has the company's own connector (Ahrefs, Semrush, DataForSEO), fetch its numbers there and pass them to `seo_save` with `action: "outside_data"`, each with the connector tool's name and the date.
- Otherwise the person's own key: `seo_connect` with `action: "key"` opens a private page in their browser. Never ask for a key, password or token in the chat.
- Paid calls: `seo_results` with `action: "cost"` first, tell the person the cost, and call `seo_outside_data` only after they say yes. It refuses anything over the cap they set.
- Google Search Console and Analytics: `seo_connect` with `action: "google"`. Bing, PostHog, Matomo and Microsoft Clarity: `action: "key"`.
- The person's own numbers: once an account is connected and they say yes, `seo_outside_checks` with `checks: ["your-analytics"]` fetches them into the report; `seo_results` with `action: "your_data"` gives them to you, to base suggestions on.
- Their target searches: with Search Console connected and their yes, `seo_outside_checks` with `checks: ["rankings"]` and `phrases` (the searches they name) follows each one's average position from their own account; `your_data` gives it. Never check Google's results page itself: Google's spam policies forbid it.
- Pages to clean up: after an audit, `seo_results` with `action: "cleanup"` lists the pages to improve, merge, keep out of Google or remove, with the facts and a suggestion. Ask about each page in the question tool, improving first, and change nothing without their yes.

## Checks that contact others

`seo_outside_checks` (PageSpeed, Lighthouse, the AI-bot test, the live certificate, outbound links, the person's own accounts) and `seo_submit_sitemap` contact other services. Say what each contacts and ask before calling it.

## Writing

Use no em or en dashes (`—`, `–`) in anything you write for the person: a full stop, a comma or brackets instead, and "to" for ranges. `check_copy` counts them.

`seo_writing` with `action: "guide"` gives SEO Supervisor's own guidance for a growth plan, a content brief, a rewrite or a strategy, one section at a time. `page_text` gives a page's own words, `keyword_ideas` the ideas from the audit, and `check_copy` runs the content checks on a draft. Save finished work with `seo_save`, `action: "draft"`. To write a new page or post: read the `write` guide, make the brief first if there's none, write it in the person's facts with `[owner: …]` for anything missing, check it with `check_copy`, and save it as `kind: "page"`. Never publish it yourself. For semantic SEO, "which topics are we missing?", "do all our pages fit?", "which pages should link to each other?" or "do we use one name for each service?", follow "What the site covers" in the `strategy` guide: `pages` lists every page with its headings, `check_topics` counts the names and checks the links you suggest, and the result is saved as `kind: "topic-coverage"`.
