#!/usr/bin/env node
// @ts-check
// The business's own Google Business Profile, read once through Places API Place Details, against the crawl of its site.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isMain } from "./lib/is-main.mjs";
import { parseArgs } from "./lib/args.mjs";
import { Fail, runMain, warnProxy } from "./lib/cli.mjs";
import { createFindings } from "./lib/findings.mjs";
import { SERVICES, activeKeys, keyFile, call, Refused } from "./connect-keys.mjs";
import { bare } from "./keys/http.mjs";
import { FINDER, PLACE_ID, clean, mapsLink, request } from "./geo-grid.mjs";
import { DAYS, phoneKey, weekOf } from "./checks/local.mjs";

// websiteUri, nationalPhoneNumber and regularOpeningHours make it a Place Details Enterprise request; displayName is in
// the cheaper Pro group, so it adds nothing.
// https://developers.google.com/maps/documentation/places/web-service/place-details
// https://developers.google.com/maps/billing-and-pricing/pricing
const MASK =
  "id,displayName,attributions,businessStatus,formattedAddress,postalAddress,nationalPhoneNumber,websiteUri,regularOpeningHours";
const USAGE = `usage: node business-profile.mjs [--place-id <id>] [--crawl seo-audit/seo-crawl.json] [--out seo-audit/business-profile.json] [--yes]
  --place-id  your business's Google place ID. Without it, the one geo-grid.mjs --find saved next to --out is used.
              Google's Place ID Finder: ${FINDER}
  --crawl     the site's crawl to compare the profile with (default seo-audit/seo-crawl.json).`;
const fail = msg => {
  throw new Fail("business-profile: " + msg);
};
const str = v => (typeof v === "string" && v.trim() ? v.trim() : null);

// Places' regularOpeningHours as schemaHours' week. A period with no close is open all the time; closing at midnight
// the next day is 24:00.
// https://developers.google.com/maps/documentation/places/web-service/reference/rest/v1/places#OpeningHours
const at = p => `${String(p.hour ?? 0).padStart(2, "0")}:${String(p.minute ?? 0).padStart(2, "0")}`;
export function placesHours(h) {
  if (!Array.isArray(h?.periods)) return null;
  const spans = DAYS.map(() => []);
  for (const { open: o, close: c } of h.periods.filter(p => Number.isInteger(p?.open?.day))) {
    if (!c) spans.forEach(s => s.push("00:00–24:00"));
    else spans[o.day].push(`${at(o)}–${c.day !== o.day && at(c) === "00:00" ? "24:00" : at(c)}`);
  }
  return weekOf(spans);
}

