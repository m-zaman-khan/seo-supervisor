# URLs, canonicals and breadcrumbs (URL)

### URL-01 · One clean URL pattern per content type · high
- **Check:** crawler `url-format`. Code: route folders, slug generation.
- **Pass:** lowercase words joined by hyphens, using the words people actually search (`dmarc-checker`, `ssl-certificate-checker`, not `tool-17` or `dmarc-v2`). No IDs, dates, file extensions or version numbers in slugs. Each content type has a fixed prefix from the profile's URL map. Slugs are permanent; tools, guides and posts get linked from forums and docs for years.
- **Fix:** follow the profile's URL map. When a slug must change, 301 the old one (URL-07).
- **Unencoded links:** crawler `url-unencoded` (low) flags links whose path or query holds a space or a non-ASCII letter (`/my page/`, `/café/`). Google's URL structure guide asks for non-ASCII characters to be percent-encoded (`/caf%C3%A9/`). A non-ASCII host name is fine, and so are spaces around the address.

### URL-02 · One trailing-slash style, with the other variant redirecting · high
- **Check:** crawler `trailing-slash-mixed`, `slash-variant-no-redirect`, `slash-redirect-temporary`, `link-to-redirect`. Code: framework config (`trailingSlash` in Next.js), link helpers, canonical and sitemap builders.
- **Pass:** the profile names the style. Every page uses it, the other variant 301/308-redirects, and every internal link, canonical, sitemap `<loc>` and JSON-LD URL matches. Files keep no slash (`/sitemap.xml`, `/robots.txt`, `/llms.txt`).
- **Fix:** set it once in the framework, then fix the URL builders. Don't hand-edit links.
- **Temporary redirect:** `slash-redirect-temporary` (medium) flags the other variant redirecting with a 302, 303 or 307 on a staging or live server. Against a local dev server it's a note instead: dev servers often add the slash with a 302 (http-server does) where production doesn't.

### URL-03 · One host, HTTPS only · high
- **Check:** code: server/CDN config. Probe `http://` and the other `www` variant against production when you're allowed to.
- **Pass:** `http` and the non-preferred host 301 to `https://` plus the preferred host in one hop. Retired staging hosts redirect or sit behind auth.
- **Fix:** add the redirects at the edge (nginx, CDN or host settings).
- **Live check:** `--check-live` follows `http://` on the production host and flags no redirect (high) or more than one hop to HTTPS (medium). It also asks the other host (with or without `www`) for its `http://` and `https://` home page and one deeper page: `host-not-redirected` (high) when it shows the site itself, so every page exists twice; `host-redirect-hops` (medium) for more than one hop (an `http://` to `https://` step on the same host first is allowed, as HSTS preloading requires); `host-redirect-drops-path` (medium) when the deeper page lands on the home page. `redirect-temporary` (medium) flags a 302, 303 or 307 on any of these redirects, the http→https one included. An other host that doesn't resolve or answer is fine: the site has one host. Before launch it's listed under Limits, and so it is while the production host doesn't resolve.

### URL-04 · Every indexable page has a self-referencing, absolute canonical · high
- **Check:** crawler `canonical-missing`, `canonical-multiple`, `canonical-not-self`, `canonical-query`, `canonical-origin`, `canonical-bad-target`, `canonical-relative`, `canonical-one-url-sitewide`. Code: the metadata helper.
- **Pass:** exactly one canonical, absolute, on the production origin, with the right slash style and no query string, pointing at a 200 page. Variants (parameters, prefill links, product variants) canonicalize to the master page.
- **Where it's read:** the canonical can come from the `<head>` or an HTTP `Link: <url>; rel="canonical"` header; one in the `<body>` doesn't count. Use one method: a header and a link element that disagree are two canonicals (`canonical-multiple`). Write it as an absolute URL (`canonical-relative`, low). Source: Google, "How to specify a canonical URL".
- **Where it points:** `canonical-bad-target` (high) flags a canonical whose crawled target redirects, answers anything but 200, is noindex, or is disallowed by the robots.txt group Googlebot obeys (CRAWL-01). A page blocked like its target isn't flagged for that: Google can't read its canonical either. Google says noindex "will completely block the page from Search", and "Don't use the robots.txt file for canonicalization purposes" (How to specify a canonical URL, read 25 Nov 2026).
- **Fix:** build canonicals from the clean path plus one base-URL setting. Never build them from the request URL, which leaks `?utm_` tags.
- **After a fix:** Google may keep pages in a duplicate cluster for up to two weeks after the fix ("Fix canonicalization issues", Google Search Central), so URL Inspection can still show the old canonical for a while. Don't change the canonical again in the meantime.
- **Site-wide:** when the canonical is missing on at least 80% of indexable pages (and at least 3), the crawler reports one `*-sitewide` finding as a **blocker**, not one high per page. Keep it a blocker: it's the usual sign of a site with no SEO work. `canonical-one-url-sitewide` (blocker) is the same for canonicals that all name one other URL, often the home page: at least 3 pages, and at least 80% of the others (our own line), instead of a `canonical-not-self` per page. It's usually a template that writes one fixed address; Google asks for a self-referencing canonical on each canonical page.

