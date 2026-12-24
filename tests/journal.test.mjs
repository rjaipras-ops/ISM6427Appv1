// The private tour journal (js/journal.js, netlify/lib/journal.mjs, netlify/functions/journal.mjs) and its voice notes
// (netlify/lib/voice.mjs), with a stand-in for Groq.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "journal-"));
process.env.SESSION_SECRET ||= "test-secret-for-the-journal-tests-only";
delete process.env.GROQ_API_BASE; // a stand-in left set by local testing must not change these tests
const { cleanTour, mergeTours, noteParts, reviewFrom, NOTE_KEEP, MAX_TOURS } = await import("../js/journal.js");
const { saveTours, getTours } = await import("../netlify/lib/journal.mjs");
const voice = await import("../netlify/lib/voice.mjs");
const realFetch = globalThis.fetch;
after(() => { globalThis.fetch = realFetch; });
const now = Date.now();
const { flDay, getJSON } = await import("../netlify/lib/store.mjs");
const T = (id, at, more = {}) => ({ id, at, address: "1 Main St, Boca Raton, FL 33432", toured: "2026-12-20", note: "", ...more });

test("an entry keeps only what the journal knows", () => {
  const t = cleanTour(T("A1", now, { decision: "passed", why: ["Noise", "The neighbors"], rating: 4, evil: 1, note: "x".repeat(NOTE_KEEP + 50) }));
  assert.deepEqual(Object.keys(t).sort(), ["address", "at", "decision", "id", "note", "rating", "toured", "why"]);
  assert.deepEqual(t.why, ["Noise"]);
  assert.equal(t.note.length, NOTE_KEEP);
  assert.deepEqual(cleanTour(T("A1", now, { decision: "shortlist", why: ["Noise"] })).why, [], "reasons go with Passed only");
  for (const bad of [null, {}, { id: "../x", at: now }, { id: "A1" }, { id: "A1", at: "soon" }]) assert.equal(cleanTour(bad), null);
  assert.equal(cleanTour(T("A1", now, { rating: 9, decision: "constructor", toured: "yesterday" })).rating, null);
  assert.ok(cleanTour(T("A1", now + 864e5)).at <= Date.now() + 61e3, "a phone clock running ahead doesn't win forever");
});

test("two devices: the newest version of each home wins, and a removed home stays removed", () => {
  const phone = [T("A1", now - 100, { note: "new" }), T("B2", now - 500)], laptop = [T("A1", now - 900, { note: "old" }), { id: "B2", gone: true, at: now - 50 }, T("C3", now - 10)];
  for (const m of [mergeTours(phone, laptop), mergeTours(laptop, phone)]) {
    assert.deepEqual(m.filter((t) => !t.gone).map((t) => t.id), ["C3", "A1"]);
    assert.equal(m.find((t) => t.id === "A1").note, "new");
    assert.ok(m.find((t) => t.id === "B2").gone);
  }
  assert.equal(mergeTours([{ id: "B2", gone: true, at: now - 100 * 864e5 }], []).length, 0, "old removals are forgotten");
  assert.equal(mergeTours(Array.from({ length: MAX_TOURS + 9 }, (_, i) => T(`L${i}`, now - i)), []).length, MAX_TOURS);
});

test("the account's copy: merged, and each account sees only its own", async () => {
  await saveTours("g_one", [T("A1", now - 5, { note: "mine" })]);
  await saveTours("g_one", [T("B2", now - 4)]);
  assert.deepEqual((await getTours("g_one")).map((t) => t.id), ["B2", "A1"]);
  assert.deepEqual(await getTours("g_two"), []);
});

test("the journal needs a session, from this site", async () => {
  const fn = (await import("../netlify/functions/journal.mjs")).default, vfn = (await import("../netlify/functions/journal-voice.mjs")).default;
  const url = "https://itoured.com/api/journal";
  assert.equal((await fn(new Request(url))).status, 401);
  assert.equal((await fn(new Request(url, { method: "POST", body: '{"tours":[]}' }))).status, 401);
  assert.equal((await vfn(new Request(url + "/voice", { method: "POST", body: "x" }))).status, 401);
  assert.equal((await vfn(new Request(url + "/voice", { method: "POST", body: "x", headers: { Origin: "https://evil.example" } }))).status, 403);
});

test("a note splits into the sentences to share; the first short one is the headline", () => {
  assert.deepEqual(noteParts("Loved the kitchen. Roof looks old!  2.5 baths, near St. Lucie West.\nQuiet street"), ["Loved the kitchen.", "Roof looks old!", "2.5 baths, near St. Lucie West.", "Quiet street"]);
  const r = reviewFrom({ toured: "2026-12-20", rating: 4 }, ["Ok.", "Loved the kitchen.", "Roof looks old!"]);
  assert.deepEqual(r, { tourDate: "2026-12-20", rating: null, title: "Loved the kitchen.", body: "Ok. Roof looks old!" });
  assert.equal(reviewFrom({ rating: 4 }, [], { rating: true }).rating, 4);
  assert.equal(reviewFrom({}, ["x".repeat(200)]).title, "");
});

