import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, generateKeyPairSync, verify } from "node:crypto";
import { createServer } from "node:http";
import { connect } from "node:net";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SCRIPTS, SKILL, node, tmp, flat } from "./helpers.mjs";
import {
  challengeFor,
  pkce,
  fetchGoogle,
  anomaliesIn,
  positionShares,
  indexLabel,
  dropStartOf,
  dropNear,
  dropReason,
} from "../skills/seo-supervisor/scripts/google.mjs";

const CLI = join(SCRIPTS, "google.mjs");
const SC = "https://www.googleapis.com/auth/webmasters.readonly",
  GA = "https://www.googleapis.com/auth/analytics.readonly",
  WM = "https://www.googleapis.com/auth/webmasters";
const b64json = s => JSON.parse(Buffer.from(s, "base64url").toString());

// One local server plays every Google endpoint. routes: "METHOD /path" -> (req, body) => [status, json, headers?].
// Paths are matched without the query string; every request is recorded.
async function fakeGoogle(routes = {}) {
  const hits = [];
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", c => {
      raw += c;
    });
    req.on("end", () => {
      const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
      const body = /json/.test(req.headers["content-type"] || "")
        ? JSON.parse(raw)
        : Object.fromEntries(new URLSearchParams(raw));
      const hit = {
        method: req.method,
        path,
        raw: new URL(req.url, "http://x").pathname,
        query: Object.fromEntries(new URL(req.url, "http://x").searchParams),
        auth: req.headers.authorization,
        body,
      };
      hits.push(hit);
      const route = routes[`${req.method} ${path}`];
      const [status, json, headers = {}] = route
        ? route(hit)
        : [404, { error: { code: 404, message: "no such fake route" } }];
      res
        .writeHead(status, { "content-type": "application/json", connection: "close", ...headers })
        .end(JSON.stringify(json));
    });
  });
  await new Promise(ok => server.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${server.address().port}`;
  const endpoints = {
    auth: base + "/auth",
    token: base + "/token",
    revoke: base + "/revoke",
    searchConsole: base + "/webmasters/v3",
    inspection: base + "/v1",
    analyticsAdmin: base + "/admin/v1beta",
    analyticsData: base + "/data/v1beta",
  };
  const env = {
    SEO_GOOGLE_AUTH_URL: endpoints.auth,
    SEO_GOOGLE_TOKEN_URL: endpoints.token,
    SEO_GOOGLE_REVOKE_URL: endpoints.revoke,
    SEO_GOOGLE_SEARCH_CONSOLE_URL: endpoints.searchConsole,
    SEO_GOOGLE_INSPECTION_URL: endpoints.inspection,
    SEO_GOOGLE_ANALYTICS_ADMIN_URL: endpoints.analyticsAdmin,
    SEO_GOOGLE_ANALYTICS_DATA_URL: endpoints.analyticsData,
  };
  return {
    base,
    endpoints,
    env,
    hits,
    close: () =>
      new Promise(c => {
        server.closeAllConnections();
        server.close(c);
      }),
  };
}
const homeEnv = home => ({ ...process.env, HOME: home, USERPROFILE: home });
const tokenPath = home => join(home, ".seo-supervisor", "google.json");
const stored = home => JSON.parse(readFileSync(tokenPath(home), "utf8"));
function store(home, extra = {}) {
  mkdirSync(join(home, ".seo-supervisor"), { recursive: true });
  writeFileSync(
    tokenPath(home),
    JSON.stringify({
      method: "own-client",
      client: { id: "own-id", secret: "own-secret" },
      access_token: "fresh",
      refresh_token: "r1",
      expires_at: Date.now() + 3600e3,
      scope: `${SC} ${GA}`,
      connected_at: "2026-11-01T10:00:00.000Z",
      ...extra,
    }),
  );
}
const tokenRoute = { "POST /token": () => [200, { access_token: "fresh", expires_in: 3599, token_type: "Bearer" }] };
// No shared client unless a test sets one.
const noShared = { SEO_GOOGLE_SHARED_CLIENT_ID: "", SEO_GOOGLE_SHARED_CLIENT_SECRET: "" };
const pendingPath = home => join(home, ".seo-supervisor", "pending-signin.txt");
const ownClientFile = (
  dir,
  installed = {
    client_id: "own-id.apps.googleusercontent.com",
    client_secret: "own-secret",
    redirect_uris: ["http://localhost"],
  },
) => {
  const f = join(dir, "client_secret_123.json");
  writeFileSync(f, JSON.stringify({ installed }));
  return f;
};

// Starts `google.mjs connect` (or opts.cmd) and resolves the sign-in link it prints (as a URL) once it appears.
function startConnect(g, home, args, opts = {}) {
  const child = spawn(process.execPath, [CLI, opts.cmd || "connect", ...args, "--no-browser"], {
    env: { ...homeEnv(home), ...noShared, ...g.env, ...opts.env },
    cwd: opts.cwd,
  });
  const c = { child, out: "", err: "" };
  child.stderr.on("data", d => {
    c.err += d;
  });
  c.exited = new Promise(ok => child.on("exit", ok));
  c.authUrl = new Promise((ok, no) => {
    child.stdout.on("data", d => {
      c.out += d;
      const m = c.out.match(new RegExp(g.endpoints.auth.replace(/[.?]/g, "\\$&") + "\\?\\S+"));
      if (m) ok(new URL(m[0]));
    });
    child.on("exit", () => no(new Error("connect exited early: " + c.out + c.err)));
  });
  c.authUrl.catch(() => {}); // a test that expects an early exit never awaits the link
  c.finish = async () => {
    const q = Object.fromEntries((await c.authUrl).searchParams);
    const page = await fetch(`${q.redirect_uri}/?code=the-code&state=${encodeURIComponent(q.state)}`);
    await page.text();
    return [await c.exited, q];
  };
  return c;
}

test("PKCE: the S256 challenge is the base64url SHA-256 of the verifier (RFC 7636 appendix B)", () => {
  assert.equal(
    challengeFor("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
    "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  );
  const { verifier, challenge } = pkce();
  assert.match(verifier, /^[A-Za-z0-9\-._~]{43,128}$/);
  assert.equal(challenge, createHash("sha256").update(verifier).digest("base64url"));
  assert.notEqual(pkce().verifier, verifier, "a new verifier every time");
});

test("no Google client secret ships with the skill", () => {
  const hits = readdirSync(SKILL, { recursive: true })
    .map(String)
    .filter(f => /\.(mjs|js|json|md)$/.test(f))
    .filter(f => /GOCSPX-[\w-]{20,}/.test(readFileSync(join(SKILL, f), "utf8")));
  assert.deepEqual(hits, []);
});

test("sign in with no client of the owner's own prints the steps to make one, the shared env vars unset too", async () => {
  const home = tmp(),
    env = { ...homeEnv(home) };
  delete env.SEO_GOOGLE_SHARED_CLIENT_ID;
  delete env.SEO_GOOGLE_SHARED_CLIENT_SECRET;
  for (const e of [env, { ...env, ...noShared }])
    await assert.rejects(node([CLI, "connect", "--no-browser"], { env: e, timeout: 20000 }), x => {
      assert.equal(x.code, 2, x.stderr);
      assert.match(x.stderr, /no built-in Google sign-in/);
      assert.match(x.stderr, /auth\/overview\/personal[\s\S]*"Desktop app"[\s\S]*Download JSON/);
      return true;
    });
  assert.equal(existsSync(tokenPath(home)), false);
});

test("sign in without the shared client explains it isn't set up yet and points to the do-it-yourself option", async () => {
  const home = tmp();
  await assert.rejects(
    node([CLI, "connect", "--no-browser"], { env: { ...homeEnv(home), ...noShared }, timeout: 20000 }),
    e => {
      assert.equal(e.code, 2);
      assert.match(e.stderr, /no built-in Google sign-in/);
      assert.match(e.stderr, /auth\/overview\/personal/);
      assert.match(e.stderr, /--client-file/);
      return true;
    },
  );
  assert.equal(existsSync(tokenPath(home)), false);
});

test("guide prints numbered steps for a Desktop client and for a service account", async () => {
  const { stdout } = await node([CLI, "guide"]);
  assert.match(stdout, /console\.cloud\.google\.com\/auth\/overview\/personal/);
  for (const api of ["Google Search Console API", "Google Analytics Data API", "Google Analytics Admin API"])
    assert.ok(stdout.includes(api), api);
  assert.match(stdout, /^ *1\. /m);
  assert.match(stdout, /service account/i);
  assert.match(stdout, /--client-file/);
  assert.match(stdout, /--service-account/);
  for (const id of ["searchconsole", "analyticsdata", "analyticsadmin"])
    assert.ok(stdout.includes(`/apis/library/${id}.googleapis.com`), id);
  assert.match(stdout, /"Desktop app"[\s\S]*Download JSON/);
  assert.match(stdout, /7 days/);
});

test("sign in with a shared client from SEO_GOOGLE_SHARED_CLIENT_ID/_SECRET and withdraw the login it replaces", async () => {
  const g = await fakeGoogle({
    "POST /token": () => [200, { access_token: "at2", refresh_token: "rt2", expires_in: 3599, scope: `${SC} ${GA}` }],
    "POST /revoke": () => [200, {}],
  });
  const home = tmp();
  store(home); // an earlier login with another client, refresh token r1
  const c = startConnect(g, home, [], {
    env: { SEO_GOOGLE_SHARED_CLIENT_ID: "shared-id", SEO_GOOGLE_SHARED_CLIENT_SECRET: "shared-secret" },
  });
  try {
    const [code, q] = await c.finish();
    assert.equal(code, 0, c.err);
    assert.equal(q.client_id, "shared-id");
    const ex = g.hits.find(h => h.path === "/token").body;
    assert.equal(ex.client_secret, "shared-secret");
    assert.equal(stored(home).method, "shared");
    assert.equal(stored(home).refresh_token, "rt2");
    assert.deepEqual(
      g.hits.filter(h => h.path === "/revoke").map(h => h.body.token),
      ["r1"],
      "the replaced login is withdrawn at Google",
    );
  } finally {
    c.child.kill();
    await g.close();
  }
});

test("connect --print-url: the link is the first line, and sits in ~/.seo-supervisor/pending-signin.txt until signing in is done", async () => {
  const g = await fakeGoogle({
    "POST /token": () => [200, { access_token: "at1", refresh_token: "rt1", expires_in: 3599, scope: `${SC} ${GA}` }],
  });
  const home = tmp(),
    c = startConnect(g, home, ["--client-file", ownClientFile(tmp()), "--print-url"]);
  try {
    const url = await c.authUrl;
    assert.equal(c.out.split("\n")[0].trim(), url.href, "the first line is the link alone");
    assert.equal(
      readFileSync(pendingPath(home), "utf8").trim(),
      url.href,
      "an agent running connect in the background can read the link",
    );
    const [code] = await c.finish();
    assert.equal(code, 0, c.err);
    assert.equal(existsSync(pendingPath(home)), false, "removed once signing in is done");
    assert.doesNotMatch(c.out, /never commit/i, "the client file isn't in the project, so no warning");
  } finally {
    c.child.kill();
    await g.close();
  }
});

test("a malformed request to the sign-in listener gets a 400, and signing in still works", async () => {
  const g = await fakeGoogle({
    "POST /token": () => [200, { access_token: "at1", refresh_token: "rt1", expires_in: 3599 }],
  });
  const home = tmp(),
    c = startConnect(g, home, ["--client-file", ownClientFile(tmp())]);
  try {
    const port = new URL((await c.authUrl).searchParams.get("redirect_uri")).port;
    const reply = await new Promise((ok, no) => {
      let got = "";
      const s = connect(Number(port), "127.0.0.1", () => s.write("GET //[ HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n"));
      s.on("data", d => {
        got += d;
      })
        .on("end", () => ok(got))
        .on("close", () => ok(got))
        .on("error", no);
    });
    assert.match(reply, /^HTTP\/1\.1 400/);
    const [code] = await c.finish();
    assert.equal(code, 0, c.err);
  } finally {
    c.child.kill();
    await g.close();
  }
});

test("a client file with no secret stops before the browser opens, with what to do", async () => {
  const g = await fakeGoogle();
  const home = tmp(),
    c = startConnect(g, home, [
      "--client-file",
      ownClientFile(tmp(), { client_id: "own-id.apps.googleusercontent.com" }),
    ]);
  try {
    assert.equal(await c.exited, 2);
    assert.match(c.err, /has no (client )?secret/);
    assert.match(c.err, /download it again from Google Cloud/i);
    assert.doesNotMatch(c.out, /oauth|\/auth\?/i, "no sign-in link");
    assert.equal(g.hits.length, 0);
  } finally {
    c.child.kill();
    await g.close();
  }
});

test("disconnect removes a saved sign-in that can't be read", async () => {
  const home = tmp();
  mkdirSync(join(home, ".seo-supervisor"), { recursive: true });
  writeFileSync(tokenPath(home), "{ broken");
  const { stdout } = await node([CLI, "disconnect"], { env: homeEnv(home) });
  assert.equal(existsSync(tokenPath(home)), false);
  assert.match(stdout, /myaccount\.google\.com\/connections/);
});

test("connect with your own Desktop client: loopback redirect, PKCE, state check, code exchange, private token file", async () => {
  const g = await fakeGoogle({
    "POST /token": () => [
      200,
      { access_token: "at1", refresh_token: "rt1", expires_in: 3599, scope: `${SC} ${GA}`, token_type: "Bearer" },
    ],
  });
  const home = tmp(),
    dir = tmp(),
    clientFile = join(dir, "client_secret_123.json");
  writeFileSync(
    clientFile,
    JSON.stringify({
      installed: {
        client_id: "own-id.apps.googleusercontent.com",
        client_secret: "own-secret",
        redirect_uris: ["http://localhost"],
      },
    }),
  );
  const child = spawn(process.execPath, [CLI, "connect", "--client-file", clientFile, "--no-browser"], {
    env: { ...homeEnv(home), ...g.env },
  });
  let out = "",
    err = "";
  child.stderr.on("data", c => {
    err += c;
  });
  const exited = new Promise(ok => child.on("exit", ok));
  try {
    const authUrl = await new Promise((ok, no) => {
      child.stdout.on("data", c => {
        out += c;
        const m = out.match(new RegExp(g.endpoints.auth.replace(/[.?]/g, "\\$&") + "\\?\\S+"));
        if (m) ok(new URL(m[0]));
      });
      child.on("exit", () => no(new Error("connect exited early: " + out + err)));
    });
    const q = Object.fromEntries(authUrl.searchParams);
    assert.equal(q.client_id, "own-id.apps.googleusercontent.com");
    assert.equal(q.response_type, "code");
    assert.deepEqual(q.scope.split(" ").sort(), [SC, GA].sort());
    assert.equal(q.code_challenge_method, "S256");
    assert.equal(q.access_type, "offline");
    assert.equal(q.prompt, "consent");
    assert.match(q.redirect_uri, /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.ok(q.state.length >= 16);

    const wrong = await fetch(`${q.redirect_uri}/?code=evil&state=not-the-state`);
    assert.equal(wrong.status, 400, "a redirect with the wrong state is refused");
    await wrong.text();
    const page = await fetch(
      `${q.redirect_uri}/?code=the-code&state=${encodeURIComponent(q.state)}&scope=${encodeURIComponent(q.scope)}`,
    );
    assert.equal(page.status, 200);
    assert.match(await page.text(), /close this tab/i);
    assert.equal(await exited, 0, err);

    const ex = g.hits.find(h => h.path === "/token").body;
    assert.equal(ex.grant_type, "authorization_code");
    assert.equal(ex.code, "the-code");
    assert.equal(ex.redirect_uri, q.redirect_uri);
    assert.equal(ex.client_id, "own-id.apps.googleusercontent.com");
    assert.equal(ex.client_secret, "own-secret");
    assert.equal(challengeFor(ex.code_verifier), q.code_challenge, "the verifier matches the challenge sent to Google");

    const s = stored(home);
    assert.equal(s.method, "own-client");
    assert.equal(s.client.id, "own-id.apps.googleusercontent.com");
    assert.equal(s.client.file, clientFile);
    assert.equal(s.refresh_token, "rt1");
    assert.ok(s.expires_at > Date.now());
    if (process.platform !== "win32") {
      assert.equal(statSync(tokenPath(home)).mode & 0o777, 0o600);
      assert.equal(statSync(join(home, ".seo-supervisor")).mode & 0o777, 0o700);
    }
  } finally {
    child.kill();
    await g.close();
  }
});

test("connect with a service-account key signs an RS256 JWT for both scopes and exchanges it", async () => {
  const g = await fakeGoogle({
    "POST /token": () => [200, { access_token: "sa-at", expires_in: 3599, token_type: "Bearer" }],
  });
  const home = tmp(),
    dir = tmp(),
    keyFile = join(dir, "key.json");
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  writeFileSync(
    keyFile,
    JSON.stringify({
      type: "service_account",
      client_email: "seo@proj.iam.gserviceaccount.com",
      private_key_id: "kid123",
      private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
      token_uri: "https://oauth2.googleapis.com/token",
    }),
  );
  try {
    const { stdout } = await node([CLI, "connect", "--service-account", "key.json"], {
      env: { ...homeEnv(home), ...g.env },
      cwd: dir,
    });
    assert.match(stdout, /seo@proj\.iam\.gserviceaccount\.com/);
    assert.match(
      stdout,
      /key\.json is inside this project[^\n]*no longer needed[^\n]*delete it/i,
      "a key file left in the project is flagged",
    );
    assert.match(stdout, /never commit it/i);
    const { body } = g.hits.find(h => h.path === "/token");
    assert.equal(body.grant_type, "urn:ietf:params:oauth:grant-type:jwt-bearer");
    const [h, c, sig] = body.assertion.split(".");
    assert.deepEqual(b64json(h), { alg: "RS256", typ: "JWT", kid: "kid123" });
    const claims = b64json(c);
    assert.equal(claims.iss, "seo@proj.iam.gserviceaccount.com");
    assert.equal(claims.aud, "https://oauth2.googleapis.com/token");
    assert.deepEqual(claims.scope.split(" ").sort(), [SC, GA].sort());
    assert.equal(claims.exp - claims.iat, 3600);
    assert.ok(Math.abs(claims.iat - Date.now() / 1000) < 60);
    assert.ok(
      verify("sha256", Buffer.from(`${h}.${c}`), publicKey, Buffer.from(sig, "base64url")),
      "the signature checks out with the public key",
    );
    const s = stored(home);
    assert.equal(s.method, "service-account");
    assert.equal(s.client_email, "seo@proj.iam.gserviceaccount.com");
    assert.equal(s.access_token, "sa-at");
  } finally {
    await g.close();
  }
});

test("status shows the method, client, scopes, expiry and the properties the account can see", async () => {
  const g = await fakeGoogle({
    "GET /webmasters/v3/sites": () => [
      200,
      { siteEntry: [{ siteUrl: "sc-domain:example.com", permissionLevel: "siteOwner" }] },
    ],
    "GET /admin/v1beta/accountSummaries": () => [
      200,
      {
        accountSummaries: [
          {
            account: "accounts/1",
            displayName: "Example",
            propertySummaries: [{ property: "properties/123", displayName: "Example site" }],
          },
        ],
      },
    ],
  });
  const home = tmp();
  try {
    await assert.rejects(node([CLI, "status"], { env: { ...homeEnv(home), ...g.env } }), e =>
      /Not connected/.test(e.stdout + e.stderr),
    );
    store(home);
    const { stdout } = await node([CLI, "status"], { env: { ...homeEnv(home), ...g.env } });
    assert.match(stdout, /own Google Cloud client/);
    assert.match(stdout, /own-id/);
    assert.match(stdout, /Search Console \(read-only\)/);
    assert.match(stdout, /Google Analytics \(read-only\)/);
    assert.match(stdout, /Sitemap submitting: not allowed/);
    assert.match(stdout, /valid until/);
    assert.match(stdout, /sc-domain:example\.com/);
    assert.match(stdout, /Example site \(123\)/);
    assert.ok(stdout.includes(tokenPath(home)));
    store(home, { scope: `${SC} ${GA} ${WM}` });
    assert.match(
      (await node([CLI, "status"], { env: { ...homeEnv(home), ...g.env } })).stdout,
      /Sitemap submitting: allowed/,
    );
  } finally {
    await g.close();
  }
});

test("disconnect revokes the grant at Google, deletes the token file and points to myaccount", async () => {
  const g = await fakeGoogle({ "POST /revoke": () => [200, {}] });
  const home = tmp();
  store(home);
  try {
    const { stdout } = await node([CLI, "disconnect"], { env: { ...homeEnv(home), ...g.env } });
    assert.deepEqual(
      g.hits.map(h => [h.path, h.body.token]),
      [["/revoke", "r1"]],
    );
    assert.equal(existsSync(tokenPath(home)), false);
    assert.match(stdout, /myaccount\.google\.com\/connections/);
  } finally {
    await g.close();
  }
});

// ---------- fetch ----------
const PAGE = (url, clicks, impressions, position) => ({
  keys: [url],
  clicks,
  impressions,
  ctr: clicks / impressions,
  position,
});
const pageRows = [
  PAGE("https://www.example.com/", 50, 1000, 1.5),
  PAGE("https://www.example.com/a/", 50, 1000, 2.2),
  PAGE("https://www.example.com/b/", 40, 800, 2.8),
  PAGE("https://www.example.com/pricing/", 10, 2500, 2.1),
  PAGE("http://example.com/pricing/", 2, 500, 2.7),
  PAGE("https://www.example.com/guide/", 3, 400, 12.34),
  PAGE("https://blog.example.com/elsewhere/", 99, 9999, 1),
];
const pqRows = [
  { keys: ["https://www.example.com/a/", "widgets"], clicks: 5, impressions: 300, ctr: 0.0167, position: 6 },
  { keys: ["https://www.example.com/b/", "widgets"], clicks: 4, impressions: 200, ctr: 0.02, position: 8 },
  { keys: ["https://www.example.com/pricing/", "widget price"], clicks: 9, impressions: 900, ctr: 0.01, position: 2 },
];
// The period before: /pricing/ (45 → 12), /gone/ (31 → 0) and /b/ (70 → 40) dropped; /a/ lost 20 but only 29%,
// /guide/ 83% but only 19.
const prevRows = [
  PAGE("https://www.example.com/", 60, 1200, 1.4),
  PAGE("https://www.example.com/a/", 70, 1500, 2),
  PAGE("https://www.example.com/b/", 70, 1400, 2.5),
  PAGE("https://www.example.com/pricing/", 40, 2000, 2),
  PAGE("http://example.com/pricing/", 5, 300, 3),
  PAGE("https://www.example.com/guide/", 22, 450, 9),
  PAGE("https://www.example.com/gone/", 31, 600, 4),
  PAGE("https://blog.example.com/elsewhere/", 500, 9999, 1),
];
const daysAgo = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const isBefore = body => body.endDate < daysAgo(10); // the current period ends 3 days ago, the one before at least 31
const TOTAL = (clicks, impressions) => [{ clicks, impressions, ctr: clicks / impressions, position: 5 }];
// Other search types: totals (no dimension) and pages. Video and Google News have nothing, news only impressions.
const typeRows = {
  image: {
    "": TOTAL(12, 900),
    page: [PAGE("https://www.example.com/a/", 8, 500, 4), PAGE("https://blog.example.com/x/", 3, 100, 2)],
  },
  discover: { "": TOTAL(300, 9000), page: [PAGE("https://www.example.com/b/", 250, 7000, 0)] },
  news: { "": TOTAL(0, 40), page: [] },
};
// Generative AI features in web search, as the API gives them: no position. Only from 18 May 2026.
const aiRows = {
  "": [{ clicks: 30, impressions: 2000, ctr: 0.015 }],
  page: [
    { keys: ["https://www.example.com/a/"], clicks: 20, impressions: 1200, ctr: 0.0167 },
    { keys: ["http://example.com/a/"], clicks: 1, impressions: 100, ctr: 0.01 },
    { keys: ["https://www.example.com/b/"], clicks: 9, impressions: 700, ctr: 0.0129 },
  ],
  date: [
    { keys: ["2026-11-02"], clicks: 4, impressions: 300, ctr: 0.013 },
    { keys: ["2026-11-01"], clicks: 3, impressions: 200, ctr: 0.015 },
  ],
};
const deviceRows = [
  ["MOBILE", 100, 4000],
  ["DESKTOP", 50, 2000],
  ["TABLET", 5, 200],
].map(([k, c, i]) => ({ keys: [k], clicks: c, impressions: i, ctr: c / i, position: 3 }));
const countryRows = [
  ["aus", 3],
  ["bra", 1],
  ["can", 9],
  ["deu", 12],
  ["esp", 2],
  ["fra", 8],
  ["gbr", 30],
  ["ind", 15],
  ["ita", 0],
  ["jpn", 4],
  ["nld", 6],
  ["usa", 40],
].map(([k, c]) => ({ keys: [k], clicks: c, impressions: c * 50 + 10, ctr: c / (c * 50 + 10), position: 4 }));
const appearanceRows = [
  ["VIDEO", 2, 100],
  ["REVIEW_SNIPPET", 30, 900],
  ["AMP_BLUE_LINK", 0, 0],
].map(([k, c, i]) => ({ keys: [k], clicks: c, impressions: i, ctr: i ? c / i : 0, position: 3 }));
const appearancePages = {
  REVIEW_SNIPPET: [
    PAGE("https://www.example.com/a/", 20, 500, 3),
    PAGE("http://example.com/a/", 1, 50, 3),
    PAGE("https://www.example.com/b/", 9, 350, 4),
    PAGE("https://blog.example.com/x/", 5, 90, 2),
  ],
  VIDEO: [PAGE("https://www.example.com/guide/", 2, 100, 6)],
};
const RICH = {
  "/a/": {
    verdict: "FAIL",
    detectedItems: [
      {
        richResultType: "Product snippets",
        items: [
          {
            name: "Widget",
            issues: [
              { issueMessage: 'Missing field "offers"', severity: "ERROR" },
              { issueMessage: 'Missing field "review"', severity: "WARNING" },
            ],
          },
          { name: "Gadget", issues: [{ issueMessage: 'Missing field "offers"', severity: "ERROR" }] },
        ],
      },
      { richResultType: "Breadcrumbs", items: [{ name: "Unnamed item", issues: [] }] },
    ],
  },
  "/": { verdict: "PASS", detectedItems: [{ richResultType: "Breadcrumbs", items: [{ name: "Unnamed item" }] }] },
  "/guide/": {
    verdict: "PASS",
    detectedItems: [
      {
        richResultType: "Review snippets",
        items: [{ name: "Guide", issues: [{ issueMessage: 'Missing field "author"', severity: "WARNING" }] }],
      },
    ],
  },
};
function apiRoutes(over = {}) {
  const SITE = "/webmasters/v3/sites/sc-domain:example.com";
  return {
    ...tokenRoute,
    "GET /webmasters/v3/sites": () => [
      200,
      {
        siteEntry: [
          { siteUrl: "https://other.example/", permissionLevel: "siteOwner" },
          { siteUrl: "sc-domain:example.com", permissionLevel: "siteFullUser" },
        ],
      },
    ],
    [`POST ${SITE}/searchAnalytics/query`]: ({ body }) => {
      const d = body.dimensions.join(",");
      if (body.scope === "generativeAi") return [200, { rows: aiRows[d] || [] }];
      if (body.type !== "web") return [200, { rows: typeRows[body.type]?.[d] || [] }];
      if (d === "device" || d === "country") return [200, { rows: d === "device" ? deviceRows : countryRows }];
      if (d === "searchAppearance") return [200, { rows: appearanceRows }];
      if (d === "date") return [200, { rows: [] }];
      const look = body.dimensionFilterGroups?.[0]?.filters?.find(f => f.dimension === "searchAppearance");
      if (look) return [200, { rows: appearancePages[look.expression] || [] }];
      const all =
        d === "page"
          ? isBefore(body)
            ? prevRows
            : pageRows
          : d === "query"
            ? [{ keys: ["widgets"], clicks: 9, impressions: 500, ctr: 0.018, position: 6.6 }]
            : pqRows;
      return [200, { rows: all.slice(body.startRow || 0, (body.startRow || 0) + body.rowLimit) }];
    },
    [`GET ${SITE}/sitemaps`]: () => [
      200,
      {
        sitemap: [
          {
            path: "https://www.example.com/sitemap.xml",
            lastSubmitted: "2026-11-01T00:00:00Z",
            lastDownloaded: "2026-11-10T00:00:00Z",
            isPending: false,
            warnings: "1",
            errors: "3",
            contents: [{ type: "web", submitted: "12" }],
          },
        ],
      },
    ],
    "POST /v1/urlInspection/index:inspect": ({ body }) => {
      const p = new URL(body.inspectionUrl).pathname;
      const r = {
        verdict: "PASS",
        coverageState: "Submitted and indexed",
        indexingState: "INDEXING_ALLOWED",
        robotsTxtState: "ALLOWED",
        pageFetchState: "SUCCESSFUL",
        lastCrawlTime: "2026-11-12T08:00:00Z",
        googleCanonical: body.inspectionUrl,
        userCanonical: body.inspectionUrl,
      };
      if (p === "/b/")
        Object.assign(r, {
          verdict: "NEUTRAL",
          coverageState: "Crawled - currently not indexed",
          googleCanonical: undefined,
        });
      if (p === "/pricing/") r.googleCanonical = "https://www.example.com/plans/";
      return [
        200,
        {
          inspectionResult: {
            inspectionResultLink: "https://search.google.com/x",
            indexStatusResult: r,
            ...(RICH[p] && { richResultsResult: RICH[p] }),
          },
        },
      ];
    },
    "GET /admin/v1beta/accountSummaries": () => [
      200,
      {
        accountSummaries: [
          {
            account: "accounts/1",
            displayName: "Acme",
            propertySummaries: [
              { property: "properties/111", displayName: "Old app" },
              { property: "properties/222", displayName: "Website" },
            ],
          },
        ],
      },
    ],
    "GET /admin/v1beta/properties/111/dataStreams": () => [
      200,
      { dataStreams: [{ type: "WEB_DATA_STREAM", webStreamData: { defaultUri: "https://app.other.example" } }] },
    ],
    "GET /admin/v1beta/properties/222/dataStreams": () => [
      200,
      { dataStreams: [{ type: "WEB_DATA_STREAM", webStreamData: { defaultUri: "https://www.example.com" } }] },
    ],
    "GET /admin/v1beta/properties/222/keyEvents": () => [200, { keyEvents: [{ eventName: "purchase" }] }],
    "POST /data/v1beta/properties/222:runReport": () => [
      200,
      {
        rows: [
          {
            dimensionValues: [{ value: "/pricing/" }],
            metricValues: [{ value: "120" }, { value: "80" }, { value: "4" }],
          },
          { dimensionValues: [{ value: "(not set)" }], metricValues: [{ value: "3" }, { value: "0" }] },
        ],
        rowCount: 2,
      },
    ],
    ...over,
  };
}
const fetchWith = (g, home, extra = {}) =>
  fetchGoogle({
    site: "https://www.example.com",
    days: 90,
    home,
    endpoints: g.endpoints,
    pageSize: 2,
    crawl: null,
    ...extra,
  });

test("fetch: Search Console data in gsc-import's shape, URL Inspection and sitemap findings, and GA4 organic sessions", async () => {
  const g = await fakeGoogle(apiRoutes()),
    home = tmp();
  store(home);
  try {
    const crawl = {
      pages: [
        { url: "http://localhost:3000/docs/", status: 200, depth: 1, linksIn: 4 },
        { url: "not a url", status: 200 },
        { url: "http://localhost:3000/hidden/", status: 200, noindex: true },
      ],
    };
    const r = await fetchWith(g, home, { crawl });
    assert.ok(
      r.inspection.some(i => i.url === "https://www.example.com/docs/"),
      "crawled key pages with no traffic are inspected on the live site",
    );
    assert.ok(!r.inspection.some(i => /hidden/.test(i.url)));
    assert.equal(r.source, "google");
    assert.equal(r.site, "https://www.example.com");
    assert.match(r.period, /^Last 90 days, \d{4}-\d\d-\d\d to \d{4}-\d\d-\d\d$/);
    assert.deepEqual(
      r.traffic["/pricing/"],
      { clicks: 12, impressions: 3000, ctr: 0.004, position: 2.2 },
      "http and www variants add up, like gsc-import",
    );
    assert.equal(r.traffic["/guide/"].position, 12.3);
    assert.equal(r.traffic["/elsewhere/"], undefined, "other subdomains of a domain property are left out");
    assert.deepEqual(r.queries, [{ query: "widgets", clicks: 9, impressions: 500, ctr: 0.018, position: 6.6 }]);
    assert.deepEqual(r.positions, { queries: 1, top3: 0, top10: 1, beyond: 0 }, "from the queries already read");
    assert.deepEqual(
      Object.keys(r.pageQueries).sort(),
      ["/a/", "/b/", "/pricing/"],
      "page+query rows are paged with startRow",
    );
    const pq = g.hits.filter(h => h.body.dimensions?.join() === "page,query").map(h => h.body.startRow);
    assert.deepEqual(pq, [0, 2]);

    const rules = Object.fromEntries(r.findings.map(f => [f.check, f]));
    assert.equal(rules["low-ctr"].rule, "INTENT-03", "gsc-import's findings logic runs on API data");
    assert.equal(rules["query-competition"].rule, "INTENT-02");
    assert.equal(rules["gsc-not-indexed"].rule, "CRAWL-02");
    assert.equal(rules["gsc-not-indexed"].severity, "high");
    assert.match(rules["gsc-not-indexed"].evidence[0].detail, /Crawled - currently not indexed/);
    assert.equal(rules["gsc-canonical-differs"].rule, "URL-04");
    assert.equal(rules["gsc-canonical-differs"].severity, "medium");
    assert.match(rules["gsc-canonical-differs"].evidence[0].detail, /plans/);
    assert.equal(rules["gsc-sitemap-errors"].rule, "MAP-01");
    assert.match(rules["gsc-sitemap-errors"].evidence[0].detail, /3 errors/);
    assert.deepEqual(
      r.findings.map(f => f.id),
      r.findings.map((_, i) => "G-" + String(i + 1).padStart(3, "0")),
    );

    const insp = r.inspection.find(i => i.url === "https://www.example.com/pricing/");
    assert.equal(insp.coverageState, "Submitted and indexed");
    assert.equal(insp.googleCanonical, "https://www.example.com/plans/");
    assert.equal(insp.userCanonical, "https://www.example.com/pricing/");
    assert.equal(insp.lastCrawlTime, "2026-11-12T08:00:00Z");
    assert.equal(insp.robotsTxtState, "ALLOWED");
    assert.ok(r.inspection.length <= 20);
    const inspected = g.hits.filter(h => h.path.endsWith(":inspect"));
    assert.ok(inspected.every(h => h.body.siteUrl === "sc-domain:example.com"));
    assert.deepEqual(r.sitemaps[0], {
      path: "https://www.example.com/sitemap.xml",
      lastSubmitted: "2026-11-01T00:00:00Z",
      lastDownloaded: "2026-11-10T00:00:00Z",
      isPending: false,
      errors: 3,
      warnings: 1,
    });

    assert.deepEqual(
      r.analytics,
      { "/pricing/": { sessions: 120, engaged: 80, keyEvents: 4 } },
      "the property whose website matches is picked",
    );
    const report = g.hits.find(h => h.path.endsWith(":runReport")).body;
    assert.equal(report.dimensionFilter.filter.stringFilter.value, "Organic Search");
    assert.deepEqual(
      report.metrics.map(m => m.name),
      ["sessions", "engagedSessions", "keyEvents"],
    );
    assert.match(
      r.period,
      new RegExp(report.dateRanges[0].startDate + " to " + report.dateRanges[0].endDate),
      "GA4 covers the same period",
    );
    assert.ok(g.hits.filter(h => h.path !== "/token").every(h => h.auth === "Bearer fresh"));
  } finally {
    await g.close();
  }
});

// Site search sends view_search_results with search_term.
// https://support.google.com/analytics/answer/9216061
test("fetch: GA4 site-search terms, most searched first; none is a note, not zero demand", async () => {
  const ga = rows => ({
    "POST /data/v1beta/properties/222:runReport": ({ body }) =>
      body.dimensions?.[0]?.name === "searchTerm"
        ? [200, { rows }]
        : [200, { rows: [{ dimensionValues: [{ value: "/a/" }], metricValues: [{ value: "5" }, { value: "4" }] }] }],
  });
  const term = (t, n) => ({ dimensionValues: [{ value: t }], metricValues: [{ value: String(n) }] });
  const g = await fakeGoogle(apiRoutes(ga([term("gift cards", 4), term("(not set)", 30), term("opening hours", 12)]))),
    home = tmp();
  store(home);
  try {
    const r = await fetchWith(g, home, { ga4Property: "222" });
    assert.deepEqual(r.siteSearch, [
      { term: "opening hours", searches: 12 },
      { term: "gift cards", searches: 4 },
    ]);
    const asked = g.hits.find(h => h.body.dimensions?.[0]?.name === "searchTerm").body;
    assert.deepEqual(asked.metrics, [{ name: "eventCount" }]);
    assert.deepEqual(asked.dimensionFilter.filter, {
      fieldName: "eventName",
      stringFilter: { matchType: "EXACT", value: "view_search_results" },
    });
  } finally {
    await g.close();
  }
  const none = await fakeGoogle(apiRoutes(ga([]))),
    home2 = tmp();
  store(home2);
  try {
    const r = await fetchWith(none, home2, { ga4Property: "222" });
    assert.deepEqual(r.siteSearch, []);
    assert.ok(
      r.notes.some(n => /site search/i.test(n) && /Enhanced measurement/.test(n)),
      r.notes.join("\n"),
    );
  } finally {
    await none.close();
  }
});

test("fetch: GA4's thresholding, (other) row, sampling and cut-short data become notes naming the reports", async () => {
  const meta = {
    landingPage: {
      subjectToThresholding: true,
      dataLossFromOtherRow: true,
      samplingMetadatas: [{ samplesReadCount: "250000", samplingSpaceSize: "1000000" }],
    },
    country: { subjectToThresholding: true, dataLossFromOtherRow: false },
    searchTerm: {
      dataTruncationReasons: [
        {
          dataTruncationType: "PROPERTY_DATA_RETENTION",
          dataTruncationMessage: "Data before 2026-03-01 is past the property's retention period.",
          dataTruncationDate: "2026-03-01",
        },
      ],
    },
  };
  const g = await fakeGoogle(
      apiRoutes({
        "POST /data/v1beta/properties/222:runReport": ({ body }) => [
          200,
          { rows: [], metadata: meta[body.dimensions?.[0]?.name] || { subjectToThresholding: false } },
        ],
      }),
    ),
    home = tmp();
  store(home);
  try {
    const r = await fetchWith(g, home, { ga4Property: "222" });
    const note = re => r.notes.find(n => re.test(n)) || "";
    assert.match(note(/threshold/), /the organic landing pages, the organic sessions by country\b/);
    assert.match(note(/"\(other\)"/), /the organic landing pages\b/);
    assert.doesNotMatch(note(/"\(other\)"/), /by country/);
    assert.match(note(/sampled/), /the organic landing pages \(25% of the events\)/);
    assert.match(note(/cut short/), /the site-search terms: Data before 2026-03-01 is past the property's retention/);
    assert.equal(r.notes.filter(n => /threshold/.test(n)).length, 1, "one note per kind");
  } finally {
    await g.close();
  }
  const clean = await fakeGoogle(apiRoutes()),
    home2 = tmp();
  store(home2);
  try {
    const r = await fetchWith(clean, home2, { ga4Property: "222" });
    assert.ok(!r.notes.some(n => /threshold|sampled|cut short|"\(other\)"/.test(n)), r.notes.join("\n"));
  } finally {
    await clean.close();
  }
});

test("fetch: GA4's key events are listed with the read-only sign-in; a property that marks none gets a note", async () => {
  const keyEvents = list => ({ "GET /admin/v1beta/properties/222/keyEvents": () => [200, list] });
  const g = await fakeGoogle(
      apiRoutes(
        keyEvents({
          keyEvents: [
            { name: "properties/222/keyEvents/1", eventName: "purchase" },
            { eventName: "generate_lead" },
            {},
          ],
        }),
      ),
    ),
    home = tmp();
  store(home);
  try {
    const r = await fetchWith(g, home, { ga4Property: "222" });
    assert.deepEqual(r.keyEventNames, ["purchase", "generate_lead"]);
    const asked = g.hits.find(h => h.path.endsWith("/keyEvents"));
    assert.equal(asked.method, "GET");
    assert.equal(asked.query.pageSize, "200");
    assert.equal(asked.auth, "Bearer fresh", "the analytics.readonly sign-in covers it");
    assert.ok(!r.notes.some(n => /key event/i.test(n)), r.notes.join("\n"));
  } finally {
    await g.close();
  }
  // An empty list comes back as {}: proto3 JSON leaves empty fields out.
  const none = await fakeGoogle(apiRoutes(keyEvents({}))),
    home2 = tmp();
  store(home2);
  try {
    const r = await fetchWith(none, home2, { ga4Property: "222" });
    assert.deepEqual(r.keyEventNames, []);
    const n = r.notes.find(x => /no key events/.test(x)) || "";
    assert.match(n, /property 222/);
    assert.match(n, /Admin → Data display → Events/);
  } finally {
    await none.close();
  }
  const noGa = await fakeGoogle(apiRoutes()),
    home3 = tmp();
  store(home3, { scope: SC });
  try {
    const r = await fetchWith(noGa, home3, { ga4Property: "222" });
    assert.equal(r.keyEventNames, null);
    assert.ok(!noGa.hits.some(h => h.path.endsWith("/keyEvents")));
  } finally {
    await noGa.close();
  }
});

test("fetch: pages with 10 or more search clicks and no GA4 organic landing are listed, files left out", async () => {
  const SA = "POST /webmasters/v3/sites/sc-domain:example.com/searchAnalytics/query",
    base = apiRoutes()[SA];
  const rows = [
    PAGE("https://www.example.com/a/", 50, 1000, 2),
    PAGE("https://www.example.com/caf%C3%A9/", 30, 600, 3),
    PAGE("https://www.example.com/b/?ref=x", 20, 500, 3),
    PAGE("https://www.example.com/guide.pdf", 40, 900, 2),
    PAGE("https://www.example.com/few/", 9, 300, 5),
    PAGE("https://www.example.com/lost/", 12, 300, 5),
  ];
  const routes = (landing, rowCount = landing.length) =>
    apiRoutes({
      [SA]: hit =>
        hit.body.dimensions.join() === "page" && !isBefore(hit.body)
          ? [200, { rows: rows.slice(hit.body.startRow || 0, (hit.body.startRow || 0) + hit.body.rowLimit) }]
          : base(hit),
      "POST /data/v1beta/properties/222:runReport": ({ body }) => [
        200,
        body.dimensions?.[0]?.name === "landingPage"
          ? {
              rows: landing.map(p => ({
                dimensionValues: [{ value: p }],
                metricValues: [{ value: "5" }, { value: "4" }, { value: "0" }],
              })),
              rowCount,
            }
          : { rows: [] },
      ],
    });
  const run = async (r, extra = {}) => {
    const g = await fakeGoogle(r),
      home = tmp();
    store(home, extra);
    try {
      return await fetchWith(g, home, { ga4Property: "222" });
    } finally {
      await g.close();
    }
  };
  // GA4 gives /a without the slash, /café/ decoded and /b/ without its query string.
  const r = await run(routes(["/a", "/café/", "/b/"]));
  assert.deepEqual(r.missingVisits, { minClicks: 10, count: 1, pages: [{ path: "/lost/", clicks: 12 }] });
  const n = r.notes.find(x => /no organic sessions landing/.test(x)) || "";
  assert.match(n, /1 page\(s\) with 10 or more clicks from Google Search \(our own line\)/);
  assert.match(n, /\/lost\/ \(12 clicks\)/);
  assert.match(n, /cookies/);
  assert.match(n, /canonical/);
  assert.doesNotMatch(n, /no organic sessions in this period/);

  const none = await run(routes([]));
  assert.deepEqual(
    none.missingVisits.pages.map(p => p.path),
    ["/a/", "/caf%C3%A9/", "/b/?ref=x", "/lost/"],
  );
  assert.ok(none.notes.some(x => /Google Analytics recorded no organic sessions in this period/.test(x)));

  assert.equal((await run(routes(["/a"], 30000))).missingVisits, null, "GA4's landing pages were cut short");
  assert.equal((await run(routes([]), { scope: SC })).missingVisits, null, "Google Analytics wasn't read");
});

test("fetch: an expired token is refreshed first and saved; a 401 refreshes once and retries", async () => {
  const g = await fakeGoogle(
    apiRoutes({
      "GET /webmasters/v3/sites": ({ auth }) =>
        auth === "Bearer fresh"
          ? [200, { siteEntry: [{ siteUrl: "sc-domain:example.com", permissionLevel: "siteOwner" }] }]
          : [401, { error: { code: 401, message: "Invalid Credentials" } }],
    }),
  );
  try {
    const home = tmp();
    store(home, { access_token: "old", expires_at: Date.now() - 1000 });
    const ino = statSync(tokenPath(home), { bigint: true }).ino;
    await fetchWith(g, home, { ga4Property: "222" });
    assert.equal(g.hits[0].path, "/token", "refreshed before the first call");
    assert.deepEqual(g.hits[0].body, {
      grant_type: "refresh_token",
      refresh_token: "r1",
      client_id: "own-id",
      client_secret: "own-secret",
    });
    assert.notEqual(
      statSync(tokenPath(home), { bigint: true }).ino,
      ino,
      "saved as a new file renamed over the old one",
    );
    assert.deepEqual(readdirSync(join(home, ".seo-supervisor")), ["google.json"], "no temp file left behind");
    assert.equal(stored(home).access_token, "fresh");
    assert.equal(stored(home).refresh_token, "r1", "the refresh token is kept");
    assert.ok(stored(home).expires_at > Date.now());

    g.hits.length = 0;
    const home2 = tmp();
    store(home2, { access_token: "revoked-server-side" });
    await fetchWith(g, home2, { ga4Property: "222" });
    assert.deepEqual(
      g.hits.slice(0, 3).map(h => h.path),
      ["/webmasters/v3/sites", "/token", "/webmasters/v3/sites"],
    );

    g.hits.length = 0;
    const home3 = tmp();
    store(home3, { client: { id: "own-id" }, access_token: "old", expires_at: Date.now() - 1000 });
    await fetchWith(g, home3, { ga4Property: "222" });
    assert.deepEqual(
      g.hits[0].body,
      { grant_type: "refresh_token", refresh_token: "r1", client_id: "own-id" },
      "no client_secret=undefined when the client has no secret",
    );
  } finally {
    await g.close();
  }
});

test("fetch: the only GA4 property is used only when its web stream is this site", async () => {
  const g = await fakeGoogle(
    apiRoutes({
      "GET /admin/v1beta/accountSummaries": () => [
        200,
        {
          accountSummaries: [
            {
              account: "accounts/1",
              displayName: "Acme",
              propertySummaries: [{ property: "properties/111", displayName: "Old app" }],
            },
          ],
        },
      ],
    }),
  );
  const home = tmp();
  store(home);
  try {
    const r = await fetchWith(g, home);
    assert.equal(r.properties.analytics, null);
    assert.deepEqual(r.analytics, {});
    assert.equal(
      g.hits.some(h => h.path.endsWith(":runReport")),
      false,
      "another site's visits aren't read",
    );
    assert.ok(
      r.notes.some(n => /Old app \(111\)/.test(n) && /www\.example\.com/.test(n) && /--ga4-property/.test(n)),
      r.notes.join("\n"),
    );
  } finally {
    await g.close();
  }
});

test("fetch: only real exclusions are not-indexed findings; unknown-to-Google and redirecting pages are notes", async () => {
  const base = apiRoutes()["POST /v1/urlInspection/index:inspect"];
  const g = await fakeGoogle(
    apiRoutes({
      "POST /v1/urlInspection/index:inspect": hit => {
        const p = new URL(hit.body.inspectionUrl).pathname,
          state = { "/docs/": "URL is unknown to Google", "/a/": "Page with redirect" }[p];
        return state
          ? [200, { inspectionResult: { indexStatusResult: { verdict: "NEUTRAL", coverageState: state } } }]
          : base(hit);
      },
    }),
  );
  const home = tmp();
  store(home);
  try {
    const r = await fetchWith(g, home, {
      crawl: { pages: [{ url: "http://localhost:3000/docs/", status: 200, depth: 1 }] },
    });
    const f = r.findings.find(x => x.check === "gsc-not-indexed");
    assert.deepEqual(
      f.evidence.map(e => e.url),
      ["https://www.example.com/b/"],
    );
    assert.match(f.title, /^1 key page/);
    assert.ok(
      r.notes.some(n => /unknown to Google/.test(n) && n.includes("https://www.example.com/docs/")),
      r.notes.join("\n"),
    );
    assert.ok(
      r.notes.some(n => /Page with redirect/.test(n) && n.includes("https://www.example.com/a/")),
      r.notes.join("\n"),
    );
  } finally {
    await g.close();
  }
});

test("each reason Google gives for leaving a page out is labelled fix, check or expected against the live crawl", () => {
  const at = (coverageState, live, more = {}) =>
    indexLabel(
      { coverageState, lastCrawlTime: "2026-10-02T08:00:00Z", referringUrls: [], sitemap: [], ...more },
      live,
      more.hadClicks ?? false,
    );
  const page = (more = {}) => ({ status: 200, noindex: false, inSitemap: false, linksIn: 0, ...more });
  const cases = [
    ["Excluded by 'noindex' tag", page({ noindex: true }), {}, "expected", /says noindex on the live site too/],
    ["Excluded by 'noindex' tag", page({ noindex: true, inSitemap: true }), {}, "fix", /sitemap lists it/],
    ["Excluded by 'noindex' tag", page(), {}, "check", /no longer says noindex.*older than the fix.*2026-10-02/],
    ["Excluded by 'noindex' tag", null, {}, "check", /didn't reach/],
    ["Not found (404)", null, {}, "expected", /neither the sitemap/],
    ["Not found (404)", { status: 404 }, { hadClicks: true }, "check", /had clicks/],
    ["Not found (404)", { status: 404 }, { referringUrls: ["https://www.example.com/x/"] }, "fix", /Google knows/],
    ["Not found (404)", { status: 404 }, { sitemap: ["https://www.example.com/sitemap.xml"] }, "fix", /sitemap/],
    ["Not found (404)", page({ linksIn: 3 }), {}, "check", /answers 200 on the live site now/],
    ["Soft 404", page(), {}, "fix", /empty or error page/],
    ["Server error (5xx)", { status: 500 }, {}, "fix", /server answered with an error/],
    ["Server error (5xx)", page(), {}, "check", /passing error/],
    ["Redirect error", { status: 301, redirected: true }, {}, "fix", /redirect is broken/],
    ["Blocked due to access forbidden (403)", { status: 403 }, {}, "fix", /refused Googlebot/],
    ["Blocked by robots.txt", page(), {}, "expected", /usually on purpose/],
    ["Blocked by robots.txt", page({ inSitemap: true }), {}, "fix", /robots\.txt blocks a page the sitemap lists/],
    ["Page with redirect", { status: 301, redirected: true }, {}, "expected", /indexes the page it points to/],
    ["Page with redirect", page(), {}, "check", /doesn't redirect on the live site now/],
    ["Alternate page with proper canonical tag", page(), {}, "expected", /names another page as its canonical/],
    [
      "Duplicate, Google chose different canonical than user",
      page(),
      { googleCanonical: "https://www.example.com/plans/" },
      "check",
      /copy of https:\/\/www\.example\.com\/plans\//,
    ],
    ["Crawled - currently not indexed", page({ inSitemap: true }), {}, "fix", /left it out/],
    ["Crawled - currently not indexed", null, { hadClicks: true }, "fix", /left it out/],
    ["Discovered - currently not indexed", null, {}, "check", /little value/],
    ["URL is unknown to Google", page(), {}, "check", /hasn't found it yet/],
    ["Something new", page(), {}, "check", /"Something new"/],
  ];
  for (const [state, live, more, label, why] of cases) {
    const r = at(state, live, more);
    assert.equal(r.label, label, `${state} with ${JSON.stringify(live)}`);
    assert.match(r.why, why, `${state} with ${JSON.stringify(live)}`);
  }
  assert.equal(
    indexLabel(
      { coverageState: "Indexed? no", indexingState: "BLOCKED_BY_HTTP_HEADER" },
      page({ noindex: true }),
      false,
    ).label,
    "expected",
    "a noindex header counts as noindex",
  );
});

test("fetch: pages that lost clicks are inspected first, and each not-indexed page is labelled with why", async () => {
  const base = apiRoutes()["POST /v1/urlInspection/index:inspect"];
  const states = {
    "/gone/": { coverageState: "Not found (404)", pageFetchState: "NOT_FOUND" },
    "/docs/": { coverageState: "Excluded by 'noindex' tag", indexingState: "BLOCKED_BY_META_TAG" },
    "/guide/": { coverageState: "Excluded by 'noindex' tag", indexingState: "BLOCKED_BY_META_TAG" },
    "/a/": { coverageState: "Page with redirect" },
  };
  const g = await fakeGoogle(
    apiRoutes({
      "POST /v1/urlInspection/index:inspect": hit => {
        const s = states[new URL(hit.body.inspectionUrl).pathname];
        return s ? [200, { inspectionResult: { indexStatusResult: { verdict: "NEUTRAL", ...s } } }] : base(hit);
      },
    }),
  );
  const home = tmp();
  store(home);
  try {
    const crawl = {
      pages: [
        { url: "http://localhost:3000/docs/", status: 200, depth: 1, noindex: false, linksIn: 2 },
        { url: "http://localhost:3000/guide/", status: 200, depth: 2, noindex: true, inSitemap: true, linksIn: 1 },
      ],
      errors: [{ url: "http://localhost:3000/gone/", status: 404 }],
      redirects: [{ from: "http://localhost:3000/a/", to: "http://localhost:3000/new-a/", status: 301 }],
    };
    const r = await fetchWith(g, home, { crawl });
    const inspected = g.hits.filter(h => h.path.endsWith(":inspect")).map(h => new URL(h.body.inspectionUrl).pathname);
    assert.deepEqual(
      inspected.slice(0, 4),
      ["/pricing/", "/gone/", "/b/", "/"],
      "the pages that lost the most clicks since the period before come first",
    );
    const of = p => r.inspection.find(i => new URL(i.url).pathname === p);
    assert.equal(of("/gone/").label, "check");
    assert.match(of("/gone/").why, /had clicks/, "nothing links to it, but it lost its search clicks");
    assert.equal(of("/a/").label, "expected");
    assert.equal(of("/guide/").label, "fix");
    assert.equal(of("/docs/").label, "check");
    assert.equal(of("/pricing/").label, null, "indexed pages get no label");
    const f = r.findings.find(x => x.check === "gsc-not-indexed");
    assert.deepEqual(f.evidence.map(e => e.url).sort(), [
      "https://www.example.com/b/",
      "https://www.example.com/guide/",
    ]);
    assert.match(f.evidence.find(e => /guide/.test(e.url)).detail, /noindex.*sitemap lists it/);
    assert.ok(
      r.notes.some(n => /as expected/.test(n) && n.includes("https://www.example.com/a/")),
      r.notes.join("\n"),
    );
    assert.ok(
      r.notes.some(n => /need a look/.test(n) && n.includes("https://www.example.com/docs/") && /older/.test(n)),
      r.notes.join("\n"),
    );
  } finally {
    await g.close();
  }
});

// A daily series from..to with clicks per day; the weekday swing keeps it from being flat.
const series = (days, clicksOf) =>
  Array.from({ length: days }, (_, i) => {
    const date = daysAgo(days + 2 - i);
    return { date, clicks: Math.round(clicksOf(date, i) * [1, 1.1, 0.9, 1.05, 0.95, 0.8, 1.2][i % 7]) };
  });
test("the day a drop started is the split into the two most different daily averages, kept only when it lasts", () => {
  const drop = series(180, (_, i) => (i < 140 ? 100 : 50));
  const r = dropStartOf(drop);
  assert.equal(r.date, drop[140].date);
  assert.deepEqual(r.before.from, drop[0].date);
  assert.deepEqual(r.after.to, drop[179].date);
  assert.ok(r.before.perDay > 95 && r.after.perDay < 55, JSON.stringify(r));
  assert.equal(
    dropStartOf(series(180, (_, i) => (i < 140 || i > 170 ? 100 : 50))),
    null,
    "recovered: the last week is back",
  );
  assert.equal(dropStartOf(series(180, () => 100)), null, "no drop");
  assert.equal(dropStartOf(series(180, (_, i) => (i < 170 ? 1 : 0))), null, "fewer than 20 clicks lost");
  assert.equal(dropStartOf(series(180, (_, i) => (i < 140 ? 100 : 80))), null, "less than 30% lost");
  assert.equal(dropStartOf(series(20, () => 5)), null, "too short");
});

test("a drop's start is lined up with Google's updates, data anomalies and crawls within 3 days", () => {
  const updates = {
    from: "2026-01-01",
    to: "2026-11-20",
    updates: [
      { name: "March 2026 core update", start: "2026-03-05", end: "2026-03-19", url: "https://x.example/core" },
      { name: "Rolling", start: "2026-05-01", end: null, url: null },
      { name: "Too far", start: "2026-04-10", end: "2026-04-20", url: null },
    ],
  };
  assert.deepEqual(dropNear("2026-04-28", updates, ["2026-04-25", "2026-04-24", "2026-05-01", "2026-05-02"]), [
    { kind: "update", from: "2026-05-01", to: null, what: "Rolling", url: null },
    {
      kind: "anomaly",
      from: "2025-05-13",
      to: "2026-04-27",
      what: anomaliesIn("2026-04-27", "2026-04-27")[0].what,
      url: "https://support.google.com/webmasters/answer/6211453",
    },
    { kind: "crawl", from: "2026-04-25", to: "2026-04-25", what: "a crawl of this site", url: null },
    { kind: "crawl", from: "2026-05-01", to: "2026-05-01", what: "a crawl of this site", url: null },
  ]);
  assert.deepEqual(
    dropNear("2026-03-22", null, []).map(x => x.kind),
    ["anomaly"],
    "no list of updates: only what's known",
  );
});

test("fetch: the day clicks dropped, read from the daily series, with what happened near it and a note", async () => {
  const SITE = "/webmasters/v3/sites/sc-domain:example.com",
    base = apiRoutes()[`POST ${SITE}/searchAnalytics/query`];
  const drop = daysAgo(40);
  const g = await fakeGoogle(
    apiRoutes({
      [`POST ${SITE}/searchAnalytics/query`]: hit => {
        const b = hit.body;
        if (b.dimensions.join() !== "date") return base(hit);
        const rows = [];
        for (let t = Date.parse(b.startDate); t <= Date.parse(b.endDate); t += 864e5) {
          const d = new Date(t).toISOString().slice(0, 10);
          if (d !== daysAgo(100)) rows.push({ keys: [d], clicks: d < drop ? 120 : 60, impressions: 3000 });
        }
        return [200, { rows }];
      },
    }),
  );
  const home = tmp();
  store(home);
  try {
    const updates = {
      from: daysAgo(200),
      to: daysAgo(0),
      updates: [{ name: "Some core update", start: daysAgo(42), end: daysAgo(30), url: "https://x.example/u" }],
    };
    const r = await fetchWith(g, home, { updates, crawlDates: [daysAgo(38), daysAgo(90)] });
    assert.equal(r.dropStart.date, drop);
    assert.equal(r.dropStart.before.from, daysAgo(182), "the period before and this one, day by day");
    assert.equal(r.dropStart.after.to, daysAgo(3));
    assert.deepEqual(
      r.dropStart.near.map(x => [x.kind, x.from]),
      [
        ["update", daysAgo(42)],
        ["crawl", daysAgo(38)],
      ],
    );
    assert.equal(r.dropStart.updatesChecked, true);
    const asked = g.hits.find(h => h.body.dimensions?.join() === "date").body;
    assert.equal(asked.type, "web");
    const note = r.notes.find(n => /dropped/.test(n));
    assert.match(note, new RegExp(`around ${drop}`));
    assert.match(note, /Some core update/);
    assert.match(note, /not cause/);
    const none = await fetchWith(g, home);
    assert.equal(none.dropStart.updatesChecked, false);
    assert.ok(
      none.notes.some(n => /dropped/.test(n) && /google-updates\.mjs/.test(n)),
      none.notes.join("\n"),
    );
  } finally {
    await g.close();
  }
});

test("fetch from the CLI lines a drop up with google-updates.json beside it and the crawls filed in history", async () => {
  const SITE = "/webmasters/v3/sites/sc-domain:example.com",
    base = apiRoutes()[`POST ${SITE}/searchAnalytics/query`];
  const drop = daysAgo(40);
  const g = await fakeGoogle(
    apiRoutes({
      [`POST ${SITE}/searchAnalytics/query`]: hit => {
        const b = hit.body;
        if (b.dimensions.join() !== "date") return base(hit);
        const rows = [];
        for (let t = Date.parse(b.startDate); t <= Date.parse(b.endDate); t += 864e5) {
          const d = new Date(t).toISOString().slice(0, 10);
          rows.push({ keys: [d], clicks: d < drop ? 120 : 60, impressions: 3000 });
        }
        return [200, { rows }];
      },
    }),
  );
  const home = tmp(),
    dir = tmp();
  store(home);
  try {
    mkdirSync(join(dir, "seo-audit", "history"), { recursive: true });
    writeFileSync(join(dir, "seo-audit", "history", `${daysAgo(41)}-seo-crawl.json`), "{}");
    writeFileSync(
      join(dir, "seo-audit", "seo-crawl.json"),
      JSON.stringify({ crawledAt: new Date().toISOString(), pages: [] }),
    );
    writeFileSync(
      join(dir, "seo-audit", "google-updates.json"),
      JSON.stringify({
        googleUpdates: {
          from: daysAgo(90),
          to: daysAgo(0),
          updates: [{ name: "Some core update", start: daysAgo(39), end: daysAgo(30), url: null }],
        },
      }),
    );
    await node([CLI, "fetch", "--site", "https://www.example.com"], { env: { ...homeEnv(home), ...g.env }, cwd: dir });
    const r = JSON.parse(readFileSync(join(dir, "seo-audit", "google.json"), "utf8"));
    assert.deepEqual(
      r.dropStart.near.map(x => [x.kind, x.from]),
      [
        ["update", daysAgo(39)],
        ["crawl", daysAgo(41)],
      ],
    );
  } finally {
    await g.close();
  }
});

test("fetch: a note says when Search Console rows hit the 25,000-row cap", async () => {
  const SITE = "/webmasters/v3/sites/sc-domain:example.com";
  const many = Array.from({ length: 25000 }, (_, i) => ({
    keys: ["q" + i],
    clicks: 0,
    impressions: 1,
    ctr: 0,
    position: 50,
  }));
  const g = await fakeGoogle(
    apiRoutes({
      [`POST ${SITE}/searchAnalytics/query`]: ({ body }) => [
        200,
        { rows: body.dimensions.join() === "query" ? many.slice(body.startRow, body.startRow + body.rowLimit) : [] },
      ],
    }),
  );
  const home = tmp();
  store(home);
  try {
    const r = await fetchWith(g, home, { pageSize: 25000, ga4Property: "222" });
    assert.equal(r.queries.length, 25000);
    assert.ok(
      r.notes.some(n => /25,000/.test(n) && /quer/.test(n)),
      r.notes.join("\n"),
    );
    assert.ok(!r.notes.some(n => /25,000/.test(n) && /pages/.test(n)), "only the capped list is named");
  } finally {
    await g.close();
  }
});

test("fetch: a 403 explains the account has no access to the property; a 429 is retried twice, then noted", async () => {
  const SITE = "/webmasters/v3/sites/sc-domain:example.com";
  let busy = 0;
  const g = await fakeGoogle(
    apiRoutes({
      [`POST ${SITE}/searchAnalytics/query`]: () => [
        403,
        {
          error: {
            code: 403,
            message: "User does not have sufficient permission for site 'sc-domain:example.com'.",
            status: "PERMISSION_DENIED",
          },
        },
      ],
    }),
  );
  const home = tmp();
  store(home);
  try {
    await assert.rejects(fetchWith(g, home), e => {
      assert.match(e.message, /doesn't have access to sc-domain:example\.com/);
      assert.match(e.message, /Users and permissions/);
      return true;
    });
  } finally {
    await g.close();
  }

  const g2 = await fakeGoogle(
    apiRoutes({
      "POST /data/v1beta/properties/222:runReport": () =>
        busy++ < 5 ? [429, { error: { code: 429, message: "Quota exceeded" } }, { "retry-after": "0" }] : [200, {}],
    }),
  );
  try {
    const r = await fetchWith(g2, home, { ga4Property: "222" });
    assert.equal(g2.hits.filter(h => h.path.endsWith(":runReport")).length, 3, "retried twice");
    assert.ok(
      r.notes.some(n => /too many requests/i.test(n) && /Analytics/.test(n)),
      r.notes.join("\n"),
    );
    assert.deepEqual(r.analytics, {});
    assert.ok(Object.keys(r.traffic).length, "the rest of the pull still lands");
  } finally {
    await g2.close();
  }
});

test("fetch: no matching property, no sitemap and no analytics scope are explained plainly", async () => {
  const g = await fakeGoogle(
    apiRoutes({ [`GET /webmasters/v3/sites/sc-domain:example.com/sitemaps`]: () => [200, {}] }),
  );
  const home = tmp();
  store(home, { scope: SC });
  try {
    await assert.rejects(
      fetchWith(g, home, { site: "https://www.nothere.com" }),
      e => /isn't in the Search Console properties/.test(e.message) && /sc-domain:example\.com/.test(e.message),
    );
    const r = await fetchWith(g, home);
    assert.ok(r.notes.some(n => /No sitemap is submitted/.test(n)));
    assert.ok(r.notes.some(n => /Google Analytics wasn't included/.test(n)));
    assert.equal(
      g.hits.some(h => h.path.startsWith("/admin") || h.path.startsWith("/data")),
      false,
    );
  } finally {
    await g.close();
  }
});

test("fetch: pages with clicks that the crawl found dead are a finding; unreached ones under a capped crawl are a note", async () => {
  const g = await fakeGoogle(apiRoutes()),
    home = tmp();
  store(home);
  try {
    const L = "http://localhost:3000";
    const crawl = {
      stats: { capped: true },
      pages: [{ url: L + "/", status: 200 }],
      errors: [{ url: L + "/a/", status: 404 }],
    };
    const r = await fetchWith(g, home, { crawl });
    const dead = r.findings.find(f => f.check === "search-page-dead");
    assert.deepEqual(
      dead?.evidence.map(e => [e.url, e.detail]),
      [["https://www.example.com/a/", "answers 404 · 50 clicks in Search Console"]],
    );
    assert.ok(!r.findings.some(f => f.check === "search-page-unreached"));
    assert.ok(
      r.notes.some(n =>
        /page\(s\) that show in Google Search weren't reached by the crawl, which stopped at --max/.test(n),
      ),
      r.notes.join("\n"),
    );
  } finally {
    await g.close();
  }
});

test("fetch: two pages sharing a brand search aren't competing pages", async () => {
  const g = await fakeGoogle(apiRoutes()),
    home = tmp();
  store(home);
  try {
    const competing = async extra =>
      (await fetchWith(g, home, { ga4Property: "222", ...extra })).findings.some(f => f.check === "query-competition");
    assert.equal(await competing({}), true);
    assert.equal(await competing({ brand: "Widgets" }), false);
  } finally {
    await g.close();
  }
});

test("fetch from the CLI writes seo-audit/google.json", async () => {
  const g = await fakeGoogle(apiRoutes()),
    home = tmp(),
    dir = tmp();
  store(home);
  try {
    const { stdout } = await node(
      [
        CLI,
        "fetch",
        "--site",
        "https://www.example.com",
        "--days",
        "28",
        "--ga4-property",
        "222",
        "--out",
        join(dir, "google.json"),
      ],
      { env: { ...homeEnv(home), ...g.env }, cwd: dir },
    );
    const r = JSON.parse(readFileSync(join(dir, "google.json"), "utf8"));
    assert.deepEqual(Object.keys(r), [
      "source",
      "site",
      "properties",
      "period",
      "traffic",
      "queries",
      "positions",
      "siteTotals",
      "pageQueries",
      "clickGain",
      "trafficChange",
      "newQueries",
      "lostQueries",
      "slippingQueries",
      "searchTypes",
      "searchAppearance",
      "neverShown",
      "dropStart",
      "yearly",
      "byDevice",
      "byCountry",
      "changeBy",
      "brandSplit",
      "inspection",
      "sitemaps",
      "analytics",
      "analyticsDetail",
      "siteSearch",
      "keyEventNames",
      "missingVisits",
      "aiReports",
      "anomalies",
      "findings",
      "notes",
    ]);
    assert.match(r.period, /^Last 28 days/);
    assert.match(stdout, /wrote/);
  } finally {
    await g.close();
  }
});

test("fetch from the CLI files the search history beside the crawls, compares years, and never replaces a file it can't read", async () => {
  const SITE = "/webmasters/v3/sites/sc-domain:example.com",
    base = apiRoutes()[`POST ${SITE}/searchAnalytics/query`];
  const g = await fakeGoogle(
      apiRoutes({
        [`POST ${SITE}/searchAnalytics/query`]: hit => {
          const b = hit.body;
          if (b.dimensions.join() !== "date") return base(hit);
          const rows = [];
          for (let t = Date.parse(b.startDate); t <= Date.parse(b.endDate); t += 864e5)
            rows.push({ keys: [new Date(t).toISOString().slice(0, 10)], clicks: 10, impressions: 300, position: 3 });
          return [200, { rows }];
        },
      }),
    ),
    home = tmp(),
    dir = tmp(),
    file = join(dir, "seo-audit", "history", "search-console-example.com.json"),
    run = () =>
      node([CLI, "fetch", "--site", "https://www.example.com", "--days", "28"], {
        env: { ...homeEnv(home), ...g.env },
        cwd: dir,
      });
  store(home);
  try {
    const { stdout } = await run();
    const h = JSON.parse(readFileSync(file, "utf8")),
      r = JSON.parse(readFileSync(join(dir, "seo-audit", "google.json"), "utf8"));
    assert.equal(h.site, "https://www.example.com");
    assert.ok(Object.keys(h.months).length >= 14, Object.keys(h.months).join());
    assert.equal(r.history, undefined, "google.json doesn't carry the history");
    assert.deepEqual(
      r.yearly.years.map(y => y.clicks),
      [280, 280],
    );
    assert.match(stdout, /search history: .*search-console-example\.com\.json/);
    writeFileSync(file, "{ half a fi");
    const again = await run();
    assert.equal(readFileSync(file, "utf8"), "{ half a fi");
    assert.match(again.stdout, /note: .*search-console-example\.com\.json.*can't be read/);
  } finally {
    await g.close();
  }
});

test("index from the CLI asks about the whole site, leaves out what Google showed lately, and goes on in a later run", async () => {
  const g = await fakeGoogle(apiRoutes()),
    home = tmp(),
    dir = tmp(),
    out = join(dir, "seo-audit", "google-index.json"),
    run = (...more) =>
      node([CLI, "index", "--site", "https://www.example.com", ...more], {
        env: { ...homeEnv(home), ...g.env },
        cwd: dir,
      });
  store(home);
  try {
    mkdirSync(join(dir, "seo-audit"));
    const pages = ["/", "/a/", "/new/", "/b-side/", "/b/"].map(p => ({
      url: `https://www.example.com${p}`,
      status: 200,
      inSitemap: true,
    }));
    writeFileSync(
      join(dir, "seo-audit", "seo-crawl.json"),
      JSON.stringify({ startUrl: "https://www.example.com/", pages }),
    );
    const asked = () =>
      g.hits.filter(h => /index:inspect/.test(h.path)).map(h => new URL(h.body.inspectionUrl).pathname);
    const { stdout } = await run("--max", "1");
    assert.deepEqual(asked(), ["/new/"], "/, /a/ and /b/ had impressions in the last 28 days");
    assert.deepEqual(JSON.parse(readFileSync(out, "utf8")).counts, {
      pages: 5,
      shown: 3,
      checked: 1,
      indexed: 4,
      notIndexed: 0,
      left: 1,
    });
    assert.match(stdout, /5 pages: 4 in Google .*0 not.*1 not asked yet/);
    assert.match(stdout, /note: 1 page/);
    await run();
    assert.deepEqual(asked(), ["/new/", "/b-side/"]);
    await assert.rejects(run("--max", "5000"), e => e.code === 2 && /2,000/.test(e.stderr));
    await assert.rejects(run("--crawl", "nowhere.json"), e => e.code === 2 && /nowhere\.json/.test(e.stderr));
  } finally {
    await g.close();
  }
});

