// @ts-check
// The skill's own writing guidance, one section at a time, so a chat app gets what a coding agent reads in full.
import { readFileSync } from "node:fs";
import { join } from "node:path";

// commands/seo-brief.md follows strategy.md; commands/seo-grow.md follows grow.md.
const FILES = {
  growth: "grow.md",
  brief: "strategy.md",
  strategy: "strategy.md",
  write: "write.md",
  rewrite: "rewrite.md",
};
const CAP = 12000;

/** @param {string} scripts @param {string} topic @param {string} [section] */
export function guide(scripts, topic, section) {
  const file = FILES[topic];
  if (!file) throw new Error(`No guide "${topic}". The guides: ${Object.keys(FILES).join(", ")}.`);
  const lines = readFileSync(join(scripts, "..", file), "utf8").split(/\r?\n/);
  const heads = lines.flatMap((l, i) =>
    /^#{2,3} /.test(l) ? [{ i, level: l.match(/^#+/)[0].length, text: l.replace(/^#+ /, "").trim() }] : [],
  );
  if (!section)
    return [
      `The ${topic} guide (${file}) has these sections. Ask for one with section:`,
      ...heads.map(h => `${h.level === 3 ? "  - " : "- "}${h.text}`),
    ].join("\n");
  const want = section.toLowerCase();
  const h = heads.find(x => x.text.toLowerCase() === want) || heads.find(x => x.text.toLowerCase().includes(want));
  if (!h) throw new Error(`No section "${section}" in the ${topic} guide. List them by leaving section out.`);
  const end = heads.find(x => x.i > h.i && x.level <= h.level)?.i ?? lines.length;
  const body = lines.slice(h.i, end).join("\n").trim();
  if (body.length <= CAP) return body;
  const next = heads.find(x => x.i > h.i)?.text;
  return `${body.slice(0, CAP)}\n\n(Cut at ${CAP} characters.${next ? ` Ask for section "${next}" to read on.` : ""})`;
}
