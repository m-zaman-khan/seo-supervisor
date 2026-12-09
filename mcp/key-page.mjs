// @ts-check
// A one-time page on 127.0.0.1 where the owner pastes a key, so a key never passes through the chat or a command
// line. It saves into the keys file connect-keys.mjs uses, and closes after saving or after 5 minutes.
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Services that spend the owner's money per request: the cap per audit, and its unit (design spec section 12).
export const PAID = {
  dataforseo: { cap: 1, unit: "dollars" },
  semrush: { cap: 5000, unit: "API units" },
  ahrefs: { cap: 5000, unit: "API units" },
};

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const lib = (scripts, path) => import(pathToFileURL(join(scripts, path)).href);

/** The saved caps, per service. @param {string} scripts */
export async function savedCaps(scripts) {
  const { loginDir } = await lib(scripts, "lib/settings-dir.mjs");
  const f = join(loginDir(), "caps.json");
  try {
    return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {};
  } catch {
    return {};
  }
}

const page = (title, body) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:34rem;margin:3rem auto;padding:0 1rem;color:#1c1c1c}label{display:block;margin:1rem 0 .25rem;font-weight:600}input{width:100%;font:inherit;padding:.5rem;box-sizing:border-box}button{margin-top:1.25rem;font:inherit;padding:.5rem 1rem}p.small{color:#555;font-size:.9rem}</style></head><body>${body}</body></html>`;

/**
 * @param {string} scripts @param {string} service a connect-keys.mjs service id
 * @param {{ open?: (url: string) => unknown, timeoutMs?: number }} [opts]
 * @returns {Promise<{ url: string, done: Promise<"saved" | "timeout">, close: () => void }>}
 */
export async function openKeyPage(scripts, service, { open = () => {}, timeoutMs = 5 * 60 * 1000 } = {}) {
  const { SERVICES } = await lib(scripts, "keys/services.mjs");
  const { setKey } = await lib(scripts, "keys/store.mjs");
  const { loginDir, writePrivate } = await lib(scripts, "lib/settings-dir.mjs");
  const s = SERVICES[service];
  if (!s) throw new Error(`No service "${service}". The services: ${Object.keys(SERVICES).join(", ")}.`);
  const token = randomBytes(16).toString("hex");
  const paid = PAID[service];
  /** @type {(v: "saved" | "timeout") => void} */
  let finish = () => {};
  const done = new Promise(r => (finish = r));
  let port = 0;
  const capsFile = join(loginDir(), "caps.json");
  const savedCap = () => {
    try {
      const c = JSON.parse(readFileSync(capsFile, "utf8"))[service];
      return Number.isFinite(c) ? c : paid.cap;
    } catch {
      return paid.cap;
    }
  };
  const form = (problem = "") =>
    page(
      `Connect ${s.name}`,
      `<h1>Connect ${esc(s.name)}</h1><p>For SEO Supervisor on this computer. The key is saved on this computer only, in your own settings folder.</p>${problem ? `<p role="alert"><strong>${esc(problem)}</strong></p>` : ""}<form method="post"><label for="key">${esc(s.name)} key</label><input id="key" name="key" type="password" autocomplete="off" required>${(s.fields || []).map(f => `<label for="${esc(f.id)}">${esc(f.ask)}</label><input id="${esc(f.id)}" name="${esc(f.id)}">`).join("")}${paid ? `<label for="cap">Most to spend per audit (${esc(paid.unit)})</label><input id="cap" name="cap" inputmode="decimal" value="${savedCap()}"><p class="small">SEO Supervisor won't make a request that would go over this.</p>` : ""}<button type="submit">Save</button></form>${s.where ? `<p class="small">Where to find it: ${esc(s.where)}</p>` : ""}`,
    );
  const server = createServer((req, res) => {
    const headers = {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'",
      "cache-control": "no-store",
    };
    // The token is the secret; the Host check stops another site reaching this page through DNS rebinding.
    const ok = req.url === `/${token}` && req.headers.host === `127.0.0.1:${port}`;
    const origin = req.headers.origin;
    if (!ok || (origin && origin !== `http://127.0.0.1:${port}`))
      return res.writeHead(403, headers).end(page("Not here", "<p>This link isn't valid.</p>"));
    if (req.method === "GET") return res.writeHead(200, headers).end(form());
    if (req.method !== "POST") return res.writeHead(405, headers).end();
    let body = "";
    req.setEncoding("utf8");
    req.on("data", d => {
      body += d;
      if (body.length > 16384) req.destroy();
    });
    req.on("end", () => {
      const p = new URLSearchParams(body);
      try {
        const values = Object.fromEntries((s.fields || []).map(f => [f.id, p.get(f.id) || ""]));
        setKey(service, p.get("key") || "", values);
        if (paid) {
          // An empty field keeps the saved cap; Number("") would be 0.
          const raw = (p.get("cap") || "").trim();
          const cap = Number(raw);
          if (raw && Number.isFinite(cap) && cap >= 0) {
            const caps = existsSync(capsFile) ? JSON.parse(readFileSync(capsFile, "utf8")) : {};
            writePrivate(capsFile, JSON.stringify({ ...caps, [service]: cap }, null, 2) + "\n");
          }
        }
      } catch (e) {
        return res.writeHead(400, headers).end(form(e?.message || String(e)));
      }
      res
        .writeHead(200, headers)
        .end(
          page(
            "Saved",
            `<h1>Saved</h1><p>${esc(s.name)} is connected. You can close this tab and go back to the chat.</p>`,
          ),
        );
      close("saved");
    });
  });
  const close = (why = "timeout") => {
    clearTimeout(timer);
    server.close();
    server.closeAllConnections?.();
    finish(/** @type {any} */ (why));
  };
  const timer = setTimeout(() => close("timeout"), timeoutMs);
  timer.unref();
  await new Promise(r => server.listen(0, "127.0.0.1", () => r(undefined)));
  port = /** @type {import("node:net").AddressInfo} */ (server.address()).port;
  const url = `http://127.0.0.1:${port}/${token}`;
  try {
    open(url);
  } catch {
    // the link is in the reply; the owner can open it by hand
  }
  return { url, done, close: () => close("timeout") };
}
