// @ts-check
// What the AI app reads first, and what tool search matches on (Claude Code defers MCP tools).

export const INSTRUCTIONS = `SEO Supervisor audits a website's SEO on this computer and writes an offline report.

Use these tools when the person asks to audit or check a website's SEO, why a site isn't on Google, what to fix first, how to fix it in their website builder (WordPress, Shopify, Wix, Squarespace, Webflow), for Google Search Console or Analytics data, for Ahrefs, Semrush or DataForSEO numbers, or for help writing a page, a brief or a growth plan.

How to work:
- Start with seo_audit (action "start"). It returns an audit id at once and runs in the background.
- Poll seo_results (action "status") every 20 to 30 seconds until it's done, then explain the results in plain words: what matters most, and why.
- The first audit is the quick one (the crawler's checks). Never call it the full audit: ask whether they want the full audit too, before you offer any other check. If they already asked for a full or deep audit, go on with it.
- When you need a choice or a yes from the person (the full audit, a change, an outside check, a cost), ask with the app's own question tool if it has one with choices to click, like ask_user_input_v0 or AskUserQuestion. Otherwise ask in your answer.
- For fixes, use seo_results (action "changes"). If the app has the website builder's own connector, apply one change at a time after the person says yes, then call seo_verify_fix.
- If the person uses Search Console, Google Analytics, Bing, PostHog, Matomo or Microsoft Clarity, connect it with seo_connect, run seo_outside_checks (checks ["your-analytics"]) once they say yes, and base your suggestions on seo_results (action "your_data").
- If the app has an Ahrefs, Semrush or DataForSEO connector, fetch their numbers there and pass them to seo_save (action "outside_data") with the source tool's name and the date.
- In anything you write for the person (drafts, page text, titles, fixes), use no em or en dashes: a full stop, a comma or brackets instead, and "to" for ranges. seo_writing action "check_copy" counts them.
- Never ask for an API key or password in the chat. Use seo_connect (action "key"): it opens a private page in the browser.
- Anything that contacts other services, spends money or writes to Google is its own tool: say what it does before calling it.`;
