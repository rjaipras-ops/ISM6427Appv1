// Parks and busy roads near listings: geometry, parsing the two public sources, the stored data's
// checks, and the browser filters. Made-up places at known distances.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "places-"));
const S = await import("../scripts/records/sources/places.mjs");
const L = await import("../netlify/lib/places.mjs");
const F = await import("../js/filters.js");

// Around Boca Raton (26.35, -80.10). At this latitude 0.001° lat ≈ 110.6 m, 0.001° lng ≈ 99.8 m.
const at = (dLat, dLng) => [-80.1 + dLng, 26.35 + dLat];
const square = (cLat, cLng, h) => [at(cLat - h, cLng - h), at(cLat - h, cLng + h), at(cLat + h, cLng + h), at(cLat + h, cLng - h), at(cLat - h, cLng - h)];

test("distance to a segment", () => {
  const m = S.segMeters(at(0, 0), at(0.002, -0.01), at(0.002, 0.01)); // a line 0.002° north
  assert.ok(Math.abs(m - 221) < 3, `${m}`);
  assert.ok(Math.abs(S.segMeters(at(0, 0), at(0, 0.003), at(0, 0.004)) - 299) < 3); // nearest is the end point
});

test("nearest park (inside = 0), nearest busy road, nothing far away", () => {
  const parks = [{ name: "Sugar Sand Park", rings: [square(0.005, 0, 0.001)] }, { name: "Far Park", rings: [square(0.05, 0.05, 0.001)] }];
  const roads = [{ aadt: 32000, paths: [[at(-0.003, -0.01), at(-0.003, 0.01)]] }];
  const listings = [
    { id: "A", lat: 26.35, lng: -80.1 },             // 0.004° south of the park's edge, 0.003° north of the road
    { id: "B", lat: 26.355, lng: -80.1 },            // inside the park
    { id: "C", lat: 26.5, lng: -80.3 },              // nothing nearby
    { id: "D", lat: null, lng: null },
  ];
  const { near, parkNames, stats } = S.computeNear(listings, parks, roads);
  assert.ok(Math.abs(near.A[0] - 442) < 5, `park ${near.A[0]}`);
  assert.equal(parkNames[near.A[1]], "Sugar Sand Park");
  assert.ok(Math.abs(near.A[2] - 332) < 5, `road ${near.A[2]}`);
  assert.equal(near.A[3], 32000);
  assert.equal(near.B[0], 0);
  assert.deepEqual(near.C, [null, null, null, null]);
  assert.equal(near.D, undefined);
  assert.equal(stats.insidePark, 1);
  assert.equal(stats.noLocation, 1);
});

