// Site errors: script errors that visitors' browsers hit on itoured.com, for the owner's "Site health" admin
// tab. One small document per day (errors/YYYY-MM-DD) with each distinct error counted: the message, where in
// the code, which kind of page, which browser family. Nothing identifies a person: no IP address, account,
// address typed or full page link is stored; digits runs and email-like text in messages are masked.
// Automated browsers (the daily site check, search engines) aren't counted. Counts are approximate.

import { createHash } from "node:crypto";
import { getJSON, setJSON } from "./store.mjs";

const KEEP_DAYS = 14;
const MAX_ERRORS = 150;          // distinct errors per day
const DAILY_LIMIT = 3000;        // reports per day, all visitors
const PER_VISITOR = 15;          // reports per visitor per day
const AUTOMATED = /bot|crawl|spider|slurp|preview|headless|lighthouse|curl|wget|python|scrap|itoured-site-check/i;
const PAGES = ["search", "listing", "saved", "tours", "reviews", "lookup", "admin", "map", "other", "page"];
const day = (d = new Date()) => d.toISOString().slice(0, 10);

/** Message without anything personal: emails, phone-like or long numbers, links' query strings. */
export function cleanMessage(s) {
  return String(s ?? "").replace(/\s+/g, " ").trim()
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]")
    .replace(/(https?:\/\/[^\s?#]+)[?#]\S*/g, "$1")
    .replace(/\d{5,}/g, "#")
    .slice(0, 200);
}
/** "Chrome (phone)", "Safari (computer)"… from the user agent; nothing more specific is kept. */
export function browserFamily(ua) {
  const u = String(ua || "");
  const name = /Edg\//.test(u) ? "Edge" : /SamsungBrowser/.test(u) ? "Samsung Internet" : /Firefox|FxiOS/.test(u) ? "Firefox"
    : /CriOS|Chrome\//.test(u) ? "Chrome" : /Safari\//.test(u) ? "Safari" : "Other";
  return `${name} (${/Mobi|iPhone|Android/.test(u) ? "phone" : /iPad|Tablet/.test(u) ? "tablet" : "computer"})`;
}

async function underLimit(visitor) {
  const key = `errors/usage-${day()}`;
  const u = (await getJSON(key).catch(() => null)) || { total: 0, by: {} };
  const id = createHash("sha256").update(String(visitor || "unknown")).digest("hex").slice(0, 12);
  if (u.total >= DAILY_LIMIT || (u.by[id] || 0) >= PER_VISITOR) return false;
  u.total += 1; u.by[id] = (u.by[id] || 0) + 1;
  await setJSON(key, u).catch(() => {});
  return true;
}

/** Records one report from a browser ({ kind, msg, src, line, page, lang }); every field is checked here. */
export async function recordError(ev, { userAgent = "", visitor = "" } = {}) {
  if (!ev || typeof ev !== "object" || AUTOMATED.test(userAgent)) return false;
  const msg = cleanMessage(ev.msg);
  if (msg.length < 3) return false;
  const src = String(ev.src || "").replace(/^https?:\/\/[^/]+/, "").split(/[?#]/)[0].replace(/[^\w./-]/g, "").slice(0, 80);
  const line = Math.max(0, Math.min(1e6, Math.round(Number(ev.line) || 0)));
  const kind = ev.kind === "promise" ? "promise" : "error";
  const page = PAGES.includes(ev.page) ? ev.page : "other";
  const lang = ev.lang === "es" ? "es" : "en";
  if (!(await underLimit(visitor))) return false;
  const key = `errors/${day()}`;
  const d = (await getJSON(key).catch(() => null)) || { total: 0, items: {} };
  const id = createHash("sha256").update(`${kind}|${msg}|${src}|${line}`).digest("hex").slice(0, 16);
  if (!d.items[id] && Object.keys(d.items).length >= MAX_ERRORS) { d.total++; await setJSON(key, d); return true; }
  const it = d.items[id] ||= { kind, msg, src, line, count: 0, first: new Date().toISOString(), pages: {}, browsers: {}, langs: {} };
  it.count++; it.last = new Date().toISOString();
  const b = browserFamily(userAgent);
  it.pages[page] = (it.pages[page] || 0) + 1;
  if (it.browsers[b] || Object.keys(it.browsers).length < 8) it.browsers[b] = (it.browsers[b] || 0) + 1;
  it.langs[lang] = (it.langs[lang] || 0) + 1;
  d.total++;
  await setJSON(key, d);
  return true;
}

/** The last `days` days (1 to 14), errors merged across days, most frequent first. */
export async function errorSummary(days = 7) {
  const n = Math.max(1, Math.min(KEEP_DAYS, Math.round(Number(days) || 7)));
  const merged = new Map(), byDay = [];
  for (let i = n - 1; i >= 0; i--) {
    const k = day(new Date(Date.now() - i * 86400e3));
    const d = (await getJSON(`errors/${k}`).catch(() => null)) || { total: 0, items: {} };
    byDay.push({ day: k, total: d.total || 0 });
    for (const [id, it] of Object.entries(d.items || {})) {
      const m = merged.get(id);
      if (!m) { merged.set(id, { ...it, pages: { ...it.pages }, browsers: { ...it.browsers }, langs: { ...it.langs } }); continue; }
      m.count += it.count; m.last = it.last > m.last ? it.last : m.last; m.first = it.first < m.first ? it.first : m.first;
      for (const t of ["pages", "browsers", "langs"]) for (const [x, c] of Object.entries(it[t] || {})) m[t][x] = (m[t][x] || 0) + c;
    }
  }
  const errors = [...merged.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last)).slice(0, 60);
  return { days: n, total: byDay.reduce((s, x) => s + x.total, 0), byDay, errors };
}
