// Visit steps for the owner's Admin > Visits page: how far visits get (saw homes, opened a home, asked for a
// tour...), what got in the way, and the screen each visit ended on. Anonymous: no account, name, cookie,
// IP address, typed text or listing is sent, only names from js/visits.js. What this tab already reported
// is kept in sessionStorage (this tab only, gone when it closes) so a step is counted once per visit.
//
// A visit ends when the page is hidden (closed, another app or tab) and not shown again within 30
// minutes. Where it ended is sent when the page is hidden; if the visitor comes back, it is replaced
// the next time the page is hidden, so only the real end stays counted.
import { STEPS, SIGNALS, SCREENS, WHY, TIMED_SCREENS, loadBucket, sourceOf, adSourceOf, trackingOnly } from "./visits.js";

const KEY = "toured.visit", AD_KEY = "toured.ad", AD_DAYS = 30, GAP = 30 * 60e3, SLOW_MS = 5000;
let st = null, ctx = () => ({}), off = false;
const device = () => (matchMedia("(max-width: 860px)").matches ? "phone" : "computer");
const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(st)); } catch { /* private mode */ } };
// steps / signals: not sent yet; sent: already counted. exit / loadSent: what the server has for this visit.
// details: for a problem, what it was ({ slow: "7 s, first visit" }), sent with it.
const fresh = (source, loadDone = false) => {
  const entry = where().screen;
  return { hiddenAt: 0, steps: ["arrive"], signals: [], details: {}, sent: [], exit: null, load: null,
    loadDone: loadDone || !!window.__SEO_LISTING__ || !TIMED_SCREENS.includes(entry), // (/homes/ pages arrive with the home on them)
    awayWhileLoading: false, loadSent: null, source, entry, entrySent: false };
};

function optedOut() {
  // The site owner's own visits, browsers that ask not to be tracked (Global Privacy Control), preview copies
  // of the site and automated browsers aren't counted. (Tests set toured.statsTest to check the counting
  // itself: only ever against a local test server, never itoured.com or the preview, which share real data.)
  if (navigator.globalPrivacyControl === true) return true;
  try {
    if (localStorage.getItem("toured.noStats") === "1") return true;
    if (localStorage.getItem("toured.statsTest") === "1") return false;
  } catch { /* private mode */ }
  return !!(off || navigator.webdriver || /--[\w-]+\.netlify\.app$/.test(location.hostname));
}

/** Starts counting this visit, once the first screen is showing. `context()` says what's on screen:
 * { screen, why } (keys of SCREENS / WHY). */
export function startJourney(context) {
  if (typeof context === "function") ctx = context;
  if (st) return;
  if (optedOut()) { off = true; return; }
  try { st = JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch { st = null; }
  // An ad click: its kind ("Reddit ad") goes with the visit's counts, never its click ID.
  const ad = adSourceOf(location.search), tags = trackingOnly(location.search);
  if (ad) {
    if (st && st.click !== tags) st = null; // a different ad link in the same tab is a new visit
    try { if (localStorage.getItem("toured.noAds") !== "1") localStorage.setItem(AD_KEY, JSON.stringify({ source: ad, tags, at: Date.now() })); } catch { /* private mode */ }
  }
  // A new visit, or a reload / another page in the same one (whose first homes were already timed).
  if (!st || !st.hiddenAt || Date.now() - st.hiddenAt > GAP) st = { ...fresh(ad || (st ? "tab" : sourceOf(document.referrer, location.hostname, standalone()))), ...(ad ? { click: tags } : {}) };
  else st.loadDone = true;
  save();
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); else back(); });
  addEventListener("pagehide", flush);
}

