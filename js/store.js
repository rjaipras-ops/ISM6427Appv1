// Data access layer.
import { homeKey, reviewHomeKey } from "./homekey.js";
import { cleanTaps, LINE_MIN } from "./reviewer.js";
import { cleanTour, mergeTours } from "./journal.js";
import { decodeIndex } from "./decode.js";
import { checkLot } from "./lotsize.js";
import { PHRASE_FILTERS, MOTIVATED_PHRASES } from "./filters.js";
import { withoutTracking } from "./visits.js";
//
// Everything the UI needs from a backend goes through this file, so swapping
// the browser-only demo for real auth + a database (Supabase, Firebase,
// Netlify Identity + Functions, etc.) only means re-implementing these
// functions. See db/schema.sql for the matching tables.
//
// Demo behaviour: the "session", reviews and saved homes live in localStorage,
// so they exist only in the current browser.

const KEYS = {
  user: "toured.user",
  reviews: "toured.reviews.sfl", // bumped when sample data changed
  saved: "toured.saved",
  savedSearches: "toured.savedSearches",
  helpful: "toured.helpful",
};

export const RATING_CATEGORIES = [
  { key: "overall", label: "Overall" },
  { key: "condition", label: "Condition & upkeep" },
  { key: "matchesListing", label: "Matches the listing" },
  { key: "layout", label: "Layout & natural light" },
  { key: "neighborhood", label: "Street & neighborhood" },
  { key: "noise", label: "Quietness" },
];

export const TOUR_TYPES = {
  open_house: "Open house",
  private_showing: "Private showing with an agent",
  builder_tour: "Builder / model tour",
};

// "What the photos don't show": structured prompts on the review form (server: netlify/lib/reviews.mjs).
export const OBSERVATIONS = [
  { key: "water", label: "Water staining or signs of past water damage", hint: "Ceiling or wall stains, warped floors, musty smell, rust under sinks" },
  { key: "noise", label: "Road noise or a busier street than expected", hint: "Traffic, trains, flight paths, nearby businesses — note the time of day" },
  { key: "upkeep", label: "Poor workmanship or deferred maintenance", hint: "DIY repairs, cracked tiles, old roof or AC, peeling paint, rotted wood" },
  { key: "layout", label: "An awkward floor plan the photos hide", hint: "Small rooms shot wide-angle, odd flow, tiny closets, no dining space" },
];
export const OBSERVATION_LEVELS = { none: "Didn't notice", some: "Some", significant: "Significant" };
export const POSITIVES = ["Better natural light", "Quieter than expected", "Bigger than it looks", "Better views",
  "Better condition than the photos", "Nicer neighborhood than expected"];

const read = (k, fallback) => {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; }
  catch { return fallback; }
};
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked */ } };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

/* ---------------- Auth ---------------- */
// On the real site (Netlify Functions available) sign-in is "Sign in with Google": Google's button
// gives the browser an ID token, /api/auth/google verifies it and sets an HttpOnly session cookie,
// and reviews are stored on the server. If the API isn't there (plain static hosting), everything
// falls back to the original browser-only demo (localStorage).
let remote = false;      // true once /api/reviews answered
let remoteUser = null;   // { id, displayName, email, picture } from the session
let reviewCache = [];    // all reviews, loaded once at startup
let authCfg = { googleClientId: null, devLogin: false };
let serverReviewsDisabled = [];

const listeners = new Set();
export function onAuthChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const emit = () => listeners.forEach((fn) => fn(getUser()));

async function api(path, opts = {}) {
  const res = await fetch(path, {
    credentials: "same-origin",
    ...opts,
    headers: { Accept: "application/json", ...(opts.body ? { "Content-Type": "application/json" } : {}), ...(opts.headers || {}) },
  });
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("json") ? await res.json() : null;
  if (!data) throw new Error(`API unavailable (${res.status})`);
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { errors: data.errors, status: res.status });
  return data;
}

/** Loads the session and all reviews from the server. Call once before rendering. */
export async function initBackend() {
  try {
    const [cfg, me, rv] = await Promise.all([api("/api/auth/config"), api("/api/auth/me"), api("/api/reviews")]);
    authCfg = cfg;
    remoteUser = me.user;
    reviewCache = rv.reviews || [];
    serverReviewsDisabled = rv.reviewsDisabled || [];
    remote = true;
  } catch {
    remote = false; // demo mode
  }
  return { remote };
}

export const isRemote = () => remote;
/** Listing keys / MLS numbers with reviews turned off (seller opt-outs, set on the admin page). */
export const getReviewsDisabled = () => serverReviewsDisabled;
async function refreshMe() { try { remoteUser = (await api("/api/auth/me")).user || remoteUser; } catch { /* keep */ } }
async function reloadReviews() { try { const rv = await api("/api/reviews"); reviewCache = rv.reviews || []; serverReviewsDisabled = rv.reviewsDisabled || []; } catch { /* keep */ } }
export const authConfig = () => authCfg;

export function getUser() { return remote ? remoteUser : read(KEYS.user, null); }

/** Finishes "Sign in with Google": `credential` is the ID token from Google's button. */
let newAccount = false;
/** True once after a sign-in that made a new account (not after signing in to an existing one). */
export function takeNewAccount() { const v = newAccount; newAccount = false; return v; }
export async function signInWithGoogle(credential) {
  const { user, created } = await api("/api/auth/google", { method: "POST", body: JSON.stringify({ credential }) });
  newAccount = !!created;
  remoteUser = user;
  await Promise.all([refreshMe(), reloadReviews()]); // admin flag + the user's own pending reviews
  emit();
  return user;
}