test("fetch: clicks and impressions from Google's AI features, by page and by day, in the AI report's shape", async () => {
  const g = await fakeGoogle(apiRoutes()),
    home = tmp();
  store(home);
  try {
    const r = await fetchWith(g, home);
    assert.deepEqual(r.aiReports.google, {
      clicks: 30,
      impressions: 2000,
      pages: { "/a/": { impressions: 1300, clicks: 21 }, "/b/": { impressions: 700, clicks: 9 } },
      daily: [
        { date: "2026-11-01", clicks: 3, impressions: 200 },
        { date: "2026-11-02", clicks: 4, impressions: 300 },
      ],
      from: r.aiReports.google.from,
      source: "search-console-api",
    });
    const asked = g.hits
      .filter(h => h.body?.scope === "generativeAi")
      .map(h => [h.body.type, h.body.dimensions.join()]);
    assert.deepEqual(asked, [
      ["web", ""],
      ["web", "page"],
      ["web", "date"],
    ]);
    const long = await fetchWith(g, home, { days: 480 });
    assert.equal(long.aiReports.google.from, "2026-05-18", "Google has this data from 18 May 2026 only");
    assert.match(long.notes.join(), /AI features[^.]* from 18 May 2026/);
  } finally {
    await g.close();
  }
});

test("fetch: no AI rows means no AI report, not a report of zero", async () => {
  const SITE = "/webmasters/v3/sites/sc-domain:example.com",
    base = apiRoutes()[`POST ${SITE}/searchAnalytics/query`];
  const g = await fakeGoogle(
      apiRoutes({
        [`POST ${SITE}/searchAnalytics/query`]: hit => (hit.body.scope ? [200, {}] : base(hit)),
      }),
    ),
    home = tmp();
  store(home);
  try {
    assert.equal((await fetchWith(g, home)).aiReports, null);
  } finally {
    await g.close();
  }
});

