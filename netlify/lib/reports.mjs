// Problem reports: visitors tell the site owner something on itoured.com is broken or wrong ("Report a problem"
// in the footer, the chat assistant and listing pages). Private: only the owner sees them, under Admin > Site
// health. A report keeps what the visitor wrote, the kind of problem, the page (path and in-app address, no other
// site's links), the listing if there was one, browser family, screen size and language, and an email only if the
// visitor gave one for a reply. No IP address is stored (it is only hashed for the daily per-visitor limit).
// Logs never include what was written.

import { createHash, randomUUID } from "node:crypto";
import { getJSON, setJSON, updateJSON } from "./store.mjs";
import { browserFamily } from "./errors.mjs";

const KEY = "reports/all";
const KEEP = 300;              // newest reports kept
const DAILY_LIMIT = 200;       // reports per day, all visitors
const PER_VISITOR = 10;        // reports per visitor per day
export const KINDS = ["broken", "listing", "map", "search", "other"];
const AUTOMATED = /bot|crawl|spider|slurp|headless|lighthouse|curl|wget|python|scrap|itoured-site-check/i;
const day = () => new Date().toISOString().slice(0, 10);
const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, n);

async function underLimit(visitor) {
  const key = `reports/usage-${day()}`;
  const u = (await getJSON(key).catch(() => null)) || { total: 0, by: {} };
  const id = createHash("sha256").update(String(visitor || "unknown")).digest("hex").slice(0, 12);
  if (u.total >= DAILY_LIMIT || (u.by[id] || 0) >= PER_VISITOR) return false;
  u.total += 1; u.by[id] = (u.by[id] || 0) + 1;
  await setJSON(key, u).catch(() => {});
  return true;
}

/** Checks a report from the browser. Returns the report to save, or { error }. */
export function cleanReport(body, { userAgent = "", user = null } = {}) {
  if (!body || typeof body !== "object") return { error: "empty" };
  if (body.company) return { error: "spam" }; // honeypot field, hidden from people
  const what = clean(body.what, 2000);
  if (what.length < 5) return { error: "short" };
  const email = clean(body.email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "email" };
  // Only this site's own address: the path, query (the search filters) and in-app part after #.
  let page = clean(body.page, 600);
  try { const u = new URL(page, "https://itoured.com"); page = u.hostname.endsWith("itoured.com") || u.hostname === "localhost" ? `${u.pathname}${u.search}${u.hash}`.slice(0, 400) : ""; } catch { page = ""; }
  const listing = /^[\w-]{1,40}$/.test(String(body.listing || "")) ? String(body.listing) : null;
  const w = Math.round(Number(body.screen?.w) || 0), h = Math.round(Number(body.screen?.h) || 0);
  return {
    report: {
      id: randomUUID(),
      at: new Date().toISOString(),
      kind: KINDS.includes(body.kind) ? body.kind : "other",
      what, email: email || null, page, listing,
      lang: body.lang === "es" ? "es" : "en",
      browser: browserFamily(userAgent),
      screen: w > 0 && h > 0 && w < 10000 && h < 10000 ? `${w}×${h}` : null,
      from: body.from === "chat" ? "chat" : body.from === "listing" ? "listing" : "footer",
      account: user ? { id: user.id, name: user.displayName || null } : null,
      status: "open",
    },
  };
}

/** Saves one report. Returns { ok } or { ok: false, reason }. */
export async function saveReport(body, { userAgent = "", visitor = "", user = null } = {}) {
  if (AUTOMATED.test(userAgent)) return { ok: false, reason: "automated" };
  const r = cleanReport(body, { userAgent, user });
  if (r.error) return { ok: false, reason: r.error };
  if (!(await underLimit(visitor))) return { ok: false, reason: "limit" };
  await updateJSON(KEY, (list) => [r.report, ...(list || [])].slice(0, KEEP));
  return { ok: true };
}

/** For the owner: newest first, with how many are still open. */
export async function listReports() {
  const list = (await getJSON(KEY).catch(() => null)) || [];
  return { open: list.filter((r) => r.status === "open").length, reports: list };
}

/** For the owner: mark a report fixed (or open again), or delete it. */
export async function updateReport(id, action) {
  let found = false;
  await updateJSON(KEY, (now) => {
    const list = now || [], i = list.findIndex((r) => r.id === id);
    found = i >= 0;
    if (!found) return undefined;
    if (action === "delete") list.splice(i, 1);
    else list[i].status = action === "reopen" ? "open" : "done";
    return list;
  });
  return found;
}
