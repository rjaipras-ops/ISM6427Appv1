// Tour reviews, stored server-side (Netlify Blobs; local files in development).
// Only signed-in users can post; validation mirrors js/store.js validateReview().
//
// Moderation (see moderation.mjs):
//  status "published" — visible to everyone
//  status "pending"   — held for the site owner's approval (screening hit, or approve-all mode)
//  status "hidden"    — removed by the owner, or auto-hidden after enough reports
// Reviewers always see their own reviews, with a note when they're pending or hidden.
//
// Whether a published review may be shown right now also depends on the home's listings: see visibility.mjs. That never
// changes a review's status, and never stops anyone from writing one.

import { randomUUID } from "node:crypto";
import { getJSON, updateJSON, readIndex } from "./store.mjs";
import { INDEX_FIELDS } from "./index-format.mjs";
import { homeKey, reviewHomeKey } from "../../js/homekey.js";
import { cleanTaps, LINE_MIN } from "../../js/reviewer.js";
import { addressOf } from "../../js/place.js";
import { getSettings, screen } from "./moderation.mjs";
import { commentsOff, addressHiddenIn, identify, rowHome, trackHome, heldBack, listedAs, homeOf, withoutAddress, savedHomes, HIDDEN_KEY } from "./visibility.mjs";

const KEY = "reviews/all";
const TOUR_TYPES = new Set(["open_house", "private_showing", "builder_tour"]);
const RATING_KEYS = ["overall", "condition", "matchesListing", "layout", "neighborhood", "noise"];
const MAX_PER_DAY = 10;
const HOME_TYPE_SET = new Set(["Single Family", "Condo", "Townhouse", "Multi-Family", "Mobile/Manufactured", "Land"]);

// "What the photos don't show" prompts (keep in sync with js/store.js OBSERVATIONS / POSITIVES).
export const OBSERVATION_KEYS = ["water", "noise", "upkeep", "layout"];
export const OBSERVATION_LEVELS = new Set(["none", "some", "significant"]);
export const POSITIVES = ["Better natural light", "Quieter than expected", "Bigger than it looks", "Better views",
  "Better condition than the photos", "Nicer neighborhood than expected"];

const clip = (s, n) => String(s ?? "").trim().slice(0, n);

export async function allReviews() { return (await getJSON(KEY)) || []; }
/** Changes the reviews (all in one place) without losing one saved at the same moment: see updateJSON in store.mjs. */
const change = (fn) => updateJSON(KEY, (rows) => fn(rows || []));
export const statusOf = (r) => r.status || "published";

/** Public view: no voter/reporter lists or moderation notes. The review's language, home type and ZIP (kept for
 *  the author's own badges) go only to the author: language can stand in for national origin (fair housing), and
 *  the MLS home type shouldn't follow a review around after the listing leaves the feed. */
export const publicReview = (full, user = null, homes = null, off = null) => {
  // (`home` never leaves the server. The address of a listing whose seller hides it goes only to the author, who typed it or saw it.)
  const mine = Boolean(user && user.id === full.userId);
  const { helpfulBy, reports, flags, moderation, lang, propertyType, postalCode, waitFor, mlsNumber, keyV, home, ...r } = mine ? full : withoutAddress(full, homes);
  const held = heldBack(full, homes), on = held ? [] : listedAs(full, homes);
  // Written while the address was hidden, and listed again since: known by the listing it's on now, not the one before.
  if (home && !mine && on.length && !on.includes(r.listingId)) r.listingId = on[0];
  return {
    ...r, homeKey: reviewHomeKey({ ...r, postalCode, keyV }), status: statusOf(r) === "published" && held ? "waiting" : statusOf(r), ...(on.length ? { onListings: on } : {}),
    // (heldFor: "seller" = a seller said no to reviews, "check" = the home's listing is still being checked)
    ...(mine ? { lang, propertyType, postalCode, ...(held ? { heldFor: held } : {}), ...(turnedOff(full, off) ? { turnedOff: true } : {}) } : {}),
  };
};

export const HELD_NOTES = {
  seller: "The seller asked that reviews not be shown while this home is for sale. Yours is saved and will be published after it leaves the market.",
  check: "Yours is saved. It will be published once we've checked that reviews can be shown for this home.",
};

const turnedOff = (r, off) => Boolean(off?.size && isOff(off, { listingId: r.listingId, mlsNumber: r.mlsNumber, hk: r.home || reviewHomeKey(r) }));
/** Approved, not held back by one of the home's listings, and the home's reviews aren't turned off by the site. The one
 *  rule for everything public. `homes`: savedHomes() (visibility.mjs); without it nothing is shown. */
