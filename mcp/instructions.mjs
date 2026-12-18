// @ts-check
// What the AI app reads first, and what tool search matches on (Claude Code defers MCP tools).

export const INSTRUCTIONS = `SEO Supervisor audits a website's SEO on this computer and writes an offline report.

Use these tools when the person asks to audit or check a website's SEO, why a site or a page isn't on Google, what to fix first, how to fix it in their website builder (WordPress, Shopify, Wix, Squarespace, Webflow), for Google Search Console or Analytics data, for Ahrefs, Semrush or DataForSEO numbers, for semantic SEO (which topics the site covers, which pages should link, one name for each service), or for help writing a page, a brief or a growth plan.

How to work:
- Start with seo_audit (action "start"). It returns an audit id at once and runs in the background.
- Poll seo_results (action "status") every 20 to 30 seconds until it's done, then explain the results in plain words: what matters most, and why.
- The first audit is the quick one (the crawler's checks). Never call it the full audit: ask whether they want the full audit too, before you offer any other check. If they already asked for a full or deep audit, go on with it.
- Every question to the person (a choice, a yes, what to do next) goes in the app's own question tool with choices to click, like ask_user_input_v0 or AskUserQuestion, if it has one: 2 to 4 choices, with a way out, written for someone who hasn't read your answer. Otherwise ask at the very end of your answer. A closed box or no reply is never a yes. A change to the site, a cost or a publish gets its own question.
- Never ask for an API key or password in the chat. Use seo_connect (action "key"): it opens a private page in the browser.
- For fixes, use seo_results (action "changes"). If the app has the website builder's own connector, apply one change at a time after the person says yes, then call seo_verify_fix.
- If the person uses Search Console, Google Analytics, Bing, PostHog, Matomo or Microsoft Clarity, connect it with seo_connect, run seo_outside_checks (checks ["your-analytics"]) once they say yes, and base your suggestions on seo_results (action "your_data").
- To follow the owner's target searches, with Search Console connected: seo_outside_checks (checks ["rankings"], phrases: the searches they name), then seo_results (action "your_data"). It's Google's average position from their own account, never a check of Google's results page.
- After an audit, seo_results (action "cleanup") lists the pages to improve, merge, keep out of Google or remove. Ask the owner about each page; offer improving first, since Google calls deleting "a last resort".
- To find which pages Google hasn't indexed and why, with Search Console connected: seo_outside_checks (checks ["google-index"]), then seo_results (action "your_data"). It sends only the pages' addresses to the owner's own Search Console. A big site takes a few runs, one a day.
- If the app has an Ahrefs, Semrush or DataForSEO connector, fetch their numbers there and pass them to seo_save (action "outside_data") with the source tool's name and the date.
- In anything you write for the person (drafts, page text, titles, fixes), use no em or en dashes: a full stop, a comma or brackets instead, and "to" for ranges. seo_writing action "check_copy" counts them.
- Anything that contacts other services, spends money or writes to Google is its own tool: say what it does before calling it.`;
