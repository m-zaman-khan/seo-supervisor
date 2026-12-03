// "Just check my schema": one area's rules, in the rule digest and the report, with no site-wide score.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SCRIPTS, SKILL, node, tmp } from "./helpers.mjs";
import { inTopic, topicOf } from "../skills/seo-supervisor/scripts/lib/topics.mjs";
import { buildModel } from "../skills/seo-supervisor/scripts/report/model.mjs";

test("topics: the owner's words, and the rules each covers", () => {
  assert.equal(topicOf("Structured data"), "schema");
  assert.equal(topicOf("page speed"), "speed");
  assert.equal(topicOf("hreflang"), "hreflang");
  assert.equal(topicOf("weather"), null);
  assert.ok(inTopic("SCHEMA-02", "schema"));
  assert.ok(inTopic("META-08", "hreflang") && !inTopic("META-01", "hreflang"));
  assert.ok(!inTopic("SCHEMA-02", "local"));
});

test("rules-digest --topic writes only that topic's rules", async () => {
  const out = join(tmp(), "rules.md");
  await node([join(SCRIPTS, "rules-digest.mjs"), "--topic", "schema", "--out", out]);
  const md = readFileSync(out, "utf8");
  assert.match(md, /SCHEMA-01/);
  assert.doesNotMatch(md, /### META-01|### LINK-01/);
  await assert.rejects(node([join(SCRIPTS, "rules-digest.mjs"), "--topic", "weather"]), e => /schema/.test(e.stderr));
});

test("a topic check's report keeps only that topic, and its score says it isn't the site's", () => {
  const raw = JSON.parse(readFileSync(join(SKILL, "examples", "sample-audit.json"), "utf8"));
  const all = buildModel(raw, SKILL);
  const m = buildModel({ ...raw, run: { ...raw.run, topic: "indexing" } }, SKILL);
  assert.ok(m.findings.length < all.findings.length);
  assert.ok(m.findings.every(f => inTopic(f.rule, "indexing")));
  assert.match(m.scoreNote, /Indexing only/);
  assert.match(m.scoreNote, /not the site's score/);
  const line = m.notChecked.find(n => n.rule === null && /rules that/.test(n.area));
  assert.ok(
    !line ||
      line.reason
        .split(":")
        .pop()
        .split(",")
        .every(id => inTopic(id.trim().replace(/\.$/, ""), "indexing") || /more/.test(id)),
  );
});
