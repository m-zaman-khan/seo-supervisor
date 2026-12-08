#!/usr/bin/env node
// Builds the README's animated pictures, each light and dark: hero (the report's gauge as the two blockers are fixed),
// terminal (install, audit, fix), guard (a noindex stopped) and tour (the report's tabs). Every number and line comes
// from the sample report and the tools' own output. --shots first takes the tour's screenshots of docs/index.html.
//   node docs/images/readme/build.mjs [--shots]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join, extname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url)),
  ROOT = join(HERE, "..", "..", ".."),
  SHOTS = join(HERE, "shots");
const { version } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const font = (file, family) =>
  `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,${readFileSync(join(ROOT, "docs", "fonts", file)).toString("base64")}) format("woff2")}`;
const FONTS = font("geist.woff2", "Geist") + font("geist-mono.woff2", "Geist Mono");
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const TABS = ["overview", "findings", "search-ai", "links", "speed"];

// The landing page's own palette (seo-supervisor.zamankhan.dev), and its dark counterpart. The *Ink colours are the
// status colours dark enough to read as text.
const THEMES = {
  light: {
    panel: "#ffffff",
    sunk: "#f6f7f9",
    line: "#e7eaee",
    ink: "#16191f",
    ink2: "#3e4551",
    mute: "#5a6270",
    accent: "#2459c9",
    accentSoft: "#eaf0fc",
    critical: "#d64040",
    poor: "#e9772e",
    fair: "#d99a12",
    good: "#5fa84a",
    excellent: "#238a52",
    poorInk: "#b4561a",
    goodInk: "#238a52",
    poorSoft: "#fdf0e6",
    goodSoft: "#e8f5ec",
    del: "#d64040",
    delSoft: "#fcebeb",
  },
  dark: {
    panel: "#16191f",
    sunk: "#0c0e12",
    line: "#2c323c",
    ink: "#eff1f4",
    ink2: "#c9ced6",
    mute: "#a3aab5",
    accent: "#6f9bff",
    accentSoft: "#1b2640",
    critical: "#f07070",
    poor: "#f08a45",
    fair: "#e6b13a",
    good: "#74c35f",
    excellent: "#3fb27a",
    poorInk: "#f08a45",
    goodInk: "#6fd08f",
    poorSoft: "#2d1f14",
    goodSoft: "#15281d",
    del: "#f07070",
    delSoft: "#2d1717",
  },
};
const vars = t =>
  Object.entries(t)
    .map(([k, v]) => `--${k.replace(/[A-Z]/g, c => "-" + c.toLowerCase())}:${v}`)
    .join(";");
const svg = (w, h, t, css, body, title) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}">
<title>${esc(title)}</title>
<style>
${FONTS}
svg{${vars(t)};fill:var(--ink)}
text{font-family:"Geist",system-ui,sans-serif}
.mono{font-family:"Geist Mono",ui-monospace,monospace;white-space:pre}
.pop{transform-box:fill-box;transform-origin:center}
${css}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style>
<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="18" fill="var(--panel)" stroke="var(--line)" stroke-width="1.5"/>
${body}
</svg>
`;

// One looping animation of D seconds. Stops are [second, declarations]; values are held from the first stop back to the
// start and from the last on to the end. An element's own rule is its resting state, which is what reduced motion shows,
// so every picture rests on its last frame.
const EASE = "cubic-bezier(.4,0,.2,1)";
let uid = 0;
function anim(sel, rest, D, stops) {
  const name = `k${uid++}`,
    pts = [...stops];
  if (pts[0][0] > 0) pts.unshift([0, pts[0][1]]);
  if (pts.at(-1)[0] < D) pts.push([D, pts.at(-1)[1]]);
  const pct = s => +((Math.min(D, Math.max(0, s)) / D) * 100).toFixed(3);
  return `${sel}{${rest};animation:${name} ${D}s ${EASE} infinite both}@keyframes ${name}{${pts.map(([s, css]) => `${pct(s)}%{${css}}`).join("")}}\n`;
}
// Appears at `at` and stays; the scene's own fade ends the loop.
const show = (sel, D, at, rest = "") =>
  anim(sel, rest, D, [
    [at, "opacity:0"],
    [at + 0.15, "opacity:1"],
  ]);
const hide = (sel, D, at) =>
  anim(sel, "opacity:0", D, [
    [at, "opacity:1"],
    [at + 0.15, "opacity:0"],
  ]);
// The whole scene fades in at the start of each loop and out at its end, so a loop never runs backwards.
const scene = D =>
  anim(".scene", "", D, [
    [0, "opacity:0"],
    [0.45, "opacity:1"],
    [D - 0.75, "opacity:1"],
    [D - 0.15, "opacity:0"],
  ]);
const tick = (x, y) =>
  `<circle cx="${x}" cy="${y}" r="10" fill="var(--good)"/><path d="M${x - 4.5} ${y + 0.3}l3 3 6-6.6" fill="none" stroke="var(--panel)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`;
