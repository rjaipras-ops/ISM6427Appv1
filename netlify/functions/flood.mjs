// GET /api/flood?all=1        -> { date, source, zones: { [ListingId]: zone } } (the daily job and the
//                                 browser's "Not in a flood zone" filter use it)
// GET /api/flood?id=<ListingId> -> { date, source, zone, risk } for one listing's page
// Public data from FEMA's National Flood Hazard Layer.
import { loadFlood, floodRisk } from "../lib/flood.mjs";

/** One listing's flood zone. */
export async function floodFor(id) {
  const d = await loadFlood(), known = Object.prototype.hasOwnProperty.call(d.zones, id), zone = known ? d.zones[id] : null;
  return { date: d.date, source: d.source, known, zone: zone || null, risk: floodRisk(zone) };
}

export default async (req) => {
  const u = new URL(req.url);
  const cache = { "Cache-Control": "public, max-age=900" };
  const id = u.searchParams.get("id");
  if (id) return Response.json(await floodFor(id.slice(0, 40)), { headers: cache });
  const d = await loadFlood();
  return Response.json({ date: d.date, source: d.source, zones: d.zones }, { headers: cache });
};

// (Per visitor, per 3 minutes: tests/rate-limits.test.mjs.)
export const config = { path: "/api/flood", rateLimit: { windowLimit: 60, windowSize: 180, aggregateBy: ["ip", "domain"] } };
