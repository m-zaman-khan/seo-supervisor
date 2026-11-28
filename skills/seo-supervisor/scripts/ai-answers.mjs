#!/usr/bin/env node
// @ts-check
// How often AI answer engines cite a site, or its rivals, when asked a list of questions.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { isMain } from "./lib/is-main.mjs";
import { parseArgs } from "./lib/args.mjs";
import { Fail, runMain, warnProxy } from "./lib/cli.mjs";
import { SERVICES, activeKeys, keyFile, call, Refused, domainOf } from "./connect-keys.mjs";
import { hasBrand, withSiteName } from "./links-import.mjs";
import { NOSPACE, covers, mainWords } from "./keyword-ideas.mjs";

// Answers vary from run to run, so each question is asked several times.
const MAX_QUESTIONS = 20,
  MAX_REPEAT = 10,
  REPEAT = 3,
  MAX_OTHERS = 10,
  MAX_FACTS = 10,
  MAX_SEARCHES = 10; // local caps, not provider limits
// Below MIN_QUESTIONS there's no likely range; ROUNDS resamples, as in change-check.mjs. Local rules.
const MIN_QUESTIONS = 5,
  ROUNDS = 2000;
const METHOD =
  "The likely range is a 90% range. For one run it's a Wilson interval, which holds up for small samples. For the change since the last run, the questions both runs asked, and each one's answers, are resampled 2,000 times with a fixed seed, so the same answers always give the same result. With fewer than 5 questions there's no range. These are our own rules.";
// Both APIs put the answer in the message item's output_text parts.
// https://docs.perplexity.ai/docs/agent-api
// https://developers.openai.com/api/docs/guides/tools-web-search
const textOf = b =>
  b.output
    .filter(o => o?.type === "message")
    .flatMap(o => (Array.isArray(o.content) ? o.content : []))
    .filter(c => c?.type === "output_text" && typeof c.text === "string")
    .map(c => c.text)
    .join("\n");
// hasBrand tries every run of words, so it gets one sentence at a time, never a whole answer.
const sentences = s =>
  String(s ?? "")
    .split(/(?<=[.!?])\s+|\n+/)
    .filter(x => x.trim());
// Numbers by kind: a price in its currency, a percentage, a year or a plain number ("24/7" is two). Citation marks
// like [1] are dropped first, and a number right after a letter ("B2B") doesn't count.
const UNIT = {
  $: "$",
  usd: "$",
  dollar: "$",
  dollars: "$",
  "£": "£",
  gbp: "£",
  pound: "£",
  pounds: "£",
  "€": "€",
  eur: "€",
  euro: "€",
  euros: "€",
  "%": "%",
  percent: "%",
};
const NUMBER =
  /([$£€])\s?(\d(?:[\d,]*\d)?(?:\.\d+)?)|(?<!\p{L})(\d(?:[\d,]*\d)?(?:\.\d+)?)(?:\s?(%|[$£€]|(?:percent|usd|gbp|eur|dollars?|pounds?|euros?)\b))?/giu;
const numbersIn = s =>
  [...s.replace(/\[[^\]]*\]/g, " ").matchAll(NUMBER)].map(m => {
    const digits = m[2] ?? m[3];
    return {
      kind: UNIT[(m[1] ?? m[4] ?? "").toLowerCase()] ?? (/^(1[89]|20)\d\d$/.test(digits) ? "year" : "number"),
      value: Number(digits.replace(/,/g, "")),
    };
  });
