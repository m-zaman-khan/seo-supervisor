import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SCRIPTS, SKILL, node, tmp } from "./helpers.mjs";

const ANSWERS = join(SCRIPTS, "ai-answers.mjs"),
  KEYS = join(SCRIPTS, "connect-keys.mjs");
const SITE = "https://www.example.com";
const XSS = "<img src=x onerror=alert(1)>";
const TODAY = new Date().toISOString().slice(0, 10);
const Q1 = "best widget repair shop near me",
  Q2 = "how much does widget repair cost";

// One local server for both providers. routes: "/first-segment" -> (hit, n) => [status, json, headers?], where n
// counts that route's hits from 0.
async function fake(routes) {
  const hits = [],
    seen = {};
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", c => {
      raw += c;
    });
    req.on("end", () => {
      const u = new URL(req.url, "http://x"),
        seg = "/" + u.pathname.split("/")[1];
      let body = raw;
      try {
        body = JSON.parse(raw);
      } catch {}
      const hit = { seg, verb: req.method, path: u.pathname, headers: req.headers, body };
      hits.push(hit);
      seen[seg] = (seen[seg] ?? -1) + 1;
      const [status, x, headers = {}] = routes[seg]?.(hit, seen[seg]) || [404, { error: "no fake route" }];
      res
        .writeHead(status, { "content-type": "application/json", connection: "close", ...headers })
        .end(JSON.stringify(x));
    });
  });
  await new Promise(ok => server.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${server.address().port}`;
  return {
    url,
    hits,
    close: () =>
      new Promise(c => {
        server.closeAllConnections();
        server.close(c);
      }),
  };
}
// A temp home keeps the developer's real keys out; both providers point at the fake.
const envFor = (home, srv, extra = {}) => ({
  ...process.env,
  HOME: home,
  USERPROFILE: home,
  PERPLEXITY_API_KEY: "",
  OPENAI_API_KEY: "",
  GEMINI_API_KEY: "",
  ...(srv
    ? {
        PERPLEXITY_ENDPOINT: srv.url + "/pplx/v1/agent",
        OPENAI_ENDPOINT: srv.url + "/oai/v1/responses",
        GEMINI_ENDPOINT: srv.url + "/gem/v1beta/models/gemini-flash-latest:generateContent",
      }
    : {}),
  ...extra,
});
const BOTH = { PERPLEXITY_API_KEY: "pplx-key-0001", OPENAI_API_KEY: "sk-key-0002" };
const questions = (home, lines = [Q1, "", "# a comment, not a question", Q2]) => {
  const f = join(home, "questions.txt");
  writeFileSync(f, lines.join("\n") + "\n");
  return f;
};
const ask = (home, srv, keys, extra = []) =>
  node([ANSWERS, "--site", SITE, "--questions", questions(home), "--out", join(home, "ai.json"), ...extra], {
    env: envFor(home, srv, keys),
  });
const output = home => JSON.parse(readFileSync(join(home, "ai.json"), "utf8"));

// Perplexity's Agent API: the sources come back as a search_results output item.
const pplxAnswer = (urls, text = "An answer [1].") => [
  200,
  {
    id: "resp_1",
    object: "response",
    model: "perplexity/sonar",
    status: "completed",
    output: [
      {
        type: "search_results",
        queries: ["q"],
        results: urls.map((url, i) => ({ id: i + 1, url, title: "T", snippet: "" })),
      },
      {
        type: "message",
        role: "assistant",
        status: "completed",
        content: [{ type: "output_text", text, annotations: [] }],
      },
    ],
  },
];
// OpenAI's Responses API: the cited URLs are the message's url_citation annotations.
const oaiAnswer = (urls, text = "An answer.") => [
  200,
  {
    id: "resp_2",
    object: "response",
    model: "chat-latest-2026-11-01",
    status: "completed",
    output: [
      { type: "web_search_call", id: "ws_1", status: "completed", action: { type: "search", query: "q" } },
      {
        type: "message",
        role: "assistant",
        status: "completed",
        content: [
          {
            type: "output_text",
            text,
            annotations: urls.map(url => ({ type: "url_citation", start_index: 0, end_index: 3, url, title: "T" })),
          },
        ],
      },
    ],
  },
];
const runOf = {}; // question → how many times each engine was asked it so far
const nth = (engine, q) => {
  const k = `${engine}:${q}`;
  runOf[k] = (runOf[k] ?? -1) + 1;
  return runOf[k];
};
const PPLX = ({ body }) => {
  const k = nth("p", body.input) % 3;
  if (body.input === Q1)
    return pplxAnswer(
      [
        ["https://www.example.com/pricing", "https://rival.com/a"],
        ["https://example.com/pricing?ref=x", "https://example.com/pricing#top"],
        ["https://www.rival.com/", "https://other.net/"],
      ][k],
    );
  return pplxAnswer(["https://shop.example.com/x", "https://notexample.com/", "https://rival.com/b"]); // a subdomain isn't the site's host
};
const OAI = ({ body }) => {
  const k = nth("o", body.input);
  if (body.input === Q1)
    return oaiAnswer(
      ["https://www.example.com/?utm_source=openai", "https://www.example.com/?utm_source=openai"],
      "See https://rival.com for more.",
    ); // rival.com is in the text, not cited
  return oaiAnswer(k === 0 ? ["https://example.com/blog/cost"] : []);
};

test("counts the answers that cite the site (www or not) and each rival, with repeats, and the site's pages", async () => {
  for (const k of Object.keys(runOf)) delete runOf[k];
  const home = tmp(),
    srv = await fake({ "/pplx": PPLX, "/oai": OAI });
  try {
    const r = await ask(home, srv, BOTH, ["--rivals", "rival.com, https://www.other.net/, not a domain", "--yes"]);
    assert.equal(srv.hits.length, 12, "2 questions, asked 3 times each, by 2 engines");
    const p = srv.hits.find(h => h.seg === "/pplx"),
      o = srv.hits.find(h => h.seg === "/oai");
    assert.equal(p.verb, "POST");
    assert.equal(p.path, "/pplx/v1/agent");
    assert.equal(p.headers.authorization, "Bearer pplx-key-0001");
    assert.deepEqual(p.body, { model: "perplexity/sonar", input: Q1, tools: [{ type: "web_search" }] });
    assert.equal(o.path, "/oai/v1/responses");
    assert.equal(o.headers.authorization, "Bearer sk-key-0002");
    assert.deepEqual(o.body, {
      model: "chat-latest",
      input: Q1,
      tools: [{ type: "web_search" }],
      tool_choice: "required",
      include: ["web_search_call.action.sources"],
      store: false,
    });
    assert.ok(
      srv.hits.every(h => !/example\.com|rival|other\.net/.test(JSON.stringify(h.body))),
      "only the question goes, never the site or the rivals",
    );

    const out = output(home);
    assert.equal(out.source, "ai-answers");
    assert.equal(out.date, TODAY);
    assert.deepEqual(
      [out.site, out.host, out.rivals, out.questions, out.repeat],
      ["https://www.example.com/", "example.com", ["rival.com", "other.net"], [Q1, Q2], 3],
    );
    const { perplexity: pe, openai: oe } = out.engines;
    assert.deepEqual([pe.name, pe.model, pe.asked, pe.answers, pe.cited], ["Perplexity", "perplexity/sonar", 6, 6, 2]);
    assert.deepEqual(pe.rivals, { "rival.com": 5, "other.net": 1 });
    assert.deepEqual(pe.pages, { "/pricing": 2 }, "one answer citing a page twice counts once");
    assert.deepEqual(pe.neverCited, [Q2]);
    assert.deepEqual([oe.name, oe.model, oe.asked, oe.answers, oe.cited], ["OpenAI", "chat-latest", 6, 6, 4]);
    assert.deepEqual(
      oe.rivals,
      { "rival.com": 0, "other.net": 0 },
      "a URL in the text that isn't a citation doesn't count",
    );
    assert.deepEqual(oe.pages, { "/": 3, "/blog/cost": 1 });
    assert.deepEqual(oe.neverCited, []);
    assert.equal(out.answers.length, 12);
    assert.deepEqual(
      out.answers.find(a => a.engine === "openai" && a.question === Q1),
      {
        engine: "openai",
        question: Q1,
        run: 1,
        model: "chat-latest-2026-11-01",
        cited: ["https://www.example.com/?utm_source=openai"],
        text: "See https://rival.com for more.",
        searches: ["q"],
      },
    );
    assert.ok(
      out.notes.some(n => /not a domain/.test(n)),
      out.notes.join("\n"),
    );

    assert.match(
      r.stdout,
      new RegExp(
        `Perplexity: your site was cited in 2 of 6 answers \\(a sample: 2 questions, asked 3 times each, on ${TODAY}\\)`,
      ),
    );
    assert.match(r.stdout, /OpenAI: your site was cited in 4 of 6 answers/);
    assert.match(r.stdout, /rival\.com: cited in 5 of 6/);
    assert.equal(pe.range, null);
    assert.match(r.stdout, /Too few questions for a likely range \(fewer than 5, our own cut-off\)/);
    assert.match(r.stdout, /ChatGPT, Perplexity or Gemini apps/);
    assert.match(r.stdout, /personal settings and location/);
    assert.match(r.stdout, /day to day/);
    assert.match(r.stdout, /not a ranking/);
    assert.doesNotMatch(r.stdout + r.stderr, /pplx-key-0001|sk-key-0002/);
    assert.doesNotMatch(r.stdout, /score|\/100|position|sentiment/i);
  } finally {
    await srv.close();
  }
});

test("counts the answers that name the brand without citing the site, and the other sites cited most", async () => {
  const home = tmp(),
    srv = await fake({
      "/pplx": (hit, n) =>
        pplxAnswer(
          [
            ["https://www.example.com/"],
            ["https://reddit.com/r/x", "https://www.yelp.com/biz/a"],
            ["https://reddit.com/r/y", "https://rival.com/"],
          ][n % 3],
          ["Acme Widgets is a good pick [1].", "Try AcmeWidgets or a local shop.", "Rival is cheaper."][n % 3],
        ),
      "/oai": (hit, n) =>
        n % 2 ? oaiAnswer(["https://www.reddit.com/r/z"], "Acme Widgets Ltd fixes them.") : oaiAnswer([], "No idea."),
    });
  try {
    const r = await ask(home, srv, BOTH, ["--brand", "Acme Widgets", "--rivals", "rival.com", "--yes"]);
    const out = output(home),
      { perplexity: pe, openai: oe } = out.engines;
    assert.equal(out.brand, "Acme Widgets|example");
    assert.deepEqual([pe.named, pe.namedNotCited], [4, 2], "run together still names it");
    assert.deepEqual(pe.others, { "reddit.com": 4, "yelp.com": 2 }, "not the site or a listed rival");
    assert.deepEqual([oe.named, oe.namedNotCited, oe.others], [3, 3, { "reddit.com": 3 }]);
    assert.equal(out.answers.find(a => a.engine === "perplexity").text, "Acme Widgets is a good pick [1].");
    assert.match(r.stdout, /Perplexity[^]*Your brand is named in 4 of 6 answers; 2 of them don't cite your site\./);
    assert.match(r.stdout, /Other sites cited most: reddit\.com in 4 answers, yelp\.com in 2 answers/);
    assert.match(r.stdout, /Brand names looked for in the answers' text: “Acme Widgets” or “example”/);
    assert.doesNotMatch(r.stdout, /score|\/100|sentiment/i);
  } finally {
    await srv.close();
  }
});

test("keeps the searches each engine ran, and for OpenAI the site's pages it read, read but didn't cite, and never read", async () => {
  const src = (...urls) => urls.map(url => ({ type: "url", url }));
  const calls = q =>
    q === Q1
      ? [
          {
            type: "search",
            query: "widget repair near me",
            queries: ["widget repair near me", "widget repair reviews"],
            sources: src("https://www.example.com/pricing", "https://example.com/about#team", "https://rival.com/x"),
          },
          { type: "open_page", url: "https://example.com/faq" },
          { type: "find_in_page", url: "https://example.com/faq", pattern: "price" },
          { type: "search", query: "widget repair prices" },
        ]
      : [{ type: "search", queries: ["widget repair cost"], sources: src("https://other.net/cost") }];
  const home = tmp(),
    srv = await fake({
      "/pplx": ({ body }) => {
        const [, x] = pplxAnswer(["https://other.net/"]);
        x.output[0].queries = body.input === Q1 ? ["widget shops", "widget shops near me"] : ["widget cost"];
        return [200, x];
      },
      "/oai": ({ body }) => {
        const [, x] = oaiAnswer(body.input === Q1 ? ["https://www.example.com/pricing"] : []);
        x.output = [
          ...calls(body.input).map((action, i) => ({
            type: "web_search_call",
            id: `ws_${i}`,
            status: "completed",
            action,
          })),
          x.output[1],
        ];
        return [200, x];
      },
    });
  try {
    const r = await ask(home, srv, BOTH, ["--repeat", "2", "--yes"]);
    const out = output(home),
      { perplexity: pe, openai: oe } = out.engines;
    assert.deepEqual(oe.searches, {
      [Q1]: ["widget repair near me", "widget repair reviews", "widget repair prices"],
      [Q2]: ["widget repair cost"],
    });
    assert.deepEqual(oe.readPages, { "/pricing": 2, "/about": 2, "/faq": 2 });
    assert.deepEqual(oe.readNotCited, { "/about": 2, "/faq": 2 });
    assert.deepEqual(oe.neverRead, [Q2]);
    assert.deepEqual(pe.searches, { [Q1]: ["widget shops", "widget shops near me"], [Q2]: ["widget cost"] });
    assert.ok(!("readPages" in pe) && !("neverRead" in pe), "Perplexity's results are its citations: no read list");
    const a = out.answers.find(x => x.engine === "openai" && x.question === Q1);
    assert.deepEqual(a.searches, ["widget repair near me", "widget repair reviews", "widget repair prices"]);
    assert.deepEqual(a.read, [
      "https://www.example.com/pricing",
      "https://example.com/about#team",
      "https://rival.com/x",
      "https://example.com/faq",
    ]);
    assert.match(
      r.stdout,
      /OpenAI[^]*Searches it ran for "best widget repair shop near me": "widget repair near me", "widget repair reviews", "widget repair prices"/,
    );
    assert.match(r.stdout, /Your pages it read: \/about in 2 answers, \/faq in 2 answers, \/pricing in 2 answers/);
    assert.match(r.stdout, /Your pages it read but didn't cite: \/about in 2 answers, \/faq in 2 answers/);
    assert.match(
      r.stdout,
      /Questions whose answers never read a page of your site: "how much does widget repair cost"/,
    );
  } finally {
    await srv.close();
  }

  const home2 = tmp(),
    srv2 = await fake({ "/oai": () => oaiAnswer(["https://www.example.com/"]) });
  try {
    const r = await ask(home2, srv2, BOTH, ["--engines", "openai", "--repeat", "1", "--yes"]);
    const oe = output(home2).engines.openai;
    assert.ok(!("readPages" in oe), "no sources sent: nothing claimed about pages read");
    assert.match(r.stdout, /OpenAI's answers didn't list the pages its searches read/);
  } finally {
    await srv2.close();
  }
});

const FIVE = ["widget one", "widget two", "widget three", "widget four", "widget five"];
// pattern[i][k]: whether the answer to FIVE[i], run k, cites the site.
const citing = pattern => {
  const seen = {};
  return ({ body }) => {
    const i = FIVE.indexOf(body.input),
      k = (seen[i] = (seen[i] ?? -1) + 1);
    return pplxAnswer(pattern[i][k] ? ["https://www.example.com/"] : ["https://other.net/"]);
  };
};
const lastRun = (pattern, extra = {}) => ({
  source: "ai-answers",
  date: "2026-11-01",
  host: "example.com",
  answers: pattern.flatMap((runs, i) =>
    runs.map((c, k) => ({
      engine: "perplexity",
      question: FIVE[i],
      run: k + 1,
      cited: c ? ["https://example.com/a"] : [],
    })),
  ),
  ...extra,
});
const askFive = async (pattern, previous) => {
  const home = tmp(),
    srv = await fake({ "/pplx": citing(pattern) });
  if (previous) writeFileSync(join(home, "ai.json"), JSON.stringify(previous));
  try {
    const r = await node(
      [ANSWERS, "--site", SITE, "--questions", questions(home, FIVE), "--out", join(home, "ai.json")].concat([
        "--engines",
        "perplexity",
        "--repeat",
        "2",
        "--yes",
      ]),
      { env: envFor(home, srv, { PERPLEXITY_API_KEY: "pplx-key-0001" }) },
    );
    return { r, e: output(home).engines.perplexity };
  } finally {
    await srv.close();
  }
};

test("a likely range from 5 questions up, and the change since the last run: likely up or down, inconclusive, or too few questions", async () => {
  const LOW = [
      [0, 0],
      [0, 0],
      [1, 0],
      [0, 0],
      [0, 0],
    ],
    HIGH = [
      [1, 1],
      [1, 0],
      [1, 1],
      [0, 1],
      [1, 1],
    ];
  const first = await askFive([
    [1, 0],
    [0, 0],
    [1, 1],
    [0, 0],
    [0, 0],
  ]);
  assert.deepEqual(first.e.range, { low: 13, high: 56 }, "3 of 10: a 90% Wilson interval");
  assert.equal(first.e.change, undefined, "no last run");
  assert.match(first.r.stdout, /Likely range: 13% to 56% of answers cite your site\./);
  assert.match(first.r.stdout, /Wilson interval/);

  const up = await askFive(HIGH, lastRun(LOW)),
    c = up.e.change;
  assert.deepEqual([c.since, c.questions, c.before, c.after, c.verdict], ["2026-11-01", 5, 10, 80, "likely up"]);
  assert.ok(c.low > 0 && c.low <= 70 && c.high >= 70 && c.high <= 100, JSON.stringify(c));
  assert.match(
    up.r.stdout,
    /Since the last run on 2026-11-01 \(the 5 questions both runs asked\): likely up, from 10% to 80% of answers citing your site \(likely range of the change \+\d+ to \+\d+ points\)\./,
  );
  assert.deepEqual((await askFive(HIGH, lastRun(LOW))).e.change, c, "a fixed seed: the same answers, the same range");
  assert.equal((await askFive(LOW, lastRun(HIGH))).e.change.verdict, "likely down");
  const same = await askFive(LOW, lastRun(LOW));
  assert.equal(same.e.change.verdict, "inconclusive");
  assert.match(
    same.r.stdout,
    /inconclusive, from 10% to 10% of answers citing your site \(likely range of the change -\d+ to \+\d+ points, which includes no change\)/,
  );

  const few = await askFive(HIGH, lastRun(LOW.slice(0, 3)));
  assert.deepEqual(few.e.change, { since: "2026-11-01", questions: 3, verdict: "too few questions" });
  assert.match(
    few.r.stdout,
    /Since the last run on 2026-11-01: too few questions to compare \(3 asked in both runs; it needs at least 5, our own cut-off\)\./,
  );
  assert.equal(
    (await askFive(HIGH, lastRun(LOW, { host: "other.example" }))).e.change,
    undefined,
    "another site's run",
  );
});

test("--from-ideas adds Search Console's question searches to the questions file, keeps the owner's lines, and sends nothing new", async () => {
  const home = tmp(),
    srv = await fake({ "/pplx": PPLX }),
    file = join(home, "ai-questions.txt"),
    ideas = join(home, "keyword-ideas.json");
  const own = "# Ours\r\nBest widget shop?\r\n# how to fix a widget\r\n";
  writeFileSync(file, own);
  const phrases = [
    "how to fix a widget",
    "best WIDGET shop?",
    "what does widget repair cost",
    "what does widget repair cost",
  ];
  writeFileSync(
    ideas,
    JSON.stringify({
      tool: "seo-supervisor-keyword-ideas",
      questions: phrases.map(phrase => ({ phrase, source: "Search Console" })),
    }),
  );
  const env = envFor(home, srv, { PERPLEXITY_API_KEY: "pplx-key-0001" }),
    args = [ANSWERS, "--site", SITE, "--questions", file, "--from-ideas", ideas, "--out", join(home, "ai.json")].concat(
      ["--engines", "perplexity", "--repeat", "1"],
    );
  try {
    const r = await node([...args, "--yes"], { env });
    assert.equal(srv.hits.length, 0, "new questions are shown before anything is sent");
    const text = readFileSync(file, "utf8");
    assert.ok(text.startsWith(own), "the owner's lines stay as they were");
    assert.deepEqual(
      text
        .slice(own.length)
        .split("\r\n")
        .filter(Boolean)
        .filter(l => !l.startsWith("#")),
      ["what does widget repair cost"],
      "not a question already there, in any case, or one the owner put # in front of",
    );
    assert.match(r.stdout, /added 1 question from Search Console's question searches to /);
    assert.match(r.stdout, /2\. what does widget repair cost/);
    assert.match(
      r.stdout,
      /Nothing was sent: the new questions were just added\. Check them with the owner, then run again with --yes\./,
    );
    await node([...args, "--yes"], { env });
    assert.equal(srv.hits.length, 2, "nothing new the second time, so it asks");

    writeFileSync(file, Array.from({ length: 19 }, (_, i) => `question ${i}`).join("\n"));
    writeFileSync(
      ideas,
      JSON.stringify({
        tool: "seo-supervisor-keyword-ideas",
        questions: phrases.slice(0, 3).map(phrase => ({ phrase })),
      }),
    );
    const full = await node(args, { env });
    assert.equal(
      readFileSync(file, "utf8")
        .split("\n")
        .filter(l => l && !l.startsWith("#")).length,
      20,
    );
    assert.match(full.stdout, /2 more didn't fit: the most is 20 questions/);

    const fresh = join(home, "new.txt");
    await node([ANSWERS, "--site", SITE, "--questions", fresh, "--from-ideas", ideas, "--out", join(home, "ai.json")], {
      env,
    });
    assert.match(
      readFileSync(fresh, "utf8"),
      /^# [^\n]*\nhow to fix a widget\nbest WIDGET shop\?\nwhat does widget repair cost\n$/,
    );
    writeFileSync(ideas, "{}");
    await assert.rejects(
      node([...args], { env }),
      e => e.code === 2 && /isn't keyword-ideas\.mjs's output/.test(e.stderr),
    );
  } finally {
    await srv.close();
  }
});

test("--crawl names the crawled page that has each never-cited question's words, or none", async () => {
  const home = tmp(),
    srv = await fake({ "/pplx": () => pplxAnswer(["https://other.net/"]) }),
    crawl = join(home, "seo-crawl.json"),
    words = join(home, "seo-crawl.words.json");
  const Q3 = "how to clean a gizmo",
    Q4 = "東京 修理";
  const page = (path, w) => ({ path, words: w, links: [] });
  writeFileSync(crawl, JSON.stringify({ pages: [], pageWords: { file: "seo-crawl.words.json", stamp: 7, pages: 3 } }));
  writeFileSync(
    words,
    JSON.stringify({
      stamp: 7,
      pages: [
        page("/", "acme widgets home"),
        page("/repairs", "widget repairs shop"),
        page("/blog/cost", "what widget repair costs guide"),
        { ...page("/jp", "gizmo clean"), nospace: true },
      ],
    }),
  );
  const run = (extra = []) =>
    node(
      [
        ANSWERS,
        "--site",
        SITE,
        "--questions",
        questions(home, [Q1, Q2, Q3, Q4]),
        "--out",
        join(home, "ai.json"),
      ].concat(["--engines", "perplexity", "--repeat", "1", "--crawl", crawl, "--yes"], extra),
      { env: envFor(home, srv, { PERPLEXITY_API_KEY: "pplx-key-0001" }) },
    );
  try {
    const r = await run();
    const out = output(home);
    assert.deepEqual(out.engines.perplexity.neverCited, [Q1, Q2, Q3, Q4]);
    assert.deepEqual(
      out.answerPages,
      { [Q1]: "/repairs", [Q2]: "/blog/cost", [Q3]: null },
      "the page holding most of its words, plurals too; a page mostly without spaces isn't matched",
    );
    assert.match(r.stdout, /"how much does widget repair cost" \(the page with its words: \/blog\/cost\)/);
    assert.match(r.stdout, /"how to clean a gizmo" \(no crawled page has its words\)/);
    assert.match(r.stdout, /1 question is in a script written without spaces between words/);

    writeFileSync(
      crawl,
      JSON.stringify({ pages: [], stats: { capped: true }, pageWords: { file: "seo-crawl.words.json", stamp: 7 } }),
    );
    assert.match((await run()).stdout, /The crawl stopped at its page limit \(--max\)/);
    writeFileSync(crawl, JSON.stringify({ pages: [], pageWords: { file: "seo-crawl.words.json", stamp: 8 } }));
    const stale = await run();
    assert.equal(output(home).answerPages, undefined);
    assert.match(stale.stdout, /wasn't checked: seo-crawl\.words\.json is missing or from another crawl/);
    writeFileSync(crawl, "{}");
    await assert.rejects(run(), e => e.code === 2 && /isn't the crawler's seo-crawl\.json/.test(e.stderr));
  } finally {
    await srv.close();
  }
});

test("--claims flags answers whose price, number or year differs from a confirmed claim, as possible", async () => {
  const SAID = {
    "when was acme founded": "Acme Widgets was founded in 2010 [1]. Rival Co was founded in 1995.",
    "what does a service cost": "Acme Widgets charges £95 for a widget service.\nIt also fixes gizmos.",
    "is acme open all hours": "Acme Widgets offers emergency call-outs 24/7, founded in 2008.",
    "what does a service cost in the us": "In the US, Acme Widgets charges $95 for a widget service.",
  };
  const home = tmp(),
    srv = await fake({ "/pplx": ({ body }) => pplxAnswer(["https://other.net/"], SAID[body.input]) });
  try {
    const r = await node(
      [
        ANSWERS,
        "--site",
        SITE,
        "--questions",
        questions(home, Object.keys(SAID)),
        "--out",
        join(home, "ai.json"),
      ].concat(
        ["--engines", "perplexity", "--repeat", "1", "--brand", "Acme Widgets", "--yes"],
        ["--claims", "Founded in 2008|Widget service from £79|24/7 emergency call-out|Family run"],
      ),
      { env: envFor(home, srv, { PERPLEXITY_API_KEY: "pplx-key-0001" }) },
    );
    const out = output(home),
      e = out.engines.perplexity;
    assert.deepEqual(out.claims, ["Founded in 2008", "Widget service from £79", "24/7 emergency call-out"]);
    assert.equal(e.wrongFactAnswers, 2);
    assert.deepEqual(
      e.wrongFacts,
      [
        { claim: "Founded in 2008", said: "Acme Widgets was founded in 2010 [1].", question: "when was acme founded" },
        {
          claim: "Widget service from £79",
          said: "Acme Widgets charges £95 for a widget service.",
          question: "what does a service cost",
        },
      ],
      "a matching number in the sentence, a rival's sentence, or a price in another currency isn't flagged",
    );
    assert.match(r.stdout, /Possible wrong facts, in 2 of 4 answers/);
    assert.match(r.stdout, /“Acme Widgets was founded in 2010 \[1\]\.” Your confirmed claim: “Founded in 2008”\./);
    assert.match(r.stdout, /Skipped claim “Family run”: it has no number, price or year to compare/);
  } finally {
    await srv.close();
  }
});

test("without --yes it's a dry run: it shows each question, where it goes and how many requests, and sends nothing", async () => {
  const home = tmp(),
    srv = await fake({ "/pplx": PPLX, "/oai": OAI });
  try {
    const r = await ask(home, srv, { PERPLEXITY_API_KEY: "pplx-key-0001" });
    assert.equal(srv.hits.length, 0);
    assert.equal(existsSync(join(home, "ai.json")), false);
    assert.match(r.stdout, /dry run, nothing sent/);
    assert.match(r.stdout, /Perplexity: 6 requests to 127\.0\.0\.1/);
    assert.match(r.stdout, /perplexity\/sonar/);
    assert.match(r.stdout, /from PERPLEXITY_API_KEY/);
    assert.match(r.stdout, /OpenAI: no key set, so it's skipped[^\n]*connect-keys\.mjs guide openai/);
    assert.match(r.stdout, /6 requests in all/);
    assert.ok(r.stdout.includes(`1. ${Q1}`) && r.stdout.includes(`2. ${Q2}`), "every question, exactly as sent");
    assert.doesNotMatch(r.stdout, /# a comment/);
    assert.match(
      r.stdout,
      /Nothing about your site goes: not its address, its pages, the rivals' names, the brand names or the claims\. The answers are matched to them on this computer/,
    );
    assert.match(r.stdout, /--yes/);
    assert.doesNotMatch(r.stdout + r.stderr, /pplx-key-0001/);
    const both = await ask(home, srv, BOTH, ["--repeat", "2"]);
    assert.match(both.stdout, /Perplexity: 4 requests/);
    assert.match(both.stdout, /OpenAI: 4 requests to 127\.0\.0\.1[^\n]*chat-latest/);
    assert.match(both.stdout, /8 requests in all/);
    assert.equal(srv.hits.length, 0);
  } finally {
    await srv.close();
  }
});

test("a refused key, no credit or a rate limit: a plain message, the engine stops, the answers already collected are kept", async () => {
  const home = tmp(),
    srv = await fake({
      "/pplx": () => [401, { error: { message: "Invalid API key", type: "invalid_api_key", code: 401 } }],
      "/oai": (hit, n) =>
        n < 2
          ? oaiAnswer(["https://www.example.com/"])
          : [
              429,
              {
                error: {
                  message: "You have no credits.",
                  type: "insufficient_quota",
                  code: "credit_balance_exhausted",
                },
              },
            ],
    });
  try {
    await assert.rejects(ask(home, srv, BOTH, ["--yes"]), e => {
      assert.equal(e.code, 1);
      assert.match(e.stdout, /Perplexity didn't accept the key \(401\)[^\n]*node connect-keys\.mjs set perplexity/);
      assert.match(e.stdout, /OpenAI says the account can't pay for more requests[^\n]*credits/);
      assert.doesNotMatch(e.stdout + e.stderr, /pplx-key-0001|sk-key-0002/);
      return true;
    });
    assert.equal(srv.hits.filter(h => h.seg === "/pplx").length, 1, "a refused key stops that engine");
    assert.equal(srv.hits.filter(h => h.seg === "/oai").length, 3);
    const { engines, answers } = output(home);
    assert.deepEqual(
      [engines.perplexity.answers, engines.openai.answers, engines.openai.cited, answers.length],
      [0, 2, 2, 2],
    );
    assert.match(engines.perplexity.error, /didn't accept the key/);
    assert.match(engines.openai.error, /can't pay/);
  } finally {
    await srv.close();
  }

  const home2 = tmp(),
    srv2 = await fake({
      "/pplx": () => [402, { error: { message: "Payment required" } }],
      "/oai": () => [
        429,
        { error: { message: "Rate limit reached", type: "requests", code: "rate_limit_exceeded" } },
        { "retry-after": "20" },
      ],
    });
  try {
    await assert.rejects(
      ask(home2, srv2, BOTH, ["--yes"]),
      e =>
        e.code === 1 &&
        /Perplexity says the account has no API credits left \(402\)/.test(e.stdout) &&
        /OpenAI says too many requests \(429\)[^\n]*Wait 20 seconds/.test(e.stdout),
    );
  } finally {
    await srv2.close();
  }
});

test("checks its input: at most 20 questions, --repeat from 1 to 10, known engines, and a key to use", async () => {
  const home = tmp(),
    env = envFor(home, null, BOTH),
    base = ["--site", SITE, "--out", join(home, "ai.json")];
  const many = questions(
    home,
    Array.from({ length: 21 }, (_, i) => `question ${i}`),
  );
  await assert.rejects(
    node([ANSWERS, ...base, "--questions", many], { env }),
    e => e.code === 2 && /21 questions/.test(e.stderr) && /20/.test(e.stderr) && /our own/.test(e.stderr),
  );
  const two = questions(home);
  await assert.rejects(
    node([ANSWERS, ...base, "--questions", two, "--repeat", "0"], { env }),
    e => e.code === 2 && /--repeat/.test(e.stderr),
  );
  await assert.rejects(
    node([ANSWERS, ...base, "--questions", two, "--engines", "copilot"], { env }),
    e => e.code === 2 && /perplexity, openai or gemini/.test(e.stderr),
  );
  await assert.rejects(
    node([ANSWERS, ...base, "--questions", join(home, "none.txt")], { env }),
    e => e.code === 2 && /can't read/.test(e.stderr),
  );
  await assert.rejects(
    node([ANSWERS, ...base, "--questions", two, "--engines", "openai", "--yes"], {
      env: envFor(home, null, { PERPLEXITY_API_KEY: "pplx-key-0001" }),
    }),
    e => e.code === 2 && /guide openai/.test(e.stderr),
  );
});

test("connect-keys knows Perplexity and OpenAI: set, status and guide, and fetch's dry run doesn't list them", async () => {
  const home = tmp(),
    srv = await fake({ "/pplx": PPLX, "/oai": OAI }),
    env = envFor(home, srv);
  try {
    await node([KEYS, "set", "perplexity", "pplx-saved-abcd1234"], { env });
    await node([KEYS, "set", "openai", "sk-saved-wxyz9876"], { env });
    const s = (await node([KEYS, "status"], { env })).stdout;
    assert.match(s, /Perplexity: set \(…1234/);
    assert.match(s, /OpenAI: set \(…9876/);
    assert.doesNotMatch(s, /pplx-saved-abcd1234|sk-saved-wxyz9876/);
    const pg = (await node([KEYS, "guide", "perplexity"], { env })).stdout;
    for (const re of [
      /console\.perplexity\.ai/,
      /Generate API Key/,
      /credits/,
      /node connect-keys\.mjs set perplexity(?! <)/,
      /your own terminal/,
      /ai-answers\.mjs/,
    ])
      assert.match(pg, re);
    const og = (await node([KEYS, "guide", "openai"], { env })).stdout;
    for (const re of [
      /platform\.openai\.com\/api-keys/,
      /billing/,
      /node connect-keys\.mjs set openai(?! <)/,
      /ai-answers\.mjs/,
    ])
      assert.match(og, re);
    const f = await node([KEYS, "fetch", "--site", SITE, "--out", join(home, "k.json")], { env });
    assert.doesNotMatch(f.stdout, /Perplexity|OpenAI/, "fetch doesn't use them");
    await ask(home, srv, {}, ["--engines", "perplexity", "--repeat", "1", "--yes"]);
    assert.ok(srv.hits.length === 2 && srv.hits.every(h => h.headers.authorization === "Bearer pplx-saved-abcd1234"));
  } finally {
    await srv.close();
  }
});

// ---------- the report ----------
const ORIGIN = "https://site.example";
const renderReport = async data => {
  const dir = tmp();
  writeFileSync(join(dir, "a.json"), JSON.stringify(data));
  await node([join(SCRIPTS, "render-report.mjs"), join(dir, "a.json"), "--out", join(dir, "a.html")]);
  return { html: readFileSync(join(dir, "a.html"), "utf8"), md: readFileSync(join(dir, "a.md"), "utf8") };
};
const base = {
  site: { name: "Site", url: ORIGIN },
  run: { date: "2026-11-22" },
  findings: [],
  passed: [{ rule: "LINK-02", title: "No orphan pages", category: "Internal linking" }],
};
const panel = s =>
  s.match(/\n {4}<details class="fold how aianswers">[\s\S]*?<\/details>/)?.[0] ?? assert.fail("no panel");
const mdPart = s => s.match(/### AI answer check[\s\S]*?(?=\n#{2,3} |$)/)?.[0] ?? assert.fail("no Markdown section");
const aiAnswers = {
  source: "ai-answers",
  date: "2026-11-20",
  site: ORIGIN + "/",
  host: "site.example",
  rivals: ["rival.com", XSS],
  questions: [Q1, Q2, XSS],
  repeat: 3,
  answerPages: { [Q2]: "/blog/cost", [XSS]: null },
  engines: {
    perplexity: {
      name: "Perplexity",
      model: "perplexity/sonar",
      asked: 9,
      answers: 9,
      cited: 2,
      range: { low: 8, high: 50 },
      change: { since: "2026-11-01", questions: 5, before: 10, after: 30, low: -10, high: 40, verdict: "inconclusive" },
      rivals: { "rival.com": 5, [XSS]: 1 },
      named: 4,
      namedNotCited: 2,
      others: { "reddit.com": 4, [XSS]: 1 },
      pages: { "/pricing": 2, [`/${XSS}`]: 1 },
      neverCited: [Q2, XSS],
      wrongFactAnswers: 1,
      wrongFacts: [{ claim: "Founded in 2008", said: `Acme was founded in 2010 ${XSS}.`, question: Q1 }],
    },
    openai: {
      name: "OpenAI",
      model: "chat-latest",
      asked: 9,
      answers: 4,
      cited: 0,
      range: null,
      change: { since: "2026-11-01", questions: 3, verdict: "too few questions" },
      rivals: { "rival.com": 1, [XSS]: 0 },
      pages: {},
      neverCited: [Q1],
      searches: { [Q1]: ["widget repair near me", XSS] },
      readPages: { "/pricing": 3, "/faq": 1 },
      readNotCited: { "/pricing": 3 },
      neverRead: [Q2],
      error: `OpenAI didn't accept the key (401) ${XSS}`,
    },
  },
  answers: [],
  notes: [],
};

