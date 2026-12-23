// Authors can edit their own reviews: same checks and screening as a new review.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "rev-"));
const R = await import("../netlify/lib/reviews.mjs");
const S = await import("../netlify/lib/store.mjs");
const { INDEX_FIELDS } = await import("../netlify/lib/index-format.mjs");
// The homes are for sale, by sellers who allow reviews (a home nothing is known about is held back: visibility.mjs).
await S.setIndex(Object.fromEntries(["1", "9", "11"].map((n) => { const r = Array(INDEX_FIELDS.length + 1).fill(null), put = (f, v) => { r[INDEX_FIELDS.indexOf(f)] = v; };
  put("StreetAddress", `${n} Main St`); put("City", "Boca Raton"); put("PostalCode", "33431"); r[INDEX_FIELDS.length] = 0; return [`L${n}`, r]; })));
const today = new Date().toISOString().slice(0, 10);
const good = { listingId: "L1", address: "1 Main St, Boca Raton, FL 33431", certified: true, tourType: "private_showing", tourDate: today, ratings: { overall: 4 },
  title: "Bright and quiet", body: "Toured on a Saturday; the unit was bright and the street was quiet all afternoon." };
const alice = { id: "u1", displayName: "Alice" }, bob = { id: "u2", displayName: "Bob" };

test("edit own review; others can't; checks still apply", async () => {
  const { review } = await R.createReview(good, alice);
  assert.ok(review?.id);
  const r1 = await R.editReview(review.id, { ...good, title: "Bright, but a busy street", ratings: { overall: 3 } }, alice);
  assert.equal(r1.review.title, "Bright, but a busy street");
  assert.equal(r1.review.ratings.overall, 3);
  assert.ok(r1.review.editedAt);
  assert.equal(r1.review.id, review.id);
  assert.equal((await R.editReview(review.id, good, bob)).status, 404);
  assert.match((await R.editReview(review.id, { ...good, title: "Nice" }, alice)).errors[0], /10 characters/);
  // A phone number in the text holds the edited review for a check, like a new one.
  const r2 = await R.editReview(review.id, { ...good, body: "Great place, call me at 561-555-1234 to compare notes about the tour." }, alice);
  assert.equal(r2.held, true);
});

test("quick review: taps and one line are enough; only the form's own answers are kept", async () => {
  const carol = { id: "u3", displayName: "Carol" };
  const quick = { listingId: "L9", address: "9 Main St, Boca Raton, FL 33431", certified: true, tourType: "open_house", tourDate: today, ratings: { overall: 3 },
    title: "Smaller than the photos make it look", match: "worse", worth: "maybe", tags: ["Road noise", "Good layout", "Friendly neighbors", "<b>x</b>"] };
  const { review, held, errors } = await R.createReview(quick, carol);
  assert.equal(errors, undefined);
  assert.equal(held, false);
  assert.deepEqual([review.match, review.worth, review.tags, review.body], ["worse", "maybe", ["Good layout", "Road noise"], ""]);
  const e = await R.editReview(review.id, { ...quick, match: "constructor", worth: null, tags: "Road noise" }, carol);
  assert.deepEqual([e.review.match, e.review.worth, e.review.tags], [null, null, []]);
  // Still required: the certification, the overall rating, how it was toured, and the line.
  for (const o of [{ certified: false }, { ratings: {} }, { tourType: null }, { title: " " }]) {
    const r = await R.createReview({ ...quick, listingId: "L10", address: "10 Main St, Boca Raton, FL 33431", ...o }, carol);
    assert.equal(r.errors.length, 1, JSON.stringify(o));
  }
  // The one line is screened like any other text.
  assert.equal((await R.createReview({ ...quick, listingId: "L11", address: "11 Main St, Boca Raton, FL 33431", title: "Call me at 561-555-1234" }, carol)).held, true);
});