const claimOf = text => ({
  text,
  words: mainWords(text).filter(w => !/\d/.test(w) && !Object.hasOwn(UNIT, w)),
  numbers: numbersIn(text),
});
// A brand sentence holding a claim's words (covers()) contradicts it when it states numbers of a kind the claim has,
// none of them the claim's. Sentences without the brand ("It opened in 2010") are skipped: they may be a rival's.
function wrongFacts(answer, claims, brand) {
  const found = [];
  for (const said of sentences(answer.text)) {
    if (!hasBrand(said, brand)) continue;
    const words = mainWords(said),
      nums = numbersIn(said);
    for (const c of claims) {
      const differs = c.numbers.some(({ kind }) => {
        const theirs = nums.filter(n => n.kind === kind);
        return theirs.length && !theirs.some(n => c.numbers.some(m => m.kind === kind && m.value === n.value));
      });
      if (differs && covers(words, c.words))
        found.push({ claim: c.text, said: said.trim(), question: answer.question });
    }
  }
  return found;
}
const listOf = x => (Array.isArray(x) ? x : []);
const searchCalls = b => b.output.filter(o => o?.type === "web_search_call" && o.action).map(o => o.action);
/** @type {Record<string, { model: string, body: (q: string) => object, cited: (b: any) => any[], searches: (b: any) => any[], read?: (b: any) => any[] | undefined, auth?: (key: string) => Record<string, string>, ok?: (b: any) => boolean, text?: (b: any) => string, modelOf?: (b: any) => any }>} */
const ENGINES = {
  // Sonar is only reachable through the Agent API since Chat Completions support ended on 27 Sep 2026. Perplexity
  // names the search_results items the source of truth for citations, so it has no separate list of pages read.
  // https://docs.perplexity.ai/docs/agent-api
  perplexity: {
    model: "perplexity/sonar",
    body: q => ({ model: "perplexity/sonar", input: q, tools: [{ type: "web_search" }] }),
    cited: b =>
      b.output
        .filter(o => o?.type === "search_results")
        .flatMap(o => (Array.isArray(o.results) ? o.results : []))
        .map(r => r?.url),
    searches: b => b.output.filter(o => o?.type === "search_results").flatMap(o => listOf(o.queries)),
  },
  // chat-latest is ChatGPT's model. tool_choice "required" forces a search on every answer; store: false stops OpenAI
  // keeping the answer for 30 days. A search action lists its sources only with the include below, and may leave out
  // its queries, so query is read too.
  // https://developers.openai.com/api/docs/guides/tools-web-search
  // https://developers.openai.com/api/reference/resources/responses/methods/create
  openai: {
    model: "chat-latest",
    body: q => ({
      model: "chat-latest",
      input: q,
      tools: [{ type: "web_search" }],
      tool_choice: "required",
      include: ["web_search_call.action.sources"],
      store: false,
    }),
    cited: b =>
      b.output
        .filter(o => o?.type === "message")
        .flatMap(o => (Array.isArray(o.content) ? o.content : []))
        .flatMap(c => (Array.isArray(c?.annotations) ? c.annotations : []))
        .filter(a => a?.type === "url_citation")
        .map(a => a.url),
    searches: b => searchCalls(b).flatMap(a => (a.type === "search" ? [...listOf(a.queries), a.query] : [])),
    // Undefined when the answer lists nothing read, so a model that doesn't send sources isn't read as "none".
    read: b => {
      const acts = searchCalls(b);
      return acts.some(a => Array.isArray(a.sources) || (a.type !== "search" && a.url))
        ? acts.flatMap(a => (a.type === "search" ? listOf(a.sources).map(s => s?.url) : [a.url]))
        : undefined;
    },
  },
  // Grounded in Google Search. Each source is a Google redirect link titled with the source's domain, so Gemini's
  // citations count by domain, not by page.
  // https://ai.google.dev/gemini-api/docs/google-search
  gemini: {
    model: "gemini-flash-latest",
    auth: key => ({ "x-goog-api-key": key }),
    body: q => ({ contents: [{ parts: [{ text: q }] }], tools: [{ google_search: {} }] }),
    ok: b => Array.isArray(b?.candidates) && b.candidates.length > 0,
    text: b =>
      listOf(b.candidates[0].content?.parts)
        .map(p => (typeof p?.text === "string" ? p.text : ""))
        .join(""),
    modelOf: b => b.modelVersion,
    cited: b =>
      listOf(b.candidates[0].groundingMetadata?.groundingChunks)
        .map(c => c?.web?.title)
        .filter(t => typeof t === "string" && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(t.trim()))
        .map(t => `https://${t.trim().toLowerCase()}/`),
    searches: b => listOf(b.candidates[0].groundingMetadata?.webSearchQueries),
  },
};
const IDS = Object.keys(ENGINES);
const CAVEAT =
  "These answers come from the providers' APIs. They can differ from what people see in the ChatGPT, Perplexity or Gemini apps, which add personal settings and location. Answers also change from day to day. So this is a sample to compare over time, not a ranking.";
const USAGE =
  'usage: node ai-answers.mjs --site https://www.example.com --questions questions.txt [--from-ideas seo-audit/keyword-ideas.json] [--rivals a.com,b.com] [--brand "Acme|Acme Widgets"] [--crawl seo-audit/seo-crawl.json] [--claims "Founded in 2008|Boiler service from £79"] [--repeat 3] [--engines perplexity,openai] [--out seo-audit/ai-answers.json] [--yes]';
