// @ts-check
// The tool table. Each tool file exports register(server, ctx); this adds them in a fixed order.

/**
 * @typedef {{ scripts: string, readOnly: boolean, problem: string | null }} Ctx
 */

/** A text result. @param {string} text @param {boolean} [isError] */
export const reply = (text, isError = false) => ({ content: [{ type: /** @type {const} */ ("text"), text }], isError });

/**
 * Registers one tool; when Node is too old every call says so instead of running.
 * @param {any} server @param {Ctx} ctx @param {string} name @param {any} config @param {(args: any) => Promise<any>} run
 */
export function tool(server, ctx, name, config, run) {
  server.registerTool(name, config, async args => {
    if (ctx.problem) return reply(ctx.problem, true);
    try {
      return await run(args ?? {});
    } catch (e) {
      return reply(`${name} failed: ${e?.message || e}`, true);
    }
  });
}

/** @param {any} server @param {Ctx} ctx */
export function registerTools(server, ctx) {}
