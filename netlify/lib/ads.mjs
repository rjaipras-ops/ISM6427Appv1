// The Reddit pixel's ID, from Netlify's environment variables (Project configuration > Environment variables; a new value
// counts from the next deploy). It's an identifier, not a password: never put an API secret or access token here.
//   REDDIT_PIXEL_ID     a2_xxxxxxxxxxxx      Reddit Ads > Events Manager > Pixel ID (optional: leave out for no Reddit)
// Google's IDs are in js/adevents.js.
/** { reddit } when set and well formed, or null. */
export function adConfig(env = process.env) {
  const v = String(env.REDDIT_PIXEL_ID || "").trim();
  return /^[at]2_[a-z0-9]{4,24}$/.test(v) ? { reddit: v } : null;
}
