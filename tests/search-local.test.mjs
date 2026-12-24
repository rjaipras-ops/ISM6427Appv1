// Searches the site reads by itself, without asking an AI (js/nlsearch.js): what goes where, and that the answers are right.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSearch, routeSearch } from "../js/nlsearch.js";
import { CASES, check } from "../scripts/qa/ai-cases.mjs";

const places = { cities: ["Boca Raton", "Boynton Beach", "Davie", "Doral", "Fort Lauderdale", "Hialeah", "Jupiter", "Miami", "Miami Beach", "Port St. Lucie", "Stuart"], counties: ["Broward", "Palm Beach", "Miami-Dade", "Martin", "St. Lucie"] };
const p = (text) => parseSearch(text, places);
const route = (text, o = {}) => routeSearch(p(text), text, { ai: true, ...o });

test("everyday requests are read here, English and Spanish", () => {
  for (const [text, want] of [
    ["3-bedroom house under $500k", { bedsMin: 3, priceMax: 500000, types: ["Single Family"] }],
    ["Condo in Broward under $250k", { counties: ["Broward"], priceMax: 250000, types: ["Condo"] }],
    ["Pool, no HOA, two-car garage", { hoaMax: 0, garageMin: 2, pool: true }],
    ["Waterfront home in Port St. Lucie", { q: "Port St. Lucie", waterfront: true }],
    ["Casa de 3 habitaciones con piscina", { bedsMin: 3, pool: true }],
    ["apartamento de dos habitaciones en Miami por menos de 300 mil", { q: "Miami", bedsMin: 2, priceMax: 300000, types: ["Condo"] }],
    ["casa sin HOA con garaje para dos carros", { hoaMax: 0, garageMin: 2 }],
    ["casa entre 300 mil y 500 mil en Broward", { counties: ["Broward"], priceMin: 300000, priceMax: 500000 }],
    ["casa de menos de un millón en Doral", { q: "Doral", priceMax: 1000000 }],
    ["casa de dos pisos sin asociación", { hoaMax: 0, stories: "multi" }],
    ["terreno en Port St. Lucie", { q: "Port St. Lucie", types: ["Land"] }],
    ["casa móvil en Davie", { q: "Davie", types: ["Mobile/Manufactured"] }],
    ["condo que acepta mascotas", { types: ["Condo"], petsOk: true }],
    ["homes I can afford at $2,500 a month", { payMax: 2500 }],
    ["cheap condos in Miami", { q: "Miami", sort: "priceAsc", types: ["Condo"] }],
    ["homes for sale in Stuart FL", { q: "Stuart, FL" }],
    ["houses in Jupiter", { q: "Jupiter", types: ["Single Family"] }],
  ]) { assert.deepEqual(p(text).patch, want, text); assert.equal(route(text), "phrase", text); }
});

test("amounts: 'mil' is a thousand in Spanish and a million after a small number", () => {
  assert.equal(p("casa hasta 450 mil").patch.priceMax, 450000);
  assert.equal(p("home under 1.2 mil").patch.priceMax, 1200000);
  assert.equal(p("casa hasta 1.5 millones").patch.priceMax, 1500000);
});

test("a wish only descriptions mention: those homes come first, and nothing is hidden", () => {
  const r = p("home with a new roof in Davie");
  assert.equal(r.patch.softLabel, "new roof"); assert.match(r.patch.softQ, /new roof/); assert.equal(r.soft, "new roof");
  assert.equal(route("home with a new roof in Davie"), "phrase");
  assert.equal(p("move-in ready home in Boynton Beach").patch.softLabel, "move-in ready");
  assert.equal(route("home with a generator and an in-law suite"), "ai"); // two of them: the AI picks the wording
  assert.equal(p("home without a generator").patch.softQ, undefined);
});

test("what really needs thought still goes to the AI, and so does anything left over", () => {
  for (const t of ["A home where I can park my boat and avoid expensive association fees", "A fixer-upper with enough land to build a detached workshop",
    "3 bedroom condo with a wine cellar", "no stairs please, my knees are bad", "homes with 4 fireplaces and 33 windows"]) assert.equal(route(t), "ai", t);
  assert.deepEqual(p("a fixer-upper with enough land to build a workshop").patch.types, undefined); // not vacant land
});

test("wishes nobody can filter are said, without spending an AI request", () => {
  for (const t of ["house near the beach", "condo no special assessment", "casa cerca de la playa"]) { assert.equal(route(t), "phrase", t); assert.equal(p(t).skipped.length, 1, t); }
  assert.equal(p("Miami Beach condo").skipped.length, 0);
});

test("homes in a place is that place, even when some street happens to contain the words", () => {
  const finds = () => true; // "Homestead Ave, Stuart, Martin County" has "homes", "in" and "stuart" in it
  for (const t of ["homes in Stuart", "houses for sale in Jupiter", "casas en Stuart"]) assert.equal(route(t, { finds }), "phrase", t);
  assert.equal(route("homes in Stua", { finds }), "ai"); // still typing: the page waits for Enter
  assert.equal(route("homes in Stua", { finds, ai: false }), "text");
});

test("addresses, places and neighborhoods are still matched as typed", () => {
  assert.equal(route("Stuart"), "text"); assert.equal(route("123 Ocean Blvd Stuart"), "text");
  assert.equal(route("Clearwater Park Boca Raton", { finds: () => true }), "text");
  assert.equal(route("Boca Raton homes with character"), "ai");
  assert.equal(route("Boca Raton homes with character", { ai: false }), "phrase"); // the place, at least
  assert.equal(route("gibberish words here", { ai: false }), "text");
});

test("the AI test set: every request read here gets an answer the test set accepts", () => {
  let here = 0;
  for (const c of CASES) {
    const r = parseSearch(c.text, { ...places, now: undefined });
    if (routeSearch(r, c.text, { ai: true }) !== "phrase") continue;
    here++;
    assert.deepEqual(check(c, { patch: r.patch, declined: r.blocked }), [], c.text);
  }
  assert.ok(here >= 18, `only ${here} read here`);
});
