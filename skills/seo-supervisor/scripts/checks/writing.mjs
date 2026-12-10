// @ts-check
// Plain-language writing notes for English pages, and a reading-ease check for CI when run on its own.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { isMain } from "../lib/is-main.mjs";

// Stock phrases, and frames expert readers name as LLM tells; a pair is a label and its pattern, for word forms.
// https://arxiv.org/abs/2501.15654 https://arxiv.org/abs/2409.14509
const STOCK = [
  "in today's fast-paced world",
  "in today's digital age",
  "ever-evolving landscape",
  "it's important to note",
  "it's worth noting",
  ["delve into", String.raw`\bdelv(?:e|es|ed|ing)\s+into\b`],
  "a testament to",
  "unlock the power of",
  "unlock the full potential",
  "harness the power of",
  "to the next level",
  "look no further",
  ["game-changer", String.raw`\bgame[- ]?chang(?:er|ers|ing)\b`],
  "cutting-edge",
  "state-of-the-art",
  "rest assured",
  "without further ado",
  "embark on a journey",
  "navigate the complexities",
  "seamlessly integrate",
  [
    "plays a crucial role",
    String.raw`\bplay(?:s|ed|ing)?\s+an?\s+(?:crucial|vital|important|key|pivotal|significant)\s+role\b`,
  ],
  ["in conclusion", String.raw`^in\s+(?:conclusion|summary)\b`],
  "it's crucial to",
  "paving the way",
  "in a world where",
  "simple yet",
  [
    "it's not about …, it's about …",
    String.raw`\bit['’]?s\s+not\s+(?:just\s+)?about\s+[^.,;:!?]{1,40},\s+it['’]?s\s+about\b`,
  ],
  ["not only … but also", String.raw`\bnot\s+only\b[^.;!?]{1,80}\bbut\s+also\b`],
  "vibrant tapestry",
  "kaleidoscope of",
];
// A curly apostrophe matches too, and a hyphen may be a space or nothing.
const STOCK_RE = STOCK.map(p =>
  typeof p === "string"
    ? /** @type {[string, RegExp]} */ ([
        p,
        new RegExp(`\\b${p.replace(/'/g, "['’]").replace(/-/g, "[- ]?").replace(/ /g, "\\s+")}\\b`, "i"),
      ])
    : /** @type {[string, RegExp]} */ ([p[0], new RegExp(p[1], "i")]),
);

// Tone words that add no fact: the style words that rose most in LLM-written text.
// https://arxiv.org/abs/2406.07016 https://arxiv.org/abs/2403.07183 https://arxiv.org/abs/2410.16107
const TONE = [
  ["delve", String.raw`delv(?:e|es|ed|ing)`],
  ["underscore", String.raw`underscor(?:e|es|ed|ing)`],
  ["showcase", String.raw`showcas(?:e|es|ed|ing)`],
  ["intricate", String.raw`intricate(?:ly)?`],
  ["meticulous", String.raw`meticulous(?:ly)?`],
  ["commendable", String.raw`commendabl[ey]`],
  ["tapestry", String.raw`tapestr(?:y|ies)`],
  ["pivotal", "pivotal"],
  ["crucial", String.raw`crucial(?:ly)?`],
  ["notably", "notably"],
  ["testament", String.raw`testaments?`],
  ["vibrant", String.raw`vibrant(?:ly)?`],
  ["amidst", "amidst"],
  ["palpable", String.raw`palpabl[ey]`],
  ["camaraderie", "camaraderie"],
].map(([w, p]) => /** @type {[string, RegExp]} */ ([w, new RegExp(String.raw`\b${p}\b`, "gi")]));