// ---------- the profile against the crawl ----------
// Each check is { check, result: "match" | "no-match" | "redirects" | "not-checked", detail, url? }. Places content
// may not be stored beyond the place ID, so details give only the site's own values and the crawl's URLs.
// https://developers.google.com/maps/documentation/places/web-service/policies
const pc = s =>
  String(s ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
const STATUS = { CLOSED_TEMPORARILY: "temporarily closed", CLOSED_PERMANENTLY: "permanently closed" };

// A name's words without case, accents, "the", "and" and a company's legal form, which the two may write differently.
const SMALL =
  /^(the|and|ltd|limited|llc|llp|plc|inc|incorporated|co|corp|corporation|company|pty|gmbh|ag|kg|bv|nv|srl|sarl|sas|ab|oy|aps)$/;
const nameWords = s =>
  String(s)
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/['’]/g, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(w => w && !SMALL.test(w));
/** The profile's name against the site's own names. Google wants the real-world name with nothing added.
 * https://support.google.com/business/answer/3038177 @param {any} profile @param {(string | null)[]} names */
function nameCheck(profile, names) {
  const out = (result, detail) => ({ check: "name", result, detail }),
    own = names.filter(n => n && nameWords(n).length),
    theirs = nameWords(profile ?? "");
  if (!theirs.length) return out("not-checked", "Google gives no name for the profile");
  if (!own.length) return out("not-checked", "the site's business schema gives no name");
  const joined = theirs.join("");
  for (const n of own) {
    const w = nameWords(n);
    if (w.join("") === joined) return out("match", "the same name as the site");
    if (theirs.every(x => w.includes(x))) return out("match", "a shorter form of the site's name");
  }
  for (const n of own) {
    const w = nameWords(n),
      more = theirs.filter(x => !w.includes(x)).length;
    if (w.every(x => theirs.includes(x)))
      return out("no-match", `the profile's name adds ${more} word${more === 1 ? "" : "s"} to the site's name “${n}”`);
    if (joined.includes(w.join(""))) return out("no-match", `the profile's name adds to the site's name “${n}”`);
  }
  return out("no-match", `the profile's name isn't the site's name “${own[0]}”`);
}

// The linked page as the crawl saw it. Google asks for a link that represents the location and doesn't redirect.
// https://support.google.com/business/answer/3038177
function websiteCheck(uri, crawl) {
  const out = (result, detail, url) => ({ check: "website", result, detail, ...(url && { url }) });
  if (!str(uri)) return out("no-match", "the profile has no website link");
  const origin = crawl.siteOrigin || new URL(crawl.startUrl).origin,
    site = new URL(origin);
  let u;
  try {
    u = new URL(uri);
  } catch {
    return out("no-match", "the profile's website link isn't a web address");
  }
  if (bare(u.hostname) !== bare(site.hostname))
    return out("no-match", `the link goes to another site, not ${site.host}`);
  for (const k of [...u.searchParams.keys()]) if (/^utm_/i.test(k)) u.searchParams.delete(k);
  // A local crawl run with --site-origin keeps its URLs on the local address.
  const local = crawl.startUrl ? new URL(crawl.startUrl).origin : origin,
    onSite = x => (x?.startsWith(local + "/") ? origin + x.slice(local.length) : x);
  const url = new URL(u.pathname + u.search, origin).href,
    moved = (crawl.redirects || []).find(r => onSite(r.from) === url),
    final = onSite(moved?.to) || url,
    page = (crawl.pages || []).find(p => onSite(p.url) === final),
    error = (crawl.errors || []).find(e => onSite(e.url) === final);
  if (error) return out("no-match", `the linked page answers ${error.status}`, final);
  if (!page) return out("not-checked", "the crawl didn't reach the linked page");
  if (page.status !== 200) return out("no-match", `the linked page answers ${page.status}`, final);
  if (page.noindex) return out("no-match", "the linked page is noindex", final);
  if (page.canonical && page.canonical !== final)
    return out("no-match", `the linked page names ${page.canonical} as its canonical`, final);
  if (moved) return out("redirects", `the link redirects to ${final}`, final);
  if (u.protocol !== site.protocol || u.hostname !== site.hostname)
    return out(
      "redirects",
      `the link is another form of the address (http:// or www), so it goes through a redirect to ${final}`,
      final,
    );
  return out("match", "the link leads to a working, indexable page", final);
}

/** The six checks of a Places Place Details answer against a crawl (seo-crawl.json). */
export function compareProfile(place, crawl) {
  const lb = crawl.localBusiness,
    out = (check, result, detail) => ({ check, result, detail });
  const phones = lb?.phones || [],
    tels = lb?.tels || [],
    phone = str(place.nationalPhoneNumber);
  const phoneCheck = !phone
    ? out("phone", "not-checked", "the profile gives no phone number")
    : !phones.length && !tels.length
      ? out("phone", "not-checked", "the site's schema and phone links give no number")
      : [...phones, ...tels].some(t => phoneKey(t) === phoneKey(phone))
        ? out("phone", "match", "the same number as the site")
        : out(
            "phone",
            "no-match",
            `the profile's phone number isn't the site's: ${phones.length ? `the schema gives “${phones[0]}”` : `the site's phone links call “${tels[0]}”`}`,
          );

  // A unit or flat number on one side only doesn't matter: the profile's house number and postcode must be the site's.
  const lines = (place.postalAddress?.addressLines || []).filter(str),
    postcode = pc(place.postalAddress?.postalCode),
    a = lb?.address;
  const street = str(a?.text) || str(a?.streetAddress) || "",
    own = lines.join(" ").match(/\d+/g) || [],
    nums = [...street.matchAll(/\d+/g)].map(m => m[0]);
  const addressCheck =
    !lines.length && !postcode
      ? out("address", "not-checked", "the profile shows no address (a service-area business)")
      : !a
        ? out("address", "not-checked", "the site's business schema gives no address")
        : (!own.length || !nums.length || own.some(n => nums.includes(n))) &&
            (!postcode || (a.text ? pc(a.text).includes(postcode) : !a.postalCode || pc(a.postalCode) === postcode))
          ? out("address", "match", "the same address as the site")
          : out(
              "address",
              "no-match",
              `the profile's address isn't the site's: the schema gives “${[street, a.text ? null : a.postalCode].filter(Boolean).join(", ")}”`,
            );

  const theirs = placesHours(place.regularOpeningHours),
    ours = lb?.hours,
    off = ours && theirs ? DAYS.map((d, i) => i).filter(i => theirs[i] !== ours[i]) : [];
  const hoursCheck = !ours
    ? out("hours", "not-checked", "the site's schema gives no opening hours (LOCAL-16)")
    : !theirs
      ? out("hours", "no-match", "the profile gives no opening hours, and the site's schema does")
      : off.length
        ? out(
            "hours",
            "no-match",
            off.length === 1
              ? `the profile's hours differ on ${DAYS[off[0]]}: the schema gives ${ours[off[0]]}`
              : `the profile's hours differ on ${off.map(i => DAYS[i]).join(", ")}: the schema gives ${off.map(i => `${DAYS[i]} ${ours[i]}`).join(", ")}`,
          )
        : out("hours", "match", "the same hours as the site's schema");

  const status = place.businessStatus;
  const statusCheck =
    status === "OPERATIONAL"
      ? out("status", "match", "Google lists the business as open")
      : STATUS[status]
        ? out("status", "no-match", `Google lists the business as ${STATUS[status]}`)
        : out("status", "not-checked", "Google gives no business status");

  const names = [
    str(lb?.name),
    ...String(crawl.options?.brand || "")
      .split("|")
      .map(str),
  ];
  return [
    websiteCheck(place.websiteUri, crawl),
    phoneCheck,
    addressCheck,
    hoursCheck,
    statusCheck,
    nameCheck(str(place.displayName?.text), names),
  ];
}

const FROM =
  "Google's Places API gave these Business Profile details (data: Google Maps), and the crawl of the site was compared with them.";
const CHECKS = {
  "profile-link-broken": [
    "LOCAL-09",
    "medium",
    () => "The Business Profile's website link doesn't lead to a working, indexable page on the site",
    `${FROM} The profile's website link is missing, goes to another site, or leads to a page that answers an error, is noindex or names another page as its canonical. Google asks for "a website that represents your individual business location", and the link is how people on Maps and Search reach the site.`,
    "In the Business Profile, set the website to the location's own page on the site, the exact address it's served at. For a business with several locations, link each profile to that location's page (LOCAL-15).",
  ],
  "profile-link-redirects": [
    "LOCAL-09",
    "low",
    () => "The Business Profile's website link goes through a redirect",
    `${FROM} The link works, but only after a redirect: an old page, or another form of the address (http:// or www). Google's guidelines say not to give URLs that redirect.`,
    "In the Business Profile, change the website to the final address the crawl names.",
  ],
  "profile-nap-differs": [
    "LOCAL-05",
    "medium",
    n =>
      `The Business Profile's ${n === 1 ? "phone number or address differs" : "phone number and address differ"} from the site's`,
    `${FROM} Local rankings lean on the name, address and phone reading the same on the Business Profile, on the site and in its schema. A number or address left over on one of them sends customers to the wrong place.`,
    "Decide which is right, then make the profile, the site and the schema give the same phone number and address, from one business-details setting on the site.",
  ],
  "profile-name-differs": [
    "LOCAL-05",
    "needs-decision",
    () => "The Business Profile's name isn't the name on the site",
    `${FROM} Google wants the name customers know the business by, as on its sign, website and stationery. Added words, such as a service, a town or a slogan, aren't allowed and "could result in the suspension of your Business Profile". The site's schema, or the brand name given to the crawl, is what the profile was compared with.`,
    "Decide which name is on the sign and the invoices. If the profile has words that aren't, take them out in the Business Profile: services go in its services, towns in its service area. If the profile is right, put that name on the site and in its schema. Google may ask for proof of a name, such as a photo of the sign.",
  ],
  "profile-hours-differ": [
    "LOCAL-16",
    "medium",
    () => "The Business Profile's opening hours differ from the site's",
    `${FROM} The regular hours on the profile and the site's openingHoursSpecification (or openingHours) don't agree, so customers see two answers to when the business is open. Special and holiday hours aren't compared.`,
    "Set the same regular hours on the profile, on the site and in its schema. Put holiday hours in the profile's special hours and in the schema with validFrom and validThrough.",
  ],
  "profile-closed": [
    "LOCAL-12",
    "needs-decision",
    () => "Google lists the business as closed",
    `${FROM} Google Maps and Search show the business as temporarily or permanently closed. That's right only if it is.`,
    "If the business is open, mark it open again in the Business Profile. If it's closed for a while, keep the site saying so and when it reopens.",
  ],
};
const FINDING = {
  phone: "profile-nap-differs",
  address: "profile-nap-differs",
  hours: "profile-hours-differ",
  name: "profile-name-differs",
};
/** Findings for the checks that didn't match, numbered P-001 on. */
export function profileFindings(checks, origin) {
  const store = createFindings(CHECKS),
    home = new URL("/", origin).href;
  for (const c of checks) {
    if (c.result === "match" || c.result === "not-checked") continue;
    const id =
      c.check === "website"
        ? c.result === "redirects"
          ? "profile-link-redirects"
          : "profile-link-broken"
        : c.check === "status"
          ? "profile-closed"
          : FINDING[c.check];
    store.add(id, c.url || home, c.detail);
  }
  return store.list({ source: "business-profile", prefix: "P", category: "Local business" });
}

// ---------- the run ----------
async function main(argv) {
  const args = parseArgs(argv, {
    flags: ["place-id", "crawl", "out"],
    booleans: ["yes"],
    positionals: 0,
    usage: USAGE,
  });
  const yes = args.yes === true,
    out = resolve(str(args.out) || "seo-audit/business-profile.json"),
    crawlFile = resolve(str(args.crawl) || "seo-audit/seo-crawl.json");
  let saved = null;
  if (!str(args["place-id"]))
    try {
      saved = JSON.parse(readFileSync(join(dirname(out), "geo-grid-place.json"), "utf8")).placeId;
    } catch {}
  const placeId = str(args["place-id"]) || str(saved);
  if (!placeId)
    fail(
      `no place ID. Pass --place-id <id> (Google's Place ID Finder: ${FINDER}), or find it with geo-grid.mjs --find "Business name, town".`,
    );
  if (!PLACE_ID.test(placeId))
    fail(`"${placeId}" isn't a place ID: those are long codes of letters, digits, - and _. Find yours: ${FINDER}`);
  let crawl;
  try {
    crawl = JSON.parse(readFileSync(crawlFile, "utf8"));
  } catch {}
  if (!Array.isArray(crawl?.pages) || !(crawl.siteOrigin || crawl.startUrl))
    fail(
      `no crawl at ${crawlFile} to compare the profile with. Run seo-crawl.mjs on the live site first, or pass --crawl.`,
    );
  const origin = crawl.siteOrigin || new URL(crawl.startUrl).origin;

  const k = activeKeys().googleplaces,
    s = SERVICES.googleplaces,
    endpoint = (process.env[s.endpointEnv] || s.endpoint).replace(/\/+$/, "");
  const from = k ? `with your key ${k.from === s.env ? `from ${s.env}` : `saved in ${keyFile()}`}` : "with your key";
  if (!yes) {
    console.log(
      [
        `business-profile: dry run, nothing sent. With --yes it would ask Google's Places API (New) at ${new URL(endpoint).host} once, ${from}, for the Business Profile of place ID ${placeId}: its name, website link, phone number, address, regular opening hours and whether it's open (Place Details).`,
        "That request is billed as Place Details Enterprise: on 26 Nov 2026 Google's price list showed 1,000 free a month, then $20.00 per 1,000 (developers.google.com/maps/billing-and-pricing/pricing).",
        `Only the place ID goes to Google. The profile's details are shown here once and compared with the crawl of ${origin}; only match or no-match is saved, since Google's terms don't allow saving names and addresses.`,
        `Check the place ID is yours: ${mapsLink(placeId)}`,
        ...(k
          ? []
          : [
              "No Google Places key is set yet, so nothing could be sent. To add one: node connect-keys.mjs guide googleplaces",
            ]),
        "Re-run with --yes once the owner agrees.",
      ].join("\n"),
    );
    return 0;
  }
  if (!k?.key) fail("no Google Places key is set. To add one: node connect-keys.mjs guide googleplaces");
  let place;
  try {
    place = await call("googleplaces", `${endpoint}/places/${encodeURIComponent(placeId)}`, request(k.key, MASK));
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    console.log("business-profile: " + e.message);
    return 1;
  }
  if (!place || typeof place !== "object")
    fail("Google Places API's answer isn't a place, so nothing was compared. Google may have changed the API.");
  const checks = compareProfile(place, crawl),
    findings = profileFindings(checks, origin);
  const week = Array.isArray(place.regularOpeningHours?.weekdayDescriptions)
    ? place.regularOpeningHours.weekdayDescriptions.map(clean).filter(Boolean)
    : [];
  // A third party's data must be credited with Google Maps, not instead of it.
  const others = (Array.isArray(place.attributions) ? place.attributions : [])
    .map(a => clean(a?.provider))
    .filter(Boolean);
  console.log(
    [
      "business-profile: the Business Profile as Google's Places API gives it (shown here, not saved):",
      `  name: ${clean(place.displayName?.text) || "none"}`,
      `  website: ${clean(place.websiteUri) || "none"}`,
      `  phone: ${clean(place.nationalPhoneNumber) || "none"}`,
      `  address: ${clean(place.formattedAddress) || "none (a service-area business)"}`,
      `  hours: ${week.join("; ") || "none"}`,
      `  status: ${clean(place.businessStatus) || "none"}`,
      `Data: Google Maps${others.length ? `, ${others.join(", ")}` : ""}`,
      ...checks.map(c => `business-profile: ${c.check}: ${c.result}, ${c.detail}`),
    ].join("\n"),
  );
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(
    out,
    JSON.stringify(
      {
        source: "business-profile",
        date: new Date().toISOString().slice(0, 10),
        site: origin,
        placeId,
        attribution: "Google Maps",
        checks,
        findings,
      },
      null,
      2,
    ),
  );
  console.log(`business-profile: ${findings.length} finding(s). wrote ${out}`);
  return 0;
}

if (isMain(import.meta.url)) {
  warnProxy();
  await runMain(() => main(process.argv.slice(2)));
}
