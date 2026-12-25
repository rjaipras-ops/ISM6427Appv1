// GET /api/idx/parcel/:key — public parcel records for a listing (Florida DOR data).
// Returns { status: "pending" } if the county server is slow; the scheduled sync
// finishes the lookup and the next request gets it.
import { getParcel } from "../lib/detail.mjs";
import { homeTag } from "../lib/purge.mjs";

export default async (req, context) => {
  const key = String(context.params?.key || new URL(req.url).pathname.split("/").pop() || "");
  if (!/^[\w-]{1,64}$/.test(key)) return Response.json({ error: "Bad listing key" }, { status: 400 });
  try {
    const r = await getParcel(key, { later: context.waitUntil ? (p) => context.waitUntil(p) : undefined });
    return Response.json(r, { headers: r.status === "pending" ? { "Cache-Control": "no-store" }
      : { "Cache-Control": "public, max-age=600", "Netlify-CDN-Cache-Control": "public, durable, s-maxage=600", "Netlify-Cache-Tag": homeTag(key) } }); // (cleared at once when the seller hides the address)
  } catch (e) {
    console.error("[IDX] parcel error", key, e.message);
    return Response.json({ status: "error", parcel: null }, { status: 502 });
  }
};

// (Per visitor, per 3 minutes: tests/rate-limits.test.mjs.)
export const config = { path: "/api/idx/parcel/:key", rateLimit: { windowLimit: 90, windowSize: 180, aggregateBy: ["ip", "domain"] } };
