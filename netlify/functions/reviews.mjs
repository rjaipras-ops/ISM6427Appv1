// GET  /api/reviews  — published reviews (+ the signed-in user's own), and homes with reviews turned off
// POST /api/reviews  — create a review (must be signed in); may be held for approval, or not shown yet (visibility.mjs)
import { sessionUser, sameOrigin, json } from "../lib/auth.mjs";
import { createReview, publicReview, reviewsNow, visibleTo } from "../lib/reviews.mjs";
import { savedHomes } from "../lib/visibility.mjs";

export default async (req) => {
  if (req.method === "GET") {
    const [user, { rows, homes, off, reviewsDisabled }] = await Promise.all([sessionUser(req), reviewsNow()]);
    return json({ reviews: visibleTo(rows, user, homes, off).map((r) => publicReview(r, user, homes, off)), reviewsDisabled });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed" }, { status: 405 });
  if (!sameOrigin(req)) return json({ error: "Forbidden" }, { status: 403 });
  const user = await sessionUser(req);
  if (!user) return json({ error: "Sign in to post a review." }, { status: 401 });
  const input = await req.json().catch(() => null);
  if (!input) return json({ error: "Bad request" }, { status: 400 });
  const r = await createReview(input, user);
  if (r.errors) return json({ error: r.errors[0], errors: r.errors }, { status: 422 });
  return json({ review: publicReview(r.review, user, await savedHomes()), held: r.held, heldReasons: r.heldReasons }, { status: 201 });
};

// (Per visitor, per 3 minutes: tests/rate-limits.test.mjs.)
export const config = { path: "/api/reviews", rateLimit: { windowLimit: 120, windowSize: 180, aggregateBy: ["ip", "domain"] } };
