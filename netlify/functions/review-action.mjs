// POST /api/reviews/:id/delete   — delete your own review
// POST /api/reviews/:id/edit     — edit your own review (same checks and screening as a new one)
// POST /api/reviews/:id/helpful  — mark a review helpful (one vote per user)
// POST /api/reviews/:id/report   — report a review { reason, note } (one report per user)
import { sessionUser, sameOrigin, json } from "../lib/auth.mjs";
import { deleteReview, editReview, markHelpful, reportReview, publicReview, reviewsNow, HELD_NOTES } from "../lib/reviews.mjs";

export default async (req, context) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, { status: 405 });
  if (!sameOrigin(req)) return json({ error: "Forbidden" }, { status: 403 });
  const user = await sessionUser(req);
  if (!user) return json({ error: "Sign in first." }, { status: 401 });
  const { id, action } = context.params || {};
  if (action === "delete") return (await deleteReview(id, user)) ? json({ ok: true }) : json({ error: "Not found" }, { status: 404 });
  if (action === "edit") {
    const input = await req.json().catch(() => null);
    if (!input) return json({ error: "Bad request" }, { status: 400 });
    const r = await editReview(id, input, user);
    if (r.errors) return json({ error: r.errors[0], errors: r.errors }, { status: r.status || 422 });
    const { homes, off } = await reviewsNow(), review = publicReview(r.review, user, homes, off);
    return json({ review, held: r.held || Boolean(review.heldFor), heldReasons: [...r.heldReasons, ...(review.heldFor ? [HELD_NOTES[review.heldFor]] : [])] });
  }
  if (action === "helpful") {
    const n = await markHelpful(id, user);
    return n == null ? json({ error: "Not found" }, { status: 404 }) : json({ helpful: n });
  }
  if (action === "report") {
    const body = await req.json().catch(() => ({}));
    const r = await reportReview(id, user, body.reason, body.note);
    return r.error ? json({ error: r.error }, { status: r.status || 422 }) : json(r);
  }
  return json({ error: "Unknown action" }, { status: 404 });
};

export const config = { path: "/api/reviews/:id/:action" };