test("fetch: image, video, news, Google News and Discover totals and top pages, only for the types with data", async () => {
  const g = await fakeGoogle(apiRoutes()),
    home = tmp();
  store(home);
  try {
    const r = await fetchWith(g, home, { ga4Property: "222" });
    assert.deepEqual(
      r.searchTypes,
      {
        image: { clicks: 12, impressions: 900, pages: { "/a/": { clicks: 8, impressions: 500 } } },
        news: { clicks: 0, impressions: 40, pages: {} },
        discover: { clicks: 300, impressions: 9000, pages: { "/b/": { clicks: 250, impressions: 7000 } } },
      },
      "other subdomains are left out of the pages, as in traffic",
    );
    const typed = g.hits.filter(h => h.body.type && h.body.type !== "web");
    assert.deepEqual([...new Set(typed.map(h => h.body.type))].sort(), [
      "discover",
      "googleNews",
      "image",
      "news",
      "video",
      "webMultimodal",
    ]);
    assert.ok(
      typed.every(h => ["", "page"].includes(h.body.dimensions.join())),
      "only totals and pages, which every type allows (no query for Discover or News)",
    );
    assert.equal(
      typed.filter(h => ["video", "googleNews"].includes(h.body.type) && h.body.dimensions.length).length,
      0,
      "no pages asked for a type with no data",
    );
    const now = g.hits.find(x => x.body.dimensions?.join() === "page").body.endDate;
    assert.ok(
      typed.every(h => h.body.endDate === now || (isBefore(h.body) && !h.body.dimensions.length)),
      "the same period, and only each type's total for the period before",
    );
  } finally {
    await g.close();
  }
});

