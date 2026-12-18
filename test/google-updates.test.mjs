import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  FEED,
  announcedUpdates,
  rankingUpdates,
  updateImpact,
  updatesIn,
} from "../skills/seo-supervisor/scripts/google-updates.mjs";
import { SKILL, SCRIPTS, node, tmp } from "./helpers.mjs";

const SCRIPT = join(SCRIPTS, "google-updates.mjs");
// Entries shaped like the Search Status feed, which uses the Google Cloud status format.
// https://status.search.google.com/incidents.json
const incident = (id, name, begin, end, service = "Ranking") => ({
  id,
  begin,
  ...(end ? { end } : {}),
  external_desc: name,
  service_name: service,
  affected_products: [{ title: service, id: "p" }],
  uri: `incidents/${id}`,
  status_impact: "SERVICE_INFORMATION",
});
const INCIDENTS = [
  incident("rev-apr", "April 2026 reviews update", "2026-04-20T16:00:00+00:00"),
  incident(
    "serving",
    "Serving was experiencing an issue",
    "2026-03-10T03:55:00+00:00",
    "2026-03-10T04:10:00+00:00",
    "Serving",
  ),
  incident("core-mar", "March 2026 core update", "2026-03-05T09:00:00+00:00", "2026-03-19T13:00:00+00:00"),
  incident("spam-feb", "February 2026 spam update", "2026-02-24T19:00:00+00:00", "2026-02-26T14:30:00+00:00"),
  incident("discover", "February 2026 Discover update", "2026-02-05T17:00:00+00:00", "2026-03-02T10:00:00+00:00"),
];
const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

// A stand-in for Google's feed that records every request.
async function fakeFeed(body = INCIDENTS, status = 200) {
  const hits = [];
  const server = createServer((req, res) => {
    hits.push({ method: req.method, url: req.url });
    res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
  });
  await new Promise(ok => server.listen(0, "127.0.0.1", ok));
  return {
    endpoint: `http://127.0.0.1:${server.address().port}/incidents.json`,
    hits,
    close: () => new Promise(ok => server.close(ok)),
  };
}
const run = (args, env = {}) =>
  node([SCRIPT, ...args], { env: { ...process.env, GOOGLE_STATUS_ENDPOINT: "", ...env } });

test("ranking updates whose rollout overlaps the window, oldest first, with Google's own names", () => {
  const u = rankingUpdates(INCIDENTS, { from: "2026-03-02", to: "2026-03-31" });
  assert.deepEqual(
    u,
    [
      {
        name: "February 2026 Discover update",
        start: "2026-02-05",
        end: "2026-03-02",
        url: "https://status.search.google.com/incidents/discover",
      },
      {
        name: "March 2026 core update",
        start: "2026-03-05",
        end: "2026-03-19",
        url: "https://status.search.google.com/incidents/core-mar",
      },
    ],
    "an update ending on the first day counts; one that ended before, a later one and a Serving incident don't",
  );
  assert.deepEqual(
    rankingUpdates(INCIDENTS, { from: "2026-11-01", to: "2026-11-19" }).map(x => [x.name, x.end]),
    [["April 2026 reviews update", null]],
    "no end yet: still rolling out",
  );
  assert.equal(FEED, "https://status.search.google.com/incidents.json");
});

// As Google writes them: a preannounced update keeps the day it was announced as its begin, and says later when it
// was released. https://status.search.google.com/incidents.json
const said = (when, text) => ({ when, created: when, text, status: "SERVICE_INFORMATION" });
const PRE = [
  {
    ...incident("core-dec", "December 2026 core update", "2026-11-24T08:00:00+00:00", "2026-12-18T10:09:00+00:00"),
    updates: [
      said("2026-12-18T10:09:53+00:00", "The rollout was complete as of December 18, 2026."),
      said(
        "2026-12-16T16:35:47+00:00",
        "Released the December 2026 core update on December 2, 2026. This core update applies",
      ),
      said(
        "2026-11-24T15:03:11+00:00",
        "Preannounced the December 2026 core update, which focuses on multiple improvements",
      ),
    ],
  },
  {
    ...incident("core-jan", "January 2027 core update", "2026-12-16T18:00:00+00:00"),
    updates: [
      said(
        "2026-12-16T22:51:05+00:00",
        "Preannounced the January 2027 core update, which focuses on freshness. This update is scheduled to be released in January 2027.",
      ),
    ],
  },
  {
    ...incident("core-feb", "February 2027 core update", "2027-01-20T18:00:00+00:00"),
    updates: [
      said("2027-01-28T09:00:00+00:00", "Released the February 2027 core update. The rollout may take up to 2 weeks."),
      said("2027-01-20T18:00:00+00:00", "Preannounced the February 2027 core update."),
    ],
  },
  {
    ...incident("spam-dec", "December 2026 spam update", "2026-12-08T08:29:00+00:00", "2026-12-09T12:45:00+00:00"),
    updates: [said("2026-12-08T08:29:00+00:00", "Released the December 2026 spam update, which applies globally.")],
  },
];