const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...new Array(2000).fill(1)]);
const groq = (reply, status = 200) => { const calls = []; globalThis.fetch = async (url, opts) => { calls.push({ url: String(url), opts }); return new Response(JSON.stringify(reply), { status }); }; return calls; };

test("voice: sends only the recording, returns the words, skips silence", async () => {
  delete process.env.GROQ_API_KEY;
  assert.equal((await voice.transcribe("u1", webm)).status, 503, "off without a key");
  process.env.GROQ_API_KEY = "test-key";
  const seg = (text, no_speech_prob, avg_logprob = -0.2) => ({ text, no_speech_prob, avg_logprob });
  const calls = groq({ text: "x", segments: [seg(" Loved the kitchen.", 0.01), seg(" Thank you.", 0.95), seg(" Old roof.", 0.6, -0.3)] });
  assert.deepEqual(await voice.transcribe("u1", webm), { status: 200, body: { text: "Loved the kitchen. Old roof." } });
  const { url, opts } = calls[0];
  assert.equal(url, "https://api.groq.com/openai/v1/audio/transcriptions");
  assert.deepEqual([...opts.body.keys()].sort(), ["file", "model", "response_format", "temperature"], "nothing about who or which home");
  assert.equal(opts.body.get("file").name, "note.webm");
  groq({ text: " Thank you.", segments: [seg(" Thank you.", 0.97)] });
  assert.equal((await voice.transcribe("u1", webm)).status, 422);
});

test("voice: what phones record is recognized, anything else is refused before it's sent", async () => {
  const b = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
  assert.equal(voice.audioKind(b("\0\0\0\x1cftypiso5....")).ext, "m4a");
  assert.equal(voice.audioKind(b("OggS............")).ext, "ogg");
  const calls = groq({ text: "hi" });
  assert.equal((await voice.transcribe("u1", b("<html>hello there"))).status, 415);
  assert.equal((await voice.transcribe("u1", new Uint8Array(0))).status, 400);
  assert.equal((await voice.transcribe("u1", new Uint8Array(voice.MAX_AUDIO + 1))).status, 413);
  assert.equal(calls.length, 0);
});

test("voice: a failure says so in plain words and counts for the admin page; daily caps hold", async () => {
  groq({ error: "nope" }, 500);
  const r = await voice.transcribe("u2", webm);
  assert.equal(r.status, 502); assert.match(r.body.error, /try again/i);
  const s = await voice.voiceStatus();
  assert.equal(s.failed, 1); assert.equal(s.lastCode, 500);
  process.env.VOICE_PER_USER = "2";
  groq({ text: "hello" });
  assert.equal((await voice.transcribe("u3", webm)).status, 200);
  assert.equal((await voice.transcribe("u3", webm)).status, 200);
  assert.equal((await voice.transcribe("u3", webm)).status, 429);
  process.env.VOICE_DAILY_LIMIT = "1";
  assert.equal((await voice.transcribe("u4", webm)).status, 429);
  delete process.env.VOICE_PER_USER; delete process.env.VOICE_DAILY_LIMIT;
});

test("the recording and the words are never stored", () => {
  const dir = process.env.IDX_CACHE_DIR, all = readdirSync(join(dir, "voice")).map((f) => readFileSync(join(dir, "voice", f), "utf8")).join("");
  assert.doesNotMatch(all, /kitchen|hello/i);
});

test("the privacy page describes the journal and voice notes, and every message has Spanish", async () => {
  const p = readFileSync("privacy.html", "utf8");
  assert.match(p, /My tours \(your private tour notes\)/); assert.match(p, /We don't keep the recording/);
  const { ES } = await import("../js/i18n-es.js");
  const src = readFileSync("netlify/lib/voice.mjs", "utf8");
  const said = [...src.matchAll(/fail\(\d+, (?:over === "user" \? )?"([^"]+)"(?: : "([^"]+)")?/g)].flatMap((m) => [m[1], m[2]].filter(Boolean));
  assert.ok(said.length >= 7);
  for (const m of said) assert.ok(ES[m], m);
});

test("voice: when Groq is busy, nobody's day is used up", async () => {
  groq({}, 429);
  const day = `voice/usage-${flDay()}`, was = (await getJSON(day))?.by?.busy || 0;
  assert.equal((await voice.transcribe("busy", webm)).status, 429);
  assert.equal((await getJSON(day)).by.busy, was);
});
