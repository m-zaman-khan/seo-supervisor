# SEO report: Limmat Plumbing & Heating (sample data)

`https://www.limmat-plumbing.example` · 1240 pages crawled · Next.js 16 (App Router) · local-business, services, ecommerce · 20 Nov 2026 · fix

Not ready: two blockers hold the score down, the 80 town pages that only swap the town name and a noindex on the home page. The boiler and heat-pump pages are solid & well linked, and this run fixed the staging canonicals and the sitemap host. Fix the two blockers first, then the slow combi-boiler page, the short HSTS header and the long titles; the owner's call on AI crawlers is under Decisions. Everything else is minor.

**SEO health score: 49/100 (Poor).** Not ready: 2 blockers to fix first.

2 rules with a blocker hold the score at 49 until fixed.

**Fix the 2 blockers and the score rises to 86/100 (Good).** The 2 fixes earned **4** points. You'll see them once the blockers are fixed. F-001 needs you: the agent won't change it without your go-ahead.

## In plain words

- **What's wrong:** 2 blockers: 80 town pages differ only by the town name and The home page is noindex.
- **Why it matters:** Google treats pages that only swap a place name as doorway pages and can filter them or hold down the whole site.
- **What to do next:** Let the agent fix F-002, then give your go-ahead on F-001.
- **Going well:** 4 areas pass in full, and 2 earlier fixes are in and checked.

## Fix first

What the agent can fix in code. Each line fixes one.

- **F-002** · Blocker · The home page is noindex · `/seo-fix F-002`
- **F-003** · High · HSTS max-age is one day · `/seo-fix F-003`
- **F-004** · High · The combi-boiler page fails Core Web Vitals (LCP 4.6 s) · `/seo-fix F-004`
- **F-015** · High · 2 pages that get search clicks now answer 404 or 410 · `/seo-fix F-015`

## Needs you

Your call, your accounts or your go-ahead: the agent won't change these without you.

- **F-001** · Blocker · 80 town pages differ only by the town name
- **F-007** · Decision · robots.txt blocks OAI-SearchBot and PerplexityBot
- Decision · Keep the 80 town pages live while they're rewritten?

All 5 are under Decisions, below.

## Area scores

| Area | Score | Open findings | Top issue |
| --- | ---: | ---: | --- |
| Crawling & indexing | 50 | 1 | The home page is noindex |
| Trust & security | 55 | 2 | HSTS max-age is one day |
| Local business | 59 | 1 | 80 town pages differ only by the town name |
| Performance | 65 | 1 | The combi-boiler page fails Core Web Vitals (LCP 4.6 s) |
| URLs & canonicals | 77 | 2 | 2 pages that get search clicks now answer 404 or 410 |
| Accessibility | 80 | 1 | The booking form's date field has no label |
| AI search | 80 | 1 | robots.txt blocks OAI-SearchBot and PerplexityBot |
| Images & media | 80 | 1 | Gallery images use “image1.jpg”-style names and empty alt text |
| Metadata | 80 | 1 | 14 titles are longer than 60 characters |
| Headings & content | 87 | 1 | The heat-pump guide lost its H1 |
| Structured data | 87 | 1 | Product schema has no aggregateRating |
| Internal linking | 90 | 1 | 3 pages are linked from nowhere |
| E-commerce | 100 | 0 | All checks pass |
| Rendering | 100 | 0 | All checks pass |
| Services | 100 | 0 | All checks pass |
| Sitemaps & robots | 100 | 0 | All checks pass |

Checked 1,240 pages against 33 rules · 5 checks couldn't run: see Limits, below.

Open: 14 (2 blocker, 3 high, 1 decision, 4 medium, 4 low) · Fixed: 2 · Rules passing: 20 of 33

Clicks from Google: 4,180 (last 3 months) · Core Web Vitals (real visitors, mobile): pass

## SEO plan

Status: Approved: being built (approved 2026-11-18) · Progress: 57% · 2 already right, 2 to build, 1 built, 1 to create · 2 need you

A local plumbing & heating site with a shop. Setup adds one metadata helper, LocalBusiness and Product schema, and a real `/pricing` page.

After the build, setup also fixes 2 audit findings in code: F-003, F-009.

### Needs your yes

Each needs its own yes; approving the plan doesn't cover them.

- Y1: Redirect limmat-plumbing.example to www.limmat-plumbing.example (One host for every URL)
- /boilers/: Approve moving the boiler FAQ onto the hub

Declined: Y3: Retire the 2025 offers pages
Declined: /offers/: Keep the offers page?

| Page | Type | Status | Target | Title | Description | H1 | Schema | Parent | Needs you |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| / | Home | Already right | plumber zürich | Plumber & Heating Engineer in Zürich \| Limmat Plumbing |  | Plumbing & heating in Zürich | Plumber, WebSite |  |  |
| /boilers/ | Service hub | To build | boiler service zürich | Boilers \| Limmat Plumbing | Boiler service & repair, same day. | Boilers | Service, BreadcrumbList | / | Your yes: Approve moving the boiler FAQ onto the hub |
| /pricing | Pricing page | To create | plumber prices zürich | Prices \| Limmat Plumbing |  | Prices | WebPage | / | Facts: Confirm the call-out price (draft: drafts/pricing.md) |
| /heat-pumps/ | Service page | Built | heat pump installer | Heat Pumps \| Limmat Plumbing |  | Heat pumps | Service | / |  |
| /offers/ | Offers | Already right |  |  |  |  |  | / |  |
| /plumber-{town}/ ×24 | Town page | To build | plumber {town} | Plumber in {Town} \| Limmat Plumbing | Local plumbers in {Town}: jobs, photos & reviews from {Town}. | Plumber in {Town} | Service, BreadcrumbList | / |  |

Intros for new pages (approving the plan approves these words):

- /pricing: Fixed prices for the jobs we do most, from boiler services to gas safety certificates.

## Findings

### F-001 · Blocker · Needs you · 80 town pages differ only by the town name

Status: Open · Area: Local business · Rule: LOCAL-02 · Cases: 80 · Effort: half a day or more

**What's wrong.** Intros and FAQs are one template with `{town}` swapped, so “Zürich” & “Winterthur” read the same; the crawler found 1,204 page pairs sharing over 60% of their main text. Related: CONTENT-04.

**Why it matters.** Google treats pages that only swap a place name as doorway pages and can filter them or hold down the whole site.

**How to fix.** Publish only towns with real local proof (jobs, photos, reviews from that town), each with its own intro and FAQs, in `src/data/towns.ts`. Hold the rest with the publish flag.

Search Console: 310 clicks · 9,800 impressions (last 3 months) on `/plumber-zurich/`

| Where | Detail |
| --- | --- |
| `https://www.limmat-plumbing.example/plumber-zurich/` | 74% shared with /plumber-winterthur/ (the main text and the FAQ); only “Zürich” differs |
| `https://www.limmat-plumbing.example/plumber-winterthur/` | 71% shared with /plumber-uster/ (Winterthur) |
| `https://www.limmat-plumbing.example/plumber-uster/` | 72% shared with /plumber-dubendorf/ (Uster) |
| `https://www.limmat-plumbing.example/plumber-dubendorf/` | 73% shared with /plumber-wetzikon/ (Dübendorf) |
| `https://www.limmat-plumbing.example/plumber-wetzikon/` | 74% shared with /plumber-kloten/ (Wetzikon) |
| `https://www.limmat-plumbing.example/plumber-kloten/` | 75% shared with /plumber-horgen/ (Kloten) |
| `https://www.limmat-plumbing.example/plumber-horgen/` | 76% shared with /plumber-thalwil/ (Horgen) |
| `https://www.limmat-plumbing.example/plumber-thalwil/` | 77% shared with /plumber-adliswil/ (Thalwil) |
| `https://www.limmat-plumbing.example/plumber-adliswil/` | 78% shared with /plumber-wadenswil/ (Adliswil) |
| `https://www.limmat-plumbing.example/plumber-wadenswil/` | 79% shared with /plumber-bulach/ (Wädenswil) |
| `https://www.limmat-plumbing.example/plumber-bulach/` | 80% shared with /plumber-dietikon/ (Bülach) |
| `https://www.limmat-plumbing.example/plumber-dietikon/` | 81% shared with /plumber-zurich/ (Dietikon) |
| `src/lib/towns.ts:214` | intro template only swaps `{town}` |

67 more cases not listed.

**Next step.** `/seo-fix F-001` asks you first: the agent won't change this without your go-ahead.

### F-002 · Blocker · The home page is noindex

Status: Open · Area: Crawling & indexing · Rule: CRAWL-02 · Effort: under 30 minutes

**What's wrong.** The home page sends `X-Robots-Tag: noindex` from a leftover staging header in `next.config.ts`.

**Why it matters.** Google drops a noindex page from search, and the home page carries the brand searches.

**How to fix.** Remove the X-Robots-Tag header from `next.config.ts` for production builds.

Search Console: 1,840 clicks · 52,300 impressions · Bing: 14 clicks · 600 impressions · Google Analytics: 3,400 organic visits · Matomo: 3,100 organic visits · PostHog: 800 organic visits (last 3 months) on `/`

Microsoft Clarity (the 3 days before 20 Nov 2026): 120 sessions · average scroll depth 48% · quick backs in 22% of sessions · rage clicks in 3% of sessions · dead clicks in 6% of sessions · excessive scrolling in under 1% of sessions on `/`

| Where | Detail |
| --- | --- |
| `https://www.limmat-plumbing.example/` | X-Robots-Tag: noindex, nofollow |
| `next.config.ts:31` | headers() adds X-Robots-Tag for every path |

**Next step.** `/seo-fix F-002` fixes it and checks the fix.

**Check the fix yourself.** `curl -s -D - -H 'Cache-Control: no-cache' 'https://www.limmat-plumbing.example/' | grep -ioE -e '^x-robots-tag:.*' -e '<meta[^>]*(robots|googlebot)[^>]*>' -e '^(age|cf-cache-status|x-cache):.*'` It prints the robots meta tags and any X-Robots-Tag header. After the fix, none of them carries the rule this finding names.

### F-004 · High · The combi-boiler page fails Core Web Vitals (LCP 4.6 s)

Status: Open · Area: Performance · Rule: PERF-01 · Cases: 2 · Effort: an hour or two

**What's wrong.** The hero image is a 2.4 MB JPEG loaded lazily; real visitors wait 4.6 s for it. Related: PERF-08.

**Why it matters.** Slow pages lose visitors and rank lower in close calls.

**How to fix.** Serve the hero as WebP at 1,600 px, give it `fetchpriority="high"` and drop `loading="lazy"` in `src/components/Hero.tsx`.

Search Console: 960 clicks · 31,200 impressions · Bing: 9 clicks · 410 impressions · Google Analytics: 1,580 organic visits · Matomo: 420 organic visits (last 3 months) on `/boilers/`

Microsoft Clarity (the 3 days before 20 Nov 2026): 40 sessions · average scroll depth 61% · quick backs in 35% of sessions on `/boilers/combi/`