test("a preannounced update starts when Google released it, and one not released yet isn't rolling out", () => {
  assert.deepEqual(
    rankingUpdates(PRE, { from: "2026-11-20", to: "2027-02-28" }).map(u => [u.name, u.start, u.end]),
    [
      ["December 2026 core update", "2026-12-02", "2026-12-18"],
      ["December 2026 spam update", "2026-12-08", "2026-12-09"],
      ["February 2027 core update", "2027-01-28", null],
    ],
    "the day in Google's words wins, else the day it said so; never the day it was announced",
  );
  assert.deepEqual(rankingUpdates(PRE, { from: "2026-11-24", to: "2026-12-01" }), [], "announced isn't rolling out");
  assert.deepEqual(announcedUpdates(PRE), [
    {
      name: "January 2027 core update",
      announced: "2026-12-16",
      said: "This update is scheduled to be released in January 2027.",
      url: "https://status.search.google.com/incidents/core-jan",
    },
  ]);
});

test("odd entries in the feed are skipped, not a crash", () => {
  const odd = [
    { id: "x", begin: "2026-03-05T09:00:00+00:00", external_desc: "Odd", affected_products: "Ranking" },
    null,
    7,
    incident("core-mar", "March 2026 core update", "2026-03-05T09:00:00+00:00", "2026-03-19T13:00:00+00:00"),
  ];
  assert.deepEqual(
    rankingUpdates(odd, { from: "2026-03-01", to: "2026-03-31" }).map(u => u.name),
    ["March 2026 core update"],
  );
});

test("a feed with incidents but none marked Ranking stops instead of reporting that none were announced", async () => {
  const feed = await fakeFeed([
    incident(
      "serving",
      "Serving was experiencing an issue",
      "2026-03-10T03:55:00+00:00",
      "2026-03-10T04:10:00+00:00",
      "Serving",
    ),
    {
      ...incident("core-mar", "March 2026 core update", "2026-03-05T09:00:00+00:00"),
      service_name: "Rankings",
      affected_products: [{ title: "Rankings" }],
    },
  ]);
  const out = join(tmp(), "google-updates.json");
  try {
    await assert.rejects(
      run(["--from", "2026-03-01", "--to", "2026-03-31", "--endpoint", feed.endpoint, "--out", out, "--yes"]),
      e => e.code === 1 && /format may have changed/.test(e.stderr),
    );
    assert.ok(!existsSync(out), "nothing written, so the report can't claim there were none");
  } finally {
    await feed.close();
  }
});

test("without --yes it's a dry run: nothing fetched, nothing written", async () => {
  const feed = await fakeFeed(),
    out = join(tmp(), "google-updates.json");
  try {
    const { stdout } = await run([
      "--from",
      "2026-03-01",
      "--to",
      "2026-03-31",
      "--endpoint",
      feed.endpoint,
      "--out",
      out,
    ]);
    assert.equal(feed.hits.length, 0);
    assert.ok(!existsSync(out));
    assert.match(stdout, /dry run/);
    assert.ok(
      stdout.includes(feed.endpoint) &&
        /2026-03-01 to 2026-03-31/.test(stdout) &&
        /nothing about your site/.test(stdout),
      stdout,
    );
  } finally {
    await feed.close();
  }
});

test("with --yes it reads the feed once with a plain GET and writes the updates in the window", async () => {
  const feed = await fakeFeed(),
    out = join(tmp(), "google-updates.json");
  try {
    const { stdout } = await run([
      "--from",
      "2026-03-01",
      "--to",
      "2026-03-31",
      "--endpoint",
      feed.endpoint,
      "--out",
      out,
      "--yes",
    ]);
    assert.deepEqual(feed.hits, [{ method: "GET", url: "/incidents.json" }]);
    const base = feed.endpoint.replace("incidents.json", "incidents/");
    assert.deepEqual(JSON.parse(readFileSync(out, "utf8")), {
      googleUpdates: {
        from: "2026-03-01",
        to: "2026-03-31",
        updates: [
          { name: "February 2026 Discover update", start: "2026-02-05", end: "2026-03-02", url: base + "discover" },
          { name: "March 2026 core update", start: "2026-03-05", end: "2026-03-19", url: base + "core-mar" },
        ],
      },
    });
    assert.match(stdout, /2 Google ranking updates/);
  } finally {
    await feed.close();
  }
});

