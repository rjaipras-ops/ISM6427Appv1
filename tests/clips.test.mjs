// Talking while touring (js/clips.js, js/journal.js): nothing said is lost, and it goes to the right home, room and account.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addSaid, saidFits, noteParts, reviewFrom, NOTE_KEEP } from "../js/journal.js";
import { clipSender } from "../js/clips.js";

test("what's said goes under its room, and nothing already there is lost", () => {
  let n = addSaid("", "Loved the light", "Kitchen");
  n = addSaid(n, "Two car garage.");
  n = addSaid(n, " The oven is old. ", "Kitchen");
  assert.equal(n, "Kitchen: Loved the light. The oven is old.\nTwo car garage.");
  assert.equal(addSaid("typed by hand", "Huele a humedad.", "Baños"), "typed by hand\nBaños: Huele a humedad.");
  assert.equal(addSaid("x", "  "), "x");
  assert.equal(addSaid("a".repeat(NOTE_KEEP), "more").length, NOTE_KEEP);
});

test("each sentence to share says its room; the review says it once", () => {
  const parts = noteParts("Kitchen: Bright and new. The oven is old. Loud fan!\nQuiet street. Near St. Lucie West.\nSize: about right");
  assert.deepEqual(parts, ["Kitchen: Bright and new.", "Kitchen: The oven is old.", "Kitchen: Loud fan!", "Quiet street.", "Near St. Lucie West.", "Size: about right"]);
  const r = reviewFrom({}, parts.slice(0, 4));
  assert.equal(r.title, "Kitchen: Bright and new.");
  assert.equal(r.body, "Kitchen: The oven is old. Loud fan! Quiet street.");
});

const clip = (id, who = "ann", home = "H1") => ({ id, who, home: { id: home }, room: "", at: 1, type: "audio/webm", data: new ArrayBuffer(4) });
function setup(clips, answers, me = "ann", gone = []) {
  const s = { clips, notes: [], problems: [], waits: [], me, calls: 0 };
  s.send = clipSender({
    list: async (who) => s.clips.filter((c) => c.who === who), drop: async (id) => { s.clips = s.clips.filter((c) => c.id !== id); },
    hold: async (c) => { s.clips = s.clips.map((x) => (x.id === c.id ? c : x)); },
    toText: async () => { s.calls++; const a = answers.shift(); if (typeof a === "function") return a(s); if (a instanceof Error) throw a; return a; },
    wanted: (c) => (c.who !== s.me ? null : !gone.includes(c.home.id)),
    add: (c, t) => s.notes.push(`${c.home.id} ${t}`), changed: (c, p) => { if (p) s.problems.push(p); },
    wait: (f, ms) => { s.waits.push(ms); return 1; }, stop: () => {},
  });
  return s;
}
const err = (status) => Object.assign(new Error(`e${status}`), { status });

