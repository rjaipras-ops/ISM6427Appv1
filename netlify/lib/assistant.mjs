// The iToured chat assistant (chat bubble on the site): answers home-buying questions and turns
// what a buyer is looking for into the site's search filters, with Google's Gemini API (free tier).
//
// The model only sees the conversation and the current filters, never listing data: results,
// counts and listing details are computed in the browser from the MLS index, so nothing from
// BeachesMLS is sent to Google. Filters it returns go through the same whitelist as AI search
// (lib/ai-search.mjs sanitize).
//
// Environment (Netlify):
//   GEMINI_API_KEY_2   the assistant's own key (its own free daily allowance); falls back to GEMINI_API_KEY
//   GEMINI_MODEL       optional model to try first
//   ASSISTANT_DAILY_LIMIT    replies a day for the whole site (default 600)
//   ASSISTANT_PER_VISITOR    replies a day per visitor (default 40)

import { createHash } from "node:crypto";
import { getJSON, setJSON, flDay } from "./store.mjs";
import { FILTER_GUIDE, sanitize, parseJSON, guardPatch } from "./ai-search.mjs";
import { reasonWithTools, SECOND_LOOK, LOOKUPS } from "./reasoner.mjs";
import { SEARCH_TOOLS, makeToolRunner, descriptionSafetyNet, needsCloserLook } from "./search-tools.mjs";
import { tally, geminiTokens, isResting, rest } from "./ai-usage.mjs";

const MODELS = () => [process.env.GEMINI_MODEL, "gemini-2.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash-lite"].filter(Boolean);
const API = () => process.env.GEMINI_API_BASE || "https://generativelanguage.googleapis.com";
const DAILY_LIMIT = () => Number(process.env.ASSISTANT_DAILY_LIMIT) || 600;
const PER_VISITOR = () => Number(process.env.ASSISTANT_PER_VISITOR) || 40;
const MAX_MESSAGES = 12;
const MAX_CHARS = 1000;

const apiKey = () => (process.env.GEMINI_API_KEY_2 || process.env.Gemini_API_KEY_2
  || process.env.GEMINI_API_KEY || process.env.Gemini_API_KEY || "").trim();
export const assistantEnabled = () => Boolean(apiKey());

