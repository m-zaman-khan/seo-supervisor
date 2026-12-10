// Writing notes (CONTENT-13): long sentences, long paragraphs, stock phrases and reading ease.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { serve } from "./serve.mjs";
import { SCRIPTS, node, tmp } from "./helpers.mjs";
import { writingFeatures, writingText } from "../skills/seo-supervisor/scripts/checks/writing.mjs";

const LONG =
  "This sentence keeps going with one more clause after another so that it runs well past the point where a reader would want a full stop, and then it adds a few more words to be sure it is long.";
const STOCK = "In today’s fast-paced world, we delve into what makes a real game changer for your home.";
const PARA = "We fix boilers, taps and leaks across the whole city. ".repeat(16).trim(); // 160 words
const SHORT = "We answer the phone fast. A real person picks up. We give a price before we start. ".repeat(4).trim();
const NONE = {
  longSentences: 0,
  longestSentence: null,
  longParagraphs: 0,
  stockPhrases: [],
  readingEase: null,
  toneWords: [],
  formalWords: [],
  heavyNouns: 0,
  sameLength: null,
  genericHeadings: [],
  fewSpecifics: null,
  examples: [],
};
// What rewrite mode searches the source for: the first 12 words of a long sentence, and each stock phrase in context.
const EXAMPLES = [
  "This sentence keeps going with one more clause after another so that…",
  "In today’s fast-paced world, we delve into what",
  "today’s fast-paced world, we delve into what makes a real",
  "what makes a real game changer for your home.",
];

test("long sentences, long paragraphs and stock phrases are noted, and reading ease shows for English", () => {
  const w = writingFeatures([STOCK, LONG, PARA].join("\n\n"), "en-GB");
  assert.equal(w.longSentences, 1);
  assert.equal(w.longestSentence, LONG);
  assert.equal(w.longParagraphs, 1, "160 words in one paragraph");
  assert.deepEqual(
    w.stockPhrases,
    ["in today's fast-paced world", "delve into", "game-changer"],
    "curly apostrophes and a space for the hyphen still match",
  );
  assert.ok(Number.isInteger(w.readingEase) && w.readingEase >= 0 && w.readingEase <= 100, String(w.readingEase));
  // Flesch: 206.835 − 1.015 × 6 words a sentence − 84.6 × 2 syllables a word = 31.5.
  assert.equal(writingFeatures("Happy children quickly enter wooden houses. ".repeat(20), "en").readingEase, 32);
  assert.equal(writingFeatures("The cat sat on the mat. ".repeat(20), "en").readingEase, 100, "kept within 0 to 100");
  assert.equal(writingFeatures(SHORT, "en").readingEase, null, "under 100 words is too little to score");
  assert.deepEqual(writingFeatures(SHORT, "en"), NONE, "short, plain text has nothing to note");
  // From HTML: paragraphs, a <br> ends a line, and unclosed <p> tags still end at the next block.
  assert.equal(
    writingText(`<h1>Title</h1><p>One &amp; two.\n  Still one.</p><p>Address<br>Leeds<div>x</div><p>Last`),
    "One & two. Still one.\n\nAddress\nLeeds\n\nLast",
  );
});

test("examples quote up to 3 long sentences, cut to 12 words, and each stock phrase with the words around it", () => {
  assert.deepEqual(writingFeatures([STOCK, LONG, PARA].join("\n\n"), "en").examples, EXAMPLES);
  const many = writingFeatures(Array(5).fill(LONG).join(" "), "en");
  assert.equal(many.longSentences, 5);
  assert.deepEqual(many.examples, Array(3).fill(EXAMPLES[0]), "capped at 3 sentences");
  assert.deepEqual(
    writingFeatures(`Our “game-changer” deal.\n\n${SHORT}`, "en").examples,
    ["Our “game-changer” deal."],
    "context stays in the phrase's own paragraph",
  );
});

