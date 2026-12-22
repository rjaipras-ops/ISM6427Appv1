import { test } from "node:test";
import assert from "node:assert/strict";
import { addressOf, placeOf } from "../js/place.js";
import { homeKey } from "../js/homekey.js";
import { decodeIndex } from "../js/decode.js";

const l = { StreetAddress: "2145 Tennessee Street", City: "", County: "Other", PostalCode: "33585" };
test("no city: the county, or nothing; never an empty gap", () => {
  assert.equal(addressOf(l), "2145 Tennessee Street, FL 33585");
  assert.equal(addressOf({ ...l, County: "Lee" }), "2145 Tennessee Street, Lee County, FL 33585");
  assert.equal(addressOf({ ...l, City: "Unincorporated", County: "Lee" }), "2145 Tennessee Street, Lee County, FL 33585");
  assert.equal(addressOf({ ...l, City: "Davie", County: "Broward" }), "2145 Tennessee Street, Davie, FL 33585");
  assert.equal(addressOf({ ...l, City: "Davie", AddressHidden: true }), "Davie, FL 33585");
  assert.equal(addressOf({ StreetAddress: "1 A St", City: null, County: null, PostalCode: null }), "1 A St, FL");
  assert.equal(placeOf(l), "");
});
test("the page's listings use it, and reviews still find the home", () => {
  const [x] = decodeIndex({ fields: ["ListingId", "StreetAddress", "City", "County", "PostalCode", "ListPrice", "Latitude", "Longitude", "PropertyType", "primaryPhotoUrl", "demo.StandardStatus", "_flags"], flags: [], rows: [["1", "2145 Tennessee Street", "", "Lee", "33585", 300000, 26.6, -81.9, "Land", null, "Active", 0]] });
  assert.equal(x.UnparsedAddress, "2145 Tennessee Street, Lee County, FL 33585");
  assert.equal(homeKey(x), homeKey({ ...x, UnparsedAddress: "2145 Tennessee Street, , FL 33585" }));
});