| Where | Detail |
| --- | --- |
| `https://www.limmat-plumbing.example/boilers/` | LCP 3.1 s, same hero component |
| `https://www.limmat-plumbing.example/boilers/combi/` | LCP 4.6 s (poor), hero.jpg 2.4 MB, loading="lazy" |

**Next step.** `/seo-fix F-004` fixes it and checks the fix.

### F-015 · High · 2 pages that get search clicks now answer 404 or 410

Status: Open · Area: URLs & canonicals · Rule: URL-07 · Cases: 2

**What's wrong.** Found on 2 pages, for example `https://www.limmat-plumbing.example/boiler-service-plans/`.

**Why it matters.** Search Console shows clicks to these pages, but the crawl found them dead. Every visitor from search now lands on an error, and the page's rankings fade.

**How to fix.** Bring the page back, or 301 it to its closest live page, never just the home page.

| Where | Detail |
| --- | --- |
| `https://www.limmat-plumbing.example/boiler-service-plans/` | answers 404 · 86 clicks in Search Console · suggested: `https://www.limmat-plumbing.example/boilers/servicing/` |
| `https://www.limmat-plumbing.example/offers/winter-2025/` | answers 410 · 12 clicks in Search Console |

**Next step.** `/seo-fix F-015` fixes it and checks the fix.

### F-003 · High · HSTS max-age is one day

Status: Open · Area: Trust & security · Rule: TRUST-01 · Effort: under 30 minutes

**What's wrong.** `Strict-Transport-Security: max-age=86400` on every page; the preload list asks for a year and **includeSubDomains**.

**Why it matters.** A short HSTS lifetime leaves visitors open to downgrade attacks between visits.

**How to fix.** Set `max-age=31536000; includeSubDomains` in the CDN's response headers.

Search Console: 1,840 clicks · 52,300 impressions · Bing: 14 clicks · 600 impressions · Google Analytics: 3,400 organic visits · Matomo: 3,100 organic visits · PostHog: 800 organic visits (last 3 months) on `/`

Microsoft Clarity (the 3 days before 20 Nov 2026): 120 sessions · average scroll depth 48% · quick backs in 22% of sessions · rage clicks in 3% of sessions · dead clicks in 6% of sessions · excessive scrolling in under 1% of sessions on `/`

| Where | Detail |
| --- | --- |
| `https://www.limmat-plumbing.example/` | Strict-Transport-Security: max-age=86400 |

**Next step.** `/seo-fix F-003` fixes it and checks the fix.

**Check the fix yourself.** `curl -sI -H 'Cache-Control: no-cache' 'https://www.limmat-plumbing.example/'` It prints the status and the response headers. After the fix, the header or status this finding names is right.

### F-007 · Decision · robots.txt blocks OAI-SearchBot and PerplexityBot

Status: Needs decision · Area: AI search · Rule: AI-02

**What's wrong.** The robots file blocks every AI crawler, including the search crawlers that decide whether the site is cited in AI answers.

**Why it matters.** Blocking search crawlers keeps a local business out of AI answers; blocking only training crawlers is a common middle ground.

**How to fix.** Decide the policy and record it in the SEO profile.

**Decision needed.** Should AI search crawlers be allowed?

- Allow all AI crawlers
- Block training crawlers only (GPTBot, ClaudeBot, Google-Extended, CCBot)
- Block all (current)

Recommended: Block training only, so the business can still be cited in AI answers.

| Where | Detail |
| --- | --- |
| `https://www.limmat-plumbing.example/robots.txt` | User-agent: OAI-SearchBot / Disallow: / |

**Next step.** `/seo-fix F-007` asks you first: the agent won't change this without your go-ahead.

### F-010 · Medium · Product schema has no aggregateRating

Status: Won't fix · Area: Structured data · Rule: SCHEMA-03 · Cases: 40

**What's wrong.** The 40 shop products give no `aggregateRating`, so no review stars can show.

**Why it matters.** Review stars can lift clicks on product results.

**How to fix.** Add aggregateRating from the review system once it collects real reviews.

| Where | Detail |
| --- | --- |
| `https://www.limmat-plumbing.example/shop/thermostat-x2/` | Product without aggregateRating |

39 more cases not listed.

### F-008 · Medium · 14 titles are longer than 60 characters

Status: In progress · Area: Metadata · Rule: META-01 · Cases: 14 · Effort: an hour or two

**What's wrong.** Service titles append “Fast & Friendly” and the brand, e.g. 74 characters for the boiler-repair page.

**Why it matters.** Long titles get cut off in results, often losing the brand or the key phrase.

**How to fix.** Shorten the service title pattern in `src/lib/seo.ts` to “{Service} in {Town} | Limmat Plumbing”.

| Where | Detail |
| --- | --- |
| `https://www.limmat-plumbing.example/boilers/repair/` | 74 chars: Boiler Repair Zürich - Fast & Friendly 24/7 \| Limmat Plumbing & Heating |
| `https://www.limmat-plumbing.example/search?q=boiler&page=2` | 68 chars, "Search results" page |

12 more cases not listed.

**Next step.** `/seo-fix F-008` fixes it and checks the fix.

### F-016 · Medium · 1 page other sites link to is broken

Status: Open · Area: URLs & canonicals · Rule: URL-07 · Cases: 1

**What's wrong.** Found on 1 page: `https://www.limmat-plumbing.example/boiler-service-plans/`.

**Why it matters.** Other sites link to this page, but it now returns 404. Visitors who follow those links land on an error, and the links' value is lost.

**How to fix.** Redirect it with a 301 to the closest live page, never just the home page.

| Where | Detail |
| --- | --- |
| `https://www.limmat-plumbing.example/boiler-service-plans/` | returns 404 · 5 links from other sites (Search Console) · suggested: `https://www.limmat-plumbing.example/boilers/servicing/` |

**Next step.** `/seo-fix F-016` fixes it and checks the fix.

### F-009 · Medium · The heat-pump guide lost its H1

Status: Open · Area: Headings & content · Rule: CONTENT-01

**What's wrong.** A layout change turned the H1 into a styled `<div>`.

**Why it matters.** The H1 tells people and search engines what the page is about.

**How to fix.** Restore the `<h1>` in `src/app/blog/[slug]/page.tsx`.

| Where | Detail |
| --- | --- |
| `https://www.limmat-plumbing.example/blog/heat-pump-guide/` | no \<h1\> in the server HTML |

**Next step.** `/seo-fix F-009` fixes it and checks the fix.

### F-013 · Low · Needs you · Gallery images use “image1.jpg”-style names and empty alt text

Status: Open · Area: Images & media · Rule: MEDIA-01 · Cases: 18

**What's wrong.** 18 gallery photos have `alt=""` and file names like `IMG_0042.jpg`.

**Why it matters.** Image search can't tell what the photos show.

**How to fix.** Write short alt text in the CMS gallery fields.

| Where | Detail |
| --- | --- |
| `https://www.limmat-plumbing.example/gallery/` | 18 of 18 images have alt="" |

17 more cases not listed.

**Next step.** `/seo-fix F-013` asks you first: the agent won't change this without your go-ahead.

### F-011 · Low · 3 pages are linked from nowhere

Status: Open · Area: Internal linking · Rule: LINK-02 · Cases: 3 · Effort: under 30 minutes

**What's wrong.** Old landing pages, such as O'Brien's partner page, have no internal links.

**Why it matters.** Pages nothing links to are found late and rank poorly.

**How to fix.** Link them from `/about/` or retire them with a 301.

| Where | Detail |
| --- | --- |
| `https://www.limmat-plumbing.example/o'brien-partners/` | 0 internal links in |
| `https://www.limmat-plumbing.example/offers/spring-2025/` | 0 internal links in |
| `https://partner-shop.example/plumbers` | another site's page, left out of page scores |

**Next step.** `/seo-fix F-011` fixes it and checks the fix.

### F-012 · Low · The booking form's date field has no label

Status: Open · Area: Accessibility

**What's wrong.** The date input has a placeholder but no `<label>`.

**Why it matters.** Screen-reader users can't tell what to type.

**How to fix.** Add a visible `<label for>` in `BookingForm.tsx`.

| Where | Detail |
| --- | --- |
| `src/components/BookingForm.tsx:48` | \<input type="date" placeholder="When?"\> |

**Next step.** `/seo-fix F-012` fixes it and checks the fix.

### F-014 · Low · No /.well-known/security.txt

Status: Open · Area: Trust & security · Rule: TRUST-02

**What's wrong.** The path returns 404.

**Why it matters.** A missing security contact slows down people who want to report a problem.

**How to fix.** Publish one following RFC 9116.

**Next step.** `/seo-fix F-014` fixes it and checks the fix.

### F-006 · High · The sitemap listed localhost URLs

Status: Fixed · Area: Sitemaps & robots · Rule: MAP-02 · Cases: 1240

**What's wrong.** All 1,240 `<loc>` entries used `http://localhost:3000`.

**Why it matters.** Google ignores sitemap URLs on the wrong host, so new pages are found slowly.

**How to fix.** Build sitemap URLs from the production origin.

**What was done.** sitemap.ts uses the same SITE\_URL constant as the metadata helper. Files: `src/app/sitemap.ts`. Verified: re-crawl 20 Nov: all 1,240 URLs on `https://www.limmat-plumbing.example` · checked on this computer only. Once it's live, re-crawl the live site with --fresh, then look again in Search Console two weeks later.

| Where | Detail |
| --- | --- |
| `https://www.limmat-plumbing.example/sitemap.xml` | \<loc\>`http://localhost:3000/boilers/`\</loc\> |

1239 more cases not listed.

### F-005 · High · 52 canonicals pointed at the staging host

Status: Fixed · Area: URLs & canonicals · Rule: URL-04 · Cases: 52

**What's wrong.** Canonicals used `https://staging.limmat-plumbing.example` because `NEXT_PUBLIC_SITE_URL` was unset in the production build.

**Why it matters.** Canonicals on the wrong host send ranking signals to a site that shouldn't be indexed.

**How to fix.** Set the production origin in one place and use it for `metadataBase`.

**What was done.** metadataBase now reads SITE\_URL, which fails the build if missing; production env updated. Files: `src/lib/seo.ts`, `next.config.ts`. Verified: re-crawl 20 Nov: 0 canonicals on the wrong host · checked on the live site. Look again in Search Console from 4 Dec 2026: Google recrawls a changed page within a few days to a few weeks.

Search Console: 0 clicks · 2,400 impressions (last 3 months) on `/heat-pumps/`

| Where | Detail |
| --- | --- |
| `https://www.limmat-plumbing.example/heat-pumps/` | canonical → `https://staging.limmat-plumbing.example/heat-pumps/` |

51 more cases not listed.

**Check the fix yourself.** `curl -s -D - -H 'Cache-Control: no-cache' 'https://www.limmat-plumbing.example/heat-pumps/' | grep -ioE -e '^link:.*canonical.*' -e '<link[^>]*canonical[^>]*>' -e '^(age|cf-cache-status|x-cache):.*'` It prints the page's canonical. After the fix, there's exactly one, naming the URL you want in search.

