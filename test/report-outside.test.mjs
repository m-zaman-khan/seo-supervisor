// @ts-check
// Other companies' numbers on the Search & AI tab, as in mock E (approved 9 Dec 2026): two bar cards before the
// click charts, each naming where its numbers came from and when.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SKILL, tmp } from "./helpers.mjs";
import { render } from "../skills/seo-supervisor/scripts/render-report.mjs";

const SAMPLE = JSON.parse(readFileSync(join(SKILL, "examples", "local-business-audit.json"), "utf8"));
const tabOf = (html, id) => {
  const i = html.indexOf(`id="p-${id}"`);
  return i < 0 ? "" : html.slice(i, html.indexOf('<section class="tp"', i + 1) >>> 0);
};
/** The Search & AI tab, with outside-data.json beside the audit when items are given. @param {any[]} [items] */
const searchTab = items => {
  const dir = tmp();
  if (items) writeFileSync(join(dir, "outside-data.json"), JSON.stringify({ items }));
  return tabOf(render(SAMPLE, { dir, mdFile: "seo-audit.md" }).html, "search-ai");
};
const site = "https://plumber.example";
const REFDOMAINS = {
  source: "Ahrefs connector (site-explorer-referring-domains)",
  date: "2026-12-09",
  kind: "refdomains",
  value: [
    { domain: "home-guide.example", domain_rating: 61, dofollow_links: 3 },
    { domain: "zurich-news.example", domain_rating: 74, dofollow_links: 1, first_seen: "2025-03-14T08:00:00Z" },
    { domain: "builders-blog.example", domain_rating: 33, dofollow_links: 1 },
    { domain: "city-directory.example", domain_rating: 39, dofollow_links: 1 },
    { domain: "heating-forum.example", domain_rating: 48, dofollow_links: 2 },
  ],
};
const KEYWORDS = {
  source: "Semrush (owner's key)",
  date: "2026-12-09",
  kind: "keywords",
  value: [
    { keyword: "combi boiler service", volume: 590, best_position: 7, best_position_url: `${site}/boilers/combi/` },
    { keyword: "boiler repair zurich", volume: 880, best_position: 4, best_position_url: `${site}/` },
    { keyword: "burst pipe repair", volume: 320, position: 6, url: `${site}/burst-pipe/` },
    { keyword: "emergency plumber", volume: 480, position: 12, url: `${site}/emergency/` },
  ],
};
// Mock E's two cards, word for word. The page only adds <wbr> after a site name's dots and hyphens, so a long name
// wraps there instead of mid-word.
const MOCK_E =
  '<article class="gcard s3"><h3>Sites that link to you</h3><p class="clede">Top referring domains by Domain Rating. From Ahrefs through this app\'s Ahrefs connector, 9 Dec 2026.</p><div class="cb"><ol class="bars"><li><span class="bl"><code>zurich-news.example</code></span><span class="bt b5" aria-hidden="true"><i style="width:100%"></i></span><span class="bv b5"><b>74</b> DR<small>1 link, since Mar 2025</small></span></li><li><span class="bl"><code>home-guide.example</code></span><span class="bt b5" aria-hidden="true"><i style="width:82.4%"></i></span><span class="bv b5"><b>61</b> DR<small>3 links</small></span></li><li><span class="bl"><code>heating-forum.example</code></span><span class="bt b5" aria-hidden="true"><i style="width:64.9%"></i></span><span class="bv b5"><b>48</b> DR<small>2 links</small></span></li><li><span class="bl"><code>city-directory.example</code></span><span class="bt b5" aria-hidden="true"><i style="width:52.7%"></i></span><span class="bv b5"><b>39</b> DR<small>1 link</small></span></li><li><span class="bl"><code>builders-blog.example</code></span><span class="bt b5" aria-hidden="true"><i style="width:44.6%"></i></span><span class="bv b5"><b>33</b> DR<small>1 link</small></span></li></ol></div><p class="cnote">Other companies\' estimates, shown with their source and date. They never change the score.</p></article><article class="gcard s3"><h3>Searches you rank for</h3><p class="clede">Top keywords by searches a month. From Semrush with your own key, 9 Dec 2026.</p><div class="cb"><ol class="bars"><li><span class="bl"><code>boiler repair zurich</code></span><span class="bt b5" aria-hidden="true"><i style="width:100%"></i></span><span class="bv b5"><b>880</b> a month<small>position 4, /</small></span></li><li><span class="bl"><code>combi boiler service</code></span><span class="bt b5" aria-hidden="true"><i style="width:67%"></i></span><span class="bv b5"><b>590</b> a month<small>position 7, /boilers/combi/</small></span></li><li><span class="bl"><code>emergency plumber</code></span><span class="bt b5" aria-hidden="true"><i style="width:54.5%"></i></span><span class="bv b5"><b>480</b> a month<small>position 12, /emergency/</small></span></li><li><span class="bl"><code>burst pipe repair</code></span><span class="bt b5" aria-hidden="true"><i style="width:36.4%"></i></span><span class="bv b5"><b>320</b> a month<small>position 6, /burst-pipe/</small></span></li></ol></div><p class="cnote">Other companies\' estimates, shown with their source and date. They never change the score.</p></article>';

