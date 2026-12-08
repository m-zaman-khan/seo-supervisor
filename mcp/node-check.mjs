// @ts-check
// The scripts need Node 22; Claude Desktop runs extensions on its own built-in Node, whose version no page names.

/** Plain text for the owner when this Node is too old, else null. @param {string} version */
export function nodeProblem(version = process.versions.node) {
  const major = Number(String(version).split(".")[0]);
  if (major >= 22) return null;
  return (
    `SEO Supervisor needs Node.js 22 or newer, and this app started it with Node.js ${version}. ` +
    `Update the app. In Claude Desktop you can also switch off "Use built-in Node.js for MCP" ` +
    `(Settings → Extensions → Advanced), so it uses this computer's own Node.js 22 or newer from nodejs.org.`
  );
}
