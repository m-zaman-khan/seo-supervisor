import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { serve } from "./serve.mjs";
import { SCRIPTS, node, tmp } from "./helpers.mjs";
import { schemaHours } from "../skills/seo-supervisor/scripts/checks/local.mjs";
import { compareProfile, placesHours, profileFindings } from "../skills/seo-supervisor/scripts/business-profile.mjs";

const PROFILE = join(SCRIPTS, "business-profile.mjs");
const KEY = "AIzaFakeKey-0123456789abcd";
const OWN = "ChIJown_business_0001";
const O = "https://www.northwind.test";
const WEEK = ["closed", "08:00–18:00", "08:00–18:00", "08:00–18:00", "08:00–18:00", "08:00–18:00", "10:00–14:00"];
const CRAWL = {
  siteOrigin: O,
  startUrl: "http://127.0.0.1:4000/",
  pages: [
    { url: `${O}/`, status: 200, noindex: false, canonical: `${O}/` },
    { url: `${O}/leeds/`, status: 200, noindex: false, canonical: null },
    { url: `${O}/old/`, status: 200, noindex: true, canonical: null },
    { url: `${O}/copy/`, status: 200, noindex: false, canonical: `${O}/leeds/` },
    { url: `${O}/contact/`, status: 200, noindex: false, canonical: null },
  ],
  redirects: [{ from: `${O}/contact`, to: `${O}/contact/`, status: 301 }],
  errors: [{ url: `${O}/gone/`, status: 404 }],
  localBusiness: {
    kind: "storefront",
    name: "Northwind Plumbing",
    type: "Plumber",
    address: { streetAddress: "Unit 3, 12 Park Row", addressLocality: "Leeds", postalCode: "LS1 5JL" },
    phones: ["+44 113 496 0000"],
    tels: ["0113 496 0001"],
    hours: WEEK,
  },
};
const at = (day, h, m = 0) => ({ day, hour: h, minute: m });
const PLACE = {
  id: OWN,
  displayName: { text: "Northwind Plumbing", languageCode: "en" },
  businessStatus: "OPERATIONAL",
  formattedAddress: "12 Park Row, Leeds LS1 5JL, UK",
  postalAddress: { regionCode: "GB", postalCode: "LS1 5JL", locality: "Leeds", addressLines: ["12 Park Row"] },
  nationalPhoneNumber: "0113 496 0000",
  websiteUri: `${O}/leeds/?utm_source=gbp&utm_medium=organic`,
  regularOpeningHours: {
    periods: [
      ...[1, 2, 3, 4, 5].map(d => ({ open: at(d, 8), close: at(d, 18) })),
      { open: at(6, 10), close: at(6, 14) },
    ],
    weekdayDescriptions: ["Monday: 8:00 AM – 6:00 PM", "Saturday: 10:00 AM – 2:00 PM", "Sunday: Closed"],
  },
};
const results = checks => Object.fromEntries(checks.map(c => [c.check, c.result]));

