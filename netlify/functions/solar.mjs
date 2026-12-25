// GET /api/solar/:key — rooftop solar potential for a listing (see lib/solar.mjs).
import { solarForListing } from "../lib/solar.mjs";

export default async (req, context) => {
  const key = String(context.params?.key || new URL(req.url).pathname.split("/").pop() || "");
  if (!/^[\w-]{1,64}$/.test(key)) return Response.json({ available: false }, { status: 400 });
  try {
    const r = await solarForListing(key);
    return Response.json(r, {
      headers: r.available
        ? { "Cache-Control": "public, max-age=86400", "Netlify-CDN-Cache-Control": "public, durable, s-maxage=604800" }
        // No roof data, not a house, or the feature is off: that won't change within hours. A failed or capped lookup may.
        : ["off", "not a house", "no data"].includes(r.reason) ? { "Cache-Control": "public, max-age=3600", "Netlify-CDN-Cache-Control": "public, durable, s-maxage=21600" }
        : { "Cache-Control": "no-store" },
    });
  } catch (e) {
    console.warn("[solar]", e.message);
    return Response.json({ available: false }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
};

// (Per visitor, per 3 minutes: tests/rate-limits.test.mjs.)
export const config = { path: "/api/solar/:key", rateLimit: { windowLimit: 60, windowSize: 180, aggregateBy: ["ip", "domain"] } };