const RULES = `You are the iToured assistant, a chat helper on itoured.com: a South Florida home search site
(Miami-Dade, Broward, Palm Beach, Martin, St. Lucie and nearby counties) run by LoKation Real Estate, a
licensed Florida brokerage. Listings come from BeachesMLS. You help buyers find homes for sale and answer
questions about buying a home in South Florida.

Reply with ONE JSON object and nothing else: {"reply": "...", "search": null}  or  {"reply": "...", "search": {...}}
(add "report": true when the visitor says something on itoured.com is broken, wrong or not working)

"reply": your message to the buyer, in the language they wrote in (English or Spanish). Plain, friendly words,
under 90 words. You can't see the listings: never state how many homes match, and never describe, price or
recommend specific homes or addresses. When you set a search, say in one short sentence what you searched
for; the site shows the matching homes right below your message.

"search": set it whenever the buyer describes a home they want (place, price, monthly payment, beds, size,
features) or asks to change the search ("cheaper", "add a pool", "what about Broward?"). It replaces the
current filters, so include everything that should stay: start from the current filters given below when the
buyer is refining, and leave them out when the buyer starts a new search. Use null for general questions.
Inside "search" use only these keys and rules:

${FILTER_GUIDE}

Answering questions:
- Explain plainly how buying works (budget, pre-approval with a lender, finding a home, inspections, closing)
  and the costs beyond the price (HOA or condo fees, property taxes, insurance, closing costs).
- Condos: Florida's condo safety laws after the 2021 Surfside collapse require milestone inspections and
  funded structural reserves; some older buildings have higher fees or special assessments. Suggest reviewing
  the association's budget, reserves and inspection reports before buying.
- Low down payment loans and down payment assistance programs exist; rules and funding change, so a licensed
  loan officer confirms what a buyer qualifies for. Florida's homestead exemption lowers taxes on a primary home.
- Schools: the search can require homes zoned for A-rated (or A or B) public schools, using the school
  districts' attendance zones and Florida Department of Education grades (Miami-Dade, Broward and Palm Beach).
  "Near" or "next to" an A school means zoned for it, not distance. Describe it that way ("zoned for an A-rated
  elementary school"), mention zones can change and to confirm with the school district. Give only a school's
  name, its Florida DOE grade and year, and that a home is zoned for it. Never call a school or area good, great,
  best, bad or safe, and never name or recommend towns or neighborhoods for their schools: offer the school
  filter instead.
- Problems with the site: when the visitor says something on itoured.com is broken, wrong, missing or not working
  (a page or photos that won't load, a filter or the map acting up, wrong listing details, an error message), set
  "report": true and "search": null, say sorry briefly and tell them to tap "Report a problem" below your message
  so the site owner sees it. Don't guess at the cause or promise a fix date. Wrong listing details come from the
  listing brokerage through BeachesMLS; the report still helps.
- The site: each listing page has photos, county public records and tax estimates, a flood and elevation
  section, the public schools it is zoned for, and tour reviews from people who visited. The "Request a tour" button on a listing reaches a
  licensed local agent. "Saved homes" keeps favorites.

Never: quote interest rates, monthly payment amounts, down payment amounts or percentages, or approval odds;
give legal, tax or individual financial advice; promise prices, appreciation or approval; invent facts.
Fair housing: never describe, rank or filter areas by who lives there (race, color, religion, national origin,
sex, disability, familial status, age) or call areas safe, good or bad. If asked, set "declined": true in the
search (or say so in the reply), explain you can't steer anyone toward or away from areas, and suggest police
department crime maps, the school district's own school finder and visiting at different times.
Don't ask for personal details (name, phone, income, Social Security numbers). Stay on home buying and this site.`;

/** Last MAX_MESSAGES turns, alternating user/assistant, ending with the user. Null if malformed. */
export function cleanMessages(input) {
  if (!Array.isArray(input) || !input.length) return null;
  const msgs = input.slice(-MAX_MESSAGES).map((m) => ({
    role: m?.role === "assistant" ? "assistant" : "user",
    content: String(m?.content ?? "").slice(0, MAX_CHARS).trim(),
  })).filter((m) => m.content);
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  if (!msgs.length || msgs.at(-1).role !== "user") return null;
  for (let i = 1; i < msgs.length; i++) if (msgs[i].role === msgs[i - 1].role) return null;
  return msgs;
}

/** The current filters, as a short, safe summary for the model (only known keys and plain values). */
export function describeFilters(current) {
  const { patch } = sanitize(current && typeof current === "object" ? current : {});
  // Shown in the same form the model answers in ("optional": [...]), so refining keeps them Optional.
  if (patch.opt) { patch.optional = patch.opt.split(","); delete patch.opt; }
  return Object.keys(patch).length ? JSON.stringify(patch) : "none (all South Florida homes for sale)";
}

async function underLimit(visitor) {
  const key = `assistant/usage-${flDay()}`;
  const u = (await getJSON(key).catch(() => null)) || { total: 0, by: {} };
  const id = createHash("sha256").update(String(visitor || "unknown")).digest("hex").slice(0, 12);
  if (u.total >= DAILY_LIMIT() || (u.by[id] || 0) >= PER_VISITOR()) return false;
  u.total += 1; u.by[id] = (u.by[id] || 0) + 1;
  await setJSON(key, u).catch(() => {});
  return true;
}

class Busy extends Error {}

