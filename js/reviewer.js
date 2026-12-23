// Reviewer levels, points and badges (like Google Local Guides and Yelp), worked out from published reviews.
//
// Rules (also shown to reviewers under "How points and levels work" on My reviews):
// - Points reward writing useful reviews, never the star rating or tone (the FTC's 2024 rule on fake reviews
//   bans incentives that depend on a review's sentiment). Nothing here looks at ratings except whether
//   every category was rated.
// - Only published reviews count (not held, hidden or sample ones), and at most 3 reviews a day count toward
//   points and levels, so posting many reviews quickly doesn't pay.
// - Level names avoid "insider" and "expert": the FTC uses "insider" for reviews by a business's own staff, and
//   "expert" next to a listing can read like a real estate title. Points have no cash value.
// - "First review" counts only after the review has been up 3 days without being hidden.
// - Helpful votes come from other signed-in accounts (one each, never your own), up to 5 per review.
import { reviewHomeKey } from "./homekey.js";

export const POINTS = { review: 10, detailed: 5, first: 5, helpful: 2 };
export const MAX_HELPFUL_PER_REVIEW = 5;
export const MAX_REVIEWS_PER_DAY = 3;
export const FIRST_AFTER_DAYS = 3;
const RATING_KEYS = ["overall", "condition", "matchesListing", "layout", "neighborhood", "noise"];

export const LEVELS = [
  { key: "visitor", name: "Visitor", reviews: 0, helpful: 0, about: "Signed in, no published reviews yet" },
  { key: "scout", name: "Scout", reviews: 1, helpful: 0, about: "1 published tour review" },
  { key: "contributor", name: "Contributor", reviews: 5, helpful: 0, about: "5 published tour reviews" },
  { key: "top", name: "Top Reviewer", reviews: 15, helpful: 25, about: "15 published tour reviews and 25 Helpful votes" },
];

export const BADGES = [
  { key: "first", name: "First review", icon: "🥇", how: "Write the first review of a home (counts after 3 days)" },
  { key: "condo", name: "Condo pro", icon: "🏢", how: "Review 5 condos" },
  { key: "zip", name: "ZIP expert", icon: "📍", how: "Review 5 homes in one ZIP code" },
  { key: "helpful", name: "Most helpful", icon: "👍", how: "Get 10 Helpful votes" },
  { key: "spanish", name: "Review in Spanish", icon: "💬", how: "Write a review in Spanish" },
];

// What a reviewer can tap on the review form (the server keeps only these: netlify/lib/reviews.mjs). As many
// drawbacks as good points, so the form doesn't lean either way, and only the home and street, never the people.
export const MATCH = { better: "Better", same: "About the same", worse: "Worse" };
export const WORTH = { yes: "Yes", maybe: "Maybe", no: "No" };
export const STOOD_OUT = [
  "Great natural light", "Good layout", "Bigger than expected", "Well kept", "Good storage", "Great view", "Quiet street",
  "Dark inside", "Awkward layout", "Smaller than expected", "Needs repairs", "Strong odors", "Road noise", "Signs of water damage",
];
export const LINE_MIN = 10; // characters in "one thing the next buyer should know"
/** The tapped answers as [question, answer] pairs, for showing a review. */
export const tapAnswers = (r) => [
  MATCH[r?.match] && ["Compared with the photos", MATCH[r.match]],
  WORTH[r?.worth] && ["Worth touring", WORTH[r.worth]],
].filter(Boolean);
/** Keeps only answers the form offers. */
export const cleanTaps = (input) => ({
  match: Object.hasOwn(MATCH, input?.match) ? input.match : null,
  worth: Object.hasOwn(WORTH, input?.worth) ? input.worth : null,
  tags: Array.isArray(input?.tags) ? STOOD_OUT.filter((t) => input.tags.includes(t)) : [],
});

const published = (r) => !r.sample && (r.status == null || r.status === "published");
const homeOf = (r) => reviewHomeKey(r) || `listing:${r.listingId}`;
const zipOf = (r) => r.postalCode || String(r.address || "").match(/\b(\d{5})(?:-\d{4})?\s*$/)?.[1] || reviewHomeKey(r)?.match(/(\d{5})$/)?.[1] || null;

