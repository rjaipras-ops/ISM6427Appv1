// Likely search requests (see knowledge/ux-designer for the prompt study): each one should become
// the right filters in the phrase search and pass the AI whitelist.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSearch } from "../js/nlsearch.js";
import { sanitize } from "../netlify/lib/ai-search.mjs";
import { defaults, matches, setPhraseKeys, fromQuery, toQuery, chipsFor } from "../js/filters.js";

const places = { cities: ["Boca Raton", "Delray Beach", "Miami"], counties: ["Broward", "Palm Beach", "Miami-Dade"] };
const p = (text) => parseSearch(text, places);

test("phrase search: likely requests become filters", () => {
  const cases = [
    ["homes with a monthly payment under $2,500", { payMax: 2500 }],
    ["condo with low HOA under 400 a month", { hoaMax: 400, types: ["Condo"] }],
    ["55+ community in Delray Beach", { q: "Delray Beach", seniorOnly: true }],
    ["not a 55 plus community", { hideSenior: true }],
    ["no pool", { noPool: true }],
    ["pet friendly condo in Boca Raton", { q: "Boca Raton", types: ["Condo"], petsOk: true }],
    ["condo that allows dogs under 250k", { priceMax: 250000, types: ["Condo"], petsOk: true }],
    ["condo where I can rent it out", { types: ["Condo"], rentalsOk: true }],
    ["condo with an ocean view", { viewKind: "ocean", types: ["Condo"] }],
    ["homes within 30 minutes of downtown Miami", { commuteQ: "Downtown Miami", commuteMin: 30, commuteMode: "drive" }],
    ["3 bed within 25 minutes of Jackson Memorial Hospital", { commuteQ: "Jackson Memorial Hospital", commuteMin: 20, commuteMode: "drive", bedsMin: 3 }],
    ["foreclosures and short sales", { foreclosure: true, shortSale: true }],
  ];
  for (const [text, want] of cases) assert.deepEqual(p(text).patch, want, text);
});

test("phrase search: negatives never become a keyword that finds the opposite", () => {
  const r = p("condo with no special assessment");
  assert.deepEqual(r.patch, { types: ["Condo"] });
  assert.match(r.skipped.join(), /no special assessment/);
  assert.equal(p("house without carpet").patch.keyword, undefined);
  // "walk to the beach" can't be a commute (and "beach" would match city names)
  const b = p("condo 15 minute walk to the beach");
  assert.equal(b.patch.commuteQ, undefined);
  assert.match(b.skipped.join(), /beach/);
});

test("AI whitelist: new filters and commute are kept and cleaned", () => {
  assert.deepEqual(sanitize({ seniorOnly: true, shortSale: true, noPool: true, petsOk: true, rentalsOk: true, viewKind: "ocean" }).patch,
    { seniorOnly: true, shortSale: true, noPool: true, petsOk: true, rentalsOk: true, viewKind: "ocean" });
  assert.deepEqual(sanitize({ viewKind: "mountain" }).patch, {});
  assert.deepEqual(sanitize({ commuteQ: "Downtown Miami", commuteMin: 25 }).patch, { commuteQ: "Downtown Miami", commuteMin: 20, commuteMode: "drive" });
  assert.deepEqual(sanitize({ commuteQ: "Brightline <script>", commuteMin: 200, commuteMode: "jetpack" }).patch, { commuteQ: "Brightline script", commuteMin: 60, commuteMode: "drive" });
  assert.deepEqual(sanitize({ commuteQ: "x" }).patch, {});
});

const home = (o = {}) => ({ ListingId: "L1", ListPrice: 300000, BedroomsTotal: 2, BathroomsTotalInteger: 2, PropertyType: "Condo", County: "Broward",
  UnparsedAddress: "1 Main St", demo: { StandardStatus: "Active", View: "Intracoastal, Pool", ...o } });

test("filters: views, 55+ only, no pool, short sales, description phrases", () => {
  const f = (o) => ({ ...defaults(), ...o });
  assert.equal(matches(home(), f({ viewKind: "water" }), null), true);
  assert.equal(matches(home(), f({ viewKind: "ocean" }), null), false);
  assert.equal(matches(home({ View: "Direct Ocean" }), f({ viewKind: "ocean" }), null), true);
  assert.equal(matches(home({ SeniorCommunityYN: true }), f({ seniorOnly: true }), null), true);
  assert.equal(matches(home(), f({ seniorOnly: true }), null), false);
  assert.equal(matches(home({ PoolPrivateYN: true }), f({ noPool: true }), null), false);
  assert.equal(matches(home({ ShortSale: true }), f({ shortSale: true }), null), true);
  assert.equal(matches(home({ ShortSale: true }), f({ shortSale: true, foreclosure: true }), null), true); // either
  assert.equal(matches(home(), f({ shortSale: true, foreclosure: true }), null), false);
  setPhraseKeys("petsOk", null);
  assert.equal(matches(home(), f({ petsOk: true }), null), false); // not loaded yet: none
  setPhraseKeys("petsOk", new Set(["L1"]));
  assert.equal(matches(home(), f({ petsOk: true }), null), true);
  setPhraseKeys("petsOk", null);
  const g = f({ viewKind: "golf", seniorOnly: true, petsOk: true });
  assert.deepEqual(fromQuery(toQuery(g)), g);
  assert.deepEqual(chipsFor(g).map((c) => c.label), ["55+ communities", "Description: pets allowed", "Golf course view"]);
});

test("phrase search: the buyer's own age is never a filter (fair housing)", () => {
  assert.deepEqual(p("I am a senior looking for a condo").patch, { types: ["Condo"] });
  assert.deepEqual(p("im over 55 and want a condo in Boca Raton").patch, { q: "Boca Raton", types: ["Condo"] });
  assert.deepEqual(p("my parents are retired, 2 bed condo under 300k").patch, { bedsMin: 2, priceMax: 300000, types: ["Condo"] });
  assert.equal(p("senior high school").patch.seniorOnly, undefined);
  // Asking for an age-restricted community is a request for that kind of housing.
  assert.equal(p("over 55 community").patch.seniorOnly, true);
  assert.equal(p("age restricted condo").patch.seniorOnly, true);
  assert.deepEqual(p("condo over 250k").patch, { priceMin: 250000, types: ["Condo"] });
});
