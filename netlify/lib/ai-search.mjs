// AI search: turns a typed request ("big yard for dogs near the beach under 600k, no HOA") into
// the site's filters with Google's Gemini API. The model only translates the sentence; results
// still come from the MLS index. Everything it returns is checked against a whitelist here.
//
// Environment (Netlify):
//   GEMINI_API_KEY   required. Without it the endpoint answers 503 and the site uses its
//                    built-in phrase search (js/nlsearch.js) on its own.
//   GEMINI_MODEL     optional model override.
//   AI_SEARCH_DAILY_LIMIT / AI_SEARCH_PER_VISITOR  optional caps (defaults below).

import { createHash } from "node:crypto";
import { getJSON, updateJSON, flDay } from "./store.mjs";
import { takePlace } from "./limits.mjs";
import { tally, geminiTokens, isResting, rest } from "./ai-usage.mjs";
import { BLOCKED, signsToWords, parseSearch, supportedRequest } from "../../js/nlsearch.js";
import { OPT_KEYS } from "../../js/filters.js";
import { reasonWithTools, SECOND_LOOK, LOOKUPS } from "./reasoner.mjs";
import { SEARCH_TOOLS, makeToolRunner, descriptionSafetyNet, needsCloserLook } from "./search-tools.mjs";

const MODELS = () => [process.env.GEMINI_MODEL, "gemini-2.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash-lite"].filter(Boolean);
const DAILY_LIMIT = () => Number(process.env.AI_SEARCH_DAILY_LIMIT) || 800;
const PER_VISITOR = () => Number(process.env.AI_SEARCH_PER_VISITOR) || 30; // per day

const HOME_TYPES = ["Single Family", "Condo", "Townhouse", "Multi-Family", "Mobile/Manufactured", "Land"];
const BOOLS = ["includeUnknown", "belowArea", "motivated", "hideOverpriced", "reviewedOnly", "openHouse", "priceReduced", "newConstruction", "foreclosure", "virtualTour", "hideSenior",
  "pool", "waterfront", "view", "fireplace", "centralAir", "basement", "gated", "solar", "ev",
  "impactWindows", "boatDock", "oceanAccess", "golf", "noFloodZone", "cbs", "str",
  "seniorOnly", "shortSale", "noPool", "petsOk", "rentalsOk", "assumable", "awayBusy", "auction", "hideAuction", "corner"];
const VIEW_KINDS = ["ocean", "water", "golf", "city"];
const COMMUTE_MODES = ["drive", "bike", "walk"];
const NUMS = { priceMin: [1000, 5e8], priceMax: [1000, 5e8], payMax: [200, 5e5], bedsMin: [1, 10], bathsMin: [1, 10],
  sqftMin: [100, 1e5], sqftMax: [100, 1e5], lotMin: [100, 5e7], lotMax: [100, 5e7], yearMin: [1850, 2100], yearMax: [1850, 2100],
  hoaMin: [0, 1e5], hoaMax: [0, 1e5], garageMin: [1, 10], floorMin: [1, 100], floorMax: [1, 100], domMax: [1, 365], cutMin: [1, 80], parkMax: [100, 5000],
  soldFrom: [1900, 2100], soldTo: [1900, 2100], photosMin: [1, 100], payDown: [0, 100] };
const YEAR = new Date().getFullYear();
const SORTS = ["relevant", "newest", "cutPct", "priceAsc", "priceDesc", "ppsf", "sqft", "lot", "rating", "reviews"];

export const aiSearchEnabled = () => Boolean(process.env.GEMINI_API_KEY);

