// The docs never state a retired Google fact as current. A sentence that says the fact was retired or replaced passes;
// so does a list item under a lead-in that says so ("Gone:").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { ROOT } from "./helpers.mjs";

const RETIRED = [
  {
    // https://web.dev/blog/inp-cwv-launch
    fact: "FID as a Core Web Vital: INP replaced it in March 2024",
    claim: /\bFID\b|First Input Delay/i,
    hit: ["The Core Web Vitals are LCP, FID and CLS.", "Keep First Input Delay under 100 ms."],
    miss: ["Thresholds unchanged since INP replaced FID (March 2024).", "FID was retired as a Core Web Vital."],
  },
  {
    // https://developers.google.com/search/updates#deprecating-the-faq-rich-result-feature
    fact: "FAQ rich results: Google stopped showing them for every site on 7 May 2026",
    claim: /\bFAQ(?:Page)?\b.*\brich (?:results?|snippets?)\b|\brich (?:results?|snippets?)\b.*\bFAQ/i,
    hit: [
      "Add FAQPage markup to get FAQ rich results.",
      "FAQ rich results show only for well-known government and health sites.",
    ],
    miss: [
      "Google removed FAQ rich results on 7 May 2026.",
      "| FAQ schema | only where the FAQ is visible | No Google rich result since May 2026 |",
      "> **Gone:**\n> - FAQ rich results (7 May 2026)",
    ],
  },
  {
    // https://developers.google.com/search/blog/2024/10/sitelinks-search-box
    fact: "the sitelinks search box: Google stopped showing it on 21 Nov 2024",
    claim: /\bsitelinks? search ?box\b|\bSearchAction\b/i,
    hit: [
      "Add WebSite markup with a SearchAction for the sitelinks search box.",
      "The sitelinks searchbox lets people search your site from Google.",
    ],
    miss: [
      "The sitelinks search box was retired in November 2024.",
      "SearchAction (the sitelinks search box) is gone.",
    ],
  },
];
const SAID_GONE =
  /\b(?:retir|replac|remov|deprecat|discontinu|supersed|dropp|ended|gone|stopp|sunset|archiv)\w*|\bphased? out\b|\bno longer\b|\bno (?:google )?rich results?\b/i;

// Sentences, one per line part; a list item carries the lead-in line above its list.
const sentences = text => {
  const out = [];
  let lead = "";
  for (const line of text.split("\n")) {
    const item = /^\s*(?:>\s*)?[-*]\s/.test(line);
    if (!item) lead = /:\**\s*$/.test(line.trim()) ? line : "";
    for (const s of line.split(/(?<=[.!?])\s+/)) out.push(item ? `${lead} ${s}` : s);
  }
  return out;
};
const stale = (fact, text) => sentences(text).filter(s => fact.claim.test(s) && !SAID_GONE.test(s));

test("each retired fact's pattern catches the claim and lets through a sentence that says it's gone", () => {
  for (const f of RETIRED) {
    for (const s of f.hit) assert.equal(stale(f, s).length, 1, `${f.fact}: catches “${s}”`);
    for (const s of f.miss) assert.deepEqual(stale(f, s), [], `${f.fact}: lets through “${s}”`);
  }
});

test("no doc states a retired fact as current", () => {
  // The changelog is history, and test fixtures are made up.
  const md = dir =>
    readdirSync(dir, { withFileTypes: true }).flatMap(e =>
      e.isDirectory() ? md(join(dir, e.name)) : e.name.endsWith(".md") ? [join(dir, e.name)] : [],
    );
  const docs = [
    ...["skills", "commands", "agents"].flatMap(d => md(join(ROOT, d))),
    ...["README.md", "CONTRIBUTING.md", "ARCHITECTURE.md", "SECURITY.md"].map(f => join(ROOT, f)),
  ];
  assert.ok(docs.length > 40);
  const found = docs.flatMap(f => {
    const text = readFileSync(f, "utf8");
    const rel = relative(ROOT, f).split(sep).join("/");
    return RETIRED.flatMap(fact => stale(fact, text).map(s => `${rel}: ${fact.fact}: “${s.trim()}”`));
  });
  assert.deepEqual(found, []);
});
