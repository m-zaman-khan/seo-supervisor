#!/usr/bin/env node
// @ts-check
// A one-page summary of an audit to send to a potential client: the score, the verdict and the first five fixes, in
// the report's look, with the sender's name. Reads the audit (and the result files beside it); contacts nothing.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isMain } from "./lib/is-main.mjs";
import { parseArgs } from "./lib/args.mjs";
import { Fail, runMain } from "./lib/cli.mjs";
import { bandOf } from "./lib/score.mjs";
import { loadSources } from "./report/sources.mjs";
import { buildModel } from "./report/model.mjs";
import { actions, gauge } from "./report/overview.mjs";
import { BRAND, FONT_FACES } from "./report/page.mjs";
import { SEV_LABEL, esc, fmtDate, inl, link } from "./report/format.mjs";

const USAGE = `Usage: node prospect.mjs --audit seo-audit/seo-audit.json --prepared-by "Your name" [--contact "you@example.com"] [--out seo-audit/prospect.html]`;
const CSS = readFileSync(new URL("./report/styles.css", import.meta.url), "utf8");
const WHO = { owner: "You", host: "Your host" };
const firstSentence = s => (String(s || "").match(/^.*?[.!?](?=\s|$)/) || [String(s || "")])[0];

/** The page, in the report's own header, gauge and cards. @param {any} m the report model
 * @param {{ by: string, contact?: string, date?: string }} o */
export function prospectHtml(m, { by, contact = "", date = new Date().toISOString().slice(0, 10) }) {
  const url = m.site?.url || "",
    name = m.site?.name || url || "the site",
    o = m.overall,
    [, band, cls] = o ? bandOf(o.value, o.highs) : [null, "", ""];
  const fixes = actions(m)
    .todo.filter(x => x.f)
    .slice(0, 5);
  const good = m.raw?.summaryParts?.good;
  const style = `${FONT_FACES}
${CSS}
.prospect{display:grid;gap:20px;padding:28px 0 48px}.prospect h2{margin:0 0 14px}.prospect .fixes{margin:0;padding-left:22px}.prospect .fixes li{margin:0 0 18px}.prospect .fixes p{margin:4px 0 0}`;
  const csp = `default-src 'none'; style-src 'sha256-${createHash("sha256").update(style).digest("base64")}'; font-src data:; base-uri 'none'; form-action 'none'`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>SEO summary · ${esc(name)}</title>
<style>${style}</style>
</head>
<body>
<header class="mast"><div class="wrap">
  <div class="mast-top"><div class="brand">${BRAND}<span><b>SEO Supervisor</b> · SEO summary</span></div></div>
  <div class="site"><h1>${esc(name)}</h1><ul class="meta">${url ? `<li>${link(url, esc(url.replace(/^https?:\/\//, "").replace(/\/$/, "")))}</li>` : ""}<li>${esc(fmtDate(date))}</li><li>Prepared by ${esc(by)}${contact ? ` · ${esc(contact)}` : ""}</li></ul></div>
</div></header>
<main class="wrap prospect">
${
  o
    ? `<section class="card gauge-card"><h2 class="eyebrow">SEO health score</h2><div class="gauge-wrap">${gauge(o.value, cls)}</div><div class="vbox ${cls}"><span class="band-pill">${esc(band)}</span>${m.verdict ? `<p class="lede">${inl(firstSentence(m.verdict))}</p>` : ""}${good ? `<p class="muted">Already good: ${inl(good)}</p>` : ""}${m.run?.scope === "live" ? `<p class="muted">From the live site only; the site's code wasn't part of this check.</p>` : ""}</div></section>`
    : ""
}
<section class="card"><h2>The first ${fixes.length === 1 ? "fix" : `${fixes.length} fixes`}</h2><ol class="fixes">${fixes
    .map(
      x =>
        `<li><b>${inl(x.title)}</b> <span class="chip s-${x.sev}">${SEV_LABEL[x.sev] || esc(x.sev)}</span><p>${inl(firstSentence(x.f.why))}${x.f.fixBy ? ` <span class="muted">Who fixes it: ${WHO[x.f.fixBy] || "a developer"}.</span>` : ""}</p></li>`,
    )
    .join("")}</ol></section>
</main>
</body>
</html>
`;
}

const main = argv => {
  const a = parseArgs(argv, { flags: ["audit", "prepared-by", "contact", "out"], positionals: 0, usage: USAGE });
  if (typeof a.audit !== "string" || typeof a["prepared-by"] !== "string") throw new Fail(USAGE);
  const file = resolve(a.audit),
    dir = dirname(file);
  let raw;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new Fail(`prospect: can't read ${a.audit} (${e.message}).`);
  }
  const full = loadSources(raw, dir).raw,
    m = { raw: full, ...buildModel(full, dir) };
  const out = resolve(typeof a.out === "string" ? a.out : join(dir, "prospect.html"));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(
    out,
    prospectHtml(m, {
      by: a["prepared-by"],
      contact: typeof a.contact === "string" ? a.contact : "",
      date: full.run?.date,
    }),
  );
  console.log(`prospect: wrote ${out}`);
};

if (isMain(import.meta.url)) await runMain(() => main(process.argv.slice(2)));
