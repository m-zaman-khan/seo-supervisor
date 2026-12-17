import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SKILL, tmp } from "./helpers.mjs";
import { serve } from "./serve.mjs";
import { SKIP, connectClient } from "./mcp-client.mjs";

const page = (title, body) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><meta name="description" content="${title} with prices and opening hours."></head><body><nav>Menu</nav><main><h1>${title}</h1><p>${body}</p><a href="/about/">About</a></main><footer>Footer text</footer></body></html>`;
const words = "We fix punctures, brakes and gears the same day, and we tell you the price before we start. ".repeat(6);

let site, client, folder;
const text = r => r.content.map(c => c.text).join("\n");
const call = (name, args) => client.callTool({ name, arguments: args });

before(async () => {
  if (SKIP) return;
  const dir = tmp();
  mkdirSync(join(dir, "about"), { recursive: true });
  writeFileSync(join(dir, "index.html"), page("Same-day bicycle repairs", words));
  writeFileSync(join(dir, "about", "index.html"), page("About the workshop", words));
  site = await serve(dir, {
    before: (req, res) => {
      if (req.url !== "/go-private/") return false;
      res.writeHead(302, { location: "http://10.255.255.1/admin/" }).end();
      return true;
    },
  });
  folder = join(tmp(), "seo-audit");
  client = await connectClient("legacy", [], { SEO_SUPERVISOR_NO_PAUSES: "1", SEO_SUPERVISOR_NO_OPEN: "1" });
  await call("seo_audit", { action: "start", site: site.url, folder });
  for (let i = 0; i < 400; i++) {
    if (!/Still running/.test(text(await call("seo_results", { action: "status", folder })))) break;
    await new Promise(r => setTimeout(r, 300));
  }
});
after(async () => {
  await client?.close();
  site?.close?.();
});

const firstHeading = readFileSync(join(SKILL, "grow.md"), "utf8")
  .match(/^## (.+)$/m)[1]
  .trim();

test("guide lists a guide's sections, then gives one section", { skip: SKIP }, async () => {
  const list = text(await call("seo_writing", { action: "guide", topic: "growth" }));
  assert.ok(list.includes(firstHeading), list.slice(0, 300));
  const one = text(await call("seo_writing", { action: "guide", topic: "growth", section: firstHeading }));
  assert.ok(one.includes(firstHeading));
  assert.ok(one.length <= 12500, `${one.length} characters`);
});

test("page_text gives a page's title, headings and main text", { skip: SKIP }, async () => {
  const t = text(await call("seo_writing", { action: "page_text", folder, page: site.url }));
  assert.match(t, /Same-day bicycle repairs/);
  assert.match(t, /punctures, brakes and gears/);
  assert.doesNotMatch(t, /Footer text/);
});

test("page_text reads only pages of the audited site", { skip: SKIP }, async () => {
  const r = await call("seo_writing", { action: "page_text", folder, page: "https://www.example.org/" });
  assert.equal(r.isError, true);
  assert.match(text(r), /only pages of/);
});

test("keyword_ideas works from the crawl when there's no Search Console data", { skip: SKIP }, async () => {
  const r = await call("seo_writing", { action: "keyword_ideas", folder });
  assert.equal(r.isError, false, text(r));
  assert.match(text(r), /Search Console/);
});

test("check_copy runs the content checks on a draft", { skip: SKIP }, async () => {
  const t = text(
    await call("seo_writing", {
      action: "check_copy",
      folder,
      draft: "# Repairs\n\nLorem ipsum dolor sit amet, we fix bikes.",
    }),
  );
  assert.match(t, /placeholder/i);
});

test("seo_save draft writes a brief by slug and refuses a path", { skip: SKIP }, async () => {
  const ok = await call("seo_save", {
    action: "draft",
    folder,
    items: [{ kind: "brief", slug: "bike-repair", text: "# Brief\n\nIntent: book a repair." }],
  });
  assert.equal(ok.isError, false, text(ok));
  assert.ok(existsSync(join(folder, "briefs", "bike-repair.md")));
  const bad = await call("seo_save", { action: "draft", folder, items: [{ kind: "brief", slug: "../x", text: "no" }] });
  assert.equal(bad.isError, true);
});

test("page_text never follows a redirect to a private address", { skip: SKIP }, async () => {
  const t0 = Date.now();
  const r = await call("seo_writing", { action: "page_text", folder, page: new URL("/go-private/", site.url).href });
  assert.ok(Date.now() - t0 < 8000, "answers at once");
  assert.match(text(r), /isn't a public web address|wasn't visited/);
});

test("check_copy cleans up its temp folder", { skip: SKIP }, async () => {
  const { readdirSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const drafts = () => readdirSync(tmpdir()).filter(n => n.startsWith("seo-supervisor-draft-"));
  const before = new Set(drafts());
  const r = await call("seo_writing", {
    action: "check_copy",
    folder,
    draft: "# A page\n\nLorem ipsum dolor sit amet.",
  });
  assert.equal(r.isError, false, text(r));
  assert.deepEqual(
    drafts().filter(n => !before.has(n)),
    [],
  );
});

test("check_copy applies the site's banned list and gives the writing notes", { skip: SKIP }, async () => {
  writeFileSync(join(folder, "settings.json"), JSON.stringify({ profile: { banned: "best in town" } }));
  try {
    const t = text(
      await call("seo_writing", {
        action: "check_copy",
        folder,
        draft: "# Repairs\n\nIn today's fast-paced world, we are the best in town at fixing bikes.",
      }),
    );
    assert.match(t, /banned text/);
    assert.match(t, /Writing notes/);
    assert.match(t, /stock phrases: “in today's fast-paced world”/);
    assert.match(t, /never change the score/);
  } finally {
    rmSync(join(folder, "settings.json"), { force: true });
  }
});

test("check_copy tells the AI to take out em and en dashes", { skip: SKIP }, async () => {
  const t = text(
    await call("seo_writing", {
      action: "check_copy",
      folder,
      draft: "# Repairs\n\nWe fix bikes fast — often the same day.",
    }),
  );
  assert.match(t, /1 em or en dash: use a full stop, a comma or brackets/);
});

test("the chat apps get the write guide, and save a page draft by slug with a dash note", { skip: SKIP }, async () => {
  const sections = text(await call("seo_writing", { action: "guide", topic: "write", folder }));
  assert.match(sections, /write guide \(write\.md\)/);
  assert.match(sections, /Read the voice first/);
  const saved = text(
    await call("seo_save", {
      action: "draft",
      folder,
      items: [{ kind: "page", slug: "boiler-service", text: "# Boiler service\n\nWe service boilers — every year." }],
    }),
  );
  assert.ok(existsSync(join(folder, "drafts", "boiler-service.md")), saved);
  assert.match(saved, /1 em or en dash/);
});

test(
  "pages lists every crawled page with its headings, and the topic coverage map is saved as one file",
  { skip: SKIP },
  async () => {
    const t = text(await call("seo_writing", { action: "pages", folder }));
    const crawl = JSON.parse(readFileSync(join(folder, "seo-crawl.json"), "utf8"));
    for (const p of crawl.pages) assert.ok(t.includes(p.url), p.url);
    assert.match(t, /H1: /);
    assert.match(t, /Part 1 of 1/);
    const saved = text(
      await call("seo_save", {
        action: "draft",
        folder,
        items: [{ kind: "topic-coverage", text: "# Topic coverage\n\nBikes: 7 of 10 answered." }],
      }),
    );
    assert.ok(existsSync(join(folder, "topic-coverage.md")), saved);
  },
);

test(
  "check_topics proves names and links for the chat apps, without writing to the audit",
  { skip: SKIP },
  async () => {
    const before = readdirSync(folder).sort();
    const r = await call("seo_writing", {
      action: "check_topics",
      folder,
      names: [{ thing: "The shop", names: ["a name nobody uses"] }],
      links: [{ from: "/", to: "/no-such-page/" }],
    });
    assert.equal(r.isError, false, text(r));
    assert.match(text(r), /The shop/);
    assert.match(text(r), /\/no-such-page\/ isn't an indexable page/);
    assert.deepEqual(readdirSync(folder).sort(), before);
    const none = await call("seo_writing", { action: "check_topics", folder });
    assert.match(text(none), /Give names or links/);
  },
);
