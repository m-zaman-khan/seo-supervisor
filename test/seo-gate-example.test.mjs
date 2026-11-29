// @ts-check
// examples/hooks/seo-gate.yml runs as written: its content step stops planted problems and passes clean data, and
// its crawl and render steps take the flags they're given.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, SCRIPTS, SKILL, node, tmp } from "./helpers.mjs";

const steps = readFileSync(join(SKILL, "examples", "hooks", "seo-gate.yml"), "utf8")
  .split("\n")
  .map(l => l.trim())
  .filter(l => l.startsWith("node .agents/skills/seo-supervisor/scripts/"))
  .map(l => {
    const [, script, rest] = /^node \.agents\/skills\/seo-supervisor\/scripts\/(\S+) (.*)$/.exec(l) || [];
    // Quoted values keep their spaces; the quotes go, as a shell would take them.
    return { script, args: (rest.match(/"[^"]*"|\S+/g) || []).map(a => a.replace(/^"|"$/g, "")) };
  });
const run = (step, cwd, swap = {}) =>
  node([join(SCRIPTS, step.script), ...step.args.map(a => swap[a] ?? a)], { cwd }).then(
    () => 0,
    e => e.code,
  );

test("the gate's content step fails on a banned claim from settings.json, a placeholder or a duplicate title", async () => {
  const [content] = steps;
  assert.equal(content.script, "content-scan.mjs");
  const page = (slug, title, description) => ({ slug, title, description, intro: `About ${slug}.` });
  const cwd = tmp(),
    audit = join(cwd, "seo-audit");
  mkdirSync(audit);
  writeFileSync(join(audit, "settings.json"), JSON.stringify({ profile: { banned: ["award-winning"] } }));
  const desc = n => `Radiator fitting in Leeds and York number ${n}, with a written estimate before any work starts.`;
  const write = pages => writeFileSync(join(audit, "content.json"), JSON.stringify({ pages }));

  write([page("a", "Boiler repair in Leeds", desc(1)), page("b", "Radiator fitting in York", desc(2))]);
  assert.equal(await run(content, cwd), 0, "clean data passes");
  for (const bad of [
    [page("a", "Boiler repair in Leeds", `Award-winning. ${desc(1)}`), page("b", "Radiators in York", desc(2))],
    [page("a", "Boiler repair in Leeds", "TODO"), page("b", "Radiators in York", desc(2))],
    [page("a", "Boiler repair in Leeds", desc(1)), page("b", "Boiler repair in Leeds", desc(2))],
  ]) {
    write(bad);
    assert.equal(await run(content, cwd), 1, JSON.stringify(bad[0]));
  }
});

test("the gate's crawl and render steps run on a build folder, and fail only on what --fail-on gates", async () => {
  const [, crawl, render] = steps;
  assert.deepEqual([crawl.script, render.script], ["seo-crawl.mjs", "render-report.mjs"]);
  const cwd = tmp();
  assert.equal(await run(crawl, cwd, { out: join(ROOT, "test", "fixture-zero") }), 0, "the crawl ran");
  const code = await run(render, cwd);
  assert.ok(code === 0 || code === 1, `the render ran its gate (exit ${code}), never a usage error`);
});
