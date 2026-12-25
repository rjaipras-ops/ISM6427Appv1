// GET /api/lastsale?all=1 -> { date, source, sales: { [ListingId]: "YYYY-MM" | "" | "~YYYY-MM" } }
//                            (the browser's "Last sold" filter and the daily job use it)
// Public records, dates only (no names, no prices). Worked out by the daily job.
import { loadLastSale } from "../lib/lastsale.mjs";

export default async () => {
  const d = await loadLastSale();
  // The data changes once a day: let Netlify's CDN answer repeat requests instead of this function.
  return Response.json({ date: d.date, source: d.source, sales: d.sales }, {
    headers: { "Cache-Control": "public, max-age=900", "Netlify-CDN-Cache-Control": "public, durable, s-maxage=3600, stale-while-revalidate=600" },
  });
};

// (Per visitor, per 3 minutes: tests/rate-limits.test.mjs.)
export const config = { path: "/api/lastsale", rateLimit: { windowLimit: 60, windowSize: 180, aggregateBy: ["ip", "domain"] } };
