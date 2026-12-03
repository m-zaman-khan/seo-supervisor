// @ts-check
// "Just check my schema": the words an owner uses for one area, and the rules it covers. A rule matches by its prefix
// (SCHEMA-) or by its full ID (META-08); rules-digest.mjs and the report read the same map.
export const TOPICS = {
  schema: ["SCHEMA-"],
  local: ["LOCAL-"],
  hreflang: ["META-05", "META-08"],
  "ai-search": ["AI-"],
  speed: ["PERF-", "MEDIA-"],
  links: ["LINK-"],
  content: ["CONTENT-", "INTENT-"],
  metadata: ["META-"],
  indexing: ["CRAWL-", "MAP-", "REND-"],
  urls: ["URL-"],
  trust: ["TRUST-"],
  shop: ["SHOP-"],
};
// Other words owners use for the same areas.
const ALIASES = {
  "structured-data": "schema",
  "rich-results": "schema",
  "local-seo": "local",
  languages: "hreflang",
  international: "hreflang",
  ai: "ai-search",
  "ai-answers": "ai-search",
  performance: "speed",
  "page-speed": "speed",
  images: "speed",
  "internal-links": "links",
  writing: "content",
  titles: "metadata",
  descriptions: "metadata",
  meta: "metadata",
  crawling: "indexing",
  sitemaps: "indexing",
  robots: "indexing",
  rendering: "indexing",
  redirects: "urls",
  canonicals: "urls",
  security: "trust",
  "e-e-a-t": "trust",
  ecommerce: "shop",
  products: "shop",
};
/** The topic a word names, or null. @param {string} word */
export const topicOf = word => {
  const w = String(word || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");
  return Object.hasOwn(TOPICS, w) ? w : Object.hasOwn(ALIASES, w) ? ALIASES[w] : null;
};
/** Whether a rule ID belongs to a topic. @param {string} rule @param {string} topic */
export const inTopic = (rule, topic) =>
  typeof rule === "string" && (TOPICS[topic] || []).some(p => (p.endsWith("-") ? rule.startsWith(p) : rule === p));
/** The topic as the report names it. @param {string} topic */
export const topicLabel = topic =>
  ({ "ai-search": "AI search", hreflang: "Language versions (hreflang)", shop: "Shop", urls: "URLs" })[topic] ??
  topic[0].toUpperCase() + topic.slice(1);
