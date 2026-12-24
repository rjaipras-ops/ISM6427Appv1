// Voice notes for the tour journal: a short recording becomes text with Groq's free Whisper model. The recording is
// passed on and forgotten: never stored, never logged, and neither are the words (they go back to the buyer's page).
// Groq gets the audio only, with no name, email, account or address. Its terms say it doesn't train on API inputs.
//
// The free plan's limits are shared by the whole site (Dec 23, 2026: 100 recordings and 120 minutes of audio a day, 30 minutes
// an hour, 10 recordings a minute). The site counts both and stays inside them, so nobody's recording is sent just to be
// refused; a clip that doesn't fit now waits on the buyer's phone (js/clips.js) and is told when to come back. Per person the
// cap is mostly minutes: someone talking their way through a home makes many short clips.
// Environment (Netlify): GROQ_API_KEY (the one the AI search's second look uses). Optional, for a bigger Groq plan:
// VOICE_DAILY_LIMIT, VOICE_PER_MINUTE, VOICE_MINUTES_DAY, VOICE_MINUTES_HOUR, VOICE_PER_USER, VOICE_USER_MINUTES, VOICE_MODEL.
import { getJSON, updateJSON, flDay } from "./store.mjs";

const key = () => (process.env.GROQ_API_KEY || "").trim();
const API = () => process.env.GROQ_API_BASE || "https://api.groq.com";
const MODEL = () => process.env.VOICE_MODEL || "whisper-large-v3-turbo";
const env = (name, otherwise) => Number(process.env[name]) || otherwise;
const LIMITS = () => ({ clips: env("VOICE_DAILY_LIMIT", 100), perMinute: env("VOICE_PER_MINUTE", 10), day: env("VOICE_MINUTES_DAY", 120) * 60,
  hour: env("VOICE_MINUTES_HOUR", 30) * 60, userClips: env("VOICE_PER_USER", 40), user: env("VOICE_USER_MINUTES", 20) * 60 });
export const MAX_AUDIO = 4 * 1024 * 1024; // 90 seconds is about 0.4 MB on Android and 1.5 MB on an iPhone
export const MAX_SECONDS = 90, LEAST_SECONDS = 10; // Groq counts at least 10 seconds for every recording
export const VOICE_HOUR_USD = 0.04; // its price for an hour of audio on a paid plan (Dec 23, 2026)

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

// One document a day: how many recordings and seconds (in all, and by account), the last hour's [time, seconds], and how they
// went. Counts only, never words or which home. Groq's hour doesn't start over at midnight, so in the first hour of a day the
// document begins with what the day before still has in it.
export const usageKey = (d = flDay()) => `voice/usage-${d}`;
const MIN = 60e3, HOUR = 3600e3;
const empty = () => ({ total: 0, by: {}, sec: 0, bySec: {}, recent: [] });
/** What still counts from before midnight: { recent, until }. */
async function carried(t = Date.now()) {
  const before = flDay(-1 / 24); // the day it was an hour ago
  if (before === flDay()) return {};
  const u = await getJSON(usageKey(before));
  return u ? { recent: (u.recent || []).filter(([at]) => t - at < HOUR), until: u.until || 0 } : {};
}
/** Takes a place for a recording of `sec` seconds: { at, sec }, or { over: "user" | "site" | "busy", wait: seconds }. */
async function takeTurn(userId, sec) {
  const key = usageKey();
  let out = null;
  await carried().then((from) => updateJSON(key, (now) => {
    const u = { ...empty(), ...(now || from) }, L = LIMITS(), t = Date.now();
    u.recent = u.recent.filter(([at]) => t - at < HOUR);
    const inMinute = u.recent.filter(([at]) => t - at < MIN);
    let hour = u.recent.reduce((n, [, s]) => n + s, 0), wait = 0;
    for (const [at, s] of u.recent) { if (hour + sec <= L.hour) break; hour -= s; wait = at + HOUR - t; } // until enough of the hour has passed
    if (inMinute.length >= L.perMinute) wait = Math.max(wait, inMinute[inMinute.length - L.perMinute][0] + MIN - t);
    wait = Math.max(wait, (u.until || 0) - t);
    const over = (u.by[userId] || 0) >= L.userClips || (u.bySec[userId] || 0) + sec > L.user ? "user" : u.total >= L.clips || u.sec + sec > L.day ? "site" : wait > 0 ? "busy" : null;
    if (over) { out = { over, wait: over === "busy" ? Math.ceil(wait / 1e3) : 3600 }; return undefined; }
    out = { at: t, sec, key };
    u.total += 1; u.by[userId] = (u.by[userId] || 0) + 1;
    u.sec += sec; u.bySec[userId] = (u.bySec[userId] || 0) + sec;
    u.recent.push([t, sec]);
    return u;
  })).catch(() => { out = { over: "busy", wait: 60 }; }); // not counted, so not sent: the phone keeps the recording and tries again
  return out;
}
/**
 * How it went. `real`: the recording's true length in seconds. `back`: Groq didn't take it, so it uses up nobody's day.
 * `wait`: Groq said how long to leave it alone.
 */
