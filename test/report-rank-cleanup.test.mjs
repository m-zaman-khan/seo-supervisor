import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmp } from "./helpers.mjs";
import { render } from "../skills/seo-supervisor/scripts/render-report.mjs";

const O = "https://www.example.com";
const days = (from, to) =>
  Array.from({ length: 10 }, (_, i) => ({
    date: `2026-12-0${i}`.replace("0-", "-").slice(0, 10),
    position: +(from + ((to - from) * i) / 9).toFixed(1),
    clicks: 1,
    impressions: 10,
  }));
const RANKINGS = {
  source: "rankings",
  site: O,
  date: "2026-12-15",
  period: "Last 90 days, 2026-09-17 to 2026-12-15",
  phrases: [
    {
      phrase: "boiler repair <b>zurich</b>",
      page: `${O}/boilers/repair/`,
      position: 3.2,
      before: 6.8,
      change: 3.6,
      clicks: 412,
      daily: days(8, 3.2),
      since: "2025-09-02",
    },
    {
      phrase: "emergency plumber",
      page: `${O}/emergency/`,
      position: 2.1,
      before: 2.4,
      change: 0.3,
      clicks: 655,
      daily: days(2.6, 2.1),
      since: "2026-09-17",
    },
    {
      phrase: "combi boiler price",
      page: `${O}/boilers/combi/`,
      position: 9.6,
      before: 6.1,
      change: -3.5,
      clicks: 58,
      daily: days(5.5, 9.6),
      since: "2026-09-17",
    },
    { phrase: "blocked drain", position: null, daily: [], since: null },
  ],
};
const CLEANUP = {
  source: "page-cleanup",
  site: O,
  date: "2026-12-15",
  counts: { remove: 1, merge: 1, noindex: 0, improve: 0 },
  pages: [
    {
      path: "/offers/<spring>/",
      url: `${O}/offers/spring/`,
      action: "remove",
      facts: ["no impressions in Google", "60 words of its own"],
    },
    {
      path: "/blog/sizes-2/",
      url: `${O}/blog/sizes-2/`,
      action: "merge",
      into: "/blog/sizes/",
      facts: ["88% the same as /blog/sizes/"],
    },
  ],
  notes: [],
};
function draw(files = { "rankings.json": RANKINGS, "page-cleanup.json": CLEANUP }) {
  const dir = tmp();
  for (const [f, j] of Object.entries(files)) writeFileSync(join(dir, f), JSON.stringify(j));
  return render(
    {
      site: { name: "S", url: O },
      run: { date: "2026-12-15", pagesCrawled: 9 },
      findings: [],
      passed: [{ rule: "META-01", title: "t", category: "Metadata" }],
    },
    { dir, mdFile: "r.md" },
  );
}
const tab = (html, id) => {
  const i = html.indexOf(`id="p-${id}"`);
  return html.slice(i, html.indexOf('<section class="tp"', i + 1) >>> 0);
};

test("Your target searches: a card on Search & AI with each search's line, its change and its position now", () => {
  const { html, md } = draw(),
    s = tab(html, "search-ai"),
    card = s.slice(
      s.indexOf("<h3>Your target searches"),
      s.indexOf("</article>", s.indexOf("<h3>Your target searches")),
    );
  assert.ok(
    s.indexOf('<div class="board"><article class="gcard s6"><h3>Your target searches</h3>') >= 0,
    "the first card",
  );
  assert.match(
    card,
    /<p class="clede">Google's average position, last 90 days\. Up the list is better\. From your Search Console, kept on your computer since 2 Sept 2025\.<\/p>/,
  );
  assert.match(
    card,
    /<span class="q">boiler repair &lt;b&gt;zurich&lt;\/b&gt;<small><code>\/boilers\/repair\/<\/code> · 412 clicks<\/small><\/span><svg class="spark"/,
  );
  assert.match(card, /<span class="chg up">↑ 3\.6<\/span><span class="pos">3\.2<small>now<\/small><\/span>/);
  assert.match(card, /<span class="chg">no change<\/span>/);
  assert.match(card, /<span class="chg dn">↓ 3\.5<\/span>/);
  assert.match(
    card,
    /<small>Search Console has no data for this exact search<\/small><\/span><span class="nodata">no data<\/span>/,
  );
  assert.match(
    card,
    /<p class="cnote">An average over everyone who saw your site, not one results page: what one person sees in one place can differ\.<\/p>/,
  );
  assert.match(
    md,
    /### Your target searches[\s\S]*\| boiler repair \\<b\\>zurich\\<\/b\\> \| 3\.2 \| 6\.8 \| up 3\.6 \| `\/boilers\/repair\/` \|/,
  );
});

test("Pages to improve, merge or remove: each page a question on Decisions, with the suggestion marked", () => {
  const { html, md } = draw(),
    d = tab(html, "decisions");
  assert.ok(
    d.indexOf("<h2>Pages to improve, merge or remove</h2>") < d.indexOf("<h2>Your decisions</h2>") ||
      !d.includes("Your decisions"),
  );
  assert.match(
    d,
    /Google: "deleting the unhelpful content can help the good content on your site perform better", but "Deleting content is a last resort"\. Each page is your decision; nothing changes until you say which\./,
  );
  assert.match(
    d,
    /<h3>What should happen to <code>\/offers\/&lt;spring&gt;\/<\/code>\?<\/h3><p class="ctx">no impressions in Google · 60 words of its own<\/p>/,
  );
  assert.match(
    d,
    /<li class="opt rec"><span class="tagrow"><span class="olbl">Option D<\/span><span class="st ok">Suggested<\/span><\/span>Remove<\/li>/,
  );
  assert.match(
    d,
    /<li class="opt rec"><span class="tagrow"><span class="olbl">Option B<\/span><span class="st ok">Suggested<\/span><\/span>Merge into <code>\/blog\/sizes\/<\/code><\/li>/,
  );
  assert.ok(!d.includes("No decisions needed"));
  assert.match(html, /id="t-decisions"[^>]*>[\s\S]{0,200}?2/, "the tab counts them");
  assert.match(
    md,
    /### Pages to improve, merge or remove[\s\S]*- `\/blog\/sizes-2\/`: 88% the same as \/blog\/sizes\/\. Suggested: merge into `\/blog\/sizes\/`\./,
  );
});

test("without the files there's no card and no questions", () => {
  const { html, md } = draw({});
  assert.ok(!html.includes("Your target searches") && !html.includes("Pages to improve, merge or remove"));
  assert.ok(!md.includes("Your target searches"));
});