// Demo sign-in (browser-only fallback), or the local-testing login when AUTH_DEV_LOGIN=true.
export async function signIn({ displayName, email }) {
  if (remote) {
    const { user, created } = await api("/api/auth/dev", { method: "POST", body: JSON.stringify({ name: displayName, email }) });
    newAccount = !!created;
    remoteUser = user;
    await Promise.all([refreshMe(), reloadReviews()]);
    emit();
    return user;
  }
  const existing = getUser();
  const user = {
    id: existing?.email === email ? existing.id : uid(),
    displayName: displayName.trim(),
    email: email.trim().toLowerCase(),
    createdAt: new Date().toISOString(),
  };
  write(KEYS.user, user);
  emit();
  return user;
}

export async function signOut() {
  if (remote) {
    await forgetTours(); // private notes: sent to the account, then off this device
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    remoteUser = null;
    write(KEYS.saved, []); // they're kept on the account; don't leave them on a shared device
    try { window.google?.accounts?.id?.disableAutoSelect(); } catch { /* ignore */ }
  } else {
    try { localStorage.removeItem(KEYS.user); } catch { /* ignore */ }
  }
  emit();
}

/* ---------------- Reviews ---------------- */
// Clearly-labelled sample reviews so the design shows a populated state.
// They render with a "Sample" flag and should be deleted once real reviews exist.
const SAMPLE_REVIEWS = [
  {
    listingId: "43101364", displayName: "Marisol P.", daysAgo: 6, tourType: "open_house", tourDaysAgo: 9,
    ratings: { overall: 5, condition: 5, matchesListing: 4, layout: 5, neighborhood: 5, noise: 3 },
    title: "Renovated Victoria Park gem, but Sunrise Blvd noise",
    body: "Kitchen and baths are fully redone and the roof is 2022 per the disclosure. Impact windows throughout, which keep the noise down, but you still hear Sunrise traffic in the front bedroom at rush hour.",
    pros: "Renovation, walk to Las Olas, impact windows", cons: "Traffic noise in front bedroom",
    tags: ["Recently renovated", "Great natural light", "Busy street"],
  },
  {
    listingId: "43101364", displayName: "Devin K.", daysAgo: 3, tourType: "private_showing", tourDaysAgo: 4,
    ratings: { overall: 4, condition: 4, matchesListing: 4, layout: 4, neighborhood: 5, noise: 3 },
    title: "Photos are accurate, yard is tight",
    body: "Wide-angle photos make the backyard look bigger than it is. No room for a pool. Inside matched the listing well and the AC is about 3 years old.",
    pros: "Move-in ready", cons: "Small yard, street parking only",
    tags: ["Looks like the photos", "Parking is tight"],
  },
  {
    listingId: "46499454", displayName: "Andre W.", daysAgo: 12, tourType: "open_house", tourDaysAgo: 13,
    ratings: { overall: 4, condition: 4, matchesListing: 5, layout: 5, neighborhood: 5, noise: 5 },
    title: "Quiet West Boca cul-de-sac, ask about club dues",
    body: "Lovely lake view and a very quiet street. Layout flows great for entertaining. Make sure you get the mandatory club membership and capital contribution numbers before you write an offer.",
    pros: "Lake view, layout, quiet", cons: "Mandatory club costs",
    tags: ["Quiet street", "Looks like the photos"],
  },
  {
    listingId: "43209846", displayName: "Priya S.", daysAgo: 20, tourType: "private_showing", tourDaysAgo: 22,
    ratings: { overall: 3, condition: 2, matchesListing: 2, layout: 3, neighborhood: 4, noise: 3 },
    title: "Great beach location, ask about the assessment",
    body: "Steps to the beach, but the unit is darker and more dated than the photos suggest. The building is mid-way through its milestone inspection and concrete restoration, and a special assessment was mentioned. Get the SIRS report and the latest condo minutes.",
    pros: "Beach access, price", cons: "Dated unit, likely special assessment",
    tags: ["Needs updating", "Smaller than expected"],
  },
  {
    listingId: "47835617", displayName: "Tom R.", daysAgo: 2, tourType: "open_house", tourDaysAgo: 2,
    ratings: { overall: 5, condition: 4, matchesListing: 5, layout: 4, neighborhood: 4, noise: 4 },
    title: "Solid PSL pool home, exactly like the photos",
    body: "Clean, newer roof and the pool cage is in good shape. Exactly what the listing shows. On city water and sewer, which isn't true for every PSL lot, so worth confirming on others.",
    pros: "Pool, condition, city water/sewer", cons: "Kitchen is builder-grade",
    tags: ["Looks like the photos", "Great yard"],
  },
  {
    listingId: "43004143", displayName: "Jasmine L.", daysAgo: 30, tourType: "open_house", tourDaysAgo: 31,
    ratings: { overall: 2, condition: 2, matchesListing: 3, layout: 3, neighborhood: 3, noise: 4 },
    title: "Musty smell, check for water intrusion",
    body: "Strong musty odor in the second bedroom and staining on the ceiling near the AC closet. Might be fine after inspection, but go in with eyes open and ask the association about recent leaks.",
    pros: "Price, quiet building", cons: "Odor, possible leak",
    tags: ["Strong odors", "Signs of water damage", "Quiet street"],
  },
];

