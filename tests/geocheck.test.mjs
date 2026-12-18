// Wrong MLS map points: listings far from their ZIP are checked against their county parcel.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "geo-"));
const G = await import("../netlify/lib/geocheck.mjs");
const { INDEX_FIELDS } = await import("../netlify/lib/index-format.mjs");

const row = (o) => { const r = INDEX_FIELDS.map((f) => o[f] ?? null); r.push(0); return r; };
// Ten Fort Lauderdale 33301 homes around 26.12, -80.13, plus the one the MLS put off Cape Canaveral.
function sampleIndex() {
  const index = {};
  for (let i = 0; i < 10; i++) index[`K${i}`] = row({ PostalCode: "33301", County: "Broward", StreetAddress: `${100 + i} Se 1st Street`, Latitude: 26.12 + i * 0.001, Longitude: -80.13 - i * 0.001 });
  index.OCEAN = row({ PostalCode: "33301", County: "Broward", StreetAddress: "1510 Se 1st Street", Latitude: 28.300842, Longitude: -80.200748 });
  // Right point, mistyped ZIP (the parcel is where the MLS point is).
  index.ZIPTYPO = row({ PostalCode: "33301", County: "Broward", StreetAddress: "500 Main Street", Latitude: 26.70, Longitude: -80.06 });
  return index;
}
const parcels = {
  "504211012621": { lat: 26.1215, lng: -80.1281, situs: "1510 SE 1 ST", zip: "33301" },
  ZIPTYPO: { lat: 26.7001, lng: -80.0601, situs: "500 MAIN ST", zip: "33401" },
};
const numbers = { OCEAN: "504211012621", ZIPTYPO: "ZIPTYPO" };

test("ZIP middles and outliers", () => {
  const index = sampleIndex();
  const c = G.zipCenters(index);
  assert.ok(c.get("33301"));
  assert.equal(G.isOutlier(26.12, -80.13, "33301", c), false);
  assert.equal(G.isOutlier(28.300842, -80.200748, "33301", c), true);
  assert.equal(G.isOutlier(28.3, -80.2, "99999", c), false, "unknown ZIP: never flagged");
});

test("judge: wrong point, ZIP typo, mistyped parcel number, no parcel", () => {
  const c = G.zipCenters(sampleIndex());
  const ocean = { lat: 28.300842, lng: -80.200748, zip: "33301", address: "1510 Se 1st Street" };
  assert.equal(G.judge(ocean, parcels["504211012621"], c), "wrong");
  assert.equal(G.judge({ lat: 26.70, lng: -80.06, zip: "33301", address: "500 Main Street" }, parcels.ZIPTYPO, c), "ok");
  assert.equal(G.judge(ocean, { ...parcels["504211012621"], situs: "1600 SE 1 ST" }, c), "unknown", "another house: the parcel number may be mistyped");
  assert.equal(G.judge(ocean, { ...parcels["504211012621"], situs: "SE 1 ST" }, c), "wrong", "vacant lot with no house number");
  assert.equal(G.judge(ocean, { lat: 30.4, lng: -84.3, situs: "1510 SE 1 ST" }, c), "unknown", "the parcel doesn't fit the ZIP either");
  assert.equal(G.judge(ocean, null, c), "unknown");
});

test("checkLocations: finds the wrong point, saves results, doesn't recheck", async () => {
  const index = sampleIndex();
  let lookups = 0;
  const opts = { parcelNumberFor: async (k) => numbers[k] || null, lookup: async (id) => { lookups++; return parcels[id] || null; } };
  const r = await G.checkLocations(index, Date.now() + 5000, opts);
  assert.deepEqual(r.wrong, ["OCEAN"]);
  assert.equal(r.checked, 2);
  const checks = await G.savedChecks();
  assert.equal(G.isWrongPoint(checks, "OCEAN", 28.300842, -80.200748), true);
  assert.equal(G.isWrongPoint(checks, "OCEAN", 26.1215, -80.1281), false, "a corrected MLS point is shown again");
  assert.equal(G.isWrongPoint(checks, "ZIPTYPO", 26.70, -80.06), false);
  // Second run: nothing new to look up.
  const again = await G.checkLocations(index, Date.now() + 5000, opts);
  assert.equal(again.checked, 0);
  assert.equal(lookups, 2);
});

test("checkLocations stops at the deadline and skips failures", async () => {
  const index = sampleIndex();
  const late = await G.checkLocations(index, Date.now() - 1, { parcelNumberFor: async () => "x", lookup: async () => null });
  assert.equal(late.checked, 0);
});

test("judge: a point on a large lot is on its parcel", () => {
  const c = G.zipCenters(sampleIndex());
  // A 20 km long parcel whose middle is far from the MLS point at its south end.
  const big = { lat: 26.20, lng: -80.13, box: [26.11, -80.14, 26.29, -80.12], situs: "", zip: "33301" };
  assert.equal(G.judge({ lat: 26.115, lng: -80.135, zip: "33301", address: "0 Card Road" }, big, c), "ok");
});

test("checkLocations checks the farthest-off listing first", async () => {
  const index = sampleIndex();
  index.NEAR = row({ PostalCode: "33301", County: "Broward", StreetAddress: "9 Main Street", Latitude: 26.30, Longitude: -80.13 });
  index.FAR = row({ PostalCode: "33301", County: "Broward", StreetAddress: "1 Far Street", Latitude: 29.5, Longitude: -81.0 }); // not checked by earlier tests
  const order = [];
  await G.checkLocations(index, Date.now() + 5000, {
    parcelNumberFor: async (k) => { order.push(k); return null; }, lookup: async () => null,
  });
  assert.deepEqual(order, ["FAR", "NEAR"]);
});
