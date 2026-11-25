// @ts-check
// Whether a local business is a storefront, a service-area business or a hybrid, from its schema and visible text, and
// whether its phone and address agree between pages.
// The kind is never a finding or scored; it keeps nap-not-shown quiet for a service-area business hiding its street.
// Google: a service-area business hides an address it doesn't serve customers at, and a hybrid gives both.
// https://support.google.com/business/answer/3038177
// https://support.google.com/business/answer/9157481
// OnlineStore, Organization and a bare Service aren't local businesses.
import { isLocalBusinessType as isLocal } from "../lib/business.mjs";

const typesOf = n => [].concat(n?.["@type"] || []).filter(t => typeof t === "string");
const str = v => (typeof v === "string" && v.trim() ? v.trim() : null);
const ADDRESS = ["streetAddress", "addressLocality", "addressRegion", "postalCode", "addressCountry"];
// "We'll come to you" and the like. English only, a few common phrasings; other languages need their own.
const COME =
  /\b(?:we|our (?:team|engineers?|technicians?|fitters?|staff|vans?))(?:['’]ll| will| can)? (?:come|comes|travel|travels|drive|drives) (?:out )?to (?:you|your (?:home|house|door|doorstep|office|site|premises|business|workplace|location|address))\b/i;
const pathOf = u => {
  try {
    return new URL(u).pathname;
  } catch {
    return u;
  }
};
const coord = v => (typeof v === "number" || (typeof v === "string" && v.trim()) ? Number(v) : NaN);

// One page's local business nodes, come-to-you phrase and tel: links, or null when it has none of them.
export function localFeatures(nodes, text, tels = []) {
  const biz = nodes
    .filter(n => typesOf(n).some(isLocal))
    .map(n => {
      const a = [].concat(n.address || []).find(x => str(x) || (x && typeof x === "object"));
      const g = [].concat(n.geo || [])[0],
        lat = coord(g?.latitude),
        lon = coord(g?.longitude);
      // serviceArea is areaServed's older name; an area is a name, a Place with a name, or a shape (GeoCircle, GeoShape).
      const areas = [...[].concat(n.areaServed || []), ...[].concat(n.serviceArea || [])]
        .map(x => str(x) || str(x?.name) || typesOf(x)[0])
        .filter(Boolean);
      return {
        name: str(n.name),
        type: typesOf(n).find(isLocal),
        street: str(a) || str(a?.streetAddress),
        address: str(a)
          ? { text: str(a) }
          : a
            ? Object.fromEntries(ADDRESS.map(k => [k, str(a[k]) || str(a[k]?.name)]).filter(([, v]) => v))
            : null,
        geo: g && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null,
        areas,
        phones: [].concat(n.telephone || []).filter(t => typeof t === "string" && t.replace(/\D/g, "").length >= 7),
      };
    });
  const come = String(text || "").match(COME);
  return biz.length || come || tels.length ? { biz, comeToYou: come?.[0] || null, tels } : null;
}

// ---------- NAP drift between pages (LOCAL-05) ----------
// A number matches on its last 9 digits, so one written with or without its country code is the same.
const phoneKey = s => s.replace(/\D/g, "").slice(-9);
// The most common key and its count of pages, or [] on a tie.
const top = counts => {
  const [[k, n] = [], [, next] = []] = [...counts].sort((a, b) => b[1] - a[1]);
  return n > (next ?? 0) ? [k, n] : [];
};
/** [url, detail] for each page whose business phone, phone links or street address differ from what most pages give.
 * Several locations are skipped: two places in the schema (an address without its unit is a place), two businesses
 * with different numbers on one page, or three or more numbers. streetForm(s) is the address check's normal form. */
export function napDrift(pages, streetForm) {
  const at = pages.filter(p => p.local),
    place = s =>
      streetForm(s)
        .replace(/\b(?:ste|apt|unit|flat|floor|fl)\s+\w+\b/g, " ")
        .replace(/\s+/g, " ")
        .trim();
  const streetsOf = p => p.local.biz.map(b => b.street).filter(Boolean),
    phonesOf = p => p.local.biz.flatMap(b => b.phones);
  if (new Set(at.flatMap(streetsOf).map(place)).size > 1) return [];
  if (
    at.some(
      p => new Set(p.local.biz.filter(b => b.phones.length).map(b => b.phones.map(phoneKey).sort().join())).size > 1,
    )
  )
    return [];
  // key -> [first value as written, pages giving it]
  const tally = (list, key) => {
    const seen = new Map();
    for (const vs of list)
      for (const [k, v] of new Map(vs.map(v => [key(v), v])))
        seen.set(k, [seen.get(k)?.[0] ?? v, (seen.get(k)?.[1] ?? 0) + 1]);
    return seen;
  };
  const out = new Map(),
    note = (u, s) => out.set(u, out.has(u) ? `${out.get(u)}; ${s}` : s);
  const phones = tally(at.map(phonesOf), phoneKey),
    [main, n] = phones.size < 3 ? top([...phones].map(([k, [, c]]) => [k, c])) : [];
  if (main)
    for (const p of at) {
      const own = phonesOf(p),
        tels = p.local.tels
          .map(t => t.replace(/^tel:/i, "").replace(/%20/g, " "))
          .filter(t => t.replace(/\D/g, "").length >= 7);
      if (own.length && !own.some(t => phoneKey(t) === main))
        note(p.finalUrl, `schema telephone “${own[0]}”, where ${n} other pages give “${phones.get(main)[0]}”`);
      else if (tels.length && !tels.some(t => phoneKey(t) === main))
        note(p.finalUrl, `phone links call “${tels[0]}”, where the business schema gives “${phones.get(main)[0]}”`);
    }
  const streets = tally(at.map(streetsOf), streetForm),
    [street, m] = top([...streets].map(([k, [, c]]) => [k, c]));
  if (street)
    for (const p of at) {
      const own = streetsOf(p);
      if (own.length && !own.some(s => streetForm(s) === street))
        note(p.finalUrl, `street address “${own[0]}”, where ${m} other pages give “${streets.get(street)[0]}”`);
    }
  return [...out];
}

// shows(page, { kind, value }) is the address check's visible-text test. Returns null when no page has local business
// schema; kind is null when nothing says either way.
export function judgeLocal(pages, shows) {
  const at = pages.filter(p => p.local?.biz.length);
  if (!at.length) return null;
  const biz = at.flatMap(p => p.local.biz),
    first = biz[0];
  const streets = [...new Set(biz.map(b => b.street).filter(Boolean))];
  const shown = streets.map(s => [s, pages.find(p => shows(p, { kind: "street address", value: s }))]);
  const areas = [...new Set(biz.flatMap(b => b.areas))];
  const come = pages.find(p => p.local?.comeToYou);
  const serves = areas.length > 0 || !!come,
    onSite = shown.some(([, p]) => p);
  const kind = streets.length
    ? onSite
      ? serves
        ? "hybrid"
        : "storefront"
      : serves
        ? "service-area"
        : "storefront"
    : serves
      ? "service-area"
      : null;
  const evidence = [
    `schema: ${first.type}${first.name ? ` “${first.name}”` : ""} on ${pathOf(at[0].finalUrl)}`,
    ...shown.map(
      ([s, p]) =>
        `street address “${s}” in the schema, ${p ? `shown on ${pathOf(p.finalUrl)}` : "not shown on any page"}`,
    ),
    ...(streets.length ? [] : ["no street address in the schema"]),
    ...(areas.length
      ? [`areaServed: ${areas.slice(0, 5).join(", ")}${areas.length > 5 ? ` and ${areas.length - 5} more` : ""}`]
      : []),
    ...(come ? [`text: “${come.local.comeToYou}” on ${pathOf(come.finalUrl)}`] : []),
  ];
  return {
    kind,
    name: first.name,
    type: first.type,
    address: biz.find(b => b.address)?.address || null,
    geo: biz.find(b => b.geo)?.geo || null,
    areas: areas.slice(0, 20),
    evidence,
    streetHidden: kind === "service-area" && streets.length > 0,
  };
}
