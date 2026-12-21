// What the description says about costs and facts the MLS fields leave out (js/remarks.js), and where it's used:
// joining fees in "Cash needed to buy", lot rent in the monthly cost, auctions, impossible floors, a "single family"
// the description calls a condo, the "below area" comparison and the "Recommended" order.
import { test } from "node:test";
import assert from "node:assert/strict";
import { upfrontFees, hasBigUpfrontFee, lotRent, describedAsCondo, openingBid, auctionDate } from "../js/remarks.js";
import { normalizeListing } from "../netlify/lib/normalize.mjs";
import { toRow, INDEX_FLAGS, INDEX_FIELDS, INDEX_SCHEMA } from "../netlify/lib/index-format.mjs";
import { annotateArea, floorInfo, sortListings, matches, defaults } from "../js/filters.js";
import { monthlyCost } from "../js/payment.js";
import { dataIssues } from "../js/datacheck.js";
import { starterRows } from "../netlify/functions/idx-listings.mjs";

const rec = (o = {}) => ({ ListingKey: "K1", ListingId: "A1", ListPrice: 300000, City: "Miami", PostalCode: "33101", StateOrProvince: "FL",
  UnparsedAddress: "1 Main St, Miami, FL 33101", Latitude: 25.77, Longitude: -80.19, PropertyType: "Residential", StandardStatus: "Active", ...o });

const CLUB = "Harbour Ridge is a private, mandatory membership community featuring 2 golf courses. $125,000 Joining Fee ($1,000 Refundable) due at closing. Monthly HOA Fee includes Club Dues.";

test("a joining fee due at closing is found, with its amount", () => {
  const f = upfrontFees(CLUB);
  assert.equal(f.length, 1); // the amenity sentence is the same fee described again
  assert.equal(f[0].amount, 125000);
  assert.match(f[0].text, /Joining Fee/);
  assert.equal(hasBigUpfrontFee(CLUB), true);
  assert.deepEqual(upfrontFees("No initiation fee. Great golf."), []);
  assert.equal(hasBigUpfrontFee("Capital contribution of 2 months HOA due at closing."), false); // a usual condo fee, not a club
  assert.equal(upfrontFees("Capital contribution of 2 months HOA due at closing.").length, 1);
});

test("lot rent and land leases, with the amount when given", () => {
  assert.equal(lotRent("Lot rent is $1,169 per month and includes cable.").amount, 1169);
  assert.equal(lotRent("LOT RENTAL $1,015 MONTLY INCLUDING LANDSCAPING.").amount, 1015);
  assert.equal(lotRent("$1250 monthly land lease, $79.00 passthrough fees.").amount, 1250);
  assert.equal(lotRent("Lot lease 1,010.97 includes lawn care.").amount, 1010);
  const credit = lotRent("Credit of 3 months lot rent with an acceptable offer!");
  assert.ok(credit && credit.amount === null); // mentioned, amount not given
  assert.equal(lotRent("This 2020 double-wide manufactured home on leased land.").amount, null); // a year isn't rent
  assert.equal(lotRent("No lot rent! You own the land."), null);
  assert.equal(lotRent("Beautiful pool home."), null);
});

test("condo wording, opening bids and auction dates", () => {
  assert.equal(describedAsCondo("This condo comes fully furnished."), true);
  assert.equal(describedAsCondo("A condo alternative with no HOA."), false);
  assert.equal(openingBid("Seller guarantees free and clear title. Suggested opening bid 44,000"), true);
  assert.equal(openingBid("Priced to sell."), false);
  const d = auctionDate("Live Real Estate Auction! Saturday Dec 5 at 11am! 10% due at time of sale.", "2026-11-23");
  assert.equal(d.toISOString().slice(0, 10), "2026-12-05");
  assert.equal(auctionDate("Auction Jan 9 at noon.", "2026-12-15").toISOString().slice(0, 10), "2027-01-09"); // next year
  assert.equal(auctionDate("No date here.", "2026-12-01"), null);
});

