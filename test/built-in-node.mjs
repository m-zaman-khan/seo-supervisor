// Preloaded into the MCP server to act like Claude Desktop's built-in Node: an Electron that refuses to start itself
// again, by swapping the program for one that isn't there.
import { ChildProcess } from "node:child_process";
import { dirname, join } from "node:path";

Object.defineProperty(process, "versions", { value: { ...process.versions, electron: "45.7.0" } });
const start = ChildProcess.prototype.spawn;
ChildProcess.prototype.spawn = function (o) {
  const file = o.file === process.execPath ? join(dirname(process.execPath), ".built-in-node-refused") : o.file;
  return start.call(this, { ...o, file });
};