const INSTRUCTIONS = `You convert a home buyer's search request into filters for a South Florida real estate site. Reply with ONE JSON object and nothing else.

Allowed keys (omit any that the request doesn't mention; never guess):
- "q": the city, ZIP code or neighborhood the buyer named, spelled the usual way ("Port St. Lucie", "Fort Lauderdale", "West Palm Beach"). Not a county. "Port St. Lucie" is a city, not St. Lucie County. "The Acreage" is a community in Palm Beach County.
- "counties": array of county names without the word County, e.g. ["Broward"], ["Miami-Dade"], ["Palm Beach"].
- "types": array from ${JSON.stringify(HOME_TYPES)}. "house" means Single Family; "land", "lot for sale", "vacant lot" or "build my own home" means Land; "duplex", "investment property" or "income property" means Multi-Family. Omit if the buyer just says "home", "property" or "listing", or only asks for acreage (that is a lot size, not a type).
- "priceMin", "priceMax": dollars (numbers). "under 500k" -> priceMax 500000.
- "payMax": maximum total monthly payment in dollars.
- "bedsMin", "bathsMin": minimum counts (whole numbers). The MLS counts a half bath as one, so "2.5 baths" is bathsMin 3.
- "sqftMin", "sqftMax": living area in square feet.
- "lotMin", "lotMax": lot size in square feet (1 acre = 43560). "big yard" -> lotMin 10890 (a quarter acre). "acreage", "on acreage" or "some land" -> lotMin 43560 (1 acre) unless a size is given; "5 acres" -> lotMin 217800.
- "yearMin", "yearMax": year built.
- "hoaMin", "hoaMax": inclusive monthly HOA fee limits in whole dollars. "HOA over $300" -> hoaMin 301. "at least $300 HOA" -> hoaMin 300. "no HOA" -> 0. "low HOA" -> 300.
- "no condo": use all allowed types except Condo, or just the types explicitly requested. "assumable loans" -> assumable true (description only). "basement" uses descriptions. These are supported filters.
- "garageMin": minimum garage spaces.
- "stories": "single" or "multi".
- "floorPos": "ground" ("ground floor", "first floor unit", "bottom floor", "planta baja") or "top" ("top floor", "no units above", "nobody upstairs", "no neighbors above"). Condos by their unit floor; townhouses and villas count as no units above. "First floor master/bedroom" is a room, not a ground-floor unit: don't set floorPos for it.
- "floorMin", "floorMax": condo unit floor numbers, only when the buyer gives a number ("10th floor or higher" -> floorMin 10; "below the 5th floor" -> floorMax 4).
- "domMax": listed within this many days (1, 7, 14 or 30; another number of days if the buyer gives one).
- "soldFrom", "soldTo", "soldMode": the home's LAST recorded sale (county records), as years (this year is ${YEAR}). soldMode "only" (the default: show only homes last sold in that range) or "hide" (leave out homes last sold in that range). "sold in 2022" or "bought in 2022" -> soldFrom 2022, soldTo 2022; "last sold between 2010 and 2015" -> 2010, 2015; "sold since 2020" -> soldFrom 2020; "last sold before 2015" -> soldTo 2014; "owned for 10+ years" or "same owner for 10 years" -> soldTo ${YEAR - 10}; "not sold in the last 2 years", "no recent flips", "don't show homes bought in the last 2 years" -> soldFrom ${YEAR - 1}, soldMode "hide"; "not bought in 2020-2021" -> 2020, 2021, "hide". Not for "year built" (that's yearMin/yearMax) and not for the listing date (domMax).
- "minRating": minimum average tour review rating: 3, 4 or 4.5 ("4+ star reviews", "rated 4.5 stars").
- "photosMin": minimum number of listing photos.
- "payDown": down payment in percent for the monthly payment ("with 10% down" -> 10). "payRate": interest rate in percent ("at a 6% rate" -> 6).
- Listing status is not a filter: every home here is active (for sale, not under contract or pending). Ignore words such as "active only", "no contingent" or "pending".
- true/false features, set to true only when the buyer asks for them: ${BOOLS.join(", ")}.
  Seller signals: cutMin = minimum price cut from the original list price, in percent ("price dropped 10%" -> 10; "biggest price drops" -> cutMin 1 and sort "cutPct"); belowArea = price per sq ft at least 10% below similar homes in the ZIP ("below market", "good deal", "underpriced"); motivated = description has motivated-seller wording ("motivated seller", "bring offers", "must sell"); hideOverpriced = hide homes well above the area that have sat 60+ days without a cut ("no overpriced", "realistic sellers", "sellers who actually want to sell").
  Meanings: hideSenior = exclude 55+ communities; seniorOnly = only 55+ communities ("55+ community", "senior/retirement community"), set only when the buyer asks for an age-restricted community, never because of the buyer's own age ("I'm 60", "I'm retired"); noFloodZone = not in a high-risk FEMA flood zone ("not in a flood zone", "outside the flood zone"); cbs = concrete block construction; str = short-term/vacation rentals allowed (Airbnb, VRBO); rentalsOk = the description says rentals/leasing are allowed ("can I rent it out", "investor", "rent right away"); assumable = the description says the seller's mortgage is assumable ("assumable loan", "assumable FHA/VA", "take over the seller's low rate", "hipoteca asumible"); petsOk = the description says pets are allowed ("pet friendly", "allows dogs", "acepta mascotas"); service, assistance or emotional support animals are not pets: never set petsOk for them (associations generally must consider them as a reasonable accommodation even with no-pet rules; suggest asking the association); noPool = no private pool; shortSale = short sales; foreclosure = foreclosures/bank owned; auction = only homes sold at auction; hideAuction = leave auctions out ("no auctions"); ev = EV charging; corner = corner or end unit ("corner unit", "end unit"; a "corner lot" is not this, use keyword "corner lot"); view = has some view; reviewedOnly = has tour reviews.
- "optional": array of feature keys the buyer called nice to have rather than required ("would be nice", "nice to have", "ideally", "preferably", "if possible", "bonus", "a plus", "not a must", "not a deal breaker", "opcional", "idealmente", "de preferencia"), only from: ${OPT_KEYS.join(", ")}. Set each of them to true as well. Optional features don't remove homes; homes with more of them are shown first. Every other filter stays required. Omit when every wish is required.
- "viewKind": "ocean" ("ocean view", "oceanfront", "beachfront", "direct ocean"), "water" ("water view", "bay", "Intracoastal", "lake" or "canal view"), "golf" ("golf course view") or "city" ("city", "skyline view"). Use view: true only for "a view" of no stated kind.
- "commuteQ", "commuteMin", "commuteMode": homes within a travel time of a place. commuteQ is the place as the buyer said it ("Downtown Miami", "Jackson Memorial Hospital", "Boca Raton"), commuteMin minutes (10 to 60; "half an hour" = 30; "close to work" with no time = 20), commuteMode "drive" (default), "bike" or "walk". Use this, not "q", when the buyer gives a travel time or says near their job, office or school.
- "schoolGrade": "A" or "B". Homes whose location is zoned (by the school district's attendance zones) for public schools with this Florida school grade or better ("B" = A or B). "A school", "A-rated school", "next to/near/zoned for an A school", "top-rated schools" -> "A"; "good schools" or "B or better" -> "B". Only for Miami-Dade, Broward and Palm Beach.
- "parkMax": homes whose nearest named public park is within this many meters (straight line): 400 (a quarter mile, "across from a park", "next to a park", "walk to a park"), 800 (half a mile, the default for "near a park", "close to a park"), 1600 (a mile). Only for Miami-Dade, Broward and Palm Beach.
- "awayBusy": true for "quiet street", "not on a busy road", "away from traffic", "no traffic noise", "away from main roads" (no road with 10,000+ cars a day within about 500 ft, from Florida DOT traffic counts). It is about traffic only, never about the people who live nearby. Only for Miami-Dade, Broward and Palm Beach.
- "schoolLevel": which zoned school the grade applies to: "elementary" (the default when the buyer doesn't say), "middle", "high", or "all" (every level: "all A schools", "A schools all the way through").
- "sort": one of ${JSON.stringify(SORTS)} (priceAsc = cheapest first, sqft = largest first, cutPct = biggest price cut first).
- "keyword": ONE or TWO words to look for in listing descriptions, for the single most important wish that no filter covers. Every word must appear in the description, so choose the plainest distinctive word a listing agent would write: "fenced" (not "fenced yard"), "renovated" or "updated" (not "updated kitchen"), "in-law", "corner lot". Use only one wish here; put any other such wishes in "unsupported".
- "unsupported": array of the parts of the request you could not turn into a filter or keyword, each as {"wish": "short phrase in English", "needs": "what data or filter would make it searchable, in a few words"} (e.g. {"wish": "near the beach", "needs": "distance from each home to the nearest beach"}, {"wish": "no special assessment", "needs": "assessment status from the association"}, {"wish": "seller financing", "needs": "financing terms in the listing data"}). Never list parts covered by "declined".
- "phrases": listing descriptions are written by the seller's agent and mention far more than the filters cover: features, upgrades and their year ("new roof", "impact windows 2023"), condition ("turnkey", "needs TLC", "fixer upper"), outdoor space ("summer kitchen", "boat lift"), and sale or financing terms ("seller financing", "owner will hold", "rent to own", "lease option", "1031 exchange", "tenant occupied"). For any wish in "unsupported" that such a description could mention (anything except "no X" wishes, people or safety, and places outside the home), give up to 6 short phrases a listing agent would actually write, e.g. "home office" -> ["home office", "office", "den", "bonus room"]; "generator" -> ["generator", "whole house generator"]; "seller financing" -> ["seller financing", "owner financing", "owner will finance", "owner will hold", "seller will finance"]. The site shows homes whose description has any of them first, marked as possible matches. Never "beach".
- "phrasesFor": a 1 to 3 word label for those phrases ("home office"). Omit both when there are none.
- "declined": true if any part of the request is about who lives in an area or about safety (race, ethnicity, religion, nationality, sex, family status, disability, age of neighbors, crime, "safe"). Never create a filter or keyword for those parts; still fill in the rest.

Rules: set only what the buyer asked for. Never add a home type, county, price, size or any other filter they didn't ask for: a feature doesn't imply a home type ("boat lift", "in-law suite", "pool" or "garage" can be in a condo, townhouse or house). The site can exclude only what has its own filter (noPool, hideSenior, hideAuction, hoaMax 0, noFloodZone, awayBusy); any other "no X" or "without X" goes in "unsupported" and must never become a keyword (a keyword finds listings that DO mention it). Never use "beach" as a keyword: many city names contain "Beach". Never use "pets" as a keyword: use petsOk. If you created a filter or keyword for a wish, do NOT also list that wish in "unsupported". Only set lotMin when the buyer gives a size or clearly asks for a large lot. Do not invent locations. Numbers must be plain numbers.`;

