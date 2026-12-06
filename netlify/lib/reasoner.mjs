// A second, slower look with a reasoning model, used only when the fast model (Gemini flash-lite)
// couldn't turn part of a request into filters. Free in both cases:
//   - Groq's free plan, model openai/gpt-oss-120b (reasoning), when GROQ_API_KEY is set. Groq's terms say
//     it doesn't train on API inputs. Free-plan limits are small per minute (tokens), which is why this
//     is a second pass and not the main model.
//   - Otherwise Gemini 2.5 Flash with thinking on, using the site's Gemini key (Google's free tier).
// Daily cap so a busy day can't use up the free allowance (REASONER_DAILY_LIMIT, default 150).
//
// Environment (Netlify): GROQ_API_KEY (optional), REASONER_GEMINI_KEY (optional), GROQ_MODEL (optional), REASONER_GEMINI_MODEL
// (optional), REASONER_DAILY_LIMIT (optional). Never logs what visitors type.

import { getJSON, setJSON } from "./store.mjs";

const GROQ_API = () => process.env.GROQ_API_BASE || "https://api.groq.com";
const GEMINI_API = () => process.env.GEMINI_API_BASE || "https://generativelanguage.googleapis.com";
const groqKey = () => (process.env.GROQ_API_KEY || "").trim();
// REASONER_GEMINI_KEY: a paid-tier key (e.g. one using the monthly Gemini API credits that come with a
// Google AI Pro subscription) just for the second look; otherwise the site's free-tier keys.
const geminiKey = () => (process.env.REASONER_GEMINI_KEY || process.env.GEMINI_API_KEY_2 || process.env.GEMINI_API_KEY || "").trim();
const DAILY = () => Number(process.env.REASONER_DAILY_LIMIT) || 150;

export const reasonerEnabled = () => Boolean(groqKey() || geminiKey());
export const reasonerName = () => (groqKey() ? `groq:${process.env.GROQ_MODEL || "openai/gpt-oss-120b"}` : `gemini:${process.env.REASONER_GEMINI_MODEL || "gemini-2.5-flash"}`);

async function underCap() {
  const key = `reasoner/usage-${new Date().toISOString().slice(0, 10)}`;
  const u = (await getJSON(key).catch(() => null)) || { total: 0 };
  if (u.total >= DAILY()) return false;
  u.total += 1;
  await setJSON(key, u).catch(() => {});
  return true;
}

async function groq(system, messages, { timeoutMs }) {
  const res = await fetch(`${GROQ_API()}/openai/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${groqKey()}` },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
      messages: [{ role: "system", content: system }, ...messages.map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }))],
      reasoning_effort: "medium",
      response_format: { type: "json_object" },
      temperature: 0.2,
      max_completion_tokens: 2048,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Groq ${res.status}`);
  const data = await res.json();
  return data.choices?.[0]?.message?.content || "";
}

async function gemini(system, messages, { timeoutMs }) {
  const model = process.env.REASONER_GEMINI_MODEL || "gemini-2.5-flash";
  const res = await fetch(`${GEMINI_API()}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey() },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
      generationConfig: { temperature: 0.2, maxOutputTokens: 4096, responseMimeType: "application/json", thinkingConfig: { thinkingBudget: 1024 } },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}`);
  const data = await res.json();
  const cand = data.candidates?.[0];
  if (data.promptFeedback?.blockReason || !cand || cand.finishReason === "SAFETY") return "";
  return (cand.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
}

/**
 * Asks the reasoning model. Returns its raw text (JSON expected), or null when it's off, over the daily
 * cap or failed (the caller then keeps the fast model's answer).
 */
export async function reason(system, messages, { timeoutMs = 20000 } = {}) {
  if (!reasonerEnabled() || !(await underCap())) return null;
  // Groq first when it has a key; if it's busy or down, Gemini's thinking model is the fallback.
  const tries = groqKey() ? [groq, ...(geminiKey() ? [gemini] : [])] : [gemini];
  for (const call of tries) {
    try { const t = await call(system, messages, { timeoutMs }); if (t) return t; }
    catch (e) { console.error("reasoner:", e.message); }
  }
  return null;
}

/** The note added to the instructions for the second look. */
export const SECOND_LOOK = `

SECOND LOOK: a quick first reading couldn't turn part of this request into filters (listed below). Think it
through carefully: map each wish onto the allowed keys when a key really fits (synonyms, Spanish, indirect
wording such as "room for my boat" -> boatDock, "no stairs" -> stories single);
keep the parts that fit; for wishes no key covers, fill "unsupported" (with "needs") and, for positive
features, "phrases". Never guess a filter that changes the meaning, and keep every fair-housing rule.`;