function seededSamples() {
  const now = Date.now();
  return SAMPLE_REVIEWS.map((s, i) => ({
    id: `sample-${i}`,
    listingId: s.listingId,
    userId: `sample-user-${i}`,
    displayName: s.displayName,
    createdAt: new Date(now - s.daysAgo * 864e5).toISOString(),
    tour: { date: new Date(now - s.tourDaysAgo * 864e5).toISOString().slice(0, 10), type: s.tourType },
    certification: { certified: true, method: "self", certifiedAt: new Date(now - s.daysAgo * 864e5).toISOString() },
    ratings: s.ratings,
    title: s.title, body: s.body, pros: s.pros, cons: s.cons, tags: s.tags,
    helpful: 2 + ((i * 7) % 9),
    sample: true,
  }));
}

// Samples are for the local demo only: on the real site, when the review service doesn't answer, there are none.
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|)$/.test(globalThis.location?.hostname || "");
function allReviews() {
  if (remote) return reviewCache;
  if (!LOCAL) return read(KEYS.reviews, []).filter((r) => !r.sample);
  let rows = read(KEYS.reviews, null);
  if (!rows) { rows = seededSamples(); write(KEYS.reviews, rows); }
  return rows;
}

export function getReviews(listingId) {
  return allReviews()
    .filter((r) => r.listingId === listingId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** The home's key (null for listings with the address withheld). */
export const homeKeyOf = (l) => (l && !l.AddressHidden ? homeKey(l.UnparsedAddress, l.PostalCode) : null);

/**
 * Every review of this home: ones written on this listing, plus ones from earlier listings of the
 * same address and from "Look up a home". Reviews stay with the house, not the MLS number.
 */
export function getReviewsForHome(l) {
  const hk = homeKeyOf(l);
  return allReviews()
    .filter((r) => r.listingId === l.ListingId || (hk && reviewHomeKey(r) === hk))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getAllReviews() { return allReviews().slice(); }

export function getReviewsByUser(userId) {
  return allReviews().filter((r) => r.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// Summary per listing: { [listingId]: { count, avg, cats: {key: avg} } }. Pass the current listings
// so a listing also counts reviews of the same home from earlier listings / "Look up a home".
export function getReviewSummaries(listings = []) {
  const out = {};
  const byHome = {};
  const add = (s, r) => {
    s.count += 1;
    for (const [k, o] of Object.entries(r.observations || {})) if (o.level === "some" || o.level === "significant") s.concerns[k] = (s.concerns[k] || 0) + 1;
    for (const p of r.positives || []) s.positives[p] = (s.positives[p] || 0) + 1;
    s.sum += r.ratings.overall;
    for (const { key } of RATING_CATEGORIES) {
      if (r.ratings[key] == null) continue;
      const c = (s.cats[key] ||= { sum: 0, n: 0 });
      c.sum += r.ratings[key]; c.n += 1;
    }
  };
  const blank = () => ({ count: 0, sum: 0, cats: {}, concerns: {}, positives: {} });
  for (const r of allReviews()) {
    if (r.status && r.status !== "published") continue;
    add((out[r.listingId] ||= blank()), r);
    const hk = reviewHomeKey(r);
    if (hk) add((byHome[hk] ||= blank()), r);
  }
  // Give each current listing the summary for its whole home (only ZIPs with reviews are checked).
  const zips = new Set(Object.keys(byHome).map((k) => k.slice(-5)));
  if (zips.size) {
    for (const l of listings) {
      if (l.CommentsOff || !zips.has(String(l.PostalCode || "").slice(0, 5))) continue;
      const home = byHome[homeKeyOf(l)];
      if (home && home.count > (out[l.ListingId]?.count || 0)) out[l.ListingId] = home;
    }
  }
  // The seller said no to reviews on these listings (MLS opt-out): no rating anywhere for them.
  for (const l of listings) if (l.CommentsOff) delete out[l.ListingId];
  for (const s of new Set([...Object.values(out), ...Object.values(byHome)])) {
    s.avg = s.sum / s.count;
    for (const k of Object.keys(s.cats)) s.cats[k] = s.cats[k].sum / s.cats[k].n;
    delete s.sum;
  }
  return out;
}

// Validation rules for a tour review. Mirror these server-side.
export function validateReview(input, { listing, user, editing = null }) {
  const errors = [];
  if (!user) errors.push("Sign in to post a review.");
  if (!input.certified) errors.push("You must certify that you toured this home in person.");
  if (!TOUR_TYPES[input.tourType]) errors.push("Choose how you toured the home.");
  const today = new Date().toISOString().slice(0, 10);
  if (!input.tourDate) errors.push("Enter the date you toured the home.");
  else if (input.tourDate > today) errors.push("Tour date can't be in the future.");
  else if (new Date(input.tourDate) < new Date(Date.now() - 365 * 864e5)) errors.push("Tours must be within the last 12 months.");
  if (!input.ratings?.overall) errors.push("Give an overall rating.");
  if (String(input.title || "").trim().length < LINE_MIN) errors.push("Write one line the next buyer should know (at least 10 characters).");
  if (!editing && user && listing && allReviews().some((r) => r.listingId === listing.ListingId && r.userId === user.id)) {
    errors.push("You've already reviewed this home.");
  }
  return errors;
}

export async function addReview(input, { listing, user }) {
  const errors = validateReview(input, { listing, user });
  if (errors.length) throw Object.assign(new Error(errors[0]), { errors });
  if (remote) {
    const { review, held, heldReasons } = await api("/api/reviews", {
      method: "POST",
      body: JSON.stringify({ ...input, listingId: listing.ListingId, mlsNumber: listing.MlsNumber || null, address: listing.UnparsedAddress || null, postalCode: listing.PostalCode || null, propertyType: listing.PropertyType || null }),
    });
    reviewCache.push(review);
    return Object.assign(review, { held: !!held, heldReasons: heldReasons || [] });
  }
  const now = new Date().toISOString();
  const review = {
    id: uid(),
    listingId: listing.ListingId,
    address: listing.UnparsedAddress || null, // lets reviews of any home (not just listings) be listed
    homeKey: homeKeyOf(listing),
    userId: user.id,
    displayName: user.displayName,
    createdAt: now,
    tour: { date: input.tourDate, type: input.tourType },
    certification: {
      certified: true,
      method: "self", // later: "agent_confirmed" | "showing_service" (e.g. ShowingTime) | "geo_checkin"
      certifiedAt: now,
      statement: `I certify that I personally toured ${listing.UnparsedAddress} on ${input.tourDate}.`,
    },
    ratings: input.ratings,
    title: input.title.trim(),
    body: (input.body || "").trim(),
    pros: (input.pros || "").trim(),
    cons: (input.cons || "").trim(),
    ...cleanTaps(input),
    observations: input.observations || {},
    positives: input.positives || [],
    positivesNote: input.positivesNote || "",
    helpful: 0,
    propertyType: listing.PropertyType || null,
    postalCode: listing.PostalCode || null,
    lang: input.lang === "es" ? "es" : "en",
  };
  const rows = allReviews();
  rows.push(review);
  write(KEYS.reviews, rows);
  return review;
}

/** Edits your own review (same checks as a new one). Returns the saved review (with `held`). */
export async function updateReview(id, input, { listing, user }) {
  const errors = validateReview(input, { listing, user, editing: id });
  if (errors.length) throw Object.assign(new Error(errors[0]), { errors });
  if (remote) {
    const { review, held, heldReasons } = await api(`/api/reviews/${encodeURIComponent(id)}/edit`, { method: "POST", body: JSON.stringify(input) });
    reviewCache = reviewCache.map((x) => (x.id === id ? review : x));
    return Object.assign(review, { held: !!held, heldReasons: heldReasons || [] });
  }
  const rows = allReviews();
  const r = rows.find((x) => x.id === id);
  if (!r || r.userId !== user?.id) throw new Error("Review not found.");
  Object.assign(r, {
    tour: { date: input.tourDate, type: input.tourType }, ratings: input.ratings,
    ...cleanTaps(input), title: input.title.trim(), body: (input.body || "").trim(), pros: (input.pros || "").trim(), cons: (input.cons || "").trim(),
    editedAt: new Date().toISOString(),
  });
  write(KEYS.reviews, rows);
  return r;
}

export async function deleteReview(id, user) {
  if (remote) {
    await api(`/api/reviews/${encodeURIComponent(id)}/delete`, { method: "POST" });
    reviewCache = reviewCache.filter((x) => x.id !== id);
    return true;
  }
  const rows = allReviews();
  const r = rows.find((x) => x.id === id);
  if (!r || r.userId !== user?.id) return false;
  write(KEYS.reviews, rows.filter((x) => x.id !== id));
  return true;
}

// Returns false if this browser already voted. On the real site the server also allows one vote
// per signed-in user (callers make sure the user is signed in first).
export function markHelpful(id) {
  const voted = read(KEYS.helpful, []);
  if (voted.includes(id)) return false;
  const rows = allReviews();
  const r = rows.find((x) => x.id === id);
  if (!r) return false;
  r.helpful = (r.helpful || 0) + 1;
  if (remote) api(`/api/reviews/${encodeURIComponent(id)}/helpful`, { method: "POST" }).then((d) => { r.helpful = d.helpful; }).catch(() => {});
  else write(KEYS.reviews, rows);
  write(KEYS.helpful, [...voted, id]);
  return true;
}

/** Report a review: reason is one of REPORT_REASONS' keys. */
export const REPORT_REASONS = {
  not_toured: "They probably didn't tour this home",
  personal_info: "Contains personal information",
  discriminatory: "Discriminatory or a fair-housing concern",
  offensive: "Offensive or harassing",
  spam: "Spam or advertising",
  inaccurate: "False or misleading",
  other: "Something else",
};
export async function reportReview(id, reason, note) {
  return api(`/api/reviews/${encodeURIComponent(id)}/report`, { method: "POST", body: JSON.stringify({ reason, note }) });
}

/* ---------------- Admin (site owner) ---------------- */
export const adminListReviews = () => api("/api/admin/reviews");
export const adminAct = (id, action) => api("/api/admin/reviews", { method: "POST", body: JSON.stringify({ id, action }) });
export const adminGetSettings = () => api("/api/admin/settings");
export const adminInsights = (days) => api(`/api/admin/insights?days=${encodeURIComponent(days)}`);
export const adminVisits = (days) => api(`/api/admin/insights?part=visits&days=${encodeURIComponent(days)}`);
export const adminReports = () => api("/api/admin/reports");
export const adminReportPost = (body) => api("/api/admin/reports", { method: "POST", body: JSON.stringify(body) });
/** A visitor's problem report (private, for the site owner). Resolves to true when it was saved. */
export async function sendReport(body) {
  const res = await fetch("/api/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin", signal: AbortSignal.timeout(15000) });
  if (res.ok) return true;
  const d = await res.json().catch(() => ({}));
  throw new Error(d.error || String(res.status));
}
export const adminHealth = (days) => api(`/api/admin/health?days=${encodeURIComponent(days)}`);
export const adminRecords = (params) => api(`/api/admin/records?${new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== ""))}`);
export const adminMarket = () => api("/api/admin/market");
export const adminMarketSave = (body) => api("/api/admin/market", { method: "POST", body: JSON.stringify(body) });
export const adminLeads = () => api("/api/admin/leads");
export const adminLead = (id) => api(`/api/admin/leads?id=${encodeURIComponent(id)}`);
export const adminLeadPost = (body) => api("/api/admin/leads", { method: "POST", body: JSON.stringify(body) });
export const adminRecordStatus = (id, status, note, emailed = false) => api("/api/admin/records", { method: "POST", body: JSON.stringify({ id, status, note, emailed }) });
export async function adminSaveSettings(patch) {
  const s = await api("/api/admin/settings", { method: "POST", body: JSON.stringify(patch) });
  serverReviewsDisabled = s.reviewsDisabled || [];
  return s;
}
export { reloadReviews };

/* ---------------- Saved homes ---------------- */
export function getSaved() { return new Set(read(KEYS.saved, [])); }
export function toggleSaved(listingId) {
  const s = getSaved();
  s.has(listingId) ? s.delete(listingId) : s.add(listingId);
  write(KEYS.saved, [...s]);
  const on = s.has(listingId);
  if (remote && remoteUser) api("/api/saved", { method: "POST", body: JSON.stringify(on ? { add: [listingId] } : { remove: [listingId] }) }).catch(() => {});
  return on;
}
/** Signed in: saves made in this browser join the account's, and the account's come back here. */
export async function syncSaved() {
  if (!remote || !remoteUser) return getSaved();
  try {
    const { ids, searches } = await api("/api/saved", { method: "POST", body: JSON.stringify({ add: [...getSaved()], addSearches: getSavedSearches() }) });
    write(KEYS.saved, ids);
    if (Array.isArray(searches)) write(KEYS.savedSearches, searches);
  } catch { /* keep this browser's list */ }
  return getSaved();
}

/* ---------------- Saved searches ---------------- */
// Each is a set of filters written as a URL query (see toQuery in filters.js), newest first.
export const MAX_SAVED_SEARCHES = 20;
export function getSavedSearches() {
  const a = read(KEYS.savedSearches, []);
  return Array.isArray(a) ? a.filter((q) => typeof q === "string" && q).slice(0, MAX_SAVED_SEARCHES) : [];
}
/** Saves or un-saves a search; returns true when it is now saved. */
export function setSearchSaved(qs, on) {
  const list = getSavedSearches().filter((q) => q !== qs);
  if (on) list.unshift(qs);
  write(KEYS.savedSearches, list.slice(0, MAX_SAVED_SEARCHES));
  if (remote && remoteUser) api("/api/saved", { method: "POST", body: JSON.stringify(on ? { addSearches: [qs] } : { removeSearches: [qs] }) }).catch(() => {});
  return on;
}
export const savesFollowAccount = () => remote;

/* ---------------- Tour journal ("My tours") ---------------- */
// Private notes on toured homes (rules: js/journal.js). Kept in this browser, and on the account once signed in: every
// change is saved here at once and sent a moment later. Each account has its own copy on this device, so two people
// sharing a phone never see (or mix up) each other's notes.
const toursKey = () => (remote && remoteUser ? `toured.tours.${remoteUser.id}` : "toured.tours");
const toursInMemory = {}; // when the browser's storage is full or blocked
const readTours = (k = toursKey()) => { const d = toursInMemory[k] || read(k, null); return { rows: Array.isArray(d?.rows) ? d.rows : [], unsent: Array.isArray(d?.unsent) ? d.unsent : [] }; };
function writeTours(d, k = toursKey()) {
  try { localStorage.setItem(k, JSON.stringify(d)); delete toursInMemory[k]; return true; } catch { toursInMemory[k] = d; return false; }
}
export const getTours = () => readTours().rows.filter((t) => !t.gone);
export const getTour = (id) => getTours().find((t) => t.id === id) || null;
/** Saves one entry ({ id, gone: true } removes it). Returns false when this browser couldn't store it. */
export function putTour(tour) {
  const d = readTours(), before = d.rows.find((t) => t.id === tour.id);
  const t = cleanTour({ ...tour, at: Math.max(Date.now(), (before?.at || 0) + 1) });
  if (!t) return false;
  return writeTours({ rows: mergeTours(d.rows, [t]), unsent: [...new Set([...d.unsent, t.id])] });
}
/** Signed in: sends what changed here and brings in what changed on other devices. True when the account is up to date. */
let toursSync = null;
export function syncTours({ leaving = false } = {}) {
  if (!remote || !remoteUser) return Promise.resolve(false);
  if (toursSync && !leaving) return toursSync;
  const k = toursKey();
  const run = (async () => {
    const guest = readTours("toured.tours"); // notes written before signing in join the account
    if (guest.rows.length) {
      const mine = readTours(k);
      writeTours({ rows: mergeTours(mine.rows, guest.rows), unsent: [...new Set([...mine.unsent, ...guest.rows.map((t) => t.id)])] }, k);
      try { localStorage.removeItem("toured.tours"); } catch { /* blocked */ }
      delete toursInMemory["toured.tours"];
    }
    const { rows, unsent } = readTours(k), sent = rows.filter((t) => unsent.includes(t.id));
    try {
      const body = JSON.stringify({ tours: sent });
      const { tours } = await api("/api/journal", { method: "POST", body, keepalive: leaving && body.length < 60000 });
      const now = readTours(k); // (it may have changed while this was on its way)
      const stillUnsent = now.unsent.filter((id) => { const a = now.rows.find((t) => t.id === id), b = sent.find((t) => t.id === id); return a && (!b || a.at > b.at); });
      writeTours({ rows: mergeTours(now.rows, tours), unsent: stillUnsent }, k);
      return !stillUnsent.length;
    } catch { return false; } // sent with the next change or visit
  })();
  if (!leaving) toursSync = run.finally(() => { toursSync = null; });
  return run;
}
async function forgetTours() {
  if (!remoteUser) return;
  const k = toursKey();
  const done = await Promise.race([syncTours({ leaving: true }), new Promise((r) => setTimeout(() => r(false), 4000))]);
  if (!done) return; // not on the account yet: kept here, shown again when this person signs back in
  try { localStorage.removeItem(k); } catch { /* blocked */ }
  delete toursInMemory[k];
}
/** Turns a recording into text (signed-in users; netlify/lib/voice.mjs). The recording isn't kept. */
export async function voiceToText(blob) {
  let res;
  try { res = await fetch("/api/journal/voice", { method: "POST", headers: { "Content-Type": blob.type.split(";")[0] || "audio/webm" }, body: blob }); }
  catch { throw new Error("No connection. Your recording is still here: try again when you're back online."); }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.text) throw Object.assign(new Error(data?.error || "Couldn't turn that into text. Please try again."), { status: res.status });
  return data.text;
}

/* ---------------- Listings ---------------- */
// Listings come from the site's IDX API (Netlify Functions → BeachesMLS / Flexmls Spark feed).
// If that API isn't available (e.g. the site is served by a plain static file server),
// the bundled demo data in data/listings.json is used instead.

/**
 * Loads all listings. Returns { mode: "live" | "mock" | "demo", lastSyncTimestamp, version, listings }.
 *  live = BeachesMLS feed, mock = test mode (no Spark token yet), demo = static fallback file.
 */
/** This week's 30-year mortgage rate ({ rate30, asOf, source, url }), or null if unavailable. */
export async function loadRates() {
  try {
    const r = await fetch("/api/rates", { signal: AbortSignal.timeout(5000) });
    const j = r.ok ? await r.json() : null;
    return j?.rate30 > 0 ? j : null;
  } catch { return null; }
}

/** Ground elevation at a listing's location ({ feet, source, datum }), or null. */
export async function loadElevation(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  try {
    const r = await fetch(`/api/elevation?lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}`, { signal: AbortSignal.timeout(12000) });
    return r.ok ? (await r.json()).elevation : null;
  } catch { return null; }
}

/** Rooftop solar potential for a listing ({ available, solar }), or null. */
export async function loadSolar(listingId) {
  try {
    const r = await fetch(`/api/solar/${encodeURIComponent(listingId)}`, { signal: AbortSignal.timeout(15000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

// Returning visitors: the last listings file is kept in the browser (Cache Storage) and shown at once while the
// current one is checked. Only used while it is under 6 hours old; the page shows its "Updated" time.
// index.html reads FEED_SAVED_AT to skip its early download when a fresh copy is saved (same 6 hours).
// FEED_URL is the smaller listings-v2 format; FEED_URL_V1 is the older one, tried if v2 fails.
const FEED_URL_V1 = "/api/idx/listings";
const FEED_CACHE = "itoured-feed", FEED_URL = "/api/idx/listings-v2", FEED_MAX_AGE_MS = 6 * 3600e3, FEED_SAVED_AT = "itoured.feedAt", FEED_PUT_AT = "itoured.feedPutAt";
const feedFrom = (data) => ({ mode: data.mode, lastSyncTimestamp: data.lastSyncTimestamp, version: data.version,
  // "pending": the BeachesMLS feed isn't live yet; the public site shows no listings.
  listings: data.mode === "pending" ? [] : decodeIndex(data) });

/** The listings saved on this device by the last visit, or null (none, too old, or not live data). */
export async function loadCachedFeed() {
  try {
    if (!("caches" in window)) return null;
    const res = await (await caches.open(FEED_CACHE)).match(FEED_URL);
    if (!res) return null;
    const data = await res.json();
    if (data.mode !== "live" || !(Date.now() - Date.parse(data.lastSyncTimestamp) < FEED_MAX_AGE_MS)) {
      try { localStorage.removeItem(FEED_SAVED_AT); } catch { /* storage off */ }
      return null;
    }
    let fetchedAt = 0;
    try { fetchedAt = Number(localStorage.getItem(FEED_PUT_AT)) || 0; } catch { /* storage off */ }
    return { ...feedFrom(data), fetchedAt };
  } catch { return null; }
}

export async function loadFeed() {
  try {
    // "no-cache" revalidates with the server's ETag, so unchanged data isn't re-downloaded.
    // The first call uses the download index.html started before the scripts loaded.
    const get = (url) => fetch(url, { cache: "no-cache", priority: "low", headers: { Accept: "application/json" } });
    const read = async (pending) => {
      try {
        const res = await pending;
        if (!res.ok || !(res.headers.get("content-type") || "").includes("json")) return null;
        const text = await res.text();
        return { text, data: JSON.parse(text) };
      } catch { return null; }
    };
    const early = window.__itFeed;
    window.__itFeed = null;
    let got = await read(early ? early.catch(() => get(FEED_URL)) : get(FEED_URL));
    if (!got) got = await read(get(FEED_URL_V1)); // the smaller format failed: the older one
    if (got) {
      const { text, data } = got, fetchedAt = Date.now();
      if (data.mode === "live") {
        try {
          // Saved after the homes are drawn (a 15 MB copy takes a slow phone about half a second).
          if ("caches" in window) setTimeout(() => caches.open(FEED_CACHE)
            .then((c) => c.put(FEED_URL, new Response(text, { headers: { "Content-Type": "application/json" } })))
            .then(() => { localStorage.setItem(FEED_SAVED_AT, data.lastSyncTimestamp || ""); localStorage.setItem(FEED_PUT_AT, String(fetchedAt)); }).catch(() => {}), 3000);
        } catch { /* storage off */ }
      }
      return { ...feedFrom(data), fetchedAt };
    }
  } catch { /* fall through to the demo file */ }
  const res = await fetch("data/listings.json");
  if (!res.ok) throw new Error(`Could not load listings (${res.status})`);
  const data = await res.json();
  for (const l of data.listings) l.demo.OpenHouse = null; // (their dates are made up)
  return { mode: "demo", lastSyncTimestamp: data.generated, version: 0, listings: data.listings };
}

/** The first homes (and the home a link opened), to show while the full file loads: a feed with `starter: true`, or null. */
export async function loadStarter() {
  try {
    const early = window.__itStart;
    window.__itStart = null;
    const res = await (early || fetch(starterUrl()));
    if (!res.ok || !(res.headers.get("content-type") || "").includes("json")) return null; // (204: this search needs the full file)
    const data = await res.json();
    if (data.mode !== "live" && data.mode !== "mock") return null;
    // `filters`: the search these homes answer (an ad or shared link), and `matched`: how many homes match it.
    return { ...feedFrom(data), starter: true, total: data.total || 0, filters: data.filters || "", matched: data.matched ?? null };
  } catch { return null; }
}
/** /api/idx/starter, with the listing a link opened (#/home/<id> or /homes/<id>-<address>) or the search in the address
 *  (without ad tracking parameters). index.html builds the same. */
export function starterUrl() {
  const m = location.hash.match(/^#\/home\/([\w-]+)/) || location.pathname.match(/^\/homes\/(\w+)/);
  const qs = m ? "" : withoutTracking(location.search);
  return `/api/idx/starter${m ? `?id=${encodeURIComponent(m[1])}` : qs ? `?${qs}` : ""}`;
}

/** Backwards-compatible: just the listings array. */
export async function loadListings() { return (await loadFeed()).listings; }

/** Full listing (all photos, remarks, office contact). Returns null if it's no longer active. */
export async function loadListingDetail(key) {
  const get = () => fetch(`/api/idx/listing/${encodeURIComponent(key)}`, { cache: "no-cache" });
  let res = await get().catch(() => null);
  // One missed answer (a dropped connection, the MLS briefly busy) gets a second try before the page says so.
  if (!res || res.status >= 500) { await new Promise((r) => setTimeout(r, 1500)); res = await get(); }
  if (res.status === 410) return { gone: true };
  if (!res.ok) throw new Error(`Listing details unavailable (${res.status})`);
  return checkLot(await res.json());
}

/** Public parcel records for an MLS listing: { status, parcel }. */
export async function loadParcel(key) {
  const res = await fetch(`/api/idx/parcel/${encodeURIComponent(key)}`);
  if (!res.ok) return { status: "error", parcel: null };
  return res.json();
}

/** Sale history + actual tax bill from the county appraiser (Broward, Palm Beach). Null if unavailable. */
const historyCache = new Map();
export function loadHistory(county, parcelId) {
  const k = `${county}|${parcelId}`;
  if (!historyCache.has(k)) {
    historyCache.set(k, fetch(`/api/property/history?county=${encodeURIComponent(county)}&parcel=${encodeURIComponent(parcelId)}`)
      .then((r) => (r.ok && (r.headers.get("content-type") || "").includes("json") ? r.json() : null))
      .then((d) => (d && d.status === "ok" ? d : null))
      .catch(() => null));
  }
  return historyCache.get(k);
}

/**
 * Zoned public school grades per listing ({ grades: { [ListingId]: "ABA" }, gradesYear, date, ... }),
 * built daily from the districts' attendance zones and Florida DOE grades. Null if unavailable.
 */
let schoolGradesP = null;
export function loadSchoolGrades() {
  schoolGradesP ||= fetch("/api/schools", { signal: AbortSignal.timeout(20000) })
    .then((r) => (r.ok && (r.headers.get("content-type") || "").includes("json") ? r.json() : null))
    .catch(() => null)
    .then((d) => { if (!d) schoolGradesP = null; return d; });
  return schoolGradesP;
}
/** One listing's zoned schools: { schools: [{ level, name, grade }], gradesYear, gradesSource, gradesUrl, date } or null. */
export async function loadListingSchools(listingId) {
  try {
    const r = await fetch(`/api/schools?id=${encodeURIComponent(listingId)}`, { signal: AbortSignal.timeout(10000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

/** FEMA flood zones for listings ({ zones: { [ListingId]: "X" | "X0.2" | "AE" | ... | "" }, date, source }), or null. */
let floodP = null;
export function loadFloodZones() {
  floodP ||= fetch("/api/flood?all=1", { signal: AbortSignal.timeout(20000) })
    .then((r) => (r.ok && (r.headers.get("content-type") || "").includes("json") ? r.json() : null))
    .catch(() => null)
    .then((d) => { if (!d) floodP = null; return d; });
  return floodP;
}
/** One listing's FEMA flood zone: { known, zone, risk, source, date } or null. */
export async function loadListingFlood(listingId) {
  try {
    const r = await fetch(`/api/flood?id=${encodeURIComponent(listingId)}`, { signal: AbortSignal.timeout(10000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

/** Parks and busy roads near every placed listing: { near: { [ListingId]: [parkMeters|null, busyRoadMeters|null] } }. */
let placesP = null;
export function loadPlaces() {
  placesP ||= fetch("/api/places?all=1", { signal: AbortSignal.timeout(20000) })
    .then((r) => (r.ok && (r.headers.get("content-type") || "").includes("json") ? r.json() : null))
    .catch(() => null)
    .then((d) => { if (!d) placesP = null; return d; });
  return placesP;
}
/** Last sold dates: { date, source, sales: { [ListingId]: "YYYY-MM" | "~YYYY-MM" | "" } } or null. */
let lastSaleP = null;
export function loadLastSale() {
  lastSaleP ||= fetch("/api/lastsale?all=1", { signal: AbortSignal.timeout(20000) })
    .then((r) => (r.ok && (r.headers.get("content-type") || "").includes("json") ? r.json() : null))
    .catch(() => null)
    .then((d) => { if (!d) lastSaleP = null; return d; });
  return lastSaleP;
}
/** One listing: { known, park: { name, meters }|null, road: { carsPerDay, meters }|null, sources, date } or null. */
export async function loadListingPlaces(listingId) {
  try {
    const r = await fetch(`/api/places?id=${encodeURIComponent(listingId)}`, { signal: AbortSignal.timeout(10000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

/** Server-side keyword search over listing descriptions. Returns a Set of ListingKeys, or null if unavailable. */
/** Listing keys whose description contains any of the phrases (motivated-seller wording etc.). */
/** With `not`: leaves out descriptions that have one of those ("assumable" but not "not assumable"). */
const asking = new Map(); // the same question asked twice at once (warmSearch, then the page) is one request
export function searchDescriptionsAny(phrases, not = []) {
  const url = `/api/idx/search?any=1&q=${encodeURIComponent(phrases.join("|"))}${not.length ? `&not=${encodeURIComponent(not.join("|"))}` : ""}`;
  if (!asking.has(url)) {
    asking.set(url, (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok || !(res.headers.get("content-type") || "").includes("json")) return null;
        return new Set((await res.json()).keys || []);
      } catch { return null; } finally { setTimeout(() => asking.delete(url), 5000); }
    })());
  }
  return asking.get(url);
}
/** Starts loading what a search's filters need, for a page that has to wait for the full listings file anyway. */
export function warmSearch(f) {
  if (f.schoolGrade) loadSchoolGrades();
  if (f.noFloodZone) loadFloodZones();
  if (f.parkMax != null || f.awayBusy) loadPlaces();
  if (f.soldFrom != null || f.soldTo != null) loadLastSale();
  for (const [name, set] of Object.entries(PHRASE_FILTERS)) if (f[name]) searchDescriptionsAny(set.yes, set.no);
  if (f.motivated) searchDescriptionsAny(MOTIVATED_PHRASES);
}

export async function searchDescriptions(q) {
  try {
    const res = await fetch(`/api/idx/search?q=${encodeURIComponent(q)}`);
    if (!res.ok || !(res.headers.get("content-type") || "").includes("json")) return null;
    return new Set((await res.json()).keys || []);
  } catch { return null; }
}

/** Feed status: { mode, lastSyncTimestamp, version, activeListings, ... } or null. */
export async function getSyncStatus() {
  try {
    const res = await fetch("/api/idx/sync-status", { cache: "no-store" });
    return res.ok ? await res.json() : null;
  } catch { return null; }
}

/**
 * Confirms a typed address in about half a second, without county records.
 * { status: "located", property } | { status: "choose", addresses } | { status, message }
 */
export async function locateAddress(address) {
  try {
    const res = await fetch(`/api/property/lookup?${new URLSearchParams({ address, quick: "1" })}`);
    return (res.headers.get("content-type") || "").includes("json") ? await res.json() : { status: "error" };
  } catch { return { status: "error" }; }
}

/**
 * Public records for any home in Broward, Palm Beach or St. Lucie by address.
 * Returns { status: "matched", property } | { status: "choose_unit", units } | { status, message }.
 * parcelKey ("P-<county#>-<parcel id>") picks a unit from a previous "choose_unit" answer.
 */
export async function lookupProperty(address, parcelKey = "") {
  const q = new URLSearchParams({ address });
  if (parcelKey) q.set("parcel", parcelKey);
  try {
    const res = await fetch(`/api/property/lookup?${q}`);
    const ct = res.headers.get("content-type") || "";
    if (!ct.includes("json")) return { status: "error", message: "Home lookup needs the site's API (npm run dev locally, or the deployed Netlify site)." };
    return await res.json();
  } catch {
    return { status: "error", message: "Lookup is temporarily unavailable. Please try again." };
  }
}