test("fetch: rich results by search appearance, read alone first, then each type's top pages with a filter", async () => {
  const g = await fakeGoogle(apiRoutes()),
    home = tmp();
  store(home);
  try {
    const r = await fetchWith(g, home);
    assert.deepEqual(
      r.searchAppearance,
      {
        REVIEW_SNIPPET: {
          clicks: 30,
          impressions: 900,
          pages: { "/a/": { clicks: 21, impressions: 550 }, "/b/": { clicks: 9, impressions: 350 } },
        },
        VIDEO: { clicks: 2, impressions: 100, pages: { "/guide/": { clicks: 2, impressions: 100 } } },
      },
      "most clicks first; www and apex add up; other subdomains and types with no impressions are left out",
    );
    const sa = g.hits.filter(h => h.path.endsWith("/searchAnalytics/query"));
    assert.ok(
      sa.filter(h => h.body.dimensions.includes("searchAppearance")).every(h => h.body.dimensions.length === 1),
      "Google doesn't allow searchAppearance beside another dimension",
    );
    // The reads filtered by a search appearance.
    const filtered = sa.filter(h =>
      h.body.dimensionFilterGroups?.[0]?.filters?.some(f => f.dimension === "searchAppearance"),
    );
    assert.deepEqual(
      filtered.map(h => [h.body.dimensions.join(), h.body.dimensionFilterGroups[0].filters[0].expression]),
      [
        ["page", "REVIEW_SNIPPET"],
        ["page", "VIDEO"],
      ],
    );
    assert.equal(filtered[0].body.type, "web");
  } finally {
    await g.close();
  }
});

