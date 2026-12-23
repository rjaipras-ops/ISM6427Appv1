// Seller's review opt-out: when the MLS says InternetConsumerCommentYN is false, the listing shows no tour
// reviews or ratings (listing pages, city pages, the starter file's "reviewed first" order). New ones are still taken.
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeListing } from "../netlify/lib/normalize.mjs";
import { toRow, INDEX_FLAGS, INDEX_SCHEMA } from "../netlify/lib/index-format.mjs";
import { RESO_SELECT } from "../netlify/lib/spark.mjs";
import { commentsOff } from "../netlify/lib/reviews.mjs";
import { rowToListing, reviewsForListing } from "../netlify/lib/seo.mjs";
import { starterRows } from "../netlify/functions/idx-listings.mjs";

const rec = (o = {}) => ({ ListingKey: "K1", ListingId: "A1", ListPrice: 300000, City: "Miami", PostalCode: "33101", StateOrProvince: "FL",
  UnparsedAddress: "1 Main St, Miami, FL 33101", Latitude: 25.77, Longitude: -80.19, PropertyType: "Residential", StandardStatus: "Active", ...o });

test("the feed field is pulled and becomes a packed flag (schema 10)", () => {
  assert.ok(RESO_SELECT.includes("InternetConsumerCommentYN"));
  assert.ok(INDEX_SCHEMA >= 10);
  assert.ok(INDEX_FLAGS.length <= 31);
  assert.equal(normalizeListing(rec({ InternetConsumerCommentYN: false })).CommentsOff, true);
  assert.equal(normalizeListing(rec({ InternetConsumerCommentYN: true })).CommentsOff, false);
  assert.equal(normalizeListing(rec()).CommentsOff, false); // not given: reviews allowed
  const off = toRow(normalizeListing(rec({ InternetConsumerCommentYN: false })));
  const on = toRow(normalizeListing(rec({ InternetConsumerCommentYN: true })));
  assert.equal(commentsOff(off), true);
  assert.equal(commentsOff(on), false);
  assert.equal(commentsOff(undefined), false);
  assert.equal(rowToListing("K1", off).CommentsOff, true);
});

test("listing and city pages show no reviews for an opted-out listing", () => {
  const r = { listingId: "K1", ratings: { overall: 5 } };
  const pr = { byListing: new Map([["K1", [r]]]), byHome: new Map() };
  const off = rowToListing("K1", toRow(normalizeListing(rec({ InternetConsumerCommentYN: false }))));
  const on = rowToListing("K1", toRow(normalizeListing(rec({ InternetConsumerCommentYN: true }))));
  assert.deepEqual(reviewsForListing(off, pr), []);
  assert.equal(reviewsForListing(on, pr).length, 1);
});

test("the starter file doesn't rank an opted-out listing as reviewed", () => {
  const a = toRow(normalizeListing(rec({ ListingKey: "A", ListPrice: 900000, InternetConsumerCommentYN: false })));
  const b = toRow(normalizeListing(rec({ ListingKey: "B", ListPrice: 500000, InternetConsumerCommentYN: true })));
  const c = toRow(normalizeListing(rec({ ListingKey: "C", ListPrice: 800000, InternetConsumerCommentYN: true })));
  const ids = (rows) => rows.map((r) => r[0]);
  // A and C both have reviews; only C is ranked as reviewed.
  assert.deepEqual(ids(starterRows([a, b, c], { reviewed: new Set(["A", "C"]) })), ["C", "B", "A"]);
});

// (Kept until the listing ends, relisted homes, under contract, outages: tests/audit2-server.test.mjs, scenarios A to I.)