### Checking a fix yourself

Some findings show a command to check the fix yourself, once it's live. They're for a terminal: macOS, Linux, Git Bash or WSL. Windows 10 and 11 have curl built in: in PowerShell, type curl.exe instead of curl (plain curl there is a different command), and run the ones with grep in Git Bash or WSL. Nothing runs them for you. Each asks caches for a fresh copy; if the answer still shows an Age header, or cf-cache-status or x-cache saying HIT, a cache answered: purge it, or wait for it to expire, and run the command again.

## Decisions

### Keep the 80 town pages live while they're rewritten?

They're linked from the footer & the service-area map.

- Rewrite first (2–3 days)
- Keep the 12 towns with real jobs live, hold the rest

**Recommended:** Keep the 12 towns with real local proof live and hold the rest.

### Is the emergency call-out price still CHF 120?

### F-007: Should AI search crawlers be allowed?

The robots file blocks every AI crawler, including the search crawlers that decide whether the site is cited in AI answers.

- Allow all AI crawlers
- Block training crawlers only (GPTBot, ClaudeBot, Google-Extended, CCBot)
- Block all (current)

**Recommended:** Block training only, so the business can still be cited in AI answers.

### Your tasks

Findings only you can resolve: a setting on your host or an account, your content or your facts. The agent won't change them without your go-ahead.

- **F-001** 80 town pages differ only by the town name · Blocker
- **F-013** Gallery images use “image1.jpg”-style names and empty alt text · Low

## Search & AI

Information only: nothing here changes the score.

### Clicks from Google's AI answers, by week

Weeks from 24 Oct: 30, 42, 58, 80 clicks.

### Slipping in search

Searches where you were on page one and are now 3 or more places lower: our own warning. The position is Google's average over every time you showed.

| Search | Was | Now | Clicks then, now |
| --- | ---: | ---: | --- |
| boiler repair zürich | 3.4 | 8.1 | 64, 21 |
| combi boiler service | 6.2 | 11.5 | 18, 4 |

### Clicked more than usual

Pages people click more often than your other pages at the same position: our own measure, from Search Console.

- `/burst-pipe/` · position 6 to 10 · 6.7% of the times shown, usual 3.1%

### Search at a glance

Search clicks: 5,290 → 4,180 (−21%) · impressions: 119,700 → 131,600 (+10%) vs the previous 90 days

Biggest drops in search clicks: /boilers/combi/ 1,050 → 420 · /plumber-uster/ 60 → 20

Clicks from other Google results: Discover 300 · Google Images 120 · Google Lens and Circle to Search 8 (last 3 months)

Search by device: mobile 2,590 clicks · 87,300 impressions; desktop 1,450 clicks · 41,200 impressions; tablet 140 clicks · 3,100 impressions (last 3 months)

Brand searches, as Google labels them: 520 clicks · 4,900 impressions; other searches: 3,660 clicks · 126,700 impressions (last 3 months)

Search clicks by country: CHE 3,710 · DEU 300 · AUT 170 (last 3 months)

Google's data anomalies page (https://search-status.example/search-data-anomalies) lists problems in this period: 2026-10-02 to 2026-10-04: impressions under-reported for some properties. A change in these numbers may not be real.

Bing (2026-05-18 to 2026-11-15): 23 clicks · 1,010 impressions · 3 pages have links from other sites

Google Analytics: 5,320 organic visits to 3 landing pages (last 3 months)

Matomo: 3,551 organic visits to 3 landing pages (2026-08-22 to 2026-11-19)

PostHog: 812 organic visits to 2 landing pages (2026-08-22 to 2026-11-19)

Microsoft Clarity (the 3 days before 20 Nov 2026): 165 sessions on 3 pages · most quick backs: /boilers/combi/ 35%, / 22% · most rage clicks: / 3% (pages with 10 or more sessions)

Search Console queries by average position: 12% in the top 3 · 41% in the top 10 · 59% beyond, of 840 queries (last 3 months)

Matomo organic visits by device: desktop 2,100 · smartphone 1,300 (2026-08-22 to 2026-11-19)

Matomo organic visits by country: CH 2,900 · DE 120 (2026-08-22 to 2026-11-19)

PostHog organic visits by device: desktop 500 · mobile 312 (2026-08-22 to 2026-11-19)

PostHog organic visits by country: CH 700 · AT 40 (2026-08-22 to 2026-11-19)

Google ranking updates in this period: August 2026 spam update (26–29 Aug) · October 2026 core update (28 Oct – 12 Nov) · November 2026 reviews update (17 Nov, still rolling out)

### Top searches and pages

Google Search, last 3 months. Google hides searches very few people make, so the searches add up to fewer clicks than the pages. Information only.

#### What people search to find you

| Search | Clicks | Impressions | Position |
| --- | ---: | ---: | ---: |
| combi boiler cost | 610 | 15,200 | 4.2 |
| emergency plumber zürich | 540 | 9,100 | 2.1 |
| plumber zürich | 460 | 21,400 | 5.6 |
| heat pump installer zürich | 180 | 7,300 | 7.4 |
| boiler service near me | 120 | 6,200 | 11.3 |

#### Pages with the most clicks

| Page | Clicks | Impressions |
| --- | ---: | ---: |
| `/` | 1,840 | 52,300 |
| `/boilers/` | 960 | 31,200 |
| `/boilers/combi/` | 420 | 18,000 |
| `/plumber-zurich/` | 310 | 9,800 |
| `/emergency/` | 260 | 7,400 |
| `/burst-pipe/` | 240 | 3,600 |
| `/blog/boiler-sizes/` | 120 | 9,800 |
| `/plumber-winterthur/` | 120 | 5,100 |
| `/pricing/` | 90 | 3,300 |
| `/contact/` | 60 | 1,900 |
| `/heat-pumps/` | 0 | 2,400 |

### Brand and other searches over time

Brand searches, as Google labels them: 390 → 520 clicks (+33%); other searches: 4,900 → 3,660 clicks (−25%). Growth that comes only from people who already know the brand isn't new reach. Information only.

| Period | Brand clicks | Brand impressions | Other clicks | Other impressions |
| --- | ---: | ---: | ---: | ---: |
| 2026-05-22 to 2026-08-19 | 390 | 4,100 | 4,900 | 115,600 |
| Last 3 months | 520 | 4,900 | 3,660 | 126,700 |

### Google's index verdict on key pages

Search Console's URL Inspection, for 3 pages: 2 valid · 1 excluded. Pages Google hasn't indexed are also findings. Information only.

| Page | Verdict | Google says | Last crawled |
| --- | --- | --- | --- |
| `/` | Valid | Submitted and indexed | 18 Nov 2026 |
| `/boilers/combi/` | Excluded | Crawled - currently not indexed | 2 Nov 2026 |
| `/plumber-zurich/` | Valid | Submitted and indexed; Google chose /zurich/ as the canonical | 15 Nov 2026 |

### New searches

New searches this period, with no impressions in the period before: combi boiler cost 2026 with fitting (900 impressions) · wärmepumpe zürich (300 impressions). Google hides searches very few people make, so a few of these may have shown the site before. Information only.

### From your connections

Domain age (RDAP): limmat-plumbing.example registered 1995-08-14 (Swiss Domains AG) · seefeld-haustechnik.example registered 2014-03-02

YouTube channel Limmat Plumbing & Heating: 1,200 subscribers · 48 videos · 230,000 views

Top YouTube videos for “how to bleed a radiator”: 1 of 2 from your channel · first: Bleed a radiator in 5 minutes (Limmat Plumbing & Heating)

Search Console totals for the whole property: 4,180 clicks · 131,600 impressions. The queries listed cover 79% of the clicks; Google doesn't list rare queries.

Google Analytics organic: 5,320 sessions from 4,100 users · mobile 3,000 · desktop 2,320 (last 3 months)

Google Analytics organic sessions by country: Switzerland 4,800 · Germany 300

Google Analytics AI Assistant channel: 42 sessions (ChatGPT 30 · Perplexity 12)

Matomo visits by channel: search 3,520 · direct 900 · website 210 (2026-08-22 to 2026-11-19)

Matomo search visits by search engine: Google 3,300 · Bing 180 · DuckDuckGo 40 (2026-08-22 to 2026-11-19)

PostHog visits by referrer: www.google.com 600 · direct 300 · www.bing.com 12 (2026-08-22 to 2026-11-19)

Google AI Overviews and AI Mode: 3,400 impressions and 210 clicks on 4 pages (top: / 2,000 · /boilers/ 900 · /heat-pumps/ 300)

Bing AI answers: 120 citations of 2 pages (top: /blog/boiler-sizes/ 80 · / 40)

Bing: 3 sites link to www.limmat-heating.example but not to this site: ratgeber.example, bauforum.example, handwerker-verzeichnis.example

### Google vs Bing

Pages and searches with 10 or more clicks on one engine (our own line) that the other engine's list doesn't have: Search Console (last 3 months), Bing Webmaster Tools (2026-05-18 to 2026-11-15). A page one engine sends people to and the other doesn't show is worth a look in the other's own tool; a search missing from the other's list may only be too rare there to make its top searches. Bing's results also feed ChatGPT search and Copilot. The totals aren't compared, as the engines count differently. Information only.

#### Shown on Google, not on Bing

- `/boilers/combi/` 420 clicks · 18,000 impressions on Google
- `/plumber-zurich/` 310 clicks · 9,800 impressions on Google
- `/emergency/` 260 clicks · 7,400 impressions on Google
- `/burst-pipe/` 240 clicks · 3,600 impressions on Google
- `/blog/boiler-sizes/` 120 clicks · 9,800 impressions on Google
- `/plumber-winterthur/` 120 clicks · 5,100 impressions on Google
- `/pricing/` 90 clicks · 3,300 impressions on Google
- `/contact/` 60 clicks · 1,900 impressions on Google

#### Searches on Google, not on Bing

- combi boiler cost 610 clicks · 15,200 impressions on Google
- emergency plumber zürich 540 clicks · 9,100 impressions on Google
- plumber zürich 460 clicks · 21,400 impressions on Google
- heat pump installer zürich 180 clicks · 7,300 impressions on Google
- boiler service near me 120 clicks · 6,200 impressions on Google

### Google Search Central

Google Search Central announcements in this period: Update to the site reputation policy & “parasite” pages (28 Aug) · A new report in Search Console (5 Nov)

### Keyword ideas

From Search Console. You pick which ideas become targets. There are no search volumes: those need paid data, and none are guessed. Information only.

#### Almost there

Searches at position 8 to 20 with impressions: a small improvement can bring them onto page one.

- boiler service near me: 6,200 impressions, position 11.3, shows `/boilers/service/`

#### Shown for, but no page is about it

Searches below page one where no page's title or H1 holds the search's main words. A new page or a section could answer them.

- heat pump grants: 900 impressions, position 24, shows `/`

#### Questions people search

Each could be an FAQ entry or a section on the page that fits best.

- how long does a boiler last: 450 impressions, position 7.1, shows `/boilers/`

