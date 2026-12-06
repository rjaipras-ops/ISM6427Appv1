// GET /api/flood?all=1        -> { date, source, zones: { [ListingId]: zone } } (the daily job and the
//                                 browser's "Not in a flood zone" filter use it)
// GET /api/flood?id=<ListingId> -> { date, source, zone, risk } for one listing's page
// Public data from FEMA's National Flood Hazard Layer.
import { loadFlood, floodRisk } from "../lib/flood.mjs";

export default async (req) => {
  const u = new URL(req.url);
  const d = await loadFlood();
  const cache = { "Cache-Control": "public, max-age=900" };
  const id = u.searchParams.get("id");
  if (id) {
    const known = Object.prototype.hasOwnProperty.call(d.zones, id.slice(0, 40));
    const zone = known ? d.zones[id.slice(0, 40)] : null;
    return Response.json({ date: d.date, source: d.source, known, zone: zone || null, risk: floodRisk(zone) }, { headers: cache });
  }
  return Response.json({ date: d.date, source: d.source, zones: d.zones }, { headers: cache });
};

export const config = { path: "/api/flood" };
