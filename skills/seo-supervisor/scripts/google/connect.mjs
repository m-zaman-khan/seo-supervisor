// @ts-check
// Signing in to Google (connect, status, disconnect, guide) and submit-sitemap, the one write.
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { loginDir, privacyOf } from "../lib/settings-dir.mjs";
import {
  SC,
  GA,
  SCOPES,
  endpointsFrom,
  Fail,
  fail,
  FORM,
  tokenFile,
  load,
  save,
  tokenRequest,
  serviceAccountToken,
  session,
  API_OFF,
  whoOf,
  explain,
  ADMIN_API,
} from "./session.mjs";
import { SC_API, httpUrl, refused, pickProperty, inProperty } from "./search-console.mjs";

// Read/write Search Console, asked for only by submit-sitemap --yes, never at connect.
const WM = "https://www.googleapis.com/auth/webmasters";
const has = (scope, x) => (scope || "").split(" ").includes(x); // not includes() on the string: WM is a prefix of SC
export const challengeFor = verifier => createHash("sha256").update(verifier).digest("base64url");
export function pkce() {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: challengeFor(verifier) };
}

// The saved sign-in is google/session.mjs's; these are the files a sign-in reads.
const pendingFile = () => join(loginDir(), "pending-signin.txt");
const readJson = f => {
  let t;
  try {
    t = readFileSync(f, "utf8");
  } catch (e) {
    fail(`google: can't read ${f} (${e.code || e.message}).`);
  }
  try {
    return JSON.parse(t);
  } catch {
    fail(`google: ${f} isn't a JSON file from Google Cloud.`);
  }
};

export const str = v => (typeof v === "string" ? v : null);

// ---------- connect ----------
// Labels as Google's help pages give them: support.google.com/cloud/answer/15544987 (Personal mode).
export const GUIDE = `Connect Google Search Console and Analytics: a one-time setup, about 10 minutes.
You make your own private Google sign-in file. Pick A or B.

A. Your own sign-in file (best for most people)
  Before you start, sign in to Google in your browser with the account that sees your site in Search Console.
  Only the account that makes the file can sign in with it.

  1. Open https://console.cloud.google.com/auth/overview/personal
     It's Google's page for apps only you use: no app review, no warning screen, and your sign-in
     doesn't expire after 7 days.
  2. Project: keep the one Google makes for you (personal-mode-app). If you've been here before,
     pick your project from the "Personal mode project" list.
  3. Application type: choose "Desktop app". Leave "Use this client for an AI-powered agent" unticked.
  4. Tick the Terms of Service box, then click Continue.
  5. In the "OAuth client created" box, click "Download JSON" right away: Google shows the secret only once.
     Keep the file out of your project folder (Downloads is fine). Never commit it or paste it in a chat.
  6. Turn on Google's APIs in the same project. Open each link, check that the project name at the top
     is the one from step 2, and click Enable:
       Google Search Console API:   https://console.cloud.google.com/apis/library/searchconsole.googleapis.com
       Google Analytics Data API:   https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com
       Google Analytics Admin API:  https://console.cloud.google.com/apis/library/analyticsadmin.googleapis.com
     No Google Analytics? The first one is enough.
  7. Run: node google.mjs connect --client-file <the downloaded file>
     Your browser opens. Choose the same Google account and allow read-only access.
     When it says connected, delete the downloaded file: connect has kept what it needs.

  If Google answers "client_user_mismatch", you chose a different account from the one that made the file.
  On a work account (Google Workspace), your admin may have to allow the app first.

B. A service account (for servers and CI, where no browser can open)
  1. Open https://console.cloud.google.com/iam-admin/serviceaccounts, pick or create a project, and click
     "Create service account". Then open it: Keys → Add key → Create new key → JSON. Keep the file private.
  2. Turn on the same APIs as in A, step 6, in that project.
  3. In Search Console, open Settings → Users and permissions → Add user. Add the service account's email
     (it ends in .iam.gserviceaccount.com) with Restricted permission, or Full if you want submit-sitemap.
  4. In Google Analytics, open Admin → Property access management → Add users. Add the same email as a Viewer.
  5. Run: node google.mjs connect --service-account <the key file>

Either way, access is read-only. submit-sitemap --yes asks for its one extra permission only when you use it.
Undo it all any time with: node google.mjs disconnect`;

