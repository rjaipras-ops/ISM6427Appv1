// Data access layer.
import { homeKey, reviewHomeKey, unitUnknown } from "./homekey.js";
import { cleanTaps, LINE_MIN } from "./reviewer.js";
import { cleanTour, mergeTours } from "./journal.js";
import { decodeIndex } from "./decode.js";
import { checkLot } from "./lotsize.js";
import { PHRASE_FILTERS, MOTIVATED_PHRASES } from "./filters.js";
import { withoutTracking } from "./visits.js";
import { SITE } from "./config.js";
//
// Everything the UI needs from a backend goes through this file, so swapping
// the browser-only demo for real auth + a database (Supabase, Firebase,
// Netlify Identity + Functions, etc.) only means re-implementing these
// functions. See db/schema.sql for the matching tables.
//
// Demo behaviour (only on a developer's own computer): the "session", reviews and saved homes live in localStorage,
// so they exist only in the current browser.

const KEYS = {
  user: "toured.user",
  reviews: "toured.reviews.sfl", // bumped when sample data changed
  saved: "toured.saved",
  savedSearches: "toured.savedSearches",
  seen: "toured.savedSeen", // prices and search times to compare with (js/savednews.js); on this device only
  helpful: "toured.helpful",
  draft: "toured.reviewDraft", // an unfinished review (js/app.js)
  todo: "toured.savesUnsent", // saved homes and searches the account doesn't have yet
  account: "toured.account", // whose session this browser had last
  signedOut: "toured.signedOut", // a sign-out the server hasn't confirmed yet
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
const drop = (...keys) => { for (const k of keys) try { localStorage.removeItem(k); } catch { /* blocked */ } };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

/* ---------------- Auth ---------------- */
// On the real site (Netlify Functions available) sign-in is "Sign in with Google": Google's button
// gives the browser an ID token, /api/auth/google verifies it and sets an HttpOnly session cookie,
// and reviews are stored on the server. Only on a developer's own computer, when the API isn't there, everything
// falls back to the original browser-only demo (localStorage). On the real site a service that doesn't answer is asked
// again; nothing is ever "posted" to the browser only (that lost reviews until Dec 23, 2026: see strandedReviews).
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|)$/.test(globalThis.location?.hostname || "");
let remote = !LOCAL;     // the server keeps everything; false = the demo
const have = { cfg: false, me: false, reviews: false }; // what the server has told us so far
let remoteUser = null;   // { id, displayName, email, picture } from the session
let reviewCache = [];    // all reviews, loaded once at startup
let authCfg = { googleClientId: null, devLogin: false };
let serverReviewsDisabled = [];

const listeners = new Set();
export function onAuthChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const emit = () => listeners.forEach((fn) => fn(getUser()));

/* ---------- whose things these are ---------- */
// What belongs to a person is kept in this browser under their own account (toured.saved.<account id>): saved homes and
// searches, tour notes, an unfinished review, helpful votes. The plain name (toured.saved) is only for someone who
// isn't signed in, and only that joins an account at sign-in. So when a session runs out and somebody else signs in,
// nothing of the first person is shown or sent to the second; it's back when the first signs in again.
/** The account this page is for, or null. Until the server has answered: the one this browser had last. */
export const accountId = () => (!remote ? null : remoteUser?.id || (!have.me && !signedOutHere() && read(KEYS.account, null)) || null);
const own = (key, id = accountId()) => (id ? `${key}.${id}` : key);
const list = (k) => { const a = read(k, []); return Array.isArray(a) ? a.filter((x) => typeof x === "string" && x) : []; };