test("parsing OpenStreetMap parks and FDOT traffic counts", () => {
  const parks = S.parseParks({ elements: [
    { type: "way", tags: { leisure: "park", name: "Mizner Park" }, geometry: [{ lat: 26.35, lon: -80.08 }, { lat: 26.351, lon: -80.08 }, { lat: 26.351, lon: -80.079 }] },
    { type: "way", tags: { leisure: "park", name: "HOA Green", access: "private" }, geometry: [{ lat: 1, lon: 1 }, { lat: 2, lon: 2 }] },
    { type: "relation", tags: { leisure: "park", name: "Big Park" }, members: [{ type: "way", role: "outer", geometry: [{ lat: 26.3, lon: -80.1 }, { lat: 26.31, lon: -80.1 }] }, { type: "way", role: "inner", geometry: [{ lat: 26.305, lon: -80.1 }, { lat: 26.306, lon: -80.1 }] }] },
  ] });
  assert.deepEqual(parks.map((p) => [p.name, p.rings.length]), [["Mizner Park", 1], ["Big Park", 1]]);
  const roads = S.parseRoads({ features: [
    { attributes: { AADT: 45000 }, geometry: { paths: [[[-80.1, 26.3], [-80.1, 26.31]]] } },
    { attributes: { AADT: 3000 }, geometry: { paths: [[[-80.2, 26.3], [-80.2, 26.31]]] } },
  ] });
  assert.deepEqual(roads.map((r) => r.aadt), [45000]);
  assert.match(S.overpassQuery([26, -81, 27, -80]), /leisure"="park"\]\["name"\]\(26,-81,27,-80\)/);
});

test("stored data is checked, and an empty upload never wipes the last good one", async () => {
  assert.equal(await L.savePlaces({ near: {}, parkNames: [] }), 0);
  const n = await L.savePlaces({ date: "2026-12-11", sources: { parks: "OSM", roads: "FDOT" }, busyAadt: 10000, parkNames: ["Sugar Sand Park", "<b>x</b>"],
    near: { A: [442, 0, 332, 32000], B: [0, 0, null, null], BAD1: [1, 9, null, null], BAD2: [-5, 0, null, null], BAD3: [1, null, 2, 3], BAD4: "x" } });
  assert.equal(n, 2);
  const d = await L.loadPlaces();
  assert.deepEqual(L.compact(d), { A: [442, 332], B: [0, null] });
  assert.deepEqual(L.forListing(d, "A"), { known: true, park: { name: "Sugar Sand Park", meters: 442 }, road: { carsPerDay: 32000, meters: 332 } });
  assert.equal(L.forListing(d, "Z").known, false);
  assert.doesNotMatch(d.parkNames[1], /[<>]/); // no markup in park names
});

const home = (park, road, known = true) => ({ ListingId: "x", ListPrice: 400000, PropertyType: "Single Family", County: "Palm Beach", City: "Boca Raton",
  BedroomsTotal: 3, BathroomsTotalInteger: 2, LivingArea: 1800, demo: { StandardStatus: "Active", PlacesKnown: known, ParkM: park, BusyRoadM: road } });

test("filters: near a park and away from busy roads; unknown homes are left out", () => {
  const f = { ...F.defaults(), parkMax: 800 };
  assert.equal(F.matches(home(442, null), f), true);
  assert.equal(F.matches(home(1200, null), f), false);
  assert.equal(F.matches(home(null, null), f), false);
  assert.equal(F.matches(home(100, null, false), f), false);
  const q = { ...F.defaults(), awayBusy: true };
  assert.equal(F.matches(home(null, null), q), true);   // no busy road within 1 km
  assert.equal(F.matches(home(null, 400), q), true);
  assert.equal(F.matches(home(null, 90), q), false);
  assert.equal(F.matches(home(null, null, false), q), false);
  assert.deepEqual(F.chipsFor({ ...F.defaults(), parkMax: 800, awayBusy: true }).map((c) => c.label), ["Within ½ mi of a park", "Away from busy roads"]);
});

test("parks are asked for in small squares, only where listings are", () => {
  const tiles = S.tilesFor([{ lat: 26.35, lng: -80.1 }, { lat: 26.36, lng: -80.12 }, { lat: 25.77, lng: -80.19 }, { lat: null, lng: null }]);
  assert.ok(tiles.length >= 2 && tiles.length <= 3);
  for (const [s, w, n, e] of tiles) { assert.ok(n - s < 0.17 && e - w < 0.17); }
  for (const [lat, lng] of [[26.35, -80.1], [26.36, -80.12], [25.77, -80.19]]) assert.ok(tiles.some(([s, w, n, e]) => s < lat && n > lat && w < lng && e > lng), `${lat},${lng} covered`);
});

test("parks from the OpenStreetMap Florida file (osmium output): named public parks only, outer rings", async () => {
  const { readFileSync } = await import("node:fs");
  const text = readFileSync(new URL("./fixtures/osm-parks-sample.geojsonseq", import.meta.url), "utf8");
  const parks = S.parseParksGeoJSONSeq(text + "\nnot json\n\n");
  // The sample has a named park (way), a private park, a named park drawn as a relation, and an unnamed one.
  assert.deepEqual(parks.map((p) => p.name).sort(), ["Relation Park", "Test Park"]);
  const tp = parks.find((p) => p.name === "Test Park");
  assert.equal(tp.rings.length, 1);
  assert.deepEqual(tp.rings[0][0], [-80.2, 26.1]);
  // A home inside it is 0 m away; one 0.01° north of its top edge is about 1.1 km away.
  const { near } = S.computeNear([{ id: "in", lat: 26.105, lng: -80.195 }, { id: "out", lat: 26.12, lng: -80.195 }], parks, [{ aadt: 20000, paths: [[[-80.3, 26.0], [-80.3, 26.01]]] }]);
  assert.equal(near.in[0], 0);
  assert.ok(near.out[0] > 1050 && near.out[0] < 1170, String(near.out[0]));
});
