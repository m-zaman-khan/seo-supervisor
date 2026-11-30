#!/usr/bin/env node
// @ts-check
// Which official pages the docs and code comments cite have changed since seen.json recorded them. It needs the
// network, so npm test never runs it.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "../../skills/seo-supervisor/scripts/lib/args.mjs";
import { runMain } from "../../skills/seo-supervisor/scripts/lib/cli.mjs";
import { isMain } from "../../skills/seo-supervisor/scripts/lib/is-main.mjs";
import { stripNonContent, textOf } from "../../skills/seo-supervisor/scripts/lib/html.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url)),
  SEEN = fileURLToPath(new URL("seen.json", import.meta.url)),
  CHECKED = join(ROOT, "skills", "seo-supervisor", "scripts", "data", "rules-checked.json");
const today = () => new Date().toISOString().slice(0, 10);
const USAGE = `usage: node test/sources/check.mjs [--list] [--update]   (npm run sources)
  Reads every official page the docs, data files and code comments cite, and lists the ones whose text changed since
  test/sources/seen.json recorded it, with the files citing each. Exits 1 when one changed or couldn't be read.
  --list    print the cited pages and the files citing them, without reading any
  --update  record what was read in seen.json, and today as the day the rules were checked: run it once you've re-read
            the changed pages and fixed what they change`;

const DIRS = ["skills", "commands", "agents", "hooks", "bin"],
  TOP = ["README.md", "CONTRIBUTING.md", "ARCHITECTURE.md"];