// Plain-English swaps, after GOV.UK's clear-language guidance:
// https://guidance.publishing.service.gov.uk/writing-to-gov-uk-standards/writing-guidelines/clear-language/
const FORMAL = [
  ["purchase", "buy"],
  ["assist", "help"],
  ["approximately", "about"],
  ["utilise", "use"],
  ["utilize", "use"],
  ["commence", "start"],
  ["endeavour", "try"],
  ["endeavor", "try"],
  ["facilitate", "help"],
  ["in order to", "to"],
  ["prior to", "before"],
  ["subsequently", "later"],
  ["numerous", "many"],
  ["sufficient", "enough"],
  ["demonstrate", "show"],
  ["obtain", "get"],
  ["regarding", "about"],
].map(
  ([w, plain]) =>
    /** @type {[string, string, RegExp]} */ ([w, plain, new RegExp(`\\b${w.replace(/ /g, "\\s+")}\\b`, "gi")]),
);

// Nouns made from verbs, which GOV.UK says make sentences "longer and more complicated"; everyday ones don't count.
const HEAVY = /\b[a-z]{5,}(?:tion|sion|ment)s?\b/gi;
const EVERYDAY = new Set(
  "information education government department environment apartment equipment statement installation insulation condensation ventilation conversation population organisation organization situation attention direction condition description instruction destination accommodation appointment television".split(
    " ",
  ),
);
const GENERIC_HEADING = /^(?:introduction|conclusion|summary|overview|final thoughts|wrapping up|in conclusion)$/i;
const MONTHS = /^(?:january|february|march|april|may|june|july|august|september|october|november|december)$/i;

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = s =>
  s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|\w+);/gi, (m, e) => {
    if (e[0] !== "#") return ENT[e.toLowerCase()] ?? m;
    const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
// What's left out: code, tables, maths, forms' option lists and anything that isn't read as text.
const SKIP =
  /<(pre|code|kbd|samp|var|table|math|select|textarea|script|style|noscript|template|svg)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->/gi;
// A <p> ends at </p>, the next <p> or a block element, as browsers close it. Only <p> text is read; text in bare
// <div>s and list items isn't, so a page built without <p> gets no notes rather than wrong ones.
const PARA =
  /<p\b[^>]*>([\s\S]*?)(?=<\/p>|<p\b|<\/?(?:div|section|article|main|aside|header|footer|nav|ul|ol|li|dl|h[1-6]|blockquote|figure|form|table|body)\b|$)/gi;

// The page's main HTML as plain text: one paragraph per <p>, separated by a blank line, and a <br> as a line break.
export function writingText(html) {
  return [...html.replace(SKIP, " ").matchAll(PARA)]
    .map(m =>
      decode(
        m[1]
          .replace(/\s+/g, " ")
          .replace(/<br\b[^>]*>/gi, "\n")
          .replace(/<[^>]+>/g, " "),
      )
        .replace(/[^\S\n]+/g, " ")
        .replace(/ ?\n ?/g, "\n")
        .trim(),
    )
    .filter(Boolean)
    .join("\n\n");
}

const SENTENCES = new Intl.Segmenter("en", { granularity: "sentence" });
const wordsOf = s => s.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w));
const syllables = w => {
  w = w.toLowerCase().replace(/[^a-z]/g, "");
  let n = (w.match(/[aeiouy]+/g) || []).length;
  if (n > 1 && /[^aeiouy]e$/.test(w) && !/[^aeiouy]le$/.test(w)) n--; // a silent final e ("make"), but not "table"
  return Math.max(1, n);
};
const quote = s => (s.length > 300 ? s.slice(0, 299) + "…" : s);
// A stock phrase with up to 4 words either side, inside its own paragraph, so rewrite mode can find it in the source.
// The 100 characters before it keep the backward search short.
const inContext = (para, re) => {
  const m = re.exec(para);
  const before = para.slice(Math.max(0, m.index - 100), m.index).match(/(?:\S+\s+){0,4}\S*$/)[0];
  const after = para.slice(m.index + m[0].length).match(/^\S*(?:\s+\S+){0,4}/)[0];
  return quote((before + m[0] + after).replace(/\s+/g, " "));
};

/** Every quote of a global pattern in its paragraph context, first match per paragraph. @param {string[]} paras
 * @param {RegExp} re */
const contexts = (paras, re) =>
  paras.flatMap(p => {
    re.lastIndex = 0;
    const found = re.test(p);
    re.lastIndex = 0;
    return found ? [inContext(p, new RegExp(re.source, "i"))] : [];
  });
