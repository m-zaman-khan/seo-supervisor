// Phone layout, tap targets, field zoom and the DevTools helper, in real Chrome.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { launchChrome } from "../../skills/seo-supervisor/scripts/lib/cdp.mjs";
import { CHECKS, checkVisual } from "../../skills/seo-supervisor/scripts/checks/visual.mjs";
import { findBrowser } from "../../skills/seo-supervisor/scripts/checks/render.mjs";
import { imageSize } from "../../skills/seo-supervisor/scripts/lib/image-size.mjs";
import { serve } from "../serve.mjs";
import { SCRIPTS, tmp } from "../helpers.mjs";

const browser = findBrowser();
const skip = !browser && "Chrome not installed";
const gone = pid => {
  try {
    process.kill(pid, 0);
    return false;
  } catch (e) {
    return e.code === "ESRCH";
  }
};

test("the DevTools helper drives a page over the pipe and leaves no browser or profile behind", { skip }, async () => {
  const chrome = await launchChrome(browser);
  try {
    const page = await chrome.newPage();
    assert.equal((await page.send("Runtime.evaluate", { expression: "1+1", returnByValue: true })).result.value, 2);
    await page.close();
  } finally {
    await chrome.close();
  }
  assert.ok(gone(chrome.pid), "the browser process has exited");
  assert.ok(!existsSync(chrome.profile), "the temporary profile is removed");
});

const words = n => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
const doc = (body, css = "") =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Page</title><style>body{margin:0;font:16px/1.5 sans-serif}${css}</style></head><body>${body}</body></html>`;
const SITE = {
  clean: doc(
    `<main><h1>Clean page</h1><p>${words(200)}</p></main><div style="position:fixed;bottom:0;left:0;right:0;height:60px;background:#eee">We use cookies. <button>OK</button></div>`,
  ),
  // Taken out of the page on phones: not in the mobile version Google indexes.
  hidden: doc(
    `<main><h1>Removed on phones</h1><div class="story"><p>${words(300)}</p></div></main><script>if (innerWidth < 600) document.querySelector(".story").remove()</script>`,
  ),
  heading: doc(
    `<main><h1 class="big">Desktop heading</h1><p>${words(200)}</p></main>`,
    "@media (max-width: 600px){.big{display:none}}",
  ),
  // A block pushed in above the text moves it, while a slow image holds the load open: headless Chrome records a shift
  // after load only some of the time.
  shift: doc(
    `<img src="/shift/slow.png" width="10" height="10" alt=""><main><h1>Shift</h1><p class="lead">${words(200)}</p></main><script>setTimeout(() => document.querySelector("main").prepend(Object.assign(document.createElement("div"), { style: "height:300px" })), 800)</script>`,
  ),
  // Phones get another title, a noindex and no breadcrumb schema.
  parity: doc(
    `<main><h1>Parity</h1><p>${words(200)}</p></main><script type="application/ld+json">{"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[]}</script><script>if (innerWidth < 600) { document.title = "Phone page"; document.head.insertAdjacentHTML("beforeend", '<meta name="robots" content="noindex">'); document.querySelector('script[type="application/ld+json"]').remove(); }</script>`,
  ),
  wide: doc(
    `<main><h1>Wide table</h1><table style="width:1200px"><tr><td>${words(40)}</td></tr></table><p>${words(100)}</p></main>`,
  ),
  overlay: doc(
    `<main><h1>Overlay</h1><p>${words(200)}</p></main><div id="promo" style="position:fixed;inset:0;background:#fff">Subscribe to read on</div>`,
  ),
  newsletter: doc(
    `<main><h1>Newsletter modal</h1><p>${words(200)}</p></main><div class="modal-backdrop" style="position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:50"><div class="modal" style="background:#fff;margin:25vh 16px;padding:24px">Join our newsletter <input type="email"> <button>Sign up</button></div></div>`,
  ),
  tiny: doc(`<main><h1>Tiny text</h1><p>${words(200)}</p></main>`, "body{font-size:10px}"),
  // No mobile viewport: laid out 980 px wide and zoomed out. The crawler's doc-basics reports it, so nothing here.
  noviewport: doc(`<main><h1>Desktop layout</h1><p>${words(200)}</p></main>`, "body{font-size:11px}").replace(
    /<meta name="viewport"[^>]*>/,
    "",
  ),
  // Still in the page on phones, just collapsed: none of these is a finding.
  accordion: doc(
    `<main><h1>Accordion</h1><p>${words(40)}</p>${[1, 2, 3].map(i => `<section><h2>Part ${i}</h2><div class="panel"><p>${words(80)}</p></div></section>`).join("")}</main>`,
    "@media (max-width:600px){.panel{display:none}}",
  ),
  details: doc(
    `<main><h1>Details</h1><p>${words(40)}</p><details open class="d"><summary>More</summary><p>${words(200)}</p></details></main><script>if (innerWidth < 600) document.querySelector(".d").open = false</script>`,
  ),
  h1span: doc(
    `<main><h1>Fast <span class="hidden-on-mobile">and friendly </span>websites</h1><p>${words(200)}</p></main>`,
    "@media (max-width:600px){.hidden-on-mobile{display:none}}",
  ),
  appshell: doc(
    `<div class="shell"><main><h1>App shell</h1><p>${words(200)}</p></main></div>`,
    ".shell{position:fixed;inset:0;overflow:auto}",
  ),
  stickyhero: doc(
    `<main><section style="height:300vh"><div style="position:sticky;top:0;height:100vh;background:#def"><h1>Sticky hero</h1></div></section><p>${words(200)}</p></main>`,
  ),
  consent: doc(
    `<main><h1>Consent</h1><p>${words(200)}</p></main><div id="onetrust-consent-sdk" style="position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9999"><div style="background:#fff;margin:30vh 20px;padding:20px">We use cookies <button>Accept</button></div></div>`,
  ),
  // Age checks are exempt, like consent.
  agegate: doc(
    `<main><h1>Craft beer</h1><p>${words(200)}</p></main><div class="wall" style="position:fixed;inset:0;background:#000;color:#fff;z-index:9999"><p>Are you over 18?</p><button>Yes</button> <button>No</button></div>`,
  ),
  offcanvas: doc(
    `<nav class="drawer">${words(10)}</nav><main><h1>Off canvas</h1><p>${words(200)}</p></main>`,
    "body{overflow-x:hidden}.drawer{position:absolute;top:0;left:100%;width:300px}",
  ),
  aos: doc(
    `<main><h1>Animate</h1><p style="transform:translateX(200px)">${words(200)}</p></main>`,
    "html,body{overflow-x:hidden}",
  ),
  rem: doc(
    `<main><h1>Rem</h1><p style="font-size:1.6rem">${words(200)}</p></main>`,
    "html{font-size:62.5%}body{font-size:inherit}",
  ),
  alert: doc(`<main><h1>Alert</h1><p>${words(200)}</p></main><script>alert("Welcome!")</script>`),
};