// ---------- hours ----------
test("schemaHours reads openingHoursSpecification and openingHours as a week from Sunday, leaving special hours out", () => {
  assert.deepEqual(
    schemaHours({
      openingHoursSpecification: [
        {
          "@type": "OpeningHoursSpecification",
          dayOfWeek: ["https://schema.org/Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
          opens: "08:00:00",
          closes: "18:00",
        },
        { dayOfWeek: "http://schema.org/Saturday", opens: "10:00", closes: "14:00" },
        { dayOfWeek: "Sunday", opens: "00:00", closes: "00:00" },
        { dayOfWeek: "Saturday", opens: "00:00", closes: "00:00", validFrom: "2026-12-25", validThrough: "2026-12-25" },
      ],
    }),
    WEEK,
  );
  assert.deepEqual(schemaHours({ openingHours: ["Mo-Fr 08:00-18:00", "Sa 10:00-14:00"] }), WEEK);
  assert.deepEqual(schemaHours({ openingHours: "Mo,We 09:00-12:00" }), [
    "closed",
    "09:00–12:00",
    "closed",
    "09:00–12:00",
    "closed",
    "closed",
    "closed",
  ]);
  assert.deepEqual(
    schemaHours({ openingHoursSpecification: { dayOfWeek: "Friday", opens: "22:00", closes: "02:00" } })[5],
    "22:00–02:00",
  );
  assert.equal(schemaHours({ openingHours: "by appointment" }), null);
  assert.equal(schemaHours({}), null);
});

test("placesHours reads Google's periods the same way: past midnight, midnight as 24:00, and open all the time", () => {
  assert.deepEqual(placesHours(PLACE.regularOpeningHours), WEEK);
  assert.deepEqual(placesHours({ periods: [{ open: at(5, 22), close: at(6, 2) }] })[5], "22:00–02:00");
  assert.deepEqual(placesHours({ periods: [{ open: at(1, 9), close: at(2, 0) }] })[1], "09:00–24:00");
  assert.deepEqual(placesHours({ periods: [{ open: at(0, 0) }] }), Array(7).fill("00:00–24:00"));
  assert.equal(placesHours(undefined), null);
});

// ---------- comparing the profile with the crawl ----------
test("compareProfile: a profile that matches the site matches on every check", () => {
  const checks = compareProfile(PLACE, CRAWL);
  assert.deepEqual(results(checks), {
    website: "match",
    phone: "match",
    address: "match",
    hours: "match",
    status: "match",
    name: "match",
  });
  assert.equal(checks.find(c => c.check === "website").url, `${O}/leeds/`, "UTM tags are left out");
  assert.deepEqual(profileFindings(checks, O), []);
});

test("compareProfile: each mismatch, with only the site's own values in its detail", () => {
  const checks = compareProfile(
    {
      ...PLACE,
      businessStatus: "CLOSED_TEMPORARILY",
      nationalPhoneNumber: "0113 496 9999",
      postalAddress: { postalCode: "LS2 7AA", addressLines: ["40 Briggate"] },
      websiteUri: `${O}/old/`,
      regularOpeningHours: { periods: PLACE.regularOpeningHours.periods.slice(0, 5) },
    },
    CRAWL,
  );
  assert.deepEqual(results(checks), {
    website: "no-match",
    phone: "no-match",
    address: "no-match",
    hours: "no-match",
    status: "no-match",
    name: "match",
  });
  const said = Object.fromEntries(checks.map(c => [c.check, c.detail]));
  assert.equal(said.website, "the linked page is noindex");
  assert.equal(said.phone, "the profile's phone number isn't the site's: the schema gives “+44 113 496 0000”");
  assert.equal(said.address, "the profile's address isn't the site's: the schema gives “Unit 3, 12 Park Row, LS1 5JL”");
  assert.equal(said.hours, "the profile's hours differ on Saturday: the schema gives 10:00–14:00");
  assert.equal(said.status, "Google lists the business as temporarily closed");
  for (const v of ["9999", "LS2 7AA", "Briggate"]) assert.ok(!JSON.stringify(checks).includes(v), `${v} isn't kept`);
  const f = profileFindings(checks, O);
  assert.deepEqual(
    f.map(x => [x.id, x.check, x.rule, x.severity, x.count]),
    [
      ["P-001", "profile-closed", "LOCAL-12", "needs-decision", 1],
      ["P-002", "profile-nap-differs", "LOCAL-05", "medium", 2],
      ["P-003", "profile-link-broken", "LOCAL-09", "medium", 1],
      ["P-004", "profile-hours-differ", "LOCAL-16", "medium", 1],
    ],
  );
  assert.deepEqual(f.find(x => x.check === "profile-link-broken").evidence, [
    { url: `${O}/old/`, detail: "the linked page is noindex" },
  ]);
  assert.match(f[0].why, /Google Maps/);
});

test("compareProfile: the website link, every way it can go wrong", () => {
  const link = websiteUri => {
    const c = compareProfile({ ...PLACE, websiteUri }, CRAWL).find(x => x.check === "website");
    return [c.result, c.detail];
  };
  assert.deepEqual(link(undefined), ["no-match", "the profile has no website link"]);
  assert.deepEqual(link("https://www.othersite.test/"), [
    "no-match",
    "the link goes to another site, not www.northwind.test",
  ]);
  assert.deepEqual(link(`${O}/gone/`), ["no-match", "the linked page answers 404"]);
  assert.deepEqual(link(`${O}/copy/`), ["no-match", `the linked page names ${O}/leeds/ as its canonical`]);
  assert.deepEqual(link(`${O}/contact`), ["redirects", `the link redirects to ${O}/contact/`]);
  assert.deepEqual(link("http://northwind.test/leeds/"), [
    "redirects",
    `the link is another form of the address (http:// or www), so it goes through a redirect to ${O}/leeds/`,
  ]);
  assert.deepEqual(link(`${O}/new/`), ["not-checked", "the crawl didn't reach the linked page"]);
  const f = profileFindings(compareProfile({ ...PLACE, websiteUri: `${O}/contact` }, CRAWL), O);
  assert.deepEqual(
    f.map(x => [x.check, x.severity]),
    [["profile-link-redirects", "low"]],
  );
});

test("compareProfile: the profile's name with words the site's name doesn't have, or another name", () => {
  const name = (text, crawl = CRAWL) => {
    const c = compareProfile({ ...PLACE, displayName: { text } }, crawl).find(x => x.check === "name");
    return [c.result, c.detail];
  };
  for (const same of [
    "NORTHWIND PLUMBING",
    "Northwind Plumbing Ltd.",
    "North Wind Plumbing",
    "The Northwind Plumbing Co",
    "Northwind",
  ])
    assert.equal(name(same)[0], "match", same);
  assert.deepEqual(name("Northwind Plumbing | Best Plumber Leeds"), [
    "no-match",
    "the profile's name adds 3 words to the site's name “Northwind Plumbing”",
  ]);
  assert.deepEqual(name("Dave's Boilers"), [
    "no-match",
    "the profile's name isn't the site's name “Northwind Plumbing”",
  ]);
  assert.equal(
    name("Northwind Plumbing Leeds", { ...CRAWL, options: { brand: "Northwind Plumbing Leeds" } })[0],
    "match",
  );
  const accents = { ...CRAWL, localBusiness: { ...CRAWL.localBusiness, name: "Café Zürich & Söhne" } };
  assert.equal(name("Cafe Zurich and Sohne", accents)[0], "match");
  const checks = compareProfile({ ...PLACE, displayName: { text: "Northwind Plumbing Best Plumber Leeds" } }, CRAWL),
    [f] = profileFindings(checks, O);
  assert.deepEqual(
    [f.check, f.rule, f.severity, f.status],
    ["profile-name-differs", "LOCAL-05", "needs-decision", "needs-decision"],
  );
  assert.match(f.why, /suspen/);
  assert.ok(!/Best Plumber/.test(JSON.stringify(checks)), "the profile's own name isn't kept");
});

test("compareProfile: nothing to compare is not checked, never a mismatch", () => {
  const bare = { ...CRAWL, localBusiness: undefined };
  const checks = compareProfile({ id: OWN, websiteUri: `${O}/` }, bare);
  assert.deepEqual(results(checks), {
    website: "match",
    phone: "not-checked",
    address: "not-checked",
    hours: "not-checked",
    status: "not-checked",
    name: "not-checked",
  });
  const sab = compareProfile({ ...PLACE, postalAddress: undefined, formattedAddress: undefined }, CRAWL);
  assert.equal(sab.find(c => c.check === "address").detail, "the profile shows no address (a service-area business)");
  assert.deepEqual(profileFindings(checks, O), []);
});

// ---------- the crawl keeps the schema's phones and hours ----------
test("the crawl's localBusiness keeps the schema's phone numbers, the tel: links and the opening hours", async () => {
  const dir = tmp(),
    out = join(tmp(), "crawl.json");
  const ld = {
    "@context": "https://schema.org",
    "@type": "Plumber",
    name: "Northwind Plumbing",
    telephone: "+44 113 496 0000",
    address: {
      "@type": "PostalAddress",
      streetAddress: "12 Park Row",
      addressLocality: "Leeds",
      postalCode: "LS1 5JL",
    },
    openingHours: ["Mo-Fr 08:00-18:00", "Sa 10:00-14:00"],
  };
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "index.html"),
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Boiler repairs in Leeds</title><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><main><h1>Boiler repairs in Leeds</h1><p>Visit us at 12 Park Row, Leeds LS1 5JL. Call <a href="tel:+441134960000">0113 496 0000</a>.</p></main></body></html>`,
  );
  writeFileSync(join(dir, "robots.txt"), "User-agent: *\nAllow: /\n");
  const site = await serve(dir);
  try {
    await node([join(SCRIPTS, "seo-crawl.mjs"), "--url", site.url, "--site-origin", O, "--out", out]);
  } finally {
    await site.close();
  }
  const lb = JSON.parse(readFileSync(out, "utf8")).localBusiness;
  assert.deepEqual(lb.phones, ["+44 113 496 0000"]);
  assert.deepEqual(lb.tels, ["+441134960000"]);
  assert.deepEqual(lb.hours, WEEK);
});

// ---------- the script ----------
async function fake(answer) {
  const hits = [];
  const server = createServer((req, res) => {
    hits.push({ url: req.url, headers: req.headers, method: req.method });
    const [status, body] = answer(req);
    res.writeHead(status, { "content-type": "application/json", connection: "close" }).end(JSON.stringify(body));
  });
  await new Promise(ok => server.listen(0, "127.0.0.1", ok));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    hits,
    close: () =>
      new Promise(c => {
        server.closeAllConnections();
        server.close(c);
      }),
  };
}
function setup() {
  const home = tmp(),
    audit = join(home, "seo-audit");
  mkdirSync(audit, { recursive: true });
  writeFileSync(join(audit, "seo-crawl.json"), JSON.stringify(CRAWL));
  writeFileSync(join(audit, "geo-grid-place.json"), JSON.stringify({ placeId: OWN }));
  return home;
}
const run = (home, srv, args, key = KEY) =>
  node([PROFILE, ...args], {
    cwd: home,
    env: {
      ...process.env,
      HOME: home,
      USERPROFILE: home,
      GOOGLE_PLACES_API_KEY: key,
      ...(srv ? { GOOGLE_PLACES_ENDPOINT: srv.url + "/v1" } : {}),
    },
  });

test("the dry run sends nothing, and says what goes, what it costs and that only match or no-match is kept", async () => {
  const home = setup(),
    srv = await fake(() => [200, PLACE]);
  try {
    const r = await run(home, srv, []);
    assert.match(r.stdout, /dry run, nothing sent/);
    assert.match(r.stdout, new RegExp(`place ID ${OWN}`));
    assert.match(r.stdout, /Place Details Enterprise[^\n]*1,000 free a month, then \$20\.00 per 1,000/);
    assert.match(r.stdout, /only match or no-match is saved/);
    assert.match(r.stdout, /www\.northwind\.test/);
    assert.equal(srv.hits.length, 0);
    const none = await run(home, srv, [], "");
    assert.match(none.stdout, /No Google Places key is set[^\n]*guide googleplaces/);
  } finally {
    await srv.close();
  }
});

test("with --yes it asks for the profile once, shows it in the run, and saves only the results and the place ID", async () => {
  const home = setup(),
    srv = await fake(() => [
      200,
      {
        ...PLACE,
        nationalPhoneNumber: "0113 496 9999",
        attributions: [{ provider: "Yell", providerUri: "https://www.yell.test/" }],
      },
    ]);
  try {
    const r = await run(home, srv, ["--yes"]);
    const [h] = srv.hits;
    assert.equal(srv.hits.length, 1);
    assert.equal(h.method, "GET");
    assert.equal(h.url, `/v1/places/${OWN}`);
    assert.equal(h.headers["x-goog-api-key"], KEY);
    assert.deepEqual(h.headers["x-goog-fieldmask"].split(",").sort(), [
      "attributions",
      "businessStatus",
      "displayName",
      "formattedAddress",
      "id",
      "nationalPhoneNumber",
      "postalAddress",
      "regularOpeningHours",
      "websiteUri",
    ]);
    assert.match(r.stdout, /0113 496 9999/, "the profile's values show in the run");
    assert.match(r.stdout, /12 Park Row, Leeds LS1 5JL, UK/);
    assert.match(r.stdout, /^Data: Google Maps, Yell$/m, "with the third party Google names");
    assert.match(r.stdout, /phone: no-match/);
    const raw = readFileSync(join(home, "seo-audit", "business-profile.json"), "utf8"),
      j = JSON.parse(raw);
    assert.equal(j.source, "business-profile");
    assert.equal(j.placeId, OWN);
    assert.equal(j.attribution, "Google Maps");
    assert.deepEqual(results(j.checks), {
      website: "match",
      phone: "no-match",
      address: "match",
      hours: "match",
      status: "match",
      name: "match",
    });
    assert.deepEqual(
      j.findings.map(f => f.check),
      ["profile-nap-differs"],
    );
    for (const v of ["9999", "LS1 5JL, UK", "Monday: 8:00"]) assert.ok(!raw.includes(v), `${v} isn't saved`);
  } finally {
    await srv.close();
  }
});