const fail = msg => {
  throw new Fail("ai-answers: " + msg);
};
const bare = h => h.toLowerCase().replace(/^www\./, "");
const hostOf = u => {
  try {
    const x = new URL(u);
    return /^https?:$/.test(x.protocol) ? bare(x.hostname) : null;
  } catch {
    return null;
  }
};
const times = n => (n === 1 ? "once" : `${n} times`);
const plural = (n, w) => `${n} ${n === 1 ? w : w + "s"}`;
const sampleLine = (e, nQuestions, repeat, date) =>
  `cited in ${e.cited} of ${plural(e.answers, "answer")} (a sample: ${plural(nQuestions, "question")}, asked ${times(repeat)} each, on ${date})`;
const signed = n => (n > 0 ? `+${n}` : `${n}`);
const changeLine = c =>
  c.verdict === "too few questions"
    ? `Since the last run on ${c.since}: too few questions to compare (${c.questions} asked in both runs; it needs at least ${MIN_QUESTIONS}, our own cut-off).`
    : `Since the last run on ${c.since} (the ${plural(c.questions, "question")} both runs asked): ${c.verdict}, from ${c.before}% to ${c.after}% of answers citing your site (likely range of the change ${signed(c.low)} to ${signed(c.high)} points${c.verdict === "inconclusive" ? ", which includes no change" : ""}).`;
const namedLine = e =>
  `Your brand is named in ${e.named} of ${plural(e.answers, "answer")}${e.named ? `; ${e.namedNotCited} of them ${e.namedNotCited === 1 ? "doesn't" : "don't"} cite your site` : ""}.`;