/** Every rating category filled in, plus "What you liked" or "Watch out for". */
export const isDetailed = (r) => RATING_KEYS.every((k) => r.ratings?.[k] != null) && Boolean(r.pros || r.cons);

/** The first published review of each home: Map(homeKey -> review). */
export function firstReviews(reviews) {
  const first = new Map();
  for (const r of reviews.filter(published).sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const k = homeOf(r);
    if (!first.has(k)) first.set(k, r);
  }
  return first;
}
/** True when this review is the first of its home and has been up long enough to count. */
export function isFirstToTour(r, first, now = Date.now()) {
  return published(r) && first.get(homeOf(r))?.id === r.id && now - Date.parse(r.createdAt) >= FIRST_AFTER_DAYS * 864e5;
}

/**
 * A reviewer's level, points and badges. `reviews` is every review the page knows about (others' published
 * ones and the reviewer's own); `typeOf(listingId)` gives a home type for reviews saved before the type was
 * stored on the review.
 */
export function reviewerStats(reviews, userId, { now = Date.now(), typeOf = () => null, first = firstReviews(reviews) } = {}) {
  const mine = reviews.filter((r) => r.userId === userId && published(r)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const perDay = {};
  let points = 0, helpful = 0, firsts = 0, condos = 0, spanish = 0, counted = 0;
  const zips = {};
  for (const r of mine) {
    const day = r.createdAt.slice(0, 10);
    perDay[day] = (perDay[day] || 0) + 1;
    const h = Math.max(0, Number(r.helpful) || 0);
    helpful += h;
    const isFirst = isFirstToTour(r, first, now);
    if (isFirst) firsts++;
    if ((r.propertyType || typeOf(r.listingId)) === "Condo") condos++;
    const z = zipOf(r); if (z) zips[z] = (zips[z] || 0) + 1;
    if (r.lang === "es") spanish++;
    if (perDay[day] > MAX_REVIEWS_PER_DAY) continue; // past the daily limit: still listed, no points, not counted for levels
    counted++;
    points += POINTS.review + (isDetailed(r) ? POINTS.detailed : 0) + (isFirst ? POINTS.first : 0) + POINTS.helpful * Math.min(h, MAX_HELPFUL_PER_REVIEW);
  }
  const count = mine.length;
  let li = 0;
  LEVELS.forEach((L, i) => { if (counted >= L.reviews && helpful >= L.helpful) li = i; });
  const level = LEVELS[li], next = LEVELS[li + 1] || null;
  const topZip = Object.entries(zips).sort((a, b) => b[1] - a[1])[0];
  const earned = {
    first: firsts >= 1, condo: condos >= 5, zip: (topZip?.[1] || 0) >= 5, helpful: helpful >= 10, spanish: spanish >= 1,
  };
  const badges = BADGES.map((b) => ({ ...b, earned: earned[b.key], ...(b.key === "zip" && earned.zip ? { detail: topZip[0] } : {}) }));
  const need = next ? { reviews: Math.max(0, next.reviews - counted), helpful: Math.max(0, next.helpful - helpful) } : null;
  const progress = next ? Math.min(1, (Math.min(counted, next.reviews) + Math.min(helpful, next.helpful)) / (next.reviews + next.helpful)) : 1;
  return { count, points, helpful, firsts, level, next, need, progress, badges };
}

/** Level for every reviewer at once (for the name tags on reviews). Map(userId -> level). */
export function levelsByUser(reviews, opts = {}) {
  const first = firstReviews(reviews);
  const out = new Map();
  for (const id of new Set(reviews.filter(published).map((r) => r.userId))) out.set(id, reviewerStats(reviews, id, { ...opts, first }).level);
  return out;
}

/** What to say on the way to the next level, e.g. "3 more reviews to reach Contributor". */
export function nextStepText(s) {
  if (!s.next) return "You've reached the top level.";
  const parts = [];
  if (s.need.reviews) parts.push(`${s.need.reviews} more review${s.need.reviews === 1 ? "" : "s"}`);
  if (s.need.helpful) parts.push(`${s.need.helpful} more Helpful vote${s.need.helpful === 1 ? "" : "s"}`);
  return `${parts.join(" and ")} to reach ${s.next.name}`;
}
