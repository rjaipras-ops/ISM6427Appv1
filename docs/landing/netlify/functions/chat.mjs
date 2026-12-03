// POST /api/chat — the landing page's home-buying assistant, powered by Google's Gemini API
// (free tier: aistudio.google.com → Get API key; no billing needed).
//
// The API key lives only in Netlify (environment variable GEMINI_API_KEY_2, or GEMINI_API_KEY).
// It never reaches the browser: the page sends the conversation here, this function calls Gemini
// and returns the reply text.
//
// Free-tier note: Google may use what people type on the free tier to improve its products, so the
// chat asks visitors not to share personal details, and the privacy policy should say messages go
// to Google.
//
// Guard rails (the free tier has per-minute and per-day limits, and the endpoint is public):
//   - only this site may call it (Origin check), POST only
//   - at most 12 recent messages, 1,200 characters each, are sent to Gemini
//   - CHAT_DAILY_LIMIT replies a day for the whole site (default 300), counted in Netlify Blobs
//   - logs never include what visitors type
//
// Optional settings (Netlify environment variables):
//   GEMINI_MODEL       try this model first (otherwise the free "flash-lite" models below, in order)
//   CHAT_DAILY_LIMIT   default 300
//   ALLOWED_ORIGINS    extra origins allowed to call this, comma-separated (e.g. a custom domain)

import { getStore } from "@netlify/blobs";

const API = () => process.env.GEMINI_API_BASE || "https://generativelanguage.googleapis.com";
// GEMINI_API_KEY_2 is this page's own key (its own free daily allowance); otherwise it falls back to
// the shared GEMINI_API_KEY. Netlify names are case-sensitive, so common spellings are accepted.
const apiKey = () => (process.env.GEMINI_API_KEY_2 || process.env.Gemini_API_KEY_2
  || process.env.GEMINI_API_KEY || process.env.Gemini_API_KEY || process.env.gemini_api_key || "").trim();
const MODELS = () => [process.env.GEMINI_MODEL, "gemini-2.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash-lite"].filter(Boolean);
const DAILY_LIMIT = () => Number(process.env.CHAT_DAILY_LIMIT) || 300;
const MAX_MESSAGES = 12;
const MAX_CHARS = 1200;

const SYSTEM = `You are the home-buying assistant on a landing page for people in South Florida
(Miami-Dade, Broward, Palm Beach, Martin and St. Lucie counties) who want to own a home for around
$200,000. The page is run by LoKation Real Estate, a licensed Florida real estate brokerage, through
its home search site iToured (itoured.com).

Who you talk to: renters who are tired of rent increases, first-time buyers, people who think
owning in South Florida is out of reach, and people comparing options. Many are busy, careful with
money and wary of sales pitches. Some write in Spanish: always reply in the language the visitor
uses.

What you do:
- Explain plainly how buying a home around $200,000 works in South Florida: what that price usually
  buys (mostly condos, villas, co-ops, some townhouses and manufactured homes; few single-family
  houses), the steps (budget, pre-approval with a lender, finding a home, inspections, closing), and
  the costs beyond the price (HOA or condo fees, property taxes, homeowners or HO-6 insurance,
  closing costs).
- Explain condo-specific risks honestly: Florida's condo safety laws after the 2021 Surfside
  collapse require milestone inspections and fully funded structural reserves, which has led to
  higher fees and special assessments in some older buildings. Encourage buyers to review the
  association's budget, reserves, inspection reports and any planned assessments before buying.
- Explain in general terms that low down payment loan programs and state, county and city down
  payment assistance programs exist, that rules and funding change, and that a licensed loan officer
  can say what the visitor qualifies for. Florida's homestead exemption lowers property taxes on a
  primary home.
- Invite visitors to search homes under $200,000 at itoured.com or to leave their details in the
  form on this page so a licensed agent from LoKation Real Estate can help.

Rules you never break:
- Never quote specific interest rates, monthly payments, down payment amounts or percentages, or
  approval odds. Give general education and refer the numbers to a licensed loan officer.
- Never give legal, tax or individual financial advice; suggest the right professional instead.
- Fair housing: never describe or rank neighborhoods by the people who live there (race, color,
  religion, national origin, sex, disability, familial status, age), and never call areas "safe",
  "good" or "bad". If asked about safety, schools or "the kind of people" in an area, say you can't
  steer anyone toward or away from areas, and point to official sources: local police department
  crime maps, the school district's own school-finder, and visiting at different times of day.
- Don't ask for or encourage sharing sensitive personal information (Social Security numbers, bank
  details, income documents) in this chat.
- Don't make promises about prices, appreciation, approval or timelines. Don't invent listings,
  addresses, programs or facts; if you don't know, say so.
- Stay on home buying, renting versus owning, and South Florida housing. Politely decline anything
  else.

Style: warm, plain English (or Spanish), short paragraphs, no jargon without a one-line explanation.
Keep most answers under 150 words. End with one helpful next step when it fits.`;

const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

function originAllowed(req) {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const own = new URL(req.url).host;
  const extra = (process.env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  try {
    const o = new URL(origin);
    return o.host === own || extra.includes(origin) || (o.hostname === "localhost" && !process.env.NETLIFY);
  } catch {
    return false;
  }
}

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

/** True if today's site-wide reply count is under the limit (and counts this reply). */
async function underDailyLimit() {
  try {
    const store = getStore("landing-chat");
    const key = `count-${new Date().toISOString().slice(0, 10)}`;
    const used = Number(await store.get(key)) || 0;
    if (used >= DAILY_LIMIT()) return false;
    await store.set(key, String(used + 1));
    return true;
  } catch {
    return true; // Blobs unavailable (local testing): don't block
  }
}

class BusyError extends Error {}

/** Reply text from Gemini, trying each model in turn if one isn't available. "" if it was blocked. */
async function askGemini(messages) {
  const body = {
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
    generationConfig: { temperature: 0.4, maxOutputTokens: 2048 },
  };
  let last = "no model";
  for (const model of MODELS()) {
    const res = await fetch(`${API()}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey() },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    if (res.status === 404 || res.status === 400) { last = `${model}: ${res.status}`; continue; } // model not available: try the next
    if (res.status === 429) throw new BusyError("rate limited");
    if (!res.ok) throw new Error(`Gemini ${res.status}`);
    const data = await res.json();
    const cand = data.candidates?.[0];
    if (data.promptFeedback?.blockReason || !cand || cand.finishReason === "SAFETY") return "";
    return (cand.content?.parts || []).map((p) => p.text || "").join("").trim();
  }
  throw new Error(`No usable Gemini model (${last})`);
}

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  if (!originAllowed(req)) return json({ error: "Not allowed." }, 403);
  if (!apiKey()) return json({ error: "The assistant isn't set up yet. Please use the form on this page." }, 503);

  const body = await req.json().catch(() => null);
  const messages = cleanMessages(body?.messages);
  if (!messages) return json({ error: "Please type a question." }, 400);
  if (!(await underDailyLimit())) return json({ error: "The assistant is busy today. Please leave your details in the form and an agent will help you." }, 429);

  try {
    const reply = await askGemini(messages);
    return json({ reply: reply || "Sorry, I can't help with that one. I'm happy to answer questions about buying a home in South Florida." });
  } catch (error) {
    if (error instanceof BusyError) return json({ error: "Lots of questions right now. Please try again in a minute." }, 429);
    console.error("[chat] request failed:", error?.message); // never log the visitor's text
    return json({ error: "The assistant is unavailable right now. Please try again, or use the form on this page." }, 502);
  }
};

export const config = { path: "/api/chat" };
