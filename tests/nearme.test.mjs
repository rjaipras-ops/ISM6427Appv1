// "Near me" (js/filters.js, js/nlsearch.js): homes around the visitor, worked out on their own device.
import test from "node:test";
import assert from "node:assert/strict";
import { defaults, matches, sortListings, toQuery, fromQuery, chipsFor, starterQuery, searchChecks, setHere, here, milesAway, awayText, nearStart, NEAR_MILES } from "../js/filters.js";
import { nearMe, parseSearch, routeSearch } from "../js/nlsearch.js";

const ME = { lat: 27.1975, lng: -80.2528, acc: 0.02 }; // downtown Stuart
const home = (id, north, more = {}) => ({ ListingId: id, Latitude: ME.lat + north / 69.09, Longitude: ME.lng, ListPrice: 300000, BedroomsTotal: 3, City: "Stuart",
  PropertyType: "Single Family", StandardStatus: "Active", demo: {}, ...more });

test("distance: right against known places, and unknown when it can't be known", () => {
  setHere({ lat: 25.7743, lng: -80.1937, acc: 0 }); // Miami to Fort Lauderdale city halls: about 24 miles
  assert.ok(Math.abs(milesAway({ Latitude: 26.1224, Longitude: -80.1434 }) - 24.3) < 0.3);
  setHere(ME);
  assert.ok(Math.abs(milesAway(home("a", 1.2)) - 1.2) < 0.01);
  assert.equal(milesAway({ Latitude: null, Longitude: null }), null);
  assert.equal(milesAway(home("a", 1, { NoPin: true })), null);
  setHere(null); assert.equal(milesAway(home("a", 1)), null);
  setHere({ lat: NaN, lng: 1 }); assert.equal(here(), null);
});
test("the filter keeps homes inside the distance only; a home with no right place on the map isn't near anything", () => {
  setHere(ME); const f = { ...defaults(), nearMi: 5 };
  assert.equal(matches(home("a", 4.9), f), true); assert.equal(matches(home("b", 5.1), f), false);
  assert.equal(matches(home("c", 1, { NoPin: true }), f), false);
  assert.equal(matches(home("d", 1, { BedroomsTotal: 2 }), { ...f, bedsMin: 3 }), false);
  setHere(null); assert.equal(matches(home("a", 1), f), false, "no location, no homes 'near you'");
});
test("nearest first; a home that hides its address shows no distance and its place in the list doesn't give it away", () => {
  setHere(ME);
  const rows = [home("far", 4), home("hidden", 0.5, { AddressHidden: true }), home("near", 1), home("mid", 2)];
  assert.deepEqual(sortListings(rows, "near").map((l) => l.ListingId), ["near", "mid", "far", "hidden"]);
  assert.equal(awayText(rows[1]), ""); assert.equal(awayText(rows[2]), "1.0 mi away"); assert.equal(awayText(home("x", 0.01)), "0.1 mi away"); assert.equal(awayText(home("x", 14.4)), "14 mi away");
  setHere({ ...ME, acc: 3 }); assert.equal(awayText(rows[2]), "about 1.0 mi away");
});
test("where someone is never gets into a link, a saved search or the first-homes request", () => {
  setHere(ME); const f = { ...defaults(), nearMi: 5, sort: "near", bedsMin: 3 };
  const qs = toQuery(f);
  assert.match(qs, /bedsMin=3/); assert.doesNotMatch(qs, /near|27\.|80\./);
  assert.doesNotMatch(JSON.stringify(f), /27\.1|80\.2/, "the filters themselves don't hold the location");
  assert.equal(starterQuery(f), "");
  for (const q of ["nearMi=5", "sort=near", "nearMi=5&sort=near&lat=27&lng=-80"]) { const g = fromQuery(q); assert.equal(g.nearMi, null); assert.equal(g.sort, defaults().sort); }
});
test("the chip, and it isn't a feature to tick off on the listing page's 'Your search'", () => {
  const c = chipsFor({ ...defaults(), nearMi: 5 }); assert.deepEqual(c.map((x) => [x.label, x.clear]), [["Within 5 mi of you", { nearMi: null }]]);
  setHere(ME); assert.deepEqual(searchChecks(home("a", 1), { ...defaults(), nearMi: 5 })?.map?.((x) => x.label) ?? [], (searchChecks(home("a", 1), defaults())?.map?.((x) => x.label)) ?? []);
});
test("the distance to start with: 5 miles, wider when the location is rough", () => {
  assert.equal(nearStart(0.01), 5); assert.equal(nearStart(7), 10); assert.equal(nearStart(80), 25); assert.ok(NEAR_MILES.includes(5));
});

