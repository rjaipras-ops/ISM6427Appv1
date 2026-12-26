// What changed on saved homes and saved searches since they were saved: worked out here, in the visitor's own browser, from
// the listings the page already has. Loaded once all homes are here and something is saved (js/app.js savedNews).
// What it remembers (js/store.js getSeen), per account on this device:
//   homes:    { <ListingId>: [price when first seen saved, that day, price last shown on the Saved page] }
//   searches: { <query>: when the newest home on the page then was entered, the last time the search was opened }
import { matches, fromQuery, defaults, PHRASE_FILTERS } from "./filters.js";

// Filters that need more than the listings (files of their own, a server search, reviews): no count for those searches.
const NEEDS_MORE = ["keyword", "commuteQ", "motivated", "soldFrom", "soldTo", "noFloodZone", "parkMax", "awayBusy", "schoolGrade", "reviewedOnly", "minRating", ...Object.keys(PHRASE_FILTERS)];
export const countable = (qs) => { const f = fromQuery(qs), d = defaults(); return NEEDS_MORE.every((k) => f[k] === d[k]); };
/** When a listing was entered in the MLS (its ID starts with that time, UTC), in ms; 0 when the ID says nothing. */
export function enteredAt(id) {
  const m = /^(20\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)\d{12}$/.exec(id || "");
  return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : 0;
}
/** The newest home on the page: what's entered after it is new. (Not a clock: the page is some minutes behind the MLS.) */
export function newestOf(listings) { let id = ""; for (const l of listings) if (l.ListingId > id && enteredAt(l.ListingId)) id = l.ListingId; return enteredAt(id); }

/**
 * @returns {{ seen, homes: Map, searches: Map, drops: number, newHomes: number, fresh: number }} seen: what to remember now. homes: id -> { from, to, since }
 * for each saved home whose price changed. searches: query -> homes listed since it was last opened. fresh: how many price
 * drops haven't been shown yet, plus searches with new homes.
 */
export function savedNews(seen, { saved, searches, byId, listings, day }) {
  const next = { homes: {}, searches: {} }, homes = new Map(), found = new Map();
  let drops = 0;
  const newIds = new Set(); // a new listing can match several saved searches
  const newest = searches.length ? newestOf(listings) : 0;
  for (const id of saved) {
    const was = seen.homes?.[id], now = byId.get(id)?.ListPrice;
    if (!(now > 0)) { if (was) next.homes[id] = was; continue; } // off the market, for now or for good
    const [from, since, shown] = next.homes[id] = was || [now, day, now];
    if (now !== from) { homes.set(id, { from, to: now, since }); if (now < shown) drops++; } // (back at the first price: nothing to tell)
  }
  for (const qs of searches) {
    const since = next.searches[qs] = seen.searches?.[qs] || newest;
    if (!countable(qs)) continue;
    const f = fromQuery(qs);
    let n = 0;
    for (const l of listings) if (enteredAt(l.ListingId) > since && matches(l, f)) {
      n++;
      newIds.add(l.ListingId);
    }
    if (n) found.set(qs, n);
  }
  return { seen: next, homes, searches: found, drops, newHomes: newIds.size, fresh: drops + found.size };
}
/** The Saved page was opened: these prices have been shown. */
export const pricesShown = (seen, byId) => ({ ...seen, homes: Object.fromEntries(Object.entries(seen.homes || {}).map(([id, [from, since, shown]]) => [id, [from, since, byId.get(id)?.ListPrice || shown]])) });
/** A saved search was opened. */
export const searchOpened = (seen, qs, listings) => ({ ...seen, searches: { ...seen.searches, [qs]: newestOf(listings) } });
