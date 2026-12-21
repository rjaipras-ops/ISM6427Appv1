// Seller's review opt-out: when the MLS says InternetConsumerCommentYN is false, the listing shows no tour
// reviews or ratings (listing pages, city pages, the starter file's "reviewed first" order) and takes no new ones.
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

test("reviews of an opted-out listing are taken, held until the listing ends, then published", async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "optout-"));
  const store = await import("../netlify/lib/store.mjs");
  const R = await import("../netlify/lib/reviews.mjs");
  const { publishedReviews } = await import("../netlify/lib/seo.mjs");
  const offRow = toRow(normalizeListing(rec({ ListingKey: "OFF", UnparsedAddress: "5 Palm Ave, Miami, FL 33101", InternetConsumerCommentYN: false })));
  const onRow = toRow(normalizeListing(rec({ ListingKey: "ON", UnparsedAddress: "9 Oak St, Miami, FL 33101", InternetConsumerCommentYN: true })));
  await store.setIndex({ OFF: offRow, ON: onRow });
  await store.setState({ mode: "live", version: 1 });
  const today = new Date().toISOString().slice(0, 10);
  const input = (listingId, address) => ({ listingId, address, postalCode: "33101", certified: true, tourType: "private_showing", tourDate: today,
    ratings: { overall: 4 }, title: "Bright and quiet", body: "Toured on a Saturday; the unit was bright and the street was quiet all afternoon." });
  const alice = { id: "u1", displayName: "Alice" }, bob = { id: "u2", displayName: "Bob" };

  const a = await R.createReview(input("OFF", "5 Palm Ave, Miami, FL 33101"), alice);
  assert.equal(a.errors, undefined);
  assert.equal(a.review.waitFor, "OFF");
  assert.equal(a.held, true);
  assert.ok(a.heldReasons.some((t) => /after it leaves the market/.test(t)));
  // From "Look up a home" (a parcel key, not a listing): held for the home's opted-out listing.
  const b = await R.createReview(input("parcel-123", "5 Palm Ave, Miami, FL 33101"), bob);
  assert.equal(b.review.waitFor, "OFF");
  // A listing that allows reviews: published as usual.
  const c = await R.createReview(input("ON", "9 Oak St, Miami, FL 33101"), alice);
  assert.equal(c.review.waitFor, undefined);
  assert.equal(c.held, false);

  let index = await store.readIndex();
  let rows = await R.allReviews();
  const shown = (user) => R.visibleTo(rows, user, index).map((r) => R.publicReview(r, user, index));
  assert.deepEqual(shown(null).map((r) => r.listingId), ["ON"]); // nothing of the opted-out home, for anyone else
  const mine = shown(alice).find((r) => r.listingId === "OFF");
  assert.equal(mine.status, "waiting"); // the author sees it, marked as waiting
  assert.equal(R.publicReview(rows[0], bob, index).waitFor, undefined); // others never get the field
  assert.equal(R.visibleTo(rows, null, null).length, 1); // index unavailable: still held
  assert.equal((await publishedReviews()).byListing.has("OFF"), false);

  // The listing ends: the reviews are published.
  await store.setIndex({ ON: onRow });
  await store.setState({ mode: "live", version: 2 });
  index = await store.readIndex(); rows = await R.allReviews();
  assert.deepEqual(shown(null).map((r) => r.listingId).sort(), ["OFF", "ON", "parcel-123"]);
  assert.equal(shown(alice).find((r) => r.listingId === "OFF").status, "published");
  assert.equal((await publishedReviews()).byListing.has("OFF"), true);
});
