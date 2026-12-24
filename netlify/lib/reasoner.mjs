// A second, slower look with a reasoning model, used only when the fast model (Gemini flash-lite)
// couldn't turn part of a request into filters. Free in both cases:
//   - Groq's free plan, model openai/gpt-oss-120b (reasoning), when GROQ_API_KEY is set. Groq's terms say
//     it doesn't train on API inputs. Free-plan limits are small per minute (tokens), which is why this
//     is a second pass and not the main model.
//   - Otherwise a Gemini model with thinking on, using the site's Gemini key: Gemini 3.8 Flash, then 3.6
//     Flash, then 3.5 Flash-Lite if one isn't available. (Gemini 2.5 Flash was retired on Dec 1, 2026,
//     and the newer models take thinkingLevel instead of thinkingBudget, so the old call failed.)
// Each attempt's outcome (model, OK or the error code; never what visitors type) is saved for the
// admin page, so the owner can see whether the second look is working.
// Daily caps so a busy day can't use up the free allowance: second looks (REASONER_DAILY_LIMIT, default 150) and, because one
// look can take several requests, requests to Groq (REASONER_GROQ_REQUESTS, default 90: its published limit was 100 a day on
// Dec 23, 2026). After that, or while Groq says it's busy, the Gemini models take the look.
//
// Environment (Netlify): GROQ_API_KEY (optional), REASONER_GEMINI_KEY (optional), GROQ_MODEL (optional), REASONER_GEMINI_MODEL
// (optional), REASONER_DAILY_LIMIT (optional). Never logs what visitors type.

import { getJSON, setJSON, updateJSON, flDay } from "./store.mjs";
import { takePlace } from "./limits.mjs";
import { tally, geminiTokens, isResting, rest, today as usedToday } from "./ai-usage.mjs";

const GROQ_API = () => process.env.GROQ_API_BASE || "https://api.groq.com";
const GEMINI_API = () => process.env.GEMINI_API_BASE || "https://generativelanguage.googleapis.com";
const groqKey = () => (process.env.GROQ_API_KEY || "").trim();
// REASONER_GEMINI_KEY: a paid-tier key (e.g. one using the monthly Gemini API credits that come with a
// Google AI Pro subscription) just for the second look; otherwise the site's free-tier keys.
const geminiKey = () => (process.env.REASONER_GEMINI_KEY || process.env.GEMINI_API_KEY_2 || process.env.GEMINI_API_KEY || "").trim();
const DAILY = () => Number(process.env.REASONER_DAILY_LIMIT) || 150;
const GROQ_REQUESTS = () => Number(process.env.REASONER_GROQ_REQUESTS) || 90;
const groqReady = async () => Boolean(groqKey()) && !isResting("groq") && ((await usedToday()).reasonGroq?.requests || 0) < GROQ_REQUESTS();

export const reasonerEnabled = () => Boolean(groqKey() || geminiKey());
const GEMINI_MODELS = () => [...new Set([process.env.REASONER_GEMINI_MODEL, "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"].filter(Boolean))];
export const reasonerName = () => (groqKey() ? `groq:${process.env.GROQ_MODEL || "openai/gpt-oss-120b"}` : `gemini:${GEMINI_MODELS()[0]}`);
const today = () => flDay();

/** Saves how the last attempt went (no visitor text): model, OK or error code, time, and how many lookups it made. */
async function note(model, ok, code = null, ms = null, lookups = null) {
  await setJSON("reasoner/status", { at: new Date().toISOString(), model, ok, code, ms, lookups }).catch(() => {});
  // Today's tally, so one slow answer doesn't read as "failing" on the admin page.
  await updateJSON(`reasoner/results-${today()}`, (r) => ({ ok: 0, failed: 0, ...r, [ok ? "ok" : "failed"]: (r?.[ok ? "ok" : "failed"] || 0) + 1 })).catch(() => {});
}
/** For the admin page: is the second look on, how often it ran today, and how the last attempt went. */
export async function reasonerStatus() {
  const usage = (await getJSON(`reasoner/usage-${today()}`).catch(() => null)) || { total: 0 };
  return { enabled: reasonerEnabled(), model: reasonerName(), today: usage.total, dailyLimit: DAILY(), groqRequests: groqKey() ? GROQ_REQUESTS() : 0,
    last: (await getJSON("reasoner/status").catch(() => null)) || null,
    results: (await getJSON(`reasoner/results-${today()}`).catch(() => null)) || { ok: 0, failed: 0 },
    yesterday: (await getJSON(`reasoner/results-${flDay(-1)}`).catch(() => null)) || { ok: 0, failed: 0 } };
}

