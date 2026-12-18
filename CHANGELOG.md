# Changelog

## 3.2.1 (2026-12-18)

What your own Search Console can tell you, and what to do with the weak pages: search history past 16 months, every page Google hasn't indexed, the clicks a fix could win, your target searches day by day, and a page cleanup list; plus the rules re-checked against Google's pages of December 2026.

- **Semantic SEO: links by meaning, and one name for each thing.** Two new checks beside the topic coverage map and the site focus check (`/seo-grow topics`). Links by meaning pairs pages that belong together but use different words ("boiler service" and "yearly heating check"), which the word-matching link ideas can't see, and names the sentence and the words to link. One name for each thing lists the services or products whose titles and H1s use several names, and the owner picks the main one. The agent judges the meaning; the new `topic-facts.mjs` counts the names and leaves out any link that already exists or whose sentence isn't on the page. It reads the crawl and contacts nothing. In the chat apps it's `seo_writing` `check_topics`. Suggestions only: they never change the score or the site.
- **Every page Google hasn't indexed, and why.** New `google.mjs index` takes every page the site wants in Google, not only 20 key pages. Pages Google showed in the last 4 weeks count as indexed; it asks Search Console's URL Inspection about the rest, up to 1,800 a run within Google's 2,000 a day, and the next run goes on where the last one stopped. The answer is grouped by Google's own reason, biggest group first, with each page marked fix, check or expected against the crawl, in a new "Pages Google hasn't indexed" panel. Later runs ask again about the pages that were out. In the chat apps it's `seo_outside_checks` `google-index`.
- **Search history that outlives Google's 16 months.** Each `google.mjs fetch` files every day's clicks and the top 1,000 pages and searches of every full month in `seo-audit/history/`, adds only what's new, and never drops or overwrites what's there. The report and the chat apps then compare the period with the same days in earlier years, and name the pages that lost most against the same months a year before.
- **What a fix could win (`clickGain`).** `google.mjs fetch` estimates, for each page, the clicks a month a better title or description could add, or one step up the results, from this site's own click rates by position and without brand searches. The report shows it beside each fix in the to-do list, on the finding's card with what the number rests on, and in a new Overview section, "Clicks you could win", which ranks the open fixes by it. Pages about to be lost show the clicks at risk. The chat apps say it with each finding. Always an estimate, only for fixes your data can speak for, and never the score or the to-do list's order.
- **Google's AI clicks without an export.** Search Console's API now gives the clicks and impressions from AI Overviews and AI Mode (from 18 May 2026), so `google.mjs fetch` reads them by page and by day, and the report's AI lines and weekly AI clicks fill in without the owner downloading Search Console's Generative AI export. The export still works without the sign-in.
- **Announced isn't released.** Google now often announces a ranking update days or weeks before it starts, and its feed dates the update from the announcement: the December 2026 core update was announced on 24 November and released on 2 December. `google-updates.mjs` now takes the start from Google's own words, so a drop is no longer lined up with an update that hadn't started. An update announced and not released yet, such as the January 2027 core update, is listed as "not rolling out yet" in the report and the watch.
- **Pages to improve, merge or remove.** New `page-cleanup.mjs` lists the weak pages (thin, a near copy, competing with another page for a search, or left out of Google's index) with one suggestion each: improve it, merge it into the stronger page with a redirect, keep it out of Google if visitors need it, or remove it when nothing links to it and nobody finds it. Each comes with its facts, and the owner decides every page: the report asks about each one at the top of its Decisions tab, with the suggestion marked. In the chat apps every audit makes the list, and `seo_results` `cleanup` reads it out. Google says deleting unhelpful content can help the rest of a site, and that it's "a last resort". In grow mode.
- **Rank tracking from your own Search Console.** New `rank-track.mjs` follows the owner's target searches day by day: the average position now against four weeks before, and the page that shows. Each run adds its days to a file on the owner's computer, so the trend outlives Google's 16 months. It never checks Google's results page, which Google's spam policies forbid. The report shows the searches as the first card on Search & AI, each with a small line of its position over the period. In grow and watch mode, and in the chat apps as `seo_outside_checks` `rankings`.
- **Rules re-checked against Google's pages (18 Dec 2026).** Storebot-Google moved to Google's special-case crawlers, which may ignore robots.txt; Google-Lens, Google-CWS, Google-Pinpoint and GoogleProducer are new user-triggered fetchers; a sitemap lastmod moved with the page's links is a real change, as Google now says; in the UK, Google marks clicks from its AI features with `googsrc=ai-uk`, which the log scan now counts; a Gemini API key in a page is a secret; Search profiles and Favorites follow Google's new wording; and a few claims Google no longer makes are gone.
- **The Business Profile's name.** `business-profile.mjs` now also checks that the profile's name is the business's own, with no service, town or slogan added: Google can suspend a profile for that. It's the owner's decision (`profile-name-differs`), and the request costs the same as before.
- **One comment on the pull request.** With the owner's yes, `/seo-review` posts its review on the pull request through their own `gh` login (`pr-comment.mjs`, a dry run first), and the next review changes that same comment instead of adding another. It never touches anyone else's.
- **Fixed in the chat apps:** `your_data` never showed Google Analytics visits, since it read them under the wrong name.

## 3.2.0 (2026-12-12)

SEO Supervisor as an MCP server, for site owners in Claude Desktop and for every AI app that speaks MCP.

- **New: an MCP server, `seo-supervisor-mcp`.** Its own npm package on the official MCP library (version 2), so `seo-supervisor` keeps zero dependencies. It speaks both MCP versions apps use today: `initialize` (2025-11-25, and 2025-06-18 for Codex's fallback) and `server/discover` (2026-07-28), and it's checked with the MCP project's own Inspector in all three eras.
- **Nine tools.** `seo_audit` runs the quick audit in the background; `seo_results` gives progress, the score, findings, the fixes as changes for the site's website builder, the full audit's next batch of rules and the cost of a paid request; `seo_writing` gives the skill's growth, brief and rewrite guidance, a page's own words, keyword ideas and the content checks; `seo_save` keeps written fixes, rule verdicts, drafts and outside numbers; `seo_verify_fix` re-checks a page after a fix; `seo_outside_checks` and `seo_outside_data` contact other services and are asked about first; `seo_connect` connects keys through a private page in the browser and Google through its own sign-in; `seo_submit_sitemap` submits the sitemap. `--read-only` serves only the first three.
- **The full audit from a chat app.** After the quick audit, the AI judges the rules the crawler can't check in batches (`rules-digest.mjs`, `merge-judged.mjs`), and the report then carries the full score. New `audit-from-crawl.mjs` builds the starter `seo-audit.json` from a crawl.
- **Your own numbers in a chat app.** Once the owner connects Search Console and Google Analytics, or a Bing, PostHog, Matomo or Microsoft Clarity key, `seo_outside_checks` `your-analytics` fetches them (the skill's own `google.mjs fetch` and `connect-keys.mjs fetch`) into the site's folder and the report, without crawling again; an account that doesn't answer is a note, and the rest still arrive. `seo_results` `your_data` gives the AI those numbers in a few lines, to base its suggestions on. New `render-report.mjs --with-data` shows the data files beside a crawl, as an audit does; a crawl drawn without it is unchanged.
- **Fixes through the website builder's own connector.** Each fix comes as a change (page, field, value now, new value) that the builder's connector can make (Yoast SEO, Wix, Webflow, Shopify products and redirects) after the owner says yes, or that the owner pastes; `seo_verify_fix` then re-checks that page.
- **Ahrefs, Semrush and DataForSEO.** Their numbers come from their own connector when the app has one, labelled with the source and date and never in the score; otherwise from the owner's own key, within a spending cap per audit set on the key page. The report's Search & AI tab draws them as two bar charts, the sites that link to you and the searches you rank for, each with its source and date. New `ahrefs-data.mjs` reads backlinks, referring domains and organic keywords from Ahrefs API v3 (a dry run unless `--yes`, priced from Ahrefs' per-field units).
- **Every app.** A Claude Desktop extension (`seo-supervisor-3.2.0.mcpb`, attached to the GitHub release), a second plugin `seo-supervisor-tools` for Claude Code and Cowork, and `npx seo-supervisor --mcp` adds the server to Claude Code, Codex, Cursor, Devin, Gemini CLI, Antigravity, GitHub Copilot, OpenCode, Grok Build, Cline, Amp, Goose, Zed and Warp, never twice in one app (`--no-mcp` takes it out). A plain `npx seo-supervisor` still installs the skill alone, so a coding agent gets no server running in the background and no tool definitions in its context unless asked for. `npx seo-supervisor mcp` prints the setup for any other app.
- **Writing notes from the research on how LLM text differs from people's.** The writing notes (CONTENT-13, information only, never scored) now also flag tone words that add no fact (delve, pivotal, tapestry), formal words with their plain swap, noun-heavy "-ion" and "-ment" wording, sentences all of one length, generic headings ("Introduction") and guides with few checkable facts; the stock-phrase list catches word forms ("delves into", "game-changing") and frames ("not only… but also", "In conclusion"); and sentences repeated on 3 or more pages are listed. A chatbot's own words on a page ("As an AI language model", "my knowledge cutoff"), which Google's rater guidelines name as a sign of the lowest quality, are now `placeholder-text` (CONTENT-09); a chatbot's copy markup (`data-start`, `utm_source=chatgpt.com`) is the new low `ai-markup`. These are writing problems whoever wrote the page; nothing scores a page as AI-written. `content-scan.mjs --md` gives drafts the same writing notes, the agent checks its own drafts with it, and the writing guidance is now an edit order: the owner's facts and sources first, then cutting, specifics and plain words.
- **Write mode (`/seo-write`).** On request, the agent writes a new page or post from its brief (`write.md`), making the brief first when there's none: in the site's voice, with the owner's facts only and a visible `[owner: …]` for anything missing, the answer first, specifics and plain words. It checks the draft with `content-scan.mjs --draft` and fixes every note before the owner sees it, and writes only `seo-audit/drafts/<slug>.md`: it never publishes. The chat apps get the same through `seo_writing` guide "write" and `seo_save` draft kind "page", which notes any dash left in a draft.
- **Listings.** The npm description was cut at npm's 255 characters ("scores it 0-10"); it's now one short sentence that shows whole, with the words people search for as keywords. The MCP server can be listed in the official MCP Registry (`mcpName` and `mcp/server.json`), and every listing names the author the same way, with the website.
- **The commands in every agent.** `/seo-audit`, `/seo-fix` and the other nine now work in Cursor, GitHub Copilot, Antigravity, Devin, Cline, Kiro, Zed and the other agents that read skills but no command files, and as `$seo-audit` in Codex. The installer adds each command there as a small skill that runs only when typed (`disable-model-invocation`, and Codex's own `allow_implicit_invocation: false`) and starts SEO Supervisor in that mode. Claude Code (installed with npx) gets them as skills too, the format it now prefers, with the same settings and pre-approved scripts: Cursor also reads Claude Code's command files and listed each command twice. An update takes out the command files 3.1.0 put in `~/.claude/commands`. A skill or command of yours with the same name is left alone and reported, never hidden; updates and `--uninstall` handle these like the rest.
- **Questions come in the question box.** Every command and guide, and the chat apps, now ask in the agent's own question box with 2 to 4 choices to click, not in the last line of a long answer: what to fix, which accounts to connect, the outside checks, the keyword ideas to target, the report's open decisions and what to do next. Each question says enough to answer it without reading the summary. Risky steps get a question of their own, a closed box is never a yes, and subagents, which can't open the box, hand their questions to the main agent. `/seo-fix` with no finding named now asks which ones first.
- **Which customer questions the site answers, and which pages fit.** On request, or from grow mode (`/seo-grow topics`), the agent makes a topic coverage map: the questions a customer has about each service or product, where each came from, and the page that answers it ("7 of 10 answered"). The owner checks the questions first, the agent reads the page before calling one answered, and the count is never a score. A site focus check lists the pages that don't seem to fit what the site is for, with their clicks. Both are in `seo-audit/topic-coverage.md`, and every gap or page is the owner's decision. Briefs and new pages now keep to one question per page and plan links both ways, including the older pages that should link to the new one, with no set number. Grow mode suggests a publishing pace the owner can keep, as advice and not a ranking rule. In the chat apps, `seo_writing` `pages` lists every page with its headings.
- **No dashes in what the agent writes.** Drafts, page text, titles, fixes and the audit's own text use no em or en dashes, by the owner's rule: a full stop, a comma or brackets instead, and "to" for ranges. `content-scan.mjs --draft` and `check_copy` count them in a draft; an owner's own pages and content are never checked for them. The skill's guidance and examples no longer use them either, so the agent has none to copy, and a test keeps it that way.
- **Fixed in the chat apps' draft check:** `check_copy` now applies the site's banned and unconfirmed wording from its settings, which it couldn't read from the temporary folder, and gives the writing notes.
- **Found while building it:** a crawl that read no page (a start page answering 404) said "93/100"; the server now reports the crawl's own reason instead of a score.

## 3.1.0 (2026-12-08)

Fixes and checks from two side-by-side tests of 3.0.0, on a live SaaS site and on a live shop behind Cloudflare.

- **A firewall's page is never measured as the site.** Chrome can be shown a firewall's page after the crawl got through, such as Cloudflare's Error 1015 rate-limit page. On the tested shop it was photographed, timed for lab speed and scored by Lighthouse in place of the site, and the render checks compared it with the HTML. Bot challenges and all of Cloudflare's 1xxx error pages now count as a firewall's page: never compared, measured or photographed, and the render checks, the phone and desktop loads and Lighthouse stop at the first one, since each further visit keeps the block going. A Lighthouse run that ends on an error page (its own "Page has unsuccessful HTTP status code" audit fails) is left out.
- **Prices React splits are read whole.** React's server rendering sends £8.50 as `£<!-- -->8<!-- -->.<!-- -->50`, which the crawler read as £8, so `product-price-mismatch` fired on every product page of such a site. Comments are dropped before the amounts are read, as a browser draws nothing for them.
- **Images sent without their size are weighed.** An image proxy that streams (Rails' Active Storage) sends no Content-Length and ignores the Range request, so the image check weighed 1 of 50 images and said nothing about the rest. Such a file is now counted to its end (up to 20 MB), and a note says how many images couldn't be weighed and why.
- **The AI crawlers table shows what the firewall said.** `--ai-bot-probe` also asks as GPTBot, ClaudeBot and CCBot, and the table gets a firewall test column beside robots.txt, which alone read GPTBot "Allowed" while the firewall refused it. A training crawler turned away is a note, not a finding, and says which AI search crawlers got the page. AI-02 goes under Limits only when the probe didn't run, and the crawler no longer passes MAP-06, a written decision only the profile shows.
- **npx gives Claude Code the guard and the subagents.** They came only with the Claude Code plugin, so an agent installed with npx had nothing asking before it switched outside checks on. npx adds the plugin's guard entries to Claude Code's `settings.json`, next to any hooks there, and copies the subagents into its agents folder; uninstall takes them out. With the plugin switched on, npx leaves both to it.
- **New: slow sections of a live site** (`slow-server`, low, PERF-06): a section of five pages or more whose median wait for the first byte is over 1.8 s, web.dev's "poor", with the CDN's cache header when it says the page wasn't cached. The times were measured before, but shown only as information.
- **A skipped brand lookup shows.** With `brand` approved, an audit that never looked the brand up said nothing; the lookup is now recorded as `brandLookup`, and without one the report lists it under Limits. AI-06 names Trustpilot and Google reviews.
- **The README is rebuilt** around animated pictures of the real report, the guard and the installer, with links to the website, the sample report and the privacy policy.

- **The guard keeps the owner's yes for Google updates and rival sitemaps.** `google-updates.mjs --yes` and `rival-sitemap.mjs --yes` run without asking once `outsideChecks.approved` lists `updates` or `competitors`, as SKILL.md says. Before, they asked on every run, so a run with nobody to answer (`claude -p`) never read Google's ranking updates.
- **Rules that need web search stay with the main session.** `rules-digest.mjs --split` writes INTENT-01, INTENT-05 and AI-06 to `rules-lead.md`: the rule-judge helpers have no web search, so they had marked them "no web search here" while the main session could search.
- **Judged rules get the report's area names.** `merge-judged.mjs` filed Blog, Services and Tool rules under "Other", and the crawler called its media area "Media" where the report explains "Images & media". Each now lands in an area the report explains, Blog & guides included, and report-format.md lists the names.
- **The copy check saves its own backup.** `copy-check.mjs --save` writes `before-copy.json`, so the words-only pass no longer needs a shell copy, which a run without approvals refused, skipping the check.
- **Screenshots show the part of the page they're named for.** On a site with smooth scrolling (`scroll-behavior: smooth`), our scroll back to the top glided instead of jumping, so the next shots caught the page mid-way: in the tested audit, 14 of the 1920×1080 and tablet shots showed the middle or bottom of the page, and 12 whole-page shots drew the fixed header beside the footer. Every scroll is now instant. Whole-page shots also hold the content that faded in on the way down, where a reveal that fades out again off screen left blank bands, and a note names any whole-page shot cut at the 12,000 px cap. The screenshot note says what one long render can't show truthfully: cards that stack as you scroll, counters that count up, embedded widgets.
- **Four crawler false alarms fixed,** each met on a healthy page:
  - `hidden-text`: text an inline style keeps at opacity 0 until it scrolls into view (framer-motion's whileInView and the like) counted as hidden. A page with such text is now scrolled through once and looked at again.
  - `mobile-menu-closed`: a desktop-only chapter rail of jump links counted as menu links a phone must show.
  - `lazy-lcp`: a lazy-loaded logo was taken for the main image. Where the lab load measured the page's LCP element, that decides: text, or another image, settles it.
  - `href-hash`: a booking widget's `data-url` (Calendly's embed) counted as script navigation. Only addresses on the site itself count now.
- **Lab speed reads closer to Lighthouse.** The lab load applied the 150 ms and 1.6 Mbps that Lighthouse models in its simulated runs; Lighthouse's own preset for live throttling, which adds latency per request, is 562.5 ms and 1,474.56 Kbps. It now uses that, and counts TBT from first contentful paint to a 5-second quiet window as Lighthouse does, not until half a second after the load event. On the sample report, served from this computer, its LCP went from 1.6 s to 2.4 s, where Lighthouse reads 3.1 s; on the tested site Lighthouse had 3.4 s and a TBT of 1,464 ms where the lab said 1.7 s and 135 ms. Each sample page's lab load takes about 5 seconds longer.
- **A Lighthouse that `npx lighthouse` already fetched is used.** `findLighthouse` also looks in npm's cache (`_npx`), newest version first, so a computer that has run `npx lighthouse` once needs no install. The tested site's audit said "not installed" on a computer that had one there.
- **Staging and app hosts are judged live, whoever builds them.** CRAWL-04 now says a staging or preview host the code or the plans name is judged by what it answers, even when another repository builds it; the tested audit had put indexable `staging.` and `app.` sign-in pages "outside this audit". `deploy-check.mjs --staging` adds that a staging sign-in page with no noindex can still be listed in search.
- **"Going well" never claims speed from the lab load.** report-format.md says `summaryParts.good` names speed only from real-user data or Lighthouse, and its own example no longer says "fast"; owner text never quotes raw values such as `null`.
- **Where a lead came from, and analytics on previews.** LAUNCH-04 asks that a lead or booking carry its source (UTM tags, referrer, click ID) to the CRM, and flags analytics switched on by `NODE_ENV` alone, which Next.js sets to production on preview deploys too.
- **REND-05 allows more than one structured data item.** Its title said "one schema graph per page" while its rule passed a breadcrumb in its own block; it now says, with Google's guidelines, that several items are fine and only contradicting ones fail.
- **PERF-01 checks the code when there's no field data.** With no PageSpeed field data and no Search Console, whether the site measures real-user speed at all (`web-vitals`, the analytics tool's web vitals option, the host's speed product) is still checked; PostHog's `capture_performance: false` counts as none.
- **Clearer steps for your own Google sign-in.** `google.mjs guide` now walks through Google's Personal mode page, made for apps only you use: no app review, no warning screen and no sign-out after 7 days. Each step names the button to click, the three APIs have direct links, and two common errors are explained. `connect` with no sign-in file prints the same steps, and the agent shows them only when the owner says yes to connecting.
- **One line on how to connect Search Console.** When rules wait on Search Console and it isn't connected, Limits says once how to connect it (`node google.mjs guide`) or where to put its export, instead of only "not connected" in each line.
- **`npx seo-supervisor update`.** It asks npm for the newest version and runs that one by its exact number, since a plain `npx` can reuse an old cached copy; when this copy is the newest, or npm can't be reached, it updates what's installed from this copy. People typed `npx update seo-supervisor`, which runs a different npm package called `update`; the README now says so. On 2.0, `npx seo-supervisor@latest` is still the way, as 2.0 has no `update` command.
- **Headless runs documented.** The README says which tools to allow for `claude -p` audits and how to record the outside-checks yes beforehand; the tested run had 17 commands refused.
- **New: a sameAs profile no page links to** (`sameas-not-linked`, low, our own check). The schema named a LinkedIn page that no page linked, so visitors couldn't reach it.
- **New: other sites' services each sample page loads, frames included.** With outside checks on, `renderSample.pages[].thirdParty` lists the hosts each page loaded in Chrome, following frames that run in their own process, such as a booking widget and the payment and bot-check services it brings; a note names them, and TRUST-03 asks that the privacy policy names each. Following those frames is what reveals them: without it, only the widget's own page shows.
- **New: the share image and the logo are read for a creator and an AI label.** The image credits read covered only images on the pages, so the audit had to ask the owner whether `og.png` and the logo were made with AI.
- **New: one share image on every page** (`og-image-shared`, low, our own check), when 5 or more indexable pages all name the same og:image.
- **New: a content site with no feed** (a note, information only): 3 or more article pages and no RSS or Atom feed linked, which Google accepts as a sitemap of the newest posts.
- **New: text contrast** (`low-contrast-text`, low): with outside checks on, sample-page text on a plain background under WCAG 2.2's 4.5:1 (3:1 for large text), leaving out logos, disabled controls and text over pictures. Before, contrast was checked only when Lighthouse ran.
- **New notes on forms, mailboxes and headers.** A note names other sites a form sends what visitors type to, from the forms' addresses and the security policy's `form-action` (a form relay, a CRM), for the privacy policy to name (TRUST-03). Another flags a personal free-mail inbox in the site's own scripts, leaving out authors in bundled licence comments; the address stays masked, as every email in notes is. A third names an `X-Powered-By` header, which tells anyone what the site runs on.
- **CAA with `--check-live`** (information only): a note when neither the host nor its parent names has a CAA record, so any certificate authority may issue for it (RFC 8659). DNSSEC isn't checked, since telling it apart needs a validating resolver.
- **Tags on links posted elsewhere.** LAUNCH-04 adds that links the business posts on its profiles, in email signatures and in outreach need campaign tags too, or those visits arrive as direct: an owner step the crawl can't see.

## 3.0.0 (2026-12-07)

Site moves checked end to end, robots.txt read as Google and Bing read it, the data from Search Console, Google Analytics and Bing put to work, and the AI answer check showing what the engines searched and read. Everything still works with no keys, and nothing leaves the machine by default.

**Google sign-in now uses your own client.** SEO Supervisor no longer ships a shared Google sign-in, since Google's OAuth policy doesn't allow publishing client credentials. Make your own sign-in file once with `node google.mjs guide` (about 10 minutes), then run `node google.mjs connect --client-file <file>`. A sign-in made with 2.0's shared client stops working: connect again this way.

### The report, redesigned for owners

- **A score anyone can read.** The Overview opens with the score on a gauge from red to green, the band and the verdict, and the score fixing the blockers reaches.
- **In plain words.** What's wrong, why it matters and what to do next, in three short sentences the audit writes (`summaryParts`, in report-format.md), or drawn from the findings for an audit without them, then "Fix those 2 and your score jumps to 90" and what's going well.
- **One to-do list.** Every open finding and decision once, worst first, the top 3 as cards. Each says who does it (the agent, you or your host) and the points it gains once the blockers are fixed; the agent's carry their `/seo-fix` line with a copy button. The Markdown keeps Fix first and Needs you.
- **Where the points go.** A bar splits the 100 points into what you have, what the blocker cap holds back and what open findings cost, then a row per area with what it asks in plain words, its top issue and the points it loses.
- **Speed you can see.** The Speed tab shows Core Web Vitals as three readings on Google's good-to-poor bands, and each page's lab test (LCP, CLS and TBT) as numbers rated Good, Needs improvement or Poor.
- **Topic tabs lead with charts.** Search & AI, Speed, Links and Site & content open with number tiles and charts: clicks and how they moved, searches by position and device, the local rank grid, page scores, link strength, Lighthouse scores and more. Every longer section follows as a closed row with a count, and a long paragraph shows two lines with a "more" link.
- **Tabs that read at a glance.** Decisions as question cards with each option and the recommendation; Fixed with a green Verified box; Passing with a progress bar and a tick per rule; Since last audit with what got worse and better up top; the Plan's pages as a table that filters and opens row by row.
- **A complete sample report.** The live demo and the bundled sample now come from a local plumbing and heating business (`examples/local-business-audit.json`) with every data source filled in, so every tab, chart and the local rank grid shows. The README shows its Search & AI, Site & content and Speed tabs.
- **The site's logo in the report.** The header carries the same magnifier-and-score-ring logo as the website.
- **Light by default,** with a dark switch that remembers the choice, cards on a warm page, and Bricolage Grotesque for the numbers.
- **Share it as a PDF.** A Save as PDF button beside the theme switch opens the print dialog. Printing shows every tab and leaves out the links that only work on screen; `render-report.mjs --pdf` still writes the PDF directly.
- **Tabs and Markdown use the same names.** Fixed, Passing, Decisions and Limits, on the page and in the Markdown.
- **Topic summaries as labelled rows.** The at-a-glance lines on Search & AI and Speed read as a label and its numbers.
- **Counts that agree.** The Findings tab says how many are open and how many fixed, so it matches the tab's count; with nothing to fix, the Fixed number says so instead of "Run /seo-fix to start".
- **A question with no options still says what to do.** "Answer in your own words; the agent waits for your answer."
- **When to look again.** Each fixed card says when to check Search Console for the change: two weeks after a live fix, four after a site move, and for a fix not yet live, re-crawl with `--fresh` once it is.
- **AI clicks by week.** With Search Console's AI export and its `Chart.csv`, the "Shown in AI answers" card adds a column per week of the clicks from Google's AI answers.
- **Pages clicked more than usual.** Search & AI lists the pages people click half as often again as your other pages at the same position: titles and snippets worth copying. Our own measure, from Search Console.
- **Slipping in search.** An early warning for searches that were on page one with 5 or more clicks and are now 3 or more places lower, before the clicks are gone (`slippingQueries` in `google.json`, from the rows the new and lost searches already read).
- **Every broken address in one table.** The Links tab gathers what Google still shows, what other sites and your own pages link to, and old addresses whose redirect fails: one row each, with its search clicks, its links from other sites, its answer and the page to send it to.
- **A checklist for links from other sites.** "N of M checks met", from the link data you connected: links reaching beyond the home page, no single site giving most of them, known links still there, and any linked page that no longer loads or drop since the last import. Our own check; it never calls a link toxic or asks you to disavow one.
- **You beside a rival.** `compare.mjs` puts your crawl beside one rival's (crawled with `--polite`, with your yes) on numbers both measured the same way, as a table on the Site tab.
- **A one-page summary for a potential client.** `prospect.mjs --prepared-by "<name>"` writes the score, the verdict and the first five fixes on one page, with your name and contact.
- **The Markdown has the plain-words card too.** "In plain words" (what's wrong, why it matters, what to do next, what's going well) now opens the Markdown as it opens the page.
- **A Lighthouse you already have is used.** The installer and the crawler look for one on PATH, in `LIGHTHOUSE_PATH` or in the project's own `node_modules` before offering the 170 MB download. Chrome's built-in Lighthouse tab can't be run from a script, so it doesn't count.
- **A words-only last pass.** The agent cleans the text it wrote before rendering (cut what plants a question, repeats a label or rules out a worry nobody raised), and `copy-check.mjs` proves the pass changed only words: no id, count, evidence or number moves.
- **Fixes name the thing.** A fix or next step names what to change (the title text, the section, the file), never just "improve" or "review"; a test keeps every check's fix that way.
- **Google's "too many requests" is retried twice,** waiting 2 then 4 seconds or as long as Google asks, before it becomes a note.
- **Chrome works as root and in containers everywhere.** The share-image maker (`og-card.mjs`) now adds the same flags the render step does, so it starts in Docker and on Linux servers run as root. Chrome's temporary profiles are deleted with retries, so none is left in the temp folder when Chrome's helpers are still writing to it.
- **CI on your machine.** `npm run ci:docker` runs the CI jobs in Docker, on Linux with GitHub's 2 CPUs and 7 GB, before a push.
- **Every rule is judged.** An audit no longer ends with rules left out. `rules-digest.mjs --audit --split 4` writes the rules the audit has no result for as group files, a new `seo-rule-judge` helper judges each group in its own context (several at once), and `merge-judged.mjs` merges their results, refusing anything without proof, until every rule is passed, a finding or not checked with a reason. The crawl and the rule text stay out of the main conversation.
- **Capped crawls reach every kind of page.** Sitemap pages are queued one from each sitemap file in turn, so a crawl stopped by `--max` or `--polite` still checks each template, not just the first sitemap's.
- **The receipt names regressions.** With a diff, it adds "Since last audit: N regressions, M improvements." A malformed diff list no longer stops the page.

### New checks

- **Error pages shown to visitors** (`error-page-shown`, high): a live page that answers 200 with a PHP warning, a Python traceback, a database error or a framework's error page in its text. Code samples in `pre` and `code` don't count.
- **Maintenance answered the wrong way:** a "back soon" page sent with 200 (`maintenance-page`), and a 503 with no Retry-After (`maintenance-no-retry`), against Google's advice for pausing a site.
- **Redirects whose target says otherwise:** to a page whose canonical names the old URL (`redirect-canonical-loop`), or to a noindex page (`redirect-to-noindex`).
- **Zoom blocked on phones** (`zoom-blocked`): `user-scalable=no` or a `maximum-scale` under 2, on every page, not just those Lighthouse samples.
- **og:type the Open Graph protocol doesn't define** (`og-type-unknown`, low).
- **Admin, staging or draft pages in the sitemap** (`sitemap-private-path`): they answer 200 and the sitemap asks search engines to index them. One made-up address is asked first, so a site that answers 200 to anything isn't flagged.
- **Content the site's own security policy blocks** (`csp-blocks`): analytics, embeds or images that the Content-Security-Policy stops in Chrome, by directive and host.
- **Keys in source maps.** The leaked-key scan also reads a script's source map on the same site.
- **Product schema only JavaScript adds** now carries Google's warning that it makes Shopping crawls less frequent and less reliable.
- **Rechecks that skip the cache.** `seo-crawl.mjs --fresh` asks caches for a fresh copy and names the pages a cache answered anyway (an Age header, or cf-cache-status or x-cache saying HIT). The "check the fix yourself" commands ask for a fresh copy too, and print those headers.
- **Why a crawl read nothing.** When no page could be read, the first note says why: no answer, a 401 or 403, a bot challenge, a 429 or a non-HTML start page, each with what to do.

### Audit any site from its address

- **Live site only.** An audit of a site whose code isn't in the folder, or of someone else's site, runs on the live pages alone. The report says "Live site only" and lists the rules that need the code as not checked, instead of leaving them out silently. When the address is the project's own site and its code is here, the agent asks once which you want.
- **A polite crawler for sites you don't own.** `seo-crawl.mjs --polite` obeys the site's robots.txt (and keeps out when it can't be read, as RFC 9309 asks), stops at 200 pages, asks 2 at a time, waits out Crawl-delay, backs off further after each refusal and gives up after five in a row.
- **A fix kit instead of code edits.** `fix-kit.mjs` turns such an audit into files to paste into the website builder: the pages whose titles and descriptions need work, the redirects to set, the findings and pages as spreadsheets, and the steps for WordPress (with Yoast SEO or Rank Math), Shopify, Wix, Squarespace or Webflow, each with its sources. The builder is recognised from the site's own tags, as a guess the owner confirms.
- **Spreadsheets of the findings and pages.** `render-report.mjs --csv <folder>` writes `findings.csv` and `pages.csv`, readable by Excel, with page text a spreadsheet would run as a formula kept as text.
- **robots.txt matching that can't hang.** Wildcard rules are matched in linear time; a hostile rule like `/a*a*a*…b` could stall the old matcher on a long address.
- **Check one topic.** "Just check my schema", or `/seo-audit schema`: local, hreflang, AI search, speed, links, content, metadata, indexing, URLs, trust and shop work the same way. `rules-digest.mjs --topic` gives the agent that area's rules alone, and the report keeps only them, with a score labelled as the area's, not the site's. It writes to `seo-audit/topic/`, so the full audit stays as it was.
- **Shopify rate limits.** When a Shopify store answers 429, the crawl points to its crawler signature, which `--header-file` already sends.

### Safer keys, truer findings

- **Saved keys stay out of the chat.** The guard now refuses the agent's own reads of the saved logins and keys (`~/.seo-supervisor`, or `SEO_SUPERVISOR_HOME`): a shell command that prints, copies or searches them, and in Claude Code a Read or Grep there. The add-ons in its `tools` folder stay readable, and the scripts read the keys for you.
- **Clicks from Google's AI answers.** `gsc-import.mjs --ai-google` reads the clicks Search Console's Generative AI report has had since 1 Dec 2026, and the daily trend from the download's `Chart.csv`. The connections line and the "Shown in AI answers" card show them.
- **Every Google crawler named in your logs.** `log-scan.mjs` now tells apart GoogleOther, Storebot-Google, Google-InspectionTool, AdsBot-Google, Mediapartners-Google, FeedFetcher-Google, APIs-Google, Chrome-Lighthouse and the other crawlers and fetchers on Google's crawler pages (23 Nov 2026), each checked against its own IP list, plus Baiduspider, Naver's Yeti and SeznamBot.
- **Other search engines kept out.** When robots.txt shuts YandexBot, Baiduspider, Yeti, SeznamBot, DuckDuckBot or PetalBot out of the whole site while Google may crawl, the crawl says so: fine unless the site aims at their markets.
- **Sitemaps shared across a site's hosts.** `sitemap-origin` no longer flags another host of the same site (say `blog.example.com` in `www.example.com`'s sitemap) when that host's robots.txt names the sitemap, as the sitemaps protocol allows.
- **No false orphans.** When pages answered 429 or a bot challenge, their links weren't read, so the orphan check is listed as not checked instead of naming pages that may well be linked.
- **Google's new names.** "Preferred sources" is now Favorites (Dec 2026), and the AI rules cite Google's AI optimization guide, which replaced the "AI features and your website" page on 2 Dec 2026.
- **Tests clean up after themselves.** Each test run left about 700 folders in the system's temp folder; they're now removed when the run ends.

### Site moves

- **Old URLs sent to the home page.** `--urls` flags each old URL that redirects to the home page (`old-url-to-home`, URL-07), and a page taking the redirects of 5 or more old URLs (`old-urls-same-target`, our own line).
- **Redirect maps.** `--urls` reads old,new pairs and flags an old URL that still answers itself (`old-url-not-redirected`) or lands on the wrong page (`redirect-wrong-target`). A new page that lost its old page's title, H1, structured data or indexing, compared with an earlier crawl, is `moved-page-lost` (URL-07).
- **Domain moves.** `seo-crawl.mjs --old-origin <old domain>` asks the old domain itself: each old path must 301 to its new URL or the same path on the new domain.
- **The old site's URL list.** `old-urls.mjs` builds the `--urls` list from Search Console's pages for 16 months, sorted by clicks, from the old sitemaps (it exits 1 and names any sitemap file that didn't load), or from a Pages export.
- **Staging after launch.** `deploy-check.mjs --staging <url>` warns while the staging copy can still be indexed, including when only robots.txt blocks it (CRAWL-04).
- **Search traffic to dead pages.** `google.mjs fetch` and `gsc-import.mjs --crawl` flag pages with search clicks that now answer 404, 410 or 5xx (`search-page-dead`, URL-07), or that the crawl never reached (`search-page-unreached`, LINK-02; a note when the crawl was capped).
- **Old domain still named after a move.** With `--old-origin`, pages that still link to the old domain, or name it in hreflang, og:url or structured data, are `old-domain-named` (URL-07, medium).
- **Every form of the old domain.** `--old-origin` also asks each old path on the old domain's http:// and www or bare host, and notes a form that doesn't answer instead of calling it broken.
- **Suggested redirect targets.** Dead or unmapped old URLs (`redirect-broken`, `old-url-not-redirected`, `search-page-dead`, `linked-page-broken`) name a suggested new URL by the words in its address and title, our own guess. `old-urls.mjs --suggest` pre-fills the list's new column with `suggested: <URL>` for the owner to confirm.
- **Embedded files in moves.** The crawl lists the site's own images, PDFs, videos, stylesheets and scripts; `seo-diff.mjs` reports the ones gone, and `old-urls.mjs --crawl` adds an old crawl's pages and files to the old-URL list.
- **More old-URL sources.** `old-urls.mjs --ga4 <property id>` adds GA4's landing pages from every channel with their sessions; `--common-crawl` reads Common Crawl's index as a last resort, only when nothing else found old URLs, and only on the owner's yes.
- **Analytics after a move (information only).** Notes for pages with no Google tag among tagged ones, pages set up with other GA4 or Tag Manager IDs, and moved pages that lost their old page's tag.
- **Redirect rules tested.** `seo-crawl.mjs --redirect-rules` reads `vercel.json`, `netlify.toml` or a `_redirects` file (Netlify, Cloudflare Pages), and `--next-manifest` now keeps each destination. Each fixed-path rule must 301 or 308 in one hop to its own target, and a rule pointing at another rule's source is a chain. On a local dev server that doesn't run the host's rules, it's a note.
- **The old site's own redirects in the old-URL list.** `old-urls.mjs --crawl <old seo-crawl.json>` adds the addresses that redirected on the old site and WordPress's `/?p=N` shortlinks, each with where the old site sent it in the new column.
- **Meta refresh read as Google reads it.** An old URL that answers with an instant meta refresh counts as a permanent redirect to its target, and a delayed one as a temporary redirect. The `meta-refresh` finding names the delay.

### Crawling and indexing

- **hreflang from the real head.** hreflang tags after the point where Google ends the head (a tracking pixel, a stray `<img>`) no longer count in the hreflang checks; they're still flagged as late.
- **HSTS preload panel.** It's information only and says hstspreload.org doesn't recommend preloading, instead of listing what the header "still needs".
- **noindex hidden by robots.txt.** `noindex-blocked` flags a noindex page that the robots.txt group Googlebot obeys won't let it crawl, so Google never sees the noindex (CRAWL-02).
- **Canonical targets.** `canonical-bad-target` also flags a canonical that points at a noindex page or one Googlebot's robots.txt group blocks (URL-04).
- **robots.txt lint.** Line by line: fields crawlers skip (misspelt, unknown, no colon), rules before any `User-agent`, a file over Google's 500 KiB limit, a `Sitemap:` without a full URL, and `Noindex:` lines Google stopped reading in 2019 (MAP-05, MAP-01, CRAWL-02).
- **Passed unavailable_after.** `unavailable-after-past` flags a page whose `unavailable_after` date, in RFC 822, RFC 850 or ISO 8601 form, has passed (CRAWL-02).
- **Snippet limits.** A `max-snippet` under 50 characters (which also limits AI Overviews and AI Mode), `data-nosnippet` over most of the main text, and `data-nosnippet` on elements Google ignores it on (AI-01).
- **Googlebot's robots.txt rules, as Google reads them.** Everything judged for Googlebot reads robots.txt the way Google's own parser does: a few common misspellings (`Disalow`), a missing colon and field names read by their first letters. So `Disalow: /` now counts as blocking Googlebot. Other crawlers are still read by the RFC 9309 standard, and `robots-line-ignored` still lists those lines (MAP-05, CRAWL-01).
- **Sitemap URLs blocked by robots.txt.** `sitemap-url-disallowed` matches a URL's path and query, as Google does, so `Disallow: /*?print` covers `/list/?print=1` (CRAWL-01).
- **Pages robots.txt blocks for Googlebot are judged as blocked.** They're left out of the content checks (titles, text, canonicals, duplicates), and a note counts them. A staging copy that blocks everything is still checked page by page.
- **Blocked pages still in Google.** With Search Console and `--crawl`, pages with clicks or impressions that robots.txt blocks for Googlebot are `search-page-blocked` (CRAWL-01, high). The crawl notes blocked pages the site links to without a noindex, and every robots.txt fix now ends with Search Console's Request a recrawl.
- **`robots-blocks-assets` tests the real files.** The stylesheets, scripts and images the pages load are tested against robots.txt: CSS and JS for Googlebot, images for Googlebot-Image's own group or `*`, never Googlebot's.
- **The CDN's robots.txt too.** With `--outside`, files on the site's other hosts (a CDN, an `images.` subdomain) are tested against those hosts' own robots.txt, for up to 10 hosts.
- **hreflang to a blocked page.** `hreflang-target-blocked` (META-08, low, inferred) flags an hreflang link to a language version robots.txt blocks for Googlebot.
- **Bing parity.** Bingbot's own group, else `*`, decides Bing's access. `robots-blocks-bing` (CRAWL-01, high) fires when it keeps Bing out of the whole site, `bing-noindex` (CRAWL-02, medium) flags a noindex only Bing gets, and `noindex-blocked` now checks Bingbot's group too.
- **Crawl-delay for Bing.** `bing-crawl-delay` (CRAWL-12, medium) flags a Crawl-delay that lets Bingbot fetch fewer URLs a day than the site has (10 s is about 8,640). A smaller site gets a note.
- **Non-English robots.txt paths.** Rules and URLs are compared percent-encoded, so `Disallow: /über/` covers `/%C3%BCber/` in every robots.txt check.
- **Content-Signal docs.** A `Content-Signals:` line is told the field is singular, and MAP-06 lists every Content-Signal check.
- **One canonical for the whole site.** `canonical-one-url-sitewide` (URL-04, blocker) flags a site where 3 or more pages, and at least 80% of the others (our own line), name one other URL as their canonical, often the home page. It replaces a `canonical-not-self` on each page.
- **Pagination (URL-08).** The crawler follows page-number links (`?page=`, `?pg=`, `?paged=`, `/page/N/`) without `--include-query`. It flags page 2 or later that names page 1 as its canonical (medium) or is noindex (low, in place of `noindex-review`). Later pages are no longer title or description copies, and a page number in a canonical isn't a `canonical-query`.
- **Paging that needs a click.** `pagination-no-link` (URL-08, medium) flags a list page with no `<a href>` to its next page: the one its `rel="next"` names, or the next page the crawl found, or with neither a "Load more" control.
- **Canonical chains.** `canonical-chain` (URL-04, low) flags a canonical that points at a page whose own canonical names a third URL.
- **Links to non-canonical pages.** `link-to-noncanonical` (URL-04, low) flags internal links to a page whose canonical names another page. Filter, sort and later list pages are left out.
- **Fragments in canonicals.** `canonical-fragment` (URL-04, low) flags a canonical with a `#` part, which Google says it generally doesn't support.
- **Action links.** The crawler never opens links that look like actions (log out, delete or remove, add to cart, one-time tokens), so a crawl with `--header-file` keeps its login; a note counts them.
- **Rate limits aren't broken pages.** Pages the crawl was still rate-limited on (429, or 503 with Retry-After) are a note, not a server error, broken link, bad sitemap URL, broken old URL or dead Search Console page.
- **Capped crawls.** A crawl stopped at `--max` lists the orphan check (LINK-02) as not checked instead of flagging pages the unread ones may link to.
- **A start address that redirects.** A `--url` that redirects to www, https or another address of the same site is crawled from where it lands, with a note; one that redirects to another site gets a note.
- **Links the crawl doesn't read.** Links to the site's own files, `?query` pages and pages past `--max` are asked for their status (HEAD, then a one-byte Range GET, up to 500), so their broken links are found too.
- **Empty pages.** New `empty-page` (high): a page that answers 200 with an empty body, which Google treats as a soft 404.
- **Sitemap edge cases.** Sitemaps with prefixed tags (`<ns0:urlset>`) are read; `sitemap-lastmod-same` skips news entries and year- or month-only dates; a sitemap answering 401 or 403 is "not checked", not missing.
- **Lapsed domains.** A link to another site whose host name no longer exists counts as `outbound-broken`.
- **One path, both ways.** `robots-allow-disallow` flags a robots.txt group with an `Allow` and a `Disallow` line for the same path, which Google settles with the Allow.
- **Pages only a script reaches.** `href-hash` counts only navigation done by script (an onclick naming an address, routerLink, data-href, a `javascript:` link naming one), no longer toggles and jump targets, and `script-only-link` (medium) names the on-site pages no `<a href>` reaches.
- **One-page crawls.** A crawl that reached only its start page, with no sitemap listing others, says every result is about that page.
- **Sign-in redirects.** A link that lands on a sign-in page, such as an account link, isn't `link-to-redirect`.
- **Files and favicons.** `own-file-broken` also covers an image or stylesheet answering 200 with an HTML page, and `favicon-blocked` (medium) flags an icon robots.txt keeps from Googlebot-Image.
- **Moved deep links elsewhere.** With `--outbound-links`, `outbound-to-home` lists links to another site's page that now redirects to that site's home page.
- **Dates that move alone.** `seo-diff.mjs` lists a page whose sitemap lastmod moved since the last crawl while its title, description, H1, main text and schema types didn't change.

### Fetching, bots and servers

- **Bot challenges without a telltale header.** The crawl also recognises a Cloudflare challenge whose `cf-mitigated` header was dropped, Imunify360's splash page and SiteGround's captcha (its `/.well-known/sgcaptcha/` redirect or `SG-Captcha` header). It leaves them out of the audit instead of reporting false broken links, duplicate titles and thin pages, and the note names who sent the challenge.
- **AI crawler block pages sent with a 200.** `--ai-bot-probe` also reports, under `ai-bot-refused`, a page that gives an AI search crawler another title and under half a visitor's words (our own cut-off, as for Googlebot).
- **Redirects by browser language.** On sites with hreflang, up to 3 language versions are asked again in two of their own languages. A page that lands elsewhere or answers in another language is `lang-redirect` (META-08, medium). x-default pages may redirect, as Google allows.
- **Compression and cache validators.** On a staging or live server, HTML of 10 KB or more sent uncompressed is `html-uncompressed` (PERF-06, low), and HTML with neither ETag nor Last-Modified is `html-no-validators` (CRAWL-12, low). Local builds aren't judged.
- **Late charset.** A `<meta charset>` that ends after the first 1,024 bytes is `charset-late` (REND-09, medium) when the server's header names no charset, and `charset-late-has-header` (low) when it does.
- **Redirect loops.** A URL whose redirects loop, or run past the 10 hops Google follows, is `redirect-loop` (high), with its hops listed, instead of a server error and a redirect chain.
- **head-tags-late names the culprit.** The evidence quotes the element that ended Google's head early, cut to 80 characters.
- **Stray text ends the head.** A PHP notice, a stray character or a byte order mark in or before `<head>` ends it, as the HTML parser does. This is inferred from the HTML standard and labelled so.
- **304 check.** On a staging or live server, one conditional request shows whether the server answers 304 (`html-no-304`). `html-no-validators` explains Cloudflare's dropped ETags.
- **security.txt contents.** `security-txt-invalid` checks Contact, Expires, text/plain and https against RFC 9116. A file only at the legacy /security.txt is named, and a 403 or 5xx answer is not checked rather than missing.
- **Share image format and absolute URLs.** SVG and AVIF og:images, which X doesn't show (`og-image-format`), and relative og:image or og:url (`og-not-absolute`).
- **More bot walls.** Cloudflare's Error 1020 and Vercel's firewall deny and Security Checkpoint are noted as not checked, never as broken pages.
- **Host variants.** The www or bare host answering with an error instead of redirecting (`host-error`), and a deeper http:// page that skips the https redirect.
- **Shopify secrets.** `secret-key-exposed` also catches Shopify custom-app tokens (`shpca_`) and app secrets (`shpss_`).
- **Link preview crawlers and PetalBot.** `share-crawler-blocked` covers X's Twitterbot and LinkedIn's LinkedInBot beside Meta's crawler, and the bot table knows PetalBot (Petal Search, Huawei Assistant and AI Search).
- **Preview links.** A plain link to another project's real site on `vercel.app`, `netlify.app` or `pages.dev` is no longer a `preview-address`; a link counts when it's a tunnel, carries the site's own name or has a preview build's shape.
- **Chrome stays on the machine.** Chrome's secure DNS is off in the throwaway profile, so on a machine using Google Public DNS it no longer looks names up through dns.google.
- **Incomplete certificate chains.** A server that doesn't send its intermediate certificate is `cert-chain-incomplete` (high), not an untrusted-certificate blocker: browsers usually fill the gap, other clients don't.

### Content

- **More secret keys.** `secret-key-exposed` also catches OpenAI, Anthropic, SendGrid, npm, Shopify and Supabase secret and service-role keys, and database addresses with a password. Keys made for browsers (Supabase publishable and anon, Firebase, Stripe publishable) still aren't flagged (TRUST-01).
- **Hidden instructions for AI tools.** `hidden-ai-instructions` flags text addressed to AI tools in HTML comments, hidden elements and data attributes, such as "ignore previous instructions" or chat turn markers, as a possible spam issue (CONTENT-11).
- **More placeholders.** `placeholder-contact` (example.com addresses, 555-01xx numbers, "123 Main St"), `placeholder-image` (placeholder image services) and `unrendered-markup` (Markdown or shortcodes shown as text). Code samples and forms are skipped (CONTENT-09).
- **Dev leftovers.** `dev-address` flags links, images, scripts, forms and share images that point at localhost, private addresses, .local-style names or files on disk. A local crawl lists other local servers in a note instead (CRAWL-07).
- **Affiliate and tracking links.** `affiliate-link-followed` flags affiliate links without rel="sponsored" or "nofollow" (CONTENT-11), and `internal-link-utm` flags links to the site's own pages that carry utm_ tags (CRAWL-10).
- **Dates that disagree.** `date-mismatch`, `date-future` and `date-schema-only` (CONTENT-12) compare an article's shown and structured dates, and `sitemap-lastmod-behind` (MAP-04) flags a dateModified newer than the sitemap's lastmod.
- **NAP drift.** `nap-differs` flags a page whose business phone, tel: links or street address differ from the rest of the site. Sites with several locations are skipped (LOCAL-05).
- **Script and template leftovers.** `placeholder-text` also flags `[object Object]`, `{{ x | filter }}`, `{% %}`, `<% %>`, `${…}`, FIXME and `$NaN`, plus `undefined`, `null` or `NaN` as a whole title part, description or H1. It reads the title, description and H1, and leaves code samples and forms out.
- **Broken encoding.** `placeholder-text` flags mojibake (`â€™`, `Ã©`, `Â©`) and entities encoded twice (`&amp;nbsp;` shown as `&nbsp;`).
- **More unrendered markup.** `unrendered-markup` also flags Markdown `## ` headings, ``` fences and escaped HTML (`<p>…</p>`, `<a href="…">`) shown as text. A tag named in a sentence doesn't count.
- **Sample contact details.** `placeholder-contact` also flags a theme's sample social links (a network's home page, `facebook.com/yourpage`, `@yourhandle`) and UK drama numbers 07700 900000–900999. `placeholder-text` flags a stock "Your Company Name".
- **Preview and staging links.** New `preview-address` (CRAWL-07, medium): links or files on vercel.app, netlify.app, pages.dev, ngrok, or the site's own `staging.` or `dev.` subdomain.
- **WordPress starter content.** New `wordpress-starter-content` (CONTENT-09, medium): the "Hello world!" post, "Sample Page" and the "Just another WordPress site" tagline.
- **Soft 404 pages.** `soft-404-page` reads every part of the title ("Acme | Page not found") and flags a Next.js error page (`<html id="__next_error__">`) that answers 200.
- **Empty H1s.** An empty `<h1>` no longer counts as the page's H1: `h1-missing` names it, and it isn't a second H1.
- **Every Ofcom drama range.** `placeholder-contact` also flags a UK number from the ranges Ofcom keeps for TV and radio drama in 16 area codes (0113 496 0xxx, 020 7946 0xxx and the rest), and the 01632, freephone, premium-rate and UK-wide blocks, not only the mobile one.
- **Fewer false near-duplicates.** Text on at least 80% of pages (a FAQ, reviews or a call to action inside `<main>`) is left out before pages are compared, unless that leaves a page under 50 words of its own, so a site's shared blocks no longer make unrelated pages look alike. Found crawling real sites.
- **Templated descriptions.** A shared last sentence makes descriptions `templated-desc` only when it's at least a third of the description, so a closing phone number doesn't.

### Structured data

- **Ratings out of range.** Flag a rating whose value is outside its scale (bestRating 5 and worstRating 1 when left out), in the crawl and in schema-check.
- **Site identity.** Flag the site's Organization or WebSite without an `@id`, an `@id` reference no crawled page describes, and one `@id` with a different phone, logo, sameAs list or type.
- **Phone and desktop parity.** Compare the phone and desktop renders' robots tag and canonical (high), and their title, description, structured data types, internal links and image alt text (medium).
- **Layout shifts and LCP delays.** Name the elements that moved most in the lab load's worst burst of layout shifts, and point at every LCP delay part over 10% of LCP, not just the biggest part.
- **Products without Product markup.** The crawler flags a page whose Open Graph tags say it's a product (`og:type` product, `product:price:amount` or `og:price:amount`) but that has no Product structured data, since Google builds product results from structured data (SHOP-05).
- **Product markup on list pages.** Three or more separate Product items on one page are flagged as a possible category or list page; ItemList carousels and ProductGroup variants aren't counted (SHOP-05).
- **Template gaps.** A page missing the main schema type or the author byline that most pages of its URL pattern carry ("40 of 45 pages in /products/*/ carry Product") is flagged, as our own heuristic (SCHEMA-03, CONTENT-07).
- **Site name markup.** The home page's WebSite schema must give `name` and a `url` that is the domain's or subdomain's home page, as Google's site names need (SCHEMA-02).
- **Article authors.** An article author given as plain text, a Thing or an untyped item is flagged in the crawl and in `schema-check.mjs`; Google wants a Person or an Organization (SCHEMA-01).
- **Watch pages.** A page whose main content is one video, with none of VideoObject, a video sitemap entry or `og:video`, is flagged (MEDIA-05).
- **`<picture>` fallbacks.** A `<picture>` with no `<img>` that has a `src` is flagged, as Google's image guide asks for one (MEDIA-01).
- **Breadcrumbs.** BreadcrumbList names the page doesn't show are flagged (URL-05), and a missing BreadcrumbList is now low, since Google shows breadcrumbs only in desktop results (SCHEMA-07).
- **News sitemaps.** A news sitemap that gives `<news:name>` more than one way is flagged, as it must match the name on Google News exactly (MAP-01).
- **Large PDFs.** The site's own linked PDFs over the 64 MB Googlebot reads are flagged, from a HEAD request, with no download (REND-08).
- **sameAs profiles.** With `--outbound-links`, the schema's sameAs profiles are checked too: a 404 or 410 is a profile that looks gone, and a refusal is a note (SCHEMA-02).
- **One site name.** `site-name-differs` flags a home page whose og:site_name isn't the WebSite markup's name or an alternateName.

### Rendering and speed

- **The LCP element from the crawler's own Chrome load.** On sample pages PageSpeed and Lighthouse didn't load, Chrome's lab load names the LCP element and decides `lazy-lcp`, `hero-no-fetchpriority` and `lcp-not-discoverable`; discovery is judged against the server HTML.
- **Text JavaScript removes.** `render-removes-text` (REND-06) flags a rendered page with under half its server HTML's words.
- **# addresses.** `hash-routing` (REND-06) flags views routed after `#/` or `#!`, page numbers after a `#`, and the retired `<meta name="fragment">`.
- **Samples by URL template.** Speed, render and Googlebot samples take one page per URL template, biggest first; the Googlebot test looks first at pages new since the last audit or missing from the sitemap.
- **Hidden text.** `hidden-text` (CONTENT-11, a possible issue) flags text styled out of sight the ways Google's spam policies name; screen-reader text no longer counts as hidden.
- **JavaScript redirects.** `js-redirect` (CRAWL-08) flags a page whose script sends the browser elsewhere, and that page isn't compared as the page it left.
- **Pages hidden for A/B tests.** `anti-flicker-hide` flags snippets that hide the whole page; `anti-flicker-optimize` flags a leftover Google Optimize snippet.
- **Font preloads.** `font-preload-no-crossorigin` flags a font preload the browser may not use.
- **Reserved space.** `img-dimensions` accepts an inline `aspect-ratio` (and aspect classes, as a labelled guess); `embed-dimensions` flags iframes, videos and embeds with no space kept.
- **Fewer false alarms.** A noindex page drawn by JavaScript (an app behind a login) isn't `client-rendered`, and an image with an `absolute` or `fixed` utility class counts as sized, like an inline absolute one.

### Languages, URLs and links

- **hreflang versions aren't duplicates.** Pages joined by hreflang are no longer flagged as near-duplicates or as sharing a title or description. An untranslated version is still `untranslated-copy`.
- **Full hreflang addresses.** `hreflang-relative` (medium) flags hreflang links written as a path or without `https://`, which Google says must be fully qualified.
- **Language by URL parameter.** `lang-parameter` (low) flags a site whose own links switch language with `?lang=`, `?hl=`, `?locale=` or `?loc=`, which Google calls "Not recommended".
- **One code, two URLs.** `hreflang-code-twice` (low, our own rule) flags an hreflang list that gives one language code two different addresses.
- **Internal nofollow.** `internal-nofollow` (low) and `nofollow-only-links` (medium) flag nofollow links to the site's own pages. Orphan, menu-only and click-depth checks no longer count them. Filter and sort links are left out.
- **Link address hygiene.** New low checks for internal links that repeat a folder name (`/blog/blog/`), carry a session ID (masked in the report), or use another letter case or an `index.html` form of a page.
- **Camera file names.** `img-camera-name` (low) flags images still named `IMG_4032.jpg` or `DSC0042.jpg`.

### Search Console, Analytics and Bing

- **Searches that stopped.** `google.mjs fetch` lists the searches that showed the site in the period before and have none now (`lostQueries`), next to the new searches.
- **Rich results in Google Search.** `google.mjs fetch` reads Search Console's search appearance (review snippets, videos and the like), with each type's top pages.
- **Pages Google didn't show.** With a crawl, `google.mjs fetch` lists the sitemap pages open to indexing that had no impressions in the period, with their internal links in. Information only, never pages to delete.
- **Index reasons checked against the live site.** URL Inspection starts with the pages that lost clicks, and each page Google left out is labelled fix, check or expected with one sentence why. Only the pages to fix are findings (CRAWL-02).
- **Google updates and your clicks.** `google-updates.mjs --site` compares whole weeks after each update with the weeks before it, beside the site's normal movement, and names the folders, pages and searches that lost or gained most. It says "too early" until a full week after the update ends.
- **When the drop started.** `google.mjs fetch` dates a lasting drop in daily Search clicks and lists Google's updates, data anomalies and crawls within 3 days of it, as timing, not cause.
- **Change check.** `change-check.mjs` leaves out the 7 days after the change (`--gap`), compares with similar pages in the same section first, lists each changed page's numbers, notes any Google update in the dates compared, and can check one search (`--query`).
- **Fix first by real outcomes.** `google.mjs fetch` reads GA4 key events per organic landing page. Within each severity, Fix first, Needs you and each finding's pages go by key events, then Search Console clicks, so a site-wide blocker still comes first.
- **One fix, many pages.** The crawler groups each finding's pages by URL pattern and shared detail, and the finding card says, for example, "`/blog/*/` 412 pages. One fix where these pages are built may fix them all" (SEO Supervisor's own grouping).
- **Brand split for every site.** When Search Console gives no brand label, the brand split uses your brand names (`--brand`, the crawl's `--brand` and the site's name), labelled as our own split and compared with the period before.
- **Bing's own view.** Pages in Bing's index over 6 months, the sitemaps Bing knows with its status, and when Bing last crawled the home page and the top Bing pages. A note says when Bing knows no sitemap.
- **Searched on your site.** Keyword ideas list what visitors typed into the site's own search box, from GA4 site search, with the page already about each.
- **AI assistants GA4 misses.** Visits from AI assistants that GA4 files under Referral or other channels are counted by source, without counting the AI Assistant channel twice.
- **Google vs Bing, and how real visits arrive.** A list of pages and searches one engine sends clicks to and the other doesn't show, and CrUX's share of page views served from the back/forward cache or prerendered.
- **Where clicks changed.** Compare Google Search clicks by device, country and search type with the period before, in a "Where search clicks changed" panel.
- **Canonicals Google ignores.** Flag a crawled page whose canonical names another URL but that Search Console still shows under its own URL, with 50 or more impressions (`canonical-ignored`, URL-04).
- **noindex pages with clicks.** Ask for a decision on a noindex page that still gets clicks from Google Search, with its clicks (`search-page-noindex`, CRAWL-02).
- **Competing pages.** Competing pages (INTENT-02) leave out brand searches (`gsc-import.mjs --brand`), hreflang language versions, double listings in the top 2 and pages at position 20 or worse.
- **Unreached pages.** `search-page-unreached` also counts pages with impressions but no clicks. Its fix no longer says to link every page: an unknown one may be injected, so it points to a `site:` search and URL Inspection.
- **Filter pages in Google.** Flag site search, sort and filter URLs that show in Google Search (`filter-url-in-search`, CRAWL-10).
- **Google Analytics data quality.** `google.mjs fetch` notes when Google Analytics applied its privacy thresholds, sampled a report, cut it short or folded rare rows into "(other)", and names the reports affected.
- **No key events.** When the GA4 property marks no key events, `google.mjs fetch` says so in a note and the report adds a line saying where to mark them. They count only from the day they're marked.
- **Search clicks with no Analytics visits.** Pages with 10 or more Search Console clicks (our own line) that Google Analytics records no organic sessions landing on are listed in a note and a Search & AI panel, with PDFs and other files left out. The tag may be missing; turned-down cookies and Search Console counting the canonical URL also leave gaps. Information only.
- **Bing daily clicks and impressions.** Bing's own view shows Bing's clicks and impressions for the period from every Bing vertical, with the last 28 days against the 28 before.
- **Why a page dropped.** Each of the biggest drops says why: gone from the results, a fall of 3 or more places, fewer impressions, or the same impressions clicked less.
- **Google's other canonical, in context.** `gsc-canonical-differs` gives Google's last crawl date, and says when Google's choice already redirects to the declared canonical on the live site.
- **An early warning.** `search-pages-fell` (high) flags 40% fewer pages with impressions than the week before, from 50 or more: often the first sign of a site-wide noindex or block.

### AI search

- **AI answers that name you without a link.** `ai-answers.mjs --brand` counts the answers that name the brand without citing the site, and lists the other sites the answers cite most. Counts only, no score.
- **A likely range and a trend for the AI answer check.** Each count comes with a 90% likely range. A later run of the same questions says likely up, likely down or inconclusive, and says "too few questions" under 5 (our own cut-off).
- **Questions from Search Console.** `ai-answers.mjs --from-ideas` adds Search Console's question searches to the questions file without changing the owner's lines, and always shows them in a dry run first.
- **The page to answer each missed question.** With `--crawl`, each question whose answers never cite the site gets the crawled page that has its words, or "none".
- **Possible wrong facts.** `ai-answers.mjs --claims` flags answer sentences that name the brand but give a different price, number or year from the profile's confirmed claims, worded as possible.
- **AI answer check: what the engines searched and read.** `ai-answers.mjs` keeps the searches each engine ran per question, and for ChatGPT's model the site's pages its searches read, read but didn't cite, and the questions whose answers never read a page of the site. Shown in the CLI and the report.
- **Bing's data-nosnippet.** The data-nosnippet findings and AI-01 say that Bing honours it on any element and keeps the text out of its AI summaries and Copilot.
- **AI crawler facts.** The AI panel warns when the shared training opt-out with no Google-Extended group would drop the site from Gemini Apps' answers, and that Cloudflare's Block for Training also stops Googlebot, Bingbot and Applebot. The rules and fixes add OpenAI's navigational links and the ~24 hours robots.txt changes take at OpenAI and Perplexity, Bing's Copilot and prompt-injection guidelines (as reported), web.dev's agent-friendly sites guide, Clarity's Citations dashboard and Brave's submit-URL form.
- **Bot table.** YouBot is listed; a robots.txt that blocks Meta's link-preview crawler (`share-crawler-blocked`) or names only Anthropic's old bot names (`anthropic-old-names`) is flagged; and `--ai-bot-probe` lists ChatGPT-User and Claude-User refusals as information.
- **llms.txt.** Links that are broken, redirect or are noindex are flagged (`llms-txt-links`), and a 403, a 406 or a bot challenge at /llms.txt is reported as not checked instead of missing.
- **Markdown copies.** A Markdown copy of a page with no rel="canonical" Link header and no noindex is flagged as a possible duplicate (`markdown-copy-duplicate`), and one still holding template tags or shortcodes is flagged too (`markdown-template-leftovers`).
- **Gemini in the AI answer check.** `--engines gemini` asks Gemini, grounded in Google Search, with the owner's own key (`connect-keys.mjs set gemini`). It keeps the searches Gemini ran and counts its sources by domain, as Google gives each one as a redirect link titled with its domain.
- **Sections kept from AI search.** `ai-search-path-blocked` (needs-decision) lists, per AI search crawler, the indexable pages its group blocks while Googlebot may crawl them.

### Server logs

- **One log parser.** log-scan.mjs exports its access-log parser as `parseLogLines`, so other scripts read logs the same way.
- **Crawl waste.** log-scan.mjs shows how much of Googlebot's crawling goes to parameter URLs, redirects, 404/410 answers and (with `--crawl`) soft 404 pages, with the top patterns, and lists crawled pages Googlebot never asked for. On large sites (10,000+ URLs asked and a quarter wasted, our own lines) it is a low `crawl-waste` finding (CRAWL-12).
- **The audit's own probes.** log-scan.mjs's likely-fakes note says the audit's own Googlebot and AI bot probes come from this computer's address.
- **Stale IP lists.** `log-scan.mjs --verify-ips <folder>` notes a saved IP list over 30 days older than the logs when requests fell outside it.
- **More AI referrers.** log-scan.mjs counts referrals from DeepSeek, Grok, Meta AI and Le Chat, from one list (`data/ai-referrers.json`) shared with google.mjs's Analytics AI sources.
- **AI2Bot.** log-scan.mjs counts AI2Bot (Allen Institute for AI) as an AI training crawler.
- **Old URLs from logs.** `old-urls.mjs --logs` builds the old-URL list from the old site's access logs, most requested pages first.

### Local businesses, keywords and wording

- **Business Profile check (optional, local businesses).** `business-profile.mjs` reads the owner's own Google Business Profile once through Places Place Details and checks it against the crawl. It flags a website link that's missing, broken, noindex or redirecting (LOCAL-09), a phone or address that differs from the site (LOCAL-05), different opening hours (LOCAL-16), and a business Google lists as closed (LOCAL-12). It's a dry run until the owner says yes, and only the place ID and match or no-match are saved, as Google's terms ask.
- **Keyword ideas from seed topics.** `keyword-data.mjs --seeds` asks DataForSEO for searches around a few topics, half from its keyword ideas and half from searches that contain each seed, with related keywords as a fallback, never search results. The report lists them under "Ideas from your seed topics".
- **Local search volumes.** `keyword-data.mjs --location` reads monthly searches for one city, county or region from Google Ads through DataForSEO. A keyword with no figure there says "no data", never the country's number.
- **Length rules follow Google.** Google sets no length limit on descriptions, so `desc-length` says 120–160 is our own range and measures Chinese, Japanese and Korean text by width. META-02 no longer names a length. content-scan's `title-length` is low, like the crawler's `title-long`.
- **New low content checks:** a year in the title or H1 that the page's dates don't reach (`title-year-ahead`), titles and descriptions the site cut mid-word (`title-cut`, `desc-cut`), and a dateModified before the datePublished (`date-order`).
- **Briefs and rewrites.** A brief first checks whether a page already answers the topic. Fix and rewrite mode warn before changing the title or H1 of a page in Google's top 3. Grow mode checks results again after 40 days, once the change check can run.
- **Competitor sitemaps.** `rival-sitemap.mjs` saves a competitor's sitemap addresses and, the next time, lists what was added, removed or updated by section. Information only, and a dry run until the owner says yes.

### The score, the report and the workflow, from a team's real use

- **No "Excellent" with a high open.** While a high finding is open, the band stops at Good, whatever the number: one audit read "91/100 (Excellent). Needs work: 6 high-severity issues."
- **A pass counts with its proof.** A pass counts when the crawler measures its rule, when a script's `source` is on it, or when it carries a detail such as a file:line. One the agent judged with nothing to show moves to Limits and leaves the score. The crawler marks its own passes `source: "crawler"`.
- **A crawl alone says so.** A crawl or a content scan rendered on its own says, beside its score, that it isn't the site's full score.
- **Rules left out are named.** The renderer's receipt names every rule from the rule files that an audit left out of passed, findings and notChecked (a site type's rules once any of them is reported), so the agent can finish the audit.
- **Empty pages aren't just thin.** thin-page counts a page's own words, without its menus, header and footer, and gives both counts. A page with a heading and nothing else of its own is `no-own-text` (CONTENT-05, medium). Each crawled page records `mainWords`.
- **Where each fix was checked.** `fixed.verifiedOn` takes local, preview or production. The report says "checked on this computer only", and the receipt lists those fixes to re-check on a deploy before launch.
- **Local findings confirmed on the host.** A finding seen only on a local server is checked on a deploy of the same code before it's called a blocker, high or regression, or kept as "Local only:". The Next.js guide says the host can answer a fresh URL differently from `next start`.
- **Build values set in the shell.** SKILL.md says to set each build value in the shell, since `.env.local` still loads in a production build.
- **Sample-only content scanned as the template.** Content that holds only sample entries behind a flag is treated as unreleased (CRAWL-11) and scanned as the template.
- **Fix mode re-checks what wasn't checked.** After each batch, fix mode goes through `notChecked` again.
- **The rules a job needs, in one file.** `rules-digest.mjs` writes the rules that apply to one file: every rule with its Check, Pass and Fix, without the notes on crawler checks that found nothing in the rules the crawl checked (a rule it couldn't check stays in full). An audit reads about 15% less, and fix and review mode read only the rules they touch: a few KB.
- **The profile as data.** `seo-audit/settings.json` can hold `"profile": { banned, verify, trailingSlash, brand }`, which the crawler and `content-scan.mjs` use for the flags left out.
- **Writing rules for findings.** report-format.md gives each field a rule and an example, and a launch verdict starts with PASS: or FAIL:.
- **Next.js notes.** `htmlLimitedBots` sends Bingbot unstreamed metadata, so check a key page as Bingbot too. The security.txt example writes an `Expires` that never lapses. The content dump pins `tsx`.

### CI, crawler options and packaging

- **A pre-publish SEO gate.** `examples/hooks/seo-gate.yml` runs the content scan on the content data (banned claims, placeholders, duplicate titles and descriptions, in seconds), then crawls the built site and fails on any blocker or high. The example workflows pin their actions by commit and only read the repository.
- **Backups before an update.** The installer records a hash of each file it copies. Before an update, `--force` or uninstall replaces a skill folder with changes of the owner's, someone else's folder or a command file, it copies it to `~/.seo-supervisor/backups/<time>/`.
- **Every check tested.** A test fails when a crawler check is named in no test, and the seven the fixture site didn't plant now have a site of their own.
- **One job per file.** Each script stays under 1,000 lines (the finding catalog, 2,000), checked by a test. `google.mjs`, `seo-crawl.mjs`, `checks/visual.mjs` and `crawl/page.mjs` were split by job, their code moved unchanged.
- **Host or CDN findings.** Findings that need the server, host or CDN settings (certificates, http→https and other-host redirects, HSTS, old TLS versions, firewall rules) are labelled **Host or CDN** and listed under Needs you. Fix mode never calls one fixed by a code change alone: it stays open until the deployed site passes the re-check.
- **A CI gate for the full crawl.** `render-report.mjs --fail-on high` exits 1 while a finding at that level or worse is open, and 2 when the audit couldn't run, with every reason on one line. Rule IDs and check ids can be added, and each also fails when it couldn't be checked. Without the flag, nothing changes.
- **Crawl a site behind a login.** `seo-crawl.mjs --header-file <file>` sends request headers: a staging password, Vercel's or Cloudflare Access's bypass headers, or Shopify's crawler signature. They go only to the crawled origin, only over https or to this computer, and are hidden wherever a page echoes them. An expired Shopify signature stops the crawl with a note.
- **Crawl a static build folder.** `seo-crawl.mjs --dir out` serves the folder on this computer the way static hosts do and crawls it with no server running. The host's headers, status codes, redirects and HTTPS are listed as not checked.
- **Canonical header in the deploy check.** deploy-check reads the home page's canonical from the Link header too, and only from the head, as Google does.
- **Bing in the deploy check.** deploy-check judges Bing by Bingbot's own robots.txt group (else `User-agent: *`), and warns when the home page is noindex for Bing only.
- **404 probes in the deploy check.** deploy-check asks a made-up URL at the root and in the 3 sections the home page links to most (or `--404-paths`), and warns when one answers 200 without noindex.
- **robots.txt caching.** deploy-check notes, as information only, a robots.txt sent with a Cache-Control max-age over a day, since Google may then keep its copy past its usual 24 hours.
- **GitHub annotations.** `--format github` prints GitHub Actions annotations: render-report's `--fail-on` reasons as errors (at the finding's file and line when it has one), and deploy-check's blockers, warnings and information lines.
- **Internal link ideas say where the link goes.** Each idea names the sentence on the other page that holds the search's words, the heading above it and the words to link. Without Search Console, `keyword-ideas.mjs --crawl` gives link ideas from each page's H1, marked as from the crawl only and weaker.
- **A shorter skill description.** It's under 500 characters, so agents with many skills installed keep it whole, and it names the questions owners ask, AI search and local results. `evals/` holds the same questions for `claude plugin eval`.
- **Keeping the rules' sources true.** `npm run sources` lists the cited official pages whose text changed since `test/sources/seen.json` recorded them. A test fails when a doc states FID, FAQ rich results or the sitelinks search box as current.
- **Cursor plugin and Codex metadata.** `.cursor-plugin/` holds a Cursor plugin manifest with the guard in Cursor's hook format, and the skill carries `agents/openai.yaml` for Codex and the ChatGPT app.

### Fixes from a full review against the checklist, the official rules and real crawls

- **The right public site.** The expected origin is guessed only for a crawl of another host, so a robots.txt naming the bare, www or http form no longer makes every correct canonical a high finding.
- **Other sites stay other sites.** An own link that redirects to another host (/shop to a store, /go/review to a review site) is recorded and never followed, so that site's pages aren't judged as the site's own. A broken link reached through a redirect names the page it ends at.
- **Commented-out tags are ignored,** as Google ignores them: a commented-out noindex or staging canonical no longer raises findings.
- **Fewer false alarms in the checks.** A header logo isn't taken for the main image (lazy-lcp on every page of a WordPress site); page 2 and on of a list aren't missing from the sitemap; /post.html isn't told to take a slash; "404 Elm Street" isn't a soft 404; an image with no src isn't a broken file; a percent escape isn't an uppercase URL; both slash forms with a canonical between them aren't a missing redirect; one robots.txt block is one finding; TBD and [PDF] aren't placeholders, in the crawl and in content-scan.
- **Firewalls read as firewalls.** A bot challenge or block page in Chrome is a gate, not the site rewriting its tags; the render tab sends Chrome's own name; a dropped fake Googlebot is googlebot-firewall, a question, not googlebot-blocked; Cloudflare's detection script isn't a challenge; and deploy-check reads a challenge as a warning instead of failing CI.
- **Pages decoded by their own charset,** robots.txt read whatever its type (and an empty one as a file with no rules), a bare CR ending a robots.txt line, and a HEAD sent as a HEAD.
- **Consent managers, age checks and hosted shops.** A consent banner's words aren't content JavaScript added; a full-screen age check is a legally required notice, not an intrusive interstitial; and a Shopify store's own cookies and CSP aren't the owner's findings.
- **Mixed content that browsers upgrade** (images, video, audio) is mixed-content-media, low; scripts and frames stay medium.
- **A domain property reads one site.** Every Search Console read on an `sc-domain:` property is kept to the site's own host, so another subdomain losing traffic no longer raises search-pages-fell on this one.
- **URL Inspection on a local crawl.** A reason read from Google's own data keeps its label (an alternate page with a proper canonical is expected); one that hangs on the live page is a check.
- **Bing's crawl issues** leave out URLs robots.txt blocks on purpose and old 404s nothing links to.
- **Keys never follow a redirect,** so a key sent in its own header can't go along to another address.
- **google-updates writes the period its feed covers,** so a drop more than 12 months back isn't read as having no update.
- **A hidden live site isn't assumed pre-launch.** An established site that shipped a noindex by mistake is a blocker; pre-launch needs the owner's word or the approved profile, and the draft profile moves to docs/ only with the owner's yes.
- **Side runs keep the main files.** A one-page audit, the confirm-on-host crawl and watch mode write their own folders and compare like with like.
- **seo-diff catches a canonical moved to another host,** dates itself by the newer crawl, and exits 2 on a usage error.
- **The owner's files are kept.** old-urls.mjs keeps the redirect map the owner filled in; og-card keeps an image already there unless `--replace`; disavow won't write over a list it wasn't given as `--existing`.
- **The guard sees the shell.** cp, mv, a redirect, a heredoc, tee or sed -i onto robots.txt, a redirect file or a sitemap asks; so do deleting a sitemap, globs, `sudo -u`, rimraf, trash, find -delete and piped deletes. The tool's own review and a post's code samples no longer trip the noindex rule, and an API route isn't a page.
- **The report says what was checked.** Rules with no result are listed under Limits, so the page never claims every planned check ran. The verdict and the unlock count what's still to do: a won't-fix blocker still holds the cap but isn't "to fix first", and medium findings and decisions aren't minor. The Passed tab and the Markdown list the same rules, none with an open finding. The cap counts rules, as documented. A mistyped rule ID in `--fail-on` stops the run. Odd shapes in a hand-written audit no longer crash the renderer, and an audit with no date shows none.
- **The dashboard reads seo-diff.json** and links across Windows drives.
- **A Google tag lost between crawls.** seo-diff compares each page's GA4 IDs and Tag Manager containers with the last crawl: a tag gone is `analytics-removed`, a regression, so a redesign that drops it from every page is caught, and `--fail-on-regressions` stops the deploy. A different ID is information only. It never changes the score.
- **In step with Google's docs of 24 to 27 Nov 2026.** The AI-search rules cite Google's new pages on generative AI controls and on how AI Overviews choose their sources, and say what to do when an AI answer gets a site wrong. A nested sitemap index is now medium, since Google doesn't read the sitemaps it lists. `log-scan` no longer counts known 404 and 410 URLs as crawl waste, as Google says they don't drain crawl budget, and URL Inspection's advice redirects a gone page only to a real replacement.
- **What Google published since the rules.** `google-updates.mjs --news` lists the Search Central blog's posts since this version's rules were last checked against Google's pages. The audit explains each one without scoring it, and the report lists them. A GitHub job on the 1st and 15th of each month opens an issue when a cited Google page changed or Google posted something newer.
- **Small images by area.** A 100 × 33 strip of card logos is no longer taken for the main image.
- **Lab LCP on a busy machine.** The phone lab load waits up to 2 seconds for Chrome to report the LCP, which a throttled, busy CPU can report after the page settles, so a page no longer comes back with no LCP.
- **The launch gate in one wording:** zero open blockers anywhere and zero open highs in CRAWL, URL, REND, MAP and TRUST-07. The Next.js robots example no longer blocks /api/, react-snap is no longer suggested, next/image's LCP prop is preload from Next.js 16, and CONTENT-11 covers bulk machine-translated copies.

## 2.0.0 (2026-11-25)

Deeper checks, optional real-world data and search intent. Everything still works with no keys, and nothing leaves the machine by default.

- **Linux and macOS.** The guard reads paths written with backslashes, as PowerShell allows, so renaming a page folder still asks, and a Windows npm shim is followed on any system.
- **Untranslated copies are reported on the right page every run.** The original of a pair is the x-default version, else the one in the home page's language, else the one nearer the home page. It used to depend on which page finished loading first.
- **Code style.** The code is formatted with Prettier (`npm run format`), and CI checks it.
- **Keyword data from DataForSEO or Semrush (optional, the owner pays).** `keyword-data.mjs` reads monthly searches, difficulty, cost per click and intent for keyword ideas from the owner's own account, and with DataForSEO the keywords a competitor ranks for and the site doesn't. A dry run lists the keywords and the most it can cost; `--yes` sends them. The report shows a Keyword data panel and the volume beside each keyword idea. Set up with `connect-keys.mjs set dataforseo|semrush`.
- **Since last audit.** `seo-diff.mjs` compares two crawls by path (so a local crawl compares with a public one), and the report gets a "Since last audit" tab: regressions first (noindex added, H1 or schema removed, canonical moved away, page now an error, title emptied), then improvements, other changes, and pages added or gone. The skill keeps earlier crawls in `seo-audit/history/`, and review mode compares against them.
- **New crawler checks:** hreflang (return links, self entry, x-default, valid codes, working targets), doctype, charset and viewport (REND-09), meta refresh, og:url against the canonical, robots meta against the X-Robots-Tag header, `max-image-preview:large`, image weight and legacy formats (PERF-08), merchant-listing schema for shops (Offer, shipping, returns, and the price shown on the page), Content-Signal values, Markdown negotiation without `Vary: Accept`, and the llms.txt format.
- **Live HTTPS checks** with `--check-live` (TRUST-07, URL-03): certificate trust, the hosts it covers, time left scaled to its lifetime, the http→https redirect and HSTS. A certificate blocker fails the launch gate.
- **Outside checks, off until the owner says yes** (`--outside`): real-user Core Web Vitals from PageSpeed Insights for up to 10 pages (PERF-01; needs a free `PSI_API_KEY`, since Google refuses keyless requests), plus the site's 25-week speed trend from the CrUX History API with `CRUX_API_KEY`, and a headless Chrome or Edge render of up to 10 pages compared with the raw HTML (REND-06). The answer is kept in `seo-audit/settings.json`. When it's off, these are listed under Limits.
- **Search Console import.** `gsc-import.mjs` reads the Performance export, including a BOM, quoted commas and percent CTRs. Findings and plan rows show their clicks, and fixes are ordered by traffic within each severity. Three new findings: a low click rate for the position (INTENT-03), almost on page one (INTENT-04), and pages competing for one query (INTENT-02, from per-page exports only).
- **Search intent and strategy.** New `rules/search-intent.md` (INTENT-01 to 05) and `strategy.md` (reading search results, topic clusters, the brief format). Intent findings name the search engine and date and are medium at most. Content gaps are the owner's decision, never new pages on their own.
- **New `/seo-brief` command.** It writes one content brief to `seo-audit/briefs/` and edits nothing. Setup's drafts now start with the same brief.
- **Content scan:** invisible characters, templated descriptions and unsourced statistics.
- **Score fix.** A missing title (or one title shared by most pages), H1 or canonical on at least 80% of indexable pages is now one site-wide blocker, so a site with no SEO scores below 60 instead of in the 80s.
- **Fetched content is data.** Text on a crawled page that addresses the agent is reported as a finding, never followed.
- **Share images made locally.** `og-card.mjs` makes 1200×630 Open Graph cards from plain HTML with the installed Chrome or Edge (one page or a batch), with no AI and no outside service, and checks the size before writing. `og-images.md` says when to use a card or a real photo, the sizes and tags Discover and Meta need, and to prefer the framework's own generator. The crawler now reads share images (same site only): broken, narrower than 1200 px, or missing width and height tags.
- **IndexNow.** `indexnow.mjs` creates the key file and tells Bing, Yandex, Seznam, Naver, Yep, Internet Archive and Amazonbot (not Google) which URLs changed, from a list, a diff or the sitemap. It's a dry run until the owner says yes, and checks the key file is live before sending (MAP-08).
- **Server log scan.** `log-scan.mjs` reads the site's own access logs locally: how search, AI search and AI training bots treat the site, the status codes they get, and visits referred by AI assistants. Findings: crawler 5xx errors, URLs that keep returning 404 to search crawlers, and AI search bots blocked by a firewall or CDN.
- **Structured data checker.** `schema-check.mjs` checks JSON-LD offline against schema.org 30.1 and Google's rich-result requirements, with line and column for errors. Opt-in triggers in `examples/hooks/`: pre-commit, GitHub Actions, and Claude Code, Codex, Cursor and Copilot hooks.
- **More checks:** sitemap lastmod dates in the future or not in W3C format, and priority/changefreq tags Google ignores (MAP-04). "Since last audit" also compares descriptions, Open Graph tags and big word-count changes.
- **Phone and desktop checks.** Outside checks now load the sample pages at desktop and phone size in headless Chrome or Edge, driven over the DevTools pipe with no dependencies. They save screenshots to `seo-audit/screenshots/`, flag content missing on phones (REND-07), sideways scrolling and tiny text (REND-09) and full-screen popups (PERF-07), and add an indicative lab-speed line for sites that aren't live yet.
- **Node 22 or newer** is now required (Node 20 reached end of life on 30 April 2026). CI runs on Node 22, 24 and 26.
- **Connect Google Search Console and Analytics (optional, read-only).** `google.mjs` signs in with Google in the browser, or uses the owner's own Desktop client or a service-account key (`guide` has the steps). `fetch` pulls pages, queries and page-by-query data in the same shape as the CSV import, inspects up to 20 key pages (not indexed: CRAWL-02; Google chose a different canonical: URL-04), reads submitted sitemaps (errors: MAP-01) and adds GA4 organic sessions by landing page. The login stays in `~/.seo-supervisor/google.json`, readable only by the owner; `status` shows it and `disconnect` withdraws it at Google.
- **Key-only connections (optional).** `connect-keys.mjs` connects Bing Webmaster Tools (Bing clicks and impressions, linked pages, Bing's crawl problems), Open PageRank and Ahrefs' free Domain Rating (authority for the site and named competitors, shown on the Overview with Ahrefs' credit) with a pasted API key. Fetching is a dry run until `--yes`.
- **Update notices.** At most once a week the agent checks npm for a newer SEO Supervisor (only the package name is sent) and mentions it once, with the update command. It never updates by itself. Off with `update-check.mjs off`, `SEO_SUPERVISOR_NO_UPDATE_CHECK=1`, and in CI. The report footer now names the version that made it.
- **Lighthouse, optional.** The installer offers Lighthouse 13 as an add-on (about 170 MB in `~/.seo-supervisor/tools`, never in the project; `--with-lighthouse`, `--no-lighthouse`; a failed install never stops the skill install). With outside checks on, `--lighthouse` runs it on up to 5 sample pages with the installed Chrome or Edge: category scores, lab metrics and the costliest failed audits go into the crawl, plus one Overview line. Information only, no findings.
- **Submit your sitemap to Search Console (optional).** `google.mjs submit-sitemap` is a dry run until the owner says yes; only then does a second short Google screen ask for the one write permission (incremental authorization). It needs Owner or Full permission on the property.
- **The report shows every source per page:** Search Console clicks and impressions, Bing clicks and impressions, and Google Analytics organic visits on findings and plan rows (in the Markdown too), Bing and Analytics totals on the Overview, and Bing's most-linked pages with sample links.
- **LCP breakdown.** The Overview names the biggest of LCP's four parts (server response, the wait before the main image starts loading, its download, drawing it) with the fix for that part. It uses real visitors with `CRUX_API_KEY`, else the home page's lab run (PageSpeed or Lighthouse). Fixed: a CrUX week with no data no longer reads as "LCP 0.0 s" in the trend.
- **Since last audit, more comparisons:** pages that got slower or faster (real visitors, lab load and Lighthouse compared separately, each with its own threshold so noise isn't reported) and schema types that lost or gained fields (e.g. "Product lost offers").
- **New crawler checks:** next-page preloading (PERF-09); back/forward cache hints, plus Chrome's own back/forward test with outside checks (PERF-10); pages over 1,400 elements; links with no text; http:// internal links on HTTPS sites; titles that don't match their page (META-09); charset header and meta disagreeing; obsolete tags (REND-10).
- **Lighthouse on every page.** `--lighthouse all` runs it on every indexable page, up to 200, and prints the time estimate first. The report line adds the lowest-scoring pages.
- **Google ranking updates.** `google-updates.mjs` reads Google's public Search Status Dashboard and lists the ranking updates in the period, on the Overview and Since last audit, so an owner can tell a drop that came with a Google update from one the site caused. It sends nothing about the site, needs outside checks, and never claims an update caused anything.
- **Bing's AI preference switch (AI-03).** Bing honours its new `ai-grounding` and `ai-training` directives from 1 Feb 2027 and stops reading `noarchive` and `nocache` as AI controls on 1 Mar 2027. The crawl now flags indexable pages still on noarchive or nocache without the new directive (`ai-legacy-noarchive`, a decision), with Bing's dates and Amazon's "don't train" reading of noarchive, and values Bing doesn't list (`ai-preference-invalid`, low).
- **New AI crawlers.** The robots table adds MistralAI-Index, MistralAI-Training, MistralAI-User, DuckAssistBot, Amzn-SearchBot, Amzn-User, Amazonbot, Meta-ExternalFetcher, YandexAdditionalBot (or YandexAdditional) and Applebot, which follows the Googlebot group when it isn't named. The log scan adds those that visit, plus Claude-Agent, with updated purposes for Applebot, Amazonbot and Mistral, and `--verify-ips` reads DuckDuckGo's and Mistral's lists.
- **Shared AI-training opt-out.** The crawl reads `User-agent: __usage_ai-training` (an IETF draft; Anthropic honours it since 30 Oct 2026, Bing from 1 Feb 2027) as `trainingOptOut`, and the report says when it's missing that `User-agent: *` doesn't cover it.
- **Google visits in server logs.** `log-scan.mjs` counts landing pages from Google Search's documented referrers (Google, 12 Nov 2026), including the Android app's, as `googleReferrals`; files such as images aren't counted.
- **Search Console's brand label and Lens data.** `google.mjs fetch` adds `brandSplit`, Google's own brand vs non-brand split (`brandedClassification`, for properties Google labels), and Google Lens and Circle to Search results (`webMultimodal`) beside the other Google results.
- **Internal link ideas and searches a page doesn't mention.** The crawl now writes each indexable page's main-text words and links to `seo-crawl.words.json` next to `seo-crawl.json`. With Search Console's per-page queries, `keyword-ideas.mjs` lists two things for each page: the searches it shows for whose words its title, H1 and main text don't use, and other pages that mention one of its searches but don't link to it (up to 3 each, 50 at most: our own limits). Both are in `keyword-ideas.json` and `.md`, and in two report sections once copied into the audit. Information only: no findings, no score.
- **Did a change help? A before/after check with a control group.** `change-check.mjs` compares the Google Search clicks and impressions of the pages the owner changed on a date (`--pages <file>` or `--from-diff seo-audit/seo-diff.json`) with similar pages that weren't changed, over the same dates (28 days each side by default). It answers "likely up", "likely down" or "inconclusive", with a likely range. Comparing with unchanged pages takes out moves across the whole site, such as Google's smaller core updates, which Google doesn't announce. It reads Search Console with the existing Google sign-in, says how many days to wait until Search Console's numbers are final, and never claims a cause. Information only: one line in the report, never a finding or the score.
- **AI crawler rules that contradict each other.** `ai-robots-conflict` (MAP-06, needs-decision) names each case in a plain sentence: a vendor's AI search crawler allowed while its fetcher for users is blocked, or the reverse; a Content-Signal line that says the opposite of its group's Allow and Disallow lines, or of another line in the same group; and the shared training opt-out set while a training crawler's own group lets it in, or disagreeing with a Content-Signal `ai-train` value. Blocking training while allowing search isn't flagged.
- **More in the AI panel, information only:** aipref `Content-Usage` lines as written (`contentUsage`; IETF drafts, not final), a note when robots.txt carries Cloudflare's Bot Preference Sync block (`botPreferenceSync`), so the live file can differ from the one in the code, and Brave's crawler, which has no user agent of its own, won't crawl what Googlebot can't, and needs `noindex`, not robots.txt, to drop a page.
- **Clearer AI crawler probe.** `--ai-bot-probe` lists a 402 Payment Required (Cloudflare's pay per crawl, with its `crawler-price`) as paid access (`aiBotPaid`), not a refusal, and names Cloudflare's Bot Fight Mode as a likely cause when Cloudflare challenges the crawler.
- **Page checks.** The crawl flags links to other sites in comment sections without `rel="ugc"`, `nofollow` or `sponsored` (`ugc-link-followed`, CONTENT-11; Google's user-generated spam guidance, 26 Oct 2026), inline scripts that change the browser history on load and send visitors elsewhere on Back (`back-button-trap`, CONTENT-11, a possible issue; Google's back-button hijacking policy, enforced since 15 Jun 2026), paywalled pages whose paid section is already in the HTML (`paywall-text-sent`, REND-06; Google, 28 Aug 2025, with Apple's note that it doesn't use `isAccessibleForFree: false` pages as AI context), a title, description, canonical or robots tag sent after `</head>`, as Next.js's streamed metadata does (`head-tags-late`, REND-08), and pages whose Organization or WebSite `@id` or name differs from the one most pages use (`site-identity-differs`, SCHEMA-02). All low.
- **Pages with one incoming link.** The crawl lists pages that can be indexed with exactly one other page linking to them (`linkedOnce`: the count and the first 20, each with the page that links to it; the home page and self-links aside), and the report shows them in a collapsed "Pages with one incoming link" panel. Information only: never a finding or the score.
- **Links to a missing #section.** `link-fragment-missing` (CRAWL-07, low) is a link to `page#name` where the crawled page has no `id="name"` or `<a name="name">`. A bare `#`, `#top`, router addresses (`#/`, `#!`), text fragments, links that open tabs or menus, pages the crawl didn't read and pages built only in the browser are left out.
- **JavaScript changing the H1 or meta description.** The render comparison now reports a meta description that JavaScript changes, adds or removes, and an H1 from the raw HTML that JavaScript changes or removes, as `render-changes-text` (REND-06, low): Google says JavaScript may set the description, but crawlers that don't run JavaScript see the server's version. Title, canonical and robots changes stay `render-changes-head` (high), and an H1 that only JavaScript adds stays `render-adds-content` (REND-01).
- **The crawler slows down on 503s and dropped connections too.** Its own requests to the site now pause on a 503 (honouring Retry-After, 30 s at most) and for 2 s when a request gets no answer, then ask once more, as they already did for a 429. The pauses stop at 2 minutes in all (our own cap), and a note says when the crawl slowed down. Google's 11 Nov 2026 post on moving to a CDN names 429 and 503 as a site's temporary brake.
- **Hygiene checks.** The crawler flags the same Google Analytics 4 ID set up in two scripts, or one Tag Manager container loaded twice (`analytics-tag-twice`, LAUNCH-04, low); secret keys in a page's HTML: Stripe live secret and restricted keys, GitHub and Slack tokens and private keys, never browser keys such as Google's or Stripe's publishable ones (`secret-key-exposed`, TRUST-01, high, shown only by type and first characters); and three or more links to other sites hidden by an element's own style (`hidden-links`, CONTENT-11, low). Structured data: a nested review that names a different item in `itemReviewed` (`review-target-conflict`, SCHEMA-01) and online-only events, which Google's event results dropped in June 2025 (`event-online`, SCHEMA-05), in the crawler and `schema-check.mjs`. Information only: missing or broken app link files when the site promotes an app, and PDFs that many pages or the menu link to.
- **New searches this period.** `google.mjs fetch` lists the searches that showed the site this period but had no impressions in the period before, same length (`newQueries`, the top 50 by impressions). One quiet Overview line shows the first 10. Information only.
- **Markdown that drifted from the page.** When the site serves Markdown to agents, the crawler compares the start page's Markdown with its HTML and flags a big difference (`markdown-differs`, AI-05, low): under half the page's main words, or over half of the Markdown's words not on the page (our own limit).
- **YandexBot in `log-scan.mjs --verify-ips`.** Yandex publishes no IP list, so its requests are checked the way Yandex documents: a reverse DNS lookup must give a name on yandex.ru, yandex.net or yandex.com, and that name must lead back to the same address. The lookups go to the computer's own DNS server. `--verify-ips <folder>` contacts nothing, so it leaves YandexBot unchecked, with a note.
- **Check the fix yourself.** Findings a one-line command can prove (security headers, HSTS, redirects, robots.txt, canonicals, noindex) now show that command on the finding card and in the Markdown, filled with the finding's first URL: for example `curl -sI 'https://www.example.com/'`. The owner runs it; nothing runs it for them. A crawled URL that could break out of the quotes gets no command. On Windows, type `curl.exe` in PowerShell.
- **A quick check after each deploy.** `deploy-check.mjs --site https://www.example.com` (or `npx seo-supervisor deploy-check`) takes about ten seconds and exits 1 on a blocker, for CI: the home page answers 200 and isn't noindex, robots.txt doesn't block the site (or fail with a server error), the sitemap is listed and answers, the home page's canonical points to itself, and the certificate's days left. It only contacts the site itself. `--json` for machines.
- **Turn a check off, or change its severity, per project.** A `checks` section in `seo-audit/settings.json` (`{ "off": ["no-hsts"], "severity": { "img-alt-quality": "medium" } }`) applies to the report, the score, the dashboard and GitHub issues alike. The report always lists what's turned off or changed, and warns about unknown checks and severities. Blockers can't be turned off or lowered there.
- **Findings as GitHub issues, on your yes.** `issues.mjs --audit seo-audit/seo-audit.json [--ids F-001,F-002] [--repo owner/name]` (or `npx seo-supervisor issues`) prints each issue first; with `--yes` it files them with your own `gh` login and skips findings already filed. It never reads or stores a token.
- **Lighthouse's accessibility checks.** With the Lighthouse add-on, the report lists each page's failed Lighthouse accessibility checks and the page elements they name. They're Lighthouse's checks, information only, and don't change the score.
- **Internal link strength.** The crawl gives each page that can be indexed a 0–100 internal link strength (`linkStrength`: by path, plus the median; skipped on `--include`/`--exclude` crawls, flagged when stopped at `--max`). It's our own measure: the PageRank formula (Brin and Page, 1998; damping 0.85, redirects followed, each linking page counted once) on the site's own links, on a logarithmic scale where 100 is the strongest page. It's not Google's PageRank. The report shows it in a collapsed "Internal link strength" panel: the 10 strongest pages and, with Search Console traffic, the pages people find in search that get little link strength. Information only: never a finding or the score.
- **A missing llms.txt is now a low finding** (`llms-txt-missing`, MAP-07). It replaces the crawl note. llms.txt is a short Markdown map of the key pages that some AI tools and coding assistants read, so SEO Supervisor asks for one; it's never presented as a ranking fix (Google: it "will neither harm nor help" rankings). An HTML page at /llms.txt counts as missing, and `"checks": { "off": ["llms-txt-missing"] }` in `seo-audit/settings.json` turns it off.
- **Sourced notes in the rules:** Change of Address for every variant of an old domain (LAUNCH-01), the Indexing API's job and livestream scope (LAUNCH-02), unannounced smaller core updates and the September 2025 `num=100` impressions drop, labelled third-party (LAUNCH-08), pre-warming a new CDN (CRAWL-09), response headers inside Googlebot's 2 MB (REND-08), which crawlers honour Crawl-delay (MAP-05), Google's unnamed training token, Web Bot Auth, RSL and NLWeb (AI-02), Bing's grounding advice as reported (AI-04), Bing's Opportunity Queries and Google Search profiles (AI-06), third-party scores aren't Google metrics (AI myths), LCP is still 2.5 s, ratings with a comment and author (SCHEMA-04), and Business Agent, Microsoft Merchant Center and ChatGPT shopping (SHOP-08).
- **Google traffic in the deploy check (optional).** `deploy-check.mjs --search-console [--since <deploy time>]` reads your own Search Console's hourly data (Google added it to the API in April 2025, up to 10 days back) and shows Google Search clicks and impressions for the hours since the deploy beside the same hours a week before. It warns when clicks fell 30% or more (our own line) and says "too little data to tell" under 100 clicks a week before. Hourly data is fresh and noisy, so it never fails the check. It uses the `google.mjs connect` sign-in, and without one it prints how to connect and runs the rest as usual. `--json` adds a `searchConsole` block.
- **AI answer check (opt-in).** `ai-answers.mjs` asks Perplexity (its Sonar model, through the Agent API) and OpenAI (the model ChatGPT uses, with web search) up to 20 of the owner's questions, 3 times each by default, with the owner's own keys. It counts how many answers cited the site (www or not), each rival named, and which of the site's pages. The output is a sample, like "cited in 7 of 30 answers (10 questions, asked 3 times each, on 2026-11-22)", never a score, ranking, position or sentiment. Without `--yes` it's a dry run that prints every question, where it goes and how many requests that is; only the questions and the key are sent. A bad key, no credit or a rate limit gets a plain message, and the answers already collected are kept. `connect-keys.mjs` gets two optional keys, `perplexity` and `openai`, entered at the hidden prompt, with a `guide` for each. The report shows a collapsed "AI answer check" panel, information only.
- **Markdown checked on more pages.** The Markdown comparison (`markdown-differs`, AI-05, low) now covers the same sample of up to 10 pages as the Chrome render comparison: the home page and one page from each top folder. Other pages are asked for Markdown only when the start page answers with Markdown. The start page is asked once, not twice, and a site that serves no Markdown gets no extra requests. The limits and wording are the same as before.
- **Secret keys in script files.** `secret-key-exposed` (TRUST-01, high) now also reads the site's own JavaScript files, where a build often bakes in a server key. Only `<script src>` files on the crawled site are read, each once however many pages load it. Other hosts (CDNs, third parties) and source maps are never asked. The crawler's slow-down pauses and timeouts apply. Our own limits: 50 files, 5 MB each, 50 MB in all. A note says how many files weren't read. The evidence names the script and a page that loads it, and shows only the key's type and first characters. Browser keys stay unflagged.
- **Many new pages at once.** Since last audit now says when many new pages appeared together (our own line: at least 50, and at least 20% more than the last audit found). It gives the count, the new pages per folder and 10 examples taken from different folders, and points to Google's help on hacked content. It's information only, with no judgment of what the pages are about: a hacked site often grows hundreds of spam pages overnight, and a new folder full of pages is the plainest sign.
- **Geo-grid local rank check (opt-in).** `geo-grid.mjs` asks Google's Places API (New) for 1 to 3 keywords at each point of a 5, 7 or 9 point square grid around a local business (1 km apart by default), with the owner's own Google Maps Platform key, and records where the business's own place ID sits in the list Google returns there: 1 to 20, or not in the top 20. It asks for place IDs only, which Google's price list shows as free without limit, sends the bare keyword with a bias circle at each point, and keeps nothing but place IDs and positions, credited to Google Maps. It's an approximation of Google Maps results, not a copy. Without `--yes` it's a dry run that gives the number of requests, the free tier and the EEA note. `--find "Business name, town"` shows Google's matches and saves only the place ID picked. `connect-keys.mjs` gets an optional `googleplaces` key with a setup guide, and plain messages for a bad key, a turned-off API, missing billing, a rate limit and an out-of-date place ID.
- **Local rank grid in the report.** A collapsed "Local rank grid" panel draws each keyword's grid with no map underneath (Google's terms forbid a non-Google map): one square per spot, north at the top, the business's own square outlined, coloured with the report's red-to-green scale with the position written in every square, a legend, and "Places data: Google Maps" with any third-party credit Google returned. The counts are worked out from the squares, the label says it's an approximation of Google Maps results, and a grid with a missing square isn't drawn. Information only.
- **Microsoft Clarity (optional).** `connect-keys.mjs` reads what real visitors did on each page in Clarity's last 3 days: sessions, average scroll depth, and the share of sessions with quick backs, rage clicks, dead clicks and excessive scrolling. It shows under each finding's traffic line and as one Overview line naming the pages with the most quick backs and rage clicks. Offered only when the site uses Clarity. Only the token is sent (it names the project), one request a fetch of the 10 Clarity allows a day. A metric Clarity sends in another form is left out and named in a note, never guessed. Heat maps and recordings stay in Clarity. Information only.
- **Matomo and PostHog (optional).** `connect-keys.mjs` adds visits from search engines by landing page from either, in each page's traffic line and as Overview totals. Offered only when the site uses one; the token or key is typed at a hidden prompt and never goes in a URL (Matomo's in the request body, PostHog's in a header), and redirects aren't followed.
- **Known backlinks.** `backlinks.mjs` revisits the pages that link to the site (from Bing, a Search Console links export or a list) and reports which still link, which are gone (LAUNCH-05) and which couldn't be checked. Dry run until the owner says yes.
- **New guidance:** how to build fair "X vs Y" and "alternatives to X" pages (SVC-08), and no links to retired Google Business Profile features: chat, `business.site` websites and Q&A (LOCAL-10).
- **More from Search Console.** `google.mjs fetch` adds:
  - image, video, news and Discover results
  - clicks by device and country
  - the change from the period before, with the pages that dropped most
  - rich-result errors from URL Inspection (SCHEMA-08)
  - `--inspect`/`--inspect-urls` to choose the pages to inspect
  - a note when the period overlaps a data anomaly on Google's own page
- **Sitemaps.**
  - Gzipped sitemaps and indexes are read (up to 50 MB uncompressed), and so are text sitemaps.
  - New checks: sitemaps that aren't valid XML (`sitemap-invalid`, with line and column), files over 50,000 URLs or 50 MB (`sitemap-too-big`), and News sitemap rules.
  - A robots.txt answering 5xx, 429 or nothing is `robots-server-error` (CRAWL-01, high), not "missing".
- **Live checks.**
  - The other host (www or bare domain) must redirect to the preferred one in one permanent hop with the path kept (URL-03).
  - A failed HTTPS connection is a finding (TRUST-07).
  - Temporary redirects are flagged where a permanent one belongs.
  - Chrome's own error pages no longer raise false render findings.
- **Crawler fixes:**
  - robots `none` counts as noindex and nofollow.
  - X-Robots-Tag rules for other bots no longer count for Google.
  - `Vary: Accept` is matched exactly.
  - Chinese, Japanese and Thai pages are counted in words.
  - A missing llms.txt is a note, not a finding.
  - `lang` and `<base href>` are read on every page.
  - Every offer of a product is checked for shipping and returns.
  - Cloudflare's `use=` Content-Signal key is accepted.
  - Book Actions is no longer listed as retired.
- **New crawler checks:**
  - noindex with a canonical to another page (CRAWL-02)
  - page-level nofollow (META-06)
  - Microdata and RDFa recognised, with JSON-LD suggested (SCHEMA-01)
  - favicon for search results (META-10)
  - render-blocking scripts in the head (PERF-03)
  - a local business's phone and address shown on the page (LOCAL-05)
  - what Googlebot gets compared with what a visitor gets (CRAWL-09). A firewall that blocks requests only claiming to be Googlebot is a decision for the owner, not a finding, since that is the right setup when it verifies Google by IP.
  - product images under Google's 50,000-pixel minimum (SHOP-05)
- **Local, shop and links guidance:**
  - Business Profile category and completeness (LOCAL-11, LOCAL-12)
  - Bing Places and Apple Business (LOCAL-13)
  - trade directories (LOCAL-14)
  - steady reviews (LOCAL-09)
  - Merchant Center free listings (SHOP-08)
  - earning links honestly (LINK-10)
  - what to check when security warnings appear (LAUNCH-05)
- **No word-count targets:** thin-page is a page to look at, not a word goal, and posts and city intros carry no word counts. LAUNCH-08 no longer lists update dates from memory.
- **Fixed:** a page reached through a redirect (a link or canonical to an old address) was counted twice, which doubled its findings and could make it look like a duplicate of itself.
- **Score views.**
  - The crawler measures 11 trust signals (`trustSignals`): about page, contact, organisation schema, author bylines and pages, dates, sources, customer proof, policies, HTTPS and own images.
  - The Overview shows them as "Trust signals (E-E-A-T) 73/100 · 8 of 11 found", with what to add. It's labelled as SEO Supervisor's own check, not a Google score, and missing signals never change the health score.
  - "Local SEO" and "Content quality" show the existing area scores under clearer names.
- **Free backlink data.** `links-import.mjs` reads Search Console's Top linking sites, Top linking text and Top linked pages exports, plus Bing's linked pages, into `links`, `linkSummary`, `anchorMix` and `linksChange`.
  - The Overview shows a link summary and the link-text mix.
  - "Since last audit" shows "Links dropped" (30% and at least 10).
  - LINK-10 explains why there are no toxic-link scores.
  - Local files only, and information only.
- **Agent readiness and writing.**
  - `controls-no-name` (AI-05, low): form fields and buttons with no accessible name.
  - An information-only AI agents note lists WebMCP tools, a UCP profile (`/.well-known/ucp`), an RFC 9727 API catalog and an A2A agent card, read only from the crawled site.
  - New CONTENT-13 "Plain language", with writing notes on English pages: sentences over 35 words, paragraphs over 150, about 20 stock phrases and Flesch reading ease. Code and tables are left out, and the notes never change the score.
- **Schema by business type (SCHEMA-02).** `scripts/data/business-types.json` maps 48 business types, checked against schema.org 30.1, to their schema.org type.
  - The crawl records `businessType`.
  - `schema-too-generic` (medium) and `business-type-unclear` (needs-decision) are new.
  - `examples/snippets.md` gains a business-types section.
- **Small technical checks (all low):**
  - sitemap duplicates, nested sitemap indexes, video and image sitemap tags, session IDs and over-long sitemap URLs
  - unencoded links
  - wide images without `srcset`, and late images without lazy loading
  - repeated head tags and number-only headings
  - cookie flags, short HSTS and `Referrer-Policy: unsafe-url`
  - old TLS 1.0/1.1 (with `--check-live`)
  - small tap targets on phones (WCAG 2.2 SC 2.5.8, with outside checks)
  - broken links to other sites, behind their own opt-in `--outbound-links` (`outboundLinks`)
- **Rich results and speed.**
  - Google's rich-result rules are kept as data (`scripts/data/google-rich-results.json`, 62 rules, checked against the search gallery). Retired types are flagged (SCHEMA-05). There's a snippet for every type.
  - Fixed: a recommended property no longer hides a missing required one.
  - Desktop speed is behind its own opt-in `--desktop`, with good / needs improvement / poor bands.
  - INP and CLS now count in "Since last audit".
  - `desc-starts-with-title` (META-02) is new.
  - `page-types.md` gives a checklist per page type.
- **Search Console position summary** (`positions`) on the Overview.
- **Consent per check.** `settings.json` records which outside checks the owner approved (`outsideChecks.approved`). `--desktop` and `--outbound-links` each need their own yes.
- **Proxy and containers.**
  - `NODE_USE_ENV_PROXY` is supported, with a reminder when a proxy is set without it.
  - Chrome gets `--proxy-server`.
  - As root or inside Docker, Podman or Kubernetes, Chrome runs with `--no-sandbox --disable-dev-shm-usage`, and the report says so.
- **Effort on each fix.** Findings can carry `effort` (`quick`, `hours`, `half-day`), shown on each card.
- **Language checks (META-08).** hreflang is read from the HTML, the HTTP `Link` header and the sitemap's `<xhtml:link>`, and checked as one set. New findings:
  - sources that disagree
  - a language version a page leaves out
  - `<html lang>` or schema `inLanguage` that doesn't match hreflang
  - language versions with the same title or main text
  - `lang` values such as `auto`
  - the Google Translate widget as a site's only translation
- **Images by possible saving.** The crawl lists the images it weighed with a rough saving (`images`), and the report shows the top 15, information only. `images.mjs` converts heavy JPEG and PNG files to WebP (and AVIF) with the optional sharp add-on (`--with-image-tools`, about 20 MB, outside the project). It's a dry run until `--yes`, keeps the originals and prints the markup to change.
- **More "Since last audit".** The crawl records `robotsTxt` and `redirects`. Seven new kinds: `robots-changed`, `left-sitemap`, `joined-sitemap`, `lost-internal-links`, `redirect-changed`, `redirect-added`, `redirect-removed`. "Since last audit" lines are escaped in Markdown.
- **Linked pages that broke.** `links-import.mjs --crawl` flags pages other sites link to that now return 404 or 410, loop, or redirect to the home page (`linked-page-broken`, URL-07).
- **Render every page.** `--render all` (with `--outside`, its own opt-in) renders every indexable page, up to 200, after printing the time estimate.
- **Phone fields and text.** `input-zoom` (REND-09, low) flags form fields that iPhones zoom into, following WebKit's own rule. Phone main text under 16 px is noted, information only.
- **Lighthouse details.** Every failed audit with up to 10 files each (`lighthouse[].detail`), in a collapsed panel. Information only.
- **Matomo and PostHog by device and country.** Search visits by device type and for the top 10 countries, one quiet Overview line each.
- **Bing URL submission (optional).** `connect-keys.mjs submit-bing` is a dry run until the owner says yes. It sends only the site's own URLs, and reads Bing's quota first (500 a request).
- **New `/seo-grow` command.** A step-by-step path to more visitors from search, built on the site's own data:
  - audiences
  - keyword ideas the owner picks
  - quick wins from Search Console and the crawl
  - a dated check of the results

  It writes only `seo-audit/grow-plan.md`. Each item names its evidence, who does it and which mode builds it, and nothing changes without the owner's yes.
- **Rewrite mode (`/seo-rewrite`).** On request, the agent rewrites a page in plain words (`rewrite.md`).
  - It shows before → after and changes nothing without the owner's yes. No API.
  - Facts, claims, legal text, quotes, links and target phrases stay.
  - Writing notes now carry `examples`, so each passage can be found.
- **Audience check.** Name 1 to 4 audiences in the SEO profile. The agent asks once if there are none, and never invents personas.
  - In audit and setup mode it checks up to 5 key pages per audience.
  - The report adds a collapsed "Audience check" panel: what's there and what's missing, with evidence.
  - It's information only: no score, no findings. `audience.md` has the steps.
- **Keyword ideas.** `keyword-ideas.mjs` lists:
  - queries almost on page one
  - queries no page's title or H1 covers
  - question queries
  - labelled phrases from outside checks (`--extra`)

  It reads local files only, and it's information only, with no search volumes or difficulty.
- **Links worth a look, and a disavow helper.**
  - `links-import.mjs` adds `worthALook`, shown in the Links panel: sitewide-looking sites, keyword-heavy link text, and the same text from 3 or more sites. It has no score and never says "toxic".
  - `disavow.mjs` writes Google's disavow file from the domains and pages the owner picks. It keeps the old list, stays within Google's limits and refuses the site's own domain. It never uploads.
- **Security (TRUST-01).** New checks:
  - `csp-weak`
  - `hsts-invalid` and `hsts-no-subdomains`
  - `server-known-holes`: Apache and nginx versions with critical or major advisories, checked against the vendors' pages on 21 Nov 2026
  - Permissions-Policy in `sec-headers`

  Mixed content now covers the head and media, at medium severity. Information only: `hstsPreload`. Headless Chrome and Lighthouse go through a guard that refuses private and cloud-metadata addresses. `lib/redact.mjs` masks secrets, home folders and emails in findings and notes.
- **Crawling.**
  - Reads RSS and Atom sitemaps, and falls back to `/sitemap-index.xml` and `/wp-sitemap.xml`.
  - Merges repeated robots.txt groups and matches versioned user-agent lines.
  - Waits on 429 (honouring Retry-After).
  - `--include`/`--exclude` audit one section. `sections`, `siteSize` and `indexing` (`--gsc-indexing`) are information only.
  - `--hreflang-other-sites` (its own yes) checks hreflang targets on other sites.
  - The crawler never fetches private addresses off the site.
  - New checks: `parameter-page-indexable` (CRAWL-10) and `url-malformed` (CRAWL-07).
- **Structured data.**
  - The crawl flags `schema-placeholder`, `schema-image-broken` and `schema-superseded` (Attorney).
  - `schema-check.mjs` adds `type-missing`, `type-empty`, `placeholder`, `type-superseded`, `value-geo` (5 decimals) and `value-price-range`.
  - LocalBusiness recommends `priceRange`.
  - `structured-data.md`: retired types are no longer reported, breadcrumbs show on desktop only, sale dates, no ranking boost, and ContactPage and SaaS rows.
- **Content.**
  - The crawler flags `desc-mismatch`, `desc-brand-tail`, `templated-desc` and `stale-guide`. It adds `templatedDescriptions` and `keywordUse`, plus CJK title width and 11 more obsolete tags.
  - `content-scan.mjs` lists every claim with a source near it, finds more claim kinds and hidden characters, flags stale data, and has `--fail-on`.
  - The opt-in `examples/hooks/reading-ease.yml` fails CI below the owner's reading-ease pass mark.
- **Guides.**
  - Competitor analysis (its own yes, `competitors`).
  - A one-page intent review with a wireframe.
  - A cluster map and cluster briefs.
  - Fuller briefs.
  - Comparison, case-study, hybrid and language-version page guides.
  - Publisher rules BLOG-08 and BLOG-09, and SaaS watch SVC-09.
  - An invented "every 3–6 months" re-check is removed.
- **Links.**
  - `newLinks` and `noNewLinks`.
  - `unlinkedPages` (pages no other site links to).
  - A `reciprocal` kind in `worthALook`.
  - backlinks.mjs records each link's text and nofollow, sites whose links are all nofollow, and page-level nofollow.
  - The crawler counts `linksToOtherSites`.
  - New `commoncrawl.mjs`: the site in Common Crawl's newest crawl, and whether saved copies of known linking pages link to it. `--rank` streams the web graph's ranks file (stops at the domain or 500 MB, stores nothing, reused for 90 days) for the domain's harmonic-centrality and PageRank positions, or "not in the top N".
- **Connections.**
  - New `rdap.mjs` (domain age, no key), plus Moz and the YouTube Data API in `connect-keys.mjs`.
  - Bing per-page and sister-site links.
  - Matomo and PostHog splits and daily trends, with `test matomo|posthog`.
  - Search Console property totals, URL Inspection's `crawledAs` and `referringUrls`.
  - GA4 detail with the "AI Assistant" channel.
  - `gsc-import.mjs --ai-google/--ai-bing`.
  - The EU click-rate and Consent Mode notes.
- **Fixed facts:**
  - LOCAL-09 allows practitioner and department profiles, as Google's guidelines do.
  - LOCAL-06 never asks a service-area business for its home address.
  - Claude-User honours robots.txt.
  - `indexnow.mjs` reads gzipped sitemaps.
- **Shop.**
  - Merchant-listing checks (SHOP-05): `product-image-missing`, `product-price-zero`, `product-price-expired` (a `priceValidUntil` in the past), `product-currency-invalid` (not ISO 4217), `product-availability-invalid` (not one of schema.org's values), `product-brand-placeholder` ("N/A" and the like) and `product-adult-unlabelled`.
  - `product-h1-reused` (CONTENT-04): 3 or more product pages share an H1 that names none of their products.
  - `schema-check.mjs` notes EU energy labels without their EPREL code.
  - `productFields` counts the products that give each recommended field, information only.
  - New SHOP-09 (product pages answer the buyer's questions). SHOP-08 covers the feed's AI-content fields, ACP and x402.
- **Images and speed.**
  - New checks: `img-alt-quality` (CONTENT-08), `image-preloads` and `hero-no-fetchpriority` (PERF-03), `prerender-hint` (PERF-09) and `image-over-500kb` (PERF-08, medium; `heavy-image` now covers 200–500 KB).
  - New MEDIA-07: image credits and AI labels, read from the files. `images.mjs --label-ai` writes the IPTC AI label without re-encoding the image, as a dry run until `--yes`.
  - `media`: the lab LCP element, server response times, deep or wide pages, image credits and caching, and Lighthouse medians.
  - `speed` adds each metric's share of good and poor visits, FCP, TTFB, the data's period, 4-week averages, and tablet and home-page trends. `lighthouse` adds passed counts and the version, and `--lighthouse 20` runs it on that many pages.
  - All of it shows in a collapsed "Speed and image details" panel, information only.
- **Rendering.**
  - With outside checks on, the render sample is loaded again: `render-adds-text` (REND-01), and new REND-11 with `mobile-menu-closed` and `mobile-ad-density`.
  - Browser errors, the H1 and a button on the first screen, hidden text and jump links go in `renderSample`, information only. Login and paywall screens aren't compared.
  - Whole-page, 1920×1080 and tablet screenshots, and `--clean-screenshots` for copies without cookie bars.
  - `--render-page` with `--render-steps` renders one page the owner picks (`renderedPage`). It only scrolls, clicks and waits.
  - A collapsed "What the browser saw" panel.
- **Local businesses.**
  - The crawl tells a storefront from a service-area or hybrid business (`localBusiness`). `nap-not-shown` skips a street address a service-area business hides.
  - New `osm.mjs`: businesses of the same kind nearby (Overpass) and an address check (Nominatim), from OpenStreetMap with its credit. No key, and a dry run until `--yes`.
  - New LOCAL-15 (a page for every location, linked from the store locator) and LOCAL-16 (opening hours on the page).
  - Business Profile guidance on descriptions, attributes, links, video and performance numbers, the FTC review rule and review replies that keep clients' secrets.
- **AI search.**
  - `aiBots`: each AI crawler allowed or blocked by robots.txt. `content-signal-placement` (MAP-06, low) flags Content-Signal lines crawlers won't read.
  - `click-only-elements` (AI-05, low), and `landmarks` lists pages without main, nav, header or footer.
  - The AI agents note lists OAuth metadata files (RFC 9728, RFC 8414).
  - `--ai-bot-probe` (its own yes) asks a few pages again as AI search crawlers. A refusal is `ai-bot-refused` (MAP-06, needs-decision).
  - `log-scan.mjs` knows OAI-AdsBot, Google-Agent, Google-GeminiNotebook, Google-CloudVertexBot and GoogleMessages. `--verify-ips` (its own yes) checks visits against the vendors' published IP lists (`ipCheck`).
  - Lighthouse 13.3's Agentic browsing checks (`lighthouse[].agentic`), information only.
  - All of it shows in a collapsed "AI crawlers and agents" panel.
- **Since last audit, history and schedules.**
  - `seo-diff.mjs --history` compares with the newest crawl in `seo-audit/history/`, files the new one there, and adds a `timeline` of every crawl. `--fail-on-regressions` exits 1 for scheduled runs.
  - New kinds: `h1-changed`, `h2-changed`, `hreflang-changed`, `schema-retired-removed` and `section-shrunk`.
  - A section crawl no longer lists the pages it left out as gone or added.
  - Smaller page-length changes count: 50 words and a third fewer, or half as many again.
  - `google-updates.mjs --blog` adds the Search Central blog's posts in the period.
  - New `examples/scheduled-runs.md`.
- **Report and setup.**
  - `render-report.mjs --pdf` prints a PDF with the installed Chrome or Edge.
  - A score for each page, labelled as SEO Supervisor's own, not Google's. "How this score works" says the same of the site score.
  - The renderer ends with a receipt for the chat.
  - New `dashboard.mjs` (`npx seo-supervisor dashboard`) puts several sites' scores side by side.
  - New `doctor.mjs` (`npx seo-supervisor doctor`), a read-only readiness check, and `troubleshooting.md`.
  - `SEO_SUPERVISOR_HOME` moves the settings folder, and `SEO_SUPERVISOR_CLIENT` keeps each client's logins apart.
  - `google.mjs connect --paste` signs in on a server.
  - `npx seo-supervisor --with-browser` adds Chrome for Testing, and `--zip` makes a zip to upload to claude.ai.
  - The profile gains Goals and Connections sections.
- **Share previews.** New checks `twitter-card-missing` and `twitter-card-invalid` (META-04, low). `og-missing` also names `og:description` when a page has no description at all.
- Setup and fix offer each connection once; a skip is listed under Limits and never changes the score. Keys are typed at a hidden prompt in the owner's own terminal, never in chat; Google sign-in prints its link for agents (`--print-url`, `~/.seo-supervisor/pending-signin.txt`). Search Console findings flag only pages Google really excluded; pages Google doesn't know yet are notes.
- **Fewer false findings:** the log scan needs 5 server errors and 1% before a finding, and repeated 404s become findings only for pages the site links to; sitemap priority/changefreq tags are a note; IndexNow refuses a key file that redirects to another host.
- **Off-site presence for AI answers:** with outside checks on, the agent looks the brand up on Wikipedia, Reddit, YouTube, LinkedIn and directories, and reports gaps as owner decisions.
- **Faster, offline tests.** `npm test` never starts Chrome and never contacts the internet. An offline guard (`test/offline.mjs`) refuses any outside connection, DNS lookup or browser start, and fails the run if one is tried. A 2-minute test timeout stops a stuck test. The Chrome tests run separately with `npm run test:browser`. The fast suite takes about 40 s.
- **Fixed:** closing Chrome no longer keeps the crawler or the report running for 5 s after its work is done.
- **Golden outputs** for the fixture crawls and a report that fills every panel (`node test/golden/update.mjs`), and a crawler benchmark (`node test/bench/run.mjs`).
- **Headless Chrome no longer contacts Google by itself.** Every Chrome the skill starts (renders, phone and desktop loads, share cards, the PDF report, Lighthouse) runs with Chrome's background services off and metrics reporting off in its throwaway profile. Tested behind a local proxy that refuses everything: no host outside the machine. Edge still contacts a few Microsoft hosts that Microsoft documents no switch for.
- **Lab CLS** is now the largest burst of layout shifts (shifts less than 1 s apart, 5 s at most), as Core Web Vitals defines it, not the sum of all shifts. Lab CLS can drop after updating.
- **Faster Chrome checks.** One Chrome does all the browser checks: each sample page loads once at desktop and once at phone size for both the phone checks and the render checks, and the renders run in the same browser. On a 10-page test site, 12 Chrome starts became 1. Chrome's back/forward cache test runs on 3 sample pages instead of all 10, and the phone, desktop and render loads wait for the page's network to go quiet instead of fixed pauses.
- **Keys in a header.** The PageSpeed, CrUX and YouTube keys are sent in the `X-Goog-Api-Key` header instead of the address.
- **A `CHROME_PATH` that points at no file** now stops with a plain message instead of quietly using the installed browser, and `doctor` reports it. With `--outside`, the crawler checks it before it asks the site anything.
- **One way to read options.** Every script, the crawler, `google.mjs`, `connect-keys.mjs`, `change-check.mjs` and `deploy-check.mjs` included, reads `--name value` and `--name=value` the same way. A stray word is never an option, so a bare `yes` no longer counts as `--yes` (rdap, indexnow, google-updates, images, gsc-import and log-scan took it, and `google.mjs submit-sitemap … yes` used to submit). A misspelt option stops the script with a plain message. The crawler also stops with one plain line (exit 2), before it asks the site anything, on a `--max` or `--concurrency` that isn't a whole number, a `--url` that isn't a web address, or a `--banned`/`--verify` pattern that doesn't work. `--rivals` and `--competitors` both work in rdap and ai-answers, and `--site` works for `--site-origin` in gsc-import and log-scan.
- **Plain error messages.** A missing file, bad JSON or a bad pattern gives one plain line and exit code 2 in gsc-import, content-scan, issues and update-check, not a stack trace.
- **Safer fetches.** indexnow reads a sitemap up to 50 MB, also once unzipped, and reads a sitemap index's child sitemaps only on its own host or at public addresses. schema-check follows a local page's redirects only on this machine unless `--allow-remote`, and stops after 30 seconds or 50 MB. backlinks and commoncrawl show the proxy note before they contact anything.
- **The secret hider** also hides logins in web addresses, `#access_token=`, GitHub, Slack, Stripe, AWS, PostHog, Perplexity and `sk-` keys, Slack webhook addresses, and other people's home folders with a space in the name.
- **GitHub issues:** without `--ids`, the run says how many won't-fix findings it left out.
- **The installer's `--help`** lists `deploy-check`, `issues` and `--agents`.
- **Internal: the big files are split into modules,** with no change in what they do. `seo-crawl.mjs` (2,730 lines → 549) keeps its flags, stage order and output; the catalog, fetching, page reading, the crawl queue and the checks moved to `scripts/crawl/`, `scripts/checks/` and `scripts/lib/`. `render-report.mjs` (1,800 → 125) is the command line plus an importable `render()`; the report lives in `scripts/report/`. `connect-keys.mjs` (971 → 240) and `google.mjs` are split into `scripts/keys/` and `scripts/google/`, and `change-check.mjs` and `deploy-check.mjs` no longer load the Google sign-in code. Shared helpers for options, errors, Retry-After, private addresses and private files are in `scripts/lib/`.
- **Safer crawling.** Every answer is read up to 10 MB once unpacked (our own limit), so a page that never ends, or a small gzip file that unpacks to gigabytes, can't fill the memory: on a 1 GB gzip bomb the crawl now peaks at about 120 MB, where it took 2.2 GB. Such a page gets a note and an `html-over-2mb` finding. Requests that leave the crawled site, and `deploy-check.mjs`'s redirects and sitemaps on other hosts, connect only to the address the private-address check approved, so a site name can't pass the check and then point at a private address (DNS rebinding). The crawler uses the same private-address test as the other scripts.
- **Faster crawls.** Each page is read once and its parts shared by the checks, and pages asked again for the Googlebot and AI-crawler comparisons get a light read: about 35% less CPU in the crawl phase on a 500-page test site. Page records no longer hold on to each page's HTML, 40% less memory per record. Each image is asked for once, however many checks use it. The old-URL list, sitemap files, the site's script files, the Markdown samples and the probes are asked for `--concurrency` at a time instead of one by one, still pausing when the site asks: 200 old URLs on a server answering in 100 ms took 46 s and now take 7 s. On this machine (localhost) the crawler asks for 8 pages at once by default, 4 on any other server, and `--concurrency` still wins.
- **The bot probes come last.** The Googlebot comparison now runs next to the AI-crawler probe, after every other request to the site, so a firewall that bans the address can't spoil other checks. The slow-down and blocked-address notes count both.
- **Redirects:** pages follow up to 10 redirects, as Google's crawlers do (it was 5); robots.txt still stops after 5, as Google does there.
- **Retry-After given as a date** is read properly. The crawler reads every HTTP date form as UTC, so a 429's pause lasts as long as the site asked (30 s at most, our own limit). connect-keys says how many seconds to wait, and Google's one retry waits that long (30 s at most) instead of 2 s.
- **Bot challenges.** A page that answers with a Cloudflare or AWS WAF bot challenge isn't read as a page or reported as broken; a note says how many weren't checked and how to let the crawler through.
- **Cloudflare's `/cdn-cgi/` addresses** (email protection and the like) aren't crawled as pages.
- **Broken own files.** The site's own images, scripts and stylesheets that answer with an error are reported (`own-file-broken`, CRAWL-07, medium).
- **Broken links count against the page that holds them.** `broken-internal-link`, `link-to-redirect`, `link-fragment-missing` and `outbound-broken` name that page, with the broken target in the detail, so page scores point at the page to fix.
- **robots.txt is read as Googlebot reads it.** The blocks-the-whole-site, blocked-assets and sitemap-URL-blocked checks, and `deploy-check.mjs`, follow Googlebot's own group when it has one, else `User-agent: *`, never both. deploy-check no longer fails when only `User-agent: *` is blocked and Googlebot has its own group; it warns instead.
- **Sitemap checks.** New: a `<loc>` that isn't a full URL (`sitemap-url-invalid`), a sitemap file with no URLs (`sitemap-empty`) and a listed sitemap file that doesn't load (`sitemap-unreachable`). `sitemap-noncanonical` now really runs. A broken `Sitemap:` line no longer hides the real sitemap at the usual paths. lastmod is flagged when 90% of the dates share one day. Retired image and video sitemap tags get a note. A sitemap with a long run of spaces can no longer stall the crawl.
- **Severities.** No sitemap on a small, well-linked site is now low (`sitemap-missing-small`), as Google says such sites may not need one; a missing robots.txt is low.
- **Soft 404s.** A made-up URL is also tried in each top section, a 200 page whose title or heading reads like an error page is flagged (`soft-404-page`), and a made-up URL that answers 200 with noindex is low (`soft-404-noindex`).
- **Two checks now have a second, low case:** `sitemap-missing-small` beside `sitemap-missing`, and `soft-404-noindex` beside `soft-404`. Compared with an older audit, such a finding may show once as one fixed and one new. A setting for the old id doesn't cover the new one.
- **Old URLs.** Many old URLs redirecting to the home page or to one other page are flagged (`old-urls-same-target`), which Google may treat as soft 404s.
- **Cloudflare.** Its managed robots.txt block (`# BEGIN Cloudflare Managed content`) is recognised, as well as Bot Preference Sync, in any case.
- **Canonicals (URL-04).** The canonical is also read from the HTTP `Link` header. A canonical only in the `<body>` counts as missing, since Google accepts it only in the `<head>`. A header and a link element that name different URLs are reported as more than one canonical, and a relative canonical gets the new low `canonical-relative`.
- **Head tags (REND-08).** The head ends where Google stops reading it, at the first element a head can't hold, such as an `<img>` or `<iframe>`; a title, description, canonical, robots or hreflang tag after it is reported.
- **hreflang to the site's own other address.** A link to the site's own host over `http://` or the other `www` host is now a bad target (`hreflang-bad-target`), not another site left unchecked.
- A crawl started on a deep page (`--max 1`) no longer judges it as the home page. On a local crawl with `--site-origin`, full links to the public site count as links within the site.
- **Entities in titles are measured right.** The crawler decodes the named references titles use (`&ndash;`, `&rsquo;`, `&hellip;`, accented letters such as `&eacute;`) and numeric ones, with one decoder and one attribute parser for every page check, so "Pricing &ndash; Acme" is no longer counted 6 characters too long.
- **Headings, short pages and long titles follow Google's own words.** `h1-count` is now two low findings, `h1-missing` and `h1-multiple`, and a settings.json that turns `h1-count` off turns off both. `heading-skip` is low and says heading order matters to screen readers, not to Google Search. `thin-page` and `title-long` are low: Google sets no word count and no title length limit, and 150 words and 60 characters are our own lines.
- **Orphan pages are split.** `orphan` (medium) is a sitemap page no other page links to; a page linked only from menus, footers or sidebars is the new low `nav-only-links`. LINK-01 is low in its rule, as the crawler already had it.
- **Near-duplicates check every page,** not only the first 400, and faster: on the 2,000-page benchmark the step takes 0.7 s for all pages, against 1.9 s for the first 400 before.
- **How to tell it worked.** `grow.md` has a row for each rule area: the number to watch, where to see it, which way it should move and when. Each grow-plan item and each fixed finding gets a Watch line.
- **Business types come from schema.org's type tree.** One test (`scripts/lib/business.mjs`) decides what counts as business schema. A home page marked up as a Bakery, HairSalon, MedicalClinic or any other Organization subtype no longer gets `org-missing`, and the address check (LOCAL-05), store-wide shipping and returns, site identity and the trust view read them too. A bare `Service` no longer counts as the site's organization.
- **Site identity (SCHEMA-02).** A relative `@id` such as `#organization` is read against the page it's on, so it no longer passes as one node on every page.
- **Self-serving ratings.** New `rating-self-serving` (SCHEMA-04, low): a rating or review of the site's own business in its schema. Google's review snippet guide makes those ineligible for stars.
- **Return policies.** `schema-check.mjs` asks for `merchantReturnDays` with a finite return window and `returnShippingFeesAmount` with a return shipping fee. An Organization's return policy needs `applicableCountry` with `returnPolicyCategory`, or `merchantReturnLink`, as Google's return policy doc sets them.
- `schema-check.mjs` reports `review-target-conflict` under SCHEMA-01, as the crawler does. Its shared checks moved to `scripts/checks/schema.mjs`, and `schema-check.mjs` still exports them.
- LOCAL-03 no longer gives a target number of city mentions: Google's spam policies call blocks of city names keyword stuffing.
- **One AI bot list.** `scripts/data/ai-bots.json` now drives the robots.txt table, the `ai-bots-blocked` finding, `log-scan.mjs`'s bots and IP lists, and the `--ai-bot-probe` user agents, so they can't disagree. `ai-bots-blocked` names each bot the table shows as blocked by its own group (or the vendor's second name, such as `YandexAdditional`), so blocking `MistralAI-Index` is now flagged. Anthropic's old `anthropic-ai` and `Claude-Web` names, which its crawler page no longer lists, are gone. Mistral is "Mistral AI" everywhere.
- **New AI bots:** Meta's `Meta-WebIndexer` (Meta AI search) and `Meta-ExternalAds` (advertising), from Meta's crawler page. `YandexAdditionalBot` reads only a group that names it, as Yandex's robot table says, so `User-agent: *` no longer shows it as blocked.
- **AI search wording:** blocking Google-Extended doesn't remove a site from AI Overviews or AI Mode (AI-02 and the `ai-bots-blocked` text, citing Google's Search generative AI control page). Preferred sources need the site included in Search generative AI features, and only domains and subdomains count (AI-06). The rendering rule no longer says most AI crawlers don't run JavaScript: their makers don't document it.
- **Render comparison names what JavaScript adds.** It reports the JSON-LD types and the words that appear only after JavaScript, so swapped text or a swapped schema type is caught, not only counts. A title that JavaScript sets or changes is now the low `render-changes-text`, because Google's JavaScript SEO basics say that's fine; canonical and robots changes stay high.
- **One REND-01 finding per page:** a page reported `client-rendered` no longer also gets `render-adds-content`.
- **lazy-lcp uses Chrome's own LCP check.** On pages a PageSpeed or Lighthouse lab run loaded, it follows Chrome's answer instead of guessing from the first image (often a logo). New low `lcp-not-discoverable`: the LCP image starts loading only from CSS or a script.
- **Font swap warning.** PERF-03 says `font-display: swap` can make text jump, and suggests `optional` or a size-adjusted fallback (web.dev).
- **HSTS.** A missing Strict-Transport-Security header is `no-hsts` with or without `--check-live`, and its max-age, subdomains and preload are read once. The HSTS findings no longer point at the preload list, which hstspreload.org doesn't recommend; the one-year line is labelled our own, and the fixes raise max-age in stages.
- **Report-Only CSP.** A `Content-Security-Policy-Report-Only` header alone no longer counts as a CSP: it blocks nothing.
- **Fixed: `server-known-holes` can be turned off in settings.json** without an "isn't a check" warning; `image-missing` and `adult-unlabelled` there now mean `product-image-missing` and `product-adult-unlabelled`.
- **Old check names keep working.** A check that's renamed keeps its old name in settings.json and in older audits: the report applies the setting to the new name and asks you to rename it.
- **Rule titles match the rule docs** (META-03 is "All metadata comes from one helper").
- **Findings read the same in every script:** "Found on" or "N cases, for example", with web addresses as code.
- **Safer crawler output.** Text from the site in notes (robots.txt lines, addresses, URLs) is quoted and cut to 80 characters, and every note and not-checked reason has secrets and keys hidden.
- **Exit codes agree.** When Google says no (no access, a quota, a refused sign-in) or can't be reached, `google.mjs` and `change-check.mjs` exit 1 and say so on stdout, as `connect-keys.mjs` does; bad input is still 2. `connect-keys.mjs status` exits 1 when no key is set, as `google.mjs status` does when nothing is connected.
- **Private files, honestly.** `keys.json` and `google.json` are made readable only by your user account (on Windows through the file's own access list), and the message says so only when that worked.
- **A key typed on the command line:** `connect-keys.mjs set <service> <key>` still works, but warns that the key stays in your shell's history.
- **Search Console:** `--days` must be a whole number from 1 to 480 in `google.mjs` (it rounded 90.7 to 91), as in `connect-keys.mjs`. The brand and non-brand split is compared with the period before, with a note when other searches fell while brand searches hid it.
- **Traffic by page.** Tracking parameters (`utm_*`, ad click IDs, Merchant Center's `srsltid`) and the other trailing slash no longer split a page's numbers: in `google.mjs fetch` and `change-check.mjs`, and in the report's Search Console, Bing, analytics and Clarity lines on findings.
- **Safer report links.** Only a full `http://` or `https://` address becomes a link in the report, on the page and in the Markdown: evidence, the site's address, the authority score's credit, Google's update and Search Central links, and plan drafts (a draft may also be a plain path next to the report). A `javascript:`, `data:` or `//host` address shows as text. The page also carries a strict Content-Security-Policy: only its own two scripts run, and it loads nothing from anywhere.
- **Markdown escaping.** Everything the Markdown report takes from the audit file is escaped with one set of rules: notes, not-checked reasons, passed checks, decisions, why and fix, fix summaries, the one-line summaries, paths, the site's name and address, and the plan. Text quoted from a page can't become a link, an image or a tag. The agent's own `code` and **bold** stay. GitHub issues use the same rules, so bold now shows there too.
- **Dates.** A date like 2026-11-17 now shows as that day on every computer; west of UTC it used to show the day before. Other times show in UTC. This holds in the report and the dashboard.
- **Lighthouse, once.** A failed accessibility audit is listed only under "Lighthouse's accessibility checks", not also in "Lighthouse details".
- **Dashboard.** It uses the report's own score summary, so its scores always match the reports.
- **render-report.** The audit file can come anywhere among the options (`--out x.html audit.json` works). A misspelt option stops it. A missing or broken input file gives one plain line and exit code 2. A failed PDF exits 1.
- **Sturdier report.** One bad URL in the lab speed, LCP or Lighthouse data no longer stops the whole report.
- **Inside the report.** Each Overview panel is drawn from one view model, so its page and Markdown versions can't drift. "How this score works" is written once, and a dead CSS rule is gone.
- **Fixed before release** (from the round's final review):
  - An off-site answer compressed with gzip, deflate or br that stalls or drops halfway now fails once the request's time is up, instead of hanging the crawl.
  - Image, stylesheet, script, icon and sitemap reads wait out the crawler's slow-down and ask again after a 429 or 503, like page reads. A file still busy after that is noted as not checked, never reported as broken, and a rate-limited sitemap's URLs are no longer lost.
  - Sitemap files are read 2 at a time at most (our own limit), so huge sitemaps can't hold 1 GB of memory, and agent files (`/.well-known/…`) are read up to 1 MB once unpacked (our own limit).
  - Site text in the sitemap, hreflang-target and jump-link notes is quoted and cut short, like the other notes.
  - A site whose home page address redirects (for example `/` to `/en/`) gets its home page checks again: Organization and WebSite schema, and the favicon.
  - `--help` and `-h` print each script's usage and exit 0 again.
  - The secret hider no longer hides crawled addresses that only look like keys (such as `/blog/sk-guide-…`).
  - A crawl that reads no pages (a site that's down) reports the plain "No XML sitemap found", not the small, well-linked site's version.
  - In an audit made before this version, an "exactly one H1" finding reads as "no H1" or "more than one H1" by its pages, so a setting for either applies.
- **Two new commands.** `/seo-watch` answers "what changed?", "did my change help?" and "did a Google update hit us?", and shows a dashboard for several sites. It writes only to `seo-audit/watch/`, so the audit's own files stay as they are, and it offers the deploy check in CI and scheduled runs. `/seo-connect` runs the readiness check first, then shows each data connection and offers to connect the missing ones. Keys are typed at a hidden prompt, never in chat.
- **The other eight commands are up to date:**
  - `/seo-audit https://site/page` checks one page. The audit ends by offering connections, GitHub issues, the AI answer check and, for local businesses, the geo-grid.
  - `/seo-launch` covers IndexNow, the deploy check and site moves: old-URL tests, many old URLs landing on one page, Change of Address, and backlinks after the move.
  - `/seo-review` adds the before/after comparison and the structured data check.
  - `/seo-fix` asks first before setting AI crawler policy or merging and unpublishing pages.
  - `/seo-brief` gets the intent approved before reading search results, and uses keyword ideas.
  - `/seo-grow` judges "did it help?" with the change check, and lists the ideas it left out and why.
  - Setup's boundary with fix is written down.
- **Plain requests find the right mode.** SKILL.md routes requests like "is ChatGPT citing me?", "where do I rank around town?", "did my change help?", "is my setup OK?" and a page URL. Each command names the neighbour to use instead, and the skill's description names the questions it answers. In agents without the commands, the skill tells the owner what to ask in words.
- **Fewer permission prompts.** As a Claude Code plugin, each command pre-approves the scripts it runs, named one by one, for that turn only. Each command names the exact script path its pre-approvals match, so they apply in the plugin; installs made with npx ask before each script, as before. The update check is pre-approved only as the bare weekly check: turning it on or off asks. Scripts that send or write outside, or cost money, still ask. Fix, rewrite and setup run only when the owner types them.
- **`--help` everywhere.** `seo-crawl --help` now lists every option, grouped (basics, scope, outside checks, data inputs, output). The dashboard, seo-diff, og-card, doctor and update-check scripts answer `-h` and `--help` with their usage and run nothing. A misspelt option in the dashboard, seo-diff, og-card or doctor now stops with a plain message instead of being ignored.
- **Every result is shown.** The report draws six results it used to leave out: server logs (bots, AI and Google referrals, repeated 404s), the brand-search trend, top searches and pages, keyword ideas, Google's index verdict on key pages, and the schema types on each page. For information-only data the audit lacks, it reads the result files in `seo-audit/` itself. A file for another site, more than 30 days older than the audit's crawl, or unreadable is listed under "Not shown" on the Limits tab, so no panel vanishes without a word. Each panel and search line takes its data and its period from one source, the audit or one result file. A result file with no date of its own says its date is when it was saved. None of it changes the score.
- **The report leads with action.** The Overview holds the verdict and score, Fix first (up to 5 code fixes, each with its `/seo-fix` line), Needs you (up to 3 owner tasks or decisions), what's moving the score, a one-line scope and the key numbers. Fix first and Needs you never share an item: a finding the audit lists a decision for is the owner's, and a won't-fix finding is in neither list. A decision that no finding carries links to the Decisions tab, and each decision counts once. Every information panel moves to a Search & AI, Speed, Links or Site & content tab, shown only when it has data, with duplicates merged into one box. The audit timeline and the change check join Since last audit, which sits after the topic tabs. Every open finding ends with its next step, and the Markdown follows the page's order, with findings near the top.
- **The guard.** A hook asks the owner before risky SEO actions: the scripts' `--yes` and other outside calls, a noindex, robots.txt and AI crawler rules, redirects, removing pages and canonicals. It also stops API keys pasted in chat. Modes: ask (the default), block and off. After its own error it still answers "allow" in the agent's own format, so an agent that blocks on empty output isn't stuck.
  - The crawler's other outside flags (outbound links, other sites' hreflang, the AI bot probe, desktop, render all, Lighthouse) ask until `outsideChecks.approved` lists their check. So do `--render-page` on another site and `--psi-endpoint`/`--crux-endpoint`.
  - The guard sees through `timeout`, `stdbuf`, subshells, `$( )`, `bash -c`, `powershell -Command` and `cmd /c`, and asks when a guarded script gets a variable argument.
  - Changing the guard's own settings file to weaken it asks, by an edit or from the shell.
  - `Rename-Item`/`ren`, `cd … &&`, `git -C`, `mv -t`, Next.js middleware and proxy redirects, the `{ canonical }` shorthand and template files (.ejs, .twig, .pug, .jinja, .j2, .cshtml, .tmpl) are covered.
  - Prose about robots no longer reads as a noindex. A one-line page asks only when its canonical changes.
  - Long lines can't stall the hook.
  - A bare 32-character hex key (Bing's, Matomo's) is caught in chat when a word like key, token, api, secret, bing or matomo sits just before it, so a commit hash or an MD5 isn't. One piped into `connect-keys set` is refused too.
  - Emptying a page from the shell asks like deleting it: `> page.html`, `: >`, `echo "" >`, `truncate -s 0`, `Clear-Content`, `Set-Content` or `Out-File` with nothing, `cp /dev/null`, `type nul >`. Writing real text with `>` is ordinary work and isn't stopped.
  - In Claude Code, the guard reads every Bash and PowerShell command, with no `if` filter in front of it. So a command in brackets (`(rm …)`, `$(rm …)`, backticks or `{ …; }`) or a redirect can't slip past the hook. It adds about 50 ms to each shell command.
- **Claude Code plugin:** `hooks/hooks.json` with the guard, the structured data check after edits and a review reminder that lists only the edits that actually happened (an edit you or a permission rule refused isn't listed); the `seo-auditor` and `seo-reviewer` subagents; settings for the site address and the guard mode.
- **The guard in other agents.** The installer adds the guard to the hooks of Codex, Cursor, GitHub Copilot, Devin and Cline (its CLI, SDK and Kanban; not yet its VS Code or JetBrains extension, which don't run plugins), next to any hooks you already have. Where the agent can show a yes/no box (Cursor's shell commands, Copilot CLI, Cline) you're asked; elsewhere the step is stopped with the reason, and the AI asks you in chat. Codex runs a new hook only after you trust it in `/hooks`. `--no-guard` skips it.
  - The guard's path is always quoted for each agent's shell. A home folder like `C:\Users\D'Souza`, `A&B` or `x(1)` no longer makes GitHub Copilot deny every tool call, or quietly switches the guard off elsewhere.
  - Project installs work when the agent starts in a subfolder, and in a teammate's clone.
  - Copilot's `apply_patch` and `str_replace_editor` edits are checked.
  - Devin's stop works under PowerShell too.
  - Where you keep Codex hooks in `config.toml`, the guard goes there too, so Codex doesn't warn about two hook formats.
  - Your own hook files keep their indent, line endings and BOM. A Cursor hooks file without `"version"` gets one.
- **Commands and subagents beyond Claude Code.** OpenCode, Roo Code, Augment and Gemini CLI get the `/seo-*` commands (Gemini CLI's as TOML). Cursor, OpenCode and GitHub Copilot get the `seo-auditor` and `seo-reviewer` subagents.
- **Uninstall leaves nothing behind.** `--uninstall` removes the skill, commands, subagents and guard entries, and the folders the install made, and keeps your own hooks and files. It says "kept" for a hook file of yours it only took the guard out of, and it also removes the copies v1.x put in Windsurf's and Goose's old skill folders.
- **Non-ASCII home folders.** On Windows, a home folder with a letter outside plain ASCII (for example "José") now gets the whole skill.
- **Agent list:** Windsurf is now Devin (`--agent windsurf` still works), with Devin's skill folders. New: Antigravity. Kiro CLI is now Kiro. Goose uses the shared `.agents` folders. Continue is marked unconfirmed: its docs don't describe skills.
- **Hook examples:** in Cursor's, the structured data check moved to `postToolUse`, and `schema-check.mjs --hook cursor` hands its errors back to the agent as `additional_context`. Codex's gets a `commandWindows` line, since its git-based command fails under cmd, which Codex uses on Windows. Copilot's also runs after `str_replace_editor` edits.
- **Real-site fixes.** The Links tab's "Links from other sites" card no longer holds this site's own links out: they have their own "Links to other sites" card, which says when it lists only the top 5. A score with an open finding (other than won't fix) stops at 99, for the site, its areas and its pages, so 100 always means nothing is left to fix. Bing's noarchive check skips noindex pages, also with `--ignore-noindex`. An HTML sitemap page (`/sitemap`, or titled Sitemap) isn't flagged for menu-only or too many links. A local crawl's missing security headers don't fail the HTTPS trust signal when `--site-origin` is https. LOCAL-05 is in the Local business area, so the Local SEO view shows. The Local panel doesn't tell a plumber, electrician or locksmith that customers come to its address. On the Overview, a closed (mostly noindex) site's scope line gives the `--ignore-noindex` hint, and the blocker cap is said once. Smaller fixes: an area's `<1` points are escaped, "all 37 images … have a cache lifetime" instead of "0 of 37", and "Speed" as the card's title when Lighthouse didn't run.
- **A logo.** A magnifier whose rim is the report's red-to-green score scale, with a check in the lens. It's the plugin icon (`.claude-plugin/icon.png`), and it appears in the README and on the project site's header, favicon and share image.
- **More real-site fixes.** The likely LCP image is the one marked `fetchpriority="high"`, else the first not declared under 100 × 100 px or named as an icon, so a lazy menu icon no longer flags every page. Sitemap files that use `<priority>` or `<changefreq>` get one note between them, and a crawl that stops at `--max` says so once. A `robots.txt` that is really an HTML page is reported as one, and when every page is drawn by JavaScript the skipped checks say so.
- **Report links work without the script.** Links to the Findings, Decisions, Passed and Limits tabs point at the tabs' own ids (`#p-findings`), so a crawler finds their targets; old `#findings` links still open the tab. The sample report now ships the disclosure-policy draft it links to.
- **Known:** `heavy-image` weighs next/image's widest (3840 px) srcset candidate on Next.js sites.
- The schema checker's vocabulary comes from Schema.org (CC BY-SA 3.0); see `NOTICE`.

## 1.2.0 (2026-11-18)

- **`/seo-setup` now takes a site from zero to fully set up in one go.** After building the SEO foundation, it also fixes the audit's other code findings (forms, results output, rendering, speed, headers). Fix mode's usual rules apply: fixed at the root, re-checked, and anything that needs the owner is left as Needs you.
- **The fixes are shown before you approve.** The plan lists them in a new `plan.alsoFixes` field, and the Plan tab shows them as links to the findings, so approving the plan approves those fixes too.

## 1.1.0 (2026-11-18)

- **New `/seo-setup` command** for sites with no SEO yet. It works out what the site is from its own pages, proposes a full SEO plan, stops for approval, builds the technical foundation, drafts copy for the owner to approve, and proves the result with an audit. Re-running it continues from where it stopped. The rules are in `skills/seo-supervisor/planning.md`.
- **A Plan tab in the report** whenever the audit JSON has a `plan`:
  - progress, counts by status, a "Needs your yes" list, the site structure as a tree, and a filterable page table with templates for large page sets
  - the report opens on it while a plan waits for approval
  - the plan also appears in the Markdown twin

  Reports without a plan look exactly as before.
- **The crawler** now records each page's meta description and H1 text, so planned pages can be verified after they're built.
- **Audits** suggest `/seo-setup` when a site has almost no SEO in place.
- **The installer asks where and for which agents.** `npx seo-supervisor` asks whether to install for you or for this project, then shows a checklist of 20 coding agents (Claude Code, Codex, Cursor, Windsurf, Gemini CLI, GitHub Copilot, OpenCode, Grok and more). The ones on your machine are found and ticked. Each agent gets the skill in its own folder, and Claude Code also gets the commands. `--agent`, `--scope` and `--yes` skip the questions. The old `--agents` flag now adds the shared `.agents` folder in whichever scope you chose.

## 1.0.0 (2026-11-18)

First public release.

- **Modes:** `/seo-audit` (read-only audit and report), `/seo-fix` (fixes with re-checks), `/seo-review` (SEO regressions in a diff or PR) and `/seo-launch` (pass/fail gate plus launch-day steps).
- **Rules:** 149 rules across crawling and indexing, URLs and canonicals, rendering, metadata, content, structured data, sitemaps and robots, internal linking, performance, trust and security, AI search, media and launch monitoring. There are extra rules for tools, local business, content, services and e-commerce sites, and guides for Next.js, Rails and SPAs. Facts were checked on 16–17 Nov 2026.
- **Crawler:** zero-dependency, run against a local production build. It covers status codes, canonicals, noindex, titles, headings, JSON-LD, sitemaps, robots.txt, orphans, soft 404s, near-duplicates, redirect chains, security headers and banned or unconfirmed claims.
- **Content scanner:** finds templated copy, reused FAQs, missing fields and unpublished items in JSON, CSV or Markdown content before it becomes pages.
- **Report:** one offline HTML file, dark by default with a light theme switch. It shows a 0–100 health score with area scores, "what's moving your score", the score fixing the blockers unlocks, and "Needs you" labels on owner-only items. It has tabs for findings, decisions, changes, passed rules and limits, and comes with a full Markdown twin.
- **Safety:** an audit never edits anything. Fix mode never edits CMS content, never hides, removes or noindexes pages, and never changes production indexing without the owner's go-ahead.
- **Install:** as a Claude Code plugin, through `npx seo-supervisor`, or by copying the folder.
