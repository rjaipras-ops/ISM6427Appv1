// Lookups for the AI search and chat assistant, so the reasoning model can check the real listings before
// it answers instead of guessing:
//   countDescriptions(phrases): how many active listings' descriptions mention each phrase.
//   countHomes(filters):        about how many homes a set of site filters returns, using the site's own
//                               matching rules (js/filters.js) on the server's copy of the listing index.
// And a safety net that needs no AI at all: a wish the model couldn't turn into a filter is looked up in the
// descriptions, and homes that mention it are shown first ("possible matches").
// Counts only go back to the model; nothing here is logged with what visitors type.

import { getIndex, getState } from "./store.mjs";
import { INDEX_FIELDS, INDEX_FLAGS } from "./index-format.mjs";
import { searchRemarks, searchRemarksAny } from "./remarks.mjs";
import { loadFlood } from "./flood.mjs";
import { defaults, applyFlood, matches, setCities, setPhraseKeys, PHRASE_FILTERS, MOTIVATED_PHRASES } from "../../js/filters.js";
import { BLOCKED } from "../../js/nlsearch.js";
import { addressOf } from "../../js/place.js";
import { openHouseFrom } from "../../js/openhouse.js";
import { savedOpenHouses } from "./openhouses.mjs";

const clean = (s, n) => String(s ?? "").replace(/[^\p{L}\p{N} .,'&/+-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, n);

/* ---------- descriptions ---------- */
/** { total, byPhrase: { phrase: n } } for up to 8 phrases (any one of them counts for the total). */
export async function countDescriptions(phrases) {
  const list = [...new Set((Array.isArray(phrases) ? phrases : [phrases]).map((p) => clean(p, 40).toLowerCase()).filter((p) => p.length >= 3))].slice(0, 8);
  if (!list.length) return { total: 0, byPhrase: {} };
  const byPhrase = {};
  for (const p of list) byPhrase[p] = (await searchRemarksAny([p])).keys.length;
  return { total: (await searchRemarksAny(list)).keys.length, byPhrase };
}

/* ---------- homes ---------- */
// The index rows as listing objects (what the browser builds in js/store.js), kept while the feed version is the same.
let memo = { version: null, listings: null };
async function allListings() {
  const st = await getState();
  if (memo.listings && memo.version === st.version) return memo.listings;
  const [index, openHomes] = await Promise.all([getIndex(), savedOpenHouses()]);
  const paths = INDEX_FIELDS.map((f) => f.split("."));
  const flagPaths = INDEX_FLAGS.map((f) => f.split("."));
  const fc = INDEX_FIELDS.length;
  const out = [];
  for (const row of Object.values(index)) {
    const l = { demo: {} };
    for (let i = 0; i < paths.length; i++) { const [a, b] = paths[i]; if (b) l.demo[b] = row[i]; else l[a] = row[i]; }
    const bits = row[fc];
    for (let i = 0; i < flagPaths.length; i++) { const [a, b] = flagPaths[i]; const v = Boolean(bits & (1 << i)); if (b) l.demo[b] = v; else l[a] = v; }
    // Same clean-up as the browser: no price or a rental entered as a sale isn't shown.
    if (!(l.ListPrice > 0) || l.ListPrice < (l.PropertyType === "Land" ? 5000 : 10000)) continue;
    l.UnparsedAddress = addressOf(l);
    l.demo.OpenHouse = openHomes[l.ListingId] ? openHouseFrom(openHomes[l.ListingId], l.County) : null;
    if (l.PropertyType === "Land") { l.BedroomsTotal = null; l.BathroomsTotalInteger = null; }
    else {
      if (l.PropertyType === "Multi-Family" && !l.BedroomsTotal) l.BedroomsTotal = null;
      if (!l.BathroomsTotalInteger) l.BathroomsTotalInteger = null;
    }
    l.PricePerSqFt = l.LivingArea ? Math.round(l.ListPrice / l.LivingArea) : 0;
    out.push(l);
  }
  memo = { version: st.version, listings: out };
  return out;
}

// Filters that need data the server doesn't load here (school zones, flood zones, parks, commute areas,
// reviews, area prices): left out of the count, and the model is told so.
const NOT_COUNTED = ["schoolGrade", "commuteQ", "noFloodZone", "parkMax", "awayBusy", "belowArea", "hideOverpriced", "reviewedOnly", "minRating"];
const ALSO_DROP = ["schoolLevel", "commuteMin", "commuteMode", "softQ", "softLabel", "sort", "bounds"];

/** About how many homes a sanitized filter patch returns: { count, notCounted: [filter names] }. */
export async function countHomes(patch) {
  const f = { ...defaults(), ...(patch || {}) };
  const notCounted = NOT_COUNTED.filter((k) => patch?.[k] != null && patch[k] !== false && patch[k] !== "");
  for (const k of [...NOT_COUNTED, ...ALSO_DROP]) f[k] = defaults()[k];
  // Description-based filters: the same phrase lists the site uses.
  for (const [name, set] of Object.entries(PHRASE_FILTERS)) {
    if (!f[name]) continue;
    const { keys } = await searchRemarksAny(set.yes, set.no);
    setPhraseKeys(name, new Set(keys));
  }
  const kwKeys = f.keyword ? new Set((await searchRemarks(f.keyword)).keys) : null;
  const mk = f.motivated ? new Set((await searchRemarksAny(MOTIVATED_PHRASES)).keys) : null;
  let count = 0;
  const all = await allListings();
  if (f.payMax != null) applyFlood(all, (await loadFlood()).zones);
  setCities(all);
  for (const l of all) if (matches(l, f, null, kwKeys, mk)) count++;
  return { count, notCounted };
}

/* ---------- safety net ---------- */
const NEGATIVE = /^(no|not|non|without|avoid|exclude|never|nothing)\b/i;
/** The wish as a phrase a description could contain: "homes with a summer kitchen" -> "summer kitchen". */
export function wishPhrase(w) {
  let p = clean(w, 60).toLowerCase();
  for (let i = 0; i < 3; i++) p = p.replace(/^(homes?|houses?|properties|property|a|an|the|with|has|having|that has|i want|looking for)\s+/, "");
  return p;
}
/**
 * A wish the AI couldn't turn into a filter, and gave no description phrases for: if listing descriptions
 * mention it, those homes are shown first (patch.softQ), like the AI's own phrases. Nothing is hidden.
 * Returns the result unchanged when there's nothing to add. Never for "no X" wishes, people or safety, or beaches.
 */
export async function descriptionSafetyNet(result) {
  if (!result || result.patch?.softQ) return result;
  for (const w of (result.unsupported || []).slice(0, 2)) {
    const p = wishPhrase(w);
    if (p.length < 3 || NEGATIVE.test(p) || /\bbeach/.test(p) || BLOCKED.test(` ${p} `)) continue;
    const n = (await searchRemarksAny([p])).keys.length;
    if (n > 0) return { ...result, patch: { ...result.patch, softQ: p, softLabel: clean(w, 40) }, net: true };
  }
  return result;
}

/**
 * Is the reasoning model worth asking after a first reading ({ patch, unsupported })? Not when everything fit, and not when
 * the one wish left over already has phrases that real descriptions use: those homes are shown first, which is the best
 * answer there is.
 */
export async function needsCloserLook(first) {
  if (!Object.keys(first.patch).length) return true;
  if (!first.unsupported.length) return false;
  if (first.unsupported.length > 1 || !first.patch.softQ) return true;
  return !(await countDescriptions(first.patch.softQ.split("|")).catch(() => ({ total: 0 }))).total;
}

/* ---------- tool definitions for the reasoning model ---------- */
export const SEARCH_TOOLS = [
  {
    name: "count_descriptions",
    description: "How many active South Florida listings' descriptions (written by the listing agent) contain each phrase, and how many contain any of them. Use it to check which wording agents actually use before choosing \"phrases\" or a \"keyword\".",
    parameters: { type: "object", properties: { phrases: { type: "array", items: { type: "string" }, description: "Up to 8 short phrases, e.g. [\"seller financing\", \"owner financing\"]" } }, required: ["phrases"] },
  },
  {
    name: "count_homes",
    description: "About how many homes for sale a set of filters returns, using the site's own filter rules. Use it to check that the filters you plan to return don't leave zero homes. Pass the filters as a JSON object string with the same keys as your answer.",
    parameters: { type: "object", properties: { filters_json: { type: "string", description: "e.g. {\"q\":\"Boca Raton\",\"bedsMin\":3,\"keyword\":\"lift\"}" } }, required: ["filters_json"] },
  },
];

/** Runs one tool call from the model. `sanitize` is the AI search's whitelist, so the model can only count allowed filters. */
export function makeToolRunner(sanitize) {
  return async (name, args) => {
    try {
      if (name === "count_descriptions") return await countDescriptions(args?.phrases);
      if (name === "count_homes") {
        let raw = args?.filters_json ?? args?.filters ?? {};
        if (typeof raw === "string") { try { raw = JSON.parse(raw); } catch { return { error: "filters_json is not valid JSON" }; } }
        const { patch } = sanitize(raw);
        return { ...(await countHomes(patch)), filters: patch };
      }
      return { error: `unknown tool ${name}` };
    } catch (e) {
      return { error: "lookup failed" };
    }
  };
}