test("outside numbers draw mock E's two cards, before the click charts", () => {
  const tab = searchTab([REFDOMAINS, KEYWORDS]);
  const at = tab.indexOf('<article class="gcard s3"><h3>Sites that link to you');
  assert.ok(at > 0, "the first card is there");
  const cards = tab.slice(at, tab.indexOf('<article class="gcard s4 r3"><h3>Pages with the most clicks', at));
  assert.equal(cards.replace(/<wbr>/g, ""), MOCK_E);
  assert.ok(cards.includes("<code>city-<wbr>directory.<wbr>example</code>"));
  assert.ok(tab.includes('<div class="board"><article class="gcard s3"><h3>Sites that link to you'));
});

test("with no outside numbers the tab is as it was", () => {
  const tab = searchTab();
  assert.ok(tab.includes("Pages with the most clicks"));
  assert.doesNotMatch(tab, /Sites that link to you|Searches you rank for/);
});

test("the newest numbers of a kind are shown, and the source says how they came", () => {
  const older = { ...REFDOMAINS, date: "2026-11-01", value: [{ domain: "old.example", domain_rating: 90 }] };
  const own = { ...REFDOMAINS, source: "Ahrefs API v3 (owner's key)", date: "2026-12-10" };
  const tab = searchTab([older, own]);
  assert.ok(!tab.includes("old.example"));
  assert.ok(tab.includes("From Ahrefs with your own key, 10 Dec 2026."));
  const other = searchTab([{ ...KEYWORDS, source: "Moz Pro export" }]);
  assert.ok(other.includes("Top keywords by searches a month. From Moz Pro export, 9 Dec 2026."));
  assert.ok(!other.includes("Sites that link to you"));
});

test("numbers saved by another app's connector are escaped", () => {
  const tab = searchTab([
    {
      ...REFDOMAINS,
      source: '<img src=x onerror="alert(1)">',
      value: [{ domain: "<script>x</script>", domain_rating: 5 }],
    },
  ]);
  assert.ok(!tab.includes("<script>x") && !tab.includes("<img src=x"));
  assert.ok(tab.includes("&lt;script&gt;x&lt;/script&gt;"));
});

test("a chat app's crawl report, with no Google data, shows the outside numbers too", () => {
  const crawl = JSON.parse(readFileSync(join(SKILL, "..", "..", "test", "golden", "fixture-site.crawl.json"), "utf8"));
  const dir = tmp();
  writeFileSync(join(dir, "outside-data.json"), JSON.stringify({ items: [REFDOMAINS] }));
  const tab = tabOf(render(crawl, { dir, withData: true }).html, "search-ai");
  assert.ok(tab.includes("Sites that link to you"));
});

test("a crawl's report shows the account data beside it only when asked", () => {
  const crawl = JSON.parse(readFileSync(join(SKILL, "..", "..", "test", "golden", "fixture-site.crawl.json"), "utf8"));
  const dir = tmp();
  writeFileSync(
    join(dir, "google.json"),
    JSON.stringify({
      source: "google",
      site: "https://example-security.com",
      period: "Last 90 days, 2026-08-20 to 2026-11-17",
      traffic: { "/": { clicks: 9, impressions: 90 } },
      queries: [{ query: "website security checker", clicks: 9, impressions: 90, position: 2 }],
    }),
  );
  assert.ok(!render(crawl, { dir }).html.includes("website security checker"), "a crawl alone is as before");
  assert.ok(render(crawl, { dir, withData: true }).html.includes("website security checker"));
});