### URL-05 · Breadcrumbs are visible, match their schema, and every level is a real page · high
- **Check:** crawler `breadcrumb-dead-level`, `breadcrumb-missing`. Code: breadcrumb component and BreadcrumbList builder.
- **Pass:** one array renders both the visible trail and BreadcrumbList. Every level except the last is a live hub page. Levels that exist only in the breadcrumb (e.g. "Resources" with no URL prefix) still have a real page at their URL.
- **Fix:** create the missing hub pages, and share one breadcrumb source.

### URL-06 · Item slugs can't clash with browse pages · medium
- **Check:** code: where items and categories share a namespace (e.g. `/blog/{post}/` and `/blog/{category}/`).
- **Pass:** a unique check covers both item and category slugs in each shared namespace, enforced in the database or a build check. Words the site will need later (`page`, `feed`, `tag`, `search`, `category`) are reserved.
- **Fix:** add the constraint and rename any clash with a redirect.

### URL-07 · Renames redirect automatically · medium
- **Check:** code: redirect source. Look for a `redirectFrom` (or similar) field on content and a build check that fails when a slug changes without a redirect.
- **Pass:** redirects are generated from data, go to the final URL in one hop, and every target resolves.
- **Fix:** add the field and the build check. Never change the URL of a page that already gets search impressions unless the owner agrees.
- **Crawler:** with `--urls` (old site URLs; `scripts/old-urls.mjs` builds the list from Search Console, the old sitemaps or a Pages export) or `--next-manifest`, each old URL is tested with and without its trailing slash: `redirect-broken` (high) when it ends in an error, `redirect-chain` (CRAWL-08) for more than one hop, and `old-url-temporary` (medium) for a 302, 303 or 307. A hop that only adds or drops the trailing slash is left to URL-02. `old-url-to-home` (medium) for each old URL that redirects to the home page; the home page's own other addresses (`/index.html`, `/home`, a bare language prefix like `/en/`) are left out. `old-urls-same-target` (medium) when 5 or more old URLs redirect to any one other page (our own line). Google says not to redirect many old URLs to one irrelevant page such as the home page, which "might be treated as a soft 404 error" (site moves with URL changes, checked 25 Nov 2026). Old pages merged into one new page may redirect there.
- **Redirect map:** give `--urls` old,new pairs (a CSV's first two columns, or `from` and `to` in JSON; a second column that isn't an address, like clicks, is ignored). An old URL that still answers 200 itself is `old-url-not-redirected` (high), and one that lands anywhere but its new URL is `redirect-wrong-target` (medium). Google: "map your old site's URLs to the URLs for the new site", with permanent redirects "as you indicated in your mapping".
- **Domain move:** after the move, add `--old-origin <the old domain>`. Each `--urls` path is then asked on the old domain itself, exactly as listed, rather than on the crawled site, and must 301 or 308 to its new URL, or to the same path on the new domain. The same findings apply: `old-url-not-redirected` when the old domain still shows its own page, `redirect-wrong-target` when the path is dropped or lands elsewhere, `old-url-temporary`, `redirect-chain` and `redirect-broken`. It asks at most 4 URLs at once on a server other than this machine, slows down when the old domain answers 429, and never asks a private address. Before the move, the old domain still serves its pages, so run it after.
- **What the new page lost:** each old URL that redirects is matched by path with the newest earlier crawl that has it (the `seo-crawl.json` this crawl replaces, then `history/`). A new page that lost the old page's title, its H1 or a structured data type, or that is noindex now, is `moved-page-lost` (medium). Retired rich-result types aren't counted, and noindex isn't with `--ignore-noindex`. With no earlier crawl of the old pages, a note says so: crawl the old site once before the move.
- **Pages with search clicks that broke:** `google.mjs fetch` (or `gsc-import.mjs --crawl`) matches Search Console's pages that had clicks in the period with the crawl by path. One that now answers 404, 410 or 5xx is `search-page-dead` (high): visitors from search land on an error. Fix: bring it back, or a 301 to the closest live page. Google's site-move guide points to the URLs that get the most traffic as the ones to map.
- **Linked pages that broke:** `scripts/links-import.mjs --crawl seo-audit/seo-crawl.json` matches the pages other sites link to (Search Console's Top linked pages, Bing's linked pages) with the crawl by path. One that returns 404 or 410, redirects in a loop, or redirects to the home page (Google: "might be treated as a soft 404 error") is `linked-page-broken` (medium); the home page's own other addresses (`/index.html`, `/home`, a bare language prefix like `/en/`) are left out. Fix: a 301 to the closest live page. Linked pages the crawl didn't reach aren't judged: pass them to the crawler with `--urls`, which records the ones that fail or redirect in the crawl's errors and redirects, and run links-import again.

### URL-08 · Pagination is crawlable and self-canonical · medium
- **Check:** crawler pages with `?page=` or `/page/N/`. Code: list components.
- **Pass:** page 2 and beyond are reachable through real `<a href>` links. Each page is indexable with a canonical to itself, not to page 1. Sort-order variants canonicalize to the unsorted page.
- **Fix:** render real pagination links and per-page canonicals.

### URL-09 · Every content item has one primary parent · medium
- **Check:** code: content model.
- **Pass:** where URLs are flat but breadcrumbs show a category or topic, every item has exactly one required primary category or topic. Changing it changes the breadcrumb, never the URL.
- **Fix:** add a required `primaryCategory` (or similar) field.
