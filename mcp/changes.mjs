// @ts-check
// The fix kit as change sets: each change a builder's own connector can make, or the owner pastes, with the
// builder's steps. What each builder's official connector or API can change: design spec section 10 (9 Dec 2026).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { modelOf } from "./summary.mjs";
import { runScript } from "./run.mjs";

/** @typedef {"title" | "description" | "redirect" | "robots" | "schema"} Field */
/** @typedef {{ finding: string, page: string, field: Field, old: string | null, new: string | null,
 *   how: "connector" | "paste" }} Change */

// Fields a builder's own connector can write, by the name platform-steps.json uses.
const CONNECTOR = {
  "Yoast SEO": ["title", "description"],
  Wix: ["title", "description", "redirect", "robots", "schema"],
  Webflow: ["title", "description", "schema"],
  Shopify: ["redirect"], // product and collection SEO too, below; pages and robots.txt: paste
};
const STEP_KEY = { title: "titles", description: "titles", redirect: "redirects", robots: "robots", schema: "schema" };
const HEAD = [
  "page",
  "title now",
  "characters",
  "description now",
  "characters",
  "problems",
  "new title",
  "new description",
];

const same = (a, b) => {
  try {
    return new URL(a).href === new URL(b).href;
  } catch {
    return a === b;
  }
};

/** platform-steps.json's name for a builder: exact, any case, or the plugin a WordPress site uses. */
export function builderName(scripts, wanted, crawl) {
  const steps = JSON.parse(readFileSync(join(scripts, "data", "platform-steps.json"), "utf8")).platforms;
  const names = Object.keys(steps);
  const pick = s => names.find(n => n.toLowerCase() === String(s || "").toLowerCase());
  const name = pick(wanted) || pick(crawl?.platform?.plugin) || pick(crawl?.platform?.name) || null;
  return { name, steps: name ? steps[name] : null, guessed: !wanted && !!name };
}

const csvLib = async scripts => import(pathToFileURL(join(scripts, "lib", "csv.mjs")).href);
const read = f => (existsSync(f) ? readFileSync(f, "utf8") : null);

/** @param {string} scripts @param {string} audit @param {string} [wanted] */
export async function changeSets(scripts, audit, wanted) {
  const { model, crawl } = await modelOf(audit);
  const { parseCsv } = await csvLib(scripts);
  const builder = builderName(scripts, wanted, crawl);
  const kit = join(audit, "fix-kit");
  const open = model.findings.filter(f => !["fixed", "wontfix", "won't fix"].includes(String(f.status || "open")));
  const idsFor = (page, re) =>
    open
      .filter(f => re.test(String(f.rule)) && (f.evidence || []).some(e => same(e?.url, page)))
      .map(f => f.id)
      .join(", ");
  const how = (field, page) => {
    const can = CONNECTOR[builder.name] || [];
    const shopItem = builder.name === "Shopify" && /\/(products|collections)\//.test(new URL(page).pathname);
    return can.includes(field) || (shopItem && (field === "title" || field === "description")) ? "connector" : "paste";
  };
  /** @type {Change[]} */
  const out = [];
  const meta = read(join(kit, "titles-and-descriptions.csv"));
  for (const r of meta ? parseCsv(meta) : []) {
    const both = !/title|description/i.test(r.problems);
    for (const field of /** @type {Field[]} */ (["title", "description"]))
      if (both || new RegExp(field, "i").test(r.problems))
        out.push({
          finding: idsFor(r.page, field === "title" ? /^META-0[19]$/ : /^META-0[29]$/),
          page: r.page,
          field,
          old: (field === "title" ? r["title now"] : r["description now"]) || null,
          new: (field === "title" ? r["new title"] : r["new description"]) || null,
          how: how(field, r.page),
        });
  }
  const moves = read(join(kit, "redirects.csv"));
  for (const r of moves ? parseCsv(moves) : [])
    out.push({
      finding: "",
      page: r["old address"],
      field: "redirect",
      old: null,
      new: r["new address"] || null,
      how: how("redirect", r["old address"]),
    });
  for (const f of open.filter(
    f => /^SCHEMA-|^LOCAL-/.test(String(f.rule)) && /schema|structured/i.test(f.title || ""),
  )) {
    const page = f.evidence?.[0]?.url || crawl.startUrl;
    out.push({
      finding: f.id,
      page,
      field: "schema",
      old: null,
      new: read(join(kit, "schema", `${f.id}.json`)),
      how: how("schema", page),
    });
  }
  if (open.some(f => f.rule === "CRAWL-01")) {
    const page = new URL("/robots.txt", crawl.startUrl).href;
    out.push({
      finding: open.find(f => f.rule === "CRAWL-01").id,
      page,
      field: "robots",
      old: null,
      new: read(join(kit, "robots.txt")),
      how: how("robots", page),
    });
  }
  return { changes: out, builder };
}

/** Writes values the AI wrote into the fix kit. @param {string} scripts @param {string} audit
 * @param {Array<{ page: string, field: Field, value: string, finding?: string }>} items @returns {Promise<string[]>} */