test("fetch: indexable sitemap pages with no impressions, fewest links in first, and none when the pages were cut at 25,000", async () => {
  const page = (path, extra = {}) => ({
    url: "http://localhost:3000" + path,
    status: 200,
    inSitemap: true,
    noindex: false,
    canonical: null,
    linksIn: 3,
    ...extra,
  });
  const crawl = {
    pages: [
      page("/docs/", { linksIn: 4 }),
      page("/orphan/", { linksIn: 0 }),
      page("/a", { canonical: "https://www.example.com/a" }), // Search Console's /a/ row is filed under it
      page("/self/", { canonical: "https://www.example.com/self/" }),
      page("/hidden/", { noindex: true }),
      page("/dup/", { canonical: "https://www.example.com/a/" }),
      page("/not-listed/", { inSitemap: false }),
      page("/gone/", { status: 404 }),
      { url: "not a url", status: 200, inSitemap: true },
    ],
  };
  const g = await fakeGoogle(apiRoutes()),
    home = tmp();
  store(home);
  try {
    const r = await fetchWith(g, home, { crawl });
    assert.deepEqual(r.neverShown, {
      sitemapPages: 4,
      pages: [
        { path: "/orphan/", linksIn: 0 },
        { path: "/self/", linksIn: 3 },
        { path: "/docs/", linksIn: 4 },
      ],
    });
    assert.equal((await fetchWith(g, home)).neverShown, null, "no crawl, no sitemap pages to check");
  } finally {
    await g.close();
  }
  const SITE = "/webmasters/v3/sites/sc-domain:example.com",
    base = apiRoutes()[`POST ${SITE}/searchAnalytics/query`];
  const full = Array.from({ length: 25000 }, (_, i) => PAGE(`https://www.example.com/p${i}/`, 0, 1, 50));
  const g2 = await fakeGoogle(
    apiRoutes({
      [`POST ${SITE}/searchAnalytics/query`]: hit =>
        hit.body.dimensions.join() === "page" && hit.body.type === "web" && !isBefore(hit.body)
          ? [200, { rows: full.slice(hit.body.startRow, hit.body.startRow + hit.body.rowLimit) }]
          : base(hit),
    }),
  );
  try {
    const r = await fetchWith(g2, home, { crawl, pageSize: 25000 });
    assert.equal(r.neverShown, null, "the least-shown pages weren't read, so a missing one may still have impressions");
  } finally {
    await g2.close();
  }
});

