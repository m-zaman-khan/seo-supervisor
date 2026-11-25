import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { serve } from "./serve.mjs";
import { SCRIPTS, node, tmp } from "./helpers.mjs";
import { CHECKS, RULES } from "../skills/seo-supervisor/scripts/crawl/catalog.mjs";

async function crawlPages(pages) {
  const dir = tmp(),
    out = join(tmp(), "crawl.json");
  const links = Object.keys(pages)
    .map(p => `<a href="${p}">${p}</a>`)
    .join(" ");
  for (const [p, html] of Object.entries(pages)) {
    mkdirSync(join(dir, p), { recursive: true });
    writeFileSync(join(dir, p, "index.html"), html.replace("</main>", `</main><nav>${links}</nav>`));
  }
  writeFileSync(join(dir, "robots.txt"), "User-agent: *\nAllow: /\n");
  const site = await serve(dir);
  try {
    await node([
      join(SCRIPTS, "seo-crawl.mjs"),
      "--url",
      site.url,
      "--site-origin",
      "https://site.example",
      "--out",
      out,
    ]);
  } finally {
    await site.close();
  }
  return JSON.parse(readFileSync(out, "utf8"));
}
const COPY = "Our engineers fix leaks, radiators and hot water faults across the city every day of the week. ".repeat(
  3,
);
const doc = ({ title, h1 = title, desc = "", lang = "en", body = "", head = "" }) =>
  `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>${desc ? `<meta name="description" content="${desc}">` : ""}${head}</head><body><main><h1>${h1}</h1><p>${COPY}</p>${body}</main></body></html>`;
const evidenceOf = (r, check) =>
  Object.fromEntries(
    (r.findings.find(f => f.check === check)?.evidence || []).map(e => [new URL(e.url).pathname, e.detail]),
  );

async function scan(recs) {
  const dir = tmp(),
    out = join(dir, "scan.json");
  writeFileSync(join(dir, "c.json"), JSON.stringify(recs));
  await node([
    join(SCRIPTS, "content-scan.mjs"),
    ...["--in", join(dir, "c.json"), "--id", "slug", "--url", "/{slug}/", "--title", "title", "--desc", "description"],
    ...["--out", out],
  ]);
  return JSON.parse(readFileSync(out, "utf8"));
}

// ---------- length rules ----------
const EN_DESC =
  "Same-day boiler repair in Leeds for gas and oil boilers, with a 12-month guarantee on parts and labour and a fixed price.";
test("desc-length measures width, so 70 Chinese characters fit and 90 don't; its range is labelled our own", async () => {
  const r = await crawlPages({
    "/": doc({ title: "Boiler repairs in Leeds", desc: EN_DESC }),
    "/zh/": doc({ title: "北京管道维修服务中心专业团队", lang: "zh", desc: "管".repeat(70) }),
    "/zh-long/": doc({ title: "北京管道维修服务中心专业团队", lang: "zh", desc: "管".repeat(90) }),
  });
  assert.deepEqual(evidenceOf(r, "desc-length"), {
    "/zh-long/": "90 characters, about as wide as 180 Latin ones",
  });
  const f = r.findings.find(x => x.check === "desc-length");
  assert.equal(f.severity, "low");
  assert.match(f.why, /no length limit/);
  assert.match(f.why, /our own/);
});

test("META-02's title no longer promises a length, and desc-length says Google sets none", () => {
  assert.equal(RULES["META-02"][0], "Every indexable page has a unique meta description");
  assert.match(CHECKS["desc-length"][2](2), /^2 description\(s\) are outside 120–160 characters/);
  assert.match(CHECKS["desc-length"][3], /our own/);
});

test("content-scan: title-length is low and labelled ours, and descriptions are measured by width", async () => {
  const s = await scan([
    { slug: "ok", title: "Boiler repair in Leeds", description: EN_DESC },
    {
      slug: "long",
      title: "Boiler repair, servicing and installation in Leeds, Bradford and York",
      description: EN_DESC,
    },
    { slug: "zh", title: "北京管道维修服务中心专业团队", description: "管".repeat(70) },
  ]);
  const t = s.findings.find(f => f.check === "title-length");
  assert.equal(t.severity, "low");
  assert.match(t.why, /no length limit/);
  assert.match(t.why, /our own/);
  assert.deepEqual(
    t.evidence.map(e => e.url),
    ["/long/"],
  );
  assert.equal(
    s.findings.find(f => f.check === "desc-length"),
    undefined,
    "70 Chinese characters are as wide as 140 Latin ones",
  );
});
