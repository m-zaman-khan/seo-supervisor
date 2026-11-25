# Launch and monitoring (LAUNCH)

### LAUNCH-01 · Crawl staging before launch · high
- Run the crawler against staging (with auth through `--header-file`, or a production build on localhost). Zero blockers and zero high findings in CRAWL, URL, REND and MAP before go-live.
- Check the redirect map for the old site: every old URL that has traffic or backlinks 301s to its closest new page in one hop, and nothing that used to get traffic returns 404 (old blog posts, printed short links like `/go/review`). With no list of old URLs, build one with `scripts/old-urls.mjs --site <old origin>`: `--google` (Search Console's pages for the last 16 months, most clicked first), `--sitemap` (the old sitemaps), `--pages` (a Search Console Pages export), `--ga4 <property id>` (GA4's landing pages from every channel, with their sessions), `--logs` (the old site's access logs, plain or `.gz`: each page answered with 200 or 304, most requested first; files, errors, redirects and probe paths like `/wp-login.php` are left out) or `--crawl` (an earlier crawl of the old site: its pages, the images, PDFs, videos, stylesheets and scripts they load or link, which move like pages, the addresses that already redirected there, and WordPress's `/?p=N` shortlinks, which WordPress 301s to each post). Google suggests the sitemaps and the pages that get the most traffic, from server logs or analytics, as the place to start. `--common-crawl` is a last resort, asked only when the other sources found nothing: Google's guide doesn't name Common Crawl, its crawler saves only part of a site, and the domain name goes to index.commoncrawl.org, so it needs the owner's yes. A sitemap file that won't load makes the list incomplete: it says so and exits 1. `--suggest <the new site's seo-crawl.json>` pre-fills each old URL with no new URL yet with a guess marked `suggested: ` (our own, by shared words), for the owner to confirm. Test it with the crawler: `seo-crawl.mjs --urls old-urls.txt` (the old URLs, one per line, or old,new pairs from the redirect map) reports dead ends, chains, redirects to the wrong page and old URLs that don't redirect. Crawl the old site once before the move: the next crawl compares each new page's title, H1, structured data and noindex with its old page. An old URL sent to the home page, or one of many that all land on one other page, loses what it ranked for: send each to its closest match.
- **After a redesign or move:** check that known backlinks still reach a live page (`scripts/backlinks.mjs`, a dry run until the owner's yes).
- **Moving to a new domain:** after the 301s are live, crawl the new site with `--urls old-urls.txt --old-origin <old domain>`: each old URL is asked on the old domain, and on its http:// and www forms, and must 301 to the same path (or its new URL in the map) on the new one. Then submit Change of Address in Search Console for every variant of the old domain (www, non-www and each subdomain), even ones not in use, each verified there, and keep the redirects at least a year. It isn't needed for http to https, www to non-www on the same domain, or path changes (Google's site move guide, variants added 17 Jun 2026).

### LAUNCH-02 · Launch day · high
1. Switch the indexing variable on and run the production noindex check (CRAWL-03).
2. Confirm `http` → `https` and the host redirects (URL-03).
3. Submit the sitemap in Search Console and Bing, and ping IndexNow (`scripts/indexnow.mjs`, after deploy and with the owner's yes).
4. Run URL Inspection on the home page, the main hubs and the 10 most important pages, and request indexing. Not Google's Indexing API: it "can only be used to crawl pages with either JobPosting or BroadcastEvent embedded in a VideoObject" (job and livestream pages; Indexing API quickstart, updated 7 Nov 2026).
5. Re-run the crawler against production with `--concurrency 2`.
6. Add the deploy check to CI: `scripts/deploy-check.mjs --site <origin>` after each deploy, about ten seconds, failing on a blocker (home page down or noindex, robots.txt blocking Googlebot, the certificate expired or about to). It warns when a made-up URL at the root or in a top section answers 200 (CRAWL-05; `--404-paths` picks the sections). A robots.txt sent with a `Cache-Control` max-age over a day gets an information line: Google caches robots.txt "for up to 24 hours" and may keep it longer or shorter by its max-age (Google's robots.txt spec, "Caching"), so a fix can take longer to reach Google. It doesn't replace the audit.
7. Check the staging copy is out of search: `scripts/deploy-check.mjs --site <origin> --staging <staging URL>` warns while it still answers 200 with no login and no noindex (CRAWL-04).

### LAUNCH-03 · The build fails on SEO regressions · high
- **Check:** CI config.
- **Pass:** a content or route validator runs in prebuild or CI and fails on:
  - duplicate or wrongly sized titles and descriptions
  - not exactly one H1, or skipped heading levels
  - FAQ schema without a visible FAQ
  - links to unknown or unpublished slugs
  - orphan pages
  - near-duplicate intros
  - reused FAQ questions
  - placeholder and banned strings
  - a slug changed without a redirect
- When a rule fires, rewrite the content; never weaken the rule. After each production deploy, `scripts/deploy-check.mjs` is the quick tripwire (LAUNCH-02 step 6).
- **The full crawl as a CI gate:** crawl a preview deployment, then render it with `--fail-on`. Without `--fail-on` the renderer's exit code never depends on the findings.
  - `--fail-on high` exits 1 while any finding at high or worse is open (the levels are blocker, high, medium and low). Rule IDs and check ids can be added (`--fail-on high,TRUST-07,cert-expiring`): each fails while it's open, and also when the crawl couldn't check it, so a skipped check never passes by default.
  - It exits 2 when the audit couldn't run (the crawl read no pages), and prints every reason on one line.
  - `--format github` also prints each reason as a GitHub Actions error annotation, at the finding's file and line when its evidence has one (GitHub's workflow commands, where both are optional). `deploy-check.mjs --format github` prints its blockers as errors, its warnings as warnings and its information lines as notices.
  - Won't-fix findings never fail it, and `seo-audit/settings.json`'s check settings apply. A crawl in CI isn't reviewed by an agent, so turn off or lower a check there if the site means it (a noindex section, say), rather than dropping the gate.
  - A static site needs no preview: after the build, crawl the folder with `seo-crawl.mjs --dir out` (the host's headers, redirects and HTTPS are then not checked).
  - A GitHub Actions step, after the preview is up (`PREVIEW_URL` is the preview's address):
    ```yaml
    - name: SEO gate
      run: |
        node .agents/skills/seo-supervisor/scripts/seo-crawl.mjs --url "$PREVIEW_URL" --site-origin https://www.example.com --out seo-audit/seo-crawl.json
        node .agents/skills/seo-supervisor/scripts/render-report.mjs seo-audit/seo-crawl.json --fail-on high --format github
    - uses: actions/upload-artifact@v7
      if: always()
      with:
        name: seo-report
        path: seo-audit/
    ```

### LAUNCH-04 · Measure what visitors do · medium
- Analytics events on the actions that matter (form submit, tool run, call click, add to cart, next-step link clicks). Never send what a visitor typed, secrets or scanned domains. Tool sites: use the event list in TOOL-12.
- **Mark them as key events:** with Google connected, `google.mjs fetch` lists the events the GA4 property marks as key events. None marked is a note and a report line, since every page's key events then read 0. Mark the actions that matter under Admin → Data display → Events (Mark as key event); they count only from the day they're marked (support.google.com/analytics/answer/13128484).
- **Search clicks with no Analytics visits:** `google.mjs fetch` lists the pages with 10 or more Search Console clicks (our own line) that Google Analytics has no organic sessions landing on, leaving out PDFs and other files. The Analytics tag may be missing there. Visitors who turn down cookies, and Search Console counting only Google's canonical URL, also leave gaps, so check the tag on each page before acting (developers.google.com/search/docs/monitor-debug/google-analytics-search-console). Information only.
- **Consent Mode (EU):** with Google's Consent Mode, a visitor who declines analytics cookies isn't counted like the others. The basic setup blocks the Google tag until consent, so nothing is collected. The advanced setup sends cookieless pings, which Analytics models only when the property qualifies (support.google.com/analytics/answer/9976101). Either way, Analytics counts fewer search visits from the EU than Search Console counts clicks. Compare trends, not totals, and don't read the gap as lost traffic.
- **Crawler (`analytics-tag-twice`, low):** the same GA4 ID set up in two scripts, or one Tag Manager container loaded twice. Google says the same Google tag configured twice "may cause duplicate data or mixed settings"; fine when the tag's "Ignore duplicate instances of on-page configuration" setting is on. Tags inside Tag Manager aren't seen.

### LAUNCH-05 · Watch Search Console every week · medium
- **Pages report:** "Crawled, currently not indexed" on templated pages usually means thin or duplicate content (CONTENT-04/05).
- Pages that get search clicks and now answer 404, 410 or 5xx (`search-page-dead`, URL-07), or that show in Google Search with nothing on the site linking to them (`search-page-unreached`, LINK-02; a page you don't recognise may be injected), from `google.mjs fetch` beside the crawl.
- **Pages Google didn't show:** with Google connected and a crawl, `google.mjs fetch` lists the sitemap pages open to indexing that had no impressions in the period (`neverShown`), with their internal links in. Information only: link to them from related pages and check them in URL Inspection, but never present the list as pages to delete.
- 404s that have backlinks get redirects. `scripts/links-import.mjs --crawl seo-audit/seo-crawl.json` checks Search Console's Top linked pages and Bing's linked pages against the crawl: one that returns 404 or 410, redirects in a loop, or redirects to the home page is `linked-page-broken` (URL-07).
- **Since last audit:** besides the pages themselves, `seo-diff.mjs` compares robots.txt (`robots-changed`, with the rules that went and came), sitemap listing (`left-sitemap`, `joined-sitemap`), internal links in (`lost-internal-links`: fell by half and by at least 5) and the redirects the crawl met (`redirect-changed`, `redirect-added`, `redirect-removed`), each only when both crawls recorded it. `filesRemoved` lists the site's own images, PDFs and other linked files, videos, stylesheets and scripts that the old crawl's pages loaded or linked and the new crawl's don't, by path (a stylesheet's new `?ver=` is the same file; build-hashed script and stylesheet names aren't listed), only when both crawls were whole. After a move each one needs a redirect too: Google says to "include URLs of embedded content in your site move plans: videos, images, JavaScript, and CSS files".
- Known backlinks still link (`backlinks-gone`, `scripts/backlinks.mjs`, after a redesign or move). For each gone one, ask the site to restore or update the link. If it pointed at a page that moved, 301 the old address to the closest live page.
- Core Web Vitals and enhancement reports.
- Manual actions and security issues.
- **Security warnings:** if traffic drops suddenly or visitors say the browser warned them off the site, check Search Console → Security issues (hacked content, malware, harmful downloads, deceptive pages). Also enter the site at Google's Transparency Report site status (transparencyreport.google.com/safe-browsing/search), which works without Search Console access. Updates can take a few days to reach Search Console. Fix every affected page, then select Request Review in the Security issues report. These are owner checks: report them as notes.

### LAUNCH-08 · Traffic drops are checked against Google updates first · medium
- Before diagnosing a drop as technical, compare its dates with the Google Search Status Dashboard (status.search.google.com). With outside checks on, `scripts/google-updates.mjs` reads it live for the period (`googleUpdates`, one line in the report). With them off, send the owner to the dashboard to check the dates themselves. Don't list update dates from memory: they go out of date.
- Wait at least a week after an update finishes, compare by search type, and expect recovery to take months, through better content rather than technical tweaks.
- **When the drop started:** Google's guide to traffic drops says to compare the drop's dates with its ranking updates and the Search Console data anomalies page (https://developers.google.com/search/docs/monitor-debug/debugging-search-traffic-drops). `google.mjs fetch` reads the daily clicks of the period and the one before, dates the drop (`dropStart`: where the daily clicks split into the two most different averages, kept when the days after lost at least 20 clicks and 30% and the last week is still that low; our own rules), and lists the ranking updates (from `google-updates.json`), data anomalies and crawls of the site within 3 days of it.
- **Where the drop was:** the same guide says to "find out if the change happened only for specific queries, URLs, countries, devices" and to try each search type. `google.mjs fetch` compares the property's clicks by device, by country (the 10 that changed most) and by search type (web, images, video, the News tab, Google News, Discover, Lens) with the period before (`changeBy`), shown in a "Where search clicks changed" panel. Information only.
- **The site's clicks around an update:** with Google connected, `google-updates.mjs --site <origin> --yes` compares up to 4 whole weeks after each update ended with as many weeks before it began, as Google's core updates page suggests ("comparing this week with a week before", after waiting "at least a full week" after it completes; https://developers.google.com/search/docs/appearance/core-updates). It sets the change beside the site's normal movement: the change between the same-length blocks of weeks before the update, over up to 8 comparisons (our own range), and lists the folders, pages and searches that lost or gained most. It says "too early" while an update rolls out and until a full week after it ended is final in Search Console. It shows timing, never a cause.
- **Smaller core updates aren't announced:** Google says it also makes smaller core updates that "are not announced because they aren't widely noticeable" (core updates doc, section added 9 Dec 2025). So a drop with no update on the dashboard can still be one, and a recovery can come between big updates.
- **Search Console impressions in mid-September 2025 (third-party reports only):** Search Engine Roundtable (22 Sep 2025) reports that when Google stopped honouring the `&num=100` results parameter, many sites saw desktop impressions fall and average position rise. It matters only when comparing a period before September 2025 with one after.
- **Search Console reports worth using:** Insights, query groups, the branded-queries filter, annotations, and Generative AI performance.
- **EU click rates around March 2024:** from March 2024, Google changed its results in Europe for the Digital Markets Act: new units pointing to comparison sites, and some features removed, such as the Google Flights unit (blog.google, "Complying with the Digital Markets Act", 5 March 2024). Google expected more traffic to go to large aggregators and less to direct suppliers. Don't compare EU click-through rates from before March 2024 with later ones.

### LAUNCH-06 · The 404 page helps · low
- A real 404 status, noindex, a short message, and links to the main hubs and popular pages.

### LAUNCH-07 · Roll out large sets of programmatic pages in batches · medium
- Publish the highest-value pages first and the rest over weeks, using release flags (CRAWL-11). Watch indexing after each batch before releasing the next.
