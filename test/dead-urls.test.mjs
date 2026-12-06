import { test } from "node:test";
import assert from "node:assert/strict";
import { deadUrls } from "../skills/seo-supervisor/scripts/report/dead-urls.mjs";

test("dead URLs: one row per broken address, whichever checks found it, busiest first", () => {
  const rows = deadUrls([
    {
      check: "search-page-dead",
      status: "open",
      evidence: [
        {
          url: "https://x.example/old/",
          detail: "answers 404 · 1,240 clicks in Search Console · suggested: https://x.example/new/",
        },
      ],
    },
    {
      check: "linked-page-broken",
      status: "open",
      evidence: [
        { url: "https://x.example/old/", detail: "returns 404 · 3 links from other sites (Search Console)" },
        { url: "https://x.example/loop/", detail: "redirects in a loop · 12 links from other sites (Bing)" },
      ],
    },
    {
      check: "broken-internal-link",
      status: "open",
      evidence: [{ url: "https://x.example/blog/", detail: "links to https://x.example/gone/: status 410" }],
    },
    {
      check: "redirect-broken",
      status: "open",
      evidence: [{ url: "https://x.example/2019/", detail: "301 → https://x.example/a/" }],
    },
    {
      check: "broken-internal-link",
      status: "fixed",
      evidence: [{ url: "https://x.example/a/", detail: "links to https://x.example/z/: status 404" }],
    },
    // An old address that still loads isn't dead: it needs a redirect, which its own finding says.
    {
      check: "old-url-not-redirected",
      status: "open",
      evidence: [{ url: "https://x.example/still/", detail: "answers 200 itself" }],
    },
  ]);
  assert.deepEqual(rows, [
    {
      url: "https://x.example/old/",
      where: ["Google still shows it", "other sites link to it"],
      clicks: 1240,
      links: 3,
      status: "404",
      to: "https://x.example/new/",
    },
    {
      url: "https://x.example/loop/",
      where: ["other sites link to it"],
      clicks: null,
      links: 12,
      status: "loop",
      to: "",
    },
    {
      url: "https://x.example/gone/",
      where: ["your pages link to it"],
      clicks: null,
      links: null,
      status: "410",
      to: "",
    },
    {
      url: "https://x.example/2019/",
      where: ["its redirect is broken"],
      clicks: null,
      links: null,
      status: "",
      to: "",
    },
  ]);
});