export const SHARED_MISSING = `google: SEO Supervisor has no built-in Google sign-in, since Google doesn't allow publishing one. Here's how to make yours:

${GUIDE}`;

export function openBrowser(url) {
  // cmd reads & as a command separator, so it's escaped; the empty "" is start's window title.
  const [cmd, argv] =
    process.platform === "win32"
      ? ["cmd", ["/c", "start", "", url.replace(/&/g, "^&")]]
      : [process.platform === "darwin" ? "open" : "xdg-open", [url]];
  try {
    spawn(cmd, argv, { stdio: "ignore", detached: true, windowsHide: true })
      .on("error", () => {})
      .unref();
  } catch {} // the link is printed too
}

// Answers Google's redirect to the loopback address; ignores requests whose state doesn't match.
export const waitForCode = (server, state, cmd) =>
  new Promise((ok, no) => {
    const timer = setTimeout(
      () =>
        no(
          new Fail(
            `google: no sign-in within 5 minutes, so nothing was saved. Run node google.mjs ${cmd} again when you're ready.`,
          ),
        ),
      5 * 60000,
    );
    server.on("request", (req, res) => {
      const page = (status, text) =>
        res
          .writeHead(status, { "content-type": "text/html; charset=utf-8", connection: "close" })
          .end(
            `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>SEO Supervisor</title><body style="font:18px/1.5 system-ui,sans-serif;max-width:32em;margin:15vh auto;padding:0 16px"><p>${text}</p>`,
          );
      let q;
      try {
        q = new URL(req.url, "http://127.0.0.1").searchParams;
      } catch {
        return page(400, "That address isn't valid.");
      }
      if (!q.has("code") && !q.has("error")) return page(404, "Nothing here.");
      if (q.get("state") !== state)
        return page(
          400,
          `This sign-in doesn't match the one the terminal started. Go back to the terminal and run ${cmd} again.`,
        );
      clearTimeout(timer);
      if (q.has("error")) {
        page(200, "Sign-in was cancelled. You can close this tab.");
        no(
          new Fail(
            `google: sign-in didn't finish (${q.get("error")}), so nothing was saved. Run node google.mjs ${cmd} to try again.`,
          ),
        );
        return;
      }
      page(200, "<b>Signed in.</b> You can close this tab and go back to the terminal.");
      ok(q.get("code"));
    });
  });

// A browser on another computer can't reach this machine's 127.0.0.1, so the address it ended on is pasted here. PKCE
// and the state check apply as with the loopback redirect.
// https://developers.google.com/identity/protocols/oauth2/native-app
export async function pastedCode(state, redirect, cmd) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const closed = new Promise(ok => rl.once("close", () => ok(null)));
  let line;
  try {
    line = await Promise.race([
      rl.question("Copy that whole address from the browser's address bar and paste it here: ", {
        signal: AbortSignal.timeout(5 * 60000),
      }),
      closed,
    ]);
  } catch {
    fail(
      `google: no address was pasted within 5 minutes, so nothing was saved. Run node google.mjs ${cmd} --paste again when you're ready.`,
    );
  } finally {
    rl.close();
  }
  let q;
  try {
    const u = new URL(String(line ?? "").trim());
    if (u.origin === new URL(redirect).origin) q = u.searchParams;
  } catch {}
  if (!q || (!q.has("code") && !q.has("error")))
    fail(
      `google: that isn't the address the browser ended on, which starts with ${redirect}/?state=. Nothing was saved. Run node google.mjs ${cmd} --paste again.`,
    );
  if (q.get("state") !== state)
    fail(
      `google: that address is from a different sign-in, so it doesn't match this one. Nothing was saved. Run node google.mjs ${cmd} --paste again.`,
    );
  if (q.has("error"))
    fail(
      `google: sign-in didn't finish (${q.get("error")}), so nothing was saved. Run node google.mjs ${cmd} --paste to try again.`,
    );
  return q.get("code");
}

