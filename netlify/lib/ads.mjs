// The ad accounts' IDs, from Netlify's environment variables (Project configuration > Environment variables; a new
// value counts from the next deploy). Nothing loads until one is set. They're identifiers, not passwords: never put an
// API secret or access token here.
//   GA4_ID              G-XXXXXXXXXX         Google Analytics 4 > Admin > Data streams > Measurement ID
//   GOOGLE_ADS_ID       AW-123456789         Google Ads > Goals > a conversion action > Tag setup
//   GOOGLE_ADS_LABELS   tour=AbC..., signup=XyZ..., review=..., save=..., listing=..., search=...
//                                            the part after the "/" in each action's send_to; leave out the ones not used
//   REDDIT_PIXEL_ID     a2_xxxxxxxxxxxx      Reddit Ads > Events Manager > Pixel ID
import { AD_EVENTS } from "../../js/adevents.js";

const ok = (v, re) => { v = String(v || "").trim(); return re.test(v) ? v : null; };

/** { ga4, googleAds, labels: { tour: "..." }, reddit } with only what's set and well formed, or null (none). */
export function adConfig(env = process.env) {
  const ga4 = ok(env.GA4_ID, /^G-[A-Z0-9]{4,20}$/), googleAds = ok(env.GOOGLE_ADS_ID, /^AW-\d{6,15}$/), reddit = ok(env.REDDIT_PIXEL_ID, /^[at]2_[a-z0-9]{4,24}$/);
  const labels = {}, known = new Set(Object.values(AD_EVENTS).map((e) => e.key));
  if (googleAds) for (const part of String(env.GOOGLE_ADS_LABELS || "").split(/[,;\s]+/)) {
    const [k, v] = part.split("=");
    if (known.has(k) && /^[\w-]{6,60}$/.test(v || "")) labels[k] = v;
  }
  if (!ga4 && !googleAds && !reddit) return null;
  return { ...(ga4 ? { ga4 } : {}), ...(googleAds ? { googleAds, labels } : {}), ...(reddit ? { reddit } : {}) };
}