export async function saveChanges(scripts, audit, items) {
  const { parseCsv, toCsv } = await csvLib(scripts);
  const kit = join(audit, "fix-kit"),
    file = join(kit, "titles-and-descriptions.csv");
  const rows = read(file) ? parseCsv(read(file)) : [];
  const done = [];
  for (const it of items) {
    const value = String(it.value ?? "").trim();
    if (!value) throw new Error(`The new ${it.field} for ${it.page} is empty.`);
    if (it.field === "title" || it.field === "description") {
      const r = rows.find(x => same(x.page, it.page));
      if (!r)
        throw new Error(`${it.page} isn't in the fix kit's titles and descriptions. See seo_results action "changes".`);
      r[it.field === "title" ? "new title" : "new description"] = value;
    } else if (it.field === "schema") {
      if (!/^[A-Z]+-\d{3}$/.test(String(it.finding)))
        throw new Error('A schema change needs its finding, like "C-004".');
      JSON.parse(value); // must be JSON-LD
      mkdirSync(join(kit, "schema"), { recursive: true });
      writeFileSync(join(kit, "schema", `${it.finding}.json`), value + "\n");
    } else if (it.field === "robots")
      writeFileSync(join(kit, "robots.txt"), value.endsWith("\n") ? value : value + "\n");
    else throw new Error(`${it.field} changes are made in the builder: there's no file to save them in.`);
    done.push(`${it.field} for ${it.page}`);
  }
  if (rows.length)
    writeFileSync(
      file,
      toCsv([
        HEAD,
        ...rows.map(r => [
          r.page,
          r["title now"],
          (r["title now"] || "").length,
          r["description now"],
          (r["description now"] || "").length,
          r.problems,
          r["new title"],
          r["new description"],
        ]),
      ]),
    );
  return done;
}

/** Rebuilds the fix kit from the audit file, keeping titles and descriptions already written for pages still in it.
 * @param {string} scripts @param {string} audit @param {string} auditFile */
export async function refreshKit(scripts, audit, auditFile) {
  const { parseCsv } = await csvLib(scripts);
  const file = join(audit, "fix-kit", "titles-and-descriptions.csv");
  const written = (read(file) ? parseCsv(read(file)) : []).filter(r => r["new title"] || r["new description"]);
  await runScript(scripts, "fix-kit.mjs", ["--audit", auditFile, "--out", join(audit, "fix-kit")]);
  const rows = read(file) ? parseCsv(read(file)) : [];
  const keep = [];
  for (const w of written) {
    const r = rows.find(x => same(x.page, w.page));
    if (!r) continue;
    if (w["new title"]) keep.push({ page: w.page, field: /** @type {Field} */ ("title"), value: w["new title"] });
    if (w["new description"])
      keep.push({ page: w.page, field: /** @type {Field} */ ("description"), value: w["new description"] });
  }
  if (keep.length) await saveChanges(scripts, audit, keep);
}

let rulesText = null;
/** The title and description rules, in full, from the skill's own rule files. @param {string} scripts */
async function metaRules(scripts) {
  if (rulesText !== null) return rulesText;
  const out = join(tmpdir(), `seo-supervisor-meta-rules-${process.pid}.md`);
  const r = await runScript(scripts, "rules-digest.mjs", ["--rules", "META-01,META-02,META-09", "--out", out]);
  rulesText = r.code === 0 && existsSync(out) ? readFileSync(out, "utf8") : "";
  return rulesText;
}

/** @param {string} scripts @param {string} audit @param {string | undefined} wanted @param {"concise" | "detailed"} format */
export async function changesText(scripts, audit, wanted, format) {
  const { changes, builder } = await changeSets(scripts, audit, wanted);
  if (!changes.length)
    return 'The fix kit has no changes for a website builder. Each finding\'s own fix is in seo_results action "finding".';
  const who = builder.name
    ? `${builder.name}${builder.guessed ? " (a guess from the site's code: confirm it with the owner)" : ""}`
    : "the site (no website builder recognised)";
  const lines = [`Changes for ${who}, ${changes.length} in all:`];
  changes.forEach((c, i) =>
    lines.push(
      `${i + 1}. ${c.page} | ${c.field} | now: ${c.old ?? "(none)"} | new: ${c.new ?? "(blank: write it)"} | how: ${c.how}${c.finding ? ` | ${c.finding}` : ""}`,
    ),
  );
  if (builder.steps) {
    lines.push("", `How to make them in ${builder.name}:`);
    for (const key of new Set(changes.map(c => STEP_KEY[c.field])))
      if (builder.steps[key]) lines.push(`- ${key}: ${builder.steps[key]}`);
  }
  lines.push(
    "",
    '"connector": the builder\'s own connector in this app can make it; make one at a time after the owner says yes, then call seo_verify_fix. "paste": the owner pastes it into the builder.',
  );
  if (changes.some(c => !c.new && (c.field === "title" || c.field === "description"))) {
    const rules = await metaRules(scripts);
    const heads = rules
      .split("\n")
      .filter(l => l.startsWith("### "))
      .map(l => l.slice(4).replace(/ \(rules\/.*$/, ""));
    lines.push(
      "",
      'Write the blank titles and descriptions from each page\'s own content, then save them with seo_save action "changes". The rules:',
      ...(format === "detailed" ? [rules] : heads.map(h => `- ${h}`)),
    );
    if (format !== "detailed") lines.push('(response_format "detailed" gives the rules in full.)');
  }
  return lines.join("\n");
}
