import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SCRIPTS, node, tmp } from "./helpers.mjs";

// Five town pages that only swap the town name, plus one real page with a placeholder description.
const towns = ["Dallas", "Plano", "Frisco", "Allen", "McKinney"];
const items = towns.map((t, i) => ({
  slug: `towing-${t.toLowerCase()}`,
  title: `Towing in ${t}`,
  description: `Fast, friendly towing in ${t} and nearby. Call us any time for a quote and a truck on the way.${i < 3 ? " Learn more" : ""}`,
  intro: `Need a tow in ${t}? Our drivers cover every road in ${t} day and night, with flatbeds for cars, vans and light trucks, and we answer the phone in under a minute every single time you call us.`,
  faqs: [
    { q: `Do you tow in ${t}?`, a: `Yes, we tow across ${t} around the clock.` },
    { q: "How much does a tow cost?", a: "Most local tows cost the same flat rate." },
  ],
  proof: i === 0 ? "Towed a Tesla off I-635 last week" : "",
  published: i < 4,
}));
items.push({
  slug: "heavy-duty",
  title: "Heavy duty towing",
  description: "Lorem ipsum placeholder",
  intro:
    "Semi trucks, buses and\u200B RVs need a rotator and a crew trained for big loads. We bring both, plus traffic control when a highway lane has to close. 73% of drivers we tow call us again.",
  faqs: [],
  proof: "Recovered a jackknifed semi on US-75",
  published: true,
});

test("the content scanner catches templated pages before they are published", async () => {
  const dir = tmp();
  writeFileSync(join(dir, "content.json"), JSON.stringify(items));
  const out = join(dir, "scan.json");
  await node([
    join(SCRIPTS, "content-scan.mjs"),
    "--in",
    join(dir, "content.json"),
    "--id",
    "slug",
    "--url",
    "/{slug}/",
    "--title",
    "title",
    "--desc",
    "description",
    "--text",
    "intro",
    "--faq",
    "faqs",
    "--publish",
    "published",
    "--strip",
    towns.join("|"),
    "--required",
    "title,proof",
    "--out",
    out,
  ]);
  const scan = JSON.parse(readFileSync(out, "utf8"));
  const titles = scan.findings.map(f => `${f.rule} ${f.title}`);

  assert.equal(scan.stats.records, 6);
  assert.equal(scan.stats.distinctTexts, 2, "five town intros collapse to one text once the town name is removed");
  assert.ok(
    titles.some(t => /^CONTENT-04 .*share most of their copy/.test(t)),
    "templated copy",
  );
  assert.ok(
    titles.some(t => /^CONTENT-04 .*FAQ question/.test(t)),
    "reused FAQ question",
  );
  assert.ok(
    titles.some(t => /^CONTENT-05 .*missing required fields/.test(t)),
    "pages without local proof",
  );
  assert.ok(
    titles.some(t => /^CONTENT-09 /.test(t)),
    "placeholder text",
  );
  assert.ok(
    titles.some(t => /^CRAWL-11 .*unpublished/.test(t)),
    "unpublished item",
  );

  const by = check => scan.findings.find(f => f.check === check);
  assert.match(by("invisible-unicode")?.evidence[0].detail || "", /U\+200B/, "a zero-width space, named");
  assert.equal(by("invisible-unicode").evidence[0].url, "/heavy-duty/");
  assert.ok(
    by("templated-desc")?.evidence.some(e => /Learn more/.test(e.detail)),
    "descriptions ending in a stock call to action",
  );
  assert.equal(by("templated-desc").rule, "META-02");
  assert.match(by("unsourced-stat")?.evidence[0].detail || "", /73% of drivers/);
  assert.equal(by("unsourced-stat").severity, "needs-decision");
});

