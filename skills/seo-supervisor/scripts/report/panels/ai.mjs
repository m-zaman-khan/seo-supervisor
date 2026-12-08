// @ts-check
// The AI panels on the Search & AI tab: agent support, AI crawler access and the AI answer check.
import { esc, noteMd, notePath, num, obj, plural, isCount } from "../format.mjs";

export function aiPanels({ raw, lighthouse }) {
  // AI agents (WebMCP tools, UCP, agent files), from the crawler.
  const AGENT_FILE = {
    "/.well-known/api-catalog": "API catalog (RFC 9727)",
    "/.well-known/agent-card.json": "A2A agent card",
    "/.well-known/oauth-protected-resource": "OAuth protected resource (RFC 9728)",
    "/.well-known/oauth-authorization-server": "OAuth authorization server (RFC 8414)",
  };
  const agentRows = (() => {
    const a = obj(raw.agents),
      strs = x => (Array.isArray(x) ? x.filter(s => typeof s === "string" && s) : []);
    if (!a) return [];
    return [
      ...(Array.isArray(a.pages) ? a.pages.filter(p => obj(p) && strs(p.tools).length) : []).map(p => [
        notePath(p.url),
        `WebMCP tools: ${strs(p.tools).join(", ")}`,
      ]),
      typeof a.ucp === "string" && a.ucp && ["/.well-known/ucp", `UCP shop profile, version ${a.ucp}`],
      ...strs(a.wellKnown).map(f => [f, AGENT_FILE[f] || "agent file"]),
    ].filter(Boolean);
  })();
  const AGENTS_INTRO =
    "What the site offers AI agents, listed for information: none of it is a finding or changes the score. WebMCP is a Chrome experiment that lets a page offer tools to AI agents, and its API is still changing; only inline scripts and forms were read. UCP is the open standard behind checkout in Google's AI Mode and Gemini.";
  const agents = () =>
    agentRows.length && {
      cls: "agents",
      title: "AI agents",
      count: num(agentRows.length),
      blocks: [{ p: AGENTS_INTRO }, { rows: agentRows.map(([where, what]) => [{ code: where }, what]) }],
    };

  const AI_KIND = { search: "AI search", training: "Training", user: "Fetches for a user", other: "Other" };
  const AI_STATUS = {
    allowed: "Allowed",
    blocked: "Blocked",
    "blocked-by-star": "Blocked by `User-agent: *`",
    "blocked-by-googlebot": "Blocked by the Googlebot group (Apple follows it when Applebot isn't named)",
  };
  // The shared AI-training opt-out; an unknown value shows nothing.
  const TRAINING = {
    "not-set": "not in robots.txt. A `User-agent: *` group doesn't cover it",
    blocked: "set: it refuses AI training for the whole site",
    partly: "set for some paths only",
    allowed: "set, and it allows AI training",
  };
  // Only sites that allow Google-Extended can be cited through grounding in Gemini Apps.
  // https://developers.google.com/search/blog/2026/10/ai-training-control
  const GEMINI_LINE =
    " robots.txt has no `User-agent: Google-Extended` group, so once Google reads the shared opt-out it counts as a Google-Extended disallow. Google says only sites that allow Google-Extended can be cited in Gemini Apps' answers, so the site would drop out of them. To stay in, add a `User-agent: Google-Extended` group with `Allow: /`.";
  const trainingLine = () =>
    Object.hasOwn(TRAINING, raw.trainingOptOut)
      ? `Shared AI-training opt-out (\`User-agent: __usage_ai-training\`, an IETF draft): ${TRAINING[raw.trainingOptOut]}. Anthropic honours it since 30 Oct 2026, and Bing from 1 Feb 2027; Google plans to in 2027.${raw.trainingOptOut === "blocked" && raw.googleExtendedGroup === false ? GEMINI_LINE : ""}`
      : "";
  const aiBots = (Array.isArray(raw.aiBots) ? raw.aiBots : []).filter(
    b => obj(b) && typeof b.bot === "string" && Object.hasOwn(AI_STATUS, b.robots),
  );
  const noLandmarks = (l =>
    l && [l.checked, l.count].every(isCount) && Array.isArray(l.pages)
      ? { ...l, pages: l.pages.filter(p => obj(p) && typeof p.url === "string" && Array.isArray(p.missing)) }
      : null)(obj(raw.landmarks));
  const agentic = lighthouse
    .filter(x => obj(x.agentic) && [x.agentic.passed, x.agentic.total].every(isCount))
    .map(x => ({
      path: notePath(x.url),
      passed: x.agentic.passed,
      total: x.agentic.total,
      failed: (Array.isArray(x.agentic.failed) ? x.agentic.failed : []).filter(
        f => obj(f) && typeof f.title === "string",
      ),
    }));
  const AI_INTRO =
    "Information only: none of this changes the score. The table shows whether robots.txt lets each AI crawler in, by its own group or, when it has none, by the User-agent: * group. Fetchers for a user get a page a person asked for, and some vendors say robots.txt may not apply to them.";
  const AGENTIC_INTRO =
    "Lighthouse's Agentic browsing checks (experimental; Lighthouse 13.3 or later with Chrome 150 or later): whether AI agents can read and use the page. There's no 0–100 score, only the checks passed.";
  const aiBotStatus = b => AI_STATUS[b.robots] + (b.mayIgnore ? " (may ignore robots.txt)" : "");
  // What each crawler got when --ai-bot-probe asked as it: "page", or what it got instead. Only the bots asked.
  const probe = obj(raw.aiProbe) ? raw.aiProbe : null;
  const PROBE_NOTE =
    " The firewall test column is what each crawler got when the crawl asked a few pages as it, from this computer's address, beside a visitor: a firewall that checks the vendors' addresses is right to refuse that test.";
  const probed = b => {
    const v = probe?.[b.bot];
    if (typeof v !== "string") return "Not tested";
    if (v === "page") return "Got the page";
    return /^\d+$/.test(v) ? `Refused (${v})` : v[0].toUpperCase() + v.slice(1);
  };
  const landmarkLine = () =>
    `${num(noLandmarks.count)} of ${num(noLandmarks.checked)} pages lack one or more landmarks (main, nav, header, footer), which screen readers and AI agents use to find their way around a page (AI-05).`;
  const agenticRow = a =>
    `${num(a.passed)} of ${num(a.total)} checks passed${a.failed.length ? `; failing: ${a.failed.map(f => f.title).join("; ")}` : ""}`;
  const aiCrawlersOn = () => aiBots.length || noLandmarks || agentic.length || trainingLine() || aiExtrasOn();
  // Local sentences with `code` in them are { inl }. AI_INTRO's "User-agent: *" and the bot names go into the Markdown
  // with the * unescaped, as it can't start emphasis there.
  const aiCrawlers = () =>
    aiCrawlersOn() && {
      cls: "aibots",
      title: "AI crawlers and agents",
      count: aiBots.length ? plural(aiBots.length, "crawler") : "",
      blocks: [
        aiBots.length && {
          p: { html: esc(AI_INTRO + (probe ? PROBE_NOTE : "")), md: AI_INTRO + (probe ? PROBE_NOTE : "") },
        },
        aiBots.length && {
          head: ["Crawler", "Vendor", "Kind", "robots.txt", ...(probe ? ["Firewall test"] : [])],
          align: ["---", "---", "---", "---", ...(probe ? ["---"] : [])],
          rows: aiBots.map(b => [
            { html: `<code>${esc(b.bot)}</code>`, md: noteMd(b.bot) },
            b.vendor,
            AI_KIND[b.kind] || b.kind,
            { inl: aiBotStatus(b) },
            ...(probe ? [probed(b)] : []),
          ]),
        },
        trainingLine() && { p: { inl: trainingLine() } },
        aiBots.length && { p: { inl: BRAVE_LINE } },
        botSync && { p: { inl: SYNC_LINE } },
        contentUsage.length && { p: USAGE_INTRO },
        {
          rows: contentUsage.map(u => [
            typeof u.agents === "string"
              ? { code: `User-agent: ${u.agents}` }
              : "No group (above the first User-agent line)",
            { code: `Content-Usage: ${u.rule}` },
            ": ",
          ]),
        },
        paidPages.length && { p: PAID_INTRO },
        { rows: paidPages.map(p => [{ code: notePath(p.url) }, paidRow(p)]) },
        userRefused.length && { p: USER_INTRO },
        { rows: userRefused.map(p => [{ code: notePath(p.url) }, p.detail]) },
        noLandmarks && { p: landmarkLine() },
        noLandmarks && { rows: noLandmarks.pages.map(p => [{ code: notePath(p.url) }, `no ${p.missing.join(", ")}`]) },
        agentic.length && { p: AGENTIC_INTRO },
        { rows: agentic.map(a => [{ code: a.path }, agenticRow(a)]) },
      ],
    };
  // Shown inside the "AI crawlers and agents" panel. Brave falls back to Googlebot's rules, and aiBotPaid lists pages
  // that answered the AI probe with a 402, as Cloudflare's pay per crawl does. Crawled text is escaped.
  // https://search.brave.com/help/brave-search-crawler
  const contentUsage = (Array.isArray(raw.contentUsage) ? raw.contentUsage : [])
    .filter(u => obj(u) && typeof u.rule === "string")
    .slice(0, 20);
  const paidPages = (Array.isArray(raw.aiBotPaid) ? raw.aiBotPaid : [])
    .filter(p => obj(p) && typeof p.url === "string" && typeof p.bot === "string")
    .slice(0, 20);
  const userRefused = (Array.isArray(raw.aiUserRefused) ? raw.aiUserRefused : [])
    .filter(p => obj(p) && typeof p.url === "string" && typeof p.detail === "string")
    .slice(0, 20);
  const botSync = raw.botPreferenceSync === true;
  const BRAVE_LINE =
    "Brave Search's crawler has no user agent of its own, so robots.txt can't name it, and it won't crawl a page Googlebot can't. Brave says robots.txt doesn't keep a page out of its results: a `noindex` robots meta tag does, once Brave fetches the page again, which search.brave.com/submit-url asks it to do.";
  // Cloudflare marks its block either way.
  // https://developers.cloudflare.com/bots/additional-configurations/managed-robots-txt/
  // https://blog.cloudflare.com/bot-preference-sync/
  // https://blog.cloudflare.com/accountable-mixed-use-ai-crawlers/
  const SYNC_LINE =
    "This robots.txt has a block that Cloudflare adds, marked `# BEGIN Cloudflare Managed content` or `# BEGIN Cloudflare Bot Preference Sync`. Cloudflare's managed robots.txt and its Bot Preference Sync (announced 21 Aug 2026) write the AI crawler choices made in Cloudflare's dashboard into the live robots.txt, in front of the site's own lines. So the robots.txt the site serves can differ from the one in the code: change those crawlers in Cloudflare's dashboard, as editing the file in the code won't change that block. In Cloudflare's AI Crawl Control, choosing Block for Training also stops Googlebot, Bingbot and Applebot, search included (since 15 Sep 2026); Disallow AI Training lets them in for search and states a no-training preference in robots.txt instead.";
  const USAGE_INTRO =
    "Content-Usage lines in robots.txt, shown as written. They come from the IETF's AI preferences drafts (August and September 2026), which aren't final, so the crawl doesn't judge them.";
  const PAID_INTRO =
    "Asked as an AI search crawler, these pages answered 402 Payment Required: the site asks crawlers to pay for the page. Cloudflare's pay per crawl answers this way, with the price in a crawler-price header. That's paid access, not a refusal, so it isn't a finding.";
  // https://developers.openai.com/api/docs/bots
  const USER_INTRO =
    "Asked as ChatGPT-User or Claude-User, which fetch a page when a person asks ChatGPT or Claude about it, these pages answered with an error, a bot challenge or a block page, while a visitor got the page. So a person who asks about the page may get an answer without it. OpenAI says robots.txt rules may not apply to ChatGPT-User, as a person asked for the page, so a firewall like this is what keeps it out. A firewall that checks the vendors' IP addresses is right to refuse this test. Information only, so it isn't a finding: decide whether these fetchers should get in.";
  const paidRow = p => `${p.bot}${typeof p.price === "string" ? ` · crawler-price: ${p.price}` : ""}`;
  const aiExtrasOn = () => contentUsage.length || paidPages.length || userRefused.length || botSync;
  // aiAnswers comes from ai-answers.json: per engine, how many sampled answers cited the site and each rival. It's a
  // count from a small sample, so never a score or a finding. Questions, rivals, pages and errors are user or provider
  // text, so they're escaped.
  const answers = (a => {
    const cnt = x => (Number.isInteger(x) && x >= 0 ? x : null),
      strs = x => (Array.isArray(x) ? x.filter(s => typeof s === "string") : []);
    const counts = m => Object.entries(obj(m) || {}).filter(([, v]) => cnt(v) !== null);
    const pct = x => Number.isInteger(x) && Math.abs(x) <= 100,
      day = d => /^\d{4}-\d{2}-\d{2}$/.test(d);
    // A null range means too few questions; undefined, a file without ranges, which says nothing.
    const rangeOf = r => (r === null ? null : obj(r) && pct(r.low) && pct(r.high) ? r : undefined);
    const changeOf = c =>
      obj(c) &&
      day(c.since) &&
      cnt(c.questions) !== null &&
      (c.verdict === "too few questions" ||
        (["likely up", "likely down", "inconclusive"].includes(c.verdict) &&
          [c.before, c.after, c.low, c.high].every(pct)))
        ? c
        : null;
    const engines = Object.values(obj(a?.engines) || {})
      .map(obj)
      .filter(
        e =>
          e &&
          typeof e.name === "string" &&
          cnt(e.answers) !== null &&
          cnt(e.cited) !== null &&
          (e.answers > 0 || typeof e.error === "string"),
      );
    return engines.length
      ? {
          date: day(a.date) ? a.date : "an unknown date",
          questions: strs(a.questions).length,
          repeat: cnt(a.repeat) || 1,
          pageFor: new Map(
            Object.entries(obj(a.answerPages) || {}).filter(([, p]) => p === null || typeof p === "string"),
          ),
          engines: engines.map(e => ({
            ...e,
            range: rangeOf(e.range),
            change: changeOf(e.change),
            rivals: counts(e.rivals),
            named: cnt(e.named),
            namedNotCited: cnt(e.namedNotCited),
            others: counts(e.others),
            pages: counts(e.pages),
            never: strs(e.neverCited),
            searches: Object.entries(obj(e.searches) || {})
              .map(([q, s]) => [q, strs(s)])
              .filter(([, s]) => s.length),
            readPages: counts(e.readPages),
            readNotCited: counts(e.readNotCited),
            neverRead: strs(e.neverRead),
            wrongFactAnswers: cnt(e.wrongFactAnswers),
            wrongFacts: (Array.isArray(e.wrongFacts) ? e.wrongFacts : []).filter(
              f => obj(f) && typeof f.said === "string" && typeof f.claim === "string",
            ),
          })),
        }
      : null;
  })(obj(raw.aiAnswers));
  const ANSWERS_INTRO =
    "Whether AI answer engines cited your site when they answered the questions you chose, asked through each provider's API with your own keys. These answers can differ from what people see in the ChatGPT, Perplexity or Gemini apps, which add personal settings and location, and answers change from day to day. So this is a sample to compare over time, not a ranking. Information only: it doesn't change the score.";
  const engineName = e => `${e.name}${typeof e.model === "string" ? ` (${e.model})` : ""}`;
  const rangeLine = e =>
    e.range
      ? ` Likely range: ${e.range.low}% to ${e.range.high}% of answers cite your site.`
      : e.range === null && e.answers
        ? " Too few questions for a likely range (fewer than 5, our own cut-off)."
        : "";
  const answersHead = e =>
    `your site was cited in ${e.cited} of ${plural(e.answers, "answer")} (a sample: ${plural(answers.questions, "question")}, asked ${answers.repeat === 1 ? "once" : `${answers.repeat} times`} each, on ${answers.date}).${rangeLine(e)}`;
  const signed = n => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
  const changeLine = ({ change: c }) =>
    !c
      ? ""
      : c.verdict === "too few questions"
        ? `Since the last run on ${c.since}: too few questions to compare (${c.questions} asked in both runs; it needs at least 5, our own cut-off).`
        : `Since the last run on ${c.since} (the ${plural(c.questions, "question")} both runs asked): ${c.verdict}, from ${c.before}% to ${c.after}% of answers citing your site (likely range of the change ${signed(c.low)} to ${signed(c.high)} points${c.verdict === "inconclusive" ? ", which includes no change" : ""}).`;
  const RANGE_METHOD =
    "The likely range is a 90% range. For one run it's a Wilson interval, which holds up for small samples. For the change since the last run, the questions both runs asked, and each one's answers, are resampled with a fixed seed. With fewer than 5 questions there's no range. These are our own rules.";
  const READ_LINE =
    "Pages read are the pages OpenAI's web searches looked at or opened for an answer. A page it read but didn't cite was found, but the answer didn't use it: make that page answer the question plainly near the top. Perplexity doesn't say which pages it read, only the ones it cites.";
  const answersStop = e =>
    typeof e.error === "string" ? `${e.name} stopped after ${plural(e.answers, "answer")}: ${e.error}` : "";
  const citedIn = n => `cited in ${plural(n, "answer")}`;
  const namedLine = e =>
    e.named !== null && e.namedNotCited !== null
      ? `Your brand is named in ${e.named} of ${plural(e.answers, "answer")}${e.named ? `; ${e.namedNotCited} of them ${e.namedNotCited === 1 ? "doesn't" : "don't"} cite your site` : ""}.`
      : "";
  // With --crawl, the crawled page that has the question's words, or none.
  const neverRow = q =>
    !answers.pageFor.has(q)
      ? [q]
      : [
          q,
          answers.pageFor.get(q)
            ? ["the page with its words: ", { code: answers.pageFor.get(q) }]
            : "no crawled page has its words",
          " · ",
        ];
  const answersLists = e =>
    [
      ["Rivals", e.rivals.map(([d, n]) => [d, `cited in ${n} of ${plural(e.answers, "answer")}`])],
      ["Other sites cited most", e.others.map(([d, n]) => [d, `cited in ${n} of ${plural(e.answers, "answer")}`])],
      ["Your pages cited", e.pages.map(([p, n]) => [{ code: p }, citedIn(n)])],
      ["Your pages it read", e.readPages.map(([p, n]) => [{ code: p }, `read in ${plural(n, "answer")}`])],
      [
        "Your pages it read but didn't cite",
        e.readNotCited.map(([p, n]) => [{ code: p }, `read but not cited in ${plural(n, "answer")}`]),
      ],
      ["Questions whose answers never cited your site", e.never.map(neverRow)],
      ["Questions whose answers never read a page of your site", e.neverRead.map(q => [q])],
      ["Searches it ran, per question", e.searches.map(([q, s]) => [q, s.map(x => `“${x}”`).join(", "), ": "])],
      [
        `Possible wrong facts, in ${e.wrongFactAnswers ?? "some"} of ${plural(e.answers, "answer")} (plain matching against your confirmed claims, so check each one)`,
        e.wrongFacts.map(f => [f.said, `your confirmed claim: ${f.claim}`, " · "]),
      ],
    ].filter(([, rows]) => rows.length);
  // Per engine: one line on the page; in the Markdown, a ### heading with the line and why it stopped.
  const engineHead = e => ({
    html: `<p><b>${esc(engineName(e))}</b>: ${esc(answersHead(e))}${answersStop(e) ? ` ${esc(answersStop(e))}` : ""}</p>`,
    md: [
      `### ${noteMd(e.name)}`,
      "",
      noteMd(`${engineName(e)}: ${answersHead(e)}`),
      "",
      ...(answersStop(e) ? [noteMd(answersStop(e)), ""] : []),
    ],
  });
  const aiAnswers = () =>
    answers && {
      cls: "aianswers",
      title: "AI answer check",
      blocks: [
        { p: ANSWERS_INTRO },
        ...answers.engines.flatMap(e => [
          engineHead(e),
          changeLine(e) && { p: changeLine(e) },
          namedLine(e) && { p: namedLine(e) },
          ...answersLists(e).flatMap(([t, rows]) => [{ p: `${t}:` }, { rows }]),
        ]),
        answers.engines.some(e => e.readPages.length || e.neverRead.length) && { p: READ_LINE },
        answers.engines.some(e => e.range || e.change) && { p: RANGE_METHOD },
      ],
    };
  return { agents, aiCrawlers, aiAnswers };
}
