// @ts-check
// SEO numbers from other companies: a dry run of the cost, the paid call within the cap, and numbers another
// connector fetched. They're labelled with their source and never change our score.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runScript, whyFailed } from "./run.mjs";
import { capOf, record, spent } from "./spend.mjs";
import { inputOf } from "./summary.mjs";

const NAMES = { dataforseo: "DataForSEO", semrush: "Semrush", ahrefs: "Ahrefs" };
export const KINDS = ["backlinks", "refdomains", "keywords", "positions"];

/** The script and arguments for a request. @param {string} audit @param {any} q */
function planOf(audit, q) {
  const crawl = JSON.parse(readFileSync(join(audit, "seo-crawl.json"), "utf8"));
  const site = new URL(crawl.startUrl).origin;
  // Values from the AI go as --flag=value: a value like "--yes" would otherwise parse as a flag and skip the dry run.
  if (q.country !== undefined && !/^[A-Za-z]{2}$/.test(String(q.country)))
    throw new Error('country is a two-letter country code, like "us" or "gb".');
  if (q.seeds !== undefined && (typeof q.seeds !== "string" || /^\s*-/.test(q.seeds) || /,\s*-/.test(q.seeds)))
    throw new Error(
      'seeds are topics separated by commas, like "bike repair, bicycle service"; none may start with -.',
    );
  const plan = planFor(audit, q, site);
  return { ...plan, args: plan.args.map(([flag, value]) => (value === undefined ? flag : `${flag}=${value}`)) };
}

/** @param {string} audit @param {any} q @param {string} site @returns {{ script: string, args: Array<[string, string?]>, out?: string }} */
function planFor(audit, q, site) {
  if (q.service === "dataforseo" || q.service === "semrush") {
    if (q.what && q.what !== "keywords")
      throw new Error(`${NAMES[q.service]} gives keyword data here (what: "keywords").`);
    const ideas = join(audit, "keyword-ideas.json");
    // DataForSEO grows ideas from seed topics; Semrush only measures given keywords, so its seeds are the keywords.
    /** @type {[string, string] | null} */
    let source = existsSync(ideas) && !q.seeds ? ["--ideas", ideas] : null;
    if (q.seeds && q.service === "dataforseo") source = ["--seeds", q.seeds];
    if (q.seeds && q.service === "semrush") {
      const list = join(audit, "keywords-requested.txt");
      writeFileSync(
        list,
        q.seeds
          .split(",")
          .map(s => s.trim())
          .filter(Boolean)
          .join("\n") + "\n",
      );
      source = ["--keywords", list];
    }
    if (!source)
      throw new Error(
        'Give seeds (topics, comma-separated), or make keyword ideas first with seo_writing action "keyword_ideas".',
      );
    return {
      script: "keyword-data.mjs",
      args: [
        ["--site", site],
        source,
        ["--service", q.service],
        ...(q.country ? [/** @type {[string, string]} */ (["--country", q.country])] : []),
        ["--out", join(audit, "keyword-data.json")],
      ],
    };
  }
  if (q.service === "ahrefs") {
    const what = q.what || "backlinks";
    if (!["backlinks", "refdomains", "organic"].includes(what))
      throw new Error('Ahrefs gives what: "backlinks", "refdomains" or "organic" here.');
    return {
      script: "ahrefs-data.mjs",
      args: [
        ["--site", site],
        ["--what", what],
        ...(q.country ? [/** @type {[string, string]} */ (["--country", q.country])] : []),
        ["--out", join(audit, `ahrefs-${what}.json`)],
      ],
      out: join(audit, `ahrefs-${what}.json`),
    };
  }
  throw new Error(`No paid service "${q.service}". The services: ${Object.keys(NAMES).join(", ")}.`);
}

// The dry run's own words: DataForSEO "at most $0.07", Semrush "40 units in all"; after --yes "spent $0.07" / "used 40 API units".
const expected = (service, out) =>
  service === "dataforseo"
    ? Number(out.match(/at most \$([\d.]+)/)?.[1] ?? NaN)
    : Number((out.match(/([\d,]+) units in all/)?.[1] ?? "NaN").replace(/,/g, ""));
const actual = (service, out) =>
  service === "dataforseo"
    ? Number(out.match(/spent \$([\d.]+)/)?.[1] ?? 0)
    : Number((out.match(/used ([\d,]+) API units/)?.[1] ?? "0").replace(/,/g, ""));
const fmt = (n, unit) => (unit === "dollars" ? `$${n.toFixed(2)}` : `${n.toLocaleString("en-US")} ${unit}`);

/** @param {string} scripts @param {string} audit @param {any} q */
async function dryRun(scripts, audit, q) {
  const plan = planOf(audit, q);
  const r = await runScript(scripts, plan.script, plan.args);
  if (r.code !== 0) throw new Error(whyFailed(r));
  const cap = await capOf(scripts, q.service);
  const left = Math.max(0, cap.amount - spent(audit, q.service));
  return { plan, said: r.stdout.trim(), cost: expected(q.service, r.stdout), cap, left };
}

