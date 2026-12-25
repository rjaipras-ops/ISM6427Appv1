// Which tour reviews may be shown publicly right now.
//
// Writing a review and showing it are two different things. A review belongs to the home, for good, and is always taken.
// Whether it's shown depends on the home's listings today: while any of them is from a seller who said no to consumer
// comments (InternetConsumerCommentYN false; BeachesMLS rule 20.2.8), every review of that home is held back from the
// public, whenever and wherever it was written. Nothing here changes or deletes a review.
//
// A listing counts until the MLS itself says it ended. One that merely stops being on the site (under contract,
// temporarily off market, an incomplete sync, an outage) still counts: the owner's decision, Dec 23, 2026.
//
// Saved in one small private entry, so a page view never needs the big listings file:
//   reviews/homes   { homes: { [home]: { at, listings: { [id]: { off, gone?, asked?, miss?, guess?, maybe?, hidden? } }, ended: [ids] } } }
//                   only homes with reviews. off = the seller said no; gone = since when it isn't on the site;
//                   guess = the MLS hasn't been asked about it yet; maybe = the same building, unit not known.
//   hidden-homes    { [listing id]: home key or null } listings whose address may not be shown. Never sent to browsers.
//                   A review shown with such a listing leaves the address out too (withoutAddress). The review itself keeps it.
//   off-pages       { homes: { [listing id]: until }, purge: { [tag]: since } } listings that left the site or hid their address
//                   lately, and the pages Netlify still has to clear from its saved copies.
// The sync (sync.mjs) keeps both up to date.

import { getJSON, setJSON, updateJSON, readIndex, getState } from "./store.mjs";
import { INDEX_FIELDS, INDEX_FLAGS } from "./index-format.mjs";
import { homeKey, homeParts, reviewHomeKey, unitUnknown } from "../../js/homekey.js";
import { streetOf } from "./normalize.mjs";
import { fetchStatuses } from "./spark.mjs";
import { purgePages, refused, homeTag, cityTag } from "./purge.mjs";

export const HOMES_KEY = "reviews/homes", HIDDEN_KEY = "hidden-homes", OFF_KEY = "off-pages";
const COL = Object.fromEntries(INDEX_FIELDS.map((f, i) => [f, i])), FLAGS = INDEX_FIELDS.length;
const OFF = 1 << INDEX_FLAGS.indexOf("CommentsOff"), HIDDEN = 1 << INDEX_FLAGS.indexOf("AddressHidden");
const ASK_EVERY = 3600e3, ASK_AGAIN = 10 * 60e3; // under contract: asked every hour; after a failed answer: 10 minutes
const MISSING_FOR = 20 * 3600e3; // no longer in the feed at all: only after two answers this far apart
const ASK_AT_ONCE = 49; // plus the one that is for sale; the rest at the next run, a minute later
const KEEP_NEW = 10 * 60e3;

/** The seller said no to consumer comments and reviews, from an index row. */
export const commentsOff = (row) => Boolean((row?.[FLAGS] || 0) & OFF);
export const addressHiddenIn = (row) => Boolean((row?.[FLAGS] || 0) & HIDDEN);
const addressIn = (row) => `${row[COL.StreetAddress]}, ${row[COL.City]}, FL ${row[COL.PostalCode]}`;

/* ---------- which home ---------- */

// A condo whose address doesn't say which unit gets a home key of its own, with its parcel number (or its listing): two
// such listings in one building may be two homes. "878 crystal lake dr parcel 484205aa0010 33441"
const marked = (base, kind, id) => base.replace(/ (\d{5})$/, ` ${kind} ${String(id).toLowerCase().replace(/[^a-z0-9]/g, "")} $1`);
const MARKED = /^(.+) (?:parcel|listing) [a-z0-9]+ (\d{5})$/;
/** Parcel numbers that stand for a whole building or lot say nothing about the unit. */
export const unitParcel = (p) => { const s = String(p || "").toLowerCase().replace(/[^a-z0-9]/g, ""); return s.length >= 10 && !/000[01]$/.test(s) ? s : null; };

