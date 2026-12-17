// topic-facts.mjs: the facts behind two checks the agent judges by meaning. It counts the names a site uses for one
// thing, and proves that a suggested link is new and its sentence is on the page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SCRIPTS, node, tmp } from "./helpers.mjs";
import { checkLinks, nameUse } from "../skills/seo-supervisor/scripts/topic-facts.mjs";

const page = (path, title, sentences, links = [], more = {}) => ({
  path,
  title,
  words: "",
  links,
  sections: [{ heading: title, sentences }],
  ...more,
});
const PAGES = [
  page("/", "Acme Drains", ["We do drain cleaning and drain unblocking in Leeds."], [1]),
  page("/drain-cleaning/", "Drain cleaning", ["Our drain-cleaning team is local.", "Drain cleaning takes an hour."]),
  page("/cctv/", "Drain cleaning camera surveys", ["A drain cleaning camera finds the blockage."]),
  page("/blocked/", "Drain unblocking", [
    "A blocked sink is the kitchen’s worst problem.",
    "Call us for drain unblocking.",
  ]),
  page("/blog/fat/", "Why fat blocks pipes", ["Fat sets hard in cold pipes, so they need clearing every year."], [0]),
];

test("names are counted per page, with a longer name never counted as the shorter one inside it", () => {
  const [cleaning, camera] = nameUse(PAGES, [
    { thing: "Drain cleaning", names: ["drain cleaning", "drain unblocking", "drainage care"] },
    { thing: "Camera survey", names: ["drain cleaning camera"] },
  ]);
  const by = n => cleaning.names.find(x => x.name === n);
  assert.deepEqual(by("drain cleaning").pages, 2, "the hyphen is the same name, the camera page isn't");
  assert.equal(by("drain cleaning").titles, 1);
  assert.deepEqual(by("drain cleaning").examples, ["/drain-cleaning/", "/"]);
  assert.equal(by("drain unblocking").pages, 2);
  assert.equal(by("drainage care").pages, 0, "a name nobody uses says so");
  assert.equal(camera.names[0].pages, 1);
});

test("a name is a whole word in any alphabet, and a plural is the same name", () => {
  const pages = [
    page("/a/", "Boilers", ["Boiler, boilers and boilerplate."]),
    page("/b/", "Котёл", ["Котёл и котёлок."]),
  ];
  const [b, k] = nameUse(pages, [
    { thing: "Boiler", names: ["boiler"] },
    { thing: "Котёл", names: ["котёл"] },
  ]);
  assert.equal(b.names[0].times, 3, "the heading and two in the text, not boilerplate");
  assert.equal(k.names[0].times, 2);
});

test("a suggested link is checked: new, between real pages, in a sentence that's there, with words from it", () => {
  const sentence = "A blocked sink is the kitchen's worst problem.";
  const why = l => checkLinks(PAGES, [l])[0];
  const good = { from: "/blocked/", to: "/blog/fat/", sentence, anchor: "blocked sink" };
  assert.deepEqual(why(good), { ...good, ok: true, why: "new link" }, "curly and straight quotes are the same");
  assert.equal(why({ ...good, from: "https://acme.example/blocked/" }).ok, true, "full addresses work too");
  assert.match(why({ from: "/", to: "/drain-cleaning/", sentence: "x", anchor: "x" }).why, /already links/);
  assert.match(why({ ...good, to: "/nope/" }).why, /\/nope\/ isn't an indexable page in the crawl/);
  assert.match(why({ ...good, to: "/blocked/" }).why, /itself/);
  assert.match(why({ ...good, sentence: "A sentence the AI made up." }).why, /isn't on \/blocked\//);
  assert.match(why({ ...good, anchor: "fat in pipes" }).why, /anchor isn't in the sentence/);
  const added = why({ from: "/cctv/", to: "/blocked/" });
  assert.equal(added.ok, true);
  assert.match(added.why, /new sentence/, "no sentence fits yet: the owner approves the new words");
});

const files = (dir, input, stamp = "t1") => {
  const crawl = join(dir, "seo-crawl.json"),
    ask = join(dir, "topic-ask.json");
  writeFileSync(
    crawl,
    JSON.stringify({
      tool: "seo-supervisor-crawler",
      pages: PAGES.map(p => ({ url: "https://acme.example" + p.path, title: p.title, h1Text: p.title })),
      pageWords: { file: "seo-crawl.words.json", stamp: "t1" },
    }),
  );
  writeFileSync(
    join(dir, "seo-crawl.words.json"),
    JSON.stringify({ stamp, pages: PAGES.map(({ title: _title, ...p }) => p) }),
  );
  writeFileSync(ask, typeof input === "string" ? input : JSON.stringify(input));
  return ["--crawl", crawl, "--in", ask];
};
const RUN = join(SCRIPTS, "topic-facts.mjs");
const ASK = {
  names: [{ thing: "Drain cleaning", names: ["drain cleaning", "drain unblocking"] }],
  links: [{ from: "/cctv/", to: "/blog/fat/", sentence: "Not there.", anchor: "Not" }],
};

test("the command prints both checks in plain words and writes them only with --out", async () => {
  const dir = tmp(),
    out = join(dir, "topic-facts.json");
  const r = await node([RUN, ...files(dir, ASK)]);
  assert.match(r.stdout, /Drain cleaning: 2 names/);
  assert.match(r.stdout, /"drain cleaning" · 3 pages, 2 of them in the title or H1/);
  assert.match(r.stdout, /leave out · \/cctv\/ to \/blog\/fat\//);
  assert.ok(!existsSync(out));
  await node([RUN, ...files(dir, ASK), "--out", out]);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(out, "utf8"))), ["source", "names", "links"]);
});

test("a stale text file, a bad input and one name under two things each say what to do", async () => {
  const fails = async (input, stamp, re) =>
    assert.rejects(node([RUN, ...files(tmp(), input, stamp)]), e => re.test(e.stderr) && e.code === 2);
  await fails(ASK, "older", /from another crawl.*run seo-crawl\.mjs again/i);
  await fails("{ nope", "t1", /isn't valid JSON/);
  await fails({ names: [] }, "t1", /"names" or "links"/);
  const twice = { names: ["A", "B"].map(thing => ({ thing, names: ["drain cleaning"] })) };
  await fails(twice, "t1", /"drain cleaning" is listed twice/);
});