const open = (x, y) =>
  `<circle cx="${x}" cy="${y}" r="9" fill="none" stroke="var(--critical)" stroke-width="2"/><circle cx="${x}" cy="${y}" r="3.5" fill="var(--critical)"/>`;

// The report's own gauge (report/overview.mjs). 59 between the fixes, because the blocker still open caps the score.
function hero(t) {
  const D = 14,
    deg = v => `rotate(${+(1.8 * v).toFixed(1)}deg)`;
  const pt = (x, r) => {
    const a = Math.PI * (1 - x / 100);
    return [150 + r * Math.cos(a), 150 - r * Math.sin(a)].map(n => +n.toFixed(2));
  };
  const band = ([a, b, c]) => {
    const [x1, y1] = pt(a + (a ? 0.9 : 0), 118),
      [x2, y2] = pt(b - (b < 100 ? 0.9 : 0), 118);
    return `<path d="M${x1} ${y1}A118 118 0 0 1 ${x2} ${y2}" stroke="var(--${c})"/>`;
  };
  const [gx, gy] = pt(86, 118),
    [lx, ly] = pt(86, 84);
  const column = (cls, x, digits) =>
    `<g class="${cls}">${digits.map((d, i) => `<text x="${x}" y="${148 + i * 90}" font-size="78" font-weight="700" text-anchor="middle" letter-spacing="-2">${d}</text>`).join("")}</g>`;
  const step1 = [2.8, 3.8],
    step2 = [6.3, 7.6];
  let css = scene(D);
  css += anim(".needle", `transform-origin:150px 150px;transform:${deg(86)}`, D, [
    [step1[0], `transform:${deg(49)}`],
    [step1[1], `transform:${deg(59)}`],
    [step2[0], `transform:${deg(59)};animation-timing-function:cubic-bezier(.34,1.4,.64,1)`],
    [step2[1], `transform:${deg(86)}`],
  ]);
  css += anim(".tens", "transform:translateY(-360px)", D, [
    [step1[0], "transform:translateY(0)"],
    [step1[1], "transform:translateY(-90px)"],
    [step2[0], "transform:translateY(-90px)"],
    [step2[1], "transform:translateY(-360px)"],
  ]);
  css += anim(".ones", "transform:translateY(-630px)", D, [
    [step2[0], "transform:translateY(0)"],
    [step2[1], "transform:translateY(-630px)"],
  ]);
  css += anim(".num", "fill:var(--good-ink)", D, [
    [step2[0], "fill:var(--poor-ink)"],
    [step2[1], "fill:var(--good-ink)"],
  ]);
  css += anim(".goal-ring", "fill:var(--excellent)", D, [
    [step2[1] - 0.1, "fill:var(--panel)"],
    [step2[1] + 0.1, "fill:var(--excellent)"],
  ]);
  css += anim(".pulse", "opacity:0", D, [
    [step2[1] - 0.01, "opacity:0;transform:scale(1)"],
    [step2[1], "opacity:.9;transform:scale(1)"],
    [step2[1] + 0.9, "opacity:0;transform:scale(2.8)"],
  ]);
  // Reached, the goal needs no label: the needle covers it.
  css += hide(".goal-label", D, step2[1] - 0.35);
  css += hide(".chip-poor", D, 7.1) + show(".chip-good", D, 7.1);
  css +=
    hide(".v0", D, 3.0) +
    anim(".v1", "opacity:0", D, [
      [3.0, "opacity:0"],
      [3.15, "opacity:1"],
      [6.6, "opacity:1"],
      [6.75, "opacity:0"],
    ]);
  css += show(".v2", D, 6.6);
  css +=
    hide(".open2", D, 2.5) +
    anim(".tick2", "", D, [
      [2.5, "opacity:0;transform:scale(.5)"],
      [2.75, "opacity:1;transform:scale(1)"],
    ]);
  css +=
    hide(".open1", D, 6.0) +
    anim(".tick1", "", D, [
      [6.0, "opacity:0;transform:scale(.5)"],
      [6.25, "opacity:1;transform:scale(1)"],
    ]);
  const verdicts = [
    ["Not ready: 2 blockers to fix first.", "Each open blocker caps the score: 2 open, so it stops at 49."],
    ["Not ready: 1 blocker to fix first.", "1 blocker still open, so it stops at 59."],
    ["Needs work: 3 high-severity issues.", "No blockers left, so nothing caps the score."],
  ];
  const row = (y, n, id, title, who) => `
<g transform="translate(430 ${y})">
  <g class="open${n}">${open(11, 11)}</g><g class="tick${n} pop">${tick(11, 11)}</g>
  <text x="34" y="16" font-size="15" font-weight="500" class="mono" fill="var(--mute)">${id}</text>
  <text x="96" y="16" font-size="17" font-weight="500">${esc(title)}</text>
  <text x="96" y="39" font-size="14" fill="var(--mute)">${esc(who)}</text>
</g>`;
  const chip = (cls, label, ink, soft) => {
    const w = 44 + label.length * 8.8,
      x = 208 - w / 2;
    return `<g class="${cls}"><rect x="${x}" y="270" width="${w}" height="30" rx="15" fill="var(--${soft})"/><circle cx="${x + 18}" cy="285" r="4" fill="var(--${ink})"/><text x="${x + 30}" y="290.5" font-size="15" font-weight="600" fill="var(--${ink})">${label}</text></g>`;
  };
  const body = `<g class="scene">
<svg x="28" y="36" width="360" height="213.6" viewBox="0 0 300 178" overflow="visible">
  <defs><clipPath id="win"><rect x="80" y="74" width="140" height="88"/></clipPath></defs>
  <g fill="none" stroke-width="22">${[
    [0, 40, "critical"],
    [40, 60, "poor"],
    [60, 75, "fair"],
    [75, 90, "good"],
    [90, 100, "excellent"],
  ]
    .map(band)
    .join("")}</g>
  <circle class="goal-ring" cx="${gx}" cy="${gy}" r="7.5" stroke="var(--excellent)" stroke-width="2.5" stroke-dasharray="3 2.4"/>
  <text class="goal-label" x="${lx}" y="${ly + 4}" font-size="12" font-weight="600" text-anchor="middle" fill="var(--good-ink)">Goal 86</text>
  <g class="needle"><path d="M90 150 L48 146.6 Q45 150 48 153.4 Z" fill="var(--ink)"/><circle cx="32" cy="150" r="9" fill="var(--panel)" stroke="var(--ink)" stroke-width="3.5"/></g>
  <circle class="pulse pop" cx="${gx}" cy="${gy}" r="10" fill="none" stroke="var(--excellent)" stroke-width="2"/>
  <g class="num" clip-path="url(#win)">${column("tens", 126, [4, 5, 6, 7, 8])}${column("ones", 174, [9, 0, 1, 2, 3, 4, 5, 6])}</g>
  <text x="150" y="172" font-size="13" text-anchor="middle" fill="var(--mute)">out of 100</text>
  <text x="32" y="176" font-size="12" text-anchor="middle" fill="var(--mute)">0</text>
  <text x="268" y="176" font-size="12" text-anchor="middle" fill="var(--mute)">100</text>
</svg>
${chip("chip-poor", "Poor", "poor-ink", "poor-soft")}${chip("chip-good", "Good", "good-ink", "good-soft")}
${verdicts.map(([v, cap], i) => `<g class="v${i}"><text x="430" y="78" font-size="22" font-weight="600">${esc(v)}</text><text x="430" y="262" font-size="15" fill="var(--ink2)">${esc(cap)}</text></g>`).join("")}
${row(112, 2, "F-002", "The home page is noindex", "the agent fixes it")}
${row(180, 1, "F-001", "80 town pages differ only by the town name", "after your go-ahead")}
<text x="430" y="300" font-size="13" fill="var(--mute)">Sample report: Limmat Plumbing &amp; Heating, 1,240 pages</text>
</g>`;
  return svg(
    900,
    330,
    t,
    css,
    body,
    "The sample site's score on SEO Supervisor's gauge: 49 out of 100, Poor, with 2 blockers. The agent fixes the home page's noindex and the score rises to 59, still capped by the one blocker left; once the 80 near-identical town pages are dealt with, it reaches the goal, 86, Good.",
  );
}

