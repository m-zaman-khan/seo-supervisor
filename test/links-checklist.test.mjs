// The Links tab's checklist: measured facts about links from other sites, each only when its data is there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { linkChecks } from "../skills/seo-supervisor/scripts/report/links-checklist.mjs";

test("links checklist: each item from its own data, none without it", () => {
  assert.deepEqual(linkChecks({}, []), []);
  const raw = {
    links: {
      sites: [
        { domain: "big.example", links: 80 },
        { domain: "small.example", links: 20 },
      ],
      pages: [{ url: "https://www.example.com/" }, { url: "https://www.example.com/boilers/" }],
    },
    linksChange: { kind: "links-dropped", what: "bingPages", before: 40, after: 12 },
    backlinks: { checked: 12, gone: [{ url: "https://old.example/x" }] },
  };
  const items = linkChecks(raw, [{ check: "linked-page-broken", status: "open", count: 2 }]);
  assert.deepEqual(
    items.map(i => [i.ok, i.t]),
    [
      [false, "2 pages other sites link to don't load"],
      [true, "Pages beyond the home page get links"],
      [false, "Your pages with links in Bing fell from 40 to 12 since the last import"],
      [false, "big.example gives 80% of your links"],
      [false, "1 of the 12 known links is gone"],
    ],
  );
  assert.deepEqual(linkChecks({ backlinks: { checked: 10, live: 8, gone: [], unreachable: [{}, {}] } }, []), [
    { t: "8 of the 10 known links are still there; the rest couldn't be checked", ok: true },
  ]);
  const steady = linkChecks({ links: { pages: [{ url: "https://www.example.com/" }] }, linksChange: null }, []);
  assert.deepEqual(
    steady.map(i => [i.ok, i.t]),
    [[false, "Only the home page gets links from other sites"]],
    "no claim that linked pages load, none that links held steady",
  );
});