### Searches a page doesn't mention

Searches a page shows for in Google whose words its title, H1 and main text don't use. A page can't answer a search well if it never mentions it, and a 2026 study of AI answers (Chen and Koudas, a preprint, not yet peer reviewed) found that pages whose title and paragraphs match the questions people ask get cited more. Add the words only where they fit the page. Information only: none of this changes the score.

- `/heat-pumps/` shows for “wärmepumpe preis” (600 impressions), but doesn't use: wärmepumpe, preis.
- `/blog/bleed-a-radiator/` shows for “radiator cold at the top” (560 impressions), but doesn't use: cold, top.
- `/blog/boiler-pressure-too-low/` shows for “repressurise a boiler” (520 impressions), but doesn't use: repressurise.
- `/blog/fix-a-dripping-tap/` shows for “tap washer size” (480 impressions), but doesn't use: washer, size.
- `/blog/unblock-a-kitchen-sink/` shows for “kitchen sink smells” (440 impressions), but doesn't use: smells.
- `/blog/frozen-pipes/` shows for “burst pipe insurance” (400 impressions), but doesn't use: insurance.
- `/blog/combi-vs-system-boiler/` shows for “system boiler cylinder size” (360 impressions), but doesn't use: cylinder.
- `/blog/heat-pump-running-costs/` shows for “wärmepumpe stromverbrauch” (320 impressions), but doesn't use: stromverbrauch.
- `/blog/underfloor-heating-guide/` shows for “underfloor heating screed” (280 impressions), but doesn't use: screed.
- `/blog/low-water-pressure/` shows for “pressure reducing valve” (240 impressions), but doesn't use: valve.
- `/blog/radiator-sizes/` shows for “radiator size calculator” (200 impressions), but doesn't use: calculator.

### AI crawlers and agents

Information only: none of this changes the score. The table shows whether robots.txt lets each AI crawler in, by its own group or, when it has none, by the User-agent: * group. Fetchers for a user get a page a person asked for, and some vendors say robots.txt may not apply to them.