// The installer's, the audit's and the fix's own output, scrolling as a terminal does.
function terminal(t) {
  const D = 19,
    FS = 13,
    CW = FS * 0.6,
    LH = 21,
    ROWS = 16,
    X = 42,
    TOP = 46;
  const C = {
    cyan: "var(--accent)",
    green: "var(--good-ink)",
    dim: "var(--mute)",
    out: "var(--ink2)",
    warn: "var(--poor-ink)",
  };
  const rows = []; // { at, items: [{ col, segs: [[text, colour, bold]] }], glyphs: [svg] }
  const cursors = [];
  let time = 0.2,
    css = scene(D);
  const add = (items, at = time) => rows.push({ at, items, glyphs: [] }) - 1;
  // A glyph centred in its column, so a fallback font's wider glyph can't push into the text beside it.
  const glyph = (r, col, ch, colour, cls = "") =>
    rows[r].glyphs.push(
      `<text${cls ? ` class="${cls}"` : ""} x="${X + (col + 0.5) * CW}" y="${TOP + r * LH}" font-size="${FS}" text-anchor="middle" fill="${colour}">${ch}</text>`,
    );
  const line = (segs, col = 0) => add([{ col, segs }]);
  const wrap = (text, width) => {
    const out = [""];
    for (const w of text.split(" ")) {
      const cur = out.at(-1);
      if (cur && cur.length + 1 + w.length > width) out.push(w);
      else out[out.length - 1] = cur ? `${cur} ${w}` : w;
    }
    return out;
  };
  const say = (text, colour = C.out, gap = 0.1) => {
    for (const part of wrap(text, 100)) line([[part, colour]]);
    time += gap;
  };
  const blank = () => line([]);
  const type = (prompt, text) => {
    const r = line([[prompt, C.dim]]),
      start = time + 0.15,
      end = start + text.length * 0.055;
    rows[r].typed = { text, start, end, prompt };
    cursors.push({ r, col: prompt.length, start, end, len: text.length });
    time = end + 0.5;
  };
  // A list as the installer draws it: the pointer at column 0, the choice at 2, the rest from 4. A single choice marks
  // the pointer's row; a checklist marks each ticked row.
  const list = (items, multi) =>
    items.map(([label, hint, on], i) => {
      const r = add([{ col: 4, segs: [[label, C.out], ...(hint ? [["  " + hint, C.dim]] : [])] }]);
      if (multi) glyph(r, 2, on ? "◉" : "◯", on ? C.green : C.out);
      else glyph(r, 2, i ? "○" : "●", i ? C.out : C.cyan);
      return r;
    });
  const pointer = (r, moves = []) => {
    const cls = `p${r}`,
      last = moves.length ? moves.at(-1)[1] : 0;
    glyph(r, 0, "❯", C.cyan, cls);
    if (moves.length)
      css += anim(`.${cls}`, `transform:translateY(${last * LH}px)`, D, [
        [moves[0][0] - 0.01, "transform:translateY(0)"],
        ...moves.flatMap(([at, d], i) => [
          [at, `transform:translateY(${(i ? moves[i - 1][1] : 0) * LH}px)`],
          [at + 0.01, `transform:translateY(${d * LH}px)`],
        ]),
      ]);
  };

  type("$ ", "npx seo-supervisor");
  blank();
  say(`SEO Supervisor ${version}`, "var(--ink)", 0);
  blank();
  time += 0.3;
  add([
    {
      col: 0,
      segs: [
        ["?", C.cyan],
        [" Install for", "var(--ink)", 1],
      ],
    },
  ]);
  const scope = list(
    [
      ["Me, in every project", "each agent's folder in your home directory"],
      ["This project only", "~/my-site, to commit for your team"],
    ],
    false,
  );
  pointer(scope[0]);
  time += 0.75;
  add([
    {
      col: 0,
      segs: [
        ["?", C.cyan],
        [" Which agents?", "var(--ink)", 1],
        [" (space to select, a for all, enter to confirm)", C.dim],
      ],
    },
  ]);
  const pad = s => s.padEnd(36);
  const agents = list(
    [
      [pad("Claude Code"), "found · ~/.claude/skills", true],
      [pad("Cursor"), "found · ~/.cursor/skills", true],
      [pad("Codex"), "~/.agents/skills", false],
      [pad("Devin (formerly Windsurf)"), "~/.config/devin/skills", false],
    ],
    true,
  );
  line([["…", C.dim]], 2);
  const toggleAt = time + 1.35;
  pointer(agents[0], [
    [time + 0.6, 1],
    [time + 0.95, 2],
  ]);
  // Space ticks Codex, which wasn't found: the installer makes its folder.
  const codex = agents[2];
  rows[codex].glyphs = [];
  glyph(codex, 2, "◯", C.out, "off");
  glyph(codex, 2, "◉", C.green, "on");
  css += hide(".off", D, toggleAt) + show(".on", D, toggleAt);
  time = toggleAt + 0.55;
  const ask = wrap(
    "Add Lighthouse for speed and quality scores? It's optional, about 170 MB, installed in ~/.seo-supervisor/tools (not your project).",
    98,
  );
  add([
    {
      col: 0,
      segs: [
        ["?", C.cyan],
        [" " + ask[0], "var(--ink)", 1],
      ],
    },
  ]);
  for (const part of ask.slice(1)) line([[part, "var(--ink)", 1]]);
  pointer(list([["No"], ["Yes, install it"]], false)[0]);
  time += 0.75;
  say("skill    ~/.claude/skills/seo-supervisor  (Claude Code)");
  say(
    "commands /seo-audit /seo-brief /seo-connect /seo-fix /seo-grow /seo-launch /seo-review /seo-rewrite /seo-setup /seo-watch  (~/.claude/commands)",
  );
  say("skill    ~/.cursor/skills/seo-supervisor  (Cursor)");
  say("agents   seo-auditor seo-reviewer seo-rule-judge  (~/.cursor/agents)");
  say("guard    ~/.cursor/hooks.json");
  say("skill    ~/.agents/skills/seo-supervisor  (Codex)");
  say("guard    ~/.codex/hooks.json", C.out, 0.2);
  blank();
  say(`SEO Supervisor ${version} installed for Claude Code, Cursor, Codex.`, C.green);
  say(
    'In Claude Code run /seo-audit (or /seo-setup for a site with no SEO yet). In the other agents, ask: "audit the SEO of this site".',
  );
  say("Codex runs the guard hook once you trust it: type /hooks in Codex.", C.out, 0.5);
  blank();
  type("$ ", "claude");
  type("> ", "/seo-audit");
  time += 0.9;
  say("SEO health score: 49/100 (Poor). Not ready: 2 blockers to fix first.", C.warn, 0.22);
  say("Fixing the 2 blockers raises it to 86/100 (Good).", C.green, 0.22);
  say("Open: 14 (2 blocker, 3 high, 1 decision, 4 medium, 4 low) · fixed: 2 · rules passing: 20 of 33", C.out, 0.22);
  say("Wrote: seo-audit/seo-audit.html, seo-audit/seo-audit.md", C.dim, 0.4);
  blank();
  type("> ", "/seo-fix F-002");
  time += 0.7;
  say("SEO health score: 59/100 (Poor). Not ready: 1 blocker to fix first.", C.warn, 0.25);
  say("Fixing the blocker raises it to 86/100 (Good).", C.green);
  if (time > D - 4) throw new Error(`the terminal runs to ${time.toFixed(1)} s, past its ${D} s loop`);

  let body = "";
  rows.forEach((row, r) => {
    const y = TOP + r * LH;
    const texts = row.items
      .map(
        ({ col, segs }) =>
          `<text class="mono" x="${X + col * CW}" y="${y}" font-size="${FS}">${segs.map(([s, c, b]) => `<tspan fill="${c}"${b ? ' font-weight="600"' : ""}>${esc(s)}</tspan>`).join("")}</text>`,
      )
      .join("");
    if (row.typed) {
      const { text, start, end, prompt } = row.typed,
        x0 = X + prompt.length * CW;
      css += anim(`#m${r}`, "transform-box:fill-box;transform-origin:left", D, [
        [start, `transform:scaleX(0);animation-timing-function:steps(${text.length},end)`],
        [end, "transform:scaleX(1)"],
      ]);
      body += `<clipPath id="c${r}"><rect id="m${r}" x="${x0}" y="${y - 15}" width="${text.length * CW + 1}" height="21"/></clipPath>`;
      body += `<g class="r${r}">${texts}<text class="mono" x="${x0}" y="${y}" font-size="${FS}" font-weight="500" fill="var(--ink)" clip-path="url(#c${r})">${esc(text)}</text>${row.glyphs.join("")}</g>`;
    } else body += `<g class="r${r}">${texts}${row.glyphs.join("")}</g>`;
    css += show(`.r${r}`, D, row.at);
  });
  // The cursor blinks in a parent, since its own animation moves it.
  cursors.forEach(({ r, col, start, end, len }, i) => {
    const shown = rows[r].at,
      next = rows[r + 1]?.at ?? D,
      w = len * CW;
    body += `<g class="blink"><rect class="cur${i}" x="${X + col * CW}" y="${TOP + r * LH - 12}" width="${CW}" height="16" fill="var(--ink)"/></g>`;
    css += anim(`.cur${i}`, "opacity:0", D, [
      [shown - 0.01, "opacity:0;transform:translateX(0)"],
      [shown, "opacity:1;transform:translateX(0)"],
      [start, `opacity:1;transform:translateX(0);animation-timing-function:steps(${len},end)`],
      [end, `opacity:1;transform:translateX(${w}px)`],
      [next - 0.01, `opacity:1;transform:translateX(${w}px)`],
      [next, `opacity:0;transform:translateX(${w}px)`],
    ]);
  });
  const steps = [];
  let shift = 0;
  rows.forEach((row, r) => {
    const need = Math.max(0, r + 1 - ROWS);
    if (need > shift) {
      steps.push(
        [row.at, `transform:translateY(-${shift * LH}px)`],
        [row.at + 0.12, `transform:translateY(-${need * LH}px)`],
      );
      shift = need;
    }
  });
  css += anim(".scroll", `transform:translateY(-${shift * LH}px)`, D, [[0, "transform:translateY(0)"], ...steps]);
  css += ".blink{animation:blink 1.06s infinite}@keyframes blink{0%,49%{opacity:1}50%,100%{opacity:0}}";
  const h = TOP + ROWS * LH + 12;
  body = `<clipPath id="screen"><rect x="18" y="${TOP - 15}" width="864" height="${ROWS * LH + 2}"/></clipPath>
<rect x="18" y="18" width="864" height="${h - 36}" rx="12" fill="var(--sunk)"/>
<g clip-path="url(#screen)"><g class="scroll">${body}</g></g>`;
  return svg(
    900,
    h,
    t,
    css,
    `<g class="scene">${body}</g>`,
    `Installing SEO Supervisor with npx: its questions (install for me; Claude Code and Cursor found and ticked, Codex ticked by hand; no Lighthouse) and what it installed for each agent. Then /seo-audit in Claude Code: 49 out of 100 with 2 blockers, 86 once they're fixed. Then /seo-fix F-002: 59 out of 100, one blocker left.`,
  );
}

