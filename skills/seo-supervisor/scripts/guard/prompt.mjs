// @ts-check
// The guard's check on a message: an API key typed into chat.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { hideSecrets } from "../lib/redact.mjs";

const SCRIPTS = dirname(dirname(fileURLToPath(import.meta.url)));
export const KEY_HINT = key => `node "${join(SCRIPTS, "connect-keys.mjs")}" set ${key}`;

// redact.mjs's token patterns, tried on each piece between spaces, quotes, brackets and = ? & # ; @, so a key is found
// inside other text while the patterns that need those characters never fire: "a Bearer token" or ?key=blue in a
// message isn't a key. Its sk- pattern skips a key right after / or a letter, so /blog/sk-guide-… isn't one either.
/** @type {[RegExp, string][]} */
const SERVICE_BY_PREFIX = [
  [/^sk-ant-/, ""],
  [/^sk-/, "openai"],
  [/^pplx-/, "perplexity"],
  [/^phx_/, "posthog"],
  [/^AIza/, "googleplaces"],
];
export const keyPiece = text =>
  text.split(/[\s"'`()<>{}[\],=?&#;@|]+/).find(p => p.length > 15 && hideSecrets(p) !== p);
// A bare 32-character hex key (Bing, Matomo) has no prefix, and commit hashes and MD5s look the same, so in a message
// it counts only within 20 characters of a key word (a heuristic); in a connect-keys set command, anywhere.
export const HEX = /(?<![0-9a-z])[0-9a-f]{32}(?![0-9a-z])/i,
  HEX_KEY = new RegExp(`\\b(key|api|token|secret|bing|matomo|password|auth)\\w{0,20}[^]{0,20}?${HEX.source}`, "i");
export function promptHit(text) {
  const piece = keyPiece(text),
    hex = piece ? null : HEX_KEY.exec(text);
  if (!piece && !hex) return null;
  const found = !piece
    ? `a 32-character code after "${hex[1]}"`
    : `it starts "${piece.match(/(?:sk-|pplx-|phx_|AIza|gh[pousr]_|github_pat_|xox|ya29|GOCSPX|eyJ|AKIA|ASIA|[sr]k_)[\w-]{0,4}/)?.[0] || piece.slice(0, 4)}…"`;
  const service = piece
    ? SERVICE_BY_PREFIX.find(([re]) => re.test(piece.replace(/^.*?(?=sk-|pplx-|phx_|AIza)/, "")))?.[1]
    : /bing|matomo/i.exec(hex[0])?.[0].toLowerCase();
  return {
    rule: "key",
    reason: `Your message looks like it holds an API key (${found}), so the SEO Supervisor guard stopped it before the AI saw it. Keys in chat stay in the conversation's history. To save a key for SEO Supervisor, run ${KEY_HINT(service || "<service>")} in your own terminal: it asks for the key and hides it as you type. Then send your message again without the key. The message may still be in this computer's prompt history, so if that matters, replace the key.`,
  };
}
