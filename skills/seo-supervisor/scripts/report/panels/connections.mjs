// @ts-check
// Panels from connected services: their reports, the change check, and the searches that started or stopped.
import { fmtDate, num, obj, plural, isCount, isText } from "../format.mjs";
import { byPath, isoDates } from "../traffic.mjs";
import { periodOf } from "../sources.mjs";

export function connectionPanels({ raw }) {
  const bing = obj(raw.bing),
    matomo = obj(raw.matomo),
    posthog = obj(raw.posthog);
  // Third-party text (registrars, video titles, referrers, paths) is escaped by the callers.
  const connLines = () => {
    const n = x => Number(x) || 0,
      fin = Number.isFinite,
      arr = x => (Array.isArray(x) ? x.filter(obj) : []),
      isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s);
    const top = (map, k, max = 10, label = s => s) =>
      Object.entries(obj(map) || {})
        .map(([name, v]) => /** @type {[string, number]} */ ([name, n(v?.[k])]))
        .filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, max)
        .map(([name, v]) => `${label(name)} ${num(v)}`)
        .join(" · ");
    const when = x => (isoDates(x) ? ` (${isoDates(x)})` : "");
    const ages = arr(raw.domainAge).filter(d => typeof d.domain === "string" && isDay(d.registered));
    const moz = arr(raw.moz).filter(m => typeof m.domain === "string" && fin(m.domainAuthority));
    const yt = obj(raw.youtube),
      ch = obj(yt?.channel),
      st = obj(raw.siteTotals),
      ad = obj(raw.analyticsDetail),
      ai = obj(ad?.aiAssistant),
      aiOut = obj(ad?.aiOutsideChannel);
    const inChannels = c => {
      const l = Object.entries(obj(c) || {}).filter(([, v]) => n(v) > 0);
      return l.length === 1
        ? ` in ${l[0][0]}`
        : l.length
          ? ` in ${l.map(([k, v]) => `${k} ${num(n(v))}`).join(", ")}`
          : "";
    };
    const sister = obj(bing?.sister),
      others = Array.isArray(sister?.onlySister) ? sister.onlySister.filter(h => typeof h === "string" && h) : [];
    const sisterHost = (() => {
      try {
        return new URL(sister.site).hostname;
      } catch {
        return "";
      }
    })();
    const report = (x, k, what, on) => {
      const r = obj(x),
        pages = Object.keys(obj(r?.pages) || {}).length;
      return (
        r &&
        n(r[k]) > 0 &&
        `${what}: ${plural(n(r[k]), k.slice(0, -1))}${isCount(r.clicks) ? ` and ${plural(r.clicks, "click")}` : ""} ${on} ${plural(pages, "page")}${pages ? ` (top: ${top(r.pages, k, 3)})` : ""}`
      );
    };
    return [
      ages.length &&
        `Domain age (RDAP): ${ages.map(d => `${d.domain} registered ${d.registered}${typeof d.registrar === "string" && d.registrar ? ` (${d.registrar})` : ""}`).join(" · ")}`,
      moz.length &&
        `Moz: ${moz.map(m => [`${m.domain} Domain Authority ${m.domainAuthority}`, fin(m.spamScore) && `Spam Score ${m.spamScore}`, fin(m.linkingDomains) && plural(m.linkingDomains, "linking domain")].filter(Boolean).join(", ")).join(" · ")}`,
      ch &&
        typeof ch.title === "string" &&
        `YouTube channel ${ch.title}: ${[fin(ch.subscribers) && plural(ch.subscribers, "subscriber"), fin(ch.videos) && plural(ch.videos, "video"), fin(ch.views) && plural(ch.views, "view")].filter(Boolean).join(" · ")}`,
      ...arr(yt?.topics)
        .filter(t => typeof t.topic === "string" && arr(t.videos).length)
        .map(t => {
          const v = arr(t.videos);
          return `Top YouTube videos for “${t.topic}”: ${ch ? `${v.filter(x => x.own === true).length} of ${v.length} from your channel · ` : ""}first: ${v[0].title}${v[0].channel ? ` (${v[0].channel})` : ""}`;
        }),
      st &&
        n(st.clicks) > 0 &&
        `Search Console totals for the whole property: ${plural(n(st.clicks), "click")} · ${plural(n(st.impressions), "impression")}. ${st.complete === false ? `The queries listed cover ${Math.round((100 * n(st.queryClicks)) / n(st.clicks))}% of the clicks; Google doesn't list rare queries.` : st.complete ? "The queries listed cover every click." : ""}`.trim(),
      ad &&
        n(ad.sessions) > 0 &&
        `Google Analytics organic: ${plural(n(ad.sessions), "session")}${n(ad.users) ? ` from ${plural(n(ad.users), "user")}` : ""}${top(ad.byDevice, "sessions") ? ` · ${top(ad.byDevice, "sessions")}` : ""}${periodOf(raw, "analyticsDetail") ? ` (${String(periodOf(raw, "analyticsDetail")).toLowerCase()})` : ""}`,
      ad &&
        top(ad.byCountry, "sessions") &&
        `Google Analytics organic sessions by country: ${top(ad.byCountry, "sessions")}`,
      Array.isArray(raw.keyEventNames) &&
        !raw.keyEventNames.length &&
        "Google Analytics: this property marks no key events, so pages can't be put in order by the sales, sign-ups or calls they bring. Mark them under Admin → Data display → Events; they count from the day they're marked.",
      ai &&
        n(ai.sessions) > 0 &&
        `Google Analytics AI Assistant channel: ${plural(n(ai.sessions), "session")}${top(ai.bySource, "sessions") ? ` (${top(ai.bySource, "sessions")})` : ""}`,
      aiOut &&
        n(aiOut.sessions) > 0 &&
        `Google Analytics, AI assistants it files in other channels (by SEO Supervisor's own list of their addresses): ${plural(n(aiOut.sessions), "session")} (${Object.entries(
          obj(aiOut.bySource) || {},
        )
          .filter(([, v]) => n(v?.sessions) > 0)
          .slice(0, 10)
          .map(([k, v]) => `${k} ${num(n(v.sessions))}${inChannels(v.channels)}`)
          .join(" · ")}). GA4's AI Assistant channel leaves them out.`,
      top(matomo?.byChannel, "visits") && `Matomo visits by channel: ${top(matomo.byChannel, "visits")}${when(matomo)}`,
      top(matomo?.byEngine, "visits") &&
        `Matomo search visits by search engine: ${top(matomo.byEngine, "visits")}${when(matomo)}`,
      top(posthog?.byReferrer, "visits") &&
        `PostHog visits by referrer: ${top(posthog.byReferrer, "visits", 10, k => (k === "$direct" ? "direct" : k))}${when(posthog)}`,
      posthog?.referrersCaptured === false &&
        "PostHog: no visit in this period has a referrer, so it can't tell visits from search apart. Its zero visits from search may be wrong.",
      report(raw.aiReports?.google, "impressions", "Google AI Overviews and AI Mode", "on"),
      report(raw.aiReports?.bing, "citations", "Bing AI answers", "of"),
      others.length &&
        sisterHost &&
        `Bing: ${plural(others.length, "site")} ${others.length === 1 ? "links" : "link"} to ${sisterHost} but not to this site: ${others.slice(0, 10).join(", ")}${others.length > 10 ? ` and ${others.length - 10} more` : ""}`,
    ].filter(Boolean);
  };
  const connections = () => {
    const l = connLines();
    return (
      l.length && {
        cls: "conn",
        title: "From your connections",
        count: num(l.length),
        blocks: l.map(t => ({ quiet: t })),
      }
    );
  };

  // changeCheck, from change-check.mjs: one clicks line, never offered as a cause. Numbers are validated; the callers
  // escape text.
  const changeLine = () => {
    const c = obj(raw.changeCheck),
      m = obj(c?.clicks),
      g = obj(c?.groups),
      int = Number.isInteger;
    const ranged = m && [m.percent, m.low, m.high].every(int);
    if (
      !c ||
      !/^\d{4}-\d{2}-\d{2}$/.test(c.changeDate) ||
      !["likely up", "likely down", "inconclusive"].includes(m?.verdict) ||
      (!ranged && m.verdict !== "inconclusive")
    )
      return "";
    const signed = p => `${p > 0 ? "+" : p < 0 ? "−" : ""}${num(Math.abs(p))}%`,
      changed = obj(g?.changed)?.pages,
      control = obj(g?.control)?.pages;
    const when = fmtDate(c.changeDate);
    const what = ranged
      ? `${m.verdict}, about ${signed(m.percent)} compared with ${isCount(control) ? plural(control, "similar unchanged page") : "similar unchanged pages"} (likely range ${signed(m.low)} to ${signed(m.high)}${m.verdict === "inconclusive" ? ", which includes no change" : ""})`
      : `inconclusive${isText(m.reason) ? `, ${m.reason}` : ""}`;
    const gap = isCount(c.gap) && c.gap > 0 ? `, leaving out the ${plural(c.gap, "day")} after it` : "",
      search = isText(c.query) ? ` for the search “${c.query}”` : "";
    return `Change check, ${isCount(changed) ? plural(changed, "page") : "the pages"} changed on ${when}${isCount(c.days) ? `, ${c.days} days before and after` : ""}${gap}: Google Search clicks${search} ${what}. This shows what happened to the numbers, not why. Information only.`;
  };
  const changeCheck = () => {
    const l = changeLine();
    return l && { title: "Change check", blocks: [{ quiet: l }] };
  };
  // newQueries: searches with no row in the previous period, the first 10 as given (most impressions first). Search
  // text is third-party, escaped where shown.
  const newSearchLine = () => {
    const q = (Array.isArray(raw.newQueries) ? raw.newQueries : [])
      .filter(x => obj(x) && typeof x.query === "string" && x.query && Number.isFinite(x.impressions))
      .slice(0, 10);
    return q.length
      ? `New searches this period, with no impressions in the period before: ${q.map(x => `${x.query} (${num(x.impressions)} impressions)`).join(" · ")}. Google hides searches very few people make, so a few of these may have shown the site before. Information only.`
      : "";
  };
  const newSearches = () => {
    const l = newSearchLine();
    return l && { title: "New searches", blocks: [{ quiet: l }] };
  };
  // keys/bing.mjs's crawlStats and daily (by day, oldest first), feeds and urlInfo. Sitemap status is Bing's own word.
  const bingView = () => {
    const day = d => /^\d{4}-\d{2}-\d{2}$/.test(d),
      list = x => (Array.isArray(x) ? x.filter(obj) : []),
      stats = list(bing?.crawlStats).filter(r => day(r.date) && isCount(r.inIndex)),
      feeds = list(bing?.feeds).filter(f => isText(f.url)),
      pages = list(bing?.urlInfo).filter(u => isText(u.url)),
      daily = list(bing?.daily).filter(r => day(r.date) && isCount(r.clicks) && isCount(r.impressions));
    if (!stats.length && !daily.length && !feeds.length && !pages.length) return null;
    const [a, z] = [stats[0], stats.at(-1)],
      when = d => (day(d) ? fmtDate(d) : "");
    const change = a?.inIndex > 0 ? Math.round((100 * (z.inIndex - a.inIndex)) / a.inIndex) : null;
    const dailyLine = () => {
      const first = daily[0].date,
        last = daily.at(-1).date,
        back = n => new Date(Date.parse(last) - n * 864e5).toISOString().slice(0, 10),
        sum = (k, from = first, to = last) =>
          daily.filter(r => r.date >= from && r.date <= to).reduce((s, r) => s + r[k], 0);
      const now = sum("clicks", back(27)),
        was = sum("clicks", back(55), back(28)),
        p = was > 0 ? Math.round((100 * (now - was)) / was) : null;
      const trend =
        first <= back(55)
          ? ` Last 28 days: ${plural(now, "click")}, against ${num(was)} in the 28 days before${p != null ? ` (${p >= 0 ? "+" : "−"}${Math.abs(p)}%)` : ""}.`
          : "";
      return `Bing clicks and impressions from ${fmtDate(first)} to ${fmtDate(last)}, across every Bing vertical (web, chat, news, images, videos and the knowledge panel): ${plural(sum("clicks"), "click")} · ${plural(sum("impressions"), "impression")}.${trend} As it counts every vertical, it may not match Bing's page list.`;
    };
    return {
      tab: "search-ai",
      cls: "bingview",
      title: "Bing's own view",
      blocks: [
        { p: "From Bing Webmaster Tools. Information only: none of this changes the score." },
        stats.length && {
          p: `Pages in Bing's index: ${
            stats.length > 1
              ? `${num(a.inIndex)} on ${fmtDate(a.date)} → ${num(z.inIndex)} on ${fmtDate(z.date)}${change != null ? ` (${change >= 0 ? "+" : "−"}${Math.abs(change)}%)` : ""}`
              : `${num(z.inIndex)} on ${fmtDate(z.date)}`
          }. On ${fmtDate(z.date)} Bing crawled ${plural(isCount(z.crawled) ? z.crawled : 0, "page")}: ${plural(isCount(z.errors) ? z.errors : 0, "crawl error")}, ${num(isCount(z.blocked) ? z.blocked : 0)} blocked by robots.txt.`,
        },
        daily.length && { p: dailyLine() },
        feeds.length && {
          head: ["Sitemap", "Status", "URLs", "Last read by Bing"],
          align: ["---", "---", "---:", "---"],
          rows: feeds.map(f => [
            { code: f.url },
            isText(f.status) ? f.status : "",
            isCount(f.urls) ? num(f.urls) : "",
            when(f.lastCrawled),
          ]),
        },
        pages.length && {
          head: ["Page", "Last crawled", "HTTP status", "First found"],
          align: ["---", "---", "---:", "---"],
          rows: pages.map(u => [
            { code: u.url },
            when(u.lastCrawled) || "not crawled yet",
            isCount(u.httpStatus) ? String(u.httpStatus) : "",
            when(u.discovered),
          ]),
        },
      ],
    };
  };
  // Strong on one engine, absent on the other. Totals aren't compared: the engines count differently.
  const GAP_CLICKS = 10; // local cut-off
  const engineGaps = () => {
    const google = obj(raw.traffic) || {},
      b = obj(bing?.traffic) || {};
    const clicks = t => (Number.isFinite(t?.clicks) ? t.clicks : 0);
    // Matched ignoring case and spacing.
    const searchesOf = list =>
      new Map(
        (Array.isArray(list) ? list : [])
          .filter(q => obj(q) && isText(q.query))
          .map(q => [q.query.trim().toLowerCase().replace(/\s+/g, " "), q]),
      );
    const gq = searchesOf(raw.queries),
      bq = searchesOf(bing?.queries);
    const strongSearches = (mine, theirs, name) =>
      [...mine]
        .filter(([k, q]) => clicks(q) >= GAP_CLICKS && !theirs.has(k))
        .sort((x, y) => clicks(y[1]) - clicks(x[1]))
        .slice(0, 10)
        .map(([, q]) => [
          q.query,
          `${plural(clicks(q), "click")} · ${plural(Number(q.impressions) || 0, "impression")} on ${name}`,
        ]);
    const strong = (mine, theirs, name) =>
      Object.entries(mine)
        .filter(([p, t]) => clicks(t) >= GAP_CLICKS && !byPath(theirs, p))
        .sort((x, y) => clicks(y[1]) - clicks(x[1]))
        .slice(0, 10)
        .map(([p, t]) => [
          { code: p },
          `${plural(clicks(t), "click")} · ${plural(Number(t.impressions) || 0, "impression")} on ${name}`,
        ]);
    const pages = Object.keys(google).length > 0 && Object.keys(b).length > 0,
      searches = gq.size > 0 && bq.size > 0;
    const onGoogle = pages ? strong(google, b, "Google") : [],
      onBing = pages ? strong(b, google, "Bing") : [],
      searchedGoogle = searches ? strongSearches(gq, bq, "Google") : [],
      searchedBing = searches ? strongSearches(bq, gq, "Bing") : [];
    if (!onGoogle.length && !onBing.length && !searchedGoogle.length && !searchedBing.length) return null;
    const gWhen = isText(raw.trafficPeriod) ? ` (${raw.trafficPeriod.toLowerCase()})` : "",
      bWhen = isoDates(bing) ? ` (${isoDates(bing)})` : "";
    return {
      tab: "search-ai",
      cls: "enginegaps",
      title: "Google vs Bing",
      count: num(onGoogle.length + onBing.length + searchedGoogle.length + searchedBing.length),
      blocks: [
        {
          p: `Pages and searches with ${GAP_CLICKS} or more clicks on one engine (our own line) that the other engine's list doesn't have: Search Console${gWhen}, Bing Webmaster Tools${bWhen}. A page one engine sends people to and the other doesn't show is worth a look in the other's own tool; a search missing from the other's list may only be too rare there to make its top searches. Bing's results also feed ChatGPT search and Copilot. The totals aren't compared, as the engines count differently. Information only.`,
        },
        onGoogle.length && {
          sub: `Shown on Google, not on Bing (${onGoogle.length})`,
          heading: "Shown on Google, not on Bing",
          blocks: [{ rows: onGoogle }],
        },
        onBing.length && {
          sub: `Shown on Bing, not on Google (${onBing.length})`,
          heading: "Shown on Bing, not on Google",
          blocks: [{ rows: onBing }],
        },
        searchedGoogle.length && {
          sub: `Searches on Google, not on Bing (${searchedGoogle.length})`,
          heading: "Searches on Google, not on Bing",
          blocks: [{ rows: searchedGoogle }],
        },
        searchedBing.length && {
          sub: `Searches on Bing, not on Google (${searchedBing.length})`,
          heading: "Searches on Bing, not on Google",
          blocks: [{ rows: searchedBing }],
        },
      ],
    };
  };
  // google.mjs's missingVisits: pages with Search Console clicks that GA4 has no organic landing for.
  const analyticsGaps = () => {
    const m = obj(raw.missingVisits),
      pages = (Array.isArray(m?.pages) ? m.pages : []).filter(p => obj(p) && isText(p.path) && isCount(p.clicks));
    if (!pages.length || !isCount(m.minClicks) || !isCount(m.count)) return null;
    const when = periodOf(raw, "missingVisits");
    return {
      tab: "search-ai",
      cls: "gagaps",
      title: "Search clicks with no Analytics visits",
      blocks: [
        {
          p: `${plural(m.count, "page")} with ${m.minClicks} or more Google Search clicks (our own line) had no organic visits landing on them in Google Analytics${isText(when) ? ` (${when.toLowerCase()})` : ""}. The Analytics tag may be missing there. Visitors who turn down cookies, and Search Console counting clicks under Google's canonical URL while Analytics counts the address visited, also leave gaps, so check the tag on each page first. Information only.`,
        },
        { rows: pages.slice(0, 10).map(p => [{ code: p.path }, plural(p.clicks, "click")]) },
      ],
    };
  };
  // lostQueries: the period before's searches with no row in this one, the first 10 as given (most clicks first).
  const lostSearchLine = () => {
    const q = (Array.isArray(raw.lostQueries) ? raw.lostQueries : [])
      .filter(x => obj(x) && typeof x.query === "string" && x.query && [x.clicks, x.impressions].every(Number.isFinite))
      .slice(0, 10);
    return q.length
      ? `Searches that showed the site in the period before and have no impressions this period: ${q.map(x => `${x.query} (${plural(x.clicks, "click")}, ${plural(x.impressions, "impression")})`).join(" · ")}. Google hides searches very few people make, so a few of these may still show the site now and then. Information only.`
      : "";
  };
  const lostSearches = () => {
    const l = lostSearchLine();
    return l && { title: "Searches that stopped", blocks: [{ quiet: l }] };
  };
  return { connections, changeCheck, newSearches, lostSearches, bingView, engineGaps, analyticsGaps };
}
