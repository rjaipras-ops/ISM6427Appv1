// GET /api/property/lookup?address=...[&parcel=P-16-...]
// GET /api/property/lookup?address=...&quick=1  — only confirms the address (about half a second), so a review can be
// written while the county records load, or without them when the state's parcel server is down.
// Public records for any home in Broward, Palm Beach or St. Lucie, found by address.
// Used by the iToured panel on the MLS Search page.
import { createHash } from "node:crypto";
import { lookupProperty, locateAddress } from "../lib/property.mjs";
import { getJSON, setJSON } from "../lib/store.mjs";

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

export default async (req) => {
  const url = new URL(req.url);
  const address = (url.searchParams.get("address") || "").trim().slice(0, 200);
  const parcelKey = (url.searchParams.get("parcel") || "").trim();
  if (!address) return Response.json({ status: "not_found", message: "Enter an address." }, { status: 400 });
  if (parcelKey && !/^P-\d+-[A-Za-z0-9]+$/.test(parcelKey)) return Response.json({ error: "Bad parcel key" }, { status: 400 });

  if (url.searchParams.get("quick")) {
    try {
      const r = await withTimeout(locateAddress(address), 8000);
      const keep = r.status === "located" || r.status === "choose";
      return Response.json(r, { headers: { "Cache-Control": "public, max-age=3600", ...(keep ? { "Netlify-CDN-Cache-Control": "public, durable, s-maxage=604800" } : {}) } });
    } catch (e) {
      console.error("[property] address check", e.message);
      return Response.json({ status: "error", message: "Lookup is temporarily unavailable. Please try again." }, { status: 502 });
    }
  }

  const cacheKey = `property-lookup/${createHash("sha1").update(`${address.toUpperCase()}|${parcelKey}`).digest("hex")}`;
  const cached = await getJSON(cacheKey);
  if (cached && Date.now() - Date.parse(cached.at) < 7 * 864e5) return Response.json(cached.result, { headers: { "Cache-Control": "public, max-age=3600" } });

  try {
    // Netlify stops functions at ~10 s; the county parcel server is sometimes slow.
    const result = await withTimeout(lookupProperty({ address, parcelKey }), 9000);
    if (result.status === "matched" || result.status === "choose_unit") await setJSON(cacheKey, { at: new Date().toISOString(), result });
    return Response.json(result, { headers: { "Cache-Control": "public, max-age=3600" } });
  } catch (e) {
    if (e.message === "timeout") return Response.json({ status: "slow", message: "County records are slow right now. Trying again…" }, { status: 503 });
    console.error("[property] lookup error", e.message);
    return Response.json({ status: "error", message: "Lookup is temporarily unavailable. Please try again." }, { status: 502 });
  }
};

// (Per visitor, per 3 minutes: tests/rate-limits.test.mjs.)
export const config = { path: "/api/property/lookup", rateLimit: { windowLimit: 60, windowSize: 180, aggregateBy: ["ip", "domain"] } };