export const revoke = async (E, s) => {
  const r = await fetch(E.revoke, {
    method: "POST",
    headers: FORM,
    body: new URLSearchParams({ token: s.refresh_token || s.access_token }),
    signal: AbortSignal.timeout(30000),
  });
  await r.text();
  return r;
};
// Withdraws the sign-in being replaced, best effort. Not when it used the same client: Google withdraws the whole
// grant for that client and account, which would cancel the sign-in just made.
export async function revokeReplaced(E, old, clientId) {
  if (
    !old ||
    old.method === "service-account" ||
    !(old.refresh_token || old.access_token) ||
    old.client?.id === clientId
  )
    return;
  try {
    await revoke(E, old);
  } catch {}
}
// The browser sign-in: loopback redirect, PKCE and a state check, then the code is traded for tokens.
// params: scope plus extra auth parameters; intro is printed before the link (after it with --print-url).
export async function signIn(E, client, args, params, { cmd = "connect", intro = "" } = {}) {
  const { verifier, challenge } = pkce(),
    state = randomBytes(16).toString("base64url");
  const server = createServer();
  await /** @type {Promise<void>} */ (new Promise((ok, no) => server.once("error", no).listen(0, "127.0.0.1", ok)));
  const redirect_uri = `http://127.0.0.1:${/** @type {import("node:net").AddressInfo} */ (server.address()).port}`;
  // --paste: nothing listens, so the browser's redirect fails at once and its address can be copied (pastedCode).
  const paste = args.paste === true;
  if (paste) server.close();
  const url = `${E.auth}?${new URLSearchParams({ client_id: client.id, redirect_uri, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state, access_type: "offline", prompt: "consent", ...params })}`;
  // The link also goes to a file, for a caller running this in the background that can't see its output yet.
  const pending = pendingFile();
  let code;
  try {
    save(pending, url + "\n");
    const text = paste
      ? `${args["print-url"] === true ? url + "\n" : ""}${intro}google: open this link in a browser on any computer and sign in:\n\n  ${url}\n\nThe link is also in ${pending} until signing in is done.\nAfter you allow access, the browser goes to an address that starts with ${redirect_uri} and shows an error page. That's expected.\n`
      : `${args["print-url"] === true ? url + "\n" : ""}${intro}google: opening Google's sign-in page in your browser. If it doesn't open, copy this link into your browser:\n\n  ${url}\n\nThe link is also in ${pending} until signing in is done.\nWaiting for you to finish signing in (up to 5 minutes)...\n`;
    await new Promise(ok => process.stdout.write(text, ok)); // flushed before the wait, also into a pipe
    if (args["no-browser"] !== true && !paste) openBrowser(url);
    code = paste ? await pastedCode(state, redirect_uri, cmd) : await waitForCode(server, state, cmd);
  } finally {
    rmSync(pending, { force: true });
    server.close();
    setTimeout(() => server.closeAllConnections(), 1000).unref();
  }
  return tokenRequest(E, {
    code,
    client_id: client.id,
    client_secret: client.secret,
    redirect_uri,
    grant_type: "authorization_code",
    code_verifier: verifier,
  });
}

// A key or client file inside the project could end up committed, and connect has already copied what it needs.
export function leftInProject(f) {
  const rel = relative(process.cwd(), resolve(f));
  return rel && !isAbsolute(rel) && !/^\.\.([\\/]|$)/.test(rel)
    ? `\nWarning: ${f} is inside this project and is no longer needed (its contents are saved in ${loginDir()}). Delete it, and never commit it.`
    : "";
}

