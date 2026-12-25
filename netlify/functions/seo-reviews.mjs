// GET /reviews/<home> — permanent tour-review page for a home that isn't listed right now (see lib/seo.mjs).
import { PAGE_HEADERS, FRESH } from "../lib/page-headers.mjs";
import { renderHomeReviewsPage } from "../lib/seo.mjs";
import { REVIEWS_TAG } from "../lib/visibility.mjs";

export default async (req) => {
  const u = new URL(req.url);
  const m = u.pathname.match(/^\/reviews\/([a-z0-9-]{6,120})\/?$/);
  const r = m ? await renderHomeReviewsPage(m[1]) : null;
  if (!r) return Response.redirect(new URL("/", u.origin).toString(), 302);
  if (r.redirect) return Response.redirect(new URL(r.redirect, u.origin).toString(), 302); // listed again: send to the listing
  return new Response(r.html, { headers: { ...PAGE_HEADERS, ...FRESH, "Netlify-Cache-Tag": REVIEWS_TAG } }); // (cleared at once when a seller hides the address: visibility.mjs restrict)
};

// (Per visitor, per 3 minutes: tests/rate-limits.test.mjs.)
export const config = { path: "/reviews/*", rateLimit: { windowLimit: 60, windowSize: 180, aggregateBy: ["ip", "domain"] } };
