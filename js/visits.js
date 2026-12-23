// Visit steps: the names the browser may report (js/journey.js), the server keeps (netlify/lib/journey.mjs)
// and the admin page shows (Admin > Visits). Anonymous counts only: nothing here identifies a person.

/** Steps a visit can reach, each counted once per visit. The first five are the main path, in order. */
export const FUNNEL = ["arrive", "results", "listing", "tourOpen", "tourSent"];
export const STEPS = {
  arrive: "Visits",
  results: "Saw homes",
  listing: "Opened a home",
  tourOpen: "Opened Request a tour",
  tourSent: "Sent a tour request",
  search: "Searched or changed a filter",
  map: "Opened the map (phones)",
  mapGroup: "Opened a map group",
  photos: "Opened the photo viewer",
  save: "Saved a home",
  saveSearch: "Saved a search",
  savedPage: "Looked at Saved",
  signinOpen: "Saw the sign-in window",
  signedIn: "Signed in",
  signup: "Created an account",
  chatOpen: "Opened the chat",
  chatAsk: "Asked the chat something",
  reviewOpen: "Started a tour review",
  reviewSent: "Posted a tour review",
  reviewLive: "Tour review published at once",
  tourNote: "Saved a private tour note",
  voiceNote: "Recorded a voice note",
  tourAgain: "Saved notes on another home too",
  noteReview: "Posted a review from tour notes",
  voiceReview: "Posted a review from voice notes",
  lookup: "Used Look up",
  contactOpen: "Opened Contact us",
  contactSent: "Sent a message",
  installShown: "Saw the Add to home screen pop-up",
  report: "Reported a problem",
};

/** Things that went wrong or got in the way, counted once per visit. */
export const SIGNALS = {
  zero: "A search found 0 homes",
  unmet: "Asked for something the site can't filter",
  slow: "Homes took over 5 seconds to show",
  error: "A page error happened",
  tourFail: "A tour request didn't send",
  formFail: "Netlify Forms didn't take a request (the backup saved it: Admin > Leads)",
  hasAgent: "Has an agent (told to contact them)",
  aiFail: "AI search didn't answer",
};

/** The screen a visit ended on. */
export const SCREENS = {
  search: "Search list",
  map: "Search map (phone)",
  listing: "Home page",
  saved: "Saved",
  tours: "My tours",
  reviews: "My reviews",
  lookup: "Look up",
  other: "Other",
};

/** What was happening when the visit ended, most telling first. */
export const WHY = {
  tourForm: "Tour request form open, not sent",
  contactForm: "Contact form open, not sent",
  signin: "Sign-in window open",
  reviewForm: "Review form open, not posted",
  loading: "Homes still loading",
  zero: "Last search found 0 homes",
  install: "Add to home screen pop-up showing",
  error: "After a page error",
  none: "Nothing unusual",
};

/** How the visit started. The first four are ad clicks, told from the link's click ID or campaign tags. */
export const SOURCES = {
  googleAd: "Google ad",
  youtubeAd: "YouTube ad",
  redditAd: "Reddit ad",
  otherAd: "Another ad",
  direct: "Typed the address or a bookmark",
  app: "Home screen app",
  search: "Search engine",
  social: "Social media",
  own: "Another iToured page",
  other: "Another website",
  tab: "Came back to an open tab",
};

export const AD_SOURCES = ["googleAd", "youtubeAd", "redditAd", "otherAd"];
/** The steps counted per source (Admin > Visits, "What visitors did, by ad"). */
export const SOURCE_FUNNEL = ["arrive", "results", "search", "lookup", "listing", "save", "signup", "reviewOpen", "reviewSent", "tourOpen", "tourSent"];

/* ---------- ad links ---------- */
// The parameters ad platforms and campaign links add to an address. They aren't filters: kept in the address while the
// visitor filters, left out of shared links and of the first-homes request.
const TRACKING = /^(utm_\w+|gclid|gbraid|wbraid|gclsrc|gad_\w+|dclid|rdt_cid|ad_device|ad_loc|fbclid|msclkid|ttclid|srsltid|_gl)$/i;
const parts = (search) => String(search || "").replace(/^\?/, "").split("&").filter(Boolean);
const isTracking = (p) => TRACKING.test(p.split("=")[0]);
/** Only the ad parameters of an address query: "gclid=...&utm_source=...". */
export const trackingOnly = (search) => parts(search).filter(isTracking).join("&").slice(0, 1500);
/** The address query without them. */
export const withoutTracking = (search) => parts(search).filter((p) => !isTracking(p)).join("&");
/** The ad a link came from: a key of AD_SOURCES, or null (not an ad). Google adds the same click ID to search and
 *  YouTube ads, so YouTube is only told apart when the campaign's links say utm_source=youtube. */
export function adSourceOf(search) {
  const p = new URLSearchParams(trackingOnly(search)), v = (k) => (p.get(k) || "").toLowerCase();
  const src = v("utm_source"), google = !!(v("gclid") || v("gbraid") || v("wbraid") || v("dclid"));
  const paid = google || !!v("rdt_cid") || /^(cpc|ppc|cpm|cpv|paid|paid[-_ ]?\w+|display|banner|ads?|video[-_ ]?ads?)$/.test(v("utm_medium"));
  if (!paid) return null;
  if (/youtube|^yt/.test(src)) return "youtubeAd";
  if (google) return "googleAd";
  if (v("rdt_cid") || /reddit/.test(src)) return "redditAd";
  return /google|adwords/.test(src) ? "googleAd" : "otherAd";
}

/** How long the first homes took to show (once per visit). */
export const LOADS = { fast: "Under 2 seconds", ok: "2 to 5 seconds", slow: "5 to 10 seconds", vslow: "Over 10 seconds", quit: "Left before homes showed" };
// "quit" was "left" until Dec 22, 2026: that count also took in visits that opened straight on a home page, Look up
// or Saved and were fine, so it isn't shown any more.
/** The screens whose first homes are timed (the others have none to wait for). */
export const TIMED_SCREENS = ["search", "map", "listing"];

export const DEVICES = { phone: "Phone", computer: "Computer" };

export const loadBucket = (ms) => (ms < 2000 ? "fast" : ms < 5000 ? "ok" : ms < 10000 ? "slow" : "vslow");

/** Where a visitor came from, from the referring page's address (only the site's name is looked at). */
export function sourceOf(referrer, ownHost, standalone) {
  if (standalone) return "app";
  let host = "";
  try { host = new URL(referrer).hostname.replace(/^www\./, ""); } catch { return "direct"; }
  if (!host) return "direct";
  if (host === ownHost.replace(/^www\./, "")) return "own";
  if (/(^|\.)(google|bing|duckduckgo|yahoo|ecosia|brave|yandex|baidu)\.|^search\./.test(host)) return "search";
  if (/(^|\.)(facebook|fb|instagram|t|x|twitter|tiktok|youtube|youtu|linkedin|lnkd|pinterest|reddit|nextdoor|whatsapp|threads)\.(com|co|me|net|be|in)$/.test(host) || /^l\.(facebook|instagram)\.com$/.test(host)) return "social";
  return "other";
}
