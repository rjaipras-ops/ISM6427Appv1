// GET /api/places?all=1          -> { date, sources, busyAadt, near: { [ListingId]: [parkMeters|null, busyRoadMeters|null] } }
//                                   (the browser's "Near a park" and "Away from busy roads" filters)
// GET /api/places?id=<ListingId> -> { date, sources, busyAadt, known, park: { name, meters }|null, road: { carsPerDay, meters }|null }
// Public data: parks from OpenStreetMap (© OpenStreetMap contributors), busy roads from Florida DOT
// traffic counts. Worked out by the daily job (scripts/records/sources/places.mjs).
import { loadPlaces, compact, forListing } from "../lib/places.mjs";

const head = (d) => ({ date: d.date, sources: d.sources, busyAadt: d.busyAadt });
/** One listing's nearest park and busy road. */
export async function placesFor(id) { const d = await loadPlaces(); return { ...head(d), ...forListing(d, id) }; }

export default async (req) => {
  const u = new URL(req.url);
  const cache = { "Cache-Control": "public, max-age=900" };
  const id = u.searchParams.get("id");
  if (id) return Response.json(await placesFor(id), { headers: cache });
  const d = await loadPlaces();
  return Response.json({ ...head(d), near: compact(d) }, { headers: cache });
};

// (Per visitor, per 3 minutes: tests/rate-limits.test.mjs.)
export const config = { path: "/api/places", rateLimit: { windowLimit: 60, windowSize: 180, aggregateBy: ["ip", "domain"] } };
