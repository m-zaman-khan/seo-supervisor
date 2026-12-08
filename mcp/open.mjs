// @ts-check
// Opens a file or link in the default browser; SEO_SUPERVISOR_NO_OPEN (tests, servers) only names it.
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

/** @param {string} target a file path or an http(s) link @returns {string} what to tell the owner */
export function openPath(target) {
  const url = /^https?:/.test(target) ? target : pathToFileURL(target).href;
  if (process.env.SEO_SUPERVISOR_NO_OPEN) return `Open it here: ${target}`;
  try {
    // cmd reads & as a command separator, so it's escaped; the empty "" is start's window title.
    const [cmd, argv] =
      process.platform === "win32"
        ? ["cmd", ["/c", "start", '""', url.replace(/&/g, "^&")]]
        : [process.platform === "darwin" ? "open" : "xdg-open", [url]];
    spawn(cmd, argv, { stdio: "ignore", detached: true, windowsHide: true })
      .on("error", () => {})
      .unref();
    return `Opened ${target} in the browser. If it didn't open, open it here: ${target}`;
  } catch {
    return `Open it here: ${target}`;
  }
}
