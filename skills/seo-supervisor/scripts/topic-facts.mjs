#!/usr/bin/env node
// @ts-check
// The facts behind "Links by meaning" and "One name for each thing" (strategy.md). The agent judges meaning; this
// counts the names and proves each suggested link. Reads the crawl and its page words; contacts nothing.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { isMain } from "./lib/is-main.mjs";
import { parseArgs } from "./lib/args.mjs";
import { Fail, runMain } from "./lib/cli.mjs";

const USAGE = `Usage: node topic-facts.mjs --crawl seo-audit/seo-crawl.json --in seo-audit/topic-ask.json [--out seo-audit/topic-facts.json]

The --in file, either part or both:
  { "names": [{ "thing": "Drain cleaning", "names": ["drain cleaning", "drain unblocking"] }],
    "links": [{ "from": "/blocked-drains/", "to": "/drain-cleaning/", "sentence": "the sentence on the page", "anchor": "words from it" }] }
Leave "sentence" out when no sentence on the page fits yet.`;
const arr = v => (Array.isArray(v) ? v : []);
const str = v => (typeof v === "string" ? v.trim() : "");
const flat = s =>
  str(s)
    .normalize("NFKC")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, " ")
    .toLowerCase();
const textOf = p => arr(p.sections).flatMap(s => [s?.heading, ...arr(s?.sentences)]);

// "drain-cleaning" and "drain cleaning" are one name, and so is a plural in s. A page written without spaces between
// words (Japanese, Chinese, Thai) has no word edges to look for.
const pattern = (name, nospace) => {
  const words = flat(name)
    .split(/[\s-]+/)
    .map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("[\\s-]+");
  return new RegExp(nospace ? words : `(?<![\\p{L}\\p{N}])${words}(?:e?s)?(?![\\p{L}\\p{N}])`, "gu");
};

/**
 * How often each name of a thing is used. The longest name counts first and its words are taken out, so "drain
 * cleaning camera" is never also "drain cleaning".
 * @param {any[]} pages the crawl's page words, each with its title and h1 @param {any[]} things
 */
export function nameUse(pages, things) {
  const all = arr(things).flatMap((t, i) =>
    arr(t?.names)
      .filter(n => flat(n))
      .map(name => ({ i, name, pages: 0, times: 0, titles: 0, on: /** @type {[string, number][]} */ ([]) })),
  );
  const seen = new Set();
  for (const { name } of all) {
    if (seen.has(flat(name))) throw new Fail(`topic-facts: "${name}" is listed twice. Give each name to one thing.`);
    seen.add(flat(name));
  }
  const longest = [...all].sort((a, b) => flat(b.name).length - flat(a.name).length);
  for (const p of pages) {
    let head = flat([p.title, p.h1].filter(Boolean).join(" \n ")),
      body = textOf(p).map(flat).join(" \n ");
    for (const n of longest) {
      const re = pattern(n.name, p.nospace),
        inHead = (head.match(re) || []).length,
        inBody = (body.match(re) || []).length;
      head = head.replace(re, "\0");
      body = body.replace(re, "\0");
      if (!inHead && !inBody) continue;
      n.pages++;
      n.times += inBody;
      if (inHead) n.titles++;
      n.on.push([p.path, inBody + inHead]);
    }
  }
  return arr(things).map((t, i) => ({
    thing: str(t?.thing),
    names: all
      .filter(n => n.i === i)
      .sort((a, b) => b.titles - a.titles || b.pages - a.pages)
      .map(({ name, pages: n, times, titles, on }) => ({
        name,
        pages: n,
        times,
        titles,
        examples: on
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([path]) => path),
      })),
  }));
}