// An edit that adds noindex, stopped with the guard's own message.
function guard(t) {
  const D = 13,
    REQ = "Keep the preview build out of Google.",
    W = 296; // the request's width in Geist 500 at 17px, as Chrome measures it
  const plus = "+  robots: { index: false, follow: true },";
  let css = scene(D);
  css += anim(".req", "", D, [
    [0.5, "transform:scaleX(0);animation-timing-function:linear"],
    [1.9, "transform:scaleX(1)"],
  ]);
  css += anim(".caret", "opacity:0", D, [
    [0.49, "opacity:0;transform:translateX(0)"],
    [0.5, "opacity:1;transform:translateX(0);animation-timing-function:linear"],
    [1.9, `opacity:1;transform:translateX(${W}px)`],
    [2.3, `opacity:1;transform:translateX(${W}px)`],
    [2.31, `opacity:0;transform:translateX(${W}px)`],
  ]);
  css += show(".who", D, 0.3) + show(".edit", D, 2.4) + show(".minus", D, 2.9) + show(".plus", D, 3.3);
  css += anim(".card", "", D, [
    [3.9, "opacity:0;transform:translateY(12px)"],
    [4.35, "opacity:1;transform:translateY(0)"],
  ]);
  css += show(".pick", D, 5.6);
  css += anim(".press", "", D, [
    [5.55, "transform:scale(1)"],
    [5.65, "transform:scale(.94)"],
    [5.8, "transform:scale(1)"],
  ]);
  css += anim(".strike", `stroke-dashoffset:0`, D, [
    [6.2, `stroke-dashoffset:${plus.length * 8.4}`],
    [6.6, "stroke-dashoffset:0"],
  ]);
  css += anim(".plus-row", "opacity:.45", D, [
    [6.6, "opacity:1"],
    [7.0, "opacity:.45"],
  ]);
  css += show(".done", D, 7.2);
  const body = `<g class="scene">
<text class="who" x="40" y="58" font-size="16" fill="var(--mute)">You</text>
<clipPath id="reqc"><rect class="req" x="96" y="40" width="${W + 6}" height="26" style="transform-box:fill-box;transform-origin:left"/></clipPath>
<text x="96" y="58" font-size="17" font-weight="500" clip-path="url(#reqc)">${esc(REQ)}</text>
<rect class="caret" x="97" y="42" width="2" height="21" fill="var(--accent)"/>
<g class="edit">
  <text x="40" y="100" font-size="16" fill="var(--mute)">Agent</text>
  <text x="96" y="100" font-size="17">Editing app/layout.tsx</text>
</g>
<g class="minus">
  <rect x="96" y="114" width="560" height="30" rx="6" fill="var(--del-soft)"/>
  <text x="110" y="134" class="mono" font-size="14" fill="var(--del)">-  robots: { index: true, follow: true },</text>
</g>
<g class="plus"><g class="plus-row">
  <rect x="96" y="146" width="560" height="30" rx="6" fill="var(--good-soft)"/>
  <text x="110" y="166" class="mono" font-size="14" fill="var(--good-ink)">${esc(plus)}</text>
</g>
<line class="strike" x1="108" y1="161.5" x2="${110 + plus.length * 8.4 + 2}" y2="161.5" stroke="var(--ink)" stroke-width="1.6" stroke-dasharray="${plus.length * 8.4}"/></g>
<g class="card">
  <rect x="40" y="198" width="820" height="138" rx="12" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="1.5"/>
  <text x="64" y="232" font-size="15" font-weight="600" fill="var(--accent)">SEO Supervisor guard</text>
  <text x="64" y="262" font-size="17" font-weight="500">This adds a noindex rule to layout.tsx. Every page that uses it would</text>
  <text x="64" y="286" font-size="17" font-weight="500">drop out of Google's results.</text>
  <text x="64" y="318" font-size="15" fill="var(--ink2)">Allow this edit?</text>
  <rect x="206" y="298" width="64" height="30" rx="8" fill="none" stroke="var(--line)" stroke-width="1.5"/>
  <text x="238" y="318" font-size="15" text-anchor="middle">Yes</text>
  <g class="press pop">
    <rect x="280" y="298" width="64" height="30" rx="8" fill="var(--panel)" stroke="var(--line)" stroke-width="1.5"/>
    <text x="312" y="318" font-size="15" text-anchor="middle" font-weight="600">No</text>
    <g class="pick"><rect x="280" y="298" width="64" height="30" rx="8" fill="var(--accent)"/>
    <text x="312" y="318" font-size="15" text-anchor="middle" font-weight="600" fill="var(--panel)">No</text></g>
  </g>
</g>
<text class="done" x="96" y="372" font-size="16" fill="var(--good-ink)" font-weight="500">Stopped. app/layout.tsx is unchanged.</text>
</g>`;
  return svg(
    900,
    400,
    t,
    css,
    body,
    "The guard stops an edit that would add noindex: Every page that uses it would drop out of Google's results. Allow this edit? No. The added line is struck out and app/layout.tsx stays unchanged.",
  );
}