export async function connect(args) {
  const E = endpointsFrom(),
    file = tokenFile(),
    now = new Date().toISOString(),
    old = load(file);
  const keyFile = str(args["service-account"]),
    clientFile = str(args["client-file"]);
  const json = keyFile || clientFile ? readJson(keyFile || clientFile) : null;
  if (json?.type === "service_account") {
    if (!json.client_email || !json.private_key)
      fail(
        `google: ${keyFile || clientFile} is missing client_email or private_key. Download a new JSON key for the service account.`,
      );
    const t = await serviceAccountToken(E, json);
    const saved = save(file, {
      method: "service-account",
      client_email: json.client_email,
      private_key_id: json.private_key_id,
      private_key: json.private_key,
      token_uri: json.token_uri,
      scope: SCOPES.join(" "),
      ...t,
      connected_at: now,
    });
    await revokeReplaced(E, old);
    console.log(
      `google: connected as the service account ${json.client_email}.\nIt sees the Search Console and GA4 properties where this email was added as a user.\nSaved to ${file} (${privacyOf(saved)}).${leftInProject(keyFile || clientFile)}`,
    );
    return 0;
  }
  if (keyFile)
    fail(
      `google: ${keyFile} isn't a service-account key. In Google Cloud open IAM & Admin → Service accounts → your account → Keys → Add key → JSON.`,
    );
  let client, method;
  if (clientFile) {
    const c = json.installed;
    if (!c?.client_id)
      fail(
        json.web
          ? `google: ${clientFile} is a "Web application" client. Signing in from the terminal needs a "Desktop app" client: create one (node google.mjs guide) and download its JSON.`
          : `google: ${clientFile} isn't a Google sign-in (OAuth client) file. Download it from your Desktop app client's page in Google Cloud.`,
      );
    // Google's sign-in for Desktop app clients needs the secret, so stop before the browser opens.
    if (!c.client_secret)
      fail(
        `google: ${clientFile} has no client secret, so Google would refuse the sign-in. Download it again from Google Cloud (Clients → your Desktop app client). If that download has no secret either, click Add secret on the same page and download the JSON straight away.`,
      );
    client = { id: c.client_id, secret: c.client_secret, file: resolve(clientFile) };
    method = "own-client";
  } else {
    // A shared client comes only from the environment: Google's OAuth policy says client credentials must never be
    // committed to a public repository. https://developers.google.com/identity/protocols/oauth2/policies
    const env = process.env;
    client = { id: env.SEO_GOOGLE_SHARED_CLIENT_ID, secret: env.SEO_GOOGLE_SHARED_CLIENT_SECRET };
    if (!client.id || !client.secret) fail(SHARED_MISSING);
    method = "shared";
  }

  const t = await signIn(E, client, args, { scope: SCOPES.join(" ") });
  const scope = t.scope || SCOPES.join(" ");
  const saved = save(file, { method, client, ...t, scope, connected_at: now });
  await revokeReplaced(E, old, client.id);
  console.log(
    `google: connected. Search Console: ${scope.includes(SC) ? "yes" : "no (not allowed)"} · Google Analytics: ${scope.includes(GA) ? "yes" : "no (not allowed)"}.\nSaved to ${file} (${privacyOf(saved)}).${t.refresh_token ? "" : "\nGoogle didn't send a long-lived sign-in, so you'll need to connect again in about an hour."}${clientFile ? leftInProject(clientFile) : ""}\nNext: node google.mjs fetch --site https://your-site`,
  );
  return 0;
}

