// The actions told to the ad platforms, by the visit step that proves they happened (js/visits.js STEPS): a step is only
// counted after the action went through (a review was accepted, a tour request was sent...), once per visit.
// `google`: the Google Ads conversion action's label. These IDs are public: every site that uses them shows them in its
// pages. The ads are for tour reviews: "reviewSent" is the one Google bids on, the other two are for reports only
// (set in Google Ads). `reddit`: Reddit's own event names, used only when REDDIT_PIXEL_ID is set (netlify/lib/ads.mjs).
export const GOOGLE_TAG = "AW-11400407398";
export const AD_EVENTS = {
  reviewSent: { label: "Posted a tour review", google: "EvI9COmwqdIdEObSkbwq", reddit: ["Custom", "TourReview"] },
  reviewOpen: { label: "Started a tour review", google: "h5G-COywqdIdEObSkbwq" },
  tourSent: { label: "Tour request", google: "yyO1CNzAs9AaEObSkbwq", reddit: ["Lead"] },
  signup: { label: "New account", reddit: ["SignUp"] },
  save: { label: "Saved home", reddit: ["AddToWishlist"] },
  listing: { label: "Opened a home", reddit: ["ViewContent"] },
  search: { label: "Search", reddit: ["Search"] },
};