export const isPublic = (r, homes, off = null) => statusOf(r) === "published" && !heldBack(r, homes) && !turnedOff(r, off);
/** What a visitor may see: the public reviews, plus their own in any state. */
export const visibleTo = (rows, user, homes = null, off = null) => rows.filter((r) => isPublic(r, homes, off) || (user && r.userId === user.id));
/** Everything needed to show reviews, read at once: { rows, homes, off, reviewsDisabled }. */
export async function reviewsNow() {
  const [rows, homes, settings] = await Promise.all([allReviews(), savedHomes(), getSettings()]);
  return { rows, homes, off: offList(settings), reviewsDisabled: settings.reviewsDisabled };
}

function cleanObservations(input) {
  const out = {};
  for (const k of OBSERVATION_KEYS) {
    const o = input?.[k];
    if (!o || !OBSERVATION_LEVELS.has(o.level)) continue;
    out[k] = { level: o.level, note: o.level === "none" ? "" : clip(o.note, 160) };
  }
  return out;
}

/**
 * Homes with reviews turned off (seller/owner requests on the admin page). Entries can be a listing
 * key, an MLS number or a street address with ZIP; addresses match every listing of that home.
 */
export function offList(settings) {
  const s = new Set();
  for (const e of settings.reviewsDisabled || []) { s.add(e); const hk = homeKey(e); if (hk) s.add(hk); }
  return s;
}
export const isOff = (off, { listingId, mlsNumber, hk } = {}) => off.has(listingId) || (mlsNumber && off.has(mlsNumber)) || (hk && off.has(hk));

const COL = (f) => INDEX_FIELDS.indexOf(f);
/** The home a new review is about: from the MLS index for listings (trusted), else from the address sent. */
async function homeKeyFor(listingId, input, row) {
  if (row && addressHiddenIn(row)) {
    // Noted by the sync; when that doesn't say which home it is for certain, the MLS is asked once. So the review stays with
    // the home when it's listed again.
    const known = (await getJSON(HIDDEN_KEY).catch(() => null))?.[listingId];
    if (known && !/ listing \S+ \d{5}$/.test(known)) return known;
    const { hiddenHome } = await import("./detail.mjs");
    return (await hiddenHome(listingId).catch(() => null)) || known || null;
  }
  if (row) return rowHome(row, listingId, null);
  // From "Look up a home": P-16-<parcel>, or the address alone.
  return identify({ address: input.address, zip: input.postalCode, type: HOME_TYPE_SET.has(input.propertyType) ? input.propertyType : null,
    parcel: (/^P-\d+-(\w+)$/.exec(listingId) || [])[1], id: listingId });
}
export { reviewHomeKey, commentsOff };

/** Checks the tour, ratings and text of a review (new or edited). Returns { errors, tourDate, ratings, title, body }. */
function checkTour(input) {
  const errors = [];
  if (input.certified !== true) errors.push("You must certify that you toured this home in person.");
  if (!TOUR_TYPES.has(input.tourType)) errors.push("Choose how you toured the home.");
  const today = new Date().toISOString().slice(0, 10);
  const tourDate = clip(input.tourDate, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tourDate)) errors.push("Enter the date you toured the home.");
  else if (tourDate > today) errors.push("Tour date can't be in the future.");
  else if (new Date(tourDate) < new Date(Date.now() - 365 * 864e5)) errors.push("Tours must be within the last 12 months.");
  const ratings = {};
  for (const k of RATING_KEYS) {
    const v = Number(input.ratings?.[k]);
    if (Number.isInteger(v) && v >= 1 && v <= 5) ratings[k] = v;
  }
  if (!ratings.overall) errors.push("Give an overall rating.");
  const title = clip(input.title, 140);
  const body = clip(input.body, 5000);
  if (title.length < LINE_MIN) errors.push("Write one line the next buyer should know (at least 10 characters).");
  return { errors, tourDate, ratings, title, body };
}

/** The screened text fields of a review, and its screening flags. */
function reviewText(input, title, body, address = "") {
  const observations = cleanObservations(input.observations);
  const positives = Array.isArray(input.positives) ? input.positives.filter((p) => POSITIVES.includes(p)) : [];
  const fields = {
    title, body, pros: clip(input.pros, 500), cons: clip(input.cons, 500),
    positivesNote: clip(input.positivesNote, 160),
    ...Object.fromEntries(Object.entries(observations).map(([k, o]) => [`obs_${k}`, o.note])),
  };
  return { observations, positives, fields, flags: screen({ ...fields, address }) };
}