test("a missing crawl or place ID stops before anything is sent", async () => {
  const home = tmp();
  await assert.rejects(
    run(home, null, ["--place-id", OWN, "--yes"]),
    e => e.code === 2 && /seo-crawl\.mjs/.test(e.stderr),
  );
  await assert.rejects(run(home, null, []), e => e.code === 2 && /place ID/.test(e.stderr));
  await assert.rejects(
    run(home, null, ["--place-id", "not an id"]),
    e => e.code === 2 && /isn't a place ID/.test(e.stderr),
  );
});

test("the website check reads a local crawl run with --site-origin, whose URLs stay on the local address", () => {
  const L = "http://127.0.0.1:4000";
  const local = {
    ...CRAWL,
    pages: [{ url: `${L}/leeds/`, status: 200, noindex: true, canonical: null }],
    redirects: [],
    errors: [],
  };
  const c = compareProfile({ ...PLACE, websiteUri: `${O}/leeds/` }, local).find(x => x.check === "website");
  assert.equal(c.result, "no-match", c.detail);
  assert.match(c.detail, /noindex/);
  assert.equal(c.url, `${O}/leeds/`, "named by the site's own address");
});

test("a unit number on the profile's side only doesn't make the address differ", () => {
  const place = { ...PLACE, postalAddress: { ...PLACE.postalAddress, addressLines: ["Unit 3", "12 Park Row"] } };
  const crawl = {
    ...CRAWL,
    localBusiness: {
      ...CRAWL.localBusiness,
      address: { ...CRAWL.localBusiness.address, streetAddress: "12 Park Row" },
    },
  };
  assert.equal(results(compareProfile(place, crawl)).address, "match");
});