// The filter part of the instructions, shared with the chat assistant (lib/assistant.mjs).
export const FILTER_GUIDE = INSTRUCTIONS.slice(INSTRUCTIONS.indexOf("Allowed keys"));

const clean = (s, n) => String(s ?? "").replace(/[^\p{L}\p{N} .,'&/+-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, n);

// A model can put a supported wish into unsupported even after applying the filter.
export function checkedWishes(result) {
  const open = w => {
    const key = supportedRequest(w);
    if (!key) return true;
    if (key === "types") return !result.patch.types?.length || result.patch.types.includes("Condo");
    if (key === "hoaMin") return result.patch.hoaMin !== parseSearch(w).patch.hoaMin;
    return result.patch[key] !== true;
  };
  return { ...result, ideas: (result.ideas || []).filter(x => open(x.w)), unsupported: result.unsupported.filter(open) };
}

/** Keeps only known filters with sane values. Never trust the model's output directly. */
export function sanitize(raw) {
  const patch = {};
  if (!raw || typeof raw !== "object") return { patch, unsupported: [], declined: false };
  for (const [k, [lo, hi]] of Object.entries(NUMS)) {
    const v = Number(raw[k]);
    if (raw[k] != null && raw[k] !== "" && Number.isFinite(v) && v >= lo && v <= hi) patch[k] = Math.round(v);
  }
  for (const k of BOOLS) if (raw[k] === true) patch[k] = true;
  if (Array.isArray(raw.types)) { const t = raw.types.filter((x) => HOME_TYPES.includes(x)); if (t.length) patch.types = [...new Set(t)]; }
  if (Array.isArray(raw.counties)) { const c = raw.counties.map((x) => clean(x, 30).replace(/ county$/i, "")).filter(Boolean).slice(0, 5); if (c.length) patch.counties = c; }
  if (raw.stories === "single" || raw.stories === "multi") patch.stories = raw.stories;
  if ((patch.soldFrom || patch.soldTo) && raw.soldMode === "hide") patch.soldMode = "hide";
  if (patch.soldFrom && patch.soldTo && patch.soldFrom > patch.soldTo) [patch.soldFrom, patch.soldTo] = [patch.soldTo, patch.soldFrom];
  const r = Number(raw.minRating);
  if (raw.minRating != null && raw.minRating !== "" && r >= 3) patch.minRating = r >= 4.5 ? 4.5 : r >= 4 ? 4 : 3;
  const rate = Number(raw.payRate);
  if (raw.payRate != null && raw.payRate !== "" && rate > 0 && rate < 20) patch.payRate = Math.round(rate * 1000) / 1000;
  if (raw.floorPos === "ground" || raw.floorPos === "top") patch.floorPos = raw.floorPos;
  if (patch.floorMin && patch.floorMax && patch.floorMin > patch.floorMax) [patch.floorMin, patch.floorMax] = [patch.floorMax, patch.floorMin];
  if (VIEW_KINDS.includes(raw.viewKind)) patch.viewKind = raw.viewKind;
  const cq = clean(raw.commuteQ, 80);
  if (cq.length >= 3) {
    const m = Number(raw.commuteMin);
    patch.commuteQ = cq;
    // Snap to the commute control's choices (10, 15, 20, 30, 45, 60 minutes).
    patch.commuteMin = Number.isFinite(m) ? [10, 15, 20, 30, 45, 60].reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a)) : 30;
    patch.commuteMode = COMMUTE_MODES.includes(raw.commuteMode) ? raw.commuteMode : "drive";
  }
  if (raw.schoolGrade === "A" || raw.schoolGrade === "B") {
    patch.schoolGrade = raw.schoolGrade;
    if (["middle", "high", "all"].includes(raw.schoolLevel)) patch.schoolLevel = raw.schoolLevel;
  }
  if (SORTS.includes(raw.sort) && raw.sort !== "relevant") patch.sort = raw.sort;
  // "Nice to have" features: Optional (they rank homes, filters.js optScore). Only features that can be Optional.
  // Also reads the site's own form (opt: "boatDock,solar"), so the chat sees the current filters' Optional ones.
  const optIn = Array.isArray(raw.optional) ? raw.optional : typeof raw.opt === "string" ? raw.opt.split(",").filter((k) => raw[k] === true) : null;
  if (optIn) {
    const o = new Set(optIn.filter((k) => OPT_KEYS.includes(k)));
    for (const k of o) patch[k] = true;
    if (o.size) patch.opt = OPT_KEYS.filter((k) => o.has(k)).join(",");
  }
  const q = clean(raw.q, 60); if (q) patch.q = q;
  const kw = clean(raw.keyword, 40).split(" ").slice(0, 2).join(" "); if (kw) patch.keyword = kw;
  if (patch.priceMin && patch.priceMax && patch.priceMin > patch.priceMax) [patch.priceMin, patch.priceMax] = [patch.priceMax, patch.priceMin];
  // Unsupported wishes: plain strings, or { wish, needs } (what data would make them searchable).
  const ideas = [];
  for (const x of Array.isArray(raw.unsupported) ? raw.unsupported.slice(0, 5) : []) {
    const w = clean(typeof x === "object" && x ? x.wish : x, 60), n = clean(typeof x === "object" && x ? x.needs : "", 100);
    if (w && !BLOCKED.test(` ${w.toLowerCase()} `)) ideas.push(n ? { w, n } : { w });
  }
  const unsupported = ideas.map((i) => i.w);
  // "Possible matches": description phrases for positive wishes no filter covers (shown first, not required).
  const phrases = Array.isArray(raw.phrases) ? [...new Set(raw.phrases.map((x) => clean(x, 40).toLowerCase()).filter((x) => x.length >= 3
    && !/\bbeach\b|^(no|not|without) /.test(x) && !BLOCKED.test(` ${x} `)))].slice(0, 6) : [];
  if (phrases.length) { patch.softQ = phrases.join("|"); patch.softLabel = clean(raw.phrasesFor, 40) || phrases[0]; }
  return { patch, unsupported, ideas, declined: raw.declined === true };
}