export async function status() {
  const file = tokenFile(),
    s = load(file);
  if (!s) {
    console.log(
      "google: Not connected. Run node google.mjs guide to make your Google sign-in file, then node google.mjs connect --client-file <file>.",
    );
    return 1;
  }
  const scope = s.scope || "";
  const how =
    s.method === "service-account"
      ? `a service account (${s.client_email})`
      : s.method === "own-client"
        ? `your own Google Cloud client (${s.client.id}${s.client.file ? `, from ${s.client.file}` : ""})`
        : `a shared sign-in client (${s.client.id})`;
  const lines = [
    `Connected with: ${how}`,
    `Connected on: ${(s.connected_at || "unknown").slice(0, 10)}`,
    `Access: ${[scope.includes(SC) && "Search Console (read-only)", scope.includes(GA) && "Google Analytics (read-only)"].filter(Boolean).join(", ") || "none"}`,
    `Sitemap submitting: ${has(scope, WM) ? "allowed" : "not allowed (submit-sitemap --yes asks for it when you submit one)"}`,
    `Access token: ${s.expires_at > Date.now() ? `valid until ${new Date(s.expires_at).toISOString().slice(0, 16).replace("T", " ")} UTC` : "expired"}${s.refresh_token || s.private_key ? " (renews automatically)" : " (run connect again)"}`,
    `Saved in: ${file}`,
  ];
  try {
    const g = session();
    lines.push(
      `Search Console properties: ${((await g.call(`${g.E.searchConsole}/sites`)).siteEntry || []).map(x => x.siteUrl).join(", ") || "none"}`,
    );
    if (scope.includes(GA)) {
      try {
        lines.push(
          `Google Analytics 4 properties: ${((await g.call(`${g.E.analyticsAdmin}/accountSummaries?pageSize=200`)).accountSummaries || []).flatMap(a => (a.propertySummaries || []).map(p => `${p.displayName} (${p.property.split("/")[1]})`)).join(", ") || "none"}`,
        );
      } catch (e) {
        lines.push(
          `Google Analytics 4 properties: couldn't list them. ${explain(e, "the Google Analytics property list", ADMIN_API)}`,
        );
      }
    }
  } catch (e) {
    lines.push(
      `Search Console properties: couldn't list them. ${explain(e, "the Search Console property list", SC_API)}`,
    );
  }
  console.log(lines.join("\n"));
  return 0;
}

export async function disconnect() {
  const file = tokenFile(),
    s = load(file);
  if (!s && existsSync(file)) {
    rmSync(file, { force: true });
    console.log(
      `google: the saved sign-in (${file}) couldn't be read, so it was deleted. To withdraw access at Google too, open https://myaccount.google.com/connections.`,
    );
    return 0;
  }
  if (!s) {
    console.log("google: not connected, nothing to remove.");
    return 0;
  }
  let revoked = "";
  if (s.method !== "service-account") {
    try {
      const r = await revoke(endpointsFrom(), s);
      revoked = r.ok
        ? "Google has withdrawn SEO Supervisor's access."
        : `Google didn't confirm withdrawing access (${r.status}); it may have been withdrawn already.`;
    } catch (e) {
      revoked = `Couldn't reach Google to withdraw access (${e.cause?.code || e.message}).`;
    }
  }
  rmSync(file, { force: true });
  console.log(
    [
      `google: disconnected. Removed the saved sign-in (${file}).`,
      revoked,
      s.method === "service-account"
        ? `The service account ${s.client_email} keeps the access you gave it: remove it under ${SC_API.where} and ${ADMIN_API.where}, or delete its key in Google Cloud.`
        : "You can check or remove access any time at https://myaccount.google.com/connections.",
    ]
      .filter(Boolean)
      .join("\n"),
  );
  return 0;
}

// ---------- submit-sitemap ----------
// The only write, and only with --yes. The read/write scope is asked for here by incremental sign-in, never at connect.
export function submitError(e, prop, who = "The connected Google account") {
  if (e.status === 403 && !API_OFF.test(e.message))
    return `${who} isn't an owner or full user of ${prop}, so Google refused the sitemap. Submitting a sitemap needs Owner or Full permission (Restricted users can only read): ask the owner to change it under ${SC_API.where}, or connect with an owner's account.`;
  if (e.status === 404)
    return `Google couldn't find ${prop} for the connected account (404), so nothing was submitted. Check that --site is a property in Search Console, or connect with the Google account that has it.`;
  return explain(e, `${prop} in Search Console`, SC_API, who);
}