async function settle(userId, turn, how) {
  await settleDay(userId, turn, how);
  if (turn.key === usageKey()) return; // (midnight passed meanwhile: counted on the day it was sent, and today's document waits too)
  await updateJSON(usageKey(), (now) => (!now ? undefined : { ...now, until: Math.max(now.until || 0, how.wait > 0 ? Date.now() + how.wait * 1e3 : 0),
    recent: how.back ? (now.recent || []).filter(([at, s]) => at !== turn.at || s !== turn.sec) : now.recent || [] })).catch(() => {});
}
const settleDay = (userId, turn, { ok = false, code = null, real = null, back = false, wait = 0 }) => updateJSON(turn.key, (now) => {
  const u = { ...empty(), ...now };
  const i = u.recent.findIndex(([at, s]) => at === turn.at && s === turn.sec), used = back ? 0 : real == null ? turn.sec : Math.max(LEAST_SECONDS, Math.ceil(real));
  if (back) { u.total = Math.max(0, u.total - 1); u.by[userId] = Math.max(0, (u.by[userId] || 0) - 1); }
  u.sec = Math.max(0, u.sec + used - turn.sec); u.bySec[userId] = Math.max(0, (u.bySec[userId] || 0) + used - turn.sec);
  if (i >= 0) { if (back) u.recent.splice(i, 1); else u.recent[i] = [turn.at, used]; }
  u.ok = (u.ok || 0) + (ok ? 1 : 0);
  if (!ok) { if (code === 429) u.limited = (u.limited || 0) + 1; u.failed = (u.failed || 0) + 1; u.lastCode = code; }
  else if (real > 0) u.heard = Math.round((u.heard || 0) + real); // what people really recorded
  if (wait > 0) u.until = Date.now() + wait * 1e3;
  return u;
}).catch(() => {});
export async function voiceStatus() {
  const u = (await getJSON(usageKey()).catch(() => null)) || {}, L = LIMITS();
  return { enabled: voiceEnabled(), ok: u.ok || 0, failed: u.failed || 0, limited: u.limited || 0, lastCode: u.lastCode || null, dailyLimit: L.clips,
    used: u.total || 0, sec: u.sec || 0, dayLimit: L.day, hourSec: (u.recent || []).filter(([at]) => Date.now() - at < HOUR).reduce((n, [, s]) => n + s, 0), hourLimit: L.hour };
}

const fail = (status, error, wait = 0) => ({ status, body: wait ? { error, wait } : { error } }); // wait: seconds until it's worth trying again
/** Turns one recording into text: { status, body: { text } | { error, wait } }. `seconds`: how long the page says it is. */
export async function transcribe(userId, bytes, { timeoutMs = 20000, seconds = 0 } = {}) {
  if (!voiceEnabled()) return fail(503, "Voice notes are off right now. You can type your note, or use the microphone on your keyboard.");
  if (!bytes?.length) return fail(400, "The recording was empty. Please try again.");
  if (bytes.length > MAX_AUDIO) return fail(413, "That recording is too long. Keep it under 90 seconds.");
  const kind = audioKind(bytes);
  if (!kind) return fail(415, "This browser's recording can't be read. Please type your note.");
  const turn = await takeTurn(userId, Math.min(MAX_SECONDS + 10, Math.max(LEAST_SECONDS, Math.ceil(Number(seconds)) || MAX_SECONDS)));
  if (turn.over === "busy") return fail(429, "Voice notes are busy right now. Try again in a minute.", turn.wait);
  if (turn.over) return fail(429, turn.over === "user" ? "That's all the voice notes for today. You can still type." : "Voice notes are busy today. You can still type.", turn.wait);
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: kind.type }), `note.${kind.ext}`);
  form.append("model", MODEL());
  form.append("response_format", "verbose_json");
  form.append("temperature", "0");
  try {
    const res = await fetch(`${API()}/openai/v1/audio/transcriptions`, {
      method: "POST", headers: { Authorization: `Bearer ${key()}` }, body: form, signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 429) {
      const wait = Math.min(3600, Math.max(5, Math.ceil(Number(res.headers.get("retry-after"))) || 60));
      await settle(userId, turn, { code: 429, back: true, wait });
      return fail(429, "Voice notes are busy right now. Try again in a minute.", wait);
    }
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      // Not the recording's fault: the account's monthly spending limit was reached (Groq answers 400 "blocked_api_access"), or the key isn't good.
      const reason = (await res.json().catch(() => null))?.error?.code;
      if (res.status !== 400 || reason === "blocked_api_access") {
        await settle(userId, turn, { code: reason === "blocked_api_access" ? "spending limit" : res.status, back: true, wait: 3600 });
        return fail(503, "Voice notes are off right now. You can type your note, or use the microphone on your keyboard.", 3600);
      }
      await settle(userId, turn, { code: 400 });
      return fail(415, "This browser's recording can't be read. Please type your note.");
    }
    if (!res.ok) { await settle(userId, turn, { code: res.status, back: true }); return fail(502, "Couldn't turn that into text. Please try again."); }
    const data = await res.json(), text = spokenText(data);
    await settle(userId, turn, { ok: true, real: Number(data.duration) || turn.sec });
    return text ? { status: 200, body: { text } } : fail(422, "We didn't hear any words. Hold the phone closer and try again.");
  } catch (e) {
    await settle(userId, turn, { code: e.name === "TimeoutError" ? "timeout" : "network", back: e.name !== "TimeoutError" }); // (after a timeout Groq may have counted it)
    return fail(502, "Couldn't turn that into text. Please try again.");
  }
}
