// Type of sale: auctions have their own flag (they used to count as foreclosures), an "Auctions only" and a
// "Hide auctions" filter, and the phrase search understands both.
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeListing } from "../netlify/lib/normalize.mjs";
import { toRow, INDEX_FLAGS } from "../netlify/lib/index-format.mjs";
import { parseSearch } from "../js/nlsearch.js";
import { sanitize } from "../netlify/lib/ai-search.mjs";
import { defaults, matches, fromQuery, toQuery, chipsFor } from "../js/filters.js";

const rec = (conds) => ({ ListingKey: "K1", ListingId: "A1", ListPrice: 300000, City: "Miami", PostalCode: "33101", StateOrProvince: "FL",
  Latitude: 25.77, Longitude: -80.19, PropertyType: "Residential", StandardStatus: "Active", SpecialListingConditions: conds });

test("MLS conditions: auction is its own type; bank owned at auction is both", () => {
  const a = normalizeListing(rec("Auction")).demo;
  assert.equal(a.Auction, true); assert.equal(a.Foreclosure, false);
  const b = normalizeListing(rec("Auction,Real Estate Owned")).demo;
  assert.equal(b.Auction, true); assert.equal(b.Foreclosure, true);
  const c = normalizeListing(rec("Standard")).demo;
  assert.equal(c.Auction, false); assert.equal(c.Foreclosure, false);
  // The flag is packed into the index row.
  const row = toRow(normalizeListing(rec("Auction")));
  assert.ok(row[row.length - 1] & (1 << INDEX_FLAGS.indexOf("demo.Auction")));
});

const home = (o = {}) => ({ ListingId: "L1", ListPrice: 300000, BedroomsTotal: 2, BathroomsTotalInteger: 2, PropertyType: "Condo", County: "Broward",
  UnparsedAddress: "1 Main St", demo: { StandardStatus: "Active", ...o } });
const f = (o) => ({ ...defaults(), ...o });

test("filters: auctions only, hide auctions, with the other types of sale", () => {
  assert.equal(matches(home({ Auction: true }), f({ auction: true }), null), true);
  assert.equal(matches(home(), f({ auction: true }), null), false);
  assert.equal(matches(home({ Auction: true }), f({ hideAuction: true }), null), false);
  assert.equal(matches(home(), f({ hideAuction: true }), null), true);
  assert.equal(matches(home({ ShortSale: true }), f({ auction: true, shortSale: true }), null), true); // any ticked kind
  assert.equal(matches(home({ Foreclosure: true, Auction: true }), f({ foreclosure: true, hideAuction: true }), null), false);
  assert.equal(matches(home({ Foreclosure: true }), f({ foreclosure: true, hideAuction: true }), null), true);
  const q = toQuery(f({ hideAuction: true }));
  assert.equal(fromQuery(q).hideAuction, true);
  assert.deepEqual(chipsFor(f({ hideAuction: true })).map((c) => c.label), ["No auctions"]);
});

test("phrase search and AI whitelist", () => {
  const places = { cities: ["Miami"], counties: ["Broward"] };
  assert.equal(parseSearch("3 beds in Miami, no auctions", places).patch.hideAuction, true);
  assert.equal(parseSearch("3 beds in Miami, no auctions", places).patch.auction, undefined);
  assert.equal(parseSearch("auction homes in Miami", places).patch.auction, true);
  assert.deepEqual(sanitize({ hideAuction: true }).patch, { hideAuction: true });
});
