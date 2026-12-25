// GET /api/features — which optional features have their keys set in Netlify, so the page can hide
// the ones that are off (commute search: ORS_API_KEY; rooftop solar: GOOGLE_SOLAR_API_KEY; voice notes: GROQ_API_KEY; email alerts: see lib/alerts.mjs), and the ad tags' IDs
// (netlify/lib/ads.mjs; those are public, every site that uses them shows them in its pages).
import { commuteEnabled } from "../lib/commute.mjs";
import { solarEnabled } from "../lib/solar.mjs";
import { voiceEnabled } from "../lib/voice.mjs";
import { alertsReady } from "../lib/alerts.mjs";
import { adConfig } from "../lib/ads.mjs";

export default async () => Response.json({ commute: commuteEnabled(), solar: solarEnabled(), voice: voiceEnabled(), alerts: alertsReady(), ads: adConfig() }, {
  headers: { "Cache-Control": "public, max-age=600", "Netlify-CDN-Cache-Control": "public, s-maxage=600" },
});

// (Per visitor, per 3 minutes: tests/rate-limits.test.mjs.)
export const config = { path: "/api/features", rateLimit: { windowLimit: 120, windowSize: 180, aggregateBy: ["ip", "domain"] } };