// The bundled schema.org vocabulary and the sample report hold URLs that aren't citations.
const SKIP = /(^|\/)(schema-vocab\.json|examples\/[^/]+\.(html|json))$/;
const URL_RE = /https?:\/\/[^\s"'`<>)\]|,]+/g,
  BARE = /(?<![\w/.@:-])((?:[a-z0-9-]+\.)+[a-z]{2,})(\/[^\s"'`<>)\]|,]*)/gi;
// Example and local hosts, API endpoints, consoles that need a sign-in, and the project's own pages.
const NOT_CITED =
  /^(localhost|[\d.]+|[^.]+|(.+[.-])?example[.-].+|.+\.(example|invalid|test|local)|.*googleapis\.com|api\..+|oauth2\..+|(console|app|myaccount|accounts|dashboard)\..+|img\.shields\.io)$/i;

const files = dir =>
  readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? files(join(dir, e.name)) : /\.(md|mjs|json)$/.test(e.name) ? [join(dir, e.name)] : [],
  );
// Text that cites: a doc without its code blocks and inline code, a code file's comment lines, a data file whole.
const citing = (file, text) =>
  file.endsWith(".mjs")
    ? text
        .split("\n")
        .filter(l => /^\s*(\/\/|\*|\/\*)/.test(l))
        .join("\n")
    : file.endsWith(".md")
      ? text.replace(/^```[\s\S]*?^```/gm, " ").replace(/`[^`\n]*`/g, " ")
      : text;
const clean = u => {
  const s = u.replace(/[.,;:!?*]+$/, "");
  if (/[{}$<*…]/.test(s)) return null;
  try {
    const x = new URL(s);
    x.hash = "";
    return NOT_CITED.test(x.hostname) || /m-zaman-khan|\/seo-supervisor\b/.test(x.href) ? null : x.href;
  } catch {
    return null;
  }
};

/** Every cited page under root, each with the files (relative, with /) that cite it. @param {string} root */
export function cited(root) {
  const texts = [
    ...DIRS.flatMap(d => {
      try {
        return files(join(root, d));
      } catch {
        return [];
      }
    }),
    ...TOP.map(f => join(root, f)),
  ]
    .map(f => [relative(root, f).split(sep).join("/"), f])
    .filter(([rel]) => !SKIP.test(rel))
    .flatMap(([rel, f]) => {
      try {
        return [[rel, citing(f, readFileSync(f, "utf8"))]];
      } catch {
        return [];
      }
    });
  /** @type {Map<string, Set<string>>} */
  const out = new Map(),
    add = (u, rel) => {
      const c = clean(u);
      if (c) (out.get(c) || out.set(c, new Set()).get(c)).add(rel);
    };
  for (const [rel, t] of texts) for (const m of t.matchAll(URL_RE)) add(m[0], rel);
  // "web.dev/articles/cls" in a doc counts when web.dev is also cited with https://.
  const hosts = new Set([...out.keys()].map(u => new URL(u).hostname));
  for (const [rel, t] of texts)
    if (rel.endsWith(".md"))
      for (const m of t.replace(URL_RE, " ").matchAll(BARE))
        if (hosts.has(m[1].toLowerCase())) add(`https://${m[1]}${m[2]}`, rel);
  return out;
}

const sha = s => createHash("sha256").update(s).digest("hex").slice(0, 16);
// A docs page's own text: its main element when it has one, so menus and footers don't count as changes.
const pageText = html => {
  const s = stripNonContent(html),
    m = s.match(/<main\b[^>]*>([\s\S]*)<\/main>/i) || s.match(/<article\b[^>]*>([\s\S]*)<\/article>/i);
  return textOf(m ? m[1] : s);
};
/** @param {string} url @returns {Promise<{ sha256: string } | { error: string }>} */
export async function read(url) {
  try {
    // Without a language, Google's docs answer in a different one from load to load.
    const res = await fetch(url, {
      headers: { "user-agent": "seo-supervisor-sources", accept: "text/html,*/*", "accept-language": "en" },
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) return { error: `HTTP ${res.status}` };
    const body = await res.text();
    return { sha256: sha(/html/i.test(res.headers.get("content-type") || "") ? pageText(body) : body) };
  } catch (e) {
    return { error: e.cause?.code || e.name };
  }
}

/**
 * Reads each url with get and sorts it against seen. A page that reads differently is read again, and one that differs
 * both times changes on every load (a date or a counter), so it's listed apart. record is the seen.json --update writes.
 * @param {string[]} urls @param {Record<string, { sha256: string, read: string }>} seen
 * @param {(url: string) => Promise<{ sha256?: string, error?: string }>} get @param {string} today
 */
export async function check(urls, seen, get, today, workers = 6) {
  const r = { changed: [], fresh: [], failed: [], unstable: [], gone: [], record: {} },
    queue = [...urls];
  await Promise.all(
    Array.from({ length: workers }, async () => {
      for (let url; (url = queue.shift());) {
        const was = seen[url];
        let now = await get(url);
        if (now.error) {
          r.failed.push([url, now.error]);
          if (was) r.record[url] = was;
          continue;
        }
        if (was && now.sha256 !== was.sha256) {
          const again = await get(url);
          if (again.sha256 !== now.sha256) r.unstable.push(url);
          else r.changed.push(url);
          now = again.sha256 ? again : now;
        }
        if (!was) r.fresh.push(url);
        r.record[url] = was && now.sha256 === was.sha256 ? was : { sha256: now.sha256, read: today };
      }
    }),
  );
  r.gone = Object.keys(seen).filter(u => !urls.includes(u));
  for (const k of ["changed", "fresh", "unstable", "gone"]) r[k].sort();
  r.failed.sort((a, b) => a[0].localeCompare(b[0]));
  r.record = Object.fromEntries(Object.entries(r.record).sort(([a], [b]) => a.localeCompare(b)));
  return r;
}

async function main(argv) {
  const args = parseArgs(argv, { flags: [], booleans: ["list", "update"], positionals: 0, usage: USAGE });
  const pages = cited(ROOT),
    by = u => [...pages.get(u)].sort().join(", ");
  if (args.list) {
    for (const u of [...pages.keys()].sort()) console.log(`${u}\n    ${by(u)}`);
    console.log(`${pages.size} cited pages.`);
    return 0;
  }
  /** @type {Record<string, { sha256: string, read: string }>} */
  let seen = {};
  try {
    seen = JSON.parse(readFileSync(SEEN, "utf8"));
  } catch {
    /* first run: every page is new */
  }
  const r = await check([...pages.keys()], seen, read, today());
  const show = (title, list, line) => {
    if (!list.length) return;
    console.log(`\n${title} (${list.length}):`);
    for (const x of list) console.log(line(x));
  };
  show("Changed since last read", r.changed, u => `  ${u}  (read ${seen[u].read})\n    cited in ${by(u)}`);
  show("Couldn't read", r.failed, ([u, e]) => `  ${u}  ${e}\n    cited in ${by(u)}`);
  show("Not read before", r.fresh, u => `  ${u}`);
  show("Different on every load, so not compared", r.unstable, u => `  ${u}`);
  show("No longer cited (left out of seen.json by --update)", r.gone, u => `  ${u}`);
  const same = pages.size - r.changed.length - r.failed.length - r.fresh.length - r.unstable.length;
  console.log(`\n${same} of ${pages.size} cited pages unchanged.`);
  if (args.update) {
    writeFileSync(
      SEEN,
      `{\n${Object.entries(r.record)
        .map(([u, v]) => `  ${JSON.stringify(u)}: ${JSON.stringify(v)}`)
        .join(",\n")}\n}\n`,
    );
    console.log(`Recorded ${Object.keys(r.record).length} pages in ${relative(ROOT, SEEN)}.`);
    // Read by google-updates.mjs --news.
    writeFileSync(CHECKED, `{ "checked": "${today()}" }\n`);
    console.log(`The rules count as checked on ${today()} (${relative(ROOT, CHECKED)}).`);
  }
  return r.changed.length || r.failed.length ? 1 : 0;
}

if (isMain(import.meta.url)) await runMain(() => main(process.argv.slice(2)));
