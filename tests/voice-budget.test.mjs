// Voice notes stay inside Groq's free plan (netlify/lib/voice.mjs): recordings and minutes, per hour, day and person, and what
// Groq itself says about waiting. A stand-in for Groq; the clock is moved, never waited for.
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "voice-"));
process.env.GROQ_API_KEY = "k"; delete process.env.GROQ_API_BASE;
const { transcribe, voiceStatus } = await import("../netlify/lib/voice.mjs");
const realFetch = globalThis.fetch, realNow = Date.now;
after(() => { globalThis.fetch = realFetch; Date.now = realNow; });
const noon = Date.parse("2026-12-23T17:00:00Z");
let calls = 0;
const groq = (body, status = 200, headers = {}) => { globalThis.fetch = async () => { calls++; return new Response(JSON.stringify(body), { status, headers }); }; };
const at = (sec) => { Date.now = () => noon + sec * 1e3; };
const webm = Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, ...Array(40).fill(1)]);
const say = (who, seconds, o) => transcribe(who, webm, { seconds, ...o });
beforeEach(() => { rmSync(join(dir, "voice"), { recursive: true, force: true }); calls = 0; at(0); });

test("seconds are counted by the recording's real length, at least 10 as Groq does", async () => {
  groq({ text: "hello", duration: 4.2 }); await say("a", 5);
  groq({ text: "hello", duration: 61.4 }); at(1); await say("a", 20); // the page said less than it was
  const s = await voiceStatus();
  assert.deepEqual([s.used, s.sec, s.hourSec, s.ok], [2, 72, 72, 2]);
});
test("30 minutes in an hour: the next one waits until enough of the hour has passed, and nothing is sent", async () => {
  groq({ text: "hello", duration: 90 });
  for (let i = 0; i < 20; i++) { at(i * 10); assert.equal((await say(`p${i % 5}`, 90)).status, 200); }
  at(200); calls = 0;
  const r = await say("z", 90);
  assert.deepEqual([r.status, r.body.wait, calls], [429, 3400, 0]);
  at(3601); assert.equal((await say("z", 90)).status, 200);
});
test("10 recordings a minute", async () => {
  groq({ text: "hello", duration: 10 });
  for (let i = 0; i < 10; i++) { at(i); await say("a", 10); }
  at(12); const r = await say("b", 10);
  assert.deepEqual([r.status, r.body.wait], [429, 48]);
  at(61); assert.equal((await say("b", 10)).status, 200);
});
test("one person: 20 minutes or 40 recordings a day", async () => {
  groq({ text: "hello", duration: 90 });
  let n = 0; for (let i = 0; i < 20; i++) { at(i * 300); if ((await say("a", 90)).status === 200) n++; }
  assert.equal(n, 13); // 13 x 90 s = 19.5 minutes
  assert.match((await say("a", 90)).body.error, /all the voice notes for today/);
  assert.equal((await say("b", 90)).status, 200);
});
test("Groq busy: everyone waits as long as it says, and nobody's day is used", async () => {
  groq({}, 429, { "retry-after": "25" });
  const r = await say("a", 30);
  assert.deepEqual([r.status, r.body.wait], [429, 25]);
  at(5); calls = 0; assert.deepEqual([(await say("b", 30)).body.wait, calls], [20, 0]);
  const s = await voiceStatus(); assert.deepEqual([s.used, s.sec, s.limited], [0, 0, 1]);
  groq({ text: "hello", duration: 30 }); at(26); assert.equal((await say("a", 30)).status, 200);
});
test("the monthly spending limit isn't the recording's fault: off for now, so the phone keeps the clip", async () => {
  groq({ error: { code: "blocked_api_access" } }, 400);
  const r = await say("a", 30);
  assert.deepEqual([r.status, r.body.wait], [503, 3600]);
  assert.equal((await voiceStatus()).lastCode, "spending limit");
  rmSync(join(dir, "voice"), { recursive: true, force: true });
  groq({ error: { code: "invalid_request" } }, 400);
  assert.equal((await say("a", 30)).status, 415);
});
test("something went wrong on the way: the turn is given back", async () => {
  groq({}, 500); assert.equal((await say("a", 30)).status, 502);
  globalThis.fetch = async () => { throw new TypeError("fetch failed"); }; await say("a", 30);
  const s = await voiceStatus(); assert.deepEqual([s.used, s.sec, s.failed], [0, 0, 2]);
});
test("Admin's AI table adds up", async () => {
  const { aiReport } = await import("../netlify/lib/ai-report.mjs");
  groq({ text: "hello", duration: 60 }); await say("a", 60);
  const { record } = await import("../netlify/lib/insights.mjs");
  for (const how of ["text", "phrase", "ai", "nonsense"]) await record({ kind: "search", f: { q: "Miami" }, how });
  const r = await aiReport(30), row = (n) => r.rows.find((x) => x.name === n);
  assert.deepEqual([row("Voice recordings").used, row("Voice minutes today").used, row("Voice minutes this hour").limit], [1, 1, 30]);
  assert.deepEqual(r.searches, { total: 3, noAi: 2, failed: 0 });
  assert.equal(r.voice.seconds, 60);
});
