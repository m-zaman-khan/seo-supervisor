// @ts-check
// One guarded page load in an open Chrome session, and reading a value from the page.
import { guardTab } from "./render.mjs";

// Lighthouse's mobile preset for live throttling, which adds latency per request rather than per packet: 562.5 ms and
// 1,474.56 Kbps, not the 150 ms and 1,638.4 Kbps its simulated runs model. With those, live loads read far too fast.
// https://github.com/GoogleChrome/lighthouse/blob/main/docs/throttling.md
export const SLOW_4G = {
  offline: false,
  latency: 562.5,
  downloadThroughput: (1474.56 * 1024) / 8,
  uploadThroughput: (675 * 1024) / 8,
};
export const sleep = ms => new Promise(ok => setTimeout(ok, ms));

// Resolves at the load event, or after 15 s for a page that never finishes loading.
export const LOADED = `new Promise(ok => { if (document.readyState === "complete") ok(); addEventListener("load", () => ok()); setTimeout(ok, 15000); })`;

// Installed before the page's scripts. Long tasks and FCP are kept for LAB_READ's TBT.
// Shifts without recent input are kept as [time, score, elements moved] for clsOf and shiftersOf. Sources (up to five)
// and the LCP element are named at once, as an element may be gone by the end of the load; the last LCP entry is the
// page's LCP.
// https://web.dev/articles/debug-layout-shifts#layoutshiftattribution
// https://w3c.github.io/largest-contentful-paint/
export const OBSERVE = `window.__seoLab = { lcp: 0, lcpNode: null, shifts: [], tbt: 0, fcp: 0, tasks: [] }; try {
  const own = e => e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + [...e.classList].slice(0, 2).map(c => "." + c).join("");
  const label = n => { const e = n && (n.nodeType === 1 ? n : n.parentElement); return e ? ((e.id || e.classList.length || !e.parentElement ? "" : own(e.parentElement) + " > ") + own(e)).slice(0, 100) : null; };
  const preloadHigh = url => [...document.querySelectorAll('link[rel~="preload" i][as="image" i][fetchpriority="high" i]')].some(l => [l.href, ...(l.imageSrcset || "").split(",").map(c => c.trim().split(/\\s+/)[0]).filter(Boolean).map(c => new URL(c, document.baseURI).href)].includes(url));
  new PerformanceObserver(l => { for (const e of l.getEntries()) { const el = e.element; __seoLab.lcp = e.startTime; __seoLab.lcpNode = { label: label(el), url: e.url, tag: el ? el.tagName.toLowerCase() : null, loading: el ? el.getAttribute("loading") : null, fetchpriority: el ? el.getAttribute("fetchpriority") : null, preloadHigh: !!e.url && preloadHigh(e.url) }; } }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) __seoLab.shifts.push([e.startTime, e.value, (e.sources || []).map(s => label(s.node)).filter(Boolean)]); }).observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.name === "first-contentful-paint") __seoLab.fcp = e.startTime; }).observe({ type: "paint", buffered: true });
  new PerformanceObserver(l => { for (const e of l.getEntries()) __seoLab.tasks.push([e.startTime, e.duration]); }).observe({ type: "longtask", buffered: true });
} catch {}`;

// Waits up to 2 s for the LCP entry: a throttled, busy CPU can deliver it after the page settles. TBT is each long
// task's part after FCP beyond 50 ms (web.dev/articles/tbt), up to the quiet window visit() waited for.
export const LAB_READ = `new Promise(ok => { const t0 = performance.now(); (function wait() { if (__seoLab.lcp || performance.now() - t0 > 2000) ok(Object.assign(__seoLab, { tbt: __seoLab.tasks.reduce((n, [s, d]) => n + Math.max(0, s + d - Math.max(s, __seoLab.fcp) - 50), 0) })); else setTimeout(wait, 50); })(); })`;

// Lighthouse counts TBT up to TTI: the start of the first 5 s with no long task and at most two GET requests in flight
// (web.dev/articles/tti). The lab load waits for that window, 20 s at most, and stops 5 s before its deadline.
export const QUIET_MS = 5000;
const QUIET_CAP_MS = 20000;
async function quietWindow(page, inflight, until) {
  let tasks = -1,
    busy = Date.now();
  while (Date.now() < until && Date.now() - busy < QUIET_MS) {
    const n = await evaluate(page, "window.__seoLab ? __seoLab.tasks.length : 0").catch(() => tasks);
    if (n !== tasks || inflight.size > 2) busy = Date.now();
    tasks = n;
    await sleep(250);
  }
}

