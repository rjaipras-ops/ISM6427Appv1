// Multi-family beds/baths come per unit in the BeachesMLS feed; unknowns are null, never 0.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bedsBaths } from "../netlify/lib/normalize.mjs";
import { defaults, matches } from "../js/filters.js";

test("multi-family totals are the sums of the unit details", () => {
  const rec = {
    NumberOfUnitsTotal: 2,
    Unit_sp_1_sp_Details_co_Beds_sp_Total: 1, Unit_sp_1_sp_Details_co_Baths_sp_Full: 1, Unit_sp_1_sp_Details_co_Baths_sp_Half: 1,
    Unit_sp_2_sp_Details_co_Beds_sp_Total2: 1, Unit_sp_2_sp_Details_co_Baths_sp_Full2: 1, Unit_sp_2_sp_Details_co_Baths_sp_Half2: 1,
  };
  assert.deepEqual(bedsBaths(rec, "Multi-Family"), { beds: 2, baths: 3, units: 2 });
  assert.deepEqual(bedsBaths({ BedroomsTotal: 0 }, "Multi-Family"), { beds: null, baths: null, units: null });
});

test("other homes: a studio keeps 0 beds; missing values are null; land has none", () => {
  assert.deepEqual(bedsBaths({ BedroomsTotal: 0, BathroomsFull: 1 }, "Condo"), { beds: 0, baths: 1, units: null });
  assert.deepEqual(bedsBaths({ BathroomsFull: 2, BathroomsHalf: 1 }, "Single Family"), { beds: null, baths: 3, units: null });
  assert.deepEqual(bedsBaths({ BedroomsTotal: 3 }, "Land"), { beds: null, baths: null, units: null });
});

const home = (o) => ({ ListingId: "x", ListPrice: 225000, PropertyType: "Multi-Family", County: "Broward", UnparsedAddress: "3774 Inverrary Blvd", demo: { StandardStatus: "Active" }, ...o });

test("bed and bath filters include unknowns only on request", () => {
  const f = { ...defaults(), bedsMin: 2, bathsMin: 2 };
  assert.equal(matches(home({ BedroomsTotal: null, BathroomsTotalInteger: null }), f, null), false);
  f.includeUnknown = true;
  assert.equal(matches(home({ BedroomsTotal: null, BathroomsTotalInteger: null }), f, null), true);
  assert.equal(matches(home({ BedroomsTotal: 1, BathroomsTotalInteger: null }), f, null), false);
  assert.equal(matches(home({ BedroomsTotal: 2, BathroomsTotalInteger: 3 }), f, null), true);
  assert.equal(matches(home({ PropertyType: "Land", BedroomsTotal: null, BathroomsTotalInteger: null }), f, null), false);
});