// brandedClassification (BRANDED, NON_BRANDED; no rows for ineligible properties) and the webMultimodal type.
// https://developers.google.com/search/blog/2026/11/search-analytics-api-update
test("fetch: Google's own brand vs non-brand split, and Google Lens and Circle to Search results", async () => {
  const SITE = "/webmasters/v3/sites/sc-domain:example.com",
    base = apiRoutes()[`POST ${SITE}/searchAnalytics/query`];
  const brand = [
    { keys: ["BRANDED"], clicks: 80, impressions: 1200, ctr: 0.067, position: 1.4 },
    { keys: ["NON_BRANDED"], clicks: 75, impressions: 5000, ctr: 0.015, position: 9.1 },
    { keys: ["SOMETHING_NEW"], clicks: 1, impressions: 2, ctr: 0.5, position: 3 },
  ];
  const lens = { "": TOTAL(6, 400), page: [PAGE("https://www.example.com/a/", 6, 300, 0)] };
  const routes = rows =>
    apiRoutes({
      [`POST ${SITE}/searchAnalytics/query`]: hit =>
        hit.body.dimensions?.join() === "brandedClassification"
          ? [200, { rows }]
          : hit.body.type === "webMultimodal"
            ? [200, { rows: lens[hit.body.dimensions.join(",")] || [] }]
            : base(hit),
    });
  const g = await fakeGoogle(routes(brand)),
    home = tmp();
  store(home);
  try {
    const r = await fetchWith(g, home, { ga4Property: "222" });
    const { previous, ...now } = r.brandSplit;
    assert.deepEqual(
      now,
      { branded: { clicks: 80, impressions: 1200 }, nonBranded: { clicks: 75, impressions: 5000 } },
      "an unknown label is left out",
    );
    // The period before is read too (this fake answers the same rows for it).
    assert.deepEqual(previous, { from: daysAgo(182), to: daysAgo(93), ...now });
    assert.deepEqual(r.searchTypes.webMultimodal, {
      clicks: 6,
      impressions: 400,
      pages: { "/a/": { clicks: 6, impressions: 300 } },
    });
    const asked = g.hits.find(h => h.body.dimensions?.join() === "brandedClassification").body;
    assert.equal(asked.type, "web");
    assert.equal(
      asked.dimensionFilterGroups,
      undefined,
      "Google doesn't allow it with a query filter, so none is sent",
    );
  } finally {
    await g.close();
  }
});

test("fetch: with no brand label from Google, the brand split uses the owner's brand names and the site's, labelled", async () => {
  const SITE = "/webmasters/v3/sites/sc-domain:example.com",
    base = apiRoutes()[`POST ${SITE}/searchAnalytics/query`];
  const Q = (query, clicks, impressions) => ({ keys: [query], clicks, impressions, ctr: 0.01, position: 5 });
  const now = [Q("acme widgets", 30, 300), Q("example.com login", 5, 20), Q("blue widgets", 40, 900)],
    before = [Q("acme widgets", 10, 100), Q("blue widgets", 100, 1500)];
  const g = await fakeGoogle(
      apiRoutes({
        [`POST ${SITE}/searchAnalytics/query`]: hit =>
          hit.body.dimensions?.join() === "brandedClassification"
            ? [200, { rows: [] }]
            : hit.body.dimensions?.join() === "query"
              ? [
                  200,
                  {
                    rows: (hit.body.startDate < daysAgo(120) ? before : now).slice(
                      hit.body.startRow || 0,
                      (hit.body.startRow || 0) + hit.body.rowLimit,
                    ),
                  },
                ]
              : base(hit),
      }),
    ),
    home = tmp();
  store(home);
  try {
    const r = await fetchWith(g, home, { ga4Property: "222", brand: "Acme Ltd" });
    assert.deepEqual(r.brandSplit, {
      names: ["Acme Ltd", "example"],
      branded: { clicks: 35, impressions: 320 },
      nonBranded: { clicks: 40, impressions: 900 },
      previous: {
        from: daysAgo(182),
        to: daysAgo(93),
        branded: { clicks: 10, impressions: 100 },
        nonBranded: { clicks: 100, impressions: 1500 },
      },
    });
    assert.ok(
      r.notes.some(n => /isn't eligible/.test(n) && /your brand names/.test(n) && /don't add up/.test(n)),
      r.notes.join("\n"),
    );
    assert.ok(
      r.notes.some(n => /Searches other than your brand fell from 100 to 40 clicks/.test(n)),
      "the same comparison with the period before",
    );
    const crawlBrand = await fetchWith(g, home, { ga4Property: "222", crawl: { options: { brand: "Widgetco" } } });
    assert.deepEqual(crawlBrand.brandSplit.names, ["Widgetco", "example"], "else the crawl's --brand");
  } finally {
    await g.close();
  }
});

test("fetch: site-wide clicks and impressions by device, and the top 10 countries by clicks", async () => {
  const g = await fakeGoogle(apiRoutes()),
    home = tmp();
  store(home);
  try {
    const r = await fetchWith(g, home, { ga4Property: "222" });
    assert.deepEqual(r.byDevice, {
      MOBILE: { clicks: 100, impressions: 4000 },
      DESKTOP: { clicks: 50, impressions: 2000 },
      TABLET: { clicks: 5, impressions: 200 },
    });
    assert.deepEqual(
      Object.keys(r.byCountry),
      ["usa", "gbr", "ind", "deu", "can", "fra", "nld", "jpn", "aus", "esp"],
      "sorted by clicks, top 10",
    );
    assert.deepEqual(r.byCountry.usa, { clicks: 40, impressions: 2010 });
    assert.equal(
      g.hits.filter(h => ["device", "country"].includes(h.body.dimensions?.join())).length,
      4,
      "one query each, for this period and the one before",
    );
  } finally {
    await g.close();
  }
});

test("fetch: clicks by device, country and search type against the period before, biggest change first", async () => {
  const SITE = "/webmasters/v3/sites/sc-domain:example.com",
    base = apiRoutes()[`POST ${SITE}/searchAnalytics/query`];
  const R = (k, clicks) => ({ keys: [k], clicks, impressions: clicks * 20, ctr: 0.05, position: 4 });
  const was = {
    device: [R("MOBILE", 300), R("DESKTOP", 60), R("TABLET", 5)],
    country: [R("usa", 200), R("gbr", 100), R("fra", 40)],
  };
  const g = await fakeGoogle(
      apiRoutes({
        [`POST ${SITE}/searchAnalytics/query`]: hit => {
          const d = hit.body.dimensions.join();
          if (d === "" && hit.body.type === "web") return [200, { rows: TOTAL(isBefore(hit.body) ? 400 : 155, 9000) }];
          if (!isBefore(hit.body)) return base(hit);
          if (was[d]) return [200, { rows: was[d] }];
          return [200, { rows: d === "" && hit.body.type === "image" ? TOTAL(40, 900) : [] }];
        },
      }),
    ),
    home = tmp();
  store(home);
  try {
    const r = await fetchWith(g, home, { ga4Property: "222" });
    assert.deepEqual(r.changeBy, {
      from: daysAgo(182),
      to: daysAgo(93),
      device: [
        { key: "MOBILE", before: 300, after: 100 },
        { key: "DESKTOP", before: 60, after: 50 },
        { key: "TABLET", before: 5, after: 5 },
      ],
      country: [
        { key: "usa", before: 200, after: 40 },
        { key: "gbr", before: 100, after: 30 },
        { key: "fra", before: 40, after: 8 },
        { key: "ind", before: 0, after: 15 },
        { key: "deu", before: 0, after: 12 },
        { key: "can", before: 0, after: 9 },
        { key: "nld", before: 0, after: 6 },
        { key: "jpn", before: 0, after: 4 },
        { key: "aus", before: 0, after: 3 },
        { key: "esp", before: 0, after: 2 },
      ],
      searchType: [
        { key: "discover", before: 0, after: 300 },
        { key: "web", before: 400, after: 155 },
        { key: "image", before: 40, after: 12 },
      ],
    });
    assert.deepEqual(Object.keys(r.byCountry).length, 10, "this period's top 10 is still read from the same rows");
    const long = await fetchWith(g, home, { ga4Property: "222", days: 300 });
    assert.equal(long.changeBy, null, "no full period before to compare with");
  } finally {
    await g.close();
  }
});

test("fetch: rich-result status per inspected page, and Google's rich-result errors become a SCHEMA-08 finding", async () => {
  const g = await fakeGoogle(apiRoutes()),
    home = tmp();
  store(home);
  try {
    const r = await fetchWith(g, home, { ga4Property: "222" });
    const at = p => r.inspection.find(i => i.url === "https://www.example.com" + p);
    assert.deepEqual(at("/a/").richResults, {
      verdict: "FAIL",
      types: [
        {
          type: "Product snippets",
          items: 2,
          errors: ['Missing field "offers"'],
          warnings: ['Missing field "review"'],
        },
        { type: "Breadcrumbs", items: 1, errors: [], warnings: [] },
      ],
    });
    assert.deepEqual(at("/").richResults, {
      verdict: "PASS",
      types: [{ type: "Breadcrumbs", items: 1, errors: [], warnings: [] }],
    });
    assert.equal(at("/pricing/").richResults, null, "no rich results found");
    const f = r.findings.find(x => x.check === "gsc-rich-result-errors");
    assert.equal(f.rule, "SCHEMA-08");
    assert.equal(f.severity, "medium");
    assert.equal(f.category, "Structured data");
    assert.deepEqual(
      f.evidence,
      [{ url: "https://www.example.com/a/", detail: 'Product snippets: Missing field "offers"' }],
      "warnings alone aren't a finding",
    );
  } finally {
    await g.close();
  }
});

test("fetch: pages the owner chooses replace the default sample; off-site ones are skipped and the run is capped at 200", async () => {
  const g = await fakeGoogle(apiRoutes()),
    home = tmp();
  store(home);
  const inspected = () => g.hits.filter(h => h.path.endsWith(":inspect")).map(h => h.body.inspectionUrl);
  try {
    const r = await fetchWith(g, home, {
      ga4Property: "222",
      inspect: [
        "/x/",
        "https://example.com/y/",
        "https://www.example.com/x/",
        "https://other.com/z",
        "mailto:a@b.example",
      ],
    });
    assert.deepEqual(
      inspected(),
      ["https://www.example.com/x/", "https://example.com/y/"],
      "only the owner's pages, once each",
    );
    assert.ok(
      r.notes.some(
        n =>
          /2 of the pages to inspect aren't in the Search Console property sc-domain:example\.com/.test(n) &&
          n.includes("https://other.com/z"),
      ),
      r.notes.join("\n"),
    );
    g.hits.length = 0;
    const many = await fetchWith(g, home, {
      ga4Property: "222",
      inspect: Array.from({ length: 205 }, (_, i) => `/p${i}/`),
    });
    assert.equal(inspected().length, 200);
    assert.ok(
      many.notes.some(n => /first 200 of 205/.test(n) && /2,000 a day/.test(n)),
      many.notes.join("\n"),
    );
  } finally {
    await g.close();
  }
});

