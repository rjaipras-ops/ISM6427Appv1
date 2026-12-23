// Homes with no public record on file, and units listed as "Single Family" (Dec 23 2026 audit).
import test from "node:test";
import assert from "node:assert/strict";
import { defaults, matches, unjudged, usesPublicData, setSchoolGrades, isUnitAddress, annotateArea, fromQuery } from "../js/filters.js";
import { normalizeListing } from "../netlify/lib/normalize.mjs";

const home = (id, demo = {}, more = {}) => ({ ListingId: id, City: "Davie", County: "Broward", PropertyType: "Condo", PostalCode: "33325", StreetAddress: "1 Main Street", ListPrice: 300000, LivingArea: 1000, BedroomsTotal: 3, BathroomsTotalInteger: 2, demo: { StandardStatus: "Active", ...demo }, ...more });
const count = (list, f) => unjudged(list, { ...defaults(), ...f }, (l, g) => matches(l, g));

test("a public-record filter says how many homes it can't judge, and nothing when it can", () => {
  const list = [home("a", { LastSale: "2024-03", FloodZone: "X" }), home("b", { LastSale: "" }), home("c"), home("d", {}, { ListPrice: 900000 })];
  assert.equal(count(list, {}), null); assert.equal(usesPublicData(defaults()), false);
  const sold = count(list, { soldFrom: 2020, priceMax: 500000 }); // b: checked, no sale on record; d: over the price
  assert.deepEqual([sold.count, sold.kinds, sold.clear], [1, ["sold"], { soldFrom: null, soldTo: null, soldMode: "" }]);
  assert.equal(count(list, { soldFrom: 2020, soldMode: "hide" }), null); // "not sold" keeps unknown homes in
  assert.equal(count(list, { noFloodZone: true }).count, 3);
  assert.equal(count(list, { noFloodZone: true, opt: "noFloodZone" }), null); // Optional: leaves nothing out
  assert.equal(count([home("x", { FloodZone: "AE" })], { noFloodZone: true, soldFrom: 2020 }), null); // out for a known reason
  assert.equal(count([home("n", {}, { NoPin: true })], { noFloodZone: true }), null);
});

test("schools and parks: unknown is not the same as no", () => {
  setSchoolGrades({ a: "ABA", b: "CBA", c: "-BA" });
  const list = ["a", "b", "c", "d"].map((id) => home(id));
  assert.equal(count(list, { schoolGrade: "A", schoolLevel: "elementary" }).count, 2); // c (no grade), d (not covered)
  assert.equal(count(list, { schoolGrade: "A", schoolLevel: "all" }).count, 1); // c's middle school is a B: a known no
  setSchoolGrades(null);
  const near = [home("p", { PlacesKnown: true, ParkM: 300, BusyRoadM: null }), home("q", { PlacesKnown: true, ParkM: null }), home("r")];
  assert.equal(count(near, { parkMax: 800 }).count, 1); assert.equal(count(near, { awayBusy: true }).count, 1);
});

test("a unit number in a single-family address: no below-area badge, and not used to compare others", () => {
  for (const s of ["16750 Ne 14th Avenue 301", "16750 NE 14th Avenue 301", "12 Lake Drive #4B", "2700 Coral Springs Drive 101", "100 Sunrise Boulevard N 12b", "9 Palm Court Apt 3", "5 Main Street C-12"]) assert.ok(isUnitAddress(s), s);
  for (const s of ["12 Main Street", "4500 NW 27th Avenue", "100 Sunrise Boulevard N", "2310 Avenue D", "1500 Highway 441", "88 County Road 12", "700 SW 5th", "", null]) assert.ok(!isUnitAddress(s), String(s));
  const houses = Array.from({ length: 6 }, (_, i) => home(`h${i}`, {}, { PropertyType: "Single Family", ListPrice: 400000 }));
  const unit = home("u", {}, { PropertyType: "Single Family", ListPrice: 86000, StreetAddress: "16750 NE 14th Avenue 301" });
  annotateArea([...houses, unit]);
  assert.equal(unit.areaDiff, null); assert.equal(houses[0].areaMedian.ppsf, 400);
});

test("old links with a status filter still show every home", () => {
  const f = fromQuery("statusActive=0&statusPending=1&bedsMin=3");
  assert.ok(matches(home("a"), f)); assert.ok(!("statusActive" in f));
  assert.ok(matches(home("a"), { ...defaults(), statusActive: false })); // a search saved before Dec 23
});

test("street directions keep their capitals", () => {
  const l = normalizeListing({ ListingKey: "1", ListPrice: 1, UnparsedAddress: "16750 NW 14TH AVENUE 301, MIAMI, FL 33162", City: "MIAMI", CountyOrParish: "Miami-Dade", Latitude: 25.9, Longitude: -80.2, PropertyType: "Residential" });
  assert.equal(l.StreetAddress, "16750 NW 14th Avenue 301"); assert.match(l.UnparsedAddress, /^16750 NW 14th Avenue 301, Miami, FL/);
});
