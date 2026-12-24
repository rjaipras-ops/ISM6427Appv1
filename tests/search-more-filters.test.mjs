// Every filter should be reachable from the search box: last sold, year built and lot ranges, tour rating,
// listing status, days listed, down payment and rate, and the extra sorts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSearch } from "../js/nlsearch.js";
import { sanitize } from "../netlify/lib/ai-search.mjs";

const places = { cities: ["Boca Raton", "Miami"], counties: ["Broward", "Palm Beach", "Miami-Dade"], now: new Date("2026-12-21T12:00:00") };
const p = (t) => parseSearch(t, places).patch;

test("search box: last sold", () => {
  const cases = [
    ["homes sold in 2022", { soldFrom: 2022, soldTo: 2022 }],
    ["bought in 2022", { soldFrom: 2022, soldTo: 2022 }],
    ["last sold between 2010 and 2015", { soldFrom: 2010, soldTo: 2015 }],
    ["homes last sold before 2015", { soldTo: 2014 }],
    ["sold in 2020 or later", { soldFrom: 2020 }],
    ["owned for 10+ years", { soldTo: 2016 }],
    ["don't show homes sold in the last 2 years", { soldFrom: 2025, soldMode: "hide" }],
    ["not sold in 2020-2021", { soldFrom: 2020, soldTo: 2021, soldMode: "hide" }],
    ["3 beds in Boca, no homes bought in 2020 or 2021", { q: "Boca Raton", bedsMin: 3, soldFrom: 2020, soldTo: 2021, soldMode: "hide" }],
    ["casas vendidas en 2022", { soldFrom: 2022, soldTo: 2022 }],
    ["no vendidas en los últimos 2 años", { soldFrom: 2025, soldMode: "hide" }],
    ["homes sold since 2020 under 500k", { soldFrom: 2020, priceMax: 500000 }],
  ];
  for (const [text, want] of cases) assert.deepEqual(p(text), want, text);
  // Not a sale date
  assert.deepEqual(p("homes for sale in 2026"), {});
  assert.deepEqual(p("casas en venta construidas en 2020"), { yearMin: 2020, yearMax: 2020 });
});

test("search box: year built, lot and size ranges", () => {
  const cases = [
    ["built between 1990 and 2005", { yearMin: 1990, yearMax: 2005 }],
    ["built in 2020", { yearMin: 2020, yearMax: 2020 }],
    ["condo built in 2020 or later", { yearMin: 2020, types: ["Condo"] }],
    ["built in the last 10 years", { yearMin: 2016 }],
    ["less than 5 years old", { yearMin: 2021 }],
    ["lot under half an acre", { lotMax: 21780 }],
    ["lot under 6000 sq ft", { lotMax: 6000 }],
    ["land under 1 acre", { lotMax: 43560, types: ["Land"] }],
    ["5,000 sq ft lot", { lotMin: 5000 }],
    ["lot between 1 and 5 acres", { lotMin: 43560, lotMax: 217800 }],
    ["2 acres", { lotMin: 87120 }],
    ["1500-2000 sq ft", { sqftMin: 1500, sqftMax: 2000 }],
    ["between 1,500 and 2,000 square feet", { sqftMin: 1500, sqftMax: 2000 }],
    ["over 2000 sq ft", { sqftMin: 2000 }],
  ];
  for (const [text, want] of cases) assert.deepEqual(p(text), want, text);
});

test("search box: rating, status, days listed, payment terms, sorts", () => {
  const cases = [
    ["4+ star reviews", { minRating: 4 }],
    ["rated 4.5 stars", { minRating: 4.5 }],
    ["pool home with 4+ star tour reviews, active listings only", { minRating: 4, pool: true }],
    ["no contingent", {}],
    ["no pending", {}], // the site only has active listings, so there is no status filter,
    ["listed in the last 2 weeks", { domMax: 14 }],
    ["last 60 days", { domMax: 60 }],
    ["payment under 3000 a month with 10% down at a 6% rate", { payDown: 10, payRate: 6, payMax: 3000 }],
    ["lowest price per square foot", { sort: "ppsf" }],
    ["biggest lot", { sort: "lot" }],
    ["best rated homes", { sort: "rating" }],
    ["top rated schools", { schoolGrade: "A" }],
  ];
  for (const [text, want] of cases) assert.deepEqual(p(text), want, text);
  assert.deepEqual(p("5 star resort amenities pool").minRating, undefined);
});

test("AI whitelist keeps the new filters", () => {
  assert.deepEqual(sanitize({ soldFrom: 2025, soldMode: "hide", minRating: 4.2, payDown: 10, payRate: 6.25, noContingent: true, statusPending: true, photosMin: 10, domMax: 60 }).patch,
    { domMax: 60, soldFrom: 2025, photosMin: 10, payDown: 10, soldMode: "hide", minRating: 4, payRate: 6.25 });
  assert.deepEqual(sanitize({ soldFrom: 2021, soldTo: 2020, soldMode: "bogus" }).patch, { soldFrom: 2020, soldTo: 2021 });
});

test("search box: common Spanish requests", () => {
  const cases = [
    ["casas vendidas en 2022 con piscina", { soldFrom: 2022, soldTo: 2022, pool: true }],
    ["3 habitaciones 2 baños en Miami menos de 500k", { q: "Miami", bedsMin: 3, bathsMin: 2, priceMax: 500000 }],
    ["condominio con vista al mar sin HOA", { hoaMax: 0, viewKind: "ocean", types: ["Condo"] }],
    ["casa con garaje y muelle, frente al agua", { garageMin: 1, waterfront: true, boatDock: true }],
  ];
  for (const [text, want] of cases) assert.deepEqual(p(text), want, text);
});

test("search box: addresses and plain places are untouched", () => {
  assert.deepEqual(p("2022 NE 5th Ave"), {});
  assert.deepEqual(p("Boca Raton"), { q: "Boca Raton" });
});