test("descriptions that start with their title and then say something specific aren't templated", async () => {
  const dir = tmp();
  const recs = ["How to winterize your RV", "How to store your boat", "How to clean a camper roof"].map((t, i) => ({
    slug: `p${i}`,
    title: t,
    description: `${t} in five steps, from draining every tank to checking the seals before the first frost arrives.`,
  }));
  writeFileSync(join(dir, "c.json"), JSON.stringify(recs));
  const out = join(dir, "scan.json");
  await node([
    join(SCRIPTS, "content-scan.mjs"),
    "--in",
    join(dir, "c.json"),
    "--id",
    "slug",
    "--title",
    "title",
    "--desc",
    "description",
    "--out",
    out,
  ]);
  assert.ok(!JSON.parse(readFileSync(out, "utf8")).findings.some(f => f.check === "templated-desc"));
});

test("TBD and [PDF] aren't placeholders; [CITY] and a draft's gaps wait until it's published", async () => {
  const dir = tmp(),
    out = join(dir, "scan.json");
  const rows = [
    { slug: "event", title: "Spring meetup", body: "Venue: TBD. Slides [PDF] after the talk.", live: true },
    { slug: "town", title: "Boiler repair in [CITY]", body: "Call us.", live: true },
    { slug: "draft", title: "TODO", body: "Lorem ipsum", live: false },
  ];
  writeFileSync(join(dir, "content.json"), JSON.stringify(rows));
  await node([
    join(SCRIPTS, "content-scan.mjs"),
    ...["--in", join(dir, "content.json"), "--id", "slug", "--text", "body", "--publish", "live"],
    ...["--required", "title,proof", "--out", out],
  ]);
  const scan = JSON.parse(readFileSync(out, "utf8")),
    on = check => scan.findings.filter(f => f.check === check).flatMap(f => f.evidence.map(e => e.url));
  assert.deepEqual(on("placeholder"), ["town"]);
  assert.ok(!on("missing-field").includes("draft"), "a draft's gaps are its own until it's live");
  assert.deepEqual(on("unpublished"), ["draft"]);
});

test("Markdown drafts get the writing notes, and a chatbot's own words are a placeholder", async () => {
  const dir = tmp(),
    out = join(tmp(), "scan.json");
  const { mkdirSync } = await import("node:fs");
  mkdirSync(join(dir, "md"));
  writeFileSync(
    join(dir, "md", "boiler-guide.md"),
    [
      "---",
      "title: Boiler guide",
      "---",
      "# Boiler guide",
      "",
      "In today's fast-paced world, we delve into what makes a boiler last.",
      "",
      "- a list line that is not prose",
      "- another list line",
      "",
      "As an AI language model, I don't have real-time prices for your area.",
      "",
      "```",
      "code is left out",
      "```",
    ].join("\n"),
  );
  await node([join(SCRIPTS, "content-scan.mjs"), "--md", join(dir, "md"), "--out", out]);
  const r = JSON.parse(readFileSync(out, "utf8"));
  const [n] = r.writingNotes || [];
  assert.equal(n?.url, "boiler-guide");
  assert.deepEqual(n.stockPhrases, ["in today's fast-paced world", "delve into"]);
  assert.ok(!JSON.stringify(n).includes("list line") && !JSON.stringify(n).includes("code is left"));
  const ph = r.findings.find(f => f.check === "placeholder");
  assert.match(JSON.stringify(ph?.evidence || []), /As an AI language model/);
  assert.ok(!r.findings.some(f => /writing|stock/i.test(f.check)), "the writing notes are never findings");
});

test("--draft counts em and en dashes in a draft; an owner's own content isn't checked for them", async () => {
  const dir = tmp();
  const { mkdirSync } = await import("node:fs");
  mkdirSync(join(dir, "md"));
  writeFileSync(
    join(dir, "md", "brief.md"),
    "# Brief\n\nWe fix boilers fast — usually the same day.\n\nOpen 9–5, Monday to Friday.\n\n`a–b` in code doesn't count.\n",
  );
  const scan = async (...extra) => {
    const out = join(tmp(), "scan.json");
    await node([join(SCRIPTS, "content-scan.mjs"), "--md", join(dir, "md"), "--out", out, ...extra]);
    return JSON.parse(readFileSync(out, "utf8"));
  };
  const draft = await scan("--draft");
  assert.equal(draft.writingNotes?.[0]?.dashes, 2);
  const own = await scan();
  assert.equal(own.writingNotes?.[0]?.dashes ?? 0, 0, "only drafts are checked for dashes");
});