test("the report's AI answer check: counts with the sample and date, rivals, pages, never-cited questions, escaped, and the score doesn't change", async () => {
  const on = await renderReport({ ...base, aiAnswers }),
    off = await renderReport(base);
  const tabOf = (h, id) =>
    h.slice(h.indexOf(`id="p-${id}"`), h.indexOf('<section class="tp"', h.indexOf(`id="p-${id}"`)));
  assert.ok(tabOf(on.html, "search-ai").includes(panel(on.html)), "on the Search & AI tab");
  for (const t of ["overview", "findings", "limits"])
    assert.equal(
      tabOf(on.html, t),
      tabOf(off.html, t),
      `only the panel changes: information only, never a finding or the score (${t})`,
    );
  const html = panel(on.html),
    md = mdPart(on.md);
  assert.match(html, /<summary><span>AI answer check<\/span>/);
  assert.doesNotMatch(html, /<img src=x/, "escaped");
  assert.doesNotMatch(
    md.replace(/`[^`\n]*`/g, ""),
    /(^|[^\\])<img src=x/m,
    "escaped (a Markdown code span shows it as text)",
  );
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"));
  for (const s of [html.replaceAll("&#39;", "'"), md.replace(/\\/g, "")]) {
    assert.match(
      s,
      /Perplexity[^\n]*cited in 2 of 9 answers \(a sample: 3 questions, asked 3 times each, on 2026-11-20\)/,
    );
    assert.match(s, /on 2026-11-20\)\. Likely range: 8% to 50% of answers cite your site\./);
    assert.match(
      s,
      /Since the last run on 2026-11-01 \(the 5 questions both runs asked\): inconclusive, from 10% to 30% of answers citing your site \(likely range of the change −10 to \+40 points, which includes no change\)\./,
    );
    assert.match(s, /OpenAI[^\n]*cited in 0 of 4 answers[^\n]*Too few questions for a likely range \(fewer than 5/);
    assert.match(s, /Since the last run on 2026-11-01: too few questions to compare \(3 asked in both runs/);
    assert.match(s, /Wilson interval/);
    assert.match(s, /rival\.com[^\n]*5 of 9/);
    assert.match(s, /Your brand is named in 4 of 9 answers; 2 of them don't cite your site\./);
    assert.match(s, /Other sites cited most[^]*reddit\.com[^\n]*4 of 9/);
    assert.match(s, /\/pricing/);
    assert.match(s, new RegExp(Q2));
    assert.match(s, new RegExp(`${Q2}[^]{0,60}the page with its words: [^]{0,20}/blog/cost`));
    assert.match(s, /no crawled page has its words/);
    assert.match(s, /Possible wrong facts, in 1 of 9 answers \(plain matching against your confirmed claims/);
    assert.match(s, /Acme was founded in 2010[^]{0,80}your confirmed claim: Founded in 2008/);
    assert.match(s, /Your pages it read:[^]*\/pricing[^]{0,20}read in 3 answers/);
    assert.match(s, /Your pages it read but didn't cite:[^]*\/pricing[^]{0,20}read but not cited in 3 answers/);
    assert.match(s, new RegExp(`Questions whose answers never read a page of your site:[^]*${Q2}`));
    assert.match(s, new RegExp(`Searches it ran, per question:[^]*${Q1}[^]{0,30}“widget repair near me”`));
    assert.match(s, /Perplexity doesn't say which pages it read/);
    assert.match(s, /stopped/);
    assert.match(s, /ChatGPT, Perplexity or Gemini apps/);
    assert.match(s, /day to day/);
    assert.match(s, /not a ranking/);
    assert.match(s, /[Ii]nformation only/);
  }
  assert.doesNotMatch(html + md, /\/100|position|sentiment/i);
  const none = await renderReport({ ...base, aiAnswers: { engines: {} } });
  assert.doesNotMatch(none.html, /aianswers/, "nothing to show: no panel");
});

test("Gemini answers with Google Search grounding: its searches, and its sources counted by domain", async () => {
  const home = tmp(),
    srv = await fake({
      "/gem": ({ body }) => [
        200,
        {
          modelVersion: "gemini-flash-latest",
          candidates: [
            {
              content: {
                parts: [{ text: body.contents[0].parts[0].text === Q1 ? "Try Example Widgets." : "Ask around." }],
              },
              groundingMetadata: {
                webSearchQueries: body.contents[0].parts[0].text === Q1 ? ["widget repair near me"] : ["widget cost"],
                groundingChunks:
                  body.contents[0].parts[0].text === Q1
                    ? [
                        {
                          web: {
                            uri: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/AbC1",
                            title: "example.com",
                          },
                        },
                        {
                          web: {
                            uri: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/AbC2",
                            title: "rival.com",
                          },
                        },
                        {
                          web: {
                            uri: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/AbC3",
                            title: "A page title, not a domain",
                          },
                        },
                      ]
                    : [],
              },
            },
          ],
        },
      ],
    });
  try {
    await ask(home, srv, { GEMINI_API_KEY: "gem-key-0003" }, ["--engines", "gemini", "--repeat", "1", "--yes"]);
    const hit = srv.hits.find(h => h.seg === "/gem");
    assert.equal(hit.headers["x-goog-api-key"], "gem-key-0003");
    assert.equal(hit.headers.authorization, undefined, "the key goes in Google's own header only");
    assert.deepEqual(hit.body.tools, [{ google_search: {} }]);
    const a = output(home).answers.filter(x => x.engine === "gemini");
    assert.equal(a.length, 2);
    assert.deepEqual(a[0].cited, ["https://example.com/", "https://rival.com/"]);
    assert.deepEqual(a[0].searches, ["widget repair near me"]);
    assert.equal(a[0].text, "Try Example Widgets.");
    assert.equal(a[0].model, "gemini-flash-latest");
  } finally {
    await srv.close();
  }
});