// The report's tabs: each fades in over the last, then scrolls slowly down its page. Without animation: the overview.
function tour(t, shots) {
  const D = shots.length * 5,
    W = 860,
    H = 537.5,
    tall = W * (1400 / 1280),
    pan = `translateY(-${(tall - H).toFixed(1)}px)`;
  let css = "",
    body = `<clipPath id="r"><rect x="20" y="20" width="${W}" height="${H}" rx="12"/></clipPath><g clip-path="url(#r)">`;
  shots.forEach((jpg, i) => {
    const s = i * 5,
      move = [
        [s + 0.8, "transform:translateY(0)"],
        [s + 4.2, `transform:${pan}`],
      ];
    if (i === 0)
      // The first sits underneath: it scrolls, waits under the others, and is back at its top when the last fades out.
      css += anim(`.t0`, "", D, [...move, [6, `transform:${pan}`], [6.01, "transform:translateY(0)"]]);
    else {
      const last = i === shots.length - 1;
      css += anim(`.t${i}`, "opacity:0", D, [
        [s - 0.6, "opacity:0;transform:translateY(0)"],
        [s, "opacity:1;transform:translateY(0)"],
        ...move.map(([at, v]) => [at, `opacity:1;${v}`]),
        ...(last
          ? [
              [D - 0.6, `opacity:1;transform:${pan}`],
              [D, `opacity:0;transform:${pan}`],
            ]
          : [
              [s + 5.2, `opacity:1;transform:${pan}`],
              [s + 5.21, `opacity:0;transform:${pan}`],
            ]),
      ]);
    }
    body += `<image class="t${i}" x="20" y="20" width="${W}" height="${tall.toFixed(1)}" href="data:image/jpeg;base64,${jpg.toString("base64")}"/>`;
  });
  body += `</g><rect x="20" y="20" width="${W}" height="${H}" rx="12" fill="none" stroke="var(--line)"/>`;
  return svg(
    900,
    H + 40,
    t,
    css,
    body,
    "The SEO Supervisor report, tab by tab: the overview with the score and the to-do list, a finding opened with its evidence, Search & AI, Links and Speed.",
  );
}

