// @ts-check
// The tool table: each tool file exports register(server, ctx); they are added in this fixed order.
import { register as audit } from "./audit.mjs";
import { register as results } from "./results.mjs";

/** @typedef {import("./tool.mjs").Ctx} Ctx */

/** @param {any} server @param {Ctx} ctx */
export function registerTools(server, ctx) {
  for (const register of [audit, results]) register(server, ctx);
}
