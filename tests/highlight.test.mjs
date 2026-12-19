// Listing page "Your search": each active filter checked on its own against the home (✓ / ✗ / not known),
// keyword terms to mark, and the extra MLS details kept for saying where a keyword was found.
import { test } from "node:test";
import assert from "node:assert/strict";
import { defaults, searchChecks, keywordTerms } from "../js/filters.js";
import { normalizeListing, toIndexEntry } from "../netlify/lib/normalize.mjs";

const home = (over = {}, demo = {}) => ({
  ListingId: "1", PropertyType: "Single Family", BedroomsTotal: 3, BathroomsTotalInteger: 2, ListPrice: 400000, LivingArea: 1500,
  County: "Broward", UnparsedAddress: "1 A St, Fort Lauderdale, FL 33301", Neighborhood: "X", PostalCode: "33301",
  demo: { StandardStatus: "Active", PoolPrivateYN: true, BoatDock: false, PublicRemarks: "Hurricane shutters", AssociationFee: 0, ...demo }, ...over,
});
const f = (o) => ({ ...defaults(), ...o });
const byLabel = (checks) => Object.fromEntries(checks.map((c) => [c.label, c.ok]));

test("each filter is checked on its own", () => {
  const c = byLabel(searchChecks(home(), f({ pool: true, boatDock: true, bedsMin: 4, priceMax: 500000 })));
  assert.equal(c["Pool"], true);
  assert.equal(c["Boat dock"], false);
  assert.equal(c["4+ beds"], false);
  assert.equal(c["Any – $500K"], true);
});

test("any-of filters show only what the home meets", () => {
  const checks = searchChecks(home(), f({ counties: ["Broward", "Palm Beach"], foreclosure: true, shortSale: true }, ));
  assert.deepEqual(checks.filter((x) => x.key === "counties").map((x) => [x.label, x.ok]), [["Broward County", true]]);
  // Neither type of sale: both are listed as not met.
  assert.deepEqual(checks.filter((x) => x.key === "foreclosure" || x.key === "shortSale").map((x) => x.ok), [false, false]);
  const sale = searchChecks(home({}, { ShortSale: true }), f({ foreclosure: true, shortSale: true }));
  assert.deepEqual(sale.map((x) => [x.label, x.ok]), [["Short sale", true]]);
});

test("unknown values are not marked as missing", () => {
  const c = byLabel(searchChecks(home({ BedroomsTotal: null }), f({ bedsMin: 3, noFloodZone: true, parkMax: 800 })));
  assert.equal(c["3+ beds"], null);
  assert.equal(c["Outside flood zone"], null);
  // Keyword results still loading: not known; found in the description: met.
  assert.equal(searchChecks(home(), f({ keyword: "seawall" }))[0].ok, null);
  assert.equal(searchChecks(home(), f({ keyword: "shutters" }))[0].ok, true);
  assert.equal(searchChecks(home(), f({ keyword: "seawall" }), { kwKeys: new Set(["1"]) })[0].ok, true);
  assert.equal(searchChecks(home(), f({ keyword: "seawall" }), { kwKeys: new Set() })[0].ok, false);
});

test("status and map area aren't listed; no filters, no bar", () => {
  assert.deepEqual(searchChecks(home(), f({ statusPending: true, bounds: [25, -81, 27, -79] })), []);
  assert.deepEqual(searchChecks(home(), defaults()), []);
});

test("keyword terms keep quoted phrases together", () => {
  assert.deepEqual(keywordTerms('"impact windows" dock'), ["impact windows", "dock"]);
  assert.deepEqual(keywordTerms(""), []);
});

test("listing details keep the other searched MLS fields, but the index doesn't", () => {
  const l = normalizeListing({ ListingKey: "K1", ListingId: "A1", ListPrice: 300000, City: "Miami", PostalCode: "33101", StateOrProvince: "FL",
    Latitude: 25.77, Longitude: -80.19, PropertyType: "Residential", StandardStatus: "Active",
    SubdivisionName: "Bay Isles", WaterfrontFeatures: ["Canal Front", "Ocean Access"], LotFeatures: "", ParkingFeatures: ["Garage"] });
  assert.deepEqual(l.demo.MoreDetails, { Subdivision: "Bay Isles", "Waterfront features": "Canal Front, Ocean Access", Parking: "Garage" });
  assert.equal(toIndexEntry(l).demo.MoreDetails, undefined);
});
