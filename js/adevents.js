// The actions told to the ad platforms, by the visit step that proves they happened (js/visits.js STEPS): a step is only
// counted after the action went through (a tour request was accepted, a review was published...), once per visit.
// `key` names the Google Ads conversion label (netlify/lib/ads.mjs); ga4 and reddit are each platform's own event names.
export const AD_EVENTS = {
  tourSent: { key: "tour", label: "Tour request", ga4: "generate_lead", reddit: ["Lead"] },
  signup: { key: "signup", label: "New account", ga4: "sign_up", reddit: ["SignUp"] },
  reviewLive: { key: "review", label: "Published tour review", ga4: "tour_review", reddit: ["Custom", "TourReview"] },
  save: { key: "save", label: "Saved home", ga4: "add_to_wishlist", reddit: ["AddToWishlist"] },
  listing: { key: "listing", label: "Opened a home", ga4: "view_item", reddit: ["ViewContent"] },
  search: { key: "search", label: "Search", ga4: "search", reddit: ["Search"] },
};