test("--since takes a date or a crawl's timestamp and runs to today; the endpoint can come from GOOGLE_STATUS_ENDPOINT", async () => {
  const feed = await fakeFeed(),
    out = join(tmp(), "g.json");
  try {
    await run(["--since", "2026-04-01T08:30:00.000Z", "--out", out, "--yes"], {
      GOOGLE_STATUS_ENDPOINT: feed.endpoint,
    });
    const g = JSON.parse(readFileSync(out, "utf8")).googleUpdates;
    assert.equal(g.from, "2026-04-01");
    assert.equal(g.to, today());
    assert.deepEqual(
      g.updates.map(u => [u.name, u.end]),
      [["April 2026 reviews update", null]],
    );
  } finally {
    await feed.close();
  }
});

test("the default window is the last 90 days, and one reaching past the feed's 12 months says so", async () => {
  const feed = await fakeFeed([]),
    out = join(tmp(), "g.json");
  try {
    await run(["--endpoint", feed.endpoint, "--out", out, "--yes"]);
    assert.deepEqual(JSON.parse(readFileSync(out, "utf8")), {
      googleUpdates: { from: daysAgo(90), to: today(), updates: [] },
    });
    await run(["--since", daysAgo(400), "--endpoint", feed.endpoint, "--out", out, "--yes"]);
    const g = JSON.parse(readFileSync(out, "utf8")).googleUpdates;
    assert.match(g.note, /last 12 months.*aren't listed/);
    // Only the period the feed holds.
    assert.equal(g.from, daysAgo(365));
    assert.equal(updatesIn(g, daysAgo(400), daysAgo(380)).covered, false);
  } finally {
    await feed.close();
  }
});

test("a bad date stops with usage, a failing feed writes nothing", async () => {
  await assert.rejects(run(["--from", "2026-02-30", "--yes"]), e => e.code === 2 && /YYYY-MM-DD/.test(e.stderr));
  await assert.rejects(
    run(["--from", "2026-03-31", "--to", "2026-03-01", "--yes"]),
    e => e.code === 2 && /before/.test(e.stderr),
  );
  const feed = await fakeFeed({ error: "down" }, 503),
    out = join(tmp(), "g.json");
  try {
    await assert.rejects(
      run(["--endpoint", feed.endpoint, "--out", out, "--yes"]),
      e => e.code === 1 && /503/.test(e.stderr),
    );
    assert.ok(!existsSync(out));
  } finally {
    await feed.close();
  }
});

// ---------- --site: the site's clicks around each update ----------
const SC_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const shift = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
// A fake Search Console. clicksOn(date) gives the daily clicks; rows(dims, body) the page or query rows.
async function fakeSearchConsole(clicksOn, rows = () => []) {
  const hits = [];
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", c => {
      raw += c;
    });
    req.on("end", () => {
      const path = decodeURIComponent(new URL(req.url, "http://x").pathname),
        body = raw && /json/.test(req.headers["content-type"] || "") ? JSON.parse(raw) : {};
      hits.push({ method: req.method, path, body });
      let json = { error: { code: 404, message: "no such fake route" } },
        status = 404;
      if (path === "/token") [status, json] = [200, { access_token: "fresh", expires_in: 3599 }];
      else if (path === "/webmasters/v3/sites")
        [status, json] = [200, { siteEntry: [{ siteUrl: "sc-domain:example.com", permissionLevel: "siteOwner" }] }];
      else if (path.endsWith("/searchAnalytics/query")) {
        const d = body.dimensions.join();
        let all = [];
        if (d !== "date") all = rows(d, body);
        else
          for (let day = body.startDate; day <= body.endDate; day = shift(day, 1))
            all.push({ keys: [day], clicks: clicksOn(day), impressions: clicksOn(day) * 20 });
        [status, json] = [200, { rows: all.slice(body.startRow || 0, (body.startRow || 0) + (body.rowLimit || 1000)) }];
      }
      res.writeHead(status, { "content-type": "application/json", connection: "close" }).end(JSON.stringify(json));
    });
  });
  await new Promise(ok => server.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${server.address().port}`;
  const home = tmp();
  mkdirSync(join(home, ".seo-supervisor"), { recursive: true });
  writeFileSync(
    join(home, ".seo-supervisor", "google.json"),
    JSON.stringify({
      method: "own-client",
      client: { id: "id", secret: "s" },
      access_token: "fresh",
      refresh_token: "r",
      expires_at: Date.now() + 3600e3,
      scope: SC_SCOPE,
    }),
  );
  return {
    hits,
    home,
    endpoints: { token: base + "/token", searchConsole: base + "/webmasters/v3" },
    env: {
      HOME: home,
      USERPROFILE: home,
      SEO_GOOGLE_TOKEN_URL: base + "/token",
      SEO_GOOGLE_SEARCH_CONSOLE_URL: base + "/webmasters/v3",
    },
    close: () =>
      new Promise(c => {
        server.closeAllConnections();
        server.close(c);
      }),
  };
}
// An update that started 80 days ago and ended 66 days ago: 4 whole weeks after it are final.
const UPDATE = { name: "Test core update", start: daysAgo(80), end: daysAgo(66), url: "https://example.org/u" };
// 100 clicks a day, a little up or down block by block before it, 60 a day after it.
const clicksOn = d =>
  d > UPDATE.end ? 60 : d >= UPDATE.start ? 80 : 100 + ((Math.floor(Date.parse(d) / 864e5 / 28) % 3) - 1) * 4;
const R = (key, clicks) => ({ keys: [key], clicks, impressions: clicks * 20, ctr: 0.05, position: 4 });
const SITE = "https://www.example.com";
const beforeRows = (d, body) =>
  body.endDate < UPDATE.start
    ? d === "page"
      ? [R(SITE + "/blog/a/", 900), R(SITE + "/blog/b/", 600), R(SITE + "/shop/x/", 300), R(SITE + "/about", 50)]
      : [R("boiler repair", 500), R("old offer", 120)]
    : d === "page"
      ? [R(SITE + "/blog/a/", 300), R(SITE + "/blog/b/", 500), R(SITE + "/shop/x/", 420), R(SITE + "/about", 50)]
      : [R("boiler repair", 200), R("new boiler cost", 90)];

test("--site: whole weeks after the update ended against as many before it began, beside the site's normal movement", async () => {
  const g = await fakeSearchConsole(clicksOn, beforeRows);
  try {
    const [u] = await updateImpact([UPDATE], { site: SITE, home: g.home, endpoints: g.endpoints, pageSize: 2 });
    const i = u.impact;
    assert.equal(i.weeks, 4);
    assert.deepEqual(i.before, {
      from: shift(UPDATE.start, -28),
      to: shift(UPDATE.start, -1),
      clicks: i.before.clicks,
    });
    assert.deepEqual(i.after, { from: shift(UPDATE.end, 1), to: shift(UPDATE.end, 28), clicks: 60 * 28 });
    assert.equal(i.change, Math.round(((60 * 28) / i.before.clicks - 1) * 100));
    assert.equal(i.normal.comparisons, 8, "8 earlier comparisons of 4-week blocks");
    assert.ok(i.normal.low < 0 && i.normal.high > 0 && i.normal.high < 15, JSON.stringify(i.normal));
    assert.equal(i.verdict, "outside normal");
    assert.deepEqual(i.lost.folders, [{ key: "/blog/", before: 1500, after: 800 }]);
    assert.deepEqual(i.gained.folders, [{ key: "/shop/", before: 300, after: 420 }]);
    assert.deepEqual(
      i.lost.pages.map(p => p.key),
      ["/blog/a/", "/blog/b/"],
    );
    assert.deepEqual(i.lost.queries, [
      { key: "boiler repair", before: 500, after: 200 },
      { key: "old offer", before: 120, after: 0 },
    ]);
    assert.deepEqual(i.gained.queries, [{ key: "new boiler cost", before: 0, after: 90 }]);
    const daily = g.hits.find(h => h.body.dimensions?.join() === "date").body;
    assert.equal(daily.type, "web");
    assert.equal(daily.startDate, shift(UPDATE.start, -28 * 9), "the before window and 8 blocks before it");
    assert.equal(daily.endDate, i.after.to);
    assert.ok(
      g.hits.filter(h => h.body.dimensions?.join() === "page").some(h => h.body.startRow === 2),
      "paged",
    );
  } finally {
    await g.close();
  }
});

test("--site: too early while an update rolls out, and until a full week after it ends is final", async () => {
  const g = await fakeSearchConsole(() => 100);
  try {
    const list = await updateImpact(
      [
        { name: "Rolling", start: daysAgo(6), end: null, url: null },
        { name: "Just ended", start: daysAgo(20), end: daysAgo(5), url: null },
        { name: "One week", start: daysAgo(30), end: daysAgo(12), url: null },
      ],
      { site: SITE, home: g.home, endpoints: g.endpoints },
    );
    assert.deepEqual(list[0].impact, { verdict: "too early", reason: "it's still rolling out" });
    assert.equal(list[1].impact.verdict, "too early");
    assert.match(list[1].impact.reason, new RegExp(`full week after it ends.*${shift(daysAgo(5), 10)}`));
    assert.equal(list[2].impact.weeks, 1, "one whole week is final");
    assert.equal(list[2].impact.verdict, "within normal");
    assert.equal(
      g.hits.filter(h => h.body.dimensions?.join() === "date").length,
      1,
      "only the update that can be judged is read",
    );
  } finally {
    await g.close();
  }
});

test("--site from the CLI: the dry run says Search Console is read too, and --yes writes each update's impact", async () => {
  const feed = await fakeFeed([
      incident("core", UPDATE.name, UPDATE.start + "T09:00:00+00:00", UPDATE.end + "T13:00:00+00:00"),
    ]),
    g = await fakeSearchConsole(clicksOn, beforeRows),
    out = join(tmp(), "google-updates.json");
  try {
    const args = ["--site", SITE, "--endpoint", feed.endpoint, "--out", out];
    const dry = await run(args, g.env);
    assert.match(dry.stdout, /dry run/);
    assert.match(dry.stdout, /Search Console/);
    assert.equal(g.hits.length + feed.hits.length, 0, "nothing read without --yes");
    const { stdout } = await run([...args, "--yes"], g.env);
    const [u] = JSON.parse(readFileSync(out, "utf8")).googleUpdates.updates;
    assert.equal(u.impact.verdict, "outside normal");
    assert.match(stdout, /Test core update/);
    assert.match(stdout, /outside the site's normal movement/);
    assert.match(stdout, /not causes/);
  } finally {
    await feed.close();
    await g.close();
  }
});

// The sample audit has a diff, so the Since-last-audit tab is there to carry the line too.
async function render(googleUpdates) {
  const dir = tmp(),
    data = JSON.parse(readFileSync(join(SKILL, "examples", "sample-audit.json"), "utf8"));
  data.googleUpdates = googleUpdates;
  writeFileSync(join(dir, "a.json"), JSON.stringify(data));
  await node([join(SCRIPTS, "render-report.mjs"), join(dir, "a.json"), "--out", join(dir, "r.html")]);
  const html = readFileSync(join(dir, "r.html"), "utf8"),
    md = readFileSync(join(dir, "r.md"), "utf8");
  const panel = id => {
    const i = html.indexOf(`id="p-${id}"`);
    return html.slice(i, html.indexOf('class="tp"', i)).replace(/<[^>]+>/g, "");
  };
  return {
    html,
    md,
    overview: panel("search-ai"),
    diff: panel("diff"),
    mdDiff: md.slice(md.indexOf("## Since last audit"), md.indexOf("\n## ", md.indexOf("## Since last audit") + 3)),
  };
}

test("the report names Google's ranking updates in the period on the Search & AI tab and Since last audit, and never a cause", async () => {
  const r = await render({
    from: "2026-03-01",
    to: "2026-11-19",
    updates: [
      {
        name: "March 2026 core update",
        start: "2026-03-05",
        end: "2026-03-19",
        url: "https://status.search.google.com/incidents/core-mar",
      },
      { name: "May 2026 core update", start: "2026-05-21", end: "2026-06-02", url: "javascript:alert(1)" },
      {
        name: "November 2026 core update",
        start: "2026-11-10",
        end: null,
        url: "https://status.search.google.com/incidents/nov",
      },
    ],
  });
  const line =
    "Google ranking updates in this period: March 2026 core update (5–19 Mar) · May 2026 core update (21 May – 2 Jun) · November 2026 core update (10 Nov, still rolling out)";
  for (const [where, text] of [
    ["Search & AI", r.overview],
    ["Since last audit", r.diff],
    ["Markdown", r.md],
    ["Markdown since last audit", r.mdDiff],
  ])
    assert.ok(text.includes(line), where);
  assert.match(
    r.html,
    /<a href="https:\/\/status\.search\.google\.com\/incidents\/core-mar" rel="noopener">March 2026 core update<\/a>/,
  );
  assert.doesNotMatch(r.html, /href="javascript:/, "only http(s) links");
  assert.doesNotMatch(line, /caus|because|due to/i);
});

test("the report shows the site's clicks around each update as timing, with what moved most, escaped", async () => {
  const impact = {
    verdict: "outside normal",
    weeks: 4,
    before: { from: "2026-02-05", to: "2026-03-04", clicks: 2800 },
    after: { from: "2026-03-20", to: "2026-04-16", clicks: 1680 },
    change: -40,
    normal: { low: -6, high: 8, comparisons: 8 },
    lost: {
      folders: [{ key: "/blog/", before: 1500, after: 800 }],
      pages: [],
      queries: [{ key: "boiler <b>repair</b>", before: 500, after: 200 }],
    },
    gained: { folders: [{ key: "/shop/", before: 300, after: 420 }], pages: [], queries: [] },
  };
  const r = await render({
    from: "2026-03-01",
    to: "2026-11-19",
    updates: [
      { name: "March 2026 core update", start: "2026-03-05", end: "2026-03-19", url: null, impact },
      {
        name: "November 2026 core update",
        start: "2026-11-10",
        end: null,
        url: null,
        impact: { verdict: "too early", reason: "it's still rolling out" },
      },
      { name: "Odd", start: "2026-06-01", end: "2026-06-02", url: null, impact: { verdict: "within normal" } },
    ],
  });
  assert.ok(r.md.includes("## Google updates and your clicks"), r.md);
  for (const want of [
    "**March 2026 core update**: clicks 2,800 → 1,680 (−40%) in the 4 weeks after it ended against the 4 weeks before it began, outside the site's normal movement (−6% to +8% over 8 earlier comparisons).",
    "**November 2026 core update**: too early to tell: it's still rolling out.",
    "**Odd**: can't tell.",
    "**Lost most**: folders: /blog/ −700; searches: boiler \\<b\\>repair\\</b\\> −300",
    "**Gained most**: folders: /shop/ +120",
    "timing, not cause",
  ])
    assert.ok(r.md.includes(want), want);
  assert.ok(r.html.includes("boiler &lt;b&gt;repair&lt;/b&gt;") && !r.html.includes("<b>repair</b>"), "escaped");
  const plain = await render({ from: "2026-03-01", to: "2026-11-19", updates: [] }),
    score = h => h.match(/<text class="num"[^>]*>(\d+)<\/text>/)[1];
  assert.equal(score(r.html), score(plain.html), "the score doesn't change");
  assert.doesNotMatch(plain.md, /Google updates and your clicks/);
});

test("with no updates in the period the line says none were announced", async () => {
  const r = await render({ from: "2026-07-01", to: "2026-08-20", updates: [] });
  const line = "Google ranking updates in this period: none were announced between 1 Jul and 20 Aug 2026";
  assert.ok(
    r.overview.includes(line) && r.md.includes(line),
    r.md.split("\n").find(l => l.startsWith("Google")),
  );
});

test("an update Google announced and hasn't released is named as not rolling out yet, escaped", async () => {
  const r = await render({
    from: "2026-12-01",
    to: "2026-12-18",
    updates: [],
    announced: [
      {
        name: "January 2027 <b>core</b> update",
        announced: "2026-12-16",
        said: "This update is scheduled to be released in January 2027.",
        url: "https://status.search.google.com/incidents/core-jan",
      },
    ],
  });
  const line =
    "Google ranking updates in this period: none rolled out between 1 Dec and 18 Dec 2026. Announced on 16 Dec 2026, not rolling out yet: January 2027 &lt;b&gt;core&lt;/b&gt; update (This update is scheduled to be released in January 2027.)";
  assert.ok(r.overview.includes(line), r.overview.slice(r.overview.indexOf("Google ranking"), 2000));
  assert.ok(!r.html.includes("<b>core</b>"), "escaped");
  assert.match(r.md, /Announced on 16 Dec 2026, not rolling out yet: January 2027 \\<b\\>core\\<\/b\\> update/);
});