const pathOf = u => {
  try {
    const x = new URL(u, "https://site.invalid");
    return x.pathname + x.search;
  } catch {
    return str(u);
  }
};
/** Each suggested link with ok and why. @param {any[]} pages the crawl's page words @param {any[]} links */
export function checkLinks(pages, links) {
  const at = new Map(pages.map((p, i) => [p.path, i]));
  const why = l => {
    const from = pathOf(l.from),
      to = pathOf(l.to);
    for (const p of [from, to]) if (!at.has(p)) return [false, `${p} isn't an indexable page in the crawl`];
    if (from === to) return [false, "a page can't link to itself"];
    const page = pages[at.get(from) ?? -1];
    if (arr(page.links).includes(at.get(to))) return [false, `${from} already links to ${to}`];
    const sentence = flat(l.sentence);
    if (!sentence) return [true, "new link, in a new sentence the owner has to approve"];
    if (!textOf(page).some(s => flat(s).includes(sentence))) return [false, `that sentence isn't on ${from}`];
    if (!flat(l.anchor) || !sentence.includes(flat(l.anchor))) return [false, "the anchor isn't in the sentence"];
    return [true, "new link"];
  };
  return arr(links).map(l => {
    const [ok, reason] = why(l ?? {});
    return { ...l, ok, why: reason };
  });
}

/** The crawl's page words with each page's title and H1. @param {any} crawl @param {any} words */
export function pagesWithText(crawl, words) {
  if (!crawl?.pageWords) throw new Fail("topic-facts: the crawl has no page words. Run seo-crawl.mjs again.");
  if (words?.stamp !== crawl.pageWords.stamp || !Array.isArray(words.pages))
    throw new Fail(`topic-facts: ${crawl.pageWords.file} is missing or from another crawl. Run seo-crawl.mjs again.`);
  const about = new Map(arr(crawl.pages).map(p => [pathOf(p.url), p]));
  return words.pages.map(p => ({ ...p, title: about.get(p.path)?.title, h1: about.get(p.path)?.h1Text }));
}

const say = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** @param {any} r */
function lines({ names, links, pages, capped }) {
  const out = [`Read ${say(pages, "page")} of the last crawl${capped ? ", which stopped at its page limit" : ""}.`];
  for (const t of names) {
    const used = t.names.filter(n => n.pages);
    out.push("", `${t.thing}: ${say(used.length, "name")}${used.length > 1 ? "" : " in use, so nothing to settle"}`);
    for (const n of t.names)
      out.push(
        n.pages
          ? `- "${n.name}" · ${say(n.pages, "page")}, ${n.titles} of them in the title or H1 · ${n.examples.join(", ")}`
          : `- "${n.name}" · not on the site`,
      );
  }
  if (links.length) out.push("", `Links: ${links.filter(l => l.ok).length} of ${links.length} can be suggested`);
  for (const l of links)
    out.push(`- ${l.ok ? "suggest" : "leave out"} · ${pathOf(l.from)} to ${pathOf(l.to)} · ${l.why}`);
  return out.join("\n");
}

const main = argv => {
  const o = parseArgs(argv, { flags: ["crawl", "in", "out"], positionals: 0, usage: USAGE });
  if (typeof o.crawl !== "string" || typeof o.in !== "string") throw new Fail(USAGE);
  const read = f => {
    try {
      return JSON.parse(readFileSync(f, "utf8"));
    } catch (e) {
      if (e instanceof SyntaxError) throw new Fail(`topic-facts: ${f} isn't valid JSON (${e.message}).`);
      throw e;
    }
  };
  const crawl = read(resolve(o.crawl));
  if (crawl.tool !== "seo-supervisor-crawler") throw new Fail(`topic-facts: ${o.crawl} isn't a crawl file.`);
  const ask = read(resolve(o.in));
  if (!arr(ask.names).length && !arr(ask.links).length)
    throw new Fail(`topic-facts: ${o.in} has no "names" or "links" to check.\n\n${USAGE}`);
  let words = null;
  // Only the file's name is used, so nothing outside the crawl's folder is read.
  if (crawl.pageWords?.file)
    try {
      words = JSON.parse(readFileSync(join(dirname(resolve(o.crawl)), basename(crawl.pageWords.file)), "utf8"));
    } catch {}
  const pages = pagesWithText(crawl, words);
  const facts = { names: nameUse(pages, ask.names), links: checkLinks(pages, ask.links) };
  console.log(lines({ ...facts, pages: pages.length, capped: crawl.stats?.capped }));
  if (typeof o.out !== "string") return;
  const out = resolve(o.out);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ source: "topic-facts", ...facts }, null, 2) + "\n");
  console.log(`\ntopic-facts: wrote ${out}`);
};

if (isMain(import.meta.url)) await runMain(() => main(process.argv.slice(2)));