test("code, tables and non-English text don't produce notes or reading ease", async () => {
  const code = `<p>Run this:</p><pre><code>${LONG} ${PARA}</code></pre><p>Then call <code>${LONG}</code> once.</p>
    <table><tr><td><p>${PARA}</p></td></tr></table><p>${SHORT}</p>`;
  assert.ok(!writingText(code).includes("clause"), "code blocks, inline code and tables are left out");
  assert.deepEqual(writingFeatures(writingText(code), "en"), NONE);
  const german =
    "Dieser Satz ist absichtlich sehr lang, weil er immer weiter geht und noch einen Nebensatz anhängt, damit er über die Grenze von fünfunddreißig Wörtern kommt, die für englische Texte gedacht ist und hier nicht gilt, auch wenn er wirklich lang ist. ".repeat(
      6,
    );
  assert.deepEqual(writingFeatures(german, "de"), NONE);
  assert.deepEqual(
    writingFeatures([LONG, PARA, STOCK].join("\n\n"), null),
    NONE,
    "with no language declared nothing is assumed",
  );

  const r = await writingSite();
  assert.deepEqual(
    r.writingNotes.map(n => new URL(n.url).pathname),
    ["/guide/"],
    "the code page, the German page and the plain home page have no notes",
  );
  const [n] = r.writingNotes;
  assert.deepEqual(
    [n.longSentences, n.longParagraphs, n.stockPhrases, n.longestSentence],
    [1, 1, ["in today's fast-paced world", "delve into", "game-changer"], LONG],
  );
  assert.deepEqual(n.examples, EXAMPLES, "the crawl passes the examples on");
  assert.ok(Number.isInteger(n.readingEase));
  assert.ok(
    !r.findings.some(f => /writing|sentence|paragraph|reading/i.test(f.check + f.title)),
    "notes are never findings",
  );
});

let writingRun;
function writingSite() {
  return (writingRun ||= (async () => {
    const doc = (lang, title, body) =>
      `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body><main><h1>${title}</h1>${body}</main></body></html>`;
    const pages = {
      "/": doc(
        "en",
        "Northwind Plumbing",
        `<p>${SHORT}</p><a href="/guide/">Guide</a> <a href="/code/">Code</a> <a href="/de/">Deutsch</a>`,
      ),
      "/guide/": doc("en", "Boiler guide", `<p>${STOCK}</p><p>${LONG}</p><p>${PARA}</p>`),
      "/code/": doc(
        "en",
        "Our booking API",
        `<p>${SHORT}</p><pre><code>${LONG} ${PARA}</code></pre><table><tr><td><p>${PARA}</p></td></tr></table>`,
      ),
      "/de/": doc(
        "de",
        "Heizungsratgeber",
        `<p>${"Dieser Satz ist absichtlich sehr lang, weil er immer weiter geht und noch einen Nebensatz anhängt, damit er über die Grenze von fünfunddreißig Wörtern kommt, die für englische Texte gedacht ist und hier nicht gilt. ".repeat(5)}</p>`,
      ),
    };
    const dir = tmp(),
      out = join(tmp(), "crawl.json");
    for (const [p, html] of Object.entries(pages)) {
      mkdirSync(join(dir, p), { recursive: true });
      writeFileSync(join(dir, p, "index.html"), html);
    }
    writeFileSync(join(dir, "robots.txt"), "User-agent: *\nAllow: /\n");
    const site = await serve(dir);
    try {
      await node([
        join(SCRIPTS, "seo-crawl.mjs"),
        "--url",
        site.url,
        "--site-origin",
        "https://site.example",
        "--out",
        out,
      ]);
    } finally {
      await site.close();
    }
    return JSON.parse(readFileSync(out, "utf8"));
  })());
}
const render = async data => {
  const dir = tmp();
  writeFileSync(join(dir, "a.json"), JSON.stringify(data));
  await node([join(SCRIPTS, "render-report.mjs"), join(dir, "a.json"), "--out", join(dir, "a.html")]);
  return { html: readFileSync(join(dir, "a.html"), "utf8"), md: readFileSync(join(dir, "a.md"), "utf8") };
};

