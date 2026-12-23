// Voice notes for the tour journal: a short recording becomes text with Groq's free Whisper model. The recording is
// passed on and forgotten: never stored, never logged, and neither are the words (they go back to the buyer's page).
// Groq gets the audio only, with no name, email, account or address. Its terms say it doesn't train on API inputs.
//
// The free plan's limits are shared by the whole site (Dec 23, 2026: 100 recordings and 2 hours of audio a day, 10
// recordings a minute), so there is a cap per person and one for the site. A buyer talking their way through a tour uses
// one per clip; clips that don't fit today wait on their phone (js/clips.js).
// Environment (Netlify): GROQ_API_KEY (the one the AI search's second look uses), VOICE_MODEL, VOICE_DAILY_LIMIT and
// VOICE_PER_USER (all but the key optional).
import { getJSON, updateJSON, flDay } from "./store.mjs";

const key = () => (process.env.GROQ_API_KEY || "").trim();
const API = () => process.env.GROQ_API_BASE || "https://api.groq.com";
const MODEL = () => process.env.VOICE_MODEL || "whisper-large-v3-turbo";
const DAILY = () => Number(process.env.VOICE_DAILY_LIMIT) || 100;
const PER_USER = () => Number(process.env.VOICE_PER_USER) || 40;
export const MAX_AUDIO = 4 * 1024 * 1024; // 2 minutes is about 0.5 MB on Android and 2 MB on an iPhone

export const voiceEnabled = () => Boolean(key());

/** What kind of recording these bytes are (what phones and browsers make), or null. */
export function audioKind(bytes) {
  const s = String.fromCharCode(...bytes.subarray(0, 12));
  if (s.startsWith("\x1A\x45\xDF\xA3")) return { ext: "webm", type: "audio/webm" };
  if (s.slice(4, 8) === "ftyp") return { ext: "m4a", type: "audio/mp4" };
  if (s.startsWith("OggS")) return { ext: "ogg", type: "audio/ogg" };
  if (s.startsWith("RIFF") && s.slice(8, 12) === "WAVE") return { ext: "wav", type: "audio/wav" };
  return null;
}

/** The words, without the parts where nobody spoke (Whisper writes things like "Thank you." for silence). */
export function spokenText(data) {
  if (!Array.isArray(data?.segments)) return String(data?.text || "").trim();
  return data.segments
    .filter((s) => !(s.no_speech_prob > 0.85 || (s.no_speech_prob > 0.5 && s.avg_logprob < -0.7)))
    .map((s) => String(s.text || "").trim()).filter(Boolean).join(" ").trim();
}

const usageKey = () => `voice/usage-${flDay()}`;
async function takeTurn(userId) {
  let over = null;
  await updateJSON(usageKey(), (now) => {
    const u = now || { total: 0, by: {} };
    over = (u.by[userId] || 0) >= PER_USER() ? "user" : u.total >= DAILY() ? "site" : null;
    if (over) return undefined;
    u.total += 1; u.by[userId] = (u.by[userId] || 0) + 1;
    return u;
  }).catch(() => {});
  return over;
}
/** Groq was too busy to take it: that doesn't use up anyone's day. */
const giveBack = (userId) => updateJSON(usageKey(), (u) => {
  if (!u?.by?.[userId]) return undefined;
  u.total -= 1; u.by[userId] -= 1;
  return u;
}).catch(() => {});
/** Today's tally for the admin page (counts and error codes only). */
async function note(ok, code = null) {
  await updateJSON(`voice/results-${flDay()}`, (now) => {
    const r = now || { ok: 0, failed: 0 };
    r[ok ? "ok" : "failed"] += 1;
    if (code) r.lastCode = code;
    return r;
  }).catch(() => {});
}
export async function voiceStatus() {
  const r = (await getJSON(`voice/results-${flDay()}`).catch(() => null)) || { ok: 0, failed: 0 };
  return { enabled: voiceEnabled(), ok: r.ok, failed: r.failed, lastCode: r.lastCode || null, dailyLimit: DAILY() };
}

const fail = (status, error) => ({ status, body: { error } });
/** Turns one recording into text: { status, body: { text } | { error } }. */
export async function transcribe(userId, bytes, { timeoutMs = 20000 } = {}) {
  if (!voiceEnabled()) return fail(503, "Voice notes are off right now. You can type your note, or use the microphone on your keyboard.");
  if (!bytes?.length) return fail(400, "The recording was empty. Please try again.");
  if (bytes.length > MAX_AUDIO) return fail(413, "That recording is too long. Keep it under 2 minutes.");
  const kind = audioKind(bytes);
  if (!kind) return fail(415, "This browser's recording can't be read. Please type your note.");
  const over = await takeTurn(userId);
  if (over) return fail(429, over === "user" ? "That's all the voice notes for today. You can still type." : "Voice notes are busy today. You can still type.");
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: kind.type }), `note.${kind.ext}`);
  form.append("model", MODEL());
  form.append("response_format", "verbose_json");
  form.append("temperature", "0");
  try {
    const res = await fetch(`${API()}/openai/v1/audio/transcriptions`, {
      method: "POST", headers: { Authorization: `Bearer ${key()}` }, body: form, signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 429) { await Promise.all([note(false, 429), giveBack(userId)]); return fail(429, "Voice notes are busy right now. Try again in a minute."); }
    if (res.status === 400) { await note(false, 400); return fail(415, "This browser's recording can't be read. Please type your note."); }
    if (!res.ok) { await note(false, res.status); return fail(502, "Couldn't turn that into text. Please try again."); }
    const text = spokenText(await res.json());
    await note(true);
    return text ? { status: 200, body: { text } } : fail(422, "We didn't hear any words. Hold the phone closer and try again.");
  } catch (e) {
    await note(false, e.name === "TimeoutError" ? "timeout" : "network");
    return fail(502, "Couldn't turn that into text. Please try again.");
  }
}
