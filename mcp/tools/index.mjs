// @ts-check
// The tool table: each tool file exports register(server, ctx); they are added in this fixed order.
import { register as audit } from "./audit.mjs";
import { register as results } from "./results.mjs";
import { register as save } from "./save.mjs";
import { register as verify } from "./verify.mjs";
import { register as writing } from "./writing.mjs";
import { register as connect } from "./connect.mjs";
import { register as outside } from "./outside.mjs";
import { register as sitemap } from "./sitemap.mjs";

/** @typedef {import("./tool.mjs").Ctx} Ctx */

/** @param {any} server @param {Ctx} ctx */
export function registerTools(server, ctx) {
  for (const register of [audit, results, writing, save, verify, outside, connect, sitemap]) register(server, ctx);
}