test("no signal, a busy service or a used-up day: the clips stay and are tried again", async () => {
  const s = setup([clip("1"), clip("2")], [err(undefined), err(502), err(429), "one", "two"]);
  for (let i = 0; i < 3; i++) { assert.equal(await s.send("ann"), false); assert.equal(s.clips.length, 2); }
  assert.deepEqual(s.waits, [20e3, 60e3, 15 * 60e3]);
  assert.equal(await s.send("ann"), true);
  assert.deepEqual([s.notes, s.clips], [["H1 one", "H1 two"], []]);
});
test("a clip with no words in it goes, and doesn't hold up the next one", async () => {
  const s = setup([clip("1"), clip("2")], [err(422), "two"]);
  assert.equal(await s.send("ann"), true);
  assert.deepEqual([s.notes, s.problems, s.clips], [["H1 two"], ["e422"], []]);
});
test("asked twice at once: each clip is written down once, also one added meanwhile", async () => {
  const s = setup([clip("1")], [(x) => { x.clips.push(clip("2")); return "one"; }, "two"]);
  await Promise.all([s.send("ann"), s.send("ann"), s.send("ann")]);
  assert.deepEqual([s.notes, s.calls], [["H1 one", "H1 two"], 2]);
});
test("never to another account, never for a removed home", async () => {
  const other = setup([clip("1", "ann")], ["x"], "bob");
  assert.equal(await other.send("bob"), true);
  assert.equal(await other.send("ann"), false);
  assert.deepEqual([other.calls, other.clips.length], [0, 1]);
  const switched = setup([clip("1")], [(s) => { s.me = "bob"; return "secret"; }]);
  await switched.send("ann");
  assert.deepEqual([switched.notes, switched.clips.length], [[], 1]);
  const gone = setup([clip("1", "ann", "H9"), clip("2")], ["two"], "ann", ["H9"]);
  await gone.send("ann");
  assert.deepEqual([gone.notes, gone.calls], [["H1 two"], 1]);
});
test("busy: waits as long as the service says, and the page can offer typing meanwhile", async () => {
  const s = setup([clip("1")], [Object.assign(err(429), { wait: 42 }), Object.assign(err(503), { wait: 9e9 }), "one"]);
  await s.send("ann"); assert.deepEqual([s.waits, s.send.busy], [[42e3], true]);
  await s.send("ann"); assert.deepEqual([s.waits[1], s.clips.length], [3600e3, 1]); // off for now: the clip stays
  await s.send("ann"); assert.deepEqual([s.notes, s.send.busy], [["H1 one"], false]);
});

/* ---------- the third outside audit (Dec 24, 2026): a recording goes only once its words are kept ---------- */
function notes(clips, start = "") { // like setup(), with a real note, storage that can be full, and the words kept with the clip
  const s = { clips, note: start, safe: true, waits: [], heard: 0, said: new Set() };
  s.send = clipSender({
    list: async () => [...s.clips].sort((a, b) => a.id - b.id), drop: async (id) => { s.clips = s.clips.filter((c) => c.id !== id); }, hold: async (c) => { s.clips = [...s.clips.filter((x) => x.id !== c.id), c]; },
    toText: async () => `${++s.heard} ` + "word ".repeat(100).trim(), wanted: () => true, changed: () => {}, wait: (f, ms) => { s.waits.push(ms); return 1; }, stop: () => {},
    said: (id) => s.said.has(id),
    add: async (c, t) => { if (!s.said.has(c.id)) { if (!saidFits(s.note, t, c.room)) return "full"; s.note = addSaid(s.note, t, c.room); s.said.add(c.id); } return s.safe ? null : "unsaved"; },
  });
  return s;
}
test("no room left in the note: nothing is cut off, the words wait, and go in once there's room, without asking again", async () => {
  const s = notes([clip("1"), clip("2"), clip("3")], "x".repeat(7600)); // room for none of them
  assert.equal(await s.send("ann"), false);
  assert.equal(s.note.length, 7600);
  assert.deepEqual(s.clips.map((c) => [c.id, c.why, c.data, c.text.length]), [["1", "full", null, 501], ["2", "full", null, 501], ["3", "full", null, 501]]);
  s.note = "x".repeat(6900); // shortened: two fit now
  assert.equal(await s.send("ann"), false);
  assert.match(s.note, /\n1 word[^]*\n2 word/); assert.deepEqual(s.clips.map((c) => c.id), ["3"]);
  s.note = ""; assert.equal(await s.send("ann"), true);
  assert.deepEqual([s.clips.length, s.heard], [0, 3]);
});
test("neither the browser nor the account could save the words: the clip keeps them, and they're written once", async () => {
  const s = notes([clip("1")]); s.safe = false;
  assert.equal(await s.send("ann"), false);
  assert.deepEqual([s.clips[0].why, s.waits], ["unsaved", [60e3]]);
  s.safe = true; assert.equal(await s.send("ann"), true); // later, on the same page: not twice
  assert.equal(s.note.match(/1 word/g).length, 1); assert.equal(s.clips.length, 0);
  const again = notes([clip("1")]); again.safe = false; await again.send("ann");
  again.note = ""; again.said.clear(); again.safe = true; // the page was closed: what was only in memory is gone
  assert.equal(await again.send("ann"), true); assert.match(again.note, /1 word/); assert.equal(again.heard, 1);
});
