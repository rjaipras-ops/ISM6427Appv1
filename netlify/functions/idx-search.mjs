// GET /api/idx/search?q=hurricane shutters — keyword search over listing descriptions.
// Returns the ListingKeys that contain every word (prefix match) or "quoted phrase".
// With &any=1, q is a list of phrases separated by "|" and a description needs only one of them; &not= is a list of
// phrases it must not have.
import { searchRemarks, searchRemarksAny } from "../lib/remarks.mjs";

export default async (req) => {
  const u = new URL(req.url);
  const q = (u.searchParams.get("q") || "").slice(0, u.searchParams.get("any") ? 1200 : 200);
  const r = u.searchParams.get("any") ? await searchRemarksAny(q.split("|"), (u.searchParams.get("not") || "").slice(0, 1200).split("|")) : await searchRemarks(q);
  const headers = { "Cache-Control": "public, max-age=120" };
  // Reading every description takes seconds on a cold start: Netlify's CDN keeps an answer 5 minutes (as it does the
  // listings file). Never an answer made without the descriptions.
  if (r.searched) headers["Netlify-CDN-Cache-Control"] = "public, durable, s-maxage=300, stale-while-revalidate=600";
  return Response.json({ q, terms: r.terms, count: r.keys.length, keys: r.keys }, { headers });
};

// (Per visitor, per 3 minutes: tests/rate-limits.test.mjs.)
export const config = { path: "/api/idx/search", rateLimit: { windowLimit: 90, windowSize: 180, aggregateBy: ["ip", "domain"] } };