test("fetch --inspect <file> and --inspect-urls from the CLI; a missing file stops with what's wrong", async () => {
  const g = await fakeGoogle(apiRoutes()),
    home = tmp(),
    dir = tmp();
  store(home);
  writeFileSync(join(dir, "pages.txt"), "/x/\r\n\n# a comment\nhttps://www.example.com/y/\n");
  try {
    await node(
      [
        CLI,
        "fetch",
        "--site",
        "https://www.example.com",
        "--ga4-property",
        "222",
        "--inspect",
        "pages.txt",
        "--inspect-urls",
        "/z/, /x/",
        "--out",
        join(dir, "google.json"),
      ],
      { env: { ...homeEnv(home), ...g.env }, cwd: dir },
    );
    assert.deepEqual(
      g.hits.filter(h => h.path.endsWith(":inspect")).map(h => new URL(h.body.inspectionUrl).pathname),
      ["/x/", "/y/", "/z/"],
    );
    await assert.rejects(
      node([CLI, "fetch", "--site", "https://www.example.com", "--inspect", "nope.txt"], {
        env: { ...homeEnv(home), ...g.env },
        cwd: dir,
      }),
      e => e.code === 2 && /can't read nope\.txt/.test(e.stderr),
    );
  } finally {
    await g.close();
  }
});

test("fetch: compares with the period before, same length, and lists pages that lost at least 20 clicks and 30%", async () => {
  const g = await fakeGoogle(apiRoutes()),
    home = tmp();
  store(home);
  try {
    const r = await fetchWith(g, home, { ga4Property: "222" });
    const { previous, current, drops } = r.trafficChange;
    const d = s => Date.parse(s) / 864e5;
    assert.equal(d(current.from) - d(previous.to), 1, "the period before ends the day before this one starts");
    assert.equal(d(previous.to) - d(previous.from), d(current.to) - d(current.from), "same length");
    assert.match(r.period, new RegExp(`${current.from} to ${current.to}`));
    assert.deepEqual(
      [previous.clicks, previous.impressions],
      [298, 7450],
      "this site's host only, www and http variants counted once",
    );
    assert.deepEqual([current.clicks, current.impressions], [155, 6200]);
    assert.deepEqual(
      drops,
      [
        {
          path: "/pricing/",
          before: 45,
          after: 12,
          reason: "impressions held, click rate 2% → 0.4%: the snippet or the results around it",
        },
        { path: "/gone/", before: 31, after: 0, reason: "gone from the results" },
        { path: "/b/", before: 70, after: 40, reason: "impressions 1,400 → 800: fewer searches" },
      ],
      "biggest loss first, each with why",
    );
    const long = await fetchWith(g, home, { ga4Property: "222", days: 300 });
    assert.equal(long.trafficChange, null);
    assert.ok(
      long.notes.some(n => /16 months/.test(n) && /240 days/.test(n)),
      long.notes.join("\n"),
    );
  } finally {
    await g.close();
  }
});

test("fetch: no change from the period before when this period's pages couldn't be read (a 429), not a fake drop to 0", async () => {
  const SITE = "/webmasters/v3/sites/sc-domain:example.com",
    base = apiRoutes()[`POST ${SITE}/searchAnalytics/query`];
  const g = await fakeGoogle(
    apiRoutes({
      [`POST ${SITE}/searchAnalytics/query`]: hit =>
        hit.body.type === "web" && hit.body.dimensions.join() === "page" && !isBefore(hit.body)
          ? [429, { error: { code: 429, message: "Quota exceeded" } }, { "retry-after": "0" }]
          : base(hit),
    }),
  );
  const home = tmp();
  store(home);
  try {
    const r = await fetchWith(g, home, { ga4Property: "222" });
    assert.equal(r.trafficChange, null);
    assert.ok(
      r.notes.some(n => /too many requests/i.test(n)),
      r.notes.join("\n"),
    );
    assert.ok(
      r.notes.some(n => /period before/.test(n) && /left out/.test(n)),
      r.notes.join("\n"),
    );
    assert.ok(
      !g.hits.some(h => h.body.dimensions?.join() === "page" && isBefore(h.body)),
      "the period before isn't asked for",
    );
  } finally {
    await g.close();
  }
});

test("fetch: a URL Inspection error drops only that page, with a note; a 429 stops the run and keeps the pages before it", async () => {
  const base = apiRoutes()["POST /v1/urlInspection/index:inspect"];
  const failing = (path, status) => hit =>
    new URL(hit.body.inspectionUrl).pathname === path
      ? [
          status,
          { error: { code: status, message: status === 429 ? "Quota exceeded" : "Internal error encountered." } },
          { "retry-after": "0" },
        ]
      : base(hit);
  const inspect = ["/1/", "/2/", "/3/", "/4/", "/5/"];
  const inspected = g =>
    g.hits.filter(h => h.path.endsWith(":inspect")).map(h => new URL(h.body.inspectionUrl).pathname);
  const home = tmp();
  store(home);
  const g = await fakeGoogle(apiRoutes({ "POST /v1/urlInspection/index:inspect": failing("/3/", 500) }));
  try {
    const r = await fetchWith(g, home, { ga4Property: "222", inspect });
    assert.deepEqual(
      r.inspection.map(i => new URL(i.url).pathname),
      ["/1/", "/2/", "/4/", "/5/"],
    );
    assert.ok(
      r.notes.some(n => /1 of 5/.test(n) && n.includes("https://www.example.com/3/") && /500/.test(n)),
      r.notes.join("\n"),
    );
  } finally {
    await g.close();
  }
  const busy = await fakeGoogle(apiRoutes({ "POST /v1/urlInspection/index:inspect": failing("/3/", 429) }));
  try {
    const r = await fetchWith(busy, home, { ga4Property: "222", inspect });
    assert.deepEqual(
      r.inspection.map(i => new URL(i.url).pathname),
      ["/1/", "/2/"],
    );
    assert.deepEqual(inspected(busy), ["/1/", "/2/", "/3/", "/3/", "/3/"], "retried twice, then stopped");
    assert.ok(
      r.notes.some(n => /too many requests/i.test(n) && /2 of 5/.test(n)),
      r.notes.join("\n"),
    );
  } finally {
    await busy.close();
  }
});