const SAYS = [ // [typed, miles, minutes, what's left]
  ["near me", null, null, ""], ["Near Me", null, null, ""], ["homes near me", null, null, "homes"], ["houses for sale near me", null, null, "houses for sale"],
  ["3 beds near me under $400k", null, null, "3 beds under $400k"], ["condos close to me", null, null, "condos"], ["homes around me", null, null, "homes"],
  ["homes within 2 miles of me", 2, null, "homes"], ["pool homes 10 miles from my location", 10, null, "pool homes"], ["within a mile of here", 1, null, ""],
  ["3 bed within 5 km of me", 3.1, null, "3 bed"], ["homes 15 minutes from me", null, 15, "homes"], ["use my location", null, null, ""], ["my current location", null, null, ""],
  ["nearby homes", null, null, "homes"], ["homes nearby", null, null, "homes"], ["homes near where I'm at", null, null, "homes"], ["homes closest to me", null, null, "homes"],
  ["cerca de mí", null, null, ""], ["cerca de mi", null, null, ""], ["casas cerca de mí con piscina", null, null, "casas con piscina"], ["casas cerca de mi hasta $300 mil", null, null, "casas hasta $300 mil"],
  ["3 habitaciones cerca de aquí", null, null, "3 habitaciones"], ["casas a 5 millas de mí", 5, null, "casas"], ["casas a menos de dos millas de mi ubicación", 2, null, "casas"],
  ["usar mi ubicación", null, null, ""], ["casas cerca de donde estoy", null, null, "casas"], ["casas a 10 minutos de aquí", null, 10, "casas"],
];
for (const [t, miles, minutes, rest] of SAYS) test(`"${t}" means around the visitor`, () => assert.deepEqual(nearMe(t), { miles, minutes, rest }));
for (const t of ["near the beach", "homes near my work", "close to my office", "within 5 miles of the beach", "30 minutes from my job", "cerca de la playa", "cerca de mi trabajo", "a 20 minutos de mi trabajo",
  "casas cerca de Miami", "cerca de Mi Pueblo", "cerca de mi hijo", "near Miami", "near Meadow Lane", "near Merritt Island", "123 Mercy Way", "homes near Hereford", "Miami", "quiet street with shops nearby", "stores nearby", "3 beds in Stuart", ""])
  test(`"${t}" doesn't`, () => assert.equal(nearMe(t), null));
test("what's left is read as always, with nothing for the AI when it's all filters", () => {
  const places = { cities: ["Stuart", "Miami"], counties: ["Martin"] };
  for (const [t, want] of [["3 beds near me under $400k", { bedsMin: 3, priceMax: 400000 }], ["pool homes near me", { pool: true }], ["casas cerca de mí con piscina", { pool: true }], ["condos nearby me", null]]) {
    const me = nearMe(t); if (!want) continue;
    const r = parseSearch(me.rest, places);
    for (const [k, v] of Object.entries(want)) assert.equal(r.patch[k], v, t);
    assert.equal(routeSearch(r, me.rest, { ai: true }), "phrase", t);
  }
});
test("everything it says has Spanish", async () => {
  await import("../js/i18n-es.js"); const { translate } = await import("../js/i18n.js");
  for (const t of ["Near me", "City, ZIP or “3 beds”", "City or ZIP", "Show homes around where you are", "Use my location", "Within 5 mi of you", "1.2 mi away", "about 3.0 mi away", "Nearest first", "No homes within 1 mile of you", "No homes within 5 miles of you", "Show homes within 10 miles", "Show homes everywhere",
    "The nearest one that fits your search is about 6.2 miles away.", "The homes on iToured are mostly in South Florida. The nearest one that fits your search is about 1,065 miles away.",
    "Your location is approximate (it can be off by about 3 mi), so distances are too.", "15 min from you (showing homes by distance instead)", "Homes for sale near you", "near me"]) assert.ok(translate(t), t);
});