/** The key of a home from its address; `parcel` and `id` are used only when the address leaves the unit open. */
export function identify({ address, zip, type, parcel, id }) {
  const base = homeKey(address, zip);
  if (!base || !unitUnknown(type, address)) return base;
  const p = unitParcel(parcel);
  return p ? marked(base, "parcel", p) : marked(base, "listing", id);
}
/** The home of an index row. */
export async function rowHome(row, id, hidden) {
  if (addressHiddenIn(row)) return hidden?.[id] || null;
  const address = addressIn(row), type = row[COL.PropertyType];
  const parcel = unitUnknown(type, address) ? (await getJSON(`listing/${id}`).catch(() => null))?.listing?.ParcelNumber : null;
  return identify({ address, zip: row[COL.PostalCode], type, parcel, id });
}
/** The home of a feed record (`l`: the same, normalized), also when its address may not be shown. For the server only. */
export const recordHome = (rec, l) => identify({ address: `${streetOf(rec, l.PropertyType)}, ${rec.City || ""}, FL ${rec.PostalCode || ""}`, zip: rec.PostalCode, type: l.PropertyType, parcel: l.ParcelNumber, id: l.ListingKey });
/**
 * What a review is filed under: its home, or the one listing it was written on when the home can't be told. `home` is on
 * reviews written while the address was hidden: known on the server, never sent to browsers (reviews.mjs publicReview).
 */
export const homeOf = (r) => r.home || reviewHomeKey(r) || `id:${r.listingId}`;
const isListing = (id) => Boolean(id) && !/^[PA]-/.test(id); // P-/A-: from "Look up a home"

/* ---------- may it be shown ---------- */