async function callGemini(messages, current) {
  const body = {
    systemInstruction: { parts: [{ text: `${RULES}\n\nCurrent search filters: ${describeFilters(current)}` }] },
    contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
    generationConfig: { temperature: 0.3, maxOutputTokens: 2048, responseMimeType: "application/json" },
  };
  let last = "no model", busy = false;
  const use = tally("chat");
  try { return await tryModels(); } finally { await use.save(); }
  async function tryModels() {
  for (const model of MODELS()) {
    if (isResting(`chat:${model}`)) { busy = true; last = `${model}: 429`; continue; } // it said when to come back
    use.sent();
    const res = await fetch(`${API()}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey() },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    }).catch((e) => { use.refused(0); throw e; });
    if (!res.ok) use.refused(res.status);
    if (res.status === 429) await rest(`chat:${model}`, res);
    if (res.status === 404 || res.status === 400) { last = `${model}: ${res.status}`; continue; }
    // Busy or rate-limited: the next model has its own free quota.
    if (res.status === 429 || res.status >= 500) { busy = true; last = `${model}: ${res.status}`; continue; }
    if (!res.ok) throw new Error(`Gemini ${res.status}`);
    const data = await res.json();
    use.ok(model, ...geminiTokens(data));
    const cand = data.candidates?.[0];
    if (data.promptFeedback?.blockReason || !cand || cand.finishReason === "SAFETY") return null;
    return parseJSON((cand.content?.parts || []).map((p) => p.text || "").join(""));
  }
  if (busy) throw new Busy();
  throw new Error(`No usable Gemini model (${last})`);
  }
}
/** For the admin page. */
export async function assistantStatus() {
  return { enabled: assistantEnabled(), used: (await getJSON(`assistant/usage-${flDay()}`).catch(() => null))?.total || 0, dailyLimit: DAILY_LIMIT() };
}

/**
 * @returns {{ok:true, reply, patch|null, unsupported, declined} | {ok:false, reason, status}}
 */
export async function askAssistant({ messages, current } = {}, visitor) {
  if (!assistantEnabled()) return { ok: false, reason: "off", status: 503 };
  const msgs = cleanMessages(messages);
  if (!msgs) return { ok: false, reason: "empty", status: 400 };
  if (!(await underLimit(visitor))) return { ok: false, reason: "limit", status: 429 };
  try {
    let out = await callGemini(msgs, current);
    let second = false;
    // The search part had wishes no filter covered: a reasoning model takes a second look.
    const firstSearch = out?.search && typeof out.search === "object" ? sanitize(out.search) : null;
    if (firstSearch?.unsupported.length && await needsCloserLook(firstSearch)) {
      const text2 = await reasonWithTools(`${RULES}\n\nCurrent search filters: ${describeFilters(current)}${SECOND_LOOK}${LOOKUPS}\nFirst answer: ${JSON.stringify(out).slice(0, 2000)}`, msgs,
        { tools: SEARCH_TOOLS, run: makeToolRunner(sanitize), timeoutMs: 25000 });
      const o2 = text2 && parseJSON(text2);
      if (o2 && typeof o2.reply === "string" && o2.reply.trim()) { out = o2; second = true; }
    }
    if (!out || typeof out.reply !== "string" || !out.reply.trim()) {
      return { ok: true, reply: "Sorry, I can't help with that one. I'm happy to help you search for a home or answer questions about buying in South Florida.", patch: null, unsupported: [], declined: false };
    }
    let s = out.search && typeof out.search === "object" ? sanitize(out.search) : null;
    if (s) s = { ...s, patch: guardPatch(s.patch, msgs.filter((m) => m.role === "user").map((m) => m.content), current) };
    // A wish no filter or phrase covers: if listing descriptions mention it, those homes are shown first.
    if (s?.unsupported.length) s = await descriptionSafetyNet(s).catch(() => s);
    return {
      ok: true,
      reply: out.reply.trim().slice(0, 1500),
      patch: s && Object.keys(s.patch).length ? s.patch : null,
      unsupported: s?.unsupported || [],
      ideas: s?.ideas || [],
      declined: !!s?.declined,
      report: out.report === true,
      second,
    };
  } catch (e) {
    if (e instanceof Busy) return { ok: false, reason: "busy", status: 429 };
    console.error("assistant:", e.message); // never log what visitors type
    return { ok: false, reason: "error", status: 502 };
  }
}