const count = (text, re) => (text.match(re) || []).length;

/** A Markdown draft as writingText gives a page: one plain paragraph per prose block. Headings, lists, tables, quotes
 * and code are left out, as the crawler reads only <p> text; list lines would otherwise read as one run-on sentence.
 * @param {string} md */
export function markdownText(md) {
  return String(md || "")
    .replace(/^(```|~~~)[\s\S]*?^\1[^\n]*$/gm, "")
    .split(/\n\s*\n/)
    .filter(b => !/^(?: {4}|\t)|^\s*(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|\||>)/.test(b))
    .map(b =>
      decode(
        b
          .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
          .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
          .replace(/`[^`]*`/g, " ")
          .replace(/<[^>]+>/g, " ")
          .replace(/(\*\*|__|\*|_)(\S[^*_]*?)\1/g, "$2"),
      )
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean)
    .join("\n\n");
}

/** A page's notes in plain words, for the report and the chat apps' draft check. n may come from an old or edited
 * file, so every field is checked. @param {any} n @returns {string[]} */
export function noteParts(n) {
  const k = x => Math.max(0, Math.floor(Number(x) || 0)),
    num = x => x.toLocaleString("en-US"),
    plural = (x, w) => `${num(x)} ${x === 1 ? w : w + "s"}`,
    strs = x => (Array.isArray(x) ? x.filter(s => typeof s === "string") : []),
    quoted = x => x.map(s => `“${s}”`).join(", "),
    isObj = x => x && typeof x === "object",
    stock = strs(n.stockPhrases),
    tone = strs(n.toneWords),
    formal = strs(n.formalWords),
    generic = strs(n.genericHeadings),
    few = isObj(n.fewSpecifics) ? n.fewSpecifics : null;
  return [
    k(n.longSentences) && `${plural(k(n.longSentences), "sentence")} over 35 words`,
    k(n.longParagraphs) && `${plural(k(n.longParagraphs), "paragraph")} over 150 words`,
    stock.length && `stock phrases: ${quoted(stock)}`,
    tone.length && `tone words: ${quoted(tone)}`,
    formal.length && `formal words: ${formal.join(", ")}`,
    k(n.heavyNouns) && `${num(k(n.heavyNouns))} -ion and -ment nouns`,
    isObj(n.sameLength) && "sentences all about the same length",
    generic.length && `generic ${generic.length > 1 ? "headings" : "heading"}: ${quoted(generic)}`,
    k(n.dashes) &&
      `${num(k(n.dashes))} em or en ${k(n.dashes) === 1 ? "dash" : "dashes"}: use a full stop, a comma or brackets, and "to" for ranges`,
    few &&
      Number.isInteger(few.specifics) &&
      Number.isInteger(few.words) &&
      `few checkable facts: ${num(few.specifics)} numbers, dates or names in ${num(few.words)} words`,
    Number.isFinite(n.readingEase) && `reading ease ${n.readingEase}`,
    typeof n.longestSentence === "string" && n.longestSentence && `longest sentence: “${n.longestSentence}”`,
  ].filter(s => typeof s === "string" && s);
}

/** How many notes a page's features hold, for sorting pages and dropping those with none. @param {any} w */
export const noteCount = w =>
  w.longSentences +
  w.longParagraphs +
  w.stockPhrases.length +
  w.genericHeadings.length +
  (w.dashes || 0) +
  [w.toneWords.length, w.formalWords.length, w.heavyNouns, w.sameLength, w.fewSpecifics].filter(Boolean).length;

/** A page's own sentences of 8 words or more, each once, for the sentences repeated across pages (any language).
 * @param {string} text writingText's output */
export const proseSentences = text =>
  [
    ...new Set(
      String(text || "")
        .split(/\n{2,}/)
        .flatMap(p => [...SENTENCES.segment(p)].map(s => s.segment.replace(/\s+/g, " ").trim()))
        .filter(s => wordsOf(s).length >= 8),
    ),
  ].slice(0, 400);

/** headings: the page's headings ({ level, text }), for the generic-heading note. @param {string} text
 * @param {string | null | undefined} lang @param {{ headings?: { level: number, text: string }[] }} [opts] */