test(
  "phone and desktop loads catch removed content, sideways scrolling, tiny text and full-screen popups",
  { skip, timeout: 300000 },
  async () => {
    const dir = tmp(),
      shots = join(dir, "screenshots");
    for (const [name, html] of Object.entries(SITE)) {
      mkdirSync(join(dir, name));
      writeFileSync(join(dir, name, "index.html"), html);
    }
    const site = await serve(dir, {
      before: (req, res) => req.url === "/shift/slow.png" && (setTimeout(() => res.writeHead(404).end(), 2000), true),
    });
    const found = {};
    const add = (key, url, detail) => {
      assert.ok(CHECKS[key], key);
      (found[new URL(url).pathname.slice(1, -1)] ||= []).push(key);
    };
    const urls = Object.keys(SITE).map(n => `${site.url}/${n}/`),
      r = { checked: 0, lab: [], notes: [] };
    try {
      for (let i = 0; i < urls.length; i += 10) {
        // it checks 10 pages per run
        const x = await checkVisual(browser, urls.slice(i, i + 10), { add, screenshotDir: shots });
        r.checked += x.checked;
        r.lab.push(...x.lab);
        r.notes.push(...x.notes);
      }
    } finally {
      await site.close();
    }
    const n = Object.keys(SITE).length;
    assert.equal(r.checked, n, r.notes.join(" "));
    // The newsletter's unstyled email field has Chrome's default 13.33 px text, which an iPhone zooms into.
    assert.deepEqual(
      found,
      {
        hidden: ["mobile-content-missing"],
        heading: ["mobile-content-missing"],
        parity: ["mobile-index-tags-differ", "mobile-details-differ"],
        wide: ["mobile-overflow"],
        overlay: ["mobile-interstitial"],
        newsletter: ["input-zoom", "mobile-interstitial"],
        tiny: ["mobile-small-text"],
      },
      "collapsed sections, a desktop-only word in the H1, app shells, sticky heroes, consent tools, clipped overflow, rem text and alert() raise nothing",
    );
    assert.ok(
      !r.notes.some(t => /under 16 px/.test(t)),
      "16 px text gets no phone-text note, and 10 px text is a finding instead",
    );
    assert.ok(
      r.notes.some(t => /consent/i.test(t) && t.includes("/consent/") && /onetrust/.test(t)),
      r.notes.join(" "),
    );
    assert.ok(
      r.notes.some(t => t.includes("/agegate/") && /age-check/.test(t)),
      r.notes.join(" "),
    );
    assert.equal(r.lab.length, n);
    for (const l of r.lab) assert.ok(l.lcp > 0 && l.cls >= 0 && l.tbt >= 0, JSON.stringify(l));
    const shift = r.lab.find(l => l.url.endsWith("/shift/"));
    assert.ok(shift.cls > 0 && /\bmain\b|p\.lead|h1/.test((shift.shifted || []).join(" ")), JSON.stringify(shift));
    const clean = r.lab.find(l => l.url.endsWith("/clean/"));
    assert.match(clean.lcpNode?.label || "", /^main > (p|h1)$/, JSON.stringify(clean));
    assert.equal(clean.lcpNode.url, "", "a text LCP has no file");
    assert.equal(imageSize(readFileSync(join(shots, "clean-desktop.png"))).width, 1366);
    assert.deepEqual(
      imageSize(readFileSync(join(shots, "clean-mobile.png"))),
      { type: "png", width: 1170, height: 2532 },
      "390×844 at 3× pixel density",
    );
  },
);