export async function evaluate(page, expression) {
  const r = await page.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails)
    throw new Error(r.exceptionDetails.exception?.description?.split("\n")[0] || r.exceptionDetails.text);
  return r.result.value;
}

// A new frame of its own process waits for us to switch its network events on, then runs.
const AUTO = { autoAttach: true, waitForDebuggerOnStart: true, flatten: true };
/** Counts each request's host in hosts, for the page and for every frame in it, nested ones and those in a process of
 * their own (a booking or payment widget) included. The browser-wide address guard covers them all. */
function countHosts(page, hosts) {
  const note = p => {
    const u = URL.canParse(p.request?.url) ? new URL(p.request.url) : null;
    if (u && /^https?:$/.test(u.protocol)) hosts.set(u.hostname, (hosts.get(u.hostname) || 0) + 1);
  };
  const follow = s => {
    s.on("Network.requestWillBeSent", note);
    s.on("Target.attachedToTarget", async ({ sessionId, targetInfo }) => {
      const f = page.frame(sessionId);
      if (targetInfo?.type === "iframe") {
        follow(f);
        await f.send("Network.enable").catch(() => {});
        await f.send("Target.setAutoAttach", AUTO).catch(() => {});
      }
      await f.send("Runtime.runIfWaitingForDebugger").catch(() => {});
    });
  };
  follow(page);
}

// A fresh tab per load, so emulation and throttling never leak into the next. After the load event the page settles
// until Chrome's networkIdle (500 ms of quiet) or settleMs, whichever comes first.
export async function visit(
  chrome,
  url,
  { device, userAgent, lab = false, settleMs, deadline, checkAddress, hosts = null },
  read,
) {
  const page = await chrome.newPage();
  page.on("Page.javascriptDialogOpening", () =>
    page.send("Page.handleJavaScriptDialog", { accept: true }).catch(() => {}),
  ); // alert() would stall the page
  // Chrome sends the events again for the blank tab when they're switched on, so only this load's (its loaderId) count.
  const idle = new Set(),
    inflight = new Set();
  let quiet = () => {};
  if (lab) {
    page.on("Network.requestWillBeSent", p => p.request?.method === "GET" && inflight.add(p.requestId));
    for (const done of ["Network.loadingFinished", "Network.loadingFailed"])
      page.on(done, p => inflight.delete(p.requestId));
  }
  if (hosts) countHosts(page, hosts);
  page.on("Page.lifecycleEvent", p => {
    if (p.name === "networkIdle") {
      idle.add(p.loaderId);
      quiet();
    }
  });
  const load = async () => {
    await guardTab(page, checkAddress);
    await page.send("Page.enable");
    await page.send("Page.setLifecycleEventsEnabled", { enabled: true });
    await page.send("Page.bringToFront"); // a background tab gets no animation frames
    await page.send("Emulation.setDeviceMetricsOverride", device);
    await page.send("Emulation.setUserAgentOverride", { userAgent });
    if (device.mobile) await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    if (hosts) {
      await page.send("Network.enable");
      await page.send("Target.setAutoAttach", AUTO);
    }
    if (lab) {
      await page.send("Network.enable");
      await page.send("Network.setCacheDisabled", { cacheDisabled: true }); // the earlier loads filled the shared cache
      await page.send("Network.emulateNetworkConditions", SLOW_4G);
      await page.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      await page.send("Page.addScriptToEvaluateOnNewDocument", { source: OBSERVE });
    }
    const nav = await page.send("Page.navigate", { url });
    if (nav.errorText) throw new Error(nav.errorText);
    await evaluate(page, LOADED).catch(() => sleep(1000)); // a script redirect replaces the document mid-wait
    await new Promise(ok => {
      const t = setTimeout(ok, settleMs);
      quiet = () => {
        if (idle.has(nav.loaderId)) {
          clearTimeout(t);
          ok(undefined);
        }
      };
      quiet();
    });
    if (lab) await quietWindow(page, inflight, Math.min(Date.now() + QUIET_CAP_MS, deadline - 5000));
    return await read(page);
  };
  let timer;
  const late = new Promise((_, fail) => {
    timer = setTimeout(
      fail,
      Math.max(0, deadline - Date.now()),
      new Error("the page was still busy when its time ran out"),
    );
  });
  try {
    return await Promise.race([load(), late]);
  } finally {
    clearTimeout(timer);
    await page.close().catch(() => {});
  }
}