/** Things saved before accounts were kept apart (until Dec 23, 2026): the account they came from can only be guessed. */
function sortOutOld(id) {
  const DONE = "toured.apart";
  if (read(DONE, null)) return;
  write(DONE, 1);
  if (id) return; // signed in: they join this account, as they always did
  let known = [];
  try { known = Object.keys(localStorage).map((k) => k.match(/^toured\.tours\.(.+)$/)?.[1]).filter(Boolean); } catch { /* blocked */ }
  if (!known.length) return; // nobody signed in here: a guest's
  const whose = known.length === 1 ? known[0] : "unclaimed"; // one account: that one's. Several: put aside, for nobody
  if (whose !== "unclaimed") unsentSaves(whose, { add: list(KEYS.saved), addSearches: list(KEYS.savedSearches) });
  for (const k of [KEYS.saved, KEYS.savedSearches, KEYS.helpful, KEYS.draft]) {
    const v = read(k, null);
    if (v != null && read(own(k, whose), null) == null) write(own(k, whose), v);
    drop(k);
  }
}
/** The server said who this is (null: nobody). What was done as a guest joins the account. */
function isNow(user) {
  remoteUser = user || null;
  have.me = true;
  sortOutOld(remoteUser?.id);
  if (!remoteUser) { drop(KEYS.account); return; }
  const id = remoteUser.id;
  if (read(KEYS.account, null) !== id) write(KEYS.account, id);
  const homes = list(KEYS.saved), searches = list(KEYS.savedSearches);
  if (homes.length) write(own(KEYS.saved, id), [...new Set([...list(own(KEYS.saved, id)), ...homes])]);
  if (searches.length) write(own(KEYS.savedSearches, id), [...new Set([...searches, ...list(own(KEYS.savedSearches, id))])].slice(0, MAX_SAVED_SEARCHES));
  if (homes.length || searches.length) unsentSaves(id, { add: homes, addSearches: searches });
  if (homes.length || searches.length) {
    const a = getSeen(null), b = getSeen(id);
    putSeen({ homes: { ...a.homes, ...b.homes }, searches: { ...a.searches, ...b.searches } }, id);
  }
  const draft = read(KEYS.draft, null), theirs = read(own(KEYS.draft, id), null);
  if (draft && !(theirs?.at > draft.at)) write(own(KEYS.draft, id), draft);
  const notes = readTours(KEYS_TOURS); // notes written before signing in
  if (notes.rows.length) {
    const d = readTours(own(KEYS_TOURS, id));
    writeTours({ ...d, rows: mergeTours(d.rows, notes.rows), unsent: [...new Set([...d.unsent, ...notes.rows.map((t) => t.id)])] }, own(KEYS_TOURS, id));
    delete toursInMemory[KEYS_TOURS];
  }
  drop(KEYS.saved, KEYS.savedSearches, KEYS.seen, KEYS.helpful, KEYS.draft, KEYS_TOURS);
}
// Another tab signed in, out or in as someone else: ask who it is now, before anything more is done here.
globalThis.addEventListener?.("storage", (e) => { if (remote && have.me && (e.key === KEYS.account || e.key === KEYS.signedOut) && read(KEYS.account, null) !== (remoteUser?.id ?? null)) whoIsIt(); });

// Every request says who this page thinks is signed in; if the session is somebody else's by now (another tab), the
// server treats it as nobody's (netlify/lib/auth.mjs), so accounts never mix.
const signedOutHere = () => Boolean(read(KEYS.signedOut, null));
const asUser = () => { const id = remote && (remoteUser?.id || (signedOutHere() ? "none" : null)); return id ? { "X-iToured-User": id } : {}; };
async function api(path, opts = {}) {
  const account = !path.startsWith("/api/auth/");
  const res = await fetch(path, {
    credentials: "same-origin",
    ...opts,
    headers: { Accept: "application/json", ...(account ? asUser() : {}), ...(opts.body ? { "Content-Type": "application/json" } : {}), ...(opts.headers || {}) },
  });
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("json") ? await res.json() : null;
  if (res.status === 401 && account && remoteUser) whoIsIt();
  if (!data) throw Object.assign(new Error(`API unavailable (${res.status})`), { status: res.status });
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { errors: data.errors, status: res.status });
  return data;
}

const setReviews = (rv) => { reviewCache = rv.reviews || []; serverReviewsDisabled = rv.reviewsDisabled || []; have.reviews = true; };
/** Has the server answered everything the page needs (sign-in settings, who is signed in, the reviews)? */
export const serviceReady = () => have.cfg && have.me && have.reviews;
/** Can people sign in (or are they, already)? */
export const authReady = () => !remote || (have.cfg && have.me);
export const reviewsLoaded = () => !remote || have.reviews;
let connecting = null;
/** Asks the server for whatever it hasn't told us yet. True when nothing is missing. */
function ask() {
  connecting ||= (async () => {
    const get = (path) => api(path, { signal: AbortSignal.timeout(10000) });
    if (signedOutHere()) await finishSignOut(); // first: the last sign-out never reached the server
    await Promise.allSettled([
      have.cfg || get("/api/auth/config").then((c) => { authCfg = c; have.cfg = true; }),
      have.me || signedOutHere() || get("/api/auth/me").then((m) => isNow(m.user)),
      have.reviews || get("/api/reviews").then(setReviews),
    ]);
    return serviceReady();
  })().finally(() => { connecting = null; });
  return connecting;
}
/** Tries again when the service didn't answer at first, and tells the page when something new came in. */
export async function connect() {
  if (serviceReady()) return true;
  const before = JSON.stringify([have, remoteUser?.id]);
  const ok = await ask();
  if (JSON.stringify([have, remoteUser?.id]) !== before) emit();
  return ok;
}
let retrying = false;
async function keepTrying() {
  if (retrying) return;
  retrying = true;
  for (const s of [2, 5, 15, 30, 60, 120, 300]) {
    await new Promise((r) => { const t = setTimeout(r, s * 1000); t?.unref?.(); });
    if (await connect()) break;
  }
  retrying = false;
}
globalThis.addEventListener?.("online", () => { if (remote && !serviceReady()) connect(); });