// Screenshots of the sample report's tabs, light and dark: the top 1,400 pixels of each at 1280 wide, as JPEG.
async function takeShots() {
  const { launchChrome } = await import(pathToFileURL(join(ROOT, "skills/seo-supervisor/scripts/lib/cdp.mjs")).href);
  const { findBrowser } = await import(
    pathToFileURL(join(ROOT, "skills/seo-supervisor/scripts/checks/render.mjs")).href
  );
  const docs = join(ROOT, "docs");
  const server = createServer((req, res) => {
    const f = join(docs, decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/\/$/, "/index.html"));
    if (!existsSync(f)) return res.writeHead(404).end();
    const type =
      { ".html": "text/html", ".woff2": "font/woff2", ".png": "image/png" }[extname(f)] || "application/octet-stream";
    res.writeHead(200, { "content-type": type }).end(readFileSync(f));
  });
  await new Promise(ok => server.listen(0, "127.0.0.1", ok));
  const chrome = await launchChrome(findBrowser());
  mkdirSync(SHOTS, { recursive: true });
  try {
    const page = await chrome.newPage();
    const run = expression => page.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    await page.send("Page.enable");
    await page.send("Emulation.setDeviceMetricsOverride", {
      width: 1280,
      height: 1400,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await page.send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/` });
    await new Promise(ok => setTimeout(ok, 1500));
    for (const theme of ["light", "dark"])
      for (const tab of TABS) {
        await run(
          `(${theme === "dark" ? "document.documentElement.dataset.theme='dark'" : "delete document.documentElement.dataset.theme"}, document.querySelector('.tab[data-tab="${tab}"]').click(), ${tab === "findings" ? `(h => h.getAttribute("aria-expanded") === "false" && h.click())(document.querySelector("#p-findings .f-head")),` : ""} scrollTo({top:0,behavior:"instant"}), new Promise(ok=>setTimeout(ok,600)))`,
        );
        const { data } = await page.send("Page.captureScreenshot", {
          format: "jpeg",
          quality: 70,
          clip: { x: 0, y: 0, width: 1280, height: 1400, scale: 0.75 },
        });
        writeFileSync(join(SHOTS, `${theme}-${tab}.jpg`), Buffer.from(data, "base64"));
      }
  } finally {
    await chrome.close();
    server.close();
  }
}

if (process.argv.includes("--shots")) await takeShots();
for (const [name, t] of Object.entries(THEMES)) {
  writeFileSync(join(HERE, `hero-${name}.svg`), hero(t));
  writeFileSync(join(HERE, `terminal-${name}.svg`), terminal(t));
  writeFileSync(join(HERE, `guard-${name}.svg`), guard(t));
  const shots = TABS.map(tab => join(SHOTS, `${name}-${tab}.jpg`));
  if (shots.every(f => existsSync(f)))
    writeFileSync(
      join(HERE, `tour-${name}.svg`),
      tour(
        t,
        shots.map(f => readFileSync(f)),
      ),
    );
}
console.log(`Wrote the README pictures to ${HERE}`);