test("Google's documented Search Console data anomalies are found by date, with Google's page", () => {
  const PAGE_URL = "https://support.google.com/webmasters/answer/6211453";
  const main = anomaliesIn("2026-03-01", "2026-05-30");
  assert.deepEqual(
    main.map(a => [a.from, a.to]),
    [["2025-05-13", "2026-04-27"]],
  );
  assert.match(main[0].what, /impressions/);
  assert.match(main[0].what, /clicks weren't affected/);
  assert.ok(main.every(a => a.url === PAGE_URL));
  assert.deepEqual(
    anomaliesIn("2026-03-01", "2026-05-30", "discover").map(a => a.from),
    ["2026-05-07", "2026-05-21"],
    "Discover's own, only for Discover",
  );
  assert.deepEqual(anomaliesIn("2026-04-28", "2026-11-16"), [], "nothing for web search after 27 April 2026");
  assert.deepEqual(anomaliesIn("2025-05-14", "2025-05-14").length, 1, "one day inside counts");
});

test("fetch: the anomalies the period (and the one before) overlaps are listed with a note naming Google's page", async () => {
  const g = await fakeGoogle(apiRoutes()),
    home = tmp();
  store(home);
  try {
    const r = await fetchWith(g, home, { ga4Property: "222", days: 240 });
    const from = r.trafficChange.previous.from,
      to = r.trafficChange.current.to;
    assert.deepEqual(r.anomalies, [
      ...anomaliesIn(from, to),
      ...anomaliesIn(r.trafficChange.current.from, to, "discover"),
    ]);
    for (const a of r.anomalies)
      assert.ok(
        r.notes.some(n => n.includes(a.url) && n.includes(a.from)),
        r.notes.join("\n"),
      );
  } finally {
    await g.close();
  }
});

// ---------- the report ----------
const renderWith = async extra => {
  const dir = tmp(),
    data = JSON.parse(readFileSync(join(SKILL, "examples", "sample-audit.json"), "utf8"));
  writeFileSync(join(dir, "a.json"), JSON.stringify({ ...data, ...extra }));
  await node([join(SCRIPTS, "render-report.mjs"), join(dir, "a.json"), "--out", join(dir, "r.html")]);
  return { html: flat(readFileSync(join(dir, "r.html"), "utf8")), md: readFileSync(join(dir, "r.md"), "utf8") };
};

test("the Overview shows the change from the period before, the biggest drops, other Google results, devices, countries and Google's data anomalies", async () => {
  const { html, md } = await renderWith({
    trafficChange: {
      previous: { from: "2026-05-21", to: "2026-08-18", clicks: 1240, impressions: 30100 },
      current: { from: "2026-08-19", to: "2026-11-16", clicks: 980, impressions: 31000 },
      drops: [
        { path: "/pricing/", before: 300, after: 120, reason: "position 2.1 → 6.4" },
        { path: "/a_b/*x*<b>", before: 90, after: 0 },
      ],
    },
    searchTypes: {
      image: { clicks: 120, impressions: 9000, pages: {} },
      news: { clicks: 0, impressions: 40, pages: {} },
      discover: { clicks: 300, impressions: 12000, pages: {} },
    },
    byDevice: {
      MOBILE: { clicks: 620, impressions: 30100 },
      DESKTOP: { clicks: 350, impressions: 9000 },
      TABLET: { clicks: 0, impressions: 0 },
    },
    byCountry: {
      usa: { clicks: 540, impressions: 12000 },
      gbr: { clicks: 210, impressions: 5000 },
      ita: { clicks: 0, impressions: 30 },
    },
    anomalies: anomaliesIn("2026-03-01", "2026-05-30", "discover").concat(anomaliesIn("2026-03-01", "2026-05-30")),
  });
  const lines = [
    "Search clicks: 1,240 → 980 (−21%) · impressions: 30,100 → 31,000 (+3%) vs the previous 90 days",
    "Clicks from other Google results: Discover 300 · Google Images 120 (last 3 months)",
    "Search by device: mobile 620 clicks · 30,100 impressions; desktop 350 clicks · 9,000 impressions (last 3 months)",
    "Search clicks by country: USA 540 · GBR 210 (last 3 months)",
    "Google's data anomalies page (https://support.google.com/webmasters/answer/6211453) lists problems in this period: 2026-05-07 to 2026-05-08:",
    "2026-05-21: Discover",
    "2025-05-13 to 2026-04-27: impressions",
    "A change in these numbers may not be real.",
  ];
  for (const l of lines) {
    assert.ok(html.includes(l.replace(/'/g, "&#39;")), l);
    assert.ok(md.includes(l), l);
  }
  assert.ok(
    html.includes(
      "Biggest drops in search clicks: /pricing/ 300 → 120 (position 2.1 → 6.4) · /a_b/*x*&lt;b&gt; 90 → 0",
    ),
    "escaped in the HTML",
  );
  assert.ok(
    md.includes(
      "Biggest drops in search clicks: /pricing/ 300 → 120 (position 2.1 → 6.4) · /a\\_b/\\*x\\*\\<b\\> 90 → 0",
    ),
    "escaped in the Markdown",
  );
  assert.doesNotMatch(
    html + md,
    /News tab \d|tablet \d|ITA \d/,
    "types, devices and countries without clicks are left out",
  );
});

test("the Overview shows the share of queries in the top 3, top 10 and beyond, escaped and information only", async () => {
  // Shares of queries (not of impressions) by average position; the top 10 includes the top 3.
  const q = p => ({ query: "q", clicks: 1, impressions: 1000, ctr: 0.001, position: p });
  assert.deepEqual(positionShares([1, 2.9, 3, 3.1, 7, 10, 10.1, 25].map(q)), {
    queries: 8,
    top3: 0.375,
    top10: 0.75,
    beyond: 0.25,
  });
  assert.equal(positionShares([]), null);
  const positions = { queries: 1240, top3: 0.124, top10: 0.426, beyond: 0.574 };
  const { html, md } = await renderWith({ positions, trafficPeriod: "Last 3 months <b>" });
  const line =
    "Search Console queries by average position: 12% in the top 3 · 43% in the top 10 · 57% beyond, of 1,240 queries (last 3 months ";
  assert.ok(html.includes(line + "&lt;b&gt;)"), "HTML, escaped");
  assert.ok(md.includes(line + "\\<b\\>)"), "Markdown, escaped");
  const plain = await renderWith({ trafficPeriod: "Last 3 months <b>" }),
    score = h => h.match(/<text class="num"[^>]*>(\d+)<\/text>/)[1];
  assert.equal(score(html), score(plain.html), "the score doesn't change");
  assert.equal(
    html.match(/<article class="f /g).length,
    plain.html.match(/<article class="f /g).length,
    "no findings are added",
  );
  const odd = await renderWith({ positions: { queries: "<b>5</b>", top3: "x", top10: 2, beyond: -1 } });
  assert.doesNotMatch(odd.html + odd.md, /queries by average position/, "malformed numbers show nothing");
});

test("a panel shows clicks by device, country and search type against the period before, escaped", async () => {
  const { html, md } = await renderWith({
    trafficPeriod: "Last 3 months",
    changeBy: {
      from: "2026-05-21",
      to: "2026-08-18",
      device: [
        { key: "MOBILE", before: 300, after: 100 },
        { key: "DESKTOP", before: 60, after: 60 },
      ],
      country: [
        { key: "usa", before: 200, after: 40 },
        { key: "<b>x</b>", before: 0, after: 5 },
        { key: "gbr", before: "9", after: 1 },
      ],
      searchType: [
        { key: "web", before: 400, after: 155 },
        { key: "discover", before: 0, after: 300 },
      ],
    },
  });
  for (const t of [html, md]) {
    assert.match(t, /Where search clicks changed/);
    assert.match(t, /2026-05-21 to 2026-08-18/);
    assert.match(t, /Information only/);
  }
  assert.match(html, /<td>mobile<\/td><td>300<\/td><td>100<\/td><td>−67%<\/td>/);
  assert.match(html, /<td>desktop<\/td><td>60<\/td><td>60<\/td><td>\+0%<\/td>/);
  assert.match(html, /<td>USA<\/td><td>200<\/td><td>40<\/td><td>−80%<\/td>/);
  assert.match(html, /<td>&lt;B&gt;X&lt;\/B&gt;<\/td><td>0<\/td><td>5<\/td><td>new<\/td>/, "escaped");
  assert.match(html, /<td>Web search<\/td><td>400<\/td><td>155<\/td><td>−61%<\/td>/);
  assert.match(html, /<td>Discover<\/td><td>0<\/td><td>300<\/td><td>new<\/td>/);
  assert.doesNotMatch(html, /GBR/, "a row with a malformed number is left out");
  assert.match(md, /\| mobile \| 300 \| 100 \| −67% \|/);
  const none = await renderWith({ changeBy: { from: "2026-05-21", to: "2026-08-18", device: [], country: null } });
  assert.doesNotMatch(none.html + none.md, /Where search clicks changed/);
});

test("the Overview has no Search Console change, device, country or anomaly lines when that data is empty", async () => {
  const { html, md } = await renderWith({
    trafficChange: null,
    searchTypes: {},
    byDevice: {},
    byCountry: {},
    anomalies: [],
  });
  assert.doesNotMatch(
    html + md,
    /Search clicks|Biggest drops|other Google results|by device:|by country:|data anomalies/,
  );
});

// ---------- submit-sitemap ----------
const SITEMAP = "https://www.example.com/sitemap.xml";
const DOMAIN_FEED = "/webmasters/v3/sites/sc-domain:example.com/sitemaps/" + SITEMAP;
const submitArgs = (...more) => ["--site", "https://www.example.com", "--sitemap", SITEMAP, ...more];
function submitRoutes(over = {}) {
  return {
    "GET /webmasters/v3/sites": () => [
      200,
      { siteEntry: [{ siteUrl: "sc-domain:example.com", permissionLevel: "siteOwner" }] },
    ],
    [`PUT ${DOMAIN_FEED}`]: () => [200, {}],
    [`GET ${DOMAIN_FEED}`]: () => [
      200,
      { path: SITEMAP, lastSubmitted: "2026-11-19T10:00:00.000Z", isPending: true, errors: "0", warnings: "2" },
    ],
    ...over,
  };
}
const runCli = (g, home, args) => node([CLI, ...args], { env: { ...homeEnv(home), ...noShared, ...g.env } });

test("submit-sitemap without --yes is a dry run: names the property and sitemap and sends nothing", async () => {
  const g = await fakeGoogle(submitRoutes()),
    home = tmp();
  store(home);
  try {
    const { stdout } = await runCli(g, home, ["submit-sitemap", ...submitArgs()]);
    assert.match(stdout, /dry run/i);
    assert.ok(stdout.includes("sc-domain:example.com") && stdout.includes(SITEMAP), stdout);
    assert.match(stdout, /--yes/);
    assert.match(
      stdout,
      /asking to allow submitting sitemaps/i,
      "says a second Google screen will ask for the permission",
    );
    assert.deepEqual(
      g.hits.map(h => `${h.method} ${h.path}`),
      ["GET /webmasters/v3/sites"],
      "only the property list is read",
    );
    assert.doesNotMatch(stdout, /\/auth\?/);
    assert.equal(stored(home).scope, `${SC} ${GA}`, "the saved sign-in is unchanged");
  } finally {
    await g.close();
  }
});

test("submit-sitemap --yes asks Google for the write scope incrementally, stores it, PUTs the encoded path and reports the result", async () => {
  const g = await fakeGoogle(
    submitRoutes({
      "POST /token": () => [
        200,
        { access_token: "at-wm", refresh_token: "rt-wm", expires_in: 3599, scope: `${SC} ${GA} ${WM}` },
      ],
    }),
  );
  const home = tmp();
  store(home);
  const c = startConnect(g, home, submitArgs("--yes"), { cmd: "submit-sitemap" });
  try {
    await c.authUrl;
    assert.ok(existsSync(pendingPath(home)), "the link is in pending-signin.txt while it waits");
    const [code, q] = await c.finish();
    assert.equal(code, 0, c.err + c.out);
    assert.equal(q.scope, WM, "only the write scope is asked for");
    assert.equal(q.include_granted_scopes, "true");
    assert.equal(q.client_id, "own-id", "the same client as the saved sign-in");
    assert.equal(q.code_challenge_method, "S256");
    assert.equal(q.access_type, "offline");
    assert.equal(existsSync(pendingPath(home)), false);
    const ex = g.hits.find(h => h.path === "/token").body;
    assert.equal(ex.grant_type, "authorization_code");
    assert.equal(ex.client_secret, "own-secret");
    assert.equal(challengeFor(ex.code_verifier), q.code_challenge);
    const s = stored(home);
    assert.ok(s.scope.split(" ").includes(WM), s.scope);
    assert.equal(s.refresh_token, "rt-wm");
    assert.equal(s.method, "own-client");
    assert.deepEqual(
      g.hits.map(h => `${h.method} ${h.path}`),
      ["GET /webmasters/v3/sites", "POST /token", `PUT ${DOMAIN_FEED}`, `GET ${DOMAIN_FEED}`],
    );
    const put = g.hits.find(h => h.method === "PUT");
    assert.equal(
      put.raw,
      "/webmasters/v3/sites/sc-domain%3Aexample.com/sitemaps/https%3A%2F%2Fwww.example.com%2Fsitemap.xml",
      "site and feed path are URL-encoded",
    );
    assert.equal(put.auth, "Bearer at-wm");
    assert.match(c.out, /submitted/i);
    assert.match(c.out, /2026-11-19/);
    assert.match(c.out, /waiting for Google to read it/i);
    assert.match(c.out, /2 warnings/);
  } finally {
    c.child.kill();
    await g.close();
  }
});

test("submit-sitemap --yes with the write scope already granted skips the sign-in (URL-prefix property)", async () => {
  const FEED = "/webmasters/v3/sites/https://www.example.com//sitemaps/" + SITEMAP;
  const g = await fakeGoogle(
    submitRoutes({
      "GET /webmasters/v3/sites": () => [
        200,
        { siteEntry: [{ siteUrl: "https://www.example.com/", permissionLevel: "siteOwner" }] },
      ],
      [`PUT ${FEED}`]: () => [200, {}],
      [`GET ${FEED}`]: () => [
        200,
        {
          path: SITEMAP,
          lastSubmitted: "2026-11-19T10:00:00.000Z",
          lastDownloaded: "2026-11-19T10:05:00.000Z",
          isPending: false,
          errors: "0",
          warnings: "0",
        },
      ],
    }),
  );
  const home = tmp();
  store(home, { scope: `${SC} ${GA} ${WM}` });
  try {
    const { stdout } = await runCli(g, home, ["submit-sitemap", ...submitArgs("--yes")]);
    assert.deepEqual(
      g.hits.map(h => `${h.method} ${h.path}`),
      ["GET /webmasters/v3/sites", `PUT ${FEED}`, `GET ${FEED}`],
      "no sign-in, no token call",
    );
    assert.equal(
      g.hits[1].raw,
      "/webmasters/v3/sites/https%3A%2F%2Fwww.example.com%2F/sitemaps/https%3A%2F%2Fwww.example.com%2Fsitemap.xml",
    );
    assert.doesNotMatch(stdout, /\/auth\?/);
    assert.match(stdout, /no errors/i);
  } finally {
    await g.close();
  }
});

test("submit-sitemap --yes with a service account signs a JWT that adds the write scope, and stores it", async () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const g = await fakeGoogle(submitRoutes({ "POST /token": () => [200, { access_token: "sa-wm", expires_in: 3599 }] }));
  const home = tmp();
  store(home, {
    method: "service-account",
    client: undefined,
    refresh_token: undefined,
    client_email: "seo@proj.iam.gserviceaccount.com",
    private_key_id: "kid1",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
    token_uri: "https://oauth2.googleapis.com/token",
    access_token: "sa-old",
  });
  try {
    const { stdout } = await runCli(g, home, ["submit-sitemap", ...submitArgs("--yes")]);
    const { body } = g.hits.find(h => h.path === "/token");
    assert.equal(body.grant_type, "urn:ietf:params:oauth:grant-type:jwt-bearer");
    assert.deepEqual(b64json(body.assertion.split(".")[1]).scope.split(" ").sort(), [SC, GA, WM].sort());
    assert.ok(stored(home).scope.split(" ").includes(WM));
    assert.equal(stored(home).access_token, "sa-wm");
    assert.equal(g.hits.find(h => h.method === "PUT").auth, "Bearer sa-wm");
    assert.doesNotMatch(stdout, /\/auth\?/);
    assert.match(stdout, /submitted/i);
  } finally {
    await g.close();
  }
});

test("submit-sitemap refuses a sitemap that isn't on the property's host", async () => {
  let siteEntry = [{ siteUrl: "sc-domain:example.com", permissionLevel: "siteOwner" }];
  const g = await fakeGoogle(submitRoutes({ "GET /webmasters/v3/sites": () => [200, { siteEntry }] }));
  const home = tmp();
  store(home);
  try {
    await assert.rejects(
      runCli(g, home, [
        "submit-sitemap",
        "--site",
        "https://www.example.com",
        "--sitemap",
        "https://www.other.com/sitemap.xml",
        "--yes",
      ]),
      e => {
        assert.equal(e.code, 2);
        assert.match(e.stderr, /https:\/\/www\.other\.com\/sitemap\.xml isn't on sc-domain:example\.com/);
        return true;
      },
    );
    siteEntry = [{ siteUrl: "https://www.example.com/", permissionLevel: "siteOwner" }];
    await assert.rejects(
      runCli(g, home, [
        "submit-sitemap",
        "--site",
        "https://www.example.com",
        "--sitemap",
        "https://example.com/sitemap.xml",
        "--yes",
      ]),
      e => /isn't on https:\/\/www\.example\.com\//.test(e.stderr),
    );
    assert.ok(
      g.hits.every(h => h.method === "GET" && h.path === "/webmasters/v3/sites"),
      "nothing is signed in for or sent",
    );
    assert.equal(stored(home).scope, `${SC} ${GA}`);
  } finally {
    await g.close();
  }
});

test("submit-sitemap explains a 403 (needs Owner or Full permission) and a 404 in plain words", async () => {
  let reply = [
    403,
    {
      error: {
        code: 403,
        message: "User does not have sufficient permission for site 'sc-domain:example.com'.",
        status: "PERMISSION_DENIED",
      },
    },
  ];
  const g = await fakeGoogle(submitRoutes({ [`PUT ${DOMAIN_FEED}`]: () => reply }));
  const home = tmp();
  store(home, { scope: `${SC} ${GA} ${WM}` });
  try {
    // Google saying no is a refusal: exit 1 and on stdout, as connect-keys.mjs does.
    await assert.rejects(runCli(g, home, ["submit-sitemap", ...submitArgs("--yes")]), e => {
      assert.equal(e.code, 1);
      assert.match(e.stdout, /isn't an owner or full user of sc-domain:example\.com/);
      assert.match(e.stdout, /Owner or Full permission/);
      assert.match(e.stdout, /Users and permissions/);
      return true;
    });
    reply = [404, { error: { code: 404, message: "Requested entity was not found." } }];
    await assert.rejects(
      runCli(g, home, ["submit-sitemap", ...submitArgs("--yes")]),
      e =>
        e.code === 1 && /couldn't find sc-domain:example\.com/.test(e.stdout) && /nothing was submitted/.test(e.stdout),
    );
  } finally {
    await g.close();
  }
});

test("fetch: URL Inspection's reasons are judged against a crawl of the live site only", async () => {
  // Local crawl: Google-data labels stand; live-dependent fixes become checks.
  const routes = apiRoutes(),
    inspect = routes["POST /v1/urlInspection/index:inspect"];
  routes["POST /v1/urlInspection/index:inspect"] = req => {
    const [status, body] = inspect(req),
      p = new URL(req.body.inspectionUrl).pathname,
      r = body.inspectionResult.indexStatusResult;
    if (p === "/alt/")
      Object.assign(r, { verdict: "NEUTRAL", coverageState: "Alternate page with proper canonical tag" });
    if (p === "/gone/")
      Object.assign(r, {
        verdict: "FAIL",
        coverageState: "Not found (404)",
        pageFetchState: "NOT_FOUND",
        sitemap: ["https://www.example.com/sitemap.xml"],
      });
    return [status, body];
  };
  const g = await fakeGoogle(routes),
    home = tmp();
  store(home);
  try {
    const page = p => ({ url: `http://localhost:3000${p}`, status: 200, depth: 1, linksIn: 4, inSitemap: true });
    const crawl = { startUrl: "http://localhost:3000/", pages: [page("/b/"), page("/alt/"), page("/gone/")] };
    const r = await fetchWith(g, home, { crawl }),
      at = p => r.inspection.find(i => i.url === `https://www.example.com${p}`);
    assert.equal(at("/b/").label, "fix", "in Google's sitemap data, yet left out: no live check needed");
    assert.equal(at("/alt/").label, "expected", at("/alt/").why);
    assert.equal(at("/gone/").label, "check", "the live page may load now");
    assert.match(at("/gone/").why, /localhost:3000, not the live site/);
    const f = r.findings.find(x => x.check === "gsc-not-indexed");
    assert.deepEqual(
      f?.evidence.map(e => new URL(e.url).pathname),
      ["/b/"],
    );
  } finally {
    await g.close();
  }
});

test("dropReason: gone, a position fall, fewer impressions, or the same impressions clicked less", () => {
  const row = (clicks, impressions, position) => ({
    clicks,
    impressions,
    ctr: impressions ? clicks / impressions : 0,
    position,
  });
  assert.equal(dropReason(row(90, 2000, 4), undefined), "gone from the results");
  assert.equal(dropReason(row(90, 2000, 2.1), row(20, 1800, 6.4)), "position 2.1 → 6.4");
  assert.equal(dropReason(row(90, 2000, 4), row(40, 900, 4.4)), "impressions 2,000 → 900: fewer searches");
  assert.equal(
    dropReason(row(90, 2000, 4), row(40, 1900, 4.2)),
    "impressions held, click rate 4.5% → 2.1%: the snippet or the results around it",
  );
});

test("fetch: a different Google canonical names Google's last crawl, and says when the live site already redirects it", async () => {
  const g = await fakeGoogle(apiRoutes()),
    home = tmp();
  store(home);
  try {
    const crawl = {
      pages: [{ url: "http://localhost:3000/pricing/", status: 200, depth: 1, linksIn: 3 }],
      redirects: [{ from: "http://localhost:3000/plans/", to: "http://localhost:3000/pricing/", status: 301 }],
    };
    const r = await fetchWith(g, home, { crawl });
    const d = r.findings.find(f => f.check === "gsc-canonical-differs").evidence[0].detail;
    assert.match(d, /Google chose \S+\/plans\/, the page declares \S+\/pricing\//);
    assert.match(d, /Google last crawled it on 2026-11-12/);
    assert.match(d, /redirects to the declared canonical on the live site now, so request indexing/);
  } finally {
    await g.close();
  }
});

test("fetch: 40% fewer pages with impressions than the week before, from 50 or more, is search-pages-fell", async () => {
  const SITE = "/webmasters/v3/sites/sc-domain:example.com",
    base = apiRoutes()[`POST ${SITE}/searchAnalytics/query`];
  const rows = n =>
    Array.from({ length: n }, (_, i) => ({ keys: [`https://www.example.com/p${i}/`], clicks: 1, impressions: 9 }));
  const g = await fakeGoogle(
    apiRoutes({
      [`POST ${SITE}/searchAnalytics/query`]: hit => {
        const b = hit.body,
          week = Date.parse(b.endDate) - Date.parse(b.startDate) === 6 * 864e5;
        if (b.dimensions.join() !== "page" || !week) return base(hit);
        const all = b.endDate >= daysAgo(4) ? rows(20) : rows(60);
        return [200, { rows: all.slice(b.startRow || 0, (b.startRow || 0) + b.rowLimit) }];
      },
    }),
  );
  const home = tmp();
  store(home);
  try {
    const r = await fetchWith(g, home);
    const f = r.findings.find(x => x.check === "search-pages-fell");
    assert.ok(f, JSON.stringify(r.findings.map(x => x.check)));
    assert.deepEqual([f.rule, f.severity], ["CRAWL-02", "high"]);
    assert.match(f.evidence[0].detail, /60 → 20 pages with impressions/);
    assert.match(f.why, /our own/);
  } finally {
    await g.close();
  }
});
