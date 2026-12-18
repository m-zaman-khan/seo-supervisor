import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { SCRIPTS, node, tmp } from "./helpers.mjs";
import { trackPhrases, mergeTrack } from "../skills/seo-supervisor/scripts/rank-track.mjs";
import { shiftDay } from "../skills/seo-supervisor/scripts/google/search-reads.mjs";

const END = "2026-12-15",
  START = shiftDay(END, -89);
// Search Console as a function: "boiler repair" climbs from position 9 to 4 over the period.
function fake() {
  const asked = [];
  const query = async body => {
    const f = body.dimensionFilterGroups[0].filters.find(x => x.dimension === "query");
    asked.push([f.operator, f.expression, body.dimensions.join()]);
    if (f.expression !== "boiler repair") return {};
    if (body.dimensions[0] === "page")
      return { rows: [{ keys: ["https://www.example.com/boilers/repair/"], clicks: 40, impressions: 900 }] };
    const rows = [];
    for (let i = 0, d = START; d <= END; i++, d = shiftDay(d, 1))
      if (!d.endsWith("-05")) rows.push({ keys: [d], clicks: 1, impressions: 10, position: i < 70 ? 9 : 4 });
    return { rows };
  };
  return { query, asked };
}

test("each target search's position now and four weeks before, its page and every day, from Search Console", async () => {
  const f = fake(),
    r = await trackPhrases(f.query, ["Boiler Repair ", "plumber near me"], { startDate: START, endDate: END });
  assert.deepEqual(f.asked[0], ["equals", "boiler repair", "date"], "Google keeps searches in lower case");
  const [a, b] = r;
  assert.equal(a.phrase, "boiler repair");
  assert.equal(a.position, 4, "the last 7 days, weighted by impressions");
  assert.equal(a.before, 9, "the 7 days that ended 28 days earlier");
  assert.equal(a.change, 5, "up 5 places");
  assert.equal(a.page, "https://www.example.com/boilers/repair/");
  assert.equal(a.daily.length, 87);
  assert.deepEqual(a.daily[0], { date: START, position: 9, clicks: 1, impressions: 10 });
  assert.equal(a.clicks, 87);
  assert.deepEqual([b.phrase, b.position, b.daily.length], ["plumber near me", null, 0]);
  assert.match(b.note, /no data for this exact search/);
});

test("the tracking file keeps every day ever read, so the trend outlives Google's 16 months", () => {
  const old = { source: "rankings-history", phrases: { "boiler repair": { "2024-01-02": [12, 0, 5] } } };
  const now = mergeTrack(old, [
    { phrase: "boiler repair", daily: [{ date: "2026-12-01", position: 4, clicks: 1, impressions: 10 }] },
    { phrase: "new one", daily: [] },
  ]);
  assert.deepEqual(now.phrases["boiler repair"], { "2024-01-02": [12, 0, 5], "2026-12-01": [4, 1, 10] });
  assert.deepEqual(now.phrases["new one"], {});
  assert.equal(mergeTrack(null, []).source, "rankings-history");
});

test("no searches to track, or too many, stops with what to do", async () => {
  const cli = join(SCRIPTS, "rank-track.mjs");
  await assert.rejects(
    node([cli, "--site", "https://www.example.com"]),
    e => e.code === 2 && /--phrases/.test(e.stderr),
  );
  const many = Array.from({ length: 51 }, (_, i) => `search ${i}`).join("|");
  await assert.rejects(
    node([cli, "--site", "https://www.example.com", "--phrases", many], { cwd: tmp() }),
    e => e.code === 2 && /50/.test(e.stderr),
  );
});