test(
  "a stuck page uses up its time budget, not the run; a stuck lab load is reported as lab speed",
  { skip, timeout: 120000 },
  async () => {
    const dir = tmp(),
      busy = ms => `<script>for (const t = Date.now(); Date.now() - t < ${ms};);</script>`;
    const pages = {
      busy: doc(`<main><h1>Busy</h1><p>${words(100)}</p></main>${busy(15000)}`),
      labbusy: doc(
        `<main><h1>Busy in the lab</h1><p>${words(100)}</p></main><script>if (window.__seoLab) for (const t = Date.now(); Date.now() - t < 15000;);</script>`,
        "body{font-size:10px}",
      ),
    };
    for (const [name, html] of Object.entries(pages)) {
      mkdirSync(join(dir, name));
      writeFileSync(join(dir, name, "index.html"), html);
    }
    const site = await serve(dir),
      found = [],
      t0 = Date.now();
    let r;
    try {
      r = await checkVisual(
        browser,
        Object.keys(pages).map(n => `${site.url}/${n}/`),
        { add: (key, url) => found.push(`${key} ${new URL(url).pathname}`), pageBudgetMs: 8000 },
      );
    } finally {
      await site.close();
    }
    assert.ok(Date.now() - t0 < 40000, `took ${Date.now() - t0} ms`);
    assert.equal(r.checked, 1, r.notes.join(" "));
    assert.deepEqual(
      found,
      ["mobile-small-text /labbusy/"],
      "the phone checks still count when only the lab load is stuck",
    );
    assert.ok(
      r.notes.some(t => /^Couldn't load .*\/busy\/ for the phone checks/.test(t)),
      r.notes.join(" "),
    );
    assert.ok(
      r.notes.some(t => /^Couldn't measure lab speed for .*\/labbusy\//.test(t)),
      r.notes.join(" "),
    );
    assert.ok(!r.notes.some(t => /labbusy.*phone checks/.test(t)), r.notes.join(" "));
    assert.deepEqual(r.lab, []);
    assert.equal(
      r.bfTested,
      0,
      "the back/forward test ran out of time too, so the crawler can't count PERF-10 as passed",
    );
  },
);

test(
  "Chrome's own back/forward cache test names what kept a page from being restored",
  { skip, timeout: 120000 },
  async () => {
    const dir = tmp(),
      pages = {
        // Chrome's back/forward cache keeps no-store pages, but not once a cookie has changed.
        nostore: doc(
          `<main><h1>No store</h1><p>${words(100)}</p></main><script>document.cookie = "visit=" + Date.now()</script>`,
        ),
        plain: doc(`<main><h1>Plain</h1><p>${words(100)}</p></main>`),
      };
    for (const [name, html] of Object.entries(pages)) {
      mkdirSync(join(dir, name));
      writeFileSync(join(dir, name, "index.html"), html);
    }
    const site = await serve(dir, { headers: { "/nostore/": { "Cache-Control": "no-store" } } }),
      found = [];
    let r;
    try {
      r = await checkVisual(
        browser,
        Object.keys(pages).map(n => `${site.url}/${n}/`),
        { add: (key, url, detail) => found.push([key, new URL(url).pathname, detail]) },
      );
    } finally {
      await site.close();
    }
    const blocked = found.filter(([key]) => key === "bfcache-blocked");
    assert.deepEqual(
      blocked.map(b => b[1]),
      ["/nostore/"],
      JSON.stringify(found),
    );
    assert.match(blocked[0][2], /no-store/i);
    assert.deepEqual(
      CHECKS["bfcache-blocked"].slice(0, 2),
      ["PERF-10", "medium"],
      "a failed real test outranks the crawler's hints",
    );
    assert.ok(
      r.notes.some(t => /back\/forward cache test on 2 of them/.test(t)),
      r.notes.join(" "),
    );
    assert.equal(r.bfTested, 2, "the crawler counts PERF-10 as checked only when this ran");
  },
);

// Under 24×24 CSS px fails unless a 24 px circle on each touches no other target or small target's circle.
// https://www.w3.org/TR/WCAG22/#target-size-minimum
test(
  "small, crowded tap targets are flagged; a standard dense menu with spacing passes",
  { skip, timeout: 120000 },
  async () => {
    const icon = n => `<a href="/${n}/" aria-label="${n}" class="i"></a>`;
    const pages = {
      // 16 px icons 2 px apart, and a footer list of 18 px links with no gap.
      crowded: doc(
        `<main><h1>Crowded</h1><p>${words(100)}</p><nav>${["x", "fb", "in", "yt"].map(icon).join("")}</nav><ul class="f">${[1, 2, 3, 4].map(i => `<li><a href="/f${i}/">Footer ${i}</a></li>`).join("")}</ul></main>`,
        ".i{display:inline-block;width:16px;height:16px;margin-right:2px;background:#333}.f{list-style:none;margin:0;padding:0}.f a{display:block;line-height:18px;font-size:14px}",
      ),
      // 20 px links 8 px apart, 16 px icons 24 px centre to centre, links in a sentence, a 1 px skip link, a lone button,
      // and a closed drawer and dropdown full of tiny links.
      densemenu: doc(
        `<a href="#main" class="sr">Skip to content</a><nav class="m">${[1, 2, 3, 4, 5, 6].map(i => `<a href="/m${i}/">Menu ${i}</a>`).join("")}</nav><div>${["x", "fb", "in"].map(icon).join("")}</div>
<main id="main"><h1>Dense menu</h1><p>Read our <a href="/terms/">terms</a> and <a href="/privacy/">privacy policy</a> before ${words(100)}</p><button>OK</button></main>
<nav class="drawer">${[1, 2, 3].map(i => `<a href="/d${i}/" class="t">D${i}</a>`).join("")}</nav><div style="display:none">${[1, 2, 3].map(i => `<a href="/h${i}/" class="t">H${i}</a>`).join("")}</div>`,
        ".sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}.m a{display:block;line-height:20px;margin:8px 0}.i{display:inline-block;width:16px;height:16px;margin-right:8px;background:#333}.drawer{position:fixed;top:0;left:0;transform:translateX(-100%)}.t{display:block;font-size:10px;line-height:10px}",
      ),
    };
    const dir = tmp();
    for (const [name, html] of Object.entries(pages)) {
      mkdirSync(join(dir, name));
      writeFileSync(join(dir, name, "index.html"), html);
    }
    const site = await serve(dir),
      found = [];
    let r;
    try {
      r = await checkVisual(
        browser,
        Object.keys(pages).map(n => `${site.url}/${n}/`),
        { add: (key, url, detail) => found.push([key, new URL(url).pathname, detail]) },
      );
    } finally {
      await site.close();
    }
    assert.equal(r.checked, 2, r.notes.join(" "));
    const taps = found.filter(([key]) => key === "tap-targets-small");
    assert.deepEqual(
      taps.map(t => t[1]),
      ["/crowded/"],
      JSON.stringify(found),
    );
    assert.match(taps[0][2], /^8 links or buttons/, "4 icons and 4 footer links");
    assert.match(taps[0][2], /“x” 16×16 px/);
    assert.deepEqual(CHECKS["tap-targets-small"].slice(0, 2), ["REND-09", "low"]);
  },
);

// WebKit (WKWebViewIOS.mm, _zoomToFocusRect) zooms a focused field to 16 ÷ its text size, capped at the viewport's
// maximum-scale, and skips a change under 10%.
test("form fields under 16 px give input-zoom; 16 px fields don't", { skip, timeout: 240000 }, async () => {
  const form = `<form><label>Email <input type="email" name="email"></label><select name="topic"><option>Sales</option></select><textarea name="msg"></textarea><input type="checkbox" name="ok"><button>Send</button></form>`;
  const pages = {
    // Unstyled fields: Chrome's default 13.33 px. Main text at 14 px is a phone-text note, not a finding.
    small: doc(`<main><h1>Small fields</h1><p>${words(100)}</p>${form}</main>`, "p{font-size:14px}"),
    // 16 px fields, a 15 px search box (16 ÷ 15 is under WebKit's 10%), and small fields that are hidden, disabled or
    // read-only. Then Mailchimp's spam trap (off screen, aria-hidden, out of the tab order), and a field with each of
    // those three alone.
    big: doc(
      `<main><h1>Big fields</h1><p>${words(100)}</p>${form}<input type="search" class="s"><input type="text" class="t" style="display:none"><input type="text" class="t" disabled><input type="text" class="t" readonly>
<div style="position:absolute;left:-5000px" aria-hidden="true"><input type="text" name="b_123_456" tabindex="-1" value="" class="t"></div>
<input name="offscreen" class="t" style="position:absolute;left:-5000px"><input name="untabbable" class="t" tabindex="-1"><div aria-hidden="true"><input name="ariahidden" class="t"></div></main>`,
      "input,select,textarea{font-size:16px}.s{font-size:15px}.t{font-size:10px}",
    ),
    // maximum-scale=1 caps the zoom, so an iPhone doesn't zoom in.
    capped: doc(`<main><h1>Capped</h1><p>${words(100)}</p>${form}</main>`).replace(
      "initial-scale=1",
      "initial-scale=1, maximum-scale=1",
    ),
  };
  const dir = tmp();
  for (const [name, html] of Object.entries(pages)) {
    mkdirSync(join(dir, name));
    writeFileSync(join(dir, name, "index.html"), html);
  }
  const site = await serve(dir),
    found = [];
  let r;
  try {
    r = await checkVisual(
      browser,
      Object.keys(pages).map(n => `${site.url}/${n}/`),
      { add: (key, url, detail) => found.push([key, new URL(url).pathname, detail]) },
    );
  } finally {
    await site.close();
  }
  assert.equal(r.checked, 3, r.notes.join(" "));
  const zoom = found.filter(([key]) => key === "input-zoom");
  assert.deepEqual(
    zoom.map(z => z[1]),
    ["/small/"],
    JSON.stringify(found),
  );
  assert.match(
    zoom[0][2],
    /^3 form fields with text under 16 px, for example “Email” 13\.3 px, “topic” 13\.3 px, “msg” 13\.3 px$/,
    "not the checkbox or the button",
  );
  assert.deepEqual(CHECKS["input-zoom"].slice(0, 2), ["REND-09", "low"]);
  const note = r.notes.find(t => /under 16 px/.test(t)) || "";
  assert.match(note, /main text is under 16 px on 1 page: \/small\/ \(14 px\)/, r.notes.join(" "));
  assert.match(note, /Information only/);
});

test(
  "a firewall's rate-limit page stops the browser checks: it isn't measured or photographed, and later pages wait",
  { skip, timeout: 240000 },
  async () => {
    const limited =
      '<!doctype html><html><head><title>Access denied | shop.example used Cloudflare to restrict access</title></head><body><div id="cf-error-details"><h1>Error <span class="cf-error-code">1015</span></h1><h2>You are being rate limited</h2><p>The owner of this website (shop.example) has banned you temporarily from accessing this website.</p><p>Your IP: 203.0.113.7</p><p>Performance &amp; security by Cloudflare</p></div></body></html>';
    const dir = tmp(),
      shots = join(tmp(), "screenshots");
    for (const name of ["first", "later"]) {
      mkdirSync(join(dir, name));
      writeFileSync(join(dir, name, "index.html"), doc(`<main><h1>${name}</h1><p>${words(200)}</p></main>`));
    }
    let later = 0;
    const site = await serve(dir, {
      before: (req, res) => {
        if (req.url.startsWith("/later")) later++;
        if (!req.url.startsWith("/limited")) return false;
        res.writeHead(429, { "content-type": "text/html" }).end(limited);
        return true;
      },
    });
    let r;
    try {
      r = await checkVisual(browser, [`${site.url}/first/`, `${site.url}/limited/`, `${site.url}/later/`], {
        screenshotDir: shots,
      });
    } finally {
      await site.close();
    }
    assert.equal(r.checked, 1, r.notes.join(" "));
    assert.deepEqual(
      r.lab.map(l => new URL(l.url).pathname),
      ["/first/"],
    );
    assert.equal(later, 0, "the page after the block isn't visited");
    assert.match(
      r.notes.join(" "),
      /Chrome got Cloudflare's block page \(Error 1015: rate limited\) at .*\/limited\/ instead of the page, so the browser checks stopped there: 1 more sample page\(s\) weren't loaded/,
    );
    assert.ok(!readdirSync(shots).some(f => f.startsWith("limited")), "no screenshot of the block page");
    assert.equal(r.walled?.gate, "Cloudflare's block page (Error 1015: rate limited)");
  },
);

// Chrome escapes non-ASCII as \uXXXX in protocol JSON, so this guards the decoding rather than reproducing a split.
test("the DevTools helper round-trips multi-byte text longer than one pipe read", { skip }, async () => {
  const chrome = await launchChrome(browser);
  try {
    const page = await chrome.newPage();
    const value = (
      await page.send("Runtime.evaluate", { expression: `"日本語のテキスト😀".repeat(20000)`, returnByValue: true })
    ).result.value;
    assert.ok(value === "日本語のテキスト😀".repeat(20000), "no replacement characters");
  } finally {
    await chrome.close();
  }
});

test("SIGINT or SIGTERM takes the browser and its temporary profile down too", { skip, timeout: 60000 }, async () => {
  for (const sig of ["SIGINT", "SIGTERM"]) {
    // process.emit delivers the signal the same way on every OS; on Windows a real one can't be caught.
    const child = spawn(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { launchChrome } from ${JSON.stringify(pathToFileURL(join(SCRIPTS, "lib", "cdp.mjs")).href)};
const c = await launchChrome(${JSON.stringify(browser)});
console.log(JSON.stringify({ pid: c.pid, profile: c.profile }));
setInterval(() => {}, 1000);
setTimeout(() => process.emit(${JSON.stringify(sig)}, ${JSON.stringify(sig)}), 200);`,
      ],
      { stdio: ["ignore", "pipe", "inherit"] },
    );
    let out = "";
    child.stdout.on("data", d => {
      out += d;
    });
    const ended = await Promise.race([
      new Promise(ok => child.once("exit", () => ok(true))),
      new Promise(ok => setTimeout(ok, 20000, false)),
    ]);
    if (!ended) child.kill("SIGKILL");
    const { pid, profile } = JSON.parse(out);
    for (let i = 0; i < 50 && !gone(pid); i++) await new Promise(ok => setTimeout(ok, 100));
    try {
      assert.ok(ended, `${sig}: the process exits`);
      assert.ok(gone(pid), `${sig}: the browser has exited`);
      assert.ok(!existsSync(profile), `${sig}: the temporary profile is removed`);
    } finally {
      if (!gone(pid)) process.kill(pid);
    }
  }
});