| Crawler | Vendor | Kind | robots.txt |
| --- | --- | --- | --- |
| GPTBot | OpenAI | Training | Blocked |
| OAI-SearchBot | OpenAI | AI search | Blocked |
| ChatGPT-User | OpenAI | Fetches for a user | Allowed (may ignore robots.txt) |
| ClaudeBot | Anthropic | Training | Blocked by `User-agent: *` |
| PerplexityBot | Perplexity | AI search | Blocked |
| Applebot-Extended | Apple | Training | Blocked by the Googlebot group (Apple follows it when Applebot isn't named) |
| CCBot | Common Crawl | Other | Blocked |

Shared AI-training opt-out (`User-agent: __usage_ai-training`, an IETF draft): set for some paths only. Anthropic honours it since 30 Oct 2026, and Bing from 1 Feb 2027; Google plans to in 2027.

Brave Search's crawler has no user agent of its own, so robots.txt can't name it, and it won't crawl a page Googlebot can't. Brave says robots.txt doesn't keep a page out of its results: a `noindex` robots meta tag does, once Brave fetches the page again, which search.brave.com/submit-url asks it to do.

This robots.txt has a block that Cloudflare adds, marked `# BEGIN Cloudflare Managed content` or `# BEGIN Cloudflare Bot Preference Sync`. Cloudflare's managed robots.txt and its Bot Preference Sync (announced 21 Aug 2026) write the AI crawler choices made in Cloudflare's dashboard into the live robots.txt, in front of the site's own lines. So the robots.txt the site serves can differ from the one in the code: change those crawlers in Cloudflare's dashboard, as editing the file in the code won't change that block. In Cloudflare's AI Crawl Control, choosing Block for Training also stops Googlebot, Bingbot and Applebot, search included (since 15 Sep 2026); Disallow AI Training lets them in for search and states a no-training preference in robots.txt instead.

Content-Usage lines in robots.txt, shown as written. They come from the IETF's AI preferences drafts (August and September 2026), which aren't final, so the crawl doesn't judge them.

- `User-agent: *`: `Content-Usage: train-ai=n`
- No group (above the first User-agent line): `Content-Usage: search=y, train-ai=n`

Asked as an AI search crawler, these pages answered 402 Payment Required: the site asks crawlers to pay for the page. Cloudflare's pay per crawl answers this way, with the price in a crawler-price header. That's paid access, not a refusal, so it isn't a finding.

- `/guides/heat-pumps/` OAI-SearchBot · crawler-price: USD 0.01
- `/guides/boilers/` PerplexityBot

2 of 1,240 pages lack one or more landmarks (main, nav, header, footer), which screen readers and AI agents use to find their way around a page (AI-05).

- `/offers/spring-2025/` no main, nav
- `/gallery/` no footer

Lighthouse's Agentic browsing checks (experimental; Lighthouse 13.3 or later with Chrome 150 or later): whether AI agents can read and use the page. There's no 0–100 score, only the checks passed.

- `/` 5 of 7 checks passed; failing: Buttons have names agents can read; Form fields have labels & descriptions

### AI agents

What the site offers AI agents, listed for information: none of it is a finding or changes the score. WebMCP is a Chrome experiment that lets a page offer tools to AI agents, and its API is still changing; only inline scripts and forms were read. UCP is the open standard behind checkout in Google's AI Mode and Gemini.

- `/book/?step=1&ref=nav` WebMCP tools: bookVisit, getQuote
- `/.well-known/ucp` UCP shop profile, version 2026-01-11
- `/.well-known/api-catalog` API catalog (RFC 9727)
- `/.well-known/agent-card.json` A2A agent card
- `/.well-known/oauth-protected-resource` OAuth protected resource (RFC 9728)

### Server logs

Logs from 21 Oct 2026 to 19 Nov 2026. User agents can be spoofed, so each count is requests claiming to be that bot. Information only: none of this changes the score.

| Bot | Vendor | Kind | Requests | Paths |
| --- | --- | --- | ---: | ---: |
| `Googlebot` | Google | Search | 9,200 (9,150 from Google's addresses) | 1,180 |
| `GPTBot` | OpenAI | AI training | 1,400 | 600 |
| `OAI-SearchBot` | OpenAI | AI search or answers | 310 | 140 |

#### Visits referred by AI assistants

- `chatgpt.com` 84 visits · top pages: `/boilers/combi/` 40, `/` 22
- `perplexity.ai` 9 visits · top pages: `/faq/` 9

#### Visits referred by Google Search

2,310 visits with a Google Search referrer · top pages: `/` 900, `/boilers/` 610. Browsers and apps often drop the referrer, so Search Console's clicks are the real number.

#### URLs that keep answering 404 to search crawlers

The site doesn't link to these. A 404 is right for a removed page; if one moved, 301 it to its new home.

- `/old-offers/` 46 requests from Googlebot, bingbot

### AI answer check

Whether AI answer engines cited your site when they answered the questions you chose, asked through each provider's API with your own keys. These answers can differ from what people see in the ChatGPT, Perplexity or Gemini apps, which add personal settings and location, and answers change from day to day. So this is a sample to compare over time, not a ranking. Information only: it doesn't change the score.

#### Perplexity

Perplexity (sonar): your site was cited in 2 of 6 answers (a sample: 3 questions, asked 2 times each, on 2026-11-19).

Rivals:

- seefeld-haustechnik.example cited in 4 of 6 answers
- kessel-vergleich.example cited in 1 of 6 answers

Your pages cited:

- `/boilers/` cited in 2 answers
- `/plumber-zurich/` cited in 1 answer

Questions whose answers never cited your site:

- Who fits heat pumps near Winterthur?

#### OpenAI

OpenAI (gpt-5-mini): your site was cited in 0 of 3 answers (a sample: 3 questions, asked 2 times each, on 2026-11-19).

OpenAI stopped after 3 answers: rate limited (429) after 3 answers

Rivals:

- seefeld-haustechnik.example cited in 2 of 3 answers

## Speed

Information only: nothing here changes the score.

### Speed at a glance

Real-user speed (mobile): LCP 2.4 s (good) · INP 180 ms (good) · CLS 0.05 (good), passes Core Web Vitals · over 25 weeks: LCP 2.8 → 2.4 s (better)

Real-user speed (desktop): LCP 1.6 s (good) · INP 90 ms (good) · CLS 0.12 (needs improvement) · over 25 weeks: LCP 1.9 → 1.6 s (better)

Lab speed, slow mobile (indicative): LCP 3.2 s · CLS 0.04 · TBT 450 ms on the home page

LCP breakdown (real visitors): the wait before the main image starts loading takes 1.2 s, 50% of LCP, where web.dev's target is under 10%. Preload the hero image, give it fetchpriority="high" and don't lazy-load it.

Lighthouse (mobile, home page): Performance 72 · SEO 92 · Accessibility 88 · Best practices 96. Lowest performance of 12 pages: /shop/ 31 · /blog/boiler-sizes/ 35 · /boilers/combi/ 41

### Lighthouse details

Every audit each Lighthouse run failed, with the files or page elements it names (10 at most). The accessibility ones are under Lighthouse's accessibility checks. Information only: Lighthouse's lab results don't change the score.

#### `/`

- Efficiently encode images (Performance): `/images/hero.jpg`, `/images/boiler & pipes.png`

#### `/boilers/`

- Efficiently encode images (Performance): `/images/hero.jpg`, `/images/boiler & pipes.png`

#### `/boilers/combi/`

- Efficiently encode images (Performance): `/images/hero.jpg`, `/images/boiler & pipes.png`

#### `/heat-pumps/`

- Efficiently encode images (Performance): `/images/hero.jpg`, `/images/boiler & pipes.png`

#### `/blog/`

- Efficiently encode images (Performance): `/images/hero.jpg`, `/images/boiler & pipes.png`

#### `/blog/boiler-sizes/`

- Efficiently encode images (Performance): `/images/hero.jpg`, `/images/boiler & pipes.png`

#### `/contact/`

- Efficiently encode images (Performance): `/images/hero.jpg`, `/images/boiler & pipes.png`

#### `/plumber-zurich/`

- Efficiently encode images (Performance): `/images/hero.jpg`, `/images/boiler & pipes.png`

#### `/plumber-winterthur/`

- Efficiently encode images (Performance): `/images/hero.jpg`, `/images/boiler & pipes.png`

#### `/shop/`

- Efficiently encode images (Performance): `/images/hero.jpg`, `/images/boiler & pipes.png`

#### `/shop/thermostat-x2/`

- Efficiently encode images (Performance): `/images/hero.jpg`, `/images/boiler & pipes.png`

### Speed and image details

Information only: none of this changes the score.

Share of real visits that were good / needs improvement / poor: LCP 78% / 15% / 7% · INP 81% / 14% / 5% · CLS 90% / 7% / 3% · FCP 70% / 20% / 10% · TTFB 60% / 30% / 10%.

Other real-user numbers, not Core Web Vitals: FCP 1.5 s (good) · TTFB 0.9 s (needs improvement). Google's lines: FCP good up to 1.8 s, poor over 3 s; TTFB good up to 0.8 s, poor over 1.8 s, as a rough guide.

Real-user data period: CrUX's latest 28 days, 19 Oct – 15 Nov 2026.

Over 25 weeks (first week → latest): INP 220 → 180 ms · CLS 0.08 → 0.05. 4-week averages: LCP 2.8 → 2.4 s · INP 215 → 182 ms · CLS 0.08 → 0.05 (the first four weeks against the last four).

Home page alone: LCP 2.9 → 2.5 s · INP 230 → 190 ms · CLS 0.09 → 0.04 over 25 weeks.

Tablet (whole site): LCP 2.6 → 2.3 s over 25 weeks; most of the LCP goes on downloading the main image (0.9 s).

Largest paint in the lab (the LCP element): / → /images/hero zürich.jpg (img.hero), lab · /boilers/combi/ → h1.title.

Lighthouse medians across 12 pages: Performance 61 · SEO 91 · Accessibility 82 · Best practices 96.

Lighthouse 13.3.0: / passed 40 audits, failed 3 · /boilers/ passed 39 audits, failed 2 · /boilers/combi/ passed 38 audits, failed 2 · /heat-pumps/ passed 37 audits, failed 2 · /blog/ passed 36 audits, failed 2 and 7 more.

PageSpeed's lab runs used Lighthouse 13.0.2.

Server response time, one request per page from this machine, 1,240 pages: median 210 ms, the slowest 5% from 900 ms. Over 0.8 s (web.dev's “good” time to first byte for real visitors): /shop/ 1.4 s · /search?q=boiler&page=2 2.1 s.

Nested more than 32 levels deep (our own line, from older Lighthouse advice): /shop/thermostat-x2/ 41 levels. Deep nesting usually means wrapper elements that could go.

An element with more than 60 children (our own line): /plumber-zurich/ ul (140). Long lists can load in parts.

Image credits, read from 120 images: 40 name a creator, 1 is labelled as made with AI (/images/ai-van.png), 2 carry Content Credentials (C2PA). No creator: /images/photo-3.png · /images/photo-4.jpg.

Image caching: 7 of 200 images are sent with no cache lifetime (/images/photo-1.png · /images/photo-2.jpg), so browsers download them again on every visit. They come through the image CDN. Images on other hosts: bilder-cdn.example (30) · cdn.limmat-plumbing.example (4).

### Images by possible saving

A rough estimate of what WebP and resizing to 1,600 px wide would save: Google measured lossy WebP 25–34% smaller than JPEG and lossless WebP 26% smaller than PNG, and the low end is used. Information only: it never changes the score. With your yes, scripts/images.mjs converts the JPEG and PNG ones and keeps the originals (it needs the optional image add-on: npx seo-supervisor --with-image-tools).

| Image | Size | Format | Possible saving |
| --- | ---: | --- | ---: |
| `/images/hero%20z%C3%BCrich.jpg` | 2,344 KB | jpeg · 3200 × 2000 px | about 1,758 KB |
| `/images/photo-1.png` | 2,227 KB | png · 3100 × 2000 px | about 1,660 KB |
| `/images/photo-2.jpg` | 2,109 KB | jpeg · 3000 × 2000 px | about 1,563 KB |
| `/images/photo-3.png` | 1,992 KB | png · 2900 × 2000 px | about 1,465 KB |
| `/images/photo-4.jpg` | 1,875 KB | jpeg · 2800 × 2000 px | about 1,367 KB |
| `/images/photo-5.png` | 1,758 KB | png · 2700 × 2000 px | about 1,270 KB |
| `/images/photo-6.jpg` | 1,641 KB | jpeg · 2600 × 2000 px | about 1,172 KB |
| `/images/photo-7.png` | 1,523 KB | png · 2500 × 2000 px | about 1,074 KB |
| `/images/photo-8.jpg` | 1,406 KB | jpeg · 2400 × 2000 px | about 977 KB |
| `/images/photo-9.png` | 1,289 KB | png · 2300 × 2000 px | about 879 KB |
| `/images/photo-10.jpg` | 1,172 KB | jpeg · 2200 × 2000 px | about 781 KB |
| `/images/photo-11.png` | 1,055 KB | png · 2100 × 2000 px | about 684 KB |
| `/images/photo-12.jpg` | 938 KB | jpeg · 2000 × 2000 px | about 586 KB |
| `/images/photo-13.png` | 820 KB | png · 1900 × 2000 px | about 488 KB |
| `/images/photo-14.jpg` | 703 KB | jpeg · 1800 × 2000 px | about 391 KB |

## Links

Information only: nothing here changes the score.

### Broken addresses, in one place

| Address | Where it shows | Clicks | Links in | Code | Send it to |
| --- | --- | ---: | ---: | --- | --- |
| `/boiler-service-plans/` | Google still shows it; other sites link to it | 86 | 5 | 404 | `/boilers/servicing/` |
| `/offers/winter-2025/` | Google still shows it | 12 |  | 410 |  |

### Links from other sites: 1 of 5 checks met

- [ ] 1 page other sites link to doesn't load
- [x] Pages beyond the home page get links
- [ ] Sites linking to you fell from 120 to 70 since the last import
- [ ] heizungsblog.example gives 51% of your links
- [ ] 2 of the 40 known links are gone

Our own checklist, from the link data you connected. Google ignores spammy links on its own, so nothing here asks you to disavow any.

### Internal link strength

How much of the site's own linking reaches each page, from 0 to 100. This is our own measure, computed with the PageRank formula (Brin and Page, 1998) on this site's own links. It's not Google's PageRank, which uses links from the whole web and isn't public. A page gets more when more pages link to it, and more again when those pages are strong. 100 is the site's strongest page, and 0 means no more than a page nothing links to. The scale is logarithmic: the home page and a few others usually hold most of the strength, and on a straight scale nearly every other page would read close to 0. Here, twice the share of links is always the same number of extra points. It's relative to the 15 pages this crawl read that can be indexed; half of them have a strength of 40 or less. The crawl stopped at --max, so links on pages it didn't read aren't counted. Information only: it doesn't change the score.

- `/` strength 100
- `/boilers/` strength 81
- `/contact/` strength 77
- `/plumber-zurich/` strength 60
- `/heat-pumps/` strength 55
- `/shop/` strength 50
- `/about/` strength 44
- `/blog/` strength 40
- `/gallery/` strength 30
- `/emergency/` strength 25

Found in search, but little link strength: of the 20 crawled pages with the most Search Console clicks, then impressions (last 3 months), these are in the bottom third of the site's strength (our own rule). People already find them in search, so they're worth more links from your own pages. Link to them from the strongest pages above, in a sentence about what they cover, and see Internal link ideas for pages that already mention their searches.

- `/boilers/combi/` strength 12 · Search Console: 420 clicks · 18,000 impressions
- `/blog/boiler-sizes/` strength 8 · Search Console: 120 clicks · 9,800 impressions

### Pages with one incoming link

23 pages that can be indexed have only one other page linking to them; the first 20 are below. A page linked from one place is easy to miss: visitors find it only if they open that one page, and crawlers, which find pages by following links, have a single way in, so the page is cut off if that link goes. A link from a hub or a related page helps both. The crawl stopped at --max, so links on pages it didn't read aren't counted. Information only: it doesn't change the score.

- `/blog/power-flush-cost/` linked only from `/blog/?page=2&sort=new`
- `/blog/legionella-checks/` linked only from `/blog/`
- `/blog/water-softeners/` linked only from `/blog/`
- `/blog/boiler-noises/` linked only from `/blog/`
- `/blog/frozen-condensate-pipe/` linked only from `/blog/`
- `/blog/shower-pressure/` linked only from `/blog/`
- `/blog/toilet-keeps-running/` linked only from `/blog/`
- `/blog/hot-water-cylinders/` linked only from `/blog/`
- `/blog/gas-safety-certificate/` linked only from `/blog/`
- `/blog/limescale-in-zurich/` linked only from `/blog/`
- `/blog/heat-pump-grants/` linked only from `/blog/`
- `/blog/how-long-does-a-boiler-last/` linked only from `/blog/`
- `/blog/thermostatic-radiator-valves/` linked only from `/blog/`
- `/blog/finding-a-leak/` linked only from `/blog/`
- `/blog/boiler-service-checklist/` linked only from `/blog/`
- `/blog/bathroom-refit-cost/` linked only from `/blog/`
- `/blog/expansion-vessels/` linked only from `/blog/`
- `/blog/airlocks-in-pipes/` linked only from `/blog/`
- `/blog/insulating-pipes/` linked only from `/blog/`
- `/blog/oil-to-heat-pump/` linked only from `/blog/`

### Internal link ideas

Pages that mention a search another page shows for in Google, but don't link to that page. A link from them, in a sentence about the search, helps people and Google find the page that answers it. From Search Console and the crawl. Information only: none of this changes the score.

- `/boilers/combi/` gets 900 impressions for “combi boiler & tank”. Pages that mention it but don't link to it: `/boilers/`, `/blog/boiler-sizes/`
- `/blog/bleed-a-radiator/` gets 850 impressions for “how to bleed a radiator”. Pages that mention it but don't link to it: `/boilers/`, `/blog/boiler-sizes/`
- `/blog/boiler-pressure-too-low/` gets 800 impressions for “boiler pressure too low”. Pages that mention it but don't link to it: `/boilers/`, `/blog/boiler-sizes/`
- `/blog/fix-a-dripping-tap/` gets 750 impressions for “fix a dripping tap”. Pages that mention it but don't link to it: `/boilers/`, `/blog/boiler-sizes/`
- `/blog/unblock-a-kitchen-sink/` gets 700 impressions for “unblock a kitchen sink”. Pages that mention it but don't link to it: `/boilers/`, `/blog/boiler-sizes/`
- `/blog/frozen-pipes/` gets 650 impressions for “frozen pipes what to do”. Pages that mention it but don't link to it: `/boilers/`, `/blog/boiler-sizes/`
- `/blog/combi-vs-system-boiler/` gets 600 impressions for “combi vs system boiler”. Pages that mention it but don't link to it: `/boilers/`, `/blog/boiler-sizes/`
- `/blog/heat-pump-running-costs/` gets 550 impressions for “heat pump running costs”. Pages that mention it but don't link to it: `/boilers/`, `/blog/boiler-sizes/`
- `/blog/underfloor-heating-guide/` gets 500 impressions for “underfloor heating cost”. Pages that mention it but don't link to it: `/boilers/`, `/blog/boiler-sizes/`
- `/blog/low-water-pressure/` gets 450 impressions for “low water pressure in the house”. Pages that mention it but don't link to it: `/boilers/`, `/blog/boiler-sizes/`
- `/blog/radiator-sizes/` gets 400 impressions for “what size radiator do i need”. Pages that mention it but don't link to it: `/boilers/`, `/blog/boiler-sizes/`

### Authority

Authority: Open PageRank 3.6; seefeld-haustechnik.example: Open PageRank 5.1

### Links from other sites (Search Console and Bing)

Search Console (export of 18 Nov 2026): 6 sites link to you · 3 of your pages have links

The sites with the most links to you:

- `heizungsblog.example` 140 links
- `handwerker-verzeichnis.example` 96 links
- `zueri-news.example` 22 links
- `bauforum.example` 9 links
- `café.example` 4 links

Your most-linked pages in Search Console:

- `https://www.limmat-plumbing.example/` 210 links
- `https://www.limmat-plumbing.example/boilers/` 40 links
- `https://www.limmat-plumbing.example/blog/boiler-sizes/` 12 links

Link text: your brand 40% · web address 20% · generic, like “click here”, 10% · other 30%.

A natural mix is mostly your brand, your web address and words that say what the page is about. Information only: it doesn't change the score.

Worth a look: links that stand out. It isn't a score or a finding, and most turn out to be fine.

- **handwerker-verzeichnis.example**: 96 links from 96 of its pages to 1 of yours, 31% of all links. See whether it's a footer or sidebar link you asked for. For example: `https://handwerker-verzeichnis.example/plumbers?page=1&sort=az`, `https://handwerker-verzeichnis.example/zurich/`
- **“cheap boiler repair” and 11 similar texts**: 80% of 15 link texts are descriptive phrases. Check they came from real mentions, not a link scheme.

34 of 40 known links are still there; 2 gone; 1 couldn't be checked

- `https://stadtanzeiger.example/old-story` 404 Not Found
- `https://heizungsblog.example/2019/plumbers` the link to the site was removed

Your most-linked pages in Bing:

- `https://www.limmat-plumbing.example/` 120 links
- `https://www.limmat-plumbing.example/boilers/` 34 links
- `https://www.limmat-plumbing.example/blog/boiler-sizes/` 12 links

Some of Bing's links to the home page:

- `https://heizungsblog.example/heating-tips` Limmat Plumbing & Heating
- `https://zueri-news.example/local-firms` a trusted plumber

### More about links

Information only: none of this changes the score.

6 new sites link to you since the last export (18 Aug 2026), from Search Console's Top linking sites. Some may be older links: an export holds 1,000 sites at most, so they may have been past the cut before.

- `ratgeber.example` 4 links
- `zueri-news.example` 2 links
- `café.example`
- `gewerbeschule.example` 1 link
- `fc-wiedikon.example` 1 link

No new links for 3 months or more: no link in Search Console's Latest links export was found after 30 Jul 2026 (export of 18 Nov 2026). New links usually come from new things worth linking to, like original data, a free tool, a guide or real news (LINK-10).

900 of your 1,180 crawled pages have no links from other sites in Search Console's list. That's normal for most pages. For the ones that matter most, link to them from your pages that other sites do link to.

- `/heat-pumps/`
- `/boilers/repair/`
- `/plumber-uster/`
- `/contact/`
- `/gallery/`

Sites whose links to you are all nofollow, sponsored or ugc, in the backlink check. Such links are allowed; Google says links marked this way “will generally not be followed”.

- `bauforum.example` 3 pages

Links the backlink check found, with the page each points at and its text:

- `https://heizungsblog.example/heating-tips` → https://www.limmat-plumbing.example/boilers/ “boiler guide & prices” (ugc)
- `https://zueri-news.example/local-firms` → https://www.limmat-plumbing.example/

Common Crawl (CC-MAIN-2026-44) holds 840 saved copies of your site's pages, the home page among them.

1 of 3 known linking pages link to you in Common Crawl's saved copies; 1 isn't in its newest crawl. commoncrawl.mjs --rank adds your domain's rank in its web graph.

- `heizungsblog.example`
- `stadtanzeiger.example`
- `bauforum.example`

Common Crawl's web graph (cc-main-2026-jul-aug-oct): limmat-plumbing.example is #1,203,456 of 120,000,000 domains by how well linked it is (harmonic centrality), #2,345,678 by PageRank. Common Crawl's own number, not Google's, and information only.

How much this covers: Google says Search Console's Links report “isn't a comprehensive list of every link on your site”, and each of its tables stops at 1,000 rows. Bing's links here are a sample of 2 links to your home page. The backlink check opened 40 known linking pages (100 at most). Common Crawl holds only the pages its monthly crawl reached. Treat the numbers as a sample, not a full count.

### Links to other sites

2 of your 3 crawled pages link to other sites, 6 sites in all; the top 5 are below. Pages that make claims should link to their sources (CONTENT-10). Information only: none of this changes the score.

- `haustechnik-grosshandel.example` 40 addresses
- `maps.example` 30 addresses
- `normen.example` 12 addresses
- `café.example` 3 addresses
- `zueri-news.example` 2 addresses

## Site & content

Information only: nothing here changes the score.

### You and zurich-heating.example

| Measure | You | zurich-heating.example |
| --- | ---: | ---: |
| Pages that can be indexed | 1,180 | 640 |
| Pages with a meta description (%) | 72 (behind) | 91 |
| Pages with an H1 (%) | 98 (ahead) | 88 |
| Words on a typical page | 540 | 810 |
| Pages with structured data (%) | 64 (ahead) | 30 |
| AI crawlers robots.txt keeps out | 2 | 0 |
| Blocker and high findings the crawl found | 3 (ahead) | 5 |

### Score views

Estimates, not part of the score.

| View | Score | What it is |
| --- | ---: | --- |
| Trust signals (E-E-A-T) | 70/100 | 7 of 10 signals found · missing: author pages, sources cited, customer reviews. SEO Supervisor's own check, not a Google score |
| Local SEO | 59/100 | The Local business area's score |
| Content quality | 87/100 | The Headings & content area's score |

Trust signals to add. They're suggestions, not findings: they never change the score, and not every signal fits every site.

- **Author pages:** Link each author's name to a page about them (role, experience, credentials), and give the author a `url` in the schema. See CONTENT-07.
- **Sources cited:** Link the source next to each fact and figure in your content. See CONTENT-10.
- **Customer reviews:** Show real reviews, testimonials or case studies from customers. Only real ones count: never invent or edit them. See TRUST-05.

Trust signals found:

- **About page:** /about/ linked from the footer
- **Contact details:** tel: and mailto: links on every page
- **Organization schema:** Plumber schema on /
- **Author names:** “By Anna Keller” on articles
- **Dates on articles:** datePublished on 38 of 40 articles
- **Policies:** privacy, terms & returns pages
- **HTTPS and security headers:** HTTPS on every page

### Structured data on each page

1,149 pages of 1,240 crawled have structured data. By type: BreadcrumbList 1,138 · BlogPosting 558 · Product 442 · Plumber 80 · Service 58 · WebPage 10 · Organization 1 · WebSite 1. Information only; schema problems are findings.

| Types | Pages | For example |
| --- | ---: | --- |
| BlogPosting, BreadcrumbList | 558 | `/blog/bleed-a-radiator/` |
| BreadcrumbList, Product | 442 | `/boilers/combi/` |
| BreadcrumbList, Plumber | 80 | `/plumber-zurich/` |
| BreadcrumbList, Service | 58 | `/boilers/conventional/` |
| WebPage | 10 | `/about/` |
| Organization, WebSite | 1 | `/` |

### Local business

Information only: none of this changes the score. 250 m is our own line for the address check.

A business like this (schema.org files Plumber under home and construction) usually goes to its customers, and its schema gives a street address. If customers come to that address too, keep it on the site and in the schema, and list the towns it serves as areaServed (LOCAL-12). If they don't, Google asks a business to hide an address where it doesn't serve customers (LOCAL-06).

- LocalBusiness schema with a street address
- “We come to you” on /emergency/
- areaServed lists 12 towns
- Opening hours for the showroom
- A map embed on /contact/
- Phone number in the header

OpenStreetMap lists 14 other places of the same kind (plumbers) within 2 km of the schema's geo: about 1.1 per km². Context only: volunteers keep OpenStreetMap, so it can miss businesses or list closed ones.

- Müller & Söhne Sanitär 350 m
- Huber Haustechnik 550 m
- Keller Sanitär 700 m
- Brunner Heizung 850 m
- Meier & Partner Sanitär 1 km
- Steiner Haustechnik 1.1 km
- Frei Installationen 1.3 km
- Graf Heizung + Sanitär 1.4 km
- Baumann Sanitär 1.6 km
- Wyss Haustechnik 1.8 km

OpenStreetMap's Nominatim places “Musterstrasse 12, 8004 Zürich” 420 m from the schema's geo. Check which is right on a map: geo should mark the business's own door (LOCAL-06).

Map data © OpenStreetMap contributors, under the Open Database License (https://www.openstreetmap.org/copyright).

### Local rank grid

Where your business appears in the list Google's Places API returns near each spot: an approximation of Google Maps results, not a copy. Each square is a spot 1.5 km apart around your business, north at the top, and the outlined square is your business. Checked on 19 Nov 2026. Information only: it doesn't change the score.

#### plumber

Top 3 at 7 of 25 spots · top 10 at 16 · not in the top 20 at 3 · 1 not checked

```
North
 12   8   5   9 20+
  6   3   2   4  15
  4   2 [1]   3  11
  7   3   2   -  18
20+  10   6  14 20+
```

#### emergency plumber & heating

Top 3 at 1 of 25 spots · top 10 at 6 · not in the top 20 at 13

```
North
20+ 20+  19 20+ 20+
20+  11   7  13 20+
 16   5 [2]   6 20+
20+   9   4  12 20+
20+ 20+  17 20+ 20+
```

Places data: Google Maps

Some results include data © a local listings partner.

Two spots were checked again after a timeout.

### Writing notes

Long sentences and paragraphs, stock phrases, tone words that add no fact, formal or noun-heavy wording, sentences all of one length, generic headings and guides with few checkable facts, on English pages, with Flesch reading ease (0 to 100, higher is easier) as a rough guide. Code and tables are left out. These notes help the writing; they never change the score.

- `/blog/heat-pump-guide/` 11 sentences over 35 words · stock phrases: “in today's fast-paced world”, “look no further” · reading ease 40 · longest sentence: “When you choose a heat pump & a buffer tank for an older house in Zürich, there are many “rules of thumb”…”
- `/blog/bleed-a-radiator/` 10 sentences over 35 words · 1 paragraph over 150 words · stock phrases: “peace of mind” · reading ease 41 · longest sentence: “If the radiator is warm at the bottom but cold at the top, air is trapped inside, so switch the heating off, wait until the radiators are cool and hold a cloth under the valve while you turn the key a quarter turn and let the hiss stop on its own before you close it again.”
- `/blog/boiler-pressure-too-low/` 9 sentences over 35 words · 2 paragraphs over 150 words · reading ease 42 · longest sentence: “Most combi boilers want between 1 and 1.5 bar when the heating is cold, and if the gauge keeps falling below 1 bar every few days there is usually a small leak somewhere in the system, which is worth finding before it damages a floor or a ceiling.”
- `/blog/fix-a-dripping-tap/` 8 sentences over 35 words · stock phrases: “peace of mind” · reading ease 43 · longest sentence: “A tap that drips once a second wastes more than 15 litres a day, and in most older mixer taps the cause is a worn washer or ceramic cartridge that takes ten minutes to replace once the water to that tap has been isolated at the valve under the sink.”
- `/blog/unblock-a-kitchen-sink/` 7 sentences over 35 words · 1 paragraph over 150 words · reading ease 44 · longest sentence: “Before you pour anything caustic down a blocked kitchen sink, try a plunger with the overflow covered and then take the trap off with a bucket underneath, because most blockages are grease and food sitting in the trap and come out in one piece.”
- `/blog/frozen-pipes/` 6 sentences over 35 words · 2 paragraphs over 150 words · stock phrases: “peace of mind” · reading ease 45 · longest sentence: “When a pipe freezes, turn off the water at the stopcock first, open the tap it feeds and warm the pipe slowly with a hairdryer from the tap end back towards the frozen section, never with a naked flame, so that the thawing water has somewhere to go.”
- `/blog/combi-vs-system-boiler/` 5 sentences over 35 words · reading ease 46 · longest sentence: “A combi boiler heats water as you use it and suits a flat with one bathroom, while a system boiler with a cylinder copes better when two showers run at the same time, which is why the right choice depends far more on the household than on the boiler itself.”
- `/blog/heat-pump-running-costs/` 4 sentences over 35 words · 1 paragraph over 150 words · stock phrases: “peace of mind” · reading ease 47 · longest sentence: “What a heat pump costs to run depends on how well the house holds its heat, the flow temperature the radiators need and the electricity tariff, so a well-insulated house with underfloor heating can run for less than half of what an old oil boiler cost.”
- `/blog/underfloor-heating-guide/` 3 sentences over 35 words · 2 paragraphs over 150 words · reading ease 48 · longest sentence: “Wet underfloor heating is laid in a screed and takes days to warm through the first time, while electric mats sit under the tiles and warm a bathroom in minutes, so the right system depends on whether you are renovating one room or the whole house.”
- `/blog/low-water-pressure/` 2 sentences over 35 words · stock phrases: “peace of mind” · reading ease 49 · longest sentence: “If the pressure is low at every tap, check that the main stopcock is fully open before anything else, because a valve left half closed after earlier work is the most common cause we find and costs nothing to fix.”
- `/blog/radiator-sizes/` 1 sentence over 35 words · 1 paragraph over 150 words · longest sentence: “A radiator that is too small for the room never reaches a comfortable temperature on a cold day, so measure the room, note how many outside walls and windows it has and size the radiator from its heat output rather than from its width.”

### Descriptions and keyword use

How the descriptions and the main keyword are written, for information: these notes never change the score. Each English page's main phrase is taken from its title; the 3% and 5% lines are our own, from CONTENT-03's “no density targets above about 2–3%”.

210 of 600 descriptions (35%) end in a stock call to action or in a last sentence other pages share. Verdict: a cluster. Most are in `/plumber-<town>/` (72 of 80 pages), `/blog/` (60 of 400 pages), so that section's template is the fix.

Keyword use on 440 English pages: 400 natural · 30 missing · 8 repetitive · 2 forced.

- `/plumber-zurich/` “plumber Zürich & area”: missing, not in the H1 or the first 100 words
- `/blog/bleed-a-radiator/` “how to bleed a radiator”: repetitive, over 3% of the words (3.5% of the words)
- `/blog/boiler-pressure-too-low/` “boiler pressure too low”: forced, over 5% of the words, or in most subheadings (4% of the words)
- `/blog/fix-a-dripping-tap/` “fix a dripping tap”: missing, not in the H1 or the first 100 words
- `/blog/unblock-a-kitchen-sink/` “unblock a kitchen sink”: repetitive, over 3% of the words (5% of the words)
- `/blog/frozen-pipes/` “frozen pipes what to do”: forced, over 5% of the words, or in most subheadings (5.5% of the words)
- `/blog/combi-vs-system-boiler/` “combi vs system boiler”: missing, not in the H1 or the first 100 words
- `/blog/heat-pump-running-costs/` “heat pump running costs”: repetitive, over 3% of the words (6.5% of the words)
- `/blog/underfloor-heating-guide/` “underfloor heating cost”: forced, over 5% of the words, or in most subheadings (7% of the words)
- `/blog/low-water-pressure/` “low water pressure in the house”: missing, not in the H1 or the first 100 words
- `/blog/radiator-sizes/` “what size radiator do i need”: repetitive, over 3% of the words (8% of the words)
- `/blog/smart-thermostats/` “smart thermostat worth it”: forced, over 5% of the words, or in most subheadings (8.5% of the words)

### Audience check

What your key pages give each audience you named, with evidence from the page. It's a checklist, not a score: it never changes the score or the findings. A missing item becomes new text only through brief or rewrite mode, and only with your yes.

#### Landlords & property managers

What they come for: a fixed price for a gas safety certificate. Checked on 2026-11-19.

- `/gas-safety/`
  - On the page: Who it's for: “Landlord gas safety certificates” in the H1 · Next step: a Book button above the fold
  - Missing: No price on the page or linked from it · No reviews from landlords
- `/pricing/`
  - On the page: Prices for boiler services from CHF 120

#### Homeowners in Zürich

What they come for: an emergency plumber tonight. Checked on 2026-11-19.

- `/emergency/`
  - On the page: 24/7 phone number in the header
  - Missing: No call-out price

### Product data

Of 40 products in the schema: 38 with a brand, 12 with a GTIN or MPN, 40 with a SKU, 5 with a colour, 9 with a size, 3 with a material, 30 with a category. Google recommends each one where the product has it, so a GTIN, colour or material can rightly be missing. Information only: it doesn't change the score.

### Page scores

Each page with open findings, scored with the same rules as the site but counting only the findings listed for that page. It's SEO Supervisor's own score, not Google's, and it doesn't change the site score. Pages come from the findings' examples, so a finding with more cases than examples can affect pages not listed here.

| Page | Score | Open findings |
| --- | ---: | --- |
| `/` | 59/100 | F-002, F-003 |
| `/plumber-adliswil/` | 59/100 | F-001 |
| `/plumber-bulach/` | 59/100 | F-001 |
| `/plumber-dietikon/` | 59/100 | F-001 |
| `/plumber-dubendorf/` | 59/100 | F-001 |
| `/plumber-horgen/` | 59/100 | F-001 |
| `/plumber-kloten/` | 59/100 | F-001 |
| `/plumber-thalwil/` | 59/100 | F-001 |
| `/plumber-uster/` | 59/100 | F-001 |
| `/plumber-wadenswil/` | 59/100 | F-001 |
| `/plumber-wetzikon/` | 59/100 | F-001 |
| `/plumber-winterthur/` | 59/100 | F-001 |
| `/plumber-zurich/` | 59/100 | F-001 |
| `/boiler-service-plans/` | 98/100 | F-015, F-016 |
| `/boilers/` | 98/100 | F-004 |
| `/boilers/combi/` | 98/100 | F-004 |
| `/offers/winter-2025/` | 98/100 | F-015 |
| `/blog/heat-pump-guide/` | 99/100 | F-009 |
| `/boilers/repair/` | 99/100 | F-008 |
| `/gallery/` | 99/100 | F-013 |
| `/o'brien-partners/` | 99/100 | F-011 |
| `/offers/spring-2025/` | 99/100 | F-011 |
| `/search?q=boiler&page=2` | 99/100 | F-008 |
| `/shop/thermostat-x2/` | 99/100 | F-010 |

### Crawl coverage

The crawl stopped at 1,240 pages (--max). It knew of 1,610 URLs on the site from links and sitemaps (the sitemaps list 1,580), so the site has at least 1,610 URLs.

Search Console counted 1,102 indexed pages (and 380 not indexed) on 2026-11-18; this crawl found 1,180 pages meant to be indexed before it stopped at --max. Information only: it doesn't change the score.

#### Site sections

How the crawled pages split across the site's top-level folders. Pages with nothing below them count as top-level pages (/). Information only.

| Section | Pages | Share |
| --- | ---: | ---: |
| `/` | 40 | 3% |
| `/blog/` | 600 | 48% |
| `/plumber-<town>/` | 80 | 6% |
| `/shop/` | 420 | 34% |
| `/boilers/` | 100 | 8% |

### What the browser saw

The sample pages loaded again in Chrome at desktop and phone size. Information only; what is a finding is listed with the other findings.

On a phone, the H1 is on the first screen on 1 of 3 pages and a button on 2 of 3; on desktop, 2 of 3 and 3 of 3. The first screen and the button are our own measures, not Google rules.

- `/boilers/combi/` 2 browser errors, first: TypeError: Cannot read properties of undefined (reading 'price') at Hero (components/hero.tsx:42) · the H1 isn't on the first screen on a phone · 120 hidden words (display:none 100, aria-hidden 20), most in “Free “no-fix-no-fee” guarantee & more” · links to #prices, #faq, which aren't on the page · opened at #reviews, the page scrolled away from it · no menu button found on a phone
- `/shop/` the H1 isn't on the first screen on a phone · the H1 isn't on the first screen on desktop · a link to #top, which isn't on the page · the phone menu button is covered by another layer
- `/account/` showed a login screen, so it wasn't compared or measured

You chose `/heat-pumps/?model=x2&size=8kw`: 120 words in the HTML, 940 after JavaScript and the steps (click #accept, scroll to #prices). What changed: h1: none → Heat pumps & buffer tanks; title: Loading… → Heat pumps | Limmat Plumbing. It showed a cookie wall. 1 browser error, first: ReferenceError: dataLayer is not defined.

### HSTS preload

HSTS preload: the header doesn't meet the preload list's rules: it lacks a max-age of at least 31536000 (one year) and includeSubDomains and preload. hstspreload.org says HSTS is recommended but preloading isn't: leaving the list is slow, and each change takes months to reach users. Information only: it doesn't change the score.

### App links and PDFs

The site links to its app. Phones open the site's links in the app only when a file on the site names the app. Google's post on app deep links (2 May 2025) says they don't change how Google ranks or shows pages: they take people from search results straight into the app. Information only: none of this changes the score.

- Android: `/.well-known/assetlinks.json` It's missing (404). That's fine if the app doesn't open the site's links.
- iOS: `/.well-known/apple-app-site-association` It isn't valid JSON (an unexpected token on line 3). iPhones won't open the site's links in the app until it's fixed.

PDFs on the site that 3 or more pages link to (our own cut-off), or that the menu links to. Microsoft Advertising's guide to AI search answers (8 Oct 2025) says to avoid relying on PDFs for core information: search engines can read text PDFs, but they often lack the headings and other structure HTML gives. If any of these hold something important, such as prices, a menu, specifications or opening hours, put it on an HTML page too. Information only: none of this changes the score.

- `/files/price-list%202026.pdf` linked from 14 pages, including the menu
- `/files/warranty.pdf` linked from 3 pages

### Lighthouse's accessibility checks

Lighthouse's own accessibility checks that failed on each page it ran, with the page elements it names (10 at most). Each check is pass or fail. They're Lighthouse's checks, not SEO Supervisor's, and they can't find everything: some problems, such as keyboard focus that gets trapped, only a person can check. Information only: they don't change the score.

#### `/` (Accessibility 88 · 2 failed checks)

- Image elements do not have \`\[alt\]\` attributes: `<img src="/images/van-0.jpg">`, `img.gallery-thumb`
- Background and foreground colors do not have a sufficient contrast ratio: `a.footer-link`, `p.small.muted`

#### `/boilers/` (Accessibility 91 · 1 failed check)

- Image elements do not have \`\[alt\]\` attributes: `<img src="/images/van-1.jpg">`, `img.gallery-thumb`

#### `/boilers/combi/` (Accessibility 84 · 1 failed check)

- Image elements do not have \`\[alt\]\` attributes: `<img src="/images/van-2.jpg">`, `img.gallery-thumb`

#### `/heat-pumps/` (Accessibility 86 · 1 failed check)

- Image elements do not have \`\[alt\]\` attributes: `<img src="/images/van-3.jpg">`, `img.gallery-thumb`

#### `/blog/` (Accessibility 93 · 1 failed check)

- Image elements do not have \`\[alt\]\` attributes: `<img src="/images/van-4.jpg">`, `img.gallery-thumb`

#### `/blog/boiler-sizes/` (Accessibility 79 · 1 failed check)

- Image elements do not have \`\[alt\]\` attributes: `<img src="/images/van-5.jpg">`, `img.gallery-thumb`

#### `/contact/` (Accessibility 90 · 1 failed check)

- Image elements do not have \`\[alt\]\` attributes: `<img src="/images/van-6.jpg">`, `img.gallery-thumb`

#### `/plumber-zurich/` (Accessibility 82 · 1 failed check)

- Image elements do not have \`\[alt\]\` attributes: `<img src="/images/van-7.jpg">`, `img.gallery-thumb`

#### `/plumber-winterthur/` (Accessibility 80 · 1 failed check)

- Image elements do not have \`\[alt\]\` attributes: `<img src="/images/van-8.jpg">`, `img.gallery-thumb`

#### `/shop/` (Accessibility 74 · 1 failed check)

- Image elements do not have \`\[alt\]\` attributes: `<img src="/images/van-9.jpg">`, `img.gallery-thumb`

#### `/shop/thermostat-x2/` (Accessibility 77 · 1 failed check)

- Image elements do not have \`\[alt\]\` attributes: `<img src="/images/van-10.jpg">`, `img.gallery-thumb`

#### `/about/` (Accessibility 89 · 1 failed check)

- Image elements do not have \`\[alt\]\` attributes: `<img src="/images/van-11.jpg">`, `img.gallery-thumb`

## Since last audit

Compared with the crawl of 20 Oct 2026.

Google ranking updates in this period: August 2026 spam update (26–29 Aug) · October 2026 core update (28 Oct – 12 Nov) · November 2026 reviews update (17 Nov, still rolling out)

Google Search Central announcements in this period: Update to the site reputation policy & “parasite” pages (28 Aug) · A new report in Search Console (5 Nov)

### Regressions

- `/blog/heat-pump-guide/` H1 removed: 1 → 0
- `/boilers/combi/` Now slower (real visitors): LCP 3.1 s → LCP 4.6 s
- `/` Now noindex: index → noindex
- `/guides/dns/` Now an error: 200 → 500
- `/shop/thermostat-x2/` Schema fields removed: Product lost aggregateRating, offers
- `/robots.txt` robots.txt changed: − Allow: /blog/ · + Disallow: /search?q=\* & /cart/
- `/plumber-uster/` Left the sitemap: listed → none
- `/de/` hreflang changed: hreflang changed: − de → /de/b/
- `/about/` Open Graph tags removed: og:title, og:image → none
- `/blog/fix-a-dripping-tap/` Word count fell: 900 → 410
- `/old-offer/` Redirect changed: 301 → /offers/ → 302 → /

### Improvements

- `/heat-pumps/` Canonical changed: https://staging.limmat-plumbing.example/heat-pumps/ → https://www.limmat-plumbing.example/heat-pumps/
- `/contact/` Error fixed: 404 → 200
- `/` Now faster (lab): LCP 4.2 s → LCP 3.2 s
- `/gallery/` Schema added: none → ImageGallery
- `/emergency/` H1 added: 0 → 1

### Other changes

- `/boilers/repair/` Title changed: Boiler Repair → Boiler Repair Zürich - Fast & Friendly 24/7 | Limmat Plumbing & Heating
- `/boilers/` Description changed: Boilers. → Boiler service & “same-day” repair.
- `/pricing/` H1 changed: Prices → Prices & fees
- `/blog/boiler-sizes/` H2s changed: H2s changed: 3 → 4; − Prices · + Plans and prices
- `/faq/` Retired schema removed: HowTo
- `/heat-pumps/` Joined the sitemap: none → listed
- `/waermepumpen/` Now redirects: none → 301 → /heat-pumps/
- `/kontakt/` Redirect removed: 301 → /contact/ → none
- `/shop/` Open Graph tags added: none → og:description, og:url
- `/blog/unblock-a-kitchen-sink/` Word count grew: 300 → 820
- `/shop/valve-k1/` Schema fields added: Product gained gtin13
- `/offers/spring-2025/` No longer noindex: noindex → index
- `/gallery/old/` Schema removed: ImageGallery → none
- `/beta/` a-future-kind: x → y

This crawl stopped at its page limit (--max), so pages it didn't reach aren't listed as gone.

### Pages added

- `/blog/winter-heating-check-2026/`
- `/blog/boiler-service-offer-2026/`
- `/heat-pumps/air-to-water/`
- `/plumber-uster/`
- `/shop/valve-k1/`

### Links dropped

- Sites linking to you (Search Console): 120 → 70 (−42%) since the last audit. Information only: it doesn't change the score. To find which links went, run the backlink check (backlinks.mjs) on Search Console's Latest links export or Bing's sample: it lists the links that are gone.

### Audit timeline

Every crawl filed in seo-audit/history, newest first, each compared with the one before it. Crawler findings are the crawler's own count, before the audit's review. – means it couldn't be told: that crawl or the one before covered part of the site. Information only.

| Crawl | Pages | Crawler findings | Regressions | Improvements | Pages added | Pages gone |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 20 Nov 2026 | 1,240 | 33 | 11 | 5 | 212 | – |
| 20 Oct 2026 | 1,028 | 35 | 1 | 3 | 12 | 134 |
| 20 Aug 2026 | 1,150 | 38 | 2 | 5 | 60 | 10 |
| 21 Jul 2026 | 1,100 | 40 | – | – | – | – |

### Change check

Change check, 3 pages changed on 1 Oct 2026, 28 days before and after: Google Search clicks likely up, about +18% compared with 20 similar unchanged pages (likely range +5% to +33%). This shows what happened to the numbers, not why. Information only.

## Fixed

- **F-006** The sitemap listed localhost URLs: sitemap.ts uses the same SITE\_URL constant as the metadata helper. (`src/app/sitemap.ts`). Verified: re-crawl 20 Nov: all 1,240 URLs on `https://www.limmat-plumbing.example` · checked on this computer only. Once it's live, re-crawl the live site with --fresh, then look again in Search Console two weeks later.
- **F-005** 52 canonicals pointed at the staging host: metadataBase now reads SITE\_URL, which fails the build if missing; production env updated. (`src/lib/seo.ts`, `next.config.ts`). Verified: re-crawl 20 Nov: 0 canonicals on the wrong host · checked on the live site. Look again in Search Console from 4 Dec 2026: Google recrawls a changed page within a few days to a few weeks.

## Passing

- **REND-01** Content is in the server HTML, not only in JavaScript (src/app/\[slug\]/page.tsx is a server component)
- **REND-02** Collapsed content stays in the HTML (src/components/Tabs.tsx renders every panel into the HTML)
- **CONTENT-02** Heading levels are not skipped
- **CONTENT-05** No thin pages
- **SCHEMA-01** JSON-LD parses without errors
- **SCHEMA-02** LocalBusiness and WebSite schema on the home page (src/app/layout.tsx:44)
- **URL-02** One trailing-slash style, the other variant redirects
- **MAP-01** The sitemap is valid XML
- **MAP-05** robots.txt answers 200 and names the sitemap
- **CRAWL-07** No internal links to broken pages
- **LINK-01** Every page is within 3 clicks of the home page
- **LOCAL-01** Name, address & phone match across the site (src/data/locations.ts gives each branch its own page)
- **LOCAL-06** The address is in the LocalBusiness schema (src/lib/schema.ts builds LocalBusiness per branch)
- **PERF-03** The first image is not lazy-loaded on most templates
- **META-03** Every page has a meta description
- **AI-01** An llms.txt is not required and none is served
- **SHOP-01** Products have price and availability (src/app/shop/\[slug\]/page.tsx reads price and stock live)
- **SVC-01** Each service has its own page (src/app/services/\[slug\]/page.tsx: one page per service)
- **MAP-02** The sitemap listed localhost URLs (fixed)
- **URL-04** 52 canonicals pointed at the staging host (fixed)

## Limits

- **Core Web Vitals for the town pages:** Too few Chrome visits for field data; the lab numbers are on the Overview.
- **SHOP-05:** Merchant Center feed: no access to the account.
- **CDN/WAF behaviour toward search & AI crawlers:** Can't be seen from a crawl; check after launch with **URL Inspection**.
- **TRUST-03 Privacy and terms pages are linked from every page:** Marked passed with no proof (a file:line, or the script that checked it), so it doesn't count toward the score.
- **122 of the 158 rules that apply:** The audit has no result for them (a pass, a finding or a reason it couldn't check), so they weren't checked in this run and the score leaves them out: AI-03, AI-04, AI-05, AI-06, CONTENT-03, CONTENT-06, CONTENT-07, CONTENT-08, CONTENT-09, CONTENT-10, CONTENT-11, CONTENT-12, CONTENT-13, CRAWL-01, CRAWL-03, CRAWL-04, CRAWL-05, CRAWL-06, CRAWL-08, CRAWL-09, and 102 more.
- Crawled `https://www.limmat-plumbing.example` with `--outside --lighthouse all`, stopped at 1,240 pages (--max).
- F-010 is won't fix: the owner has no review system yet, so there are no real ratings to mark up (accepted in the SEO profile).
- Matomo & PostHog numbers cover 22 Aug to 19 Nov 2026; Clarity's cover the 3 days before 20 Nov.

## How the score works

Every checked rule is worth 10 points. A rule that passes, or whose findings are all fixed, earns 10. A rule with open findings earns by its worst one: low 8, medium or decision 6, high 3, blocker 0. The score is the share of points earned. Each open blocker caps it: one at 59, two at 49, three at 39. While any finding is open, except one marked won't fix, it stops at 99: 100 means nothing is left to fix. While a blocker is open, the panel also shows the score you reach once it is fixed. Area scores use the same rules within each area. This is SEO Supervisor's own score, not Google's: it counts only the rules this audit checked, and search engines don't use it.