let listener = null;
/** `fn(name)` is told each step as it's counted: once per visit, never for visits that aren't counted (the ad tags). */
export function onStep(fn) { listener = fn; }
/** The steps this visit has already reached. */
export const stepsSoFar = () => (off || !st ? [] : [...st.sent.filter((s) => s in STEPS), ...st.steps]);
/** The ad this visitor clicked in the last 30 days: { source, tags: "gclid=...", at }, or null (also when not counted). */
export function adClick() {
  if (off || !st) return null;
  try {
    if (localStorage.getItem("toured.noAds") === "1") return null; // turned off on the privacy page
    const a = JSON.parse(localStorage.getItem(AD_KEY) || "null");
    return a && Date.now() - a.at < AD_DAYS * 864e5 ? a : null;
  } catch { return null; }
}
/** An address with the ad parameters this visit started with, if it has lost them (for the agent's copy of a request). */
export function pageWithAd(href) {
  if (off || !st?.click || trackingOnly(new URL(href).search)) return href;
  const u = new URL(href);
  return `${u.origin}${u.pathname}${u.search}${u.search ? "&" : "?"}${st.click}${u.hash}`;
}
/** Counts a step (a key of STEPS) once per visit. */
export function step(name) {
  if (off || !st || !(name in STEPS) || st.sent.includes(name) || st.steps.includes(name)) return;
  st.steps.push(name); save();
  try { listener?.(name); } catch { /* never let counting break the page */ }
}
/** Counts something that got in the way (a key of SIGNALS) once per visit. `detail`: what it was, never typed text. */
export function signal(name, detail = "") {
  if (off || !st || !(name in SIGNALS) || st.sent.includes("!" + name) || st.signals.includes(name)) return;
  st.signals.push(name);
  if (detail) (st.details ||= {})[name] = String(detail).slice(0, 160);
  save();
}
// "7 s, first visit, 3g connection" (the connection only where the browser says it's slow).
function slowDetail(ms) {
  let back = false;
  try { back = !!localStorage.getItem("itoured.feedAt"); } catch { /* private mode */ }
  const net = navigator.connection?.effectiveType;
  return `${Math.min(60, Math.round(ms / 1000))} s, ${back ? "return visit" : "first visit"}${net && net !== "4g" ? `, ${net} connection` : ""}`;
}
/** The first homes are on screen (results, "no homes match", or a home page): how long that took since the page started opening. */
export function homesShown() {
  if (off || !st || st.loadDone) return;
  st.loadDone = true;
  const ms = performance.now();
  if (!st.awayWhileLoading) { st.load = loadBucket(ms); if (ms > SLOW_MS) signal("slow", slowDetail(ms)); }
  save();
}
/** The visitor is the site owner: stop counting, on this device for good. */
export function optOut() {
  off = true;
  try { localStorage.setItem("toured.noStats", "1"); localStorage.removeItem(AD_KEY); sessionStorage.removeItem(KEY); } catch { /* private mode */ }
}

function where() {
  let c = {};
  try { c = ctx() || {}; } catch { /* never let counting break the page */ }
  return { screen: c.screen in SCREENS ? c.screen : "other", why: c.why in WHY ? c.why : "none" };
}

/** The page is being hidden or closed: sends what's new since the last time. */
function flush() {
  if (off || !st) return;
  if (window.__touredErrors) signal("error", window.__touredErrorMsg); // counted by js/errlog.js
  const now = where(), ev = { kind: "journey", device: device(), source: st.source };
  if (st.steps.length) ev.steps = st.steps;
  if (st.signals.length) { ev.signals = st.signals; if (Object.keys(st.details || {}).length) ev.details = st.details; }
  if (!st.entrySent) { st.entrySent = true; ev.entry = st.entry; }
  // Load time: "left before homes showed" while they're still loading; nothing if the visitor was away meanwhile.
  if (!st.loadDone) st.awayWhileLoading = true;
  const load = st.loadDone ? st.load : "quit";
  if (load !== st.loadSent) { if (load) ev.load = load; if (st.loadSent) ev.undoLoad = st.loadSent; st.loadSent = load; }
  const exit = `${now.screen}|${now.why}`;
  if (exit !== st.exit) {
    ev.exit = now;
    if (st.exit) { const [screen, why] = st.exit.split("|"); ev.undo = { screen, why }; }
    st.exit = exit;
  }
  st.hiddenAt = Date.now();
  if (Object.keys(ev).length > 3) {
    st.sent.push(...st.steps, ...st.signals.map((s) => "!" + s));
    st.steps = []; st.signals = []; st.details = {};
    try {
      fetch("/api/insights", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ev), keepalive: true }).catch(() => {});
    } catch { /* ignore */ }
  }
  save();
}

/** Shown again: the same visit within 30 minutes (its end is replaced on the next hide), a new one after. */
function back() {
  if (off || !st || !st.hiddenAt) return;
  if (Date.now() - st.hiddenAt > GAP) { st = fresh("tab", true); save(); }
}