test("the sync stores the fee, lot rent and type conflict in the index (schema 11)", () => {
  assert.ok(INDEX_SCHEMA >= 11);
  assert.ok(INDEX_FLAGS.length <= 31);
  const club = normalizeListing(rec({ PublicRemarks: CLUB, PropertySubType: "Condominium" }));
  assert.equal(club.demo.UpfrontFee, true);
  const park = normalizeListing(rec({ PublicRemarks: "Lot rent is $650/mo.", PropertySubType: "Manufactured Home" }));
  assert.equal(park.demo.LotRent, 650);
  assert.equal(park.demo.LotRentMissing, false);
  const row = toRow(park);
  assert.equal(row[INDEX_FIELDS.indexOf("demo.LotRent")], 650);
  const credit = normalizeListing(rec({ PublicRemarks: "Credit of 3 months lot rent!", PropertySubType: "Manufactured Home" }));
  assert.equal(credit.demo.LotRentMissing, true);
  const sf = normalizeListing(rec({ PublicRemarks: "This condo comes furnished.", PropertySubType: "Single Family Residence", UnitNumber: "111" }));
  assert.equal(sf.PropertyType, "Single Family");
  assert.equal(sf.demo.TypeConflict, true);
  const house = normalizeListing(rec({ PublicRemarks: "Near a condo tower.", PropertySubType: "Single Family Residence" }));
  assert.equal(house.demo.TypeConflict, false); // no unit number: a house
});

const home = (id, o = {}, demo = {}) => ({ ListingId: id, PropertyType: "Condo", PostalCode: "33101", City: "Miami", LivingArea: 1000,
  ListPrice: 300000, Latitude: 25.7, Longitude: -80.2, demo: { DaysOnMarket: 3, StandardStatus: "Active", ...demo }, ...o });

test("below area leaves out auctions, club fees, lot rent and type conflicts", () => {
  const base = Array.from({ length: 8 }, (_, i) => home(`N${i}`, { ListPrice: 300000 + i * 1000 }));
  const odd = [home("AU", { ListPrice: 50000 }, { Auction: true }), home("FEE", { ListPrice: 35000 }, { UpfrontFee: true }),
    home("LOT", { ListPrice: 25000 }, { LotRentMissing: true }), home("TC", { ListPrice: 50000 }, { TypeConflict: true }), home("OK", { ListPrice: 150000 })];
  const all = [...base, ...odd];
  annotateArea(all);
  for (const id of ["AU", "FEE", "LOT", "TC"]) assert.equal(all.find((l) => l.ListingId === id).areaDiff, null, id);
  assert.ok(all.find((l) => l.ListingId === "OK").areaDiff <= -40);
});

test("lot rent counts in the monthly cost; an unknown amount keeps the home out of a monthly cost search", () => {
  const a = home("A", { PropertyType: "Mobile/Manufactured", ListPrice: 25000 }, { LotRent: 700 });
  const b = home("B", { PropertyType: "Mobile/Manufactured", ListPrice: 25000 });
  assert.equal(Math.round(monthlyCost(a).total - monthlyCost(b).total), 700);
  const f = { ...defaults(), payMax: 5000 };
  assert.equal(matches(home("C", {}, { LotRentMissing: true }), f), false);
  assert.equal(matches(home("D"), f), true);
});

test("a unit floor above the building's stories isn't used, and is flagged", () => {
  const l = home("F", {}, { UnitFloor: 2, StoriesTotal: 1 });
  assert.equal(floorInfo(l).floor, null);
  assert.equal(floorInfo(l).conflict, 2);
  assert.equal(matches(l, { ...defaults(), floorPos: "ground" }), false);
  assert.ok(dataIssues({ ...l, Source: "mls" }).some((x) => x.key === "floor"));
  assert.equal(floorInfo(home("G", {}, { UnitFloor: 3, StoriesTotal: 8 })).floor, 3);
});

test("a passed auction date is flagged on the listing page", () => {
  const l = home("H", {}, { Auction: true, ListingContractDate: "2026-11-23", PublicRemarks: "Live Real Estate Auction! Saturday Dec 5 at 11am!" });
  const later = Date.now;
  Date.now = () => Date.parse("2026-12-21T12:00:00Z");
  try { assert.ok(dataIssues(l).some((x) => x.key === "auctionDate")); } finally { Date.now = later; }
});

test("Recommended: reviewed first, then the newest listings, not the cheapest", () => {
  const rows = [home("20261201000000", { ListPrice: 18000 }), home("20261220000000", { ListPrice: 650000 }), home("20261210000000", { ListPrice: 400000 }),
    home("20261101000000", { ListPrice: 90000 }, { DaysOnMarket: 50 })];
  assert.deepEqual(sortListings(rows, "relevant", {}).map((l) => l.ListingId), ["20261220000000", "20261210000000", "20261201000000", "20261101000000"]);
});

test("the starter file follows the same order and skips rentals priced as sales", () => {
  const r = (key, price) => toRow(normalizeListing(rec({ ListingKey: key, ListPrice: price })));
  const ids = starterRows([r("20261201", 18000), r("20261220", 650000), r("20261215", 2600), r("20261210", 400000)]).map((x) => x[0]);
  assert.deepEqual(ids, ["20261220", "20261210", "20261201"]);
});