/**
 * The author edits their own review. It goes through the same checks and screening as a new one;
 * an edit to a review that wasn't published (held or removed) goes back for a check.
 */
export async function editReview(id, sent, user) {
  const settings = await getSettings();
  let answer;
  await change((rows) => {
    const r = rows.find((x) => x.id === id);
    answer = applyEdit(r, sent, user, settings);
    return answer.review ? rows : undefined;
  });
  return answer;
}
// What an edit may leave out stays as it was: the form doesn't show every answer an older review has.
const KEPT = ["body", "pros", "cons", "observations", "positives", "positivesNote", "match", "worth", "tags"];
function applyEdit(r, sent, user, settings) {
  if (!r || r.userId !== user.id) return { errors: ["Review not found."], status: 404 };
  const input = { ...sent };
  for (const k of KEPT) if (input[k] === undefined) input[k] = r[k];
  const c = checkTour(input);
  if (c.errors.length) return { errors: c.errors };
  const t = reviewText(input, c.title, c.body);
  const status = t.flags.length || settings.approveAll || statusOf(r) !== "published" ? "pending" : "published";
  const now = new Date().toISOString();
  Object.assign(r, {
    status, flags: t.flags, editedAt: now,
    tour: { date: c.tourDate, type: input.tourType },
    certification: { certified: true, method: "self", certifiedAt: now, statement: `I certify that I personally toured ${r.address || "this home"} on ${c.tourDate}.` },
    ratings: c.ratings, ...cleanTaps(input), title: c.title, body: c.body, pros: t.fields.pros, cons: t.fields.cons,
    observations: t.observations, positives: t.positives, positivesNote: t.fields.positivesNote,
  });
  return { review: r, held: status === "pending", heldReasons: t.flags.length ? t.flags : status === "pending" ? ["Edited reviews are checked before they're published again"] : [] };
}

export async function createReview(input, user) {
  const errors = [];
  const settings = await getSettings();
  const listingId = clip(input.listingId, 80);
  if (!listingId) errors.push("Missing home.");
  const row = listingId ? (await readIndex().catch(() => ({})))[listingId] || null : null;
  // The address is shown with the review, so for a listing it's the MLS's, never the one the page sent. Others are screened.
  const sent = clip(input.address, 200);
  const address = row ? addressOf({ ...Object.fromEntries(["StreetAddress", "City", "County", "PostalCode"].map((f) => [f, row[COL(f)]])), AddressHidden: addressHiddenIn(row) }) : sent;
  const hk = listingId ? await homeKeyFor(listingId, input, row) : null;
  if (isOff(offList(settings), { listingId, mlsNumber: clip(input.mlsNumber, 40), hk })) {
    errors.push("Reviews are turned off for this home at the owner's request.");
  }
  const { errors: tourErrors, tourDate, ratings, title, body } = checkTour(input);
  errors.push(...tourErrors);
  const againErrors = (rows) => [
    // (The same house counts once, whether it was found as a listing, by county record or by address.)
    rows.some((r) => r.userId === user.id && (r.listingId === listingId || (hk && homeOf(r) === hk))) && "You've already reviewed this home.",
    rows.filter((r) => r.userId === user.id && Date.parse(r.createdAt) > Date.now() - 864e5).length >= MAX_PER_DAY && "You've posted a lot of reviews today. Please try again tomorrow.",
  ].filter(Boolean);
  if (errors.length) return { errors: [...errors, ...againErrors(await allReviews())] };

  const { observations, positives, fields, flags } = reviewText(input, title, body, row ? "" : sent);
  const status = flags.length || settings.approveAll ? "pending" : "published";
  const now = new Date().toISOString();
  const review = {
    id: randomUUID(),
    listingId,
    address: address || null,
    // The house, not the listing: reviews follow it to later listings and stay after it sells. When its address may not be
    // shown the home is noted in `home`, which never leaves the server (publicReview).
    homeKey: row && addressHiddenIn(row) ? null : hk, ...(row && addressHiddenIn(row) && hk ? { home: hk } : {}), keyV: 3,
    userId: user.id,
    displayName: user.displayName,
    createdAt: now,
    status,
    flags,
    tour: { date: tourDate, type: input.tourType },
    certification: {
      certified: true, method: "self", certifiedAt: now,
      statement: `I certify that I personally toured ${address || "this home"} on ${tourDate}.`,
    },
    ratings,
    title, body,
    pros: fields.pros,
    cons: fields.cons,
    observations,
    positives,
    positivesNote: fields.positivesNote,
    ...cleanTaps(input), // compared with the photos, worth touring, what stood out
    helpful: 0,
    // For reviewer badges (js/reviewer.js): the home type and ZIP from the MLS index when it's a listing,
    // and the language the review was written in (the site's language at the time).
    propertyType: row ? row[COL("PropertyType")] || null : (HOME_TYPE_SET.has(input.propertyType) ? input.propertyType : null),
    postalCode: row ? String(row[COL("PostalCode")] || "").slice(0, 5) || null : (String(input.postalCode || "").match(/\b\d{5}\b/)?.[0] || null),
    lang: input.lang === "es" ? "es" : "en",
    mlsNumber: row ? row[COL("MlsNumber")] || null : null, // a home's reviews can be turned off by MLS number (never shown)
    // The seller of this listing said no to reviews. Only a note of how it was then: what counts is visibility.mjs.
    ...(row && commentsOff(row) ? { waitFor: listingId } : {}),
  };
  if (againErrors(await allReviews()).length) return { errors: againErrors(await allReviews()) };
  const held = await trackHome(review);
  let again = [];
  await change((rows) => { again = againErrors(rows); return again.length ? undefined : [...rows, review]; });
  if (again.length) return { errors: again };
  const reasons = flags.length ? flags : settings.approveAll ? ["All new reviews are checked before they're published"] : [];
  return { review, held: status === "pending" || Boolean(held), heldFor: held, heldReasons: held ? [...reasons, HELD_NOTES[held]] : reasons };
}

