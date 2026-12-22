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
  chatOpen: "Opened the chat",
  chatAsk: "Asked the chat something",
  reviewOpen: "Started a tour review",
  reviewSent: "Posted a tour review",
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

/** How the visit started. */
export const SOURCES = {
  direct: "Typed the address or a bookmark",
  app: "Home screen app",
  search: "Search engine",
  social: "Social media",
  own: "Another iToured page",
  other: "Another website",
  tab: "Came back to an open tab",
};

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