export const savedHomes = async () => (await getJSON(HOMES_KEY))?.homes || {};
/** null: may be shown. "seller": a seller said no. "check": not known (yet), or not to be told why. */
export function heldBack(r, homes) {
  const e = homes?.[homeOf(r)];
  if (!e || e.unsure) return "check";
  const no = Object.values(e.listings).filter((x) => x.off);
  if (!no.length) return concealed(r, homes) && namesStreet(r) ? "check" : null;
  return no.some((x) => !x.hidden && !x.guess && !x.maybe) ? "seller" : "check";
}
/** Does the seller of the listing this review is shown with hide the address now? Then the review may not tell it either. */
export const concealed = (r, homes) => { const on = homes?.[homeOf(r)]?.listings || {}; return Boolean(r.home ? Object.values(on).some((x) => x.hidden) : on[r.listingId]?.hidden); };
/** Does the review's own text say the street address? */
function namesStreet(r) {
  const p = homeParts(r.home ? r.home.slice(0, -6) : r.address), street = p?.street.split(" ").find((w) => !/^[nsew]{1,2}$/.test(w));
  if (!street) return false;
  const said = [r.title, r.body, r.pros, r.cons, r.positivesNote, ...Object.values(r.observations || {}).map((o) => o?.note)].join(" ").toLowerCase().replace(/(\d)(?:st|nd|rd|th)\b/g, "$1").replace(/[^a-z0-9]+/g, " ");
  return new RegExp(`\\b${p.num} (?:(?:[nsew]{1,2}|north|south|east|west|north ?east|north ?west|south ?east|south ?west) )?${street}\\b`).test(said);
}
/** The review as anyone but its author may see it: while the address is hidden, only the city and ZIP. */
export function withoutAddress(r, homes) {
  if (!concealed(r, homes)) return r;
  const parts = r.home ? [] : String(r.address || "").split(",").map((x) => x.trim()), place = parts.filter((x, i) => i && i >= parts.length - 2 && (i === parts.length - 1 ? /^FL\b/.test(x) : !/\d|#|^(?:unit|apt|bldg|building|tower|ph)\b/i.test(x)));
  const certification = r.certification && { ...r.certification, statement: `I certify that I personally toured this home${r.tour?.date ? ` on ${r.tour.date}` : ""}.` };
  return { ...r, address: (r.home ? r.address : place.join(", ")) || null, homeKey: null, ...(certification ? { certification } : {}) };
}
/**
 * The listings on the site that are certainly this home. One whose address is hidden is never mentioned together with one
 * whose address is shown (or with a review that says it): that would give it away.
 */
export function listingsOf(r, homes) {
  const all = Object.entries(homes?.[homeOf(r)]?.listings || {}).filter(([, x]) => !x.maybe), now = (list) => list.filter(([, x]) => !x.gone).map(([id]) => id);
  if (!concealed(r, homes)) return now(all.filter(([, x]) => !x.hidden));
  return now(all.filter(([id, x]) => (r.home ? x.hidden : id === r.listingId)));
}
/** The same, for homes whose address alone can't tell (for others the page finds them by address). */
export const listedAs = (r, homes) => (r.home || MARKED.test(homeOf(r)) || concealed(r, homes) ? listingsOf(r, homes) : []);

/* ---------- keeping track ---------- */

/** The listings on the site of these homes: Map(home -> [{ id, off, hidden?, maybe? }]). One pass over the index. */
function scan(index, hidden, homes) {
  const found = new Map([...homes.keys()].map((h) => [h, []])), near = new Map();
  for (const h of found.keys()) {
    if (h.startsWith("id:")) continue;
    const m = h.match(MARKED), k = `${h.slice(-5)}|${h.split(" ")[0]}`;
    (near.get(k) || near.set(k, []).get(k)).push({ h, base: m ? `${m[1]} ${m[2]}` : null });
  }
  for (const [id, row] of Object.entries(index)) {
    if (addressHiddenIn(row)) { const h = hidden?.[id]; if (found.has(h)) found.get(h).push({ id, off: commentsOff(row), hidden: 1 }); continue; }
    const cand = near.get(`${row[COL.PostalCode]}|${(/^\s*(\d+[a-z]?)/i.exec(row[COL.StreetAddress] || "") || [])[1]?.toLowerCase()}`);
    if (!cand) continue;
    const address = addressIn(row), key = homeKey(address, row[COL.PostalCode]), open = unitUnknown(row[COL.PropertyType], address);
    for (const { h, base } of cand) if (open ? base === key : h === key) found.get(h).push({ id, off: commentsOff(row), ...(open ? { maybe: 1 } : {}) });
  }
  for (const [h, ids] of homes) for (const id of ids) { // also when its address reads differently now
    if (!index[id]) continue;
    const have = found.get(h).find((x) => x.id === id);
    if (have) delete have.maybe; else found.get(h).push({ id, off: commentsOff(index[id]), ...(addressHiddenIn(index[id]) ? { hidden: 1 } : {}) });
  }
  return found;
}
const loaded = (index, state) => Object.keys(index || {}).length > 0 && !(state?.phase === "initial" && !state.initialCompletedAt);

/** The entries for these reviews' homes, brought up to date with the listings now on the site. */
function refresh(was, reviews, found, ok, now) {
  const homes = {};
  for (const r of reviews) {
    const h = homeOf(r), old = was?.[h];
    let e = homes[h];
    if (!e) {
      e = homes[h] = { at: old?.at || now, listings: {}, ...(old?.ended ? { ended: old.ended } : {}), ...(old?.not ? { not: old.not } : {}) };
      if (!ok) { Object.assign(e.listings, old?.listings); if (!old || old.unsure) { e.unsure = true; continue; } } // no list of homes to go by
      else for (const { id, ...x } of found.get(h) || []) if (!old?.not?.includes(id)) e.listings[id] = old?.listings[id] && !old.listings[id].maybe && x.maybe ? { off: x.off } : x;
      // No longer on the site: counts as it did until the MLS says that listing ended.
      for (const [id, x] of Object.entries(old?.listings || {})) if (!e.listings[id] && !old.not?.includes(id)) e.listings[id] = { ...x, gone: x.gone || now };
      for (const id of e.ended || []) if (e.listings[id]) e.ended = e.ended.filter((x) => x !== id); // for sale again
    }
    // Written on a listing that isn't on the site and that nothing is known about: held back until the MLS answers.
    for (const id of [r.listingId, r.waitFor]) if (isListing(id) && !e.unsure && !e.listings[id] && !e.ended?.includes(id)) e.listings[id] = { off: true, gone: now, ...(id === r.waitFor ? {} : { guess: 1 }) };
  }
  return homes;
}

/** Before a new review is saved: note its home, so it's known right away whether it may be shown. */
export async function trackHome(review) {
  const [index, state, hidden] = await Promise.all([readIndex().catch(() => null), getState().catch(() => null), getJSON(HIDDEN_KEY).catch(() => null)]);
  const ok = loaded(index, state), h = homeOf(review), now = Date.now();
  const found = ok ? scan(index, hidden, new Map([[h, [review.listingId]]])) : new Map();
  const saved = await updateJSON(HOMES_KEY, (was) => ({ ...was, homes: { ...was?.homes, [h]: { ...refresh(was?.homes, [review], found, ok, now)[h], at: now } } }));
  return heldBack(review, saved.homes);
}

const ENDED = /^(closed|sold|withdrawn|expired|cancell?ed|deleted?|leased|rented)$/i;
/** Has this listing ended? "Temporarily off market" hasn't: the listing agreement still stands. */
export const hasEnded = (a) => ENDED.test(String(a.status || "").trim()) && !/temp/i.test(a.mls || "");

/** What the MLS said about listings that left the site (`answers`: Map from fetchStatuses), put into the entries. */
function settle(homes, asked, answers, now) {
  for (const e of Object.values(homes)) {
    for (const [id, x] of Object.entries(e.listings)) {
      if (!x.gone || !asked.has(id)) continue;
      const a = answers.get(id);
      if (a) { if (!hasEnded(a)) { e.listings[id] = { off: a.off, gone: x.gone, asked: now, ...(x.maybe ? { maybe: 1 } : {}), ...(x.hidden || a.hidden ? { hidden: 1 } : {}) }; continue; } }
      else if (!x.miss || now - x.miss < MISSING_FOR) { x.asked = now; x.miss ||= now; continue; }
      delete e.listings[id];
      e.ended = [...new Set([...(e.ended || []), id])].slice(-20);
    }
  }
}

/* ---------- pages worked out from an earlier copy of the listings ---------- */
// A page can be made from listings read a moment, or (the saved cities) hours, before one of them was taken off the site or
// hid its address. Every such listing is noted here BEFORE the new listings file is saved, and a page asks last of all,
// right before it's sent. `until` is a little after the note, so it also covers whoever reads the old file while the new
// one is being saved. From listings read later than that, the page shows a home that came back.
export const REVIEWS_TAG = "reviews"; // the pages that show a review's address: /reviews/... and the sitemap
const OFF_KEEP = 6 * 3600e3; // longer than the saved cities are used (seo-cities.mjs)
export const OFF_SLACK = 2 * 60e3;
const PURGE_FOR = 12 * 3600e3; // no copy lives longer than this (functions/seo-city.mjs, seo-listing.mjs)
/** Notes listings that pages may not show any more, and which copies Netlify has to clear. Throws when it can't be saved. */
export const noteOff = (ids, tags = []) => updateJSON(OFF_KEY, (was) => {
  const now = Date.now(), keep = (o, ms) => Object.entries(o || {}).filter(([, at]) => now - at < ms);
  return { ...was, homes: Object.fromEntries([...keep(was?.homes, OFF_KEEP), ...ids.map((id) => [id, now + OFF_SLACK])]), purge: Object.fromEntries([...keep(was?.purge, PURGE_FOR), ...tags.map((t) => [t, now])]) };
});
/** The listings a page made from listings read at `from` (ms) may not show. */
export async function heldFromPages(from = 0) {
  const [hidden, off] = await Promise.all([getJSON(HIDDEN_KEY), getJSON(OFF_KEY)]);
  return new Set([...Object.keys(hidden || {}), ...Object.entries(off?.homes || {}).filter(([, until]) => until >= from).map(([id]) => id)]);
}
const PURGE_AT_ONCE = 40;
/**
 * Has Netlify clear the copies that are still waiting for it, the newest first and in small groups, so one long list that
 * isn't answered in time doesn't hold up all of it. How many tags; 0 = none waiting, or too soon to ask again; -1 = it
 * didn't take them (they stay noted). After the third refusal in a row it waits 4, 8 ... up to 60 minutes, unless something new was noted:
 * asking every minute, and waiting 4 seconds for nothing, cost about 17 credits a day (Dec 25, 2026).
 */
export async function clearPages() {
  const noted = await getJSON(OFF_KEY), started = Date.now(), last = noted?.purgeTry;
  const due = Object.entries(noted?.purge || {}).filter(([, at]) => started - at < PURGE_FOR).sort((a, b) => b[1] - a[1]);
  if (!due.length) return 0;
  if (last && due[0][1] < last.at && last.fails > 2 && started - last.at < Math.min(60, 2 ** (last.fails - 1)) * 60e3) return 0;
  const done = [];
  let ok = true;
  for (let i = 0; ok && i < due.length && (i === 0 || Date.now() - started < 4000); i += PURGE_AT_ONCE) {
    const some = due.slice(i, i + PURGE_AT_ONCE);
    ok = (await purgePages(some.map(([t]) => t))) === true; // (also false when it can't be asked: its token is missing)
    if (ok) done.push(...some);
  }
  await updateJSON(OFF_KEY, (was) => { // (one noted again meanwhile stays)
    const { purgeTry, ...rest } = was || {}, purge = { ...was?.purge };
    for (const [t, at] of done) if (purge[t] === at) delete purge[t];
    return { ...rest, purge, ...(ok ? {} : { purgeTry: { at: started, fails: (purgeTry?.fails || 0) + 1, why: refused || "no token" } }) };
  });
  return ok ? done.length : -1;
}
/** For the public status: how many saved copies still wait to be cleared, and why Netlify didn't take them. Counts only. */
export async function clearing() {
  const o = await getJSON(OFF_KEY).catch(() => null), n = Object.values(o?.purge || {}).filter((at) => Date.now() - at < PURGE_FOR).length;
  return n || o?.purgeTry ? { waiting: n, ...(o?.purgeTry ? { refused: o.purgeTry.why, tries: o.purgeTry.fails, lastTry: new Date(o.purgeTry.at).toISOString() } : {}) } : null;
}

/**
 * A seller stopped showing an address, or a listing left the site. The one place for it, used by the sync and by the listing
 * page when it hears of it first (detail.mjs), and always BEFORE the listings are saved, so nothing public can go on
 * showing it: the reviews of the home, pages made earlier, and Netlify's copies of them. Throws when it can't be saved.
 *   hidden: { [listing id]: home key }   off: [listing ids] that pages leave out   pages: [[listing id, city]] to clear
 */
export async function restrict({ hidden = {}, off = [], pages = [] }) {
  const ids = Object.keys(hidden);
  let reviewed = false;
  if (ids.length) {
    await updateJSON(HIDDEN_KEY, (was) => ({ ...was, ...hidden }));
    await updateJSON(HOMES_KEY, (was) => {
      let changed = false;
      for (const e of Object.values(was?.homes || {})) for (const id of ids) if (e.listings[id] && !e.listings[id].hidden) { e.listings[id].hidden = 1; changed = true; }
      reviewed ||= changed;
      return changed ? was : undefined;
    });
  }
  return noteOff([...new Set([...off, ...ids])], [...pages.flatMap(([id, city]) => [homeTag(id), cityTag(city)]), ...(reviewed ? [REVIEWS_TAG] : [])]);
}

/** Part of every sync run: which listings hide their address (`newHidden`: home keys seen in this run). */
export async function saveHidden(index, newHidden = {}) {
  const was = await getJSON(HIDDEN_KEY), now = {};
  // (Noted before Dec 24, 2026: a condo with no unit given had the key of the whole building. It counts as a home of its own.)
  const one = (key, row, id) => { const m = key && row[COL.PropertyType] === "Condo" && !MARKED.test(key) && key.match(/^(.+) (\d{5})$/); return m && unitUnknown("Condo", m[1]) ? marked(key, "listing", id) : key; };
  for (const [id, row] of Object.entries(index)) if (addressHiddenIn(row)) now[id] = newHidden[id] ?? one(was?.[id], row, id) ?? null;
  if (JSON.stringify(was) !== JSON.stringify(now)) await setJSON(HIDDEN_KEY, now);
  return now;
}

/**
 * Part of every sync run that changed something (or when a listing is due to be asked about): brings `reviews/homes` up to
 * date, asking the MLS about listings of reviewed homes that left the site. Returns when it wants to run again (ms), or null.
 */
export async function syncHomes(index, state, { hidden, deadline, ask = fetchStatuses, parcelOf = null } = {}) {
  let reviews = (await getJSON("reviews/all")) || [];
  // Written while the address was hidden, before the home could be told: noted now, on the server only.
  const lost = (r) => !r.home && hidden?.[r.listingId] && !reviewHomeKey(r);
  if (reviews.some(lost)) reviews = await updateJSON("reviews/all", (rows) => { for (const r of rows || []) if (lost(r)) r.home = hidden[r.listingId]; return rows; });
  const was = await getJSON(HOMES_KEY);
  if (!reviews.length && !was) return null;
  const now = Date.now(), ok = loaded(index, state), wanted = new Map();
  for (const r of reviews) { const h = homeOf(r); (wanted.get(h) || wanted.set(h, new Set()).get(h)).add(r.listingId); }
  const found = ok ? scan(index, hidden, wanted) : new Map();
  // The same building, no unit: its parcel number says whether it's this home.
  let looks = 3;
  for (const [h, list] of found) for (const x of list) {
    if (!x.maybe || !parcelOf || was?.homes?.[h]?.not?.includes(x.id)) continue;
    const known = was?.homes?.[h]?.listings?.[x.id];
    if (known && !known.maybe) { delete x.maybe; continue; }
    const mine = (h.match(/ parcel ([a-z0-9]+) \d{5}$/) || [])[1];
    if (known?.tried) x.tried = known.tried;
    if (!mine || now - x.tried < 864e5 || looks < 1 || deadline - Date.now() < 4000) continue; // (held back meanwhile if that seller said no)
    looks--;
    const p = unitParcel(await parcelOf(x.id).catch(() => null));
    if (!p) x.tried = now; else if (p === mine) delete x.maybe; else x.not = true;
  }
  const nots = new Map([...found].map(([h, list]) => [h, list.filter((x) => x.not).map((x) => x.id)]));
  for (const [h, list] of found) found.set(h, list.filter((x) => !x.not));
  // Which ones to ask about: every hour while they are under contract, along with one home that is for sale for certain.
  const draft = refresh(was?.homes, reviews, found, ok, now);
  const due = new Map(); // id -> when it was last asked about
  for (const e of Object.values(draft)) for (const [id, x] of Object.entries(e.listings)) if (x.gone && !(now - x.asked < ASK_EVERY)) due.set(id, x.asked || 0);
  let answers = null, failed = false;
  if (due.size && deadline - Date.now() > 4000) {
    const ids = [...due].sort((a, b) => a[1] - b[1]).slice(0, ASK_AT_ONCE).map(([id]) => id), control = Object.keys(index).at(-1);
    due.clear(); ids.forEach((id) => due.set(id, now));
    try {
      answers = await ask([...ids, ...(control ? [control] : [])], { deadline });
      // A home that is for sale isn't in the answer either: the answer can't be trusted to say what's gone.
      if (!control || !answers.has(control)) for (const id of ids) if (!answers.has(id)) { due.delete(id); failed = true; }
    } catch (e) { console.warn("[reviews] listing status not read:", e.message.slice(0, 120)); failed = true; answers = null; }
  } else if (due.size) failed = true;
  let next = null;
  await updateJSON(HOMES_KEY, (cur) => {
    const homes = refresh(cur?.homes, reviews, found, ok, now);
    for (const [h, ids] of nots) if (ids.length && homes[h]) homes[h].not = [...new Set([...(homes[h].not || []), ...ids])];
    if (answers) settle(homes, due, answers, now);
    for (const [h, e] of Object.entries(cur?.homes || {})) if (!homes[h] && now - (e.at || 0) < KEEP_NEW) homes[h] = e; // its review is being saved right now
    const times = Object.values(homes).flatMap((e) => Object.values(e.listings)).filter((x) => x.gone).map((x) => (x.asked || now - ASK_EVERY) + ASK_EVERY);
    next = times.length ? Math.max(Math.min(...times), now + (failed ? ASK_AGAIN : 0)) : null;
    return JSON.stringify(cur?.homes) === JSON.stringify(homes) ? undefined : { ...cur, homes };
  });
  return next;
}