export async function deleteReview(id, user, { admin = false } = {}) {
  let ok = false;
  await change((rows) => {
    const r = rows.find((x) => x.id === id);
    ok = Boolean(r && (admin || r.userId === user.id));
    return ok ? rows.filter((x) => x.id !== id) : undefined;
  });
  return ok;
}

/** One "helpful" vote per signed-in user; returns the new count, or null if not found. */
export async function markHelpful(id, user) {
  let count = null;
  const { homes, off } = await reviewsNow(); // a review that isn't shown can't be voted on
  await change((rows) => {
    const r = rows.find((x) => x.id === id);
    if (!r || !isPublic(r, homes, off)) { count = null; return undefined; }
    r.helpfulBy ||= [];
    count = r.helpful || 0;
    if (r.helpfulBy.includes(user.id) || r.userId === user.id) return undefined;
    r.helpfulBy.push(user.id);
    count = r.helpful = count + 1;
    return rows;
  });
  return count;
}

export const REPORT_REASONS = {
  not_toured: "Reviewer probably didn't tour this home",
  personal_info: "Contains personal information",
  discriminatory: "Discriminatory or fair-housing concern",
  offensive: "Offensive or harassing",
  spam: "Spam or advertising",
  inaccurate: "False or misleading",
  other: "Other",
};

/** Report a review (one report per user). Auto-hides at the report threshold. */
export async function reportReview(id, user, reason, note) {
  if (!REPORT_REASONS[reason]) return { error: "Choose a reason." };
  const [{ reportThreshold }, { homes, off }] = await Promise.all([getSettings(), reviewsNow()]);
  let answer;
  await change((rows) => {
    const r = rows.find((x) => x.id === id);
    if (!r || (r.userId !== user.id && !isPublic(r, homes, off))) { answer = { error: "Not found", status: 404 }; return undefined; }
    if (r.userId === user.id) { answer = { error: "You can delete your own review instead." }; return undefined; }
    r.reports ||= [];
    if (r.reports.some((x) => x.userId === user.id)) { answer = { ok: true, already: true }; return undefined; }
    r.reports.push({ userId: user.id, reason, note: clip(note, 300), at: new Date().toISOString() });
    if (statusOf(r) === "published" && r.reports.length >= reportThreshold) {
      r.status = "hidden";
      r.moderation = { action: "auto-hidden", reason: `${r.reports.length} reports`, at: new Date().toISOString() };
    }
    answer = { ok: true };
    return rows;
  });
  return answer;
}

/** Owner actions: approve (publish), hide, restore. */
export async function moderate(id, action, admin) {
  if (!["approve", "restore", "hide"].includes(action)) return null;
  let done = null;
  await change((rows) => {
    const r = done = rows.find((x) => x.id === id) || null;
    if (!r) return undefined;
    r.status = action === "hide" ? "hidden" : "published";
    if (action === "approve") r.reports = [];
    r.moderation = { action, by: admin.email, at: new Date().toISOString() };
    return rows;
  });
  return done;
}
