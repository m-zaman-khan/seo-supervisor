// @ts-check
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, SKILL, SCRIPTS, tmp } from "./helpers.mjs";
import { render } from "../skills/seo-supervisor/scripts/render-report.mjs";
import { buildModel } from "../skills/seo-supervisor/scripts/report/model.mjs";
import { panelHtml, panelMd, byTab } from "../skills/seo-supervisor/scripts/report/panel.mjs";
import { findingTabs } from "../skills/seo-supervisor/scripts/report/findings.mjs";
import { sitePanels } from "../skills/seo-supervisor/scripts/report/panels/site.mjs";
import { linkPanels } from "../skills/seo-supervisor/scripts/report/panels/links.mjs";
import { aiPanels } from "../skills/seo-supervisor/scripts/report/panels/ai.mjs";
import { contentPanels } from "../skills/seo-supervisor/scripts/report/panels/content.mjs";
import { speedPanels } from "../skills/seo-supervisor/scripts/report/panels/speed-media.mjs";
import { localPanels } from "../skills/seo-supervisor/scripts/report/panels/local.mjs";
import { connectionPanels } from "../skills/seo-supervisor/scripts/report/panels/connections.mjs";
import { diffParts } from "../skills/seo-supervisor/scripts/report/diff.mjs";
import {
  logsPanel,
  brandTrendPanel,
  topSearchesPanel,
  keywordIdeasPanel,
  indexVerdictPanel,
  indexCoveragePanel,
} from "../skills/seo-supervisor/scripts/report/panels/data-search.mjs";
import { schemaInventoryPanel } from "../skills/seo-supervisor/scripts/report/panels/data-site.mjs";

const KITCHEN = JSON.parse(readFileSync(join(ROOT, "test", "golden", "kitchen-sink.json"), "utf8"));
const SAMPLE = JSON.parse(readFileSync(join(SKILL, "examples", "sample-audit.json"), "utf8"));
const draw = raw => render(raw, { dir: tmp(), mdFile: "seo-audit.md" });
// One tab's HTML: from its section to the next one.
const tabOf = (html, id) => {
  const i = html.indexOf(`id="p-${id}"`);
  return i < 0 ? "" : html.slice(i, html.indexOf('<section class="tp"', i + 1) >>> 0);
};
const tabIds = html => [...html.matchAll(/<button class="tab" role="tab" id="t-([\w-]+)"/g)].map(x => x[1]);
const finding = (id, severity, extra = {}) => ({
  id,
  severity,
  status: severity === "needs-decision" ? "needs-decision" : "open",
  category: "Crawling & indexing",
  rule: `R-${id}`,
  title: `Title ${id}`,
  what: "w",
  fix: "f",
  ...extra,
});