/** Loads the session and all reviews from the server. Call once before rendering. */
export async function initBackend() {
  const ok = await ask();
  if (LOCAL) remote = ok; // a developer's computer without the API: the demo
  else {
    try { localStorage.removeItem(KEYS.user); } catch { /* blocked */ } // a "sign-in" the old fallback made up
    if (!ok) keepTrying();
  }
  return { remote };
}

export const isRemote = () => remote;
/** Listing keys / MLS numbers with reviews turned off (seller opt-outs, set on the admin page). */
export const getReviewsDisabled = () => serverReviewsDisabled;
async function refreshMe() { try { remoteUser = (await api("/api/auth/me")).user || remoteUser; } catch { /* keep */ } }
async function reloadReviews() { try { setReviews(await api("/api/reviews")); } catch { /* keep */ } }
/** The server doesn't know this person any more (signed out or in as someone else in another tab, or it ran out). */
let checkingWho = null;
function whoIsIt() {
  checkingWho ||= api("/api/auth/me").then(({ user }) => {
    const now = signedOutHere() ? null : user;
    if (now?.id === remoteUser?.id) return;
    isNow(now); // the first person's things stay under their account
    reviewCache = reviewCache.filter((r) => isPublic(r) || (now && r.userId === now.id));
    emit();
    if (now) reloadReviews().then(emit); // (their own unpublished reviews)
  }).catch(() => {}).finally(() => { checkingWho = null; });
}
function signedInAs(user) {
  drop(KEYS.signedOut);
  isNow(user);
}
export const authConfig = () => authCfg;

export function getUser() { return remote ? remoteUser : read(KEYS.user, null); }

/** Finishes "Sign in with Google": `credential` is the ID token from Google's button. */
let newAccount = false;
/** True once after a sign-in that made a new account (not after signing in to an existing one). */
export function takeNewAccount() { const v = newAccount; newAccount = false; return v; }
export async function signInWithGoogle(credential) {
  const { user, created } = await api("/api/auth/google", { method: "POST", body: JSON.stringify({ credential }) });
  newAccount = !!created;
  signedInAs(user);
  await Promise.all([refreshMe(), reloadReviews()]); // admin flag + the user's own pending reviews
  emit();
  return user;
}

