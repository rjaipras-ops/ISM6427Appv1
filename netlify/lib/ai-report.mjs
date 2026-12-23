// The AI table on Admin > Search insights: today's use of each AI service against its limit, what the month would have cost on
// paid plans, and whether the AI is needed at all. Totals only: nothing about any one visitor, search or note.
import { getJSON, flDay } from "./store.mjs";
import { today, useOn } from "./ai-usage.mjs";
import { aiSearchStatus } from "./ai-search.mjs";
import { assistantStatus } from "./assistant.mjs";
import { reasonerStatus } from "./reasoner.mjs";
import { draftStatus } from "./leads.mjs";
import { voiceStatus, usageKey, VOICE_HOUR_USD } from "./voice.mjs";
import { summary } from "./insights.mjs";
import { visitSummary } from "./journey.mjs";

const minutes = (sec) => Math.round(sec / 6) / 10;

export async function aiReport(days = 30) {
  const day = flDay(), month = Array.from({ length: Number(day.slice(8)) }, (_, i) => `${day.slice(0, 8)}${String(i + 1).padStart(2, "0")}`);
  const [use, search, chat, reason, drafts, voice, ins, visits, uses, voices] = await Promise.all([today(), aiSearchStatus(), assistantStatus(), reasonerStatus(), draftStatus(), voiceStatus(),
    summary(days), visitSummary(days), Promise.all(month.map(useOn)), Promise.all(month.map((d) => getJSON(usageKey(d)).catch(() => null)))]);
  const row = (name, used, limit, u = {}, unit = "") => ({ name, used, limit, unit, requests: u.requests ?? null, failed: u.failed || 0, limited: u.limited || 0 });
  const rows = [
    row("AI search", search.used, search.dailyLimit, use.search || { requests: 0 }),
    row("Mari, the chat assistant", chat.used, chat.dailyLimit, use.chat || { requests: 0 }),
    ...(reason.groqRequests ? [row("Reasoning on Groq", use.reasonGroq?.requests || 0, reason.groqRequests, use.reasonGroq || { requests: 0 })] : []),
    row("Second looks, all models", reason.today, reason.dailyLimit, use.reasonGemini ? { ...use.reasonGemini, requests: (use.reasonGemini.requests || 0) + (use.reasonGroq?.requests || 0) } : use.reasonGroq || { requests: 0 }),
    row("Lead reply drafts", drafts.used, drafts.dailyLimit, use.leads || { requests: 0 }),
    row("Voice recordings", voice.used, voice.dailyLimit, { requests: voice.ok + voice.failed, failed: voice.failed - voice.limited, limited: voice.limited }),
    row("Voice minutes today", minutes(voice.sec), minutes(voice.dayLimit), {}, "min"),
    row("Voice minutes this hour", minutes(voice.hourSec), minutes(voice.hourLimit), {}, "min"),
  ];
  const sum = (list, f) => list.reduce((n, x) => n + (f(x) || 0), 0);
  const text = sum(uses, (d) => sum(Object.values(d), (x) => x.usd)), audio = (sum(voices, (v) => v?.sec) / 3600) * VOICE_HOUR_USD;
  const how = Object.fromEntries(ins.how), step = (k) => (visits.steps.phone?.[k] || 0) + (visits.steps.computer?.[k] || 0);
  const clips = sum(voices, (v) => v?.ok), notes = step("tourNote");
  return {
    rows, groqLimit: use.reasonGroq?.limit || null, days: ins.days,
    cost: { text: Math.round(text * 100) / 100, voice: Math.round(audio * 100) / 100 },
    searches: { total: sum(Object.values(how), (n) => n), noAi: (how.text || 0) + (how.phrase || 0) + (how.known || 0), failed: how.failed || 0 },
    voice: { clips, seconds: clips ? Math.round(sum(voices, (v) => v?.heard) / clips) : null },
    tours: { notes, again: step("tourAgain"), noteReviews: step("noteReview"), voiceReviews: step("voiceReview") },
  };
}