export function writingFeatures(text, lang, { headings = [] } = {}) {
  const none = {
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
  // English only: the thresholds, the phrases and the formula are all English ones.
  if (!/^en(?![a-z])/i.test(lang || "")) return none;
  const paras = String(text || "")
    .split(/\n{2,}/)
    .map(p => p.trim())
    .filter(Boolean);
  const sentences = paras
    .flatMap(p => [...SENTENCES.segment(p)].map(s => s.segment.replace(/\s+/g, " ").trim()))
    .map(s => [s, wordsOf(s)])
    .filter(([, w]) => w.length);
  // Over 35 words a sentence or 150 a paragraph is long: rough local guides, not Google's.
  const long = sentences.filter(([, w]) => w.length > 35);
  const longest = long.reduce((a, b) => (b[1].length > a[1].length ? b : a), long[0]);
  const words = sentences.flatMap(([, w]) => w);
  // Flesch, "A new readability yardstick", Journal of Applied Psychology 32(3), 1948. Syllables are counted by vowel
  // groups, so it's a rough guide.
  const ease =
    206.835 -
    1.015 * (words.length / sentences.length) -
    84.6 * (words.reduce((n, w) => n + syllables(w), 0) / words.length);
  const stock = STOCK_RE.flatMap(([p, re]) => {
    const para = paras.find(x => re.test(x));
    return para ? [[p, inContext(para, re)]] : [];
  });
  const all = paras.join("\n\n"),
    perThousand = n => (1000 * n) / Math.max(1, words.length);

  // Local thresholds, not research cut-offs: the studies give rates for corpora, not one page.
  // Tone words: 3 or more different ones, over 4 per 1,000 words.
  const tone = TONE.filter(([, re]) => count(all, re));
  const toneHits = tone.reduce((n, [, re]) => n + count(all, re), 0);
  const toneWords = tone.length >= 3 && perThousand(toneHits) > 4 ? tone.map(([w]) => w).sort() : [];
  // Formal words: 3 uses in all, listed in the order they first appear.
  const formal = FORMAL.filter(([, , re]) => count(all, re)).sort(
    (a, b) => all.search(new RegExp(a[2].source, "i")) - all.search(new RegExp(b[2].source, "i")),
  );
  const formalWords =
    formal.reduce((n, [, , re]) => n + count(all, re), 0) >= 3 ? formal.map(([w, plain]) => `${w} → ${plain}`) : [];
  // Noun-heavy wording: 6 or more such nouns, at 4 or more per 100 words.
  const heavyIn = s => (s.match(HEAVY) || []).filter(w => !EVERYDAY.has(w.toLowerCase().replace(/s$/, ""))).length;
  const heavy = sentences.reduce((n, [s]) => n + heavyIn(s), 0);
  const heavyNouns = heavy >= 6 && (100 * heavy) / Math.max(1, words.length) >= 4 ? heavy : 0;
  const heaviest = heavyNouns ? sentences.reduce((a, b) => (heavyIn(b[0]) > heavyIn(a[0]) ? b : a))[0] : null;
  // Rhythm: humans averaged 0.33 on arXiv abstracts, but bigger models match it, so it never says who wrote a page.
  // https://arxiv.org/abs/2507.10475
  let sameLength = null;
  if (sentences.length >= 15) {
    const n = sentences.map(([, w]) => w.length),
      mean = n.reduce((a, b) => a + b, 0) / n.length,
      spread = Math.sqrt(n.reduce((a, b) => a + (b - mean) ** 2, 0) / n.length) / mean;
    if (spread < 0.2) sameLength = { spread: Math.round(spread * 100) / 100, sentences: n.length };
  }
  const genericHeadings = headings
    .filter(h => h.level >= 2 && GENERIC_HEADING.test(String(h.text || "").trim()))
    .map(h => String(h.text).trim());
  // Checkable specifics: numbers, months and names mid-sentence. Under 3 per 1,000 words on 400 words or more.
  const specifics = sentences.reduce(
    (n, [s, w]) =>
      n +
      count(s, /\d[\d,.]*/g) +
      w.filter((x, i) => {
        const t = x.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
        return (i > 0 && /^\p{Lu}\p{Ll}/u.test(t) && !/^\d/.test(x)) || MONTHS.test(t);
      }).length,
    0,
  );
  const fewSpecifics = words.length >= 400 && perThousand(specifics) < 3 ? { words: words.length, specifics } : null;
  return {
    longSentences: long.length,
    longestSentence: longest ? quote(longest[0]) : null,
    longParagraphs: paras.filter(p => wordsOf(p).length > 150).length,
    stockPhrases: stock.map(([p]) => p),
    readingEase: words.length >= 100 ? Math.max(0, Math.min(100, Math.round(ease))) : null, // too few words make it noise
    toneWords,
    formalWords,
    heavyNouns,
    sameLength,
    genericHeadings,
    fewSpecifics,
    // Long sentences' first words, each stock phrase and tone word in context, the most noun-heavy sentence.
    examples: [
      ...long.slice(0, 3).map(([s]) => quote(s.split(" ").slice(0, 12).join(" ") + "…")),
      ...stock.map(([, c]) => c),
      ...(toneWords.length ? tone.flatMap(([, re]) => contexts(paras, re).slice(0, 1)).slice(0, 3) : []),
      ...(heaviest ? [quote(heaviest)] : []),
    ],
  };
}

// The opt-in CI check (examples/hooks/reading-ease.yml). The default pass mark, 60, is where Flesch's table moves from
// "standard" to "fairly difficult". It never touches the audit or its score.
if (isMain(import.meta.url)) {
  const args = process.argv.slice(2),
    at = args.indexOf("--min"),
    min = at >= 0 ? Number(args[at + 1]) : 60;
  const inputs = args.filter((a, i) => !a.startsWith("--") && !(at >= 0 && i === at + 1));
  if (!inputs.length || !(min >= 0 && min <= 100) || inputs.some(p => !existsSync(p))) {
    console.error(
      "usage: node writing.mjs <file|folder ...> [--min 60]   (the pass mark is a reading ease from 0 to 100; every path must exist)",
    );
    process.exit(2);
  }
  const walk = d =>
    readdirSync(d, { withFileTypes: true }).flatMap(e =>
      e.isDirectory()
        ? e.name.startsWith(".") || e.name === "node_modules"
          ? []
          : walk(join(d, e.name))
        : /\.html?$/i.test(e.name)
          ? [join(d, e.name)]
          : [],
    );
  const pages = inputs.flatMap(p =>
    statSync(p).isDirectory() ? walk(p).map(f => [f, relative(p, f).split(sep).join("/")]) : [[p, p]],
  );
  const scored = [];
  for (const [file, name] of pages) {
    const html = readFileSync(file, "utf8"),
      lang = html.match(/<html\b[^>]*\blang\s*=\s*["']?([\w-]+)/i)?.[1];
    const body = html.replace(/^[\s\S]*?<body\b[^>]*>/i, "");
    const main =
      body.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ??
      body.replace(/<(header|nav|footer|aside)\b[\s\S]*?<\/\1>/gi, " ");
    const ease = writingFeatures(writingText(main), lang).readingEase;
    if (ease != null) scored.push([ease, name]);
  }
  const low = scored.filter(([e]) => e < min);
  console.log(
    `Reading ease (Flesch 1948: 0 to 100, higher is easier). SEO Supervisor's own check, not Google's; it never changes the audit score.\nPass mark: ${min}.`,
  );
  for (const [e, name] of scored) console.log(`${String(e).padStart(5)}  ${name}${e < min ? `  below ${min}` : ""}`);
  if (pages.length > scored.length)
    console.log(`Skipped ${pages.length - scored.length} page(s): not English, or under 100 words.`);
  console.log(
    !scored.length
      ? "No English page had 100 words or more to score."
      : low.length
        ? `${low.length} of ${scored.length} pages scored below ${min}.`
        : `All ${scored.length} pages scored ${min} or more.`,
  );
  process.exitCode = low.length ? 1 : 0;
}