// Demo sign-in (browser-only fallback), or the local-testing login when AUTH_DEV_LOGIN=true.
export async function signIn({ displayName, email }) {
  if (remote) {
    const { user, created } = await api("/api/auth/dev", { method: "POST", body: JSON.stringify({ name: displayName, email }) });
    newAccount = !!created;
    signedInAs(user);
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

// Signing out: what belongs to the account goes off this device: saved homes and searches (they're on the account), a
// review someone was writing and which reviews they found helpful. A save the account doesn't have yet stays, under it.
function forgetAccount(id) {
  drop(own(KEYS.helpful, id), own(KEYS.draft, id));
  if (!savesWaiting(id)) drop(own(KEYS.saved, id), own(KEYS.savedSearches, id), own(KEYS.seen, id), own(KEYS.todo, id));
  reviewCache = reviewCache.filter((r) => isPublic(r));
}
/** Tells the server. Until it answers, this browser remembers it still has to, and acts signed out. */
async function finishSignOut() {
  for (let i = 0; i < 2; i++) {
    try {
      await api("/api/auth/logout", { method: "POST", signal: AbortSignal.timeout(6000) });
      try { localStorage.removeItem(KEYS.signedOut); } catch { /* blocked */ }
      have.me = true;
      return true;
    } catch { /* once more */ }
  }
  have.me = false;
  return false;
}
/** False when the server couldn't be told (it is tried again by itself, also on the next visit). */
export async function signOut() {
  let done = true;
  if (remote) {
    // Private notes and saves: sent to the account, then off this device.
    const id = accountId();
    await Promise.all([forgetTours(), Promise.race([syncSaved(), new Promise((r) => setTimeout(r, 4000))])]);
    write(KEYS.signedOut, Date.now());
    remoteUser = null;
    if (id) forgetAccount(id);
    done = await finishSignOut();
    drop(KEYS.account); // (tells the other tabs)
    if (done) await reloadReviews(); else keepTrying();
    try { window.google?.accounts?.id?.disableAutoSelect(); } catch { /* ignore */ }
  } else {
    try { localStorage.removeItem(KEYS.user); } catch { /* ignore */ }
  }
  emit();
  return done;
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

const isPublic = (r) => (!r.status || r.status === "published") && !r.turnedOff;
// Samples are for the local demo only: on the real site, when the review service doesn't answer, there are none.
function allReviews() {
  if (remote) return reviewCache.filter((r) => isPublic(r) || r.userId === remoteUser?.id); // unpublished ones: only their author
  let rows = read(KEYS.reviews, null);
  if (!rows) { rows = seededSamples(); write(KEYS.reviews, rows); }
  return rows;
}

/**
 * Until Dec 23, 2026 a review written while the service wasn't answering went into this browser only, with a "posted"
 * message. These are the ones still here, to offer to post them for real.
 */
export function strandedReviews() {
  if (LOCAL) return [];
  const a = read(KEYS.reviews, []);
  return (Array.isArray(a) ? a : []).filter((r) => r && !r.sample && r.id && r.listingId && r.address && r.title && Date.parse(r.tour?.date) > Date.now() - 364 * 864e5);
}
export function dropStranded(id) {
  if (LOCAL) return;
  const left = strandedReviews().filter((r) => r.id !== id);
  if (left.length) write(KEYS.reviews, left); else try { localStorage.removeItem(KEYS.reviews); } catch { /* blocked */ }
}

/** Reviews turned off for a home (seller request): the site settings file and the admin page's list. Entries can be a
 *  listing key, an MLS number or a street address with ZIP (matches every listing of it). */
let offMemo = { from: null, set: new Set() };
function offSet() {
  if (offMemo.from !== serverReviewsDisabled) {
    const set = new Set();
    for (const e of [...(SITE.reviewsDisabled || []), ...serverReviewsDisabled]) { set.add(e); const k = homeKey(e); if (k) set.add(k); }
    offMemo = { from: serverReviewsDisabled, set };
  }
  return offMemo.set;
}
export function reviewsOffFor(key, mls, hk) {
  const off = offSet();
  return off.has(key) || (mls ? off.has(mls) : false) || (hk ? off.has(hk) : false);
}

export function getReviews(listingId) {
  return allReviews()
    .filter((r) => r.listingId === listingId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** The home's key (null when the address is withheld, or is a condo's without its unit: that could be another home). */
export const homeKeyOf = (l) => (l && !l.AddressHidden && !unitUnknown(l.PropertyType, l.UnparsedAddress) ? homeKey(l.UnparsedAddress, l.PostalCode) : null);

/**
 * Every review of this home: ones written on this listing, plus ones from earlier listings of the
 * same address and from "Look up a home". Reviews stay with the house, not the MLS number.
 */
export function getReviewsForHome(l) {
  const hk = homeKeyOf(l);
  return allReviews()
    .filter((r) => r.listingId === l.ListingId || r.onListings?.includes(l.ListingId) || (hk && reviewHomeKey(r) === hk))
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
  const byHome = {}, homeRows = {}, own = new Map(); // own: listing id -> its reviews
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
    return s;
  };
  const blank = () => ({ count: 0, sum: 0, cats: {}, concerns: {}, positives: {} });
  for (const r of allReviews()) {
    if (!isPublic(r)) continue;
    for (const id of new Set([r.listingId, ...(r.onListings || [])])) { add((out[id] ||= blank()), r); (own.get(id) || own.set(id, []).get(id)).push(r); } // (onListings: the same home listed again, known by its parcel)
    const hk = reviewHomeKey(r);
    if (hk) { add((byHome[hk] ||= blank()), r); (homeRows[hk] ||= []).push(r); }
  }
  // Give each current listing the summary for its whole home (only ZIPs with reviews are checked).
  const zips = new Set(Object.keys(byHome).map((k) => k.slice(-5)));
  if (zips.size) {
    for (const l of listings) {
      if (l.CommentsOff || !zips.has(String(l.PostalCode || "").slice(0, 5))) continue;
      const home = byHome[homeKeyOf(l)], more = own.get(l.ListingId)?.filter((r) => reviewHomeKey(r) !== homeKeyOf(l));
      if (!home) continue;
      out[l.ListingId] = more?.length ? more.reduce((s, r) => add(s, r), homeRows[homeKeyOf(l)].reduce((s, r) => add(s, r), blank())) : home; // (some reviews are known only by listing)
    }
  }
  // The seller said no to reviews on these listings (MLS opt-out): no rating anywhere for them.
  const off = offSet().size > 0; // (and the same for homes whose reviews the owner turned off for a seller)
  for (const l of listings) if (l.CommentsOff || (off && out[l.ListingId] && reviewsOffFor(l.ListingId, l.MlsNumber, homeKeyOf(l)))) delete out[l.ListingId];
  if (off) for (const k of Object.keys(out)) if (reviewsOffFor(k)) delete out[k];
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

// Posting or editing a review: says plainly when it did not get through.
async function sent(path, opts) {
  try { return await api(path, { signal: AbortSignal.timeout(25000), ...opts }); }
  catch (e) {
    if (e.status === 401) throw Object.assign(new Error("You're no longer signed in, so this wasn't posted. Post it again to sign in."), { status: 401 });
    if (!e.status || e.status >= 500) throw new Error("This wasn't posted: we couldn't reach the server. What you wrote is still here. Please try again in a minute.");
    throw e;
  }
}
// A review goes up only under the account it was written on (`user`), whoever is signed in by the time it's sent.
const sameUser = (user) => { if (remote && user?.id !== remoteUser?.id) throw new Error("This wasn't posted: a different account is signed in now."); };
export async function addReview(input, { listing, user }) {
  sameUser(user);
  const errors = validateReview(input, { listing, user });
  if (errors.length) throw Object.assign(new Error(errors[0]), { errors });
  if (remote) {
    const { review, held, heldReasons } = await sent("/api/reviews", {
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
  sameUser(user);
  const errors = validateReview(input, { listing, user, editing: id });
  if (errors.length) throw Object.assign(new Error(errors[0]), { errors });
  if (remote) {
    const { review, held, heldReasons } = await sent(`/api/reviews/${encodeURIComponent(id)}/edit`, { method: "POST", body: JSON.stringify(input) });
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
  const voted = list(own(KEYS.helpful));
  if (voted.includes(id)) return false;
  const rows = allReviews();
  const r = rows.find((x) => x.id === id);
  if (!r) return false;
  r.helpful = (r.helpful || 0) + 1;
  if (remote) api(`/api/reviews/${encodeURIComponent(id)}/helpful`, { method: "POST" }).then((d) => { r.helpful = d.helpful; }).catch(() => {});
  else write(KEYS.reviews, rows);
  write(own(KEYS.helpful), [...voted, id]);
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
export const adminAiUse = (days) => api(`/api/admin/insights?part=ai&days=${encodeURIComponent(days)}`);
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
export const adminStorageCheck = () => api("/api/admin/health?storage=1");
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
export function getSaved() { return new Set(list(own(KEYS.saved))); }
export function toggleSaved(listingId) {
  const s = getSaved();
  s.has(listingId) ? s.delete(listingId) : s.add(listingId);
  write(own(KEYS.saved), [...s]);
  const on = s.has(listingId);
  sendSoon(on ? { add: [listingId] } : { remove: [listingId] });
  return on;
}
// Changes the account doesn't have yet: kept until the server has confirmed them (offline, session run out).
const todoOf = (id) => { const t = read(own(KEYS.todo, id), null) || {}; return Object.fromEntries(["add", "remove", "addSearches", "removeSearches"].map((k) => [k, Array.isArray(t[k]) ? t[k] : []])); };
const savesWaiting = (id) => Object.values(todoOf(id)).some((a) => a.length);
function unsentSaves(id, { add = [], remove = [], addSearches = [], removeSearches = [] }) {
  const t = todoOf(id), join = (a, more, off) => [...new Set([...a.filter((x) => !off.includes(x)), ...more])];
  write(own(KEYS.todo, id), { add: join(t.add, add, remove), remove: join(t.remove, remove, add), addSearches: join(t.addSearches, addSearches, removeSearches), removeSearches: join(t.removeSearches, removeSearches, addSearches) });
}
function sendSoon(change) {
  const id = accountId();
  if (!id) return;
  unsentSaves(id, change);
  if (remoteUser) syncSaved();
}
/** Signed in: what changed here goes to the account, and the account's saves come back here. */
let savesSync = null;
export function syncSaved() {
  if (!remote || !remoteUser) return Promise.resolve(getSaved());
  const id = remoteUser.id;
  if (savesSync?.id === id) return savesSync.done; // (it goes round again for what changed meanwhile)
  const run = { id };
  run.done = (async () => {
    try {
      for (let i = 0; i < 5; i++) {
        const sent = todoOf(id), some = Object.values(sent).some((a) => a.length);
        const { ids, searches } = await api("/api/saved", some ? { method: "POST", body: JSON.stringify(sent) } : {});
        if (remoteUser?.id !== id) break; // signed out meanwhile: not on this device any more
        const now = todoOf(id), left = {};
        // (an "add" taken back while it was on its way is a "remove" by now, and stays)
        for (const k of Object.keys(now)) left[k] = now[k].filter((x) => !sent[k].includes(x));
        write(own(KEYS.todo, id), left);
        write(own(KEYS.saved, id), [...new Set([...ids.filter((x) => !left.remove.includes(x)), ...left.add])]);
        if (Array.isArray(searches)) write(own(KEYS.savedSearches, id), [...new Set([...left.addSearches, ...searches.filter((x) => !left.removeSearches.includes(x))])]);
        if (!savesWaiting(id)) { drop(own(KEYS.todo, id)); break; }
      }
    } catch { /* kept here, sent with the next change or visit */ }
    if (savesSync === run) savesSync = null;
    return getSaved();
  })();
  savesSync = run;
  return run.done;
}

/* ---------------- Saved searches ---------------- */
// Each is a set of filters written as a URL query (see toQuery in filters.js), newest first.
export const MAX_SAVED_SEARCHES = 20;
export function getSavedSearches() {
  return list(own(KEYS.savedSearches)).slice(0, MAX_SAVED_SEARCHES);
}
/** Saves or un-saves a search; returns true when it is now saved. */
export function setSearchSaved(qs, on) {
  const rows = getSavedSearches().filter((q) => q !== qs);
  if (on) rows.unshift(qs);
  write(own(KEYS.savedSearches), rows.slice(0, MAX_SAVED_SEARCHES));
  sendSoon(on ? { addSearches: [qs] } : { removeSearches: [qs] });
  return on;
}
export const savesFollowAccount = () => remote;
/** Email alerts about saved homes and searches: { on }. With `on`: turns them on or off. Null when it didn't work. */
export async function emailAlerts(on, lang) {
  try { return await api("/api/alerts", on == null ? {} : { method: "POST", body: JSON.stringify({ on, lang }) }); } catch { return null; }
}
/** What saved homes cost and when saved searches were opened, to tell what's new (js/savednews.js). */
export const getSeen = (who = accountId()) => { const s = read(own(KEYS.seen, who), null); return { homes: {}, searches: {}, ...(s && typeof s === "object" ? s : {}) }; };
export const putSeen = (seen, who = accountId()) => write(own(KEYS.seen, who), seen);

/* ---------------- An unfinished review ---------------- */
// Stays in this browser for 7 days, for the account (`who`; null: not signed in) that started it.
export function getDraft(listingId = "", who = accountId()) {
  const d = read(own(KEYS.draft, who), null);
  return d && Date.now() - d.at < 7 * 864e5 && d.home?.ListingId && (!listingId || d.home.ListingId === listingId) ? d : null;
}
export const saveDraft = (d, who = accountId()) => write(own(KEYS.draft, who), { ...d, at: Date.now() });
export const clearDraft = (who = accountId()) => drop(own(KEYS.draft, who));

/* ---------------- Tour journal ("My tours") ---------------- */
// Private notes on toured homes (rules: js/journal.js). Kept in this browser, and on the account once signed in: every
// change is saved here at once and sent a moment later. Each account has its own copy on this device, so two people
// sharing a phone never see (or mix up) each other's notes. The functions take the account (`who`; null: not signed in)
// so that a window opened by one person never saves to another.
//   { rows, unsent: [ids the account doesn't have yet], seen: { id: [versions of it known to be, or sent, there] } }
const KEYS_TOURS = "toured.tours";
const toursInMemory = {}; // when the browser's storage is full or blocked
const readTours = (k) => { const d = toursInMemory[k] || read(k, null); return { rows: Array.isArray(d?.rows) ? d.rows : [], unsent: Array.isArray(d?.unsent) ? d.unsent : [], seen: d?.seen && typeof d.seen === "object" ? d.seen : {} }; };
const toursOf = (who) => readTours(own(KEYS_TOURS, who));
function writeTours(d, k) {
  try { localStorage.setItem(k, JSON.stringify(d)); delete toursInMemory[k]; return true; } catch { toursInMemory[k] = d; return false; }
}
export const getTours = (who = accountId()) => toursOf(who).rows.filter((t) => !t.gone);
export const getTour = (id, who = accountId()) => getTours(who).find((t) => t.id === id) || null;
/** Was this home taken off My tours (here or on another device) after `since`? */
export const tourGoneSince = (id, since, who = accountId()) => toursOf(who).rows.some((t) => t.id === id && t.gone && t.at >= since);
/** Saves one entry ({ id, gone: true } removes it). Returns false when this browser couldn't store it. */
export function putTour(tour, who = accountId()) {
  const d = toursOf(who), before = d.rows.find((t) => t.id === tour.id);
  const t = cleanTour({ ...tour, at: Math.max(Date.now(), (before?.at || 0) + 1) });
  if (!t) return false;
  return writeTours({ ...d, rows: mergeTours(d.rows, [t]), unsent: [...new Set([...d.unsent, t.id])] }, own(KEYS_TOURS, who));
}
/** Will this home's notes still be there after the page is closed: in this browser's storage, or on the account? */
export const tourSafe = (id, who = accountId()) => !toursInMemory[own(KEYS_TOURS, who)] || (Boolean(who) && !toursOf(who).unsent.includes(id));
/** Where the notes are: "account", "waiting" (on this device, the account doesn't have the last change yet) or "device" (not signed in). */
export const toursKept = (who = accountId()) => (!who ? "device" : toursOf(who).unsent.length ? "waiting" : "account");
export const toursSending = () => Boolean(toursSync && toursSync.who === accountId());
export const toursWaiting = (who = accountId()) => (who ? toursOf(who).unsent.length : 0);
/** Signed in: sends what changed here and brings in what changed on other devices. True when the account is up to date.
 *  A change made while an earlier one is on its way goes right after it. What fails is tried again by itself. */
let toursSync = null, toursAgain = 0, toursTries = 0;
export function syncTours({ leaving = false } = {}) {
  if (!remote || !remoteUser) return Promise.resolve(false);
  const who = remoteUser.id;
  if (leaving) return sendTours(who, true);
  if (toursSync?.who === who) return toursSync.done;
  clearTimeout(toursAgain);
  const run = { who };
  run.done = (async () => {
    let ok = false;
    for (let i = 0; i < 6; i++) { ok = await sendTours(who); if (!ok || !toursOf(who).unsent.length) break; }
    if (toursSync === run) toursSync = null;
    if (ok) toursTries = 0;
    else if (accountId() === who && toursOf(who).unsent.length && toursTries < 6) {
      toursAgain = setTimeout(() => syncTours(), [15, 60, 300][Math.min(toursTries++, 2)] * 1000);
      toursAgain?.unref?.();
    }
    return ok && !toursOf(who).unsent.length;
  })();
  toursSync = run;
  return run.done;
}
globalThis.addEventListener?.("online", () => { if (remoteUser && toursWaiting()) syncTours(); if (remoteUser && savesWaiting(remoteUser.id)) syncSaved(); });
/** One request. False when it didn't get through. */
async function sendTours(who, leaving = false) {
  const k = own(KEYS_TOURS, who), d = readTours(k), sent = d.rows.filter((t) => d.unsent.includes(t.id));
  const tours = sent.map((t) => ({ ...t, was: d.seen[t.id] || [] }));
  for (const t of sent) d.seen[t.id] = [...(d.seen[t.id] || []).filter((at) => at !== t.at), t.at].slice(-8);
  if (sent.length) writeTours(d, k);
  try {
    const body = JSON.stringify({ tours });
    const back = await api("/api/journal", { method: "POST", body, keepalive: leaving && body.length < 60000, headers: { "X-iToured-User": who } });
    const now = readTours(k); // (it may have changed while this was on its way)
    const unsent = now.unsent.filter((id) => { const a = now.rows.find((t) => t.id === id), b = sent.find((t) => t.id === id); return a && (!b || a.at > b.at); });
    // The account's version of an entry counts as seen only when it's the one shown here now.
    const seen = {}, rows = mergeTours(now.rows, back.tours);
    for (const t of back.tours) if (rows.some((x) => x.id === t.id && x.at === t.at)) seen[t.id] = [t.at]; else if (now.seen[t.id]) seen[t.id] = now.seen[t.id];
    writeTours({ rows, unsent, seen }, k);
    return true;
  } catch { return false; }
}
async function forgetTours() {
  if (!remoteUser) return;
  const k = own(KEYS_TOURS, remoteUser.id);
  const done = await Promise.race([syncTours({ leaving: true }), new Promise((r) => setTimeout(() => r(false), 4000))]);
  if (!done || readTours(k).unsent.length) return; // not on the account yet: kept here, shown again when this person signs back in
  try { localStorage.removeItem(k); } catch { /* blocked */ }
  delete toursInMemory[k];
}
/** Turns a recording of `ms` milliseconds into text (signed-in users; netlify/lib/voice.mjs). The recording isn't kept.
 *  An error may say in `wait` how many seconds to leave it. */
export async function voiceToText(blob, ms = 0) {
  let res;
  try { res = await fetch("/api/journal/voice", { method: "POST", headers: { "Content-Type": blob.type.split(";")[0] || "audio/webm", "X-Clip-Seconds": String(Math.ceil(ms / 1000)), ...asUser() }, body: blob }); }
  catch { throw new Error("No connection. Your recording is still here: try again when you're back online."); }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.text) throw Object.assign(new Error(data?.error || "Couldn't turn that into text. Please try again."), { status: res.status, wait: data?.wait || 0 });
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
export const loadSolar = (listingId) => askOnce(`/api/solar/${encodeURIComponent(listingId)}`, 15000);

/** The page draws a listing twice (first the main facts, then every detail): the same question is asked once. */
const asked = new Map();
function askOnce(url, ms) {
  if (!asked.has(url)) {
    if (asked.size > 200) asked.clear();
    asked.set(url, fetch(url, { signal: AbortSignal.timeout(ms) }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((d) => { if (!d) asked.delete(url); return d; }));
  }
  return asked.get(url);
}
/** One listing's flood zone, nearest park and busy road, and zoned schools: { flood, places, schools } or null. */
export const loadHomeFacts = (listingId) => askOnce(`/api/home/${encodeURIComponent(listingId)}`, 10000);

// Returning visitors: the last listings file is kept in the browser (Cache Storage) and shown at once while the
// current one is checked. Only used while it is under 6 hours old; the page shows its "Updated" time.
// index.html reads FEED_SAVED_AT to skip its early download when a fresh copy is saved (same 6 hours).
// FEED_URL is the smallest format (by column); FEED_URL_V1 is the oldest one, tried if it fails.
const FEED_URL_V1 = "/api/idx/listings";
const FEED_CACHE = "itoured-feed", FEED_URL = "/api/idx/listings-v3", FEED_MAX_AGE_MS = 6 * 3600e3, FEED_SAVED_AT = "itoured.feedAt", FEED_PUT_AT = "itoured.feedPutAt";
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

/** Are these details older than what the listings file says about the home now (address hidden, new price, reviews turned off)? */
export function detailsOutdated(details, row) {
  if (!details || !row) return false;
  const was = Date.parse(details.ModificationTimestamp) || 0, now = Date.parse(row.ModificationTimestamp) || 0;
  const differ = (k) => Boolean(details[k]) !== Boolean(row[k]);
  return now > was || (row.AddressHidden && !details.AddressHidden) || (row.CommentsOff && !details.CommentsOff)
    || (now === was && (details.ListPrice !== row.ListPrice || differ("AddressHidden") || differ("CommentsOff")));
}

/**
 * Puts a home's full details (and county record) on its row, keeping what the site itself added for the filters. When the
 * details are the older of the two (the server had a saved copy), everything the row says stays: price, HOA fee, lot rent,
 * hidden address. The details only add what the row doesn't have.
 */
export function mergeDetails(l, fields, parcel) {
  const had = l.demo || {}, row = {};
  if (detailsOutdated(fields, l)) {
    for (const [k, v] of Object.entries(l)) if (v !== undefined && k !== "demo") row[k] = v;
    if (l.AddressHidden) for (const k of ["UnparsedAddress", "UnitNumber"]) row[k] = l[k];
    row.demo = had;
  }
  Object.assign(l, fields, row, { Parcel: l.AddressHidden || fields?.AddressHidden ? null : parcel ?? l.Parcel });
  if (fields?.demo) {
    l.demo = { ...had, ...fields.demo, ...(had.FloodZoneFema ? { FloodZone: had.FloodZone, FloodZoneFema: had.FloodZoneFema } : {}) };
    if (row.demo) for (const [k, v] of Object.entries(had)) if (v !== undefined && !(v === null && k === "PublicRemarks")) l.demo[k] = v; // (the row never has the description)
  }
  return l;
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
    .then((d) => { if (!d?.grades) { schoolGradesP = null; return null; } return d; });
  return schoolGradesP;
}

/** FEMA flood zones for listings ({ zones: { [ListingId]: "X" | "X0.2" | "AE" | ... | "" }, date, source }), or null. */
let floodP = null;
export function loadFloodZones() {
  floodP ||= fetch("/api/flood?all=1", { signal: AbortSignal.timeout(20000) })
    .then((r) => (r.ok && (r.headers.get("content-type") || "").includes("json") ? r.json() : null))
    .catch(() => null)
    .then((d) => { if (!d?.zones) { floodP = null; return null; } return d; });
  return floodP;
}

/** Parks and busy roads near every placed listing: { near: { [ListingId]: [parkMeters|null, busyRoadMeters|null] } }. */
let placesP = null;
export function loadPlaces() {
  placesP ||= fetch("/api/places?all=1", { signal: AbortSignal.timeout(20000) })
    .then((r) => (r.ok && (r.headers.get("content-type") || "").includes("json") ? r.json() : null))
    .catch(() => null)
    .then((d) => { if (!d?.near) { placesP = null; return null; } return d; });
  return placesP;
}
/** Last sold dates: { date, source, sales: { [ListingId]: "YYYY-MM" | "~YYYY-MM" | "" } } or null. */
let lastSaleP = null;
export function loadLastSale() {
  lastSaleP ||= fetch("/api/lastsale?all=1", { signal: AbortSignal.timeout(20000) })
    .then((r) => (r.ok && (r.headers.get("content-type") || "").includes("json") ? r.json() : null))
    .catch(() => null)
    .then((d) => { if (!d?.sales) { lastSaleP = null; return null; } return d; });
  return lastSaleP;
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
        const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
        if (!res.ok || !(res.headers.get("content-type") || "").includes("json")) return null;
        const { keys } = await res.json();
        return Array.isArray(keys) ? new Set(keys) : null;
      } catch { return null; }
    })());
    asking.get(url).then(keys => {
      if (!keys) asking.delete(url);
      else setTimeout(() => asking.delete(url), 5000);
    });
  }
  return asking.get(url);
}
/** Starts loading what a search's filters need, for a page that has to wait for the full listings file anyway. */
export function warmSearch(f) {
  if (f.schoolGrade) loadSchoolGrades();
  if (f.noFloodZone || f.payMax != null) loadFloodZones();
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