test("writing notes and agent info never change the score", async () => {
  const r = await writingSite(),
    evil = "<img src=x onerror=alert(1)>";
  const data = {
    ...r,
    writingNotes: [
      ...r.writingNotes,
      {
        url: `https://site.example/${evil}`,
        longSentences: 2,
        longestSentence: `Quoted ${evil} text`,
        longParagraphs: 0,
        stockPhrases: [],
        readingEase: 55,
        examples: [`Start ${evil}…`, { bad: evil }],
      },
    ],
    agents: {
      pages: [{ url: "https://site.example/book/", tools: [evil] }],
      ucp: evil,
      wellKnown: ["/.well-known/agent-card.json"],
    },
  };
  const withInfo = await render(data),
    without = await render({ ...r, writingNotes: undefined, agents: undefined });
  const panels = withInfo.html.match(/\n {4}<details class="fold how (agents|writing)">[\s\S]*?<\/details>/g) || [];
  assert.equal(panels.length, 2, "an AI agents and a Writing notes panel");
  const tabOf = (h, id) =>
    h.slice(h.indexOf(`id="p-${id}"`), h.indexOf('<section class="tp"', h.indexOf(`id="p-${id}"`)));
  for (const t of ["overview", "findings", "limits"])
    assert.equal(
      tabOf(withInfo.html, t),
      tabOf(without.html, t),
      `the panels are the only change: the score and areas are the same (${t})`,
    );
  const sections = withInfo.md.match(/### (AI agents|Writing notes)\n[\s\S]*?\n\n(?=#{2,3} )/g) || [];
  assert.equal(sections.length, 2);
  const beforeData = md => md.split(/\n## (?:Search & AI|Speed|Links|Site & content|Passing)\n/)[0];
  assert.equal(beforeData(withInfo.md), beforeData(without.md), "the score, findings and decisions are the same");
  const writing = panels.find(p => p.includes("how writing"));
  assert.ok(
    writing.includes("<code>/guide/</code>") &&
      writing.includes("1 sentence over 35 words") &&
      writing.includes("stock phrases: “in today&#39;s fast-paced world”"),
    writing,
  );
  assert.match(writing, /not a Google score|never change the score/);
  assert.ok(
    !withInfo.html.includes("<img src=x") && withInfo.html.includes("&lt;img src=x onerror=alert(1)&gt;"),
    "crawled text is escaped",
  );
  assert.ok(!/(^|[^\\])<img src=x/m.test(withInfo.md) && withInfo.md.includes("\\<img src=x onerror=alert(1)\\>"));
});

// The notes added from the research on how LLM text differs (reports: AI writing patterns and content quality).
const words = (n, w = "the boiler is checked and the water is hot again") => {
  const pool = w.split(" ");
  return Array.from({ length: n }, (_, i) => pool[i % pool.length]).join(" ");
};

test("stock phrases match their word forms, and the frames expert readers name", () => {
  const found = t => writingFeatures(t, "en").stockPhrases;
  assert.deepEqual(found("The study delves into how heat moves."), ["delve into"]);
  assert.deepEqual(found("A game-changing deal on boilers."), ["game-changer"]);
  assert.deepEqual(found("Insulation plays an important role in heat loss."), ["plays a crucial role"]);
  assert.deepEqual(found("In conclusion, call us first."), ["in conclusion"]);
  assert.deepEqual(
    found("We said in conclusion of the visit that it works."),
    [],
    "only when a paragraph opens with it",
  );
  assert.deepEqual(found("It's not about price, it's about trust."), ["it's not about …, it's about …"]);
  assert.deepEqual(found("The boiler is not only quiet but also cheap to run."), ["not only … but also"]);
  assert.deepEqual(
    found(
      "In a world where heating costs rise, it's crucial to act, paving the way for a vibrant tapestry of savings.",
    ),
    ["it's crucial to", "paving the way", "in a world where", "vibrant tapestry"],
  );
});

test("tone words are noted only when several crowd a page", () => {
  const dense =
    "We delve into the pivotal parts of the job and showcase each one. It is a tapestry of small steps done well. " +
    words(150);
  const w = writingFeatures(dense, "en");
  assert.deepEqual(w.toneWords, ["delve", "pivotal", "showcase", "tapestry"]);
  assert.ok(
    w.examples.some(e => e.includes("pivotal parts")),
    "each word is quoted in context for rewrite mode",
  );
  assert.deepEqual(writingFeatures("We delve into the job. " + words(150), "en").toneWords, [], "one word is fine");
  assert.deepEqual(
    writingFeatures("We delve into the pivotal job and showcase it. " + words(2000), "en").toneWords,
    [],
    "three words in 2,000 is not crowded",
  );
});

test("formal words get their plain swap, from three uses", () => {
  const w = writingFeatures("Prior to the visit we utilise a camera in order to look inside the flue.", "en");
  assert.deepEqual(w.formalWords, ["prior to → before", "utilise → use", "in order to → to"]);
  assert.deepEqual(writingFeatures("We utilise a camera in order to look.", "en").formalWords, [], "two is fine");
});

test("noun-heavy wording is noted with its worst sentence; everyday -ion words don't count", () => {
  const heavy =
    "The implementation of the optimization requires consideration of the establishment of improvement and the assessment of requirement fulfilment. " +
    words(60);
  const w = writingFeatures(heavy, "en");
  assert.ok(w.heavyNouns >= 6, String(w.heavyNouns));
  assert.ok(w.examples.some(e => e.startsWith("The implementation of the optimization")));
  assert.equal(
    writingFeatures("Ask a question for more information about the location of the station. " + words(60), "en")
      .heavyNouns,
    0,
  );
});

test("sentences all of one length get a rhythm note; varied ones and short pages don't", () => {
  // Sentences start with a capital, as the sentence splitter expects.
  const sentence = n => `${words(n).replace(/^t/, "T")}.`;
  const same = Array.from({ length: 18 }, (_, i) => sentence(11 + (i % 2))).join(" ");
  const w = writingFeatures(same, "en");
  assert.ok(w.sameLength && w.sameLength.spread < 0.2 && w.sameLength.sentences === 18, JSON.stringify(w.sameLength));
  const varied = Array.from({ length: 18 }, (_, i) => sentence([3, 22, 9, 15, 5, 28][i % 6])).join(" ");
  assert.equal(writingFeatures(varied, "en").sameLength, null);
  assert.equal(writingFeatures(same.split(". ").slice(0, 10).join(". "), "en").sameLength, null, "under 15 sentences");
});

test("generic headings and guides with few checkable specifics are noted", () => {
  const h = [
    { level: 2, text: "Introduction" },
    { level: 2, text: "How we fix a boiler" },
    { level: 3, text: "Conclusion" },
  ];
  assert.deepEqual(writingFeatures(words(50) + ".", "en", { headings: h }).genericHeadings, [
    "Introduction",
    "Conclusion",
  ]);
  const vague = words(450) + ".";
  assert.deepEqual(writingFeatures(vague, "en").fewSpecifics, { words: 450, specifics: 0 });
  const specific = `${vague} It costs £90, takes 2 hours, and Gas Safe checked it in March 2026.`;
  assert.equal(writingFeatures(specific, "en").fewSpecifics, null);
  assert.equal(writingFeatures(words(300) + ".", "en").fewSpecifics, null, "under 400 words");
});

test("the crawl notes repeated sentences, chatbot leftovers, generic headings and vague guides", async () => {
  const doc = (title, body) =>
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title></head><body><main><h1>${title}</h1>${body}</main></body></html>`;
  const STOCK_LINE = "Call our friendly team today for a free quote on any job.";
  const own = s => `<p>${s} ${words(40, "each page has its own words about the boiler work we did")}.</p>`;
  const vague = `<p>${words(450).replace(/^t/, "T")}.</p>`;
  const pages = {
    "/": doc(
      "Northwind",
      `<p>Home.</p>${["a", "b", "c", "chat", "markup", "guides/heat", "about"].map(p => `<a href="/${p}/">${p}</a>`).join(" ")}`,
    ),
    "/a/": doc("Boilers", own("Boilers first.") + `<p>${STOCK_LINE}</p>`),
    "/b/": doc("Taps", own("Taps next.") + `<p>${STOCK_LINE}</p>`),
    "/c/": doc("Leaks", `<h2>Introduction</h2>${own("Leaks last.")}<p>${STOCK_LINE}</p>`),
    "/chat/": doc("Prices", "<p>As an AI language model, I don't have real-time prices for your area.</p>"),
    "/markup/": doc(
      "Radiators",
      '<p data-start="0" data-end="40">We bleed radiators the same day.</p><p>See <a href="https://parts.example/valve?utm_source=chatgpt.com">this valve</a>.</p>',
    ),
    "/guides/heat/": doc("Heating guide", vague),
    "/about/": doc("About us", vague),
  };
  const dir = tmp(),
    out = join(tmp(), "crawl.json");
  for (const [p, html] of Object.entries(pages)) {
    mkdirSync(join(dir, p), { recursive: true });
    writeFileSync(join(dir, p, "index.html"), html);
  }
  writeFileSync(join(dir, "robots.txt"), "User-agent: *\nAllow: /\n");
  const site = await serve(dir);
  try {
    await node([
      join(SCRIPTS, "seo-crawl.mjs"),
      "--url",
      site.url,
      "--site-origin",
      "https://site.example",
      "--out",
      out,
    ]);
  } finally {
    await site.close();
  }
  const r = JSON.parse(readFileSync(out, "utf8"));
  const path = u => new URL(u).pathname;
  assert.deepEqual(
    (r.repeatedSentences || []).map(x => [x.sentence, x.pages]),
    [[STOCK_LINE, 3]],
    "a sentence of 8 words or more on 3 pages",
  );
  const finding = check => r.findings.find(f => f.check === check);
  assert.match(JSON.stringify(finding("placeholder-text")?.evidence || []), /As an AI language model/);
  const markup = finding("ai-markup");
  assert.equal(markup?.severity, "low");
  assert.match(JSON.stringify(markup.evidence), /data-start/);
  assert.match(JSON.stringify(markup.evidence), /utm_source=chatgpt\.com/);
  const note = p => r.writingNotes.find(n => path(n.url) === p);
  assert.deepEqual(note("/c/")?.genericHeadings, ["Introduction"]);
  assert.deepEqual(note("/guides/heat/")?.fewSpecifics, { words: 450, specifics: 0 });
  assert.equal(note("/about/")?.fewSpecifics ?? null, null, "only guides are asked for specifics");
});

test("the report shows the new writing notes and the sentences repeated across pages, escaped", async () => {
  const r = await writingSite(),
    evil = "<b>x</b>";
  const { html, md } = await render({
    ...r,
    writingNotes: [
      {
        url: "https://site.example/guide/",
        longSentences: 0,
        longParagraphs: 0,
        stockPhrases: [],
        readingEase: 60,
        toneWords: ["delve", "pivotal", "tapestry"],
        formalWords: ["utilise → use", "prior to → before", "in order to → to"],
        heavyNouns: 8,
        sameLength: { spread: 0.12, sentences: 18 },
        genericHeadings: ["Introduction"],
        fewSpecifics: { words: 450, specifics: 0 },
        examples: [],
      },
    ],
    repeatedSentences: [
      {
        sentence: `Call our team today for a free quote ${evil}.`,
        pages: 4,
        urls: ["https://site.example/a/", "https://site.example/b/", "https://site.example/c/"],
      },
    ],
  });
  const panel = html.match(/<details class="fold how writing">[\s\S]*?<\/details>\n/)?.[0] || "";
  for (const s of [
    "tone words: “delve”, “pivotal”, “tapestry”",
    "formal words: utilise → use, prior to → before, in order to → to",
    "8 -ion and -ment nouns",
    "sentences all about the same length",
    "generic heading: “Introduction”",
    "few checkable facts: 0 numbers, dates or names in 450 words",
    "Sentences on 3 or more pages",
    "on 4 pages",
  ])
    assert.ok(panel.includes(s), `${s}\n${panel}`);
  assert.ok(!panel.includes(evil) && panel.includes("&lt;b&gt;x&lt;/b&gt;"), "crawled sentences are escaped");
  assert.match(md, /Sentences on 3 or more pages/);
});