/** @param {string} scripts @param {string} audit @param {any} q */
export async function costText(scripts, audit, q) {
  const d = await dryRun(scripts, audit, q);
  return `${d.said}\n\nCap: at most ${fmt(d.cap.amount, d.cap.unit)} per audit; ${fmt(d.left, d.cap.unit)} left. Nothing was sent. seo_outside_data makes the request, after the owner says yes.`;
}

// Paid calls run one at a time, so two at once can't both read the same "left" before either is recorded.
let queue = /** @type {Promise<unknown>} */ (Promise.resolve());
/** @param {string} scripts @param {string} audit @param {any} q */
export function fetchOutside(scripts, audit, q) {
  const next = queue.then(() => fetchOne(scripts, audit, q));
  queue = next.catch(() => {});
  return next;
}

/** @param {string} scripts @param {string} audit @param {any} q */
async function fetchOne(scripts, audit, q) {
  const d = await dryRun(scripts, audit, q);
  if (!Number.isFinite(d.cost)) throw new Error(`Couldn't tell what this would cost, so nothing was sent:\n${d.said}`);
  if (d.cost > d.left)
    throw new Error(
      `That would cost ${fmt(d.cost, d.cap.unit)}, more than the ${fmt(d.left, d.cap.unit)} left of the cap (${fmt(d.cap.amount, d.cap.unit)} per audit). Nothing was sent. The owner can raise the cap on the key page (seo_connect action "key"), or ask for less.`,
    );
  // The expected cost is held against the cap before the call; what was really used replaces it when it's known.
  record(audit, q.service, d.cost);
  const r = await runScript(scripts, d.plan.script, [...d.plan.args, "--yes"], { timeoutMs: 55000 });
  const known = actual(q.service, r.stdout);
  if (known && known !== d.cost) record(audit, q.service, known - d.cost);
  const used = known || d.cost;
  if (r.code !== 0) throw new Error(`${NAMES[q.service]} didn't answer as expected: ${whyFailed(r)}`);
  // Ahrefs' numbers go with the other outside data: labelled, dated, never in the score.
  if (q.service === "ahrefs" && d.plan.out && existsSync(d.plan.out)) {
    const got = JSON.parse(readFileSync(d.plan.out, "utf8"));
    const value =
      got.what === "backlinks" ? { ...got.metrics, domainRating: got.domainRating } : got.refdomains || got.keywords;
    const kind = got.what === "organic" ? "keywords" : got.what;
    saveOutside(audit, [{ source: "Ahrefs API v3 (owner's key)", date: got.fetchedAt.slice(0, 10), kind, value }]);
  }
  await redraw(scripts, audit);
  return `${r.stdout.trim()}\n\nRecorded against the cap: ${fmt(used, d.cap.unit)}. The report is rebuilt with the new numbers.`;
}

/** Rebuilds the report so it shows the outside numbers just saved. @param {string} scripts @param {string} audit */
export async function redraw(scripts, audit) {
  const input = inputOf(audit);
  if (input)
    await runScript(scripts, "render-report.mjs", [input.file, "--out", join(audit, "report.html"), "--with-data"]);
  return !!input;
}

/** Numbers another connector fetched: each must name its source and date. @param {string} audit @param {any[]} items */
export function saveOutside(audit, items) {
  const clean = items.map((it, i) => {
    const where = `item ${i + 1}`;
    if (typeof it?.source !== "string" || !it.source.trim())
      throw new Error(`${where} has no source: name the connector tool the numbers came from.`);
    if (typeof it.date !== "string" || Number.isNaN(Date.parse(it.date)))
      throw new Error(`${where} has no date: give the day the numbers were fetched, like "2026-12-09".`);
    if (!KINDS.includes(it.kind)) throw new Error(`${where}: kind is one of ${KINDS.join(", ")}.`);
    if (it.value === undefined || it.value === null) throw new Error(`${where} has no value.`);
    return {
      source: it.source.trim(),
      date: it.date,
      kind: it.kind,
      ...(it.page ? { page: String(it.page) } : {}),
      value: it.value,
    };
  });
  const file = join(audit, "outside-data.json");
  const now = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { items: [] };
  const next = { items: [...now.items, ...clean] };
  writeFileSync(file + ".tmp", JSON.stringify(next, null, 2));
  renameSync(file + ".tmp", file);
  return clean.length;
}

/** One line for summaries. @param {string} audit */
export function outsideNote(audit) {
  const file = join(audit, "outside-data.json");
  if (!existsSync(file)) return null;
  const { items = [] } = JSON.parse(readFileSync(file, "utf8"));
  if (!items.length) return null;
  const sources = [...new Set(items.map(i => i.source))].slice(0, 4).join(", ");
  return `Outside data: ${items.length} item(s) from ${sources}, in outside-data.json. They don't change the score.`;
}