test("the Overview holds, in order: the score and verdict, the plain words with the unlock, the to-do list, where the points go, the scope line and the key numbers", () => {
  const { html } = draw(KITCHEN),
    ov = tabOf(html, "overview");
  const at = [
    "Two problems are holding your site back",
    "Not ready: 2 blockers to fix first",
    'id="h-sum"',
    'class="goal-strip"',
    'id="h-todo"',
    'id="h-points"',
    'class="checked scope"',
    'id="h-keys"',
  ].map(s => ov.indexOf(s));
  assert.ok(
    at.every(i => i > 0),
    `each part is there: ${at}`,
  );
  assert.deepEqual(
    [...at].sort((a, b) => a - b),
    at,
    "in this order",
  );
  assert.ok(
    ov.indexOf('class="gauge') < at[0] && at[0] - ov.indexOf('class="gauge') < 3000,
    "the score sits with the verdict",
  );
  assert.doesNotMatch(
    ov,
    /<details class="how [a-z]/,
    "no collapsed panel (How this score works has no class of its own)",
  );
  assert.doesNotMatch(
    ov,
    /Real-user speed|Lighthouse \(mobile|Authority:|Search clicks:|Score views|Google ranking updates/,
  );
  assert.match(
    ov,
    /class="checked scope">Checked 1,240 pages against 33 rules · 5 checks couldn&#39;t run: see <a href="#p-limits">Limits<\/a>/,
    "TRUST-03's pass has no proof, so it moves to Limits, and so do the rules with no result",
  );
  assert.match(
    tabOf(html, "limits"),
    /of the \d+ rules that apply/,
    "never 'every planned check ran' with rules unreported",
  );
  for (const k of ["Open issues", "Rules passing", "Pages checked", "Clicks from Google", "Core Web Vitals"])
    assert.ok(ov.includes(`<h3 class="k">${k}</h3>`), k);
});

test("the to-do list holds every open item once with who does it; the Markdown keeps Fix first at 5 and Needs you at 3", () => {
  const raw = {
    site: { name: "Caps", url: "https://caps.example" },
    run: { date: "2026-11-20", pagesCrawled: 9 },
    findings: [
      ...[1, 2, 3, 4, 5, 6, 7].map(n => finding(`F-00${n}`, "high")),
      ...[8, 9].map(n => finding(`F-00${n}`, "blocker", { fixBy: "owner" })),
      finding("F-010", "needs-decision"),
      finding("F-011", "medium", { fixBy: "owner" }),
      finding("F-012", "high", { status: "wont-fix" }),
    ],
    decisions: [{ question: "Keep the old blog?" }],
    passed: [],
  };
  const { html, md } = draw(raw),
    ov = tabOf(html, "overview");
  // The page's to-do list holds every open item once, worst first, each with who does it.
  const todo = [...ov.matchAll(/data-ref="([^"]*)" data-who="(\w+)"/g)].map(x => ({ id: x[1], who: x[2] }));
  const agent = todo.filter(x => x.who === "agent").map(x => x.id),
    yours = todo.filter(x => x.who !== "agent").map(x => x.id);
  assert.deepEqual(
    agent,
    ["F-001", "F-002", "F-003", "F-004", "F-005", "F-006", "F-007"],
    "the agent's, never a won't-fix",
  );
  for (const id of agent) assert.ok(ov.includes(`<code>/seo-fix ${id}</code>`), `${id} has its /seo-fix line`);
  assert.deepEqual(
    yours,
    ["F-008", "F-009", "F-010", "", "F-011"],
    "the owner's, by severity: the decisions before the medium",
  );
  assert.equal(todo.length, new Set(todo.map(x => x.id)).size, "nothing twice");
  assert.equal((ov.match(/<li class="todo"/g) || []).length, 3, "the top 3 as cards");
  assert.match(ov, /You · 5/, "the key counts the owner's items");
  const first = agent.slice(0, 5),
    you = ["F-008", "F-009", "F-010"];
  // Decisions lists everything Needs you counts, so "see all" is true.
  const dec = tabOf(html, "decisions");
  for (const s of ["Keep the old blog?", 'href="#F-008"', 'href="#F-009"', 'href="#F-011"', "F-010"])
    assert.ok(dec.includes(s), s);
  // The Markdown has the same two lists.
  const mdList = h => {
    const s = md.slice(md.indexOf(`## ${h}\n`));
    return [...s.slice(0, s.indexOf("\n## ", 3)).matchAll(/^- \*\*(F-\d+)\*\*/gm)].map(x => x[1]);
  };
  assert.deepEqual(mdList("Fix first"), first);
  assert.deepEqual(mdList("Needs you"), you);
  assert.match(md, /^- \*\*F-001\*\* · High · Title F-001 · `\/seo-fix F-001`$/m);
});

test("a topic tab appears only when it has data; the kitchen sink fills all four", () => {
  const ks = tabIds(draw(KITCHEN).html);
  for (const t of ["search-ai", "speed", "links", "site-content"]) assert.ok(ks.includes(t), t);
  assert.deepEqual(ks, [
    "overview",
    "plan",
    "findings",
    "decisions",
    "search-ai",
    "speed",
    "links",
    "site-content",
    "diff",
    "changes",
    "passed",
    "limits",
  ]);
  const bare = tabIds(draw({ site: { name: "Bare" }, run: {}, findings: [finding("F-001", "low")], passed: [] }).html);
  assert.deepEqual(
    bare,
    ["overview", "findings", "decisions", "changes", "passed", "limits"],
    "no data, no topic tab and no note",
  );
  assert.deepEqual(
    tabIds(draw(SAMPLE).html),
    [
      "overview",
      "plan",
      "findings",
      "decisions",
      "search-ai",
      "speed",
      "site-content",
      "diff",
      "changes",
      "passed",
      "limits",
    ],
    "the sample: top pages (traffic), speed and crawl data",
  );
});

test("the check settings join Limits", () => {
  const dir = tmp();
  writeFileSync(join(dir, "settings.json"), JSON.stringify({ checks: { off: ["title-long"] } }));
  const { html, md } = render(SAMPLE, { dir, mdFile: "seo-audit.md" });
  assert.ok(tabOf(html, "limits").includes('<details class="how checksettings" open>'));
  assert.ok(!tabOf(html, "overview").includes("checksettings"));
  assert.ok(md.indexOf("### Check settings") > md.indexOf("## Limits\n"));
});

// Every panel the panel modules build for this audit, as each draws itself.
function everyPanel(raw) {
  const m = { raw, mdFile: "seo-audit.md", ...buildModel(raw, tmp()) };
  const { googleUpdatesText } = { googleUpdatesText: () => "" };
  const mods = [
    sitePanels(m),
    linkPanels(m),
    aiPanels(m),
    contentPanels(m),
    speedPanels(m),
    connectionPanels(m),
    localPanels(m),
    diffParts(m, { googleUpdatesText }),
    findingTabs(m, { trafficHtml: () => "", clarityHtml: () => "" }),
  ];
  const data = [
    logsPanel,
    brandTrendPanel,
    topSearchesPanel,
    keywordIdeasPanel,
    indexVerdictPanel,
    indexCoveragePanel,
    schemaInventoryPanel,
  ].map(f => () => f(m)); // the data panels
  const vms = [...mods.flatMap(o => Object.values(o)), ...data]
    .filter(f => typeof f === "function" && f.length === 0)
    .map(f => {
      try {
        return f();
      } catch {
        return null;
      }
    })
    .filter(p => p && typeof p === "object" && !Array.isArray(p) && "title" in p && "blocks" in p);
  return { vms, grid: localPanels(m) };
}
for (const [name, raw] of [
  ["the kitchen-sink audit", KITCHEN],
  ["the sample audit (an old audit: no tab fields)", SAMPLE],
]) {
  test(`every panel of ${name} still appears, unchanged, on the page and in the Markdown`, () => {
    const { html, md } = draw(raw),
      { vms, grid } = everyPanel(raw);
    assert.ok(vms.length >= (raw === KITCHEN ? 32 : 1), `${vms.length} panels`);
    for (const p of vms) {
      // A topic tab draws a panel as a closed row; the others as an open section.
      assert.ok(html.includes(panelHtml(p)) || html.includes(panelHtml(p, true)), `${p.title} on the page`);
      // The trust suggestions' Markdown is their part of the Score views section.
      if (p.cls !== "trust") assert.ok(md.includes(panelMd(p, "###").join("\n")), `${p.title} in the Markdown`);
    }
    if (raw === KITCHEN) {
      assert.ok(html.includes(grid.geoGridCard().body) && md.includes("### Local rank grid"), "the rank grid");
      const site = tabOf(html, "site-content");
      assert.match(
        site.slice(site.indexOf('<article class="gcard')),
        /^<article class="gcard s6"><h3>Where you show in Google Maps<\/h3>/,
        "the rank grid is the first chart on Site & content",
      );
      for (const k of ["Local SEO", "Trust signals", "Content quality"])
        assert.ok(site.includes(`<span class="k">${k}</span>`), `the ${k} score view is a tile`);
      assert.match(md, /^### Score views\n\nEstimates, not part of the score\./m);
      const since = tabOf(html, "diff");
      assert.ok(
        since.includes("how timeline") && since.includes("Change check, "),
        "the audit timeline and the change check join Since last audit",
      );
      const ai = tabOf(html, "search-ai"),
        card = ai.slice(ai.indexOf('<h3 class="fg">AI crawlers, agents and answers</h3>'));
      assert.ok(
        card.indexOf("how aibots") > 0 &&
          card.indexOf("how agents") > 0 &&
          card.indexOf("how aibots") < card.indexOf("\n  </div>") &&
          card.indexOf("how agents") < card.indexOf("\n  </div>"),
        "the two AI panels in one group",
      );
    }
  });
}

test("a panel's own tab wins, and a panel with none goes to Site & content", () => {
  const vm = (title, tab) => () => ({ title, tab, blocks: [{ p: title }] });
  const tabs = byTab([
    ["speed", "A", vm("one", "links")],
    [null, "B", vm("two")],
    ["speed", "C", vm("three")],
    ["speed", "D", () => null],
  ]);
  assert.deepEqual(Object.fromEntries(Object.entries(tabs).map(([k, v]) => [k, v.map(x => x.card)])), {
    links: ["A"],
    "site-content": ["B"],
    speed: ["C"],
  });
});

test("the Markdown follows the page: verdict, score, Fix first, Needs you, Findings, Decisions, then the data by topic", () => {
  const { md } = draw(KITCHEN);
  const at = [
    "**SEO health score: 49/100",
    "## Fix first\n",
    "## Needs you\n",
    "## Findings\n",
    "## Decisions\n",
    "## Search & AI\n",
    "## Speed\n",
    "## Links\n",
    "## Site & content\n",
    "## Since last audit\n",
    "## Limits\n",
  ].map(s => md.indexOf(s));
  assert.ok(
    at.every(i => i >= 0),
    `${at}`,
  );
  assert.deepEqual(
    [...at].sort((a, b) => a - b),
    at,
  );
  assert.ok(md.indexOf("Real-user speed (mobile)") > md.indexOf("## Speed\n"), "the speed lines are under Speed");
  assert.ok(md.indexOf("Authority: ") > md.indexOf("## Links\n"), "authority under Links");
  assert.ok(
    md.indexOf("### AI agents") > md.indexOf("## Search & AI\n") &&
      md.indexOf("### AI agents") < md.indexOf("## Speed\n"),
  );
});

test("every open finding ends with its next step: the /seo-fix line, then the re-check command where there is one", () => {
  const { html, md } = draw(KITCHEN),
    m = buildModel(KITCHEN, tmp());
  for (const f of m.findings) {
    const card = html.slice(
      html.indexOf(`<article class="f `, html.indexOf(`id="${f.id}"`) - 200),
      html.indexOf("</article>", html.indexOf(`id="${f.id}"`)),
    );
    const sec = md.slice(md.indexOf(`### ${f.id} · `), md.indexOf("\n### ", md.indexOf(`### ${f.id} · `) + 3));
    const live = f.status !== "fixed" && f.status !== "wont-fix";
    assert.equal(card.includes(`<code>/seo-fix ${f.id}</code>`), live, `${f.id} card`);
    assert.equal(sec.includes(`**Next step.** \`/seo-fix ${f.id}\``), live, `${f.id} Markdown`);
    if (live && card.includes("Check the fix yourself"))
      assert.ok(card.indexOf("/seo-fix") < card.indexOf("Check the fix yourself"), `${f.id}: the re-check comes after`);
  }
  assert.match(
    html,
    /<code>\/seo-fix F-001<\/code> asks you first: the agent won&#39;t change this without your go-ahead\./,
    "an owner's finding says so",
  );
  assert.match(md, /\*\*Next step\.\*\* `\/seo-fix F-002` fixes it and checks the fix\./);
});

test("Limits shows what was produced but couldn't be shown, with why", () => {
  const m = {
    raw: SAMPLE,
    ...buildModel(SAMPLE, tmp()),
    mdFile: null,
    notShown: [{ what: "Server logs (log-scan.json)", why: "it's for another site" }],
  };
  const lim = findingTabs(m, { trafficHtml: () => "", clarityHtml: () => "" }).limitsHtml();
  assert.match(lim, /<h2>Not shown<\/h2>/);
  assert.match(lim, /<li><b>Server logs \(log-scan\.json\)<\/b><span>it&#39;s for another site<\/span><\/li>/);
});

test("the page's styles and script hold no comment (both are inlined and hashed), and the tab bar wraps rather than scrolls", () => {
  const css = readFileSync(join(SCRIPTS, "report", "styles.css"), "utf8"),
    js = readFileSync(join(SCRIPTS, "report", "client.js"), "utf8");
  assert.doesNotMatch(css, /\/\*/);
  assert.doesNotMatch(js, /\/\*|^\s*\/\//m);
  assert.match(css, /\.tabs\{display:flex;flex-wrap:wrap/);
  assert.doesNotMatch(css, /\.tabs\{[^}]*overflow-x/, "a wrapped tab bar never makes the page scroll sideways");
});

test("a topic tab opens with tiles and charts, then every panel as a closed row with its count", () => {
  const ai = tabOf(draw(KITCHEN).html, "search-ai");
  const at = s => ai.indexOf(s);
  assert.ok(
    at('<div class="kpis">') < at('<div class="board">') && at('<div class="board">') < at("The details</h2>"),
    "tiles, charts, then the details",
  );
  assert.match(
    ai,
    /<span class="k">Clicks from Google<\/span><span class="v">980<\/span><span class="chg dn">↓ 21% vs/,
  );
  // The widest chart takes the three small ones beside it; every row of the board is 6 columns wide.
  assert.match(
    ai,
    /<div class="board">(?:<article class="gcard s6"><h3>Your target searches<\/h3>[\s\S]*?<\/article>)?<article class="gcard s4 r3"><h3>Pages with the most clicks<\/h3>[\s\S]*?<\/article><article class="gcard s2"><h3>How high you show/,
  );
  assert.ok(!/<details class="fold[^"]*" open/.test(ai), "every row starts closed");
  assert.match(ai, /<summary><span>Top searches and pages<\/span><span class="n">3 searches<\/span>/);
  assert.match(
    ai,
    /<span>More search numbers<\/span><span class="n">Bing, Analytics, Matomo, PostHog, Clarity<\/span>/,
  );
  // A local business line saying what's missing gets a cross, not a tick.
  const local = tabOf(
    draw({
      ...KITCHEN,
      localBusiness: {
        ...KITCHEN.localBusiness,
        evidence: ["schema: Plumber on /", "no street address in the schema"],
      },
    }).html,
    "site-content",
  );
  assert.match(local, /<li><svg[^>]*><path d="M5 12\.5[^"]*"\/><\/svg><span>schema: Plumber on \/<\/span><\/li>/);
  assert.match(
    local,
    /<li class="no"><svg[^>]*><path d="M7 7[^"]*"\/><\/svg><span>no street address in the schema<\/span>/,
  );
});
