// GET /api/home/<ListingId> — what a listing page shows from the daily public-records files, in one answer instead of three
// requests: { flood, places, schools }, each exactly as /api/flood, /api/places and /api/schools give it with ?id=
// (those stay for pages opened before this one existed). The files change once a day: kept an hour at the edge.
import { floodFor } from "./flood.mjs";
import { placesFor } from "./places.mjs";
import { schoolsFor } from "./schools.mjs";

export default async (req, context) => {
  const id = String(context?.params?.id || new URL(req.url).pathname.split("/").pop() || "");
  if (!/^[\w-]{1,40}$/.test(id)) return Response.json({ error: "Bad listing ID" }, { status: 400 });
  const [flood, places, schools] = await Promise.all([floodFor(id), placesFor(id), schoolsFor(id)].map((p) => p.catch(() => null)));
  const all = flood?.date && places?.date && schools?.date; // a file that couldn't be read isn't kept as an answer
  return Response.json({ flood, places, schools }, { headers: all
    ? { "Cache-Control": "public, max-age=900", "Netlify-CDN-Cache-Control": "public, durable, s-maxage=3600, stale-while-revalidate=21600" }
    : { "Cache-Control": "public, max-age=60" } });
};

// (Per visitor, per 3 minutes: tests/rate-limits.test.mjs.)
export const config = { path: "/api/home/:id", rateLimit: { windowLimit: 90, windowSize: 180, aggregateBy: ["ip", "domain"] } };