// Engines run in parallel, each one request at a time. A refusal (bad key, no credit, rate limit) stops only that
// engine and keeps its answers so far. Only the question is sent; citations are matched to the site locally.
async function askAll({ questions, repeat, engines, keys, endpoints, log }) {
  const answers = [],
    errors = {},
    unread = {};
  await Promise.all(
    engines.map(async id => {
      const e = ENGINES[id],
        url = endpoints[id];
      try {
        for (const [i, question] of questions.entries()) {
          for (let run = 1; run <= repeat; run++) {
            const b = await call(id, url, {
              method: "POST",
              redirect: "manual",
              headers: {
                ...(e.auth ? e.auth(keys[id].key) : { authorization: `Bearer ${keys[id].key}` }),
                "content-type": "application/json",
              },
              body: JSON.stringify(e.body(question)),
            });
            if (!(e.ok ? e.ok(b) : Array.isArray(b?.output) && b.status !== "failed")) {
              unread[id] = (unread[id] || 0) + 1;
              continue;
            }
            const read = e.read?.(b),
              model = e.modelOf ? e.modelOf(b) : b.model;
            answers.push({
              engine: id,
              question,
              run,
              model: typeof model === "string" ? model : e.model,
              cited: [...new Set(e.cited(b).filter(u => typeof u === "string" && hostOf(u)))],
              text: e.text ? e.text(b) : textOf(b),
              searches: [...new Set(e.searches(b).filter(s => typeof s === "string" && s.trim()))],
              ...(read && { read: [...new Set(read.filter(u => typeof u === "string" && hostOf(u)))] }),
            });
          }
          log(`${SERVICES[id].name}: question ${i + 1} of ${questions.length} asked`);
        }
      } catch (err) {
        if (!(err instanceof Refused)) throw err;
        errors[id] = err.message;
      }
    }),
  );
  const order = a => [IDS.indexOf(a.engine), questions.indexOf(a.question), a.run];
  answers.sort((a, b) => {
    const x = order(a),
      y = order(b);
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  return { answers, errors, unread };
}

// Wilson score interval, 90% (z = 1.6449): unlike the normal one, it holds up for small samples and shares near 0/1.
// https://doi.org/10.1080/01621459.1927.10502953
// https://doi.org/10.1080/00031305.1998.10480550
function wilson(k, n, z = 1.6449) {
  const p = k / n,
    d = 1 + (z * z) / n,
    mid = (p + (z * z) / (2 * n)) / d,
    half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { low: Math.round((mid - half) * 100), high: Math.round((mid + half) * 100) };
}
// pairs: per question both runs asked, [this run's answers, the last run's], 1 where it cited the site. Answers to one
// question aren't independent, so questions are resampled first, then answers within each.
function changeSince(pairs, since) {
  if (pairs.length < MIN_QUESTIONS) return { since, questions: pairs.length, verdict: "too few questions" };
  let seed = 1;
  const pick = list => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return list[Math.floor((seed / 2 ** 32) * list.length)];
  };
  const share = (sets, draw = false) => {
    let hits = 0,
      n = 0;
    for (const s of sets)
      for (const x of s) {
        hits += draw ? pick(s) : x;
        n++;
      }
    return hits / n;
  };
  const diffs = Array.from({ length: ROUNDS }, () => {
    const drawn = pairs.map(() => pick(pairs)),
      now = drawn.map(p => p[0]),
      then = drawn.map(p => p[1]);
    return share(now, true) - share(then, true);
  }).sort((a, b) => a - b);
  const pct = x => Math.round(x * 100),
    low = pct(diffs[Math.round(0.05 * (ROUNDS - 1))]),
    high = pct(diffs[Math.round(0.95 * (ROUNDS - 1))]);
  return {
    since,
    questions: pairs.length,
    before: pct(share(pairs.map(p => p[1]))),
    after: pct(share(pairs.map(p => p[0]))),
    low,
    high,
    verdict: low > 0 ? "likely up" : high < 0 ? "likely down" : "inconclusive",
  };
}

// An answer counts once per host or page, however many of its links point there.
function summarize({
  answers,
  questions,
  repeat,
  host,
  rivals,
  brand = "",
  claims = [],
  previous,
  engines,
  errors = {},
  unread = {},
}) {
  const byCount = (a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1),
    named = a => sentences(a.text).some(s => hasBrand(s, brand));
  return Object.fromEntries(
    engines.map(id => {
      const mine = answers.filter(a => a.engine === id),
        cites = (a, h) => a.cited.some(u => hostOf(u) === h);
      const sitePaths = urls => new Set(urls.filter(u => hostOf(u) === host).map(u => new URL(u).pathname)),
        tally = (list, keys) => {
          const n = {};
          for (const a of list) for (const k of keys(a)) n[k] = (n[k] || 0) + 1;
          return Object.fromEntries(Object.entries(n).sort(byCount));
        };
      const others = {};
      for (const a of mine)
        for (const h of new Set(a.cited.map(hostOf)))
          if (h !== host && !rivals.includes(h)) others[h] = (others[h] || 0) + 1;
      const asked = q => mine.filter(a => a.question === q),
        cited = mine.filter(a => cites(a, host)).length;
      const searches = questions
          .map(q => [q, [...new Set(asked(q).flatMap(a => a.searches || []))].slice(0, MAX_SEARCHES)])
          .filter(([, s]) => s.length),
        readable = mine.filter(a => Array.isArray(a.read));
      const before = (previous?.answers || []).filter(
          a => a?.engine === id && typeof a.question === "string" && Array.isArray(a.cited),
        ),
        hits = (list, q) => list.filter(a => a.question === q).map(a => (cites(a, host) ? 1 : 0)),
        pairs = questions.map(q => [hits(mine, q), hits(before, q)]).filter(([x, y]) => x.length && y.length);
      const facts = claims.length && brand ? mine.map(a => wrongFacts(a, claims, brand)) : null;
      return [
        id,
        {
          name: SERVICES[id].name,
          model: ENGINES[id].model,
          asked: questions.length * repeat,
          answers: mine.length,
          cited,
          range: new Set(mine.map(a => a.question)).size >= MIN_QUESTIONS ? wilson(cited, mine.length) : null,
          ...(before.length && mine.length && { change: changeSince(pairs, previous.date) }),
          rivals: Object.fromEntries(rivals.map(r => [r, mine.filter(a => cites(a, r)).length])),
          ...(brand && {
            named: mine.filter(named).length,
            namedNotCited: mine.filter(a => named(a) && !cites(a, host)).length,
          }),
          others: Object.fromEntries(Object.entries(others).sort(byCount).slice(0, MAX_OTHERS)),
          pages: tally(mine, a => sitePaths(a.cited)),
          neverCited: questions.filter(q => asked(q).length && !asked(q).some(a => cites(a, host))),
          searches: Object.fromEntries(searches),
          ...(readable.length && {
            readPages: tally(readable, a => sitePaths(a.read)),
            readNotCited: tally(readable, a => {
              const c = sitePaths(a.cited);
              return [...sitePaths(a.read)].filter(p => !c.has(p));
            }),
            neverRead: questions.filter(
              q =>
                readable.some(a => a.question === q) && !readable.some(a => a.question === q && sitePaths(a.read).size),
            ),
          }),
          ...(facts && {
            wrongFactAnswers: facts.filter(f => f.length).length,
            wrongFacts: facts
              .flat()
              .filter((f, i, all) => all.findIndex(g => g.claim === f.claim && g.said === f.said) === i)
              .slice(0, MAX_FACTS),
          }),
          ...(unread[id] && { unread: unread[id] }),
          ...(errors[id] && { error: errors[id] }),
        },
      ];
    }),
  );
}

const IDEAS_HEAD =
  "# Question searches from Search Console (keyword-ideas.json), most impressions first. Delete any that shouldn't be asked, or put # in front so it isn't added again.";
// keyword-ideas' question searches the questions file doesn't hold yet, as a question or behind a #, up to
// MAX_QUESTIONS in all. text is the file with them added below its own lines, which stay as they are.
function fromIdeas(ideasFile, text, questions) {
  let ideas;
  try {
    ideas = JSON.parse(readFileSync(ideasFile, "utf8"));
  } catch (e) {
    fail(`can't read ${ideasFile} (${e.code || "it isn't JSON"}).`);
  }
  if (ideas?.tool !== "seo-supervisor-keyword-ideas" || !Array.isArray(ideas.questions))
    fail(`${ideasFile} isn't keyword-ideas.mjs's output. Run keyword-ideas.mjs with your Search Console data first.`);
  const key = s => s.replace(/^#\s*/, "").trim().toLowerCase(),
    seen = new Set(text.split(/\r?\n/).map(key));
  const fresh = ideas.questions
    .map(i => (typeof i?.phrase === "string" ? i.phrase.replace(/\s+/g, " ").trim() : ""))
    .filter(q => q && !q.startsWith("#") && !seen.has(key(q)) && seen.add(key(q)));
  const added = fresh.slice(0, Math.max(0, MAX_QUESTIONS - questions.length)),
    eol = text.includes("\r\n") ? "\r\n" : "\n";
  return {
    added,
    left: fresh.length - added.length,
    text: text + (text && !text.endsWith("\n") ? eol : "") + [IDEAS_HEAD, ...added].join(eol) + eol,
  };
}

// Each indexable page's title, H1 and main-text words from the crawl's words file, or why they can't be used. Pages
// mostly in a script without spaces are left out.
function crawlWords(crawlFile) {
  let crawl, words;
  try {
    crawl = JSON.parse(readFileSync(crawlFile, "utf8"));
  } catch (e) {
    fail(`can't read ${crawlFile} (${e.code || "it isn't JSON"}).`);
  }
  if (!Array.isArray(crawl?.pages)) fail(`${crawlFile} isn't the crawler's seo-crawl.json (it has no pages list).`);
  const pw = crawl.pageWords;
  if (typeof pw?.file !== "string")
    return { why: "the crawl has no page words, so an older crawler made it (run seo-crawl.mjs again)" };
  // Only the file name is used, so nothing outside the crawl's folder is read.
  try {
    words = JSON.parse(readFileSync(join(dirname(resolve(crawlFile)), basename(pw.file)), "utf8"));
  } catch {}
  if (words?.stamp !== pw.stamp || !Array.isArray(words.pages))
    return { why: `${pw.file} is missing or from another crawl (run seo-crawl.mjs again)` };
  return {
    capped: !!crawl.stats?.capped,
    pages: words.pages
      .filter(p => typeof p?.path === "string" && typeof p.words === "string" && !p.nospace)
      .map(p => ({ path: p.path, words: p.words.split(" ") })),
  };
}
// The page holding most of the question's main words (covers()): null when none does, undefined for a script without
// spaces. Every page against every question; index the words as keyword-ideas does if that gets slow.
function pageFor(question, pages) {
  const w = mainWords(question);
  if (NOSPACE.test(question)) return undefined;
  let best = null,
    most = 0;
  for (const p of pages) {
    const n = covers(p.words, w) ? w.filter(x => covers(p.words, [x])).length : 0;
    if (n > most) [best, most] = [p.path, n];
  }
  return best;
}

// --competitors is the name rdap.mjs and connect-keys.mjs use for --rivals.
function main(argv) {
  const args = parseArgs(argv, {
    flags: ["site", "questions", "from-ideas", "rivals", "brand", "crawl", "claims", "repeat", "engines", "out"],
    booleans: ["yes"],
    aliases: { competitors: "rivals" },
    positionals: 0,
    usage: USAGE,
  });
  const str = k => (typeof args[k] === "string" ? args[k] : null);
  if (!str("site") || !str("questions")) throw new Fail(USAGE);
  let site;
  try {
    site = new URL(str("site"));
  } catch {}
  if (!site || !/^https?:$/.test(site.protocol))
    fail(`--site must be the site's address, like https://www.example.com (got ${args.site})`);
  const siteUrl = new URL("/", site).href,
    host = bare(site.hostname);

  let text = "";
  try {
    text = readFileSync(str("questions"), "utf8");
  } catch (e) {
    if (!(str("from-ideas") && e.code === "ENOENT")) fail(`can't read ${args.questions} (${e.code || e.message}).`);
  }
  const questions = text
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(s => s && !s.startsWith("#"));
  const ideas = str("from-ideas") ? fromIdeas(str("from-ideas"), text, questions) : null;
  questions.push(...(ideas?.added || []));
  if (!questions.length)
    fail(`${args.questions} has no questions. Write one question per line, the way your customers would ask it.`);
  if (questions.length > MAX_QUESTIONS)
    fail(
      `${args.questions} has ${questions.length} questions; the most is ${MAX_QUESTIONS} (our own cap, to keep the cost small). Keep the ones that matter most and run again.`,
    );
  const repeat = args.repeat === undefined ? REPEAT : Number(str("repeat"));
  if (!(Number.isInteger(repeat) && repeat >= 1 && repeat <= MAX_REPEAT))
    fail(`--repeat must be a whole number from 1 to ${MAX_REPEAT} (our own cap; got ${args.repeat}).`);
  const chosen = str("engines")
    ? [
        ...new Set(
          str("engines")
            .split(",")
            .map(s => s.trim().toLowerCase())
            .filter(Boolean),
        ),
      ]
    : IDS;
  for (const id of chosen)
    if (!IDS.includes(id))
      fail(`there's no "${id}" engine. Use perplexity, openai or gemini, or several: --engines perplexity,openai`);

  const listed = (str("rivals") || "")
    .split(",")
    .map(s => s.trim())
    .filter(Boolean);
  const notes = listed
    .filter(r => !domainOf(r))
    .map(r => `Skipped rival "${r}": it's not a domain name like rival.com.`);
  const rivals = [...new Set(listed.map(domainOf).filter(d => d && d !== host))];
  const crawl = str("crawl") ? crawlWords(str("crawl")) : null;
  const brand = withSiteName(str("brand"), host);
  notes.push(
    brand
      ? `Brand names looked for in the answers' text: “${brand.split("|").join("” or “")}”${str("brand") ? " (from --brand and the site's address)" : ", taken from the site's address. Pass --brand with the business name if it's different"}.`
      : "No brand name was given or found, so answers that name the brand weren't counted. Pass --brand with the business name.",
  );
  const claimList = (str("claims") || "")
      .split("|")
      .map(s => s.trim())
      .filter(Boolean),
    claims = [];
  for (const c of claimList.map(claimOf))
    if (!c.numbers.length) notes.push(`Skipped claim “${c.text}”: it has no number, price or year to compare.`);
    else if (!c.words.length) notes.push(`Skipped claim “${c.text}”: it has no words saying what its number is about.`);
    else claims.push(c);
  if (claims.length)
    notes.push(
      brand
        ? "Possible wrong facts: sentences that name your brand, use a confirmed claim's words, and give a price, percentage, year or number of the same kind that isn't the claim's. This is plain word and number matching, so check each one. A sentence that doesn't name the brand isn't checked."
        : "The claims weren't compared: with no brand name, there's no telling which sentences are about you. Pass --brand with the business name.",
    );
  const keys = activeKeys(),
    endpoints = Object.fromEntries(IDS.map(id => [id, process.env[SERVICES[id].endpointEnv] || SERVICES[id].endpoint]));
  const engines = chosen.filter(id => keys[id]);

  if (ideas) {
    if (ideas.added.length) {
      mkdirSync(dirname(resolve(str("questions"))), { recursive: true });
      writeFileSync(str("questions"), ideas.text);
    }
    console.log(
      `ai-answers: ${ideas.added.length ? `added ${plural(ideas.added.length, "question")} from Search Console's question searches to ${args.questions}. Check them with the owner, and delete any that shouldn't be asked.` : `${args["from-ideas"]} has no question searches that aren't in ${args.questions} already.`}${ideas.left ? ` ${ideas.left} more didn't fit: the most is ${MAX_QUESTIONS} questions.` : ""}`,
    );
  }
  // New questions always get a dry run first, even with --yes.
  if (!args.yes || ideas?.added.length) {
    const lines = chosen.map(id => {
      const s = SERVICES[id],
        k = keys[id],
        url = new URL(endpoints[id]);
      return k
        ? `  ${s.name}: ${questions.length * repeat} requests to ${url.host} (POST ${url.href}, the model ${ENGINES[id].model} with web search), with your key ${k.from === s.env ? `from ${s.env}` : `saved in ${keyFile()}`}`
        : `  ${s.name}: no key set, so it's skipped. To add it: node connect-keys.mjs guide ${id}`;
    });
    console.log(
      [
        `ai-answers: dry run, nothing sent. With --yes it would ask ${plural(questions.length, "question")}, ${times(repeat)} each, with your own keys:`,
        ...lines,
        `  ${questions.length * repeat * engines.length} requests in all. Each one sends one question and your key, with the model and web search settings above. Nothing about your site goes: not its address, its pages, the rivals' names, the brand names or the claims. The answers are matched to them on this computer.`,
        "The questions, exactly as they would be sent:",
        ...questions.map((q, i) => `  ${i + 1}. ${q}`),
        ...notes,
        // Prices as of 22 Nov 2026: https://docs.perplexity.ai/docs/getting-started/pricing and
        // https://developers.openai.com/api/docs/pricing
        // https://ai.google.dev/gemini-api/docs/pricing
        "Each provider bills its own account for every answer: the text it reads and writes, at the model's rates, plus a fee for each web search (one answer can search more than once). On 22 Nov 2026 their pricing pages listed $2.50 per 1,000 searches for Perplexity and $10 per 1,000 for OpenAI; on 29 Nov 2026 Google listed 5,000 free Google searches a month for Gemini, then $14 per 1,000. See docs.perplexity.ai/docs/getting-started/pricing, developers.openai.com/api/docs/pricing and ai.google.dev/gemini-api/docs/pricing.",
        "Your questions may name your brand, and they go to these providers at your cost, so re-run with --yes once the owner agrees.",
        ...(args.yes
          ? [
              "Nothing was sent: the new questions were just added. Check them with the owner, then run again with --yes.",
            ]
          : []),
      ].join("\n"),
    );
    return 0;
  }
  if (!engines.length)
    fail(
      `no key is set for ${chosen.map(id => SERVICES[id].name).join(" or ")}. To add one: ${chosen.map(id => `node connect-keys.mjs guide ${id}`).join(", or ")}`,
    );
  return run({
    siteUrl,
    host,
    questions,
    repeat,
    rivals,
    brand,
    claims,
    crawl,
    engines,
    keys,
    endpoints,
    notes,
    skipped: chosen.filter(id => !keys[id]),
    out: resolve(str("out") || "seo-audit/ai-answers.json"),
  });
}

async function run({
  siteUrl,
  host,
  questions,
  repeat,
  rivals,
  brand,
  claims,
  crawl,
  engines,
  keys,
  endpoints,
  notes,
  skipped,
  out,
}) {
  const date = new Date().toISOString().slice(0, 10);
  const { answers, errors, unread } = await askAll({
    questions,
    repeat,
    engines,
    keys,
    endpoints,
    log: s => console.error("ai-answers: " + s),
  });
  // The last run is the file this one replaces.
  let previous = null;
  try {
    const p = JSON.parse(readFileSync(out, "utf8"));
    if (p?.source === "ai-answers" && p.host === host && /^\d{4}-\d{2}-\d{2}$/.test(p.date) && Array.isArray(p.answers))
      previous = p;
  } catch {}
  for (const id of skipped)
    notes.push(`${SERVICES[id].name} wasn't asked: no key is set. To add it: node connect-keys.mjs guide ${id}`);
  for (const [id, n] of Object.entries(unread))
    notes.push(
      `${SERVICES[id].name}: ${plural(n, "answer")} failed or couldn't be read, so ${n === 1 ? "it's" : "they're"} left out.`,
    );
  const summary = summarize({
    answers,
    questions,
    repeat,
    host,
    rivals,
    brand,
    claims,
    previous,
    engines,
    errors,
    unread,
  });
  for (const [id, e] of Object.entries(summary))
    if (ENGINES[id].read && e.answers && !e.readPages)
      notes.push(
        `${e.name}'s answers didn't list the pages its searches read, so the pages it read but didn't cite aren't shown.`,
      );
  const never = questions.filter(q => Object.values(summary).some(e => e.neverCited.includes(q)));
  let answerPages;
  if (crawl?.pages) {
    answerPages = Object.fromEntries(never.map(q => [q, pageFor(q, crawl.pages)]).filter(([, p]) => p !== undefined));
    const n = never.length - Object.keys(answerPages).length;
    if (n)
      notes.push(
        `${plural(n, "question")} ${n === 1 ? "is" : "are"} in a script written without spaces between words, so no page was matched to ${n === 1 ? "it" : "them"}.`,
      );
    if (crawl.capped)
      notes.push(
        "The crawl stopped at its page limit (--max), so a page it didn't reach may have a never-cited question's words.",
      );
  } else if (crawl) notes.push(`Which page has each never-cited question's words wasn't checked: ${crawl.why}.`);
  const result = {
    source: "ai-answers",
    date,
    site: siteUrl,
    host,
    rivals,
    brand,
    ...(claims.length && { claims: claims.map(c => c.text) }),
    questions,
    repeat,
    engines: summary,
    ...(answerPages && { answerPages }),
    answers,
    notes,
  };
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(result, null, 2));
  const pageNote = q =>
    !answerPages || !Object.hasOwn(answerPages, q)
      ? ""
      : answerPages[q]
        ? ` (the page with its words: ${answerPages[q]})`
        : " (no crawled page has its words)";
  for (const [id, e] of Object.entries(result.engines)) {
    if (e.error)
      console.log(
        `ai-answers: ${e.error}${e.answers ? ` The ${plural(e.answers, "answer")} ${SERVICES[id].name} gave before that ${e.answers === 1 ? "is" : "are"} kept.` : ""}`,
      );
    if (!e.answers) continue;
    console.log(`ai-answers: ${e.name}: your site was ${sampleLine(e, questions.length, repeat, date)}.`);
    console.log(
      `  ${e.range ? `Likely range: ${e.range.low}% to ${e.range.high}% of answers cite your site.` : `Too few questions for a likely range (fewer than ${MIN_QUESTIONS}, our own cut-off).`}`,
    );
    if (e.change) console.log(`  ${changeLine(e.change)}`);
    for (const [r, n] of Object.entries(e.rivals))
      console.log(`  ${r}: cited in ${n} of ${plural(e.answers, "answer")}`);
    if (e.named !== undefined) console.log(`  ${namedLine(e)}`);
    const others = Object.entries(e.others);
    if (others.length)
      console.log(`  Other sites cited most: ${others.map(([h, n]) => `${h} in ${plural(n, "answer")}`).join(", ")}`);
    if (e.wrongFacts?.length)
      console.log(
        [
          `  Possible wrong facts, in ${e.wrongFactAnswers} of ${plural(e.answers, "answer")} (check each one):`,
          ...e.wrongFacts.map(f => `    “${f.said}” Your confirmed claim: “${f.claim}”.`),
        ].join("\n"),
      );
    const pageList = (label, m) => {
      const pages = Object.entries(m || {});
      if (pages.length)
        console.log(
          `  ${label}: ${pages
            .slice(0, 10)
            .map(([p, n]) => `${p} in ${plural(n, "answer")}`)
            .join(", ")}`,
        );
    };
    pageList("Your pages cited", e.pages);
    pageList("Your pages it read", e.readPages);
    pageList("Your pages it read but didn't cite", e.readNotCited);
    if (e.neverCited.length)
      console.log(
        `  Questions whose answers never cited your site: ${e.neverCited.map(q => `"${q}"${pageNote(q)}`).join(", ")}`,
      );
    if (e.neverRead?.length)
      console.log(
        `  Questions whose answers never read a page of your site: ${e.neverRead.map(q => `"${q}"`).join(", ")}`,
      );
    for (const [q, s] of Object.entries(e.searches))
      console.log(`  Searches it ran for "${q}": ${s.map(x => `"${x}"`).join(", ")}`);
  }
  for (const n of notes) console.log("ai-answers: " + n);
  console.log(`ai-answers: ${METHOD}\nai-answers: ${CAVEAT}\nai-answers: wrote ${out}`);
  return Object.keys(errors).length ? 1 : 0;
}

if (isMain(import.meta.url)) {
  warnProxy();
  await runMain(() => main(process.argv.slice(2)));
}
