// The Google Ads tag, and the Reddit pixel when its ID is set. js/app.js and js/adtags-page.js load this file once the
// page is up and idle, so it never delays homes. Not loaded: for browsers that send Global Privacy Control, the site
// owner, previews of the site, automated browsers, visitors who turned it off on the privacy page, or in Europe, where
// these tags need consent first (tagsAllowed).
//
// What they're told: that an action happened, never what. No name, email, phone, address, home, filter or typed text.
// Personalized ads are off (housing ads).
import { AD_EVENTS, GOOGLE_TAG } from "./adevents.js";
import { trackingOnly } from "./visits.js";

const SENT = "toured.adSent";
const inEurope = () => { try { return /^(Europe|Atlantic\/(Reykjavik|Canary|Madeira|Azores|Faroe))/.test(Intl.DateTimeFormat().resolvedOptions().timeZone || ""); } catch { return false; } };

export function tagsAllowed() {
  if (navigator.globalPrivacyControl === true || inEurope()) return false;
  try {
    if (localStorage.getItem("toured.noStats") === "1" || localStorage.getItem("toured.noAds") === "1") return false;
    if (localStorage.getItem("toured.statsTest") === "1") return true; // (tests on a local server only)
  } catch { /* private mode */ }
  return !(navigator.webdriver || /--[\w-]+\.netlify\.app$/.test(location.hostname));
}

/** Starts the tags; returns send(step). `ads`: { reddit } or null; `click`: the ad link this visitor came from, or null. */
export function startAdTags(ads, click) {
  if (!tagsAllowed()) return () => {};
  // What this visit already told them (kept until the tab closes), with an ID so a repeat is recognized as one.
  const tags = click?.tags || "";
  let memo = null;
  try { memo = JSON.parse(sessionStorage.getItem(SENT) || "null"); } catch { /* private mode */ }
  if (!memo || memo.click !== tags) memo = { click: tags, id: crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`, sent: [] };
  const google = startGoogle();
  const reddit = ads?.reddit && click?.source === "redditAd" ? startReddit(ads.reddit, click) : null;
  return (step) => {
    if (memo.sent.includes(step) || !(step in AD_EVENTS || step === "arrive")) return;
    memo.sent.push(step);
    try { sessionStorage.setItem(SENT, JSON.stringify(memo)); } catch { /* private mode */ }
    const id = `${memo.id}-${step}`, e = AD_EVENTS[step];
    if (e?.google) google(e.google, id);
    const r = e ? e.reddit : ["PageVisit"];
    if (r) reddit?.(r, id);
  };
}

/** Scripts on this page read "iToured" as its title; the browser's tab, bookmarks and history keep the real one. */
function hideTitle() {
  const real = Object.getOwnPropertyDescriptor(Document.prototype, "title");
  try { Object.defineProperty(document, "title", { configurable: true, get: () => "iToured", set(v) { real.set.call(document, v); } }); return true; } catch { return false; }
}

// Google's current snippet (gtm.js with the account's AW- ID; "config" commands aren't supported with it).
// The page address and title it is given: the site's front door plus the ad's own parameters. The real address would
// carry the search on screen, and a listing page's title its street address. (Tested Dec 22, 2026 with the real script: it
// uses page_location, but ignores page_title and reads document.title, so hideTitle() answers "iToured" there.)
export function startGoogle() {
  window.dataLayer = window.dataLayer || [];
  const gtag = function () { window.dataLayer.push(arguments); };
  if (!window.__touredGoogleTag) {
    if (!hideTitle()) return () => {};
    window.__touredGoogleTag = true;
    const tags = trackingOnly(location.search);
    gtag("consent", "default", { ad_storage: "granted", ad_user_data: "granted", analytics_storage: "denied", ad_personalization: "denied" });
    gtag("set", { page_location: `${location.origin}/${tags ? `?${tags}` : ""}`, page_title: "iToured", allow_ad_personalization_signals: false });
    gtag("js", new Date());
    const s = document.createElement("script");
    s.async = true; s.src = `https://www.googletagmanager.com/gtm.js?id=${GOOGLE_TAG}`;
    document.head.append(s);
  }
  return (label, id) => gtag("event", "conversion", { send_to: `${GOOGLE_TAG}/${label}`, value: 1.0, currency: "USD", transaction_id: id });
}

// Reddit's script reads the page it runs on (email boxes, page text, titles), which here means the tour request form and
// MLS listings. So it runs in an empty, sealed frame (ad-pixel.html) that can't see this page and gets only event names.
function startReddit(id, click) {
  const cid = new URLSearchParams(click.tags).get("rdt_cid") || "";
  const f = document.createElement("iframe"), queue = [];
  let ready = false;
  f.setAttribute("sandbox", "allow-scripts"); f.setAttribute("aria-hidden", "true"); f.tabIndex = -1; f.referrerPolicy = "no-referrer";
  f.style.cssText = "position:absolute;width:0;height:0;border:0;visibility:hidden";
  f.src = `/ad-pixel.html?id=${encodeURIComponent(id)}${cid ? `&rdt_cid=${encodeURIComponent(cid)}` : ""}`;
  const post = (m) => f.contentWindow?.postMessage(m, "*"); // (a sealed frame has no address to name; it holds only our file)
  addEventListener("message", (e) => {
    if (e.source !== f.contentWindow || e.data !== "ad-pixel-ready" || ready) return;
    ready = true; queue.splice(0).forEach(post);
  });
  document.body.append(f);
  return (event, eventId) => { const m = { event: event[0], custom: event[1] || "", id: eventId }; if (ready) post(m); else queue.push(m); };
}