const underCap = () => takePlace(`reasoner/usage-${today()}`, { total: DAILY() });

/** One request to Groq: its place in the day is taken first, also for the second request of one search. A "too many requests"
 *  keeps us away until it's ready again. Its data, or an error with a code (Gemini is then asked instead). */
async function askGroq(body, timeoutMs, use) {
  const model = process.env.GROQ_MODEL || "openai/gpt-oss-120b", label = `groq:${model}`;
  if (!(await use.take(GROQ_REQUESTS()))) throw Object.assign(new Error("Groq: the day's requests are used up"), { code: "limit", model: label });
  const res = await fetch(`${GROQ_API()}/openai/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${groqKey()}` },
    body: JSON.stringify({ model, ...body }),
    signal: AbortSignal.timeout(timeoutMs),
  }).catch((e) => { use.refused(0); throw e; });
  const limit = Number(res.headers.get("x-ratelimit-limit-requests")); // what this account really gets in a day
  if (limit > 0) use.limit = limit;
  if (!res.ok) {
    use.refused(res.status);
    if (res.status === 429) await rest("groq", res, { least: 60e3 });
    throw Object.assign(new Error(`Groq ${res.status}`), { code: res.status, model: label });
  }
  const data = await res.json();
  use.ok(model, data.usage?.prompt_tokens, data.usage?.completion_tokens);
  return data.choices?.[0]?.message || {};
}
const saveGroq = (use) => use.save(use.limit ? { limit: use.limit } : {});

async function groq(system, messages, { timeoutMs }) {
  const use = tally("reasonGroq");
  try {
    return (await askGroq({
      messages: [{ role: "system", content: system }, ...messages.map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }))],
      reasoning_effort: "medium", response_format: { type: "json_object" }, temperature: 0.2, max_completion_tokens: 2048,
    }, timeoutMs, use)).content || "";
  } finally { await saveGroq(use); }
}
groq.label = () => `groq:${process.env.GROQ_MODEL || "openai/gpt-oss-120b"}`;