export async function submitSitemap(args, usage = "") {
  if (!str(args.site) || !str(args.sitemap)) throw new Fail(usage);
  const origin = httpUrl(args.site, "--site must be the site's address", "https://www.example.com");
  const map = httpUrl(
    args.sitemap,
    "--sitemap must be the sitemap's full address",
    "https://www.example.com/sitemap.xml",
  );
  let g = session();
  const s = g.store(),
    who = whoOf(s),
    prop = await pickProperty(g, origin, who);
  const d = prop.startsWith("sc-domain:") && prop.slice(10);
  if (!inProperty(prop, map))
    fail(
      `google: ${map.href} isn't on ${prop}, so Search Console would refuse it. Submit a sitemap ${d ? `on ${d} or one of its subdomains` : `whose address starts with ${prop}`}, or pass the --site it belongs to.`,
    );
  const allowed = has(s.scope, WM);
  if (args.yes !== true) {
    console.log(
      [
        `google: dry run, nothing was sent.`,
        `Would submit: ${map.href}`,
        `To the Search Console property: ${prop}`,
        !allowed &&
          s.method !== "service-account" &&
          "First, Google shows a second short screen asking to allow submitting sitemaps (one extra permission).",
        "To submit it, run the same command with --yes.",
      ]
        .filter(Boolean)
        .join("\n"),
    );
    return 0;
  }
  if (!allowed) {
    const scope = `${s.scope || SCOPES.join(" ")} ${WM}`;
    let t;
    if (s.method === "service-account") t = { ...(await serviceAccountToken(g.E, { ...s, scope })), scope };
    else {
      t = await signIn(
        g.E,
        s.client,
        args,
        { scope: WM, include_granted_scopes: "true" },
        {
          cmd: "submit-sitemap",
          intro:
            "google: submitting a sitemap needs one more permission. Google will ask you to allow SEO Supervisor to submit sitemaps; everything else stays read-only.\n",
        },
      );
      t.scope ||= scope;
    }
    save(tokenFile(), { ...s, ...t });
    if (!has(t.scope, WM))
      fail(
        "google: submitting sitemaps wasn't allowed on Google's screen, so nothing was sent. Run the command again and allow it.",
      );
    g = session();
  }
  const feed = `${g.E.searchConsole}/sites/${encodeURIComponent(prop)}/sitemaps/${encodeURIComponent(map.href)}`;
  try {
    await g.call(feed, null, "PUT");
  } catch (e) {
    throw refused(e, submitError(e, prop, who));
  }
  const lines = [`google: submitted ${map.href} to ${prop}.`];
  try {
    const x = await g.call(feed),
      when = t => t && `${t.slice(0, 16).replace("T", " ")} UTC`;
    const n = (k, word) => `${Number(x[k] || 0)} ${word}${Number(x[k] || 0) === 1 ? "" : "s"}`;
    lines.push(
      `Last submitted: ${when(x.lastSubmitted) || "not shown yet"}`,
      `Status: ${x.isPending ? "waiting for Google to read it" : x.lastDownloaded ? `last read by Google ${when(x.lastDownloaded)}` : "not read by Google yet"}.`,
      Number(x.errors || 0) || Number(x.warnings || 0)
        ? `${n("errors", "error")}, ${n("warnings", "warning")}: open Search Console → Indexing → Sitemaps to see them.`
        : "No errors or warnings so far.",
    );
  } catch (e) {
    lines.push(
      `Google didn't show the sitemap's status yet (${explain(e, "the sitemap", SC_API, who)}). Check Search Console → Indexing → Sitemaps in a few minutes.`,
    );
  }
  console.log(lines.join("\n"));
  return 0;
}
