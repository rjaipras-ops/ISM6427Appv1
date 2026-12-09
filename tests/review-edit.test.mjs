// Authors can edit their own reviews: same checks and screening as a new review.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "rev-"));
const R = await import("../netlify/lib/reviews.mjs");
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
  assert.match((await R.editReview(review.id, { ...good, body: "too short" }, alice)).errors[0], /30 characters/);
  // A phone number in the text holds the edited review for a check, like a new one.
  const r2 = await R.editReview(review.id, { ...good, body: "Great place, call me at 561-555-1234 to compare notes about the tour." }, alice);
  assert.equal(r2.held, true);
});