/** One Gemini thinking model. Gemini 3.x: thinkingLevel (not thinkingBudget) and no temperature. */
export async function geminiOnce(model, system, messages, { timeoutMs }) {
  const use = tally("reasonGemini");
  try {
  const data = await askGemini(model, {
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
      generationConfig: { maxOutputTokens: 8192, responseMimeType: "application/json", thinkingConfig: { thinkingLevel: "medium" } },
    }, timeoutMs, use);
  const cand = data.candidates?.[0];
  if (data.promptFeedback?.blockReason || !cand || cand.finishReason === "SAFETY") return "";
  return (cand.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
  } finally { await use.save(); }
}
/** One request to a Gemini model, counted. Its data, or an error with a code. */
async function askGemini(model, body, timeoutMs, use) {
  use.sent();
  const res = await fetch(`${GEMINI_API()}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey() },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  }).catch((e) => { use.refused(0); throw e; });
  if (!res.ok) {
    use.refused(res.status);
    if (res.status === 429) await rest(`reason:${model}`, res);
    throw Object.assign(new Error(`Gemini ${model} ${res.status}`), { code: res.status, model });
  }
  const data = await res.json();
  use.ok(model, ...geminiTokens(data));
  return data;
}
/** The Gemini models in order: a model that isn't available (404), refuses the request (400) or is busy
 *  (429/5xx) passes to the next one, within the overall time limit. */
async function gemini(system, messages, { timeoutMs }) {
  const end = Date.now() + timeoutMs;
  let last;
  for (const model of GEMINI_MODELS()) {
    const left = end - Date.now(); if (left < 2000) break;
    if (isResting(`reason:${model}`)) continue;
    try { return { text: await geminiOnce(model, system, messages, { timeoutMs: left }), model }; }
    catch (e) { last = e; console.error("reasoner:", e.message); if (e.name === "TimeoutError") break; }
  }
  throw last || Object.assign(new Error("Gemini: no time left"), { code: "timeout" });
}

/** One plain (no lookups) try per provider, Groq first, within the time limit. */
async function plain(system, messages, end) {
  const tries = [...(await groqReady() ? [groq] : []), ...(geminiKey() ? [gemini] : [])];
  let lastErr = null;
  for (const call of tries) {
    const left = end - Date.now(); if (left < 2000) { lastErr ||= { code: "timeout" }; break; }
    const t0 = Date.now();
    try {
      const r = await call(system, messages, { timeoutMs: left });
      const text = typeof r === "string" ? r : r?.text, model = typeof r === "string" ? call.label?.() : r?.model;
      if (text) { await note(model, true, null, Date.now() - t0); return text; }
      lastErr = { model, code: "empty" };
    } catch (e) { console.error("reasoner:", e.message); lastErr = { model: e.model, code: e.name === "TimeoutError" ? "timeout" : e.code || "error" }; }
  }
  await note(lastErr?.model || reasonerName(), false, lastErr?.code || "error");
  return null;
}

/**
 * Asks the reasoning model. Returns its raw text (JSON expected), or null when it's off, over the daily
 * cap or failed (the caller then keeps the fast model's answer).
 */
export async function reason(system, messages, { timeoutMs = 20000 } = {}) {
  if (!reasonerEnabled() || !(await underCap())) return null;
  return plain(system, messages, Date.now() + timeoutMs);
}

/* ---------------- second look with lookups ---------------- */
// The model can call tools (see lib/search-tools.mjs: count listings whose descriptions mention phrases,
// count homes for a set of filters) a few times before it answers, so it can check the real listings
// instead of guessing. Both Groq (OpenAI-style tool calls) and Gemini (function calling) support this.
// If the lookups fail for any reason, it falls back to the plain second look above.

const toGeminiSchema = (sch) => {
  if (!sch || typeof sch !== "object") return sch;
  const out = { ...sch, type: String(sch.type || "string").toUpperCase() };
  if (sch.properties) out.properties = Object.fromEntries(Object.entries(sch.properties).map(([k, v]) => [k, toGeminiSchema(v)]));
  if (sch.items) out.items = toGeminiSchema(sch.items);
  return out;
};
const parseArgs = (a) => { if (a && typeof a === "object") return a; try { return JSON.parse(a || "{}"); } catch { return {}; } };
const MAX_CALLS_PER_ROUND = 4;

async function groqTools(system, messages, { tools, run, end, maxRounds }, use) {
  const model = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
  const msgs = [{ role: "system", content: system }, ...messages.map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }))];
  const defs = tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } }));
  let lookups = 0;
  for (let round = 0; round <= maxRounds; round++) {
    const left = end - Date.now();
    if (left < 1500) throw Object.assign(new Error("Groq: no time left"), { code: "timeout", model: `groq:${model}` });
    const last = round === maxRounds;
    const msg = await askGroq({ messages: msgs, tools: defs, tool_choice: last ? "none" : "auto", reasoning_effort: "medium", temperature: 0.2, max_completion_tokens: 2048 }, left, use);
    const calls = Array.isArray(msg.tool_calls) ? msg.tool_calls.slice(0, MAX_CALLS_PER_ROUND) : [];
    if (calls.length && !last) {
      msgs.push({ role: "assistant", content: msg.content || "", tool_calls: calls });
      for (const c of calls) {
        const out = await run(c.function?.name, parseArgs(c.function?.arguments));
        lookups++;
        msgs.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify(out).slice(0, 2000) });
      }
      continue;
    }
    return { text: msg.content || "", model: `groq:${model}`, lookups };
  }
  return { text: "", model: `groq:${model}`, lookups };
}

async function geminiToolsOnce(model, system, messages, { tools, run, end, maxRounds }, use) {
  const contents = messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
  const decl = [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parameters: toGeminiSchema(t.parameters) })) }];
  let lookups = 0;
  for (let round = 0; round <= maxRounds; round++) {
    const left = end - Date.now();
    if (left < 1500) throw Object.assign(new Error(`Gemini ${model}: no time left`), { code: "timeout", model });
    const last = round === maxRounds;
    // No JSON response type here: Gemini doesn't allow it together with function calling.
    const data = await askGemini(model, { systemInstruction: { parts: [{ text: system }] }, contents, tools: decl,
      toolConfig: { functionCallingConfig: { mode: last ? "NONE" : "AUTO" } },
      generationConfig: { maxOutputTokens: 8192, thinkingConfig: { thinkingLevel: "medium" } } }, left, use);
    const cand = data.candidates?.[0];
    if (data.promptFeedback?.blockReason || !cand || cand.finishReason === "SAFETY") return { text: "", model, lookups };
    const parts = cand.content?.parts || [];
    const calls = parts.filter((p) => p.functionCall).slice(0, MAX_CALLS_PER_ROUND);
    if (calls.length && !last) {
      contents.push(cand.content); // as returned, so Gemini's thought signatures go back with it
      const responses = [];
      for (const c of calls) {
        const out = await run(c.functionCall.name, parseArgs(c.functionCall.args));
        lookups++;
        responses.push({ functionResponse: { name: c.functionCall.name, response: { result: out } } });
      }
      contents.push({ role: "user", parts: responses });
      continue;
    }
    return { text: parts.filter((p) => !p.thought && p.text).map((p) => p.text).join(""), model, lookups };
  }
  return { text: "", model, lookups };
}
async function geminiTools(system, messages, opts) {
  let last;
  for (const model of GEMINI_MODELS()) {
    if (opts.end - Date.now() < 2500) break;
    if (isResting(`reason:${model}`)) continue;
    const use = tally("reasonGemini");
    try { return await geminiToolsOnce(model, system, messages, opts, use); }
    catch (e) { last = e; console.error("reasoner:", e.message); if (e.name === "TimeoutError" || e.code === "timeout") break; }
    finally { await use.save(); }
  }
  throw last || Object.assign(new Error("Gemini tools: no time left"), { code: "timeout" });
}

/**
 * The second look with lookups. `tools`: [{ name, description, parameters (JSON schema) }]; `run(name, args)`
 * returns a small JSON-able result. At most `maxRounds` rounds of lookups (several at once are fine), then the model must
 * answer: each round is one more request with the whole prompt, and Groq's free plan takes about two of those a minute.
 * Returns the model's raw text (JSON expected) or null, like reason().
 */
export async function reasonWithTools(system, messages, { tools, run, timeoutMs = 22000, maxRounds = 1 } = {}) {
  if (!reasonerEnabled() || !(await underCap())) return null;
  const end = Date.now() + timeoutMs;
  const viaGroq = async (...a) => { const use = tally("reasonGroq"); try { return await groqTools(...a, use); } finally { await saveGroq(use); } };
  const tries = [...(await groqReady() ? [viaGroq] : []), ...(geminiKey() ? [geminiTools] : [])];
  for (const call of tries) {
    if (end - Date.now() < 3000) break;
    const t0 = Date.now();
    try {
      const r = await call(system, messages, { tools, run, end, maxRounds });
      if (r.text && r.text.includes("{")) { await note(r.model, true, null, Date.now() - t0, r.lookups); return r.text; }
    } catch (e) { console.error("reasoner:", e.message); }
  }
  // Lookups didn't work this time: the plain second look, in the time that's left.
  return plain(system, messages, end);
}

/** The note added to the instructions for the second look. */
export const SECOND_LOOK = `

SECOND LOOK: a quick first reading couldn't turn part of this request into filters (listed below). Think it
through carefully: map each wish onto the allowed keys when a key really fits (synonyms, Spanish, indirect
wording such as "room for my boat" -> boatDock, "no stairs" -> stories single);
keep the parts that fit; for wishes no key covers, fill "unsupported" (with "needs") and "phrases" for anything a
listing description could mention (features, condition, financing or sale terms). Never guess a filter that
changes the meaning, never add a filter the buyer didn't ask for, and keep every fair-housing rule.`;

/** Added to the second look when the model can make lookups. */
export const LOOKUPS = `

LOOKUPS: before you answer you can call count_descriptions (how many listing descriptions use given phrases)
and count_homes (about how many homes a set of filters returns). You get one round: ask for everything you want to
check at once, up to four lookups. Use them: for each wish no
filter covers, try the wording a listing agent would write and keep the phrases that listings really use
(for example "assumable" or "seller financing"); before you add a "keyword", check it doesn't leave 0 homes
together with the other filters. Then reply with the ONE JSON object, as above, and nothing else.`;
