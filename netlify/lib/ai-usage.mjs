// What the site really asks of its AI services, for Admin > Search insights and for staying inside the free plans: one
// small document a day (ai/use-YYYY-MM-DD) with counts per use: requests sent, failed, refused for being over a limit, and
// what they would have cost on a paid plan. One search can take several requests, so this is not the number of searches.
// Counts only: never a request's text, an answer or a visitor.
import { getJSON, updateJSON, flDay } from "./store.mjs";

// Dollars per million tokens, in and out, on the paid plans (Google and Groq price pages, Dec 23, 2026; the 3.6 and 3.8 Flash
// prices are those from Jan 1, 2027). The free plans cost nothing: this is what growing would cost.
const PRICES = { "gemini-2.5-flash-lite": [0.1, 0.4], "gemini-3.1-flash-lite": [0.25, 1.5], "gemini-3.5-flash-lite": [0.3, 2.5],
  "gemini-3.6-flash": [1.5, 7.5], "gemini-3.8-flash": [1.5, 7.5], "openai/gpt-oss-120b": [0.33, 0.71] };
const micro = (n) => Math.round(n * 1e6) / 1e6;
const dayKey = (d) => `ai/use-${d}`;
export const useOn = (d) => getJSON(dayKey(d)).catch(() => null).then((x) => x || {});
export const today = () => useOn(flDay());

/**
 * Counts the requests one job makes and saves them in one go. `name`: search, chat, leads (Gemini), reasonGroq, reasonGemini.
 * sent(): a request went out; or take(limit): the same, saved before it goes, false when the day's `limit` is reached or it
 * can't be saved. ok(model, tokensIn, tokensOut), refused(status) say how it went. save() once at the end.
 */
export function tally(name) {
  const n = { requests: 0, failed: 0, limited: 0, usd: 0 };
  let taken = 0;
  return {
    sent() { n.requests++; },
    async take(limit) {
      let ok = false;
      await updateJSON(dayKey(flDay()), (now) => {
        const d = now || {}, x = (d[name] ||= {});
        ok = (x.requests || 0) < limit;
        if (!ok) return undefined;
        x.requests = (x.requests || 0) + 1;
        return d;
      }).catch(() => { ok = false; });
      if (ok) taken++;
      return ok;
    },
    ok(model, input, output) { const p = PRICES[model]; if (p) n.usd += ((Number(input) || 0) * p[0] + (Number(output) || 0) * p[1]) / 1e6; },
    refused(status) { if (status === 429) n.limited++; else n.failed++; },
    async save(extra = {}) {
      if (!n.requests && !taken) return;
      await updateJSON(dayKey(flDay()), (now) => {
        const d = now || {}, x = (d[name] ||= {});
        for (const [k, v] of Object.entries(n)) if (v) x[k] = k === "usd" ? micro((x[k] || 0) + v) : (x[k] || 0) + v;
        Object.assign(x, extra);
        return d;
      }).catch(() => {});
    },
  };
}
/** Tokens in and out of a Gemini answer (thinking is billed as output). */
export const geminiTokens = (data) => { const u = data?.usageMetadata || {}; return [u.promptTokenCount, (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0)]; };

/* ---------- a model that said "not now" isn't asked again until it's ready ---------- */
const resting = new Map();
export const isResting = (id) => (resting.get(id) || 0) > Date.now();
/** Until midnight in California, when Google's daily limits start over. */
function toPacificMidnight(now = new Date()) {
  const [h, m, s] = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(now).split(":").map(Number);
  return 864e5 - ((h * 60 + m) * 60 + s) * 1e3;
}
/** How long a 429 asks us to wait, in milliseconds (0: it doesn't say). Reads the answer's own words, Google's and Groq's. */
export async function waitFrom(res) {
  const after = Number(res.headers.get("retry-after"));
  const details = (await res.json().catch(() => null))?.error?.details;
  if (Array.isArray(details)) {
    if (details.some((d) => (d.violations || []).some((v) => /PerDay/i.test(v.quotaId || "")))) return toPacificMidnight();
    const s = parseFloat(details.find((d) => d.retryDelay)?.retryDelay);
    if (s > 0) return s * 1e3;
  }
  return after > 0 ? after * 1e3 : 0;
}
export async function rest(id, res, { least = 0 } = {}) {
  const ms = Math.min(864e5, Math.max(least, await waitFrom(res)));
  if (ms > 0) resting.set(id, Date.now() + ms);
  return ms;
}
