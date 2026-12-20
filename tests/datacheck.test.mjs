import test from "node:test";
import assert from "node:assert/strict";
import { dataIssues } from "../js/datacheck.js";
import { matches, defaults, searchChecks } from "../js/filters.js";
import { hoaFee } from "../netlify/lib/normalize.mjs";

const base = (o = {}) => ({ ListingId: "1", PropertyType: "Condo", ListPrice: 300000, BedroomsTotal: 2, BathroomsTotalInteger: 2, LivingArea: 1000,
  UnparsedAddress: "1 Main St 4, Miami, FL 33131", PostalCode: "33131", County: "Miami-Dade", Neighborhood: "", Latitude: 25.77, Longitude: -80.19,
  ...o, demo: { StandardStatus: "Active", YearBuilt: 2001, AssociationFee: 500, ...(o.demo || {}) } });

test("data checks flag what looks wrong, and nothing on a clean listing", () => {
  assert.deepEqual(dataIssues(base()), []);
  const keys = (l) => dataIssues(l).map((x) => x.key);
  assert.deepEqual(keys(base({ NoPin: true })), ["nopin"]);
  assert.deepEqual(keys(base({ demo: { AssociationFee: null, HoaMissing: true } })), ["hoa"]);
  assert.deepEqual(keys(base({ BathroomsTotalInteger: 0 })), ["baths"]);
  assert.deepEqual(keys(base({ LivingArea: 140 })), ["sqft"]);
  assert.deepEqual(keys(base({ demo: { YearBuilt: 19672018 } })), ["year"]);
  assert.deepEqual(keys(base({ demo: { YearBuilt: new Date().getFullYear() + 4 } })), []); // pre-construction
});

test("HOA fee: the listing's fee, else the estimated monthly fee field", () => {
  assert.equal(hoaFee({ AssociationFee: 900, AssociationFeeFrequency: "Quarterly" }), 300);
  assert.equal(hoaFee({ AssociationFee: 0, Financial_sp_Information_co_Estimated_sp_Monthly_sp_Assoc_sp_Recurring_sp_Fee3: 412.5 }), 413);
  assert.equal(hoaFee({ AssociationFee: 0 }), null);
});

test("HOA not given: left out of HOA and monthly cost searches, unknown on the listing page", () => {
  const l = base({ demo: { AssociationFee: null, HoaMissing: true } });
  assert.equal(matches(l, { ...defaults(), hoaMax: 0 }), false);
  assert.equal(matches(l, { ...defaults(), payMax: 99999 }), false);
  assert.equal(matches(l, defaults()), true);
  assert.equal(searchChecks(l, { ...defaults(), hoaMax: 300 })[0].ok, null);
});

test("wrong map point: only found by a place search, never by map area or location filters", () => {
  const l = base({ NoPin: true });
  assert.equal(matches(l, defaults()), false);
  assert.equal(matches(l, { ...defaults(), q: "1 Main St" }), true);
  assert.equal(matches(l, { ...defaults(), q: "Miami", bounds: [25, -81, 26, -80] }), false);
  assert.equal(matches(l, { ...defaults(), q: "Miami", noFloodZone: true }), false);
});
