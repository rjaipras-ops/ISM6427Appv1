// Google (Analytics 4 and Ads, through one Google tag) and Reddit conversion tags. js/app.js loads this file only for
// visitors who clicked an ad in the last 30 days, once the homes are on screen, and only if an ID is set in Netlify
// (netlify/lib/ads.mjs). Not loaded: for browsers that send Global Privacy Control, the site owner, previews of the
// site and automated browsers (js/journey.js adClick), or in Europe, where these tags need consent first.
//
// What they're told: that an action happened, never what. No name, email, phone, address, home, filter or typed text.
// Personalized ads are off (housing ads). Google and Reddit each get their own events; nothing is imported twice.
import { AD_EVENTS } from "./adevents.js";

const SENT = "toured.adSent";
const inEurope = () => { try { return /^(Europe|Atlantic\/(Reykjavik|Canary|Madeira|Azores|Faroe))/.test(Intl.DateTimeFormat().resolvedOptions().timeZone || ""); } catch { return false; } };

/** Starts the tags; returns send(step). `ads`: { ga4, googleAds, labels, reddit }; `click`: { tags: "gclid=..." }. */
export function startAdTags(ads, click) {
  if (inEurope()) return () => {};
  // What this visit already told them (kept until the tab closes), with an ID so a repeat is recognized as one.
  let memo = null;
  try { memo = JSON.parse(sessionStorage.getItem(SENT) || "null"); } catch { /* private mode */ }
  if (!memo || memo.click !== click.tags) memo = { click: click.tags, id: crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`, sent: [] };
  const google = ads.ga4 || ads.googleAds ? startGoogle(ads, click) : null;
  const reddit = ads.reddit ? startReddit(ads.reddit, click) : null;
  return (step) => {
    if (memo.sent.includes(step) || !(step in AD_EVENTS || step === "arrive")) return;
    memo.sent.push(step);
    try { sessionStorage.setItem(SENT, JSON.stringify(memo)); } catch { /* private mode */ }
    const id = `${memo.id}-${step}`, e = AD_EVENTS[step];
    if (e) google?.(e, id);
    reddit?.(e ? e.reddit : ["PageVisit"], id);
  };
}

// The page address and title Google is given: the site's front door plus the ad's own parameters. The real address
// would carry the search on screen, and a listing page's title its street address.
function startGoogle(ads, click) {
  window.dataLayer = window.dataLayer || [];
  const gtag = function () { window.dataLayer.push(arguments); };
  gtag("consent", "default", { ad_storage: "granted", ad_user_data: "granted", analytics_storage: "granted", ad_personalization: "denied" });
  gtag("set", { page_location: `${location.origin}/${click.tags ? `?${click.tags}` : ""}`, page_title: "iToured", allow_google_signals: false, allow_ad_personalization_signals: false });
  gtag("js", new Date());
  if (ads.ga4) gtag("config", ads.ga4);
  if (ads.googleAds) gtag("config", ads.googleAds, { allow_enhanced_conversions: false });
  const s = document.createElement("script");
  s.async = true; s.src = `https://www.googletagmanager.com/gtag/js?id=${ads.ga4 || ads.googleAds}`;
  document.head.append(s);
  return (e, id) => {
    if (ads.ga4) gtag("event", e.ga4, { send_to: ads.ga4 });
    const label = ads.googleAds && ads.labels?.[e.key];
    if (label) gtag("event", "conversion", { send_to: `${ads.googleAds}/${label}`, transaction_id: id });
  };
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
