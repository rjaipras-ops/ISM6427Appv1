// The tour journal ("My tours"): a buyer's private notes on the homes they toured. The rules shared by the page
// (js/store.js keeps the notes, js/tours.js shows them) and the server (netlify/lib/journal.mjs).
//
// One entry per home:
//   { id, address, toured: "2026-12-20", decision, rating, why: [...], note, at }
// `at` is when it last changed: when two devices have different versions, the newest one wins. A removed entry
// stays for a while as { id, gone: true, at }, so another device doesn't bring it back.
// The home itself is only an id and its address; price, size and photos always come from the live listing.

export const DECISIONS = { shortlist: "Shortlist", revisit: "Revisit", undecided: "Undecided", passed: "Passed" };
// About the home, the price and the street only: never the people nearby (fair housing).
export const PASS_REASONS = ["Price", "Monthly cost", "Location", "Condition", "Layout", "Too small", "Noise", "HOA rules"];
export const NOTE_MAX = 4000, NOTE_KEEP = 2 * NOTE_MAX, MAX_TOURS = 300, MAX_COMPARE = 4;
const GONE_DAYS = 90;

const validId = (id) => typeof id === "string" && id.length > 0 && id.length <= 40 && /^[A-Za-z0-9_.-]+$/.test(id);
const oneLine = (s, max) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** An entry with only the fields and answers the journal knows, or null. */
export function cleanTour(x, now = Date.now()) {
  if (!x || typeof x !== "object" || !validId(x.id)) return null;
  const at = Math.min(Number(x.at) || 0, now + 60e3); // (a phone whose clock runs ahead mustn't win forever)
  if (at <= 0) return null;
  if (x.gone) return now - at < GONE_DAYS * 864e5 ? { id: x.id, gone: true, at } : null;
  const decision = Object.hasOwn(DECISIONS, x.decision) ? x.decision : null;
  const rating = Number.isInteger(x.rating) && x.rating >= 1 && x.rating <= 5 ? x.rating : null;
  return {
    id: x.id, address: oneLine(x.address, 160), at, decision, rating,
    toured: /^\d{4}-\d{2}-\d{2}$/.test(x.toured) ? x.toured : null,
    why: decision === "passed" && Array.isArray(x.why) ? PASS_REASONS.filter((r) => x.why.includes(r)) : [],
    note: String(x.note ?? "").slice(0, NOTE_KEEP), // (two devices' notes joined can be longer than one typed note)
  };
}

/** Both lists as one: the newest version of each home, newest changes first. */
export function mergeTours(a, b, now = Date.now()) {
  const out = new Map();
  for (const x of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    const t = cleanTour(x, now), have = t && out.get(t.id);
    if (t && (!have || t.at > have.at)) out.set(t.id, t);
  }
  const all = [...out.values()].sort((x, y) => y.at - x.at);
  return [...all.filter((t) => !t.gone).slice(0, MAX_TOURS), ...all.filter((t) => t.gone).slice(0, MAX_TOURS)];
}

/** Two versions of one note, written without knowing of each other: nothing of either is dropped. */
export function joinNotes(a, b) {
  const x = String(a || "").trim(), y = String(b || "").trim();
  return x.includes(y) ? x : y.includes(x) ? y : `${x}\n\n${y}`;
}
/**
 * What a device sends, added to the account's notes. Each entry says in `was` which versions of it the device had seen
 * (their `at`). Changed on another device in the meantime: the newest answers win, and both notes are kept.
 */
export function receiveTours(have, changed, now = Date.now()) {
  const mine = new Map(mergeTours(have, [], now).map((t) => [t.id, t]));
  return mergeTours(have, (Array.isArray(changed) ? changed : []).map((x) => {
    const t = cleanTour(x, now), h = t && mine.get(t.id);
    if (!h || h.gone || t.gone || !Array.isArray(x.was) || h.at === t.at || x.was.includes(h.at)) return t;
    const [last, first] = t.at > h.at ? [t, h] : [h, t], note = joinNotes(last.note, first.note);
    return note === last.note ? last : { ...last, note, at: last.at + 1 };
  }), now);
}

/** Does a recording's text still go into the notes? Only for the account it was recorded on, and not when the home was
 *  removed from My tours after the recording started. */
export const voiceWanted = (job, userId, removedAt = 0) => Boolean(job.who) && job.who === userId && !(removedAt >= job.at);

/** A note as separate sentences, to pick the ones to share. */
export function noteParts(note) {
  const parts = String(note || "").replace(/([.!?]+)\s+/g, "$1\n").split("\n").map((s) => s.trim()).filter(Boolean);
  const out = [];
  for (const p of parts) { // "Near St. Lucie" isn't two sentences
    if (out.length && /(?:^|\s)(?:St|Dr|Ave|Rd|Blvd|Mt|Ft|Mr|Mrs|Ms|apt|approx|vs)\.$/i.test(out[out.length - 1])) out[out.length - 1] += ` ${p}`;
    else out.push(p);
  }
  return out;
}

/** The parts someone chose, as the review form's fields: the first short one is the headline, the rest the details. */
export function reviewFrom(tour, parts, { rating = false } = {}) {
  const list = parts.map((p) => p.trim()).filter(Boolean);
  const i = list.findIndex((p) => p.length >= 10 && p.length <= 140);
  return {
    tourDate: tour.toured || null, rating: rating ? tour.rating : null,
    title: i >= 0 ? list[i] : "", body: list.filter((_, n) => n !== i).join(" ").slice(0, 2000),
  };
}
