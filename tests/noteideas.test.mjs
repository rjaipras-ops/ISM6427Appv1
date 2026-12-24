// What a sentence of a tour note is about, guessed on the device (js/noteideas.js), and how it lands in the review form.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { suggest, shareReview, tapsFor, aboutPeople, KINDS } from "../js/noteideas.js";
import { STOOD_OUT } from "../js/reviewer.js";
import { cleanTour } from "../js/journal.js";
import { ES } from "../js/i18n-es.js";

test("the right label, English and Spanish", () => {
  for (const [kind, ...lines] of [
    ["good", "Beautiful kitchen.", "Kitchen: Loved the light.", "Quiet street.", "Bigger than the photos.", "La cocina es hermosa.", "Me encantó el patio.", "Calle muy tranquila."],
    ["odor", "Musty smell.", "Bathrooms: smells like cigarettes", "Baños: Huele a humedad.", "Mal olor en el garaje."],
    ["size", "Smaller backyard.", "The bedrooms are tiny.", "Not enough closets.", "El patio es muy pequeño."],
    ["noise", "Traffic noise.", "You can hear the highway.", "Calle y ruido: Mucho tráfico.", "Not very quiet."],
    ["condition", "The roof looks old.", "Water stains on the ceiling.", "The oven is old.", "Old appliances.", "El techo está viejo.", "Hay goteras.", "Not very clean."],
    ["layout", "Awkward layout."], ["light", "Living room is dark.", "La sala es oscura."], ["cost", "HOA is too high.", "Overpriced."],
  ]) for (const l of lines) assert.equal(suggest(l), kind, l);
});
test("a no turns it around, and what isn't clear stays a note", () => {
  for (const l of ["No smell at all.", "Didn't hear any traffic.", "No water damage.", "Sin olor.", "No se oye ruido."]) assert.equal(suggest(l), "good", l);
  for (const l of ["Beautiful kitchen but an old roof.", "Two car garage.", "Ask about the fence.", "Three bedrooms upstairs."]) assert.equal(suggest(l), "note", l);
  assert.equal(suggest("No odors but the roof is old."), "condition");
});
test("never a label for a sentence about people", () => {
  for (const l of ["Great family friendly area.", "Seems like a safe neighborhood.", "Nice church nearby."]) { assert.equal(suggest(l), "note", l); assert.equal(aboutPeople(l), true, l); }
});
test("into the review form: every sentence once, taps only the form has", () => {
  const items = [["Great natural light in the kitchen.", "good"], ["Quiet street.", "good"], ["Musty smell in the hall.", "odor"], ["Smaller backyard.", "size"], ["Two car garage.", "note"]].map(([text, kind]) => ({ text, kind }));
  const r = shareReview({ toured: "2026-12-20", rating: 4 }, items, { rating: true });
  assert.deepEqual([r.title, r.pros, r.cons, r.body, r.rating], ["Great natural light in the kitchen.", "Quiet street.", "Musty smell in the hall. Smaller backyard.", "Two car garage.", 4]);
  assert.deepEqual(r.tags, ["Great natural light", "Quiet street", "Strong odors", "Smaller than expected"]);
  assert.ok(r.tags.every((t) => STOOD_OUT.includes(t)));
  assert.deepEqual(tapsFor("Quiet street.", "note"), []); // the buyer's label decides
  const long = shareReview({}, [{ text: "Short line here.", kind: "note" }, { text: "x".repeat(200), kind: "odor" }, { text: "Old roof.", kind: "condition" }]);
  assert.deepEqual([long.cons, long.body], ["Old roof.", "x".repeat(200)]);
  assert.deepEqual(shareReview({ toured: "2026-12-20" }, []).title, "");
});
test("labels have Spanish; nothing is sent anywhere; a spoken note stays marked", () => {
  for (const l of [...Object.values(KINDS), "Keep everything private", "The labels are our guess, made on this device. Change any that are wrong."]) assert.ok(ES[l], l);
  assert.doesNotMatch(readFileSync("js/noteideas.js", "utf8"), /fetch\(|sendBeacon/);
  const t = { id: "A1", at: Date.now(), address: "x", note: "n" };
  assert.equal(cleanTour({ ...t, said: true }).said, true); assert.ok(!("said" in cleanTour(t)));
});
