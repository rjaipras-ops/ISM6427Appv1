// Reviewer levels, points and badges (js/reviewer.js): the rules shown to reviewers under
// "How points and levels work" on My reviews.
import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewerStats, firstReviews, isFirstToTour, isDetailed, nextStepText, levelsByUser, POINTS } from "../js/reviewer.js";

const NOW = Date.parse("2026-12-20T12:00:00Z");
const ALL = { overall: 4, condition: 4, matchesListing: 4, layout: 4, neighborhood: 4, noise: 4 };
let n = 0;
const rv = (o = {}) => ({
  id: `r${++n}`, userId: "u1", listingId: `L${n}`, homeKey: `${n} main st|33301`, createdAt: "2026-12-01T10:00:00Z",
  status: "published", ratings: { overall: 4 }, helpful: 0, ...o,
});

test("a plain review earns 10 points and Scout", () => {
  const s = reviewerStats([rv()], "u1", { now: NOW, first: new Map() });
  assert.equal(s.count, 1);
  assert.equal(s.points, POINTS.review);
  assert.equal(s.level.key, "scout");
  assert.equal(nextStepText(s), "4 more reviews to reach Contributor");
});

test("points never depend on the star rating", () => {
  const low = reviewerStats([rv({ ratings: { ...ALL, overall: 1 }, pros: "x" })], "u1", { now: NOW, first: new Map() });
  const high = reviewerStats([rv({ ratings: { ...ALL, overall: 5 }, pros: "x" })], "u1", { now: NOW, first: new Map() });
  assert.equal(low.points, high.points);
});

test("detailed = every category rated plus liked or watch out", () => {
  assert.equal(isDetailed(rv({ ratings: ALL, cons: "noisy road" })), true);
  assert.equal(isDetailed(rv({ ratings: ALL })), false);
  assert.equal(isDetailed(rv({ ratings: { overall: 5 }, pros: "light" })), false);
});

test("helpful votes count 2 points each, at most 5 per review", () => {
  const s = reviewerStats([rv({ helpful: 40 })], "u1", { now: NOW, first: new Map() });
  assert.equal(s.points, POINTS.review + 5 * POINTS.helpful);
  assert.equal(s.helpful, 40); // the real count still shows and counts toward levels
});

test("more than 3 reviews in a day: the extra ones earn no points", () => {
  const day = Array.from({ length: 5 }, (_, i) => rv({ createdAt: `2026-12-01T1${i}:00:00Z` }));
  const s = reviewerStats(day, "u1", { now: NOW, first: new Map() });
  assert.equal(s.count, 5);
  assert.equal(s.points, 3 * POINTS.review);
  assert.equal(s.level.key, "scout"); // only 3 of the 5 count toward levels
});

test("held, hidden and sample reviews don't count", () => {
  const s = reviewerStats([rv({ status: "pending" }), rv({ status: "hidden" }), rv({ sample: true })], "u1", { now: NOW });
  assert.equal(s.count, 0);
  assert.equal(s.level.key, "visitor");
});

test("first to tour counts only after 3 days, and only for the earliest review", () => {
  const a = rv({ homeKey: "1 ocean dr|33139", createdAt: "2026-12-18T12:00:00Z" });
  const b = rv({ homeKey: "1 ocean dr|33139", userId: "u2", createdAt: "2026-12-18T13:00:00Z" });
  const first = firstReviews([a, b]);
  assert.equal(isFirstToTour(a, first, NOW), false); // 2 days old
  assert.equal(isFirstToTour(a, first, NOW + 864e5), true);
  assert.equal(isFirstToTour(b, first, NOW + 864e5), false);
  // a hidden earlier review doesn't take the spot
  const hiddenFirst = firstReviews([{ ...a, status: "hidden" }, b]);
  assert.equal(isFirstToTour(b, hiddenFirst, NOW + 2 * 864e5), true);
});

test("Top Reviewer needs 15 reviews and 25 helpful votes", () => {
  const many = Array.from({ length: 15 }, (_, i) => rv({ createdAt: `2026-11-${String(i + 1).padStart(2, "0")}T10:00:00Z`, helpful: 1 }));
  const s = reviewerStats(many, "u1", { now: NOW, first: new Map() });
  assert.equal(s.level.key, "contributor");
  assert.equal(nextStepText(s), "10 more Helpful votes to reach Top Reviewer");
  many[0].helpful = 11;
  assert.equal(reviewerStats(many, "u1", { now: NOW, first: new Map() }).level.key, "top");
});

test("badges: condo pro, ZIP expert, most helpful, Spanish", () => {
  const rows = Array.from({ length: 5 }, (_, i) => rv({ createdAt: `2026-11-0${i + 1}T10:00:00Z`, homeKey: `${i} bay rd|33139`, listingId: `C${i}`, helpful: 2 }));
  rows[0].lang = "es";
  const s = reviewerStats(rows, "u1", { now: NOW, first: new Map(), typeOf: () => "Condo" });
  const got = Object.fromEntries(s.badges.map((b) => [b.key, b.earned]));
  assert.deepEqual(got, { first: false, condo: true, zip: true, helpful: true, spanish: true });
  assert.equal(s.badges.find((b) => b.key === "zip").detail, "33139");
});

test("levelsByUser gives each reviewer their own level", () => {
  const m = levelsByUser([rv(), rv({ userId: "u2" }), ...Array.from({ length: 5 }, (_, i) => rv({ userId: "u3", createdAt: `2026-11-0${i + 1}T10:00:00Z` }))], { now: NOW });
  assert.equal(m.get("u1").key, "scout");
  assert.equal(m.get("u3").key, "contributor");
});

test("the public review data keeps language, home type and ZIP for the author only", async () => {
  const { publicReview } = await import("../netlify/lib/reviews.mjs");
  const r = rv({ lang: "es", propertyType: "Condo", postalCode: "33160", helpfulBy: ["x"] });
  const other = publicReview(r, { id: "someone-else" }), anon = publicReview(r), own = publicReview(r, { id: "u1" });
  for (const v of [other, anon]) { assert.equal("lang" in v, false); assert.equal("propertyType" in v, false); assert.equal("postalCode" in v, false); }
  assert.equal(own.lang, "es"); assert.equal(own.propertyType, "Condo"); assert.equal(own.postalCode, "33160");
  assert.equal("helpfulBy" in own, false);
});