/**
 * Checks in code, because the instructions alone don't always hold (found by scripts/qa/ai-eval.mjs):
 *  - "55+ communities only" only when the buyer asked for an age-restricted community, never because of their
 *    own age ("I'm 70 and retired"): fair housing.
 *  - A home type only when the request names one; a feature ("summer kitchen", "boat dock") doesn't imply it.
 * `texts`: what the buyer wrote (all their chat messages); `current`: filters already on (the chat assistant
 * keeps them when refining). Returns the patch without what wasn't asked for.
 */
const ASKED_55 = /\b55 ?(\+|plus)|\b(over|55 and over|55 and older|55 y m[aá]s|mayores de) ?55\b|\b(senior|seniors|retirement|age[- ]restricted|active adult|adult)\s+(communit|living|condo|home|housing|development|park)|\bcomunidad(es)? (de |para )?(jubilados|mayores|retirados|55)/i;
const NAMED_TYPE = /\b(house|houses|single[- ]family|sfh|condos?|condominiums?|condominios?|apartments?|apartamentos?|townhou?ses?|townhomes?|town homes?|villas?|duplex|triplex|fourplex|quadplex|multi[- ]?family|multifamily|income property|investment property|rental property|land|lots?|acres?|acreage|parcel|terreno|mobile|manufactured|trailer|casa|casas)\b/i;
export function guardPatch(patch, texts, current = {}) {
  const said = (Array.isArray(texts) ? texts : [texts]).join(" \n ");
  const out = { ...patch };
  const last = String(Array.isArray(texts) ? texts.at(-1) : texts);
  const parsed = parseSearch(last);
  const local = parsed.blocked ? {} : parsed.patch;
  if (local.hoaMin != null && local.hoaMin <= 100000 && !(local.hoaMax > 100000)) {
    out.hoaMin = local.hoaMin;
    if (local.hoaMax != null) out.hoaMax = local.hoaMax;
    else if (out.hoaMax < local.hoaMin) delete out.hoaMax;
  }
  if (local.hoaMax != null && local.hoaMax <= 100000 && /\bno hoa (?:over|above|more than|greater than|>)/i.test(last)) {
    out.hoaMax = local.hoaMax;
    delete out.hoaMin;
  }
  if (local.assumable) {
    out.assumable = true;
    if (/^assumable(?: loans?| mortgages?)?$/i.test(out.keyword || "")) delete out.keyword;
  }
  if (local.types && /\b(?:no|without|sin|excluding) (?:condos?|condominios?|apartamentos?)\b/i.test(last) && !local.types.includes("Condo")) {
    const keep = Array.isArray(current?.types) ? current.types.filter(t => local.types.includes(t)) : [];
    out.types = keep?.length ? keep : local.types;
  }
  if (out.seniorOnly && !ASKED_55.test(said) && !current?.seniorOnly) delete out.seniorOnly;
  if (out.types && !NAMED_TYPE.test(said) && !(Array.isArray(current?.types) && current.types.length)) delete out.types;
  // "No carpet": a keyword or description phrase for something the buyer wants to avoid would find homes WITH it.
  const negated = (phrase) => String(phrase).toLowerCase().split(/\s+/).filter((w) => w.length >= 3).some((w) =>
    new RegExp(`\\b(no|not|without|non|avoid|hate|exclude|sin|nada de)\\b[\\s-]+(?:\\w+[\\s-]+){0,2}${w.replace(/[^a-z0-9]/g, "")}`, "i").test(said));
  if (out.keyword && negated(out.keyword)) delete out.keyword;
  // "in Miami, FL" is the city itself (js/filters.js placeMatches); "Miami" alone also finds Miami Beach and the rest around it.
  if (/^[a-z .'-]+$/i.test(out.q || "") && new RegExp(`\\b${out.q.replace(/\./g, "\\.")},? +(?:FL|Florida)\\b`, "i").test(said)) out.q += ", FL";
  if (out.softQ) {
    const keep = out.softQ.split("|").filter((p) => !negated(p));
    if (keep.length) out.softQ = keep.join("|"); else { delete out.softQ; delete out.softLabel; }
  }
  return out;
}

export function parseJSON(text) {
  const s = String(text || "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

async function callGemini(text) {
  const body = {
    systemInstruction: { parts: [{ text: INSTRUCTIONS }] },
    contents: [{ role: "user", parts: [{ text: `Search request: ${text}` }] }],
    generationConfig: { temperature: 0, maxOutputTokens: 400, responseMimeType: "application/json" },
  };
  // Any trouble with one model (busy, rate-limited, slow, a cut-off answer): try the next, all within 12 s so
  // the visitor isn't kept waiting (each free model has its own quota). A slow model gets at most 6 s.
  const end = Date.now() + 12000;
  let lastErr = "no model";
  const use = tally("search");
  try { return await tryModels(); } finally { await use.save(); }
  async function tryModels() {
  for (const model of MODELS()) {
    if (isResting(`search:${model}`)) { lastErr = "429"; continue; } // it said when to come back
    const left = end - Date.now();
    if (left < 1500) { lastErr ||= "timeout"; break; }
    use.sent();
    try {
      const res = await fetch(`${process.env.GEMINI_API_BASE || "https://generativelanguage.googleapis.com"}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(Math.min(6000, left)),
      });
      if (!res.ok) { lastErr = String(res.status); use.refused(res.status); if (res.status === 429) await rest(`search:${model}`, res); continue; }
      const data = await res.json();
      use.ok(model, ...geminiTokens(data));
      const out = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
      const parsed = parseJSON(out);
      if (!parsed) { lastErr = "no JSON"; continue; }
      return { parsed, model };
    } catch (e) { lastErr = e.name === "TimeoutError" ? "timeout" : "network"; use.refused(0); }
  }
  throw Object.assign(new Error(`No usable Gemini model (${lastErr})`), { code: lastErr });
  }
}

/* ---------- requests already read ---------- */
// The same everyday request gets the same reading, so it's kept for two weeks and not asked again: the filters only, never
// results (those always come from today's listings). Kept under a fingerprint of the words, not the words. Anything that
// could be about the person (an address, a phone number, their family or work, a place they travel to) isn't kept.
const KNOWN = "ai-search/known", KNOWN_MAX = 300, KNOWN_MS = 14 * 864e5;
const PERSONAL = /@|\d{3}[\s.-]?\d{3}[\s.-]?\d{4}|\b(?:i m|im|i am|we are|my|our|mi|mis|wife|husband|partner|kids?|child(?:ren)?|son|daughter|mom|dad|mother|father|parents?|work|job|office at|school at|church|esposa|esposo|hij[ao]s?|trabajo)\b|\b\d{1,6} (?:[nsew]{1,2} )?(?:\w+ ){1,3}(?:st|street|ave|avenue|rd|road|dr|drive|ln|lane|ct|court|blvd|way|ter|terrace|pl|place|cir|circle|trl|trail)\b/i;
const reading = createHash("sha256").update(INSTRUCTIONS).digest("hex").slice(0, 10); // new instructions, new readings
const plainText = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}$.,+%/ -]/gu, " ").replace(/^\s*(?:please|show me|find me|find|i want|i need|looking for|search for)\s+/, "").replace(/[\s.,]+$/, "").replace(/\s+/g, " ").trim();
export const canRemember = (t) => t.split(" ").length <= 14 && !PERSONAL.test(t.replace(/['’]/g, " "));
const print = (t) => createHash("sha256").update(`${reading}|${plainText(t)}`).digest("hex").slice(0, 20);
let memo = { at: 0, items: {} };
async function known(t) {
  if (!canRemember(t)) return null;
  if (Date.now() - memo.at > 5 * 60e3) { const d = await getJSON(KNOWN).catch(() => null); memo = { at: Date.now(), items: d?.items || {} }; }
  const x = memo.items[print(t)];
  return x && Date.now() - x.at < KNOWN_MS ? x.out : null;
}
async function remember(t, { patch, unsupported, ideas, declined, second }) {
  if (declined || !canRemember(t) || !Object.keys(patch).length || patch.commuteQ) return;
  const x = { at: Date.now(), out: { patch, unsupported, ideas, declined: false, second: !!second } };
  memo.items[print(t)] = x;
  await updateJSON(KNOWN, (d) => ({ items: Object.fromEntries(Object.entries({ ...d?.items, [print(t)]: x })
    .filter(([, v]) => Date.now() - v.at < KNOWN_MS).sort((a, b) => b[1].at - a[1].at).slice(0, KNOWN_MAX)) })).catch(() => {});
}

/** How the first reading went today (Admin): counts and the last error. Codes only, never the request text. */
async function noteResult(ok, code = null) {
  await updateJSON(`ai-search/results-${flDay()}`, (now) => {
    const r = now || { ok: 0, failed: 0 };
    if (ok) r.ok += 1; else { r.failed += 1; r.lastError = { at: new Date().toISOString(), code }; }
    return r;
  }).catch(() => {});
}
export async function aiSearchStatus() {
  const r = (await getJSON(`ai-search/results-${flDay()}`).catch(() => null)) || { ok: 0, failed: 0 };
  const y = (await getJSON(`ai-search/results-${flDay(-1)}`).catch(() => null)) || { ok: 0, failed: 0 };
  const used = (await getJSON(`ai-search/usage-${flDay()}`).catch(() => null))?.total || 0;
  return { enabled: aiSearchEnabled(), used, dailyLimit: DAILY_LIMIT(), ...r, yesterday: { ok: y.ok || 0, failed: y.failed || 0 } };
}

/** Daily caps so the feature can't run up a bill: one total, one per visitor. */
const underLimit = (visitor) => takePlace(`ai-search/usage-${flDay()}`, { total: DAILY_LIMIT(), each: PER_VISITOR(), visitor });

/** @returns {{ok:true, patch, unsupported, declined} | {ok:false, reason, status}} */
export async function aiSearch(text, visitor) {
  if (!aiSearchEnabled()) return { ok: false, reason: "off", status: 503 };
  const t = clean(signsToWords(text), 300); // (clean drops < and >: "> $500k" and "< $500k" would be the same request)
  if (t.length < 3) return { ok: false, reason: "empty", status: 400 };
  const have = await known(t);
  if (have) return { ok: true, ...have, known: true };
  if (!(await underLimit(visitor))) return { ok: false, reason: "limit", status: 429 };
  try {
    const { parsed } = await callGemini(t).then(async (r) => { await noteResult(true); return r; }, async (e) => { await noteResult(false, e.code || "error"); throw e; });
    const first = sanitize(parsed);
    let out = first, whole = true;
    // Part of the request didn't fit a filter: a reasoning model takes a second, slower look, and can look up
    // the real listings (how many descriptions mention a phrase, how many homes a set of filters returns).
    if (await needsCloserLook(first)) {
      const text2 = await reasonWithTools(`${INSTRUCTIONS}${SECOND_LOOK}${LOOKUPS}\nFirst reading: ${JSON.stringify(parsed).slice(0, 1500)}`,
        [{ role: "user", content: `Search request: ${t}` }], { tools: SEARCH_TOOLS, run: makeToolRunner(sanitize), timeoutMs: 22000 });
      const second = text2 && parseJSON(text2);
      whole = Boolean(second);
      if (second) {
        const s = sanitize(second);
        if (Object.keys(s.patch).length >= Object.keys(first.patch).length) out = { ...s, second: true };
      }
    }
    out = checkedWishes({ ...out, patch: guardPatch(out.patch, t) });
    // Still a wish no filter or phrase covers: if listing descriptions mention it, show those homes first.
    out = await descriptionSafetyNet(out).catch(() => out);
    if (whole) await remember(t, out); // (without its second look, another day may do better)
    return { ok: true, ...out };
  } catch (e) {
    console.error("ai-search:", e.message);
    return { ok: false, reason: "error", status: 502 };
  }
}
