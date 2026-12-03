// @ts-check
// render-report.mjs --csv: the findings and the pages as spreadsheets, for owners who sort and filter, or hand the
// work to someone else. Findings come from the model, so check settings and statuses match the report.
import { toCsv } from "../lib/csv.mjs";
import { obj } from "./format.mjs";

const WHO = { owner: "you", host: "your host" };
/** @param {any} model @param {any} raw @returns {Record<string, string>} file name -> CSV text */
export function csvFiles(model, raw) {
  const findings = (model.findings || []).map(f => {
    const ev = Array.isArray(f.evidence) ? f.evidence : [];
    return [
      f.id,
      f.severity,
      f.status || "open",
      f.title,
      f.rule,
      WHO[f.fixBy] || "the agent",
      f.effort || "",
      ev.length,
      ev[0]?.url || ev[0]?.file || "",
      ev
        .slice(0, 3)
        .map(e => [e.url || e.file, e.detail].filter(Boolean).join(": "))
        .join(" | "),
      f.fix || "",
    ];
  });
  const files = {
    "findings.csv": toCsv([
      ["id", "severity", "status", "title", "rule", "who fixes it", "effort", "pages", "first page", "evidence", "fix"],
      ...findings,
    ]),
  };
  const pages = Array.isArray(raw.pages) ? raw.pages.filter(p => obj(p) && typeof p.url === "string") : [];
  if (pages.length) {
    const traffic = obj(raw.traffic) || {},
      t = u => {
        try {
          const x = new URL(u);
          return obj(traffic[x.pathname + x.search]) || obj(traffic[x.pathname]) || {};
        } catch {
          return {};
        }
      },
      gsc = Object.keys(traffic).length > 0;
    files["pages.csv"] = toCsv([
      [
        "page",
        "status",
        "title",
        "description",
        "h1",
        "words",
        "noindex",
        "in sitemap",
        ...(gsc ? ["clicks", "impressions"] : []),
      ],
      ...pages.map(p => [
        p.url,
        p.status,
        p.title ?? "",
        p.description ?? "",
        p.h1Text ?? "",
        p.words ?? "",
        p.noindex ? "yes" : "",
        p.inSitemap ? "yes" : "",
        ...(gsc ? [t(p.url).clicks ?? "", t(p.url).impressions ?? ""] : []),
      ]),
    ]);
  }
  return files;
}
