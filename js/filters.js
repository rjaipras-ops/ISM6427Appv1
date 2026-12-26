// Search filter model (Realtor.com-style), matching, sorting and URL sync.
import { listedWithin } from "./listing-age.js";
import { monthlyCost, hoaUnknown } from "./payment.js";
import { openThisWeek } from "./openhouse.js";

export const PRICE_STEPS = [0, 100e3, 150e3, 200e3, 250e3, 300e3, 350e3, 400e3, 450e3, 500e3, 600e3, 700e3, 800e3, 900e3, 1e6, 1.25e6, 1.5e6, 2e6, 3e6, 5e6, 10e6];
export const SQFT_STEPS = [0, 750, 1000, 1250, 1500, 1750, 2000, 2500, 3000, 3500, 4000, 5000, 7500];
export const LOT_STEPS = [0, 2000, 4500, 6500, 8000, 10890, 21780, 43560, 87120];
export const LOT_LABELS = { 2000: "2,000 sqft", 4500: "4,500 sqft", 6500: "6,500 sqft", 8000: "8,000 sqft", 10890: "¼ acre", 21780: "½ acre", 43560: "1 acre", 87120: "2 acres" };

// Counties come from the listings themselves (see buildCountyFilters in js/app.js).
export const COUNTIES = [];
export const HOME_TYPES = ["Single Family", "Condo", "Townhouse", "Multi-Family", "Mobile/Manufactured", "Land"];

export const SEGMENTS = {
  bedsMin: [["", "Any"], ["1", "1+"], ["2", "2+"], ["3", "3+"], ["4", "4+"], ["5", "5+"]],
  bathsMin: [["", "Any"], ["1", "1+"], ["2", "2+"], ["3", "3+"], ["4", "4+"]],
  domMax: [["", "Any"], ["1", "New (24h)"], ["7", "7 days"], ["14", "14 days"], ["30", "30 days"]],
  stories: [["", "Any"], ["single", "Single story"], ["multi", "Multi-story"]],
  floorPos: [["", "Any"], ["ground", "Ground floor"], ["top", "No units above"]],
  soldMode: [["", "Sold in"], ["hide", "Not sold in"]],
  garageMin: [["", "Any"], ["1", "1+"], ["2", "2+"], ["3", "3+"]],
  photosMin: [["", "Any"], ["5", "5+"], ["10", "10+"], ["20", "20+"], ["30", "30+"]],
  cutMin: [["", "Any"], ["5", "5%+"], ["10", "10%+"], ["15", "15%+"], ["20", "20%+"]],
  parkMax: [["", "Any"], ["400", "¼ mi"], ["800", "½ mi"], ["1600", "1 mi"]],
};
// Parks and busy roads (/api/places, worked out daily from OpenStreetMap and Florida DOT traffic counts).
export const PARK_LABELS = { 400: "¼ mi", 800: "½ mi", 1600: "1 mi" };
export const BUSY_ROAD_M = 150; // "away from busy roads": no road with 10,000+ cars a day within about 500 ft
export const PLACES_COUNTIES = ["Miami-Dade", "Broward", "Palm Beach"];

/* ---------- Description phrases (pets, rentals) ---------- */
// Wishes the MLS feed has no field for, matched on the listing description: a description with any
// "yes" phrase and none of the "no" phrases. Shown as "Description says…", since the association's
// rules are what count. Loaded from the server's description search when used (see js/app.js).
export const PHRASE_FILTERS = {
  basement: {
    yes: ["basement"], no: ["no basement", "without a basement", "no finished basement"],
  },
  petsOk: {
    yes: ["no pet restrictions", "no restrictions on pets", "pet friendly", "pet-friendly", "pets allowed", "pets are allowed", "pets welcome", "pets are welcome", "pets ok", "pets okay", "pets permitted", "dog friendly", "dogs allowed", "allows pets"],
    no: ["no pets", "no pet", "pets not allowed", "pets are not allowed", "no dogs", "pets prohibited", "not pet friendly"],
  },
  rentalsOk: {
    yes: ["rentals allowed", "rental allowed", "rentals permitted", "leasing allowed", "annual rentals allowed", "rent immediately", "lease immediately", "rent right away", "lease right away", "can be rented", "rent from day one", "lease from day one", "investor friendly", "no rental restrictions", "no rental restriction", "no leasing restrictions"],
    no: ["no rentals", "no rental", "rentals not allowed", "rentals are not allowed", "no leasing", "leasing not allowed", "cannot be rented", "can not be rented", "no lease"],
  },
  // The seller's mortgage can be taken over by a buyer the lender approves (usually FHA or VA).
  assumable: {
    yes: ["assumable", "loan assumption", "mortgage assumption", "assumption of the loan", "assumption of the mortgage", "assumption of loan",
      "assume the loan", "assume the mortgage", "assume the existing", "assume existing", "assume seller's", "assume the seller's", "assume my"],
    no: ["non assumable", "not assumable", "no assumable", "isn't assumable", "is not assumable", "loan is not assumable", "not an assumable"],
  },
};
const phraseSets = {}; // name -> Set of ListingIds
export const setPhraseKeys = (name, set) => { phraseSets[name] = set || null; };
export const phraseKeysLoaded = (name) => !!phraseSets[name];

/* ---------- Views ---------- */
// From the listing's View field ("Ocean", "Direct Ocean", "Intracoastal", "Golf Course", "Skyline"...).
export const VIEW_KINDS = {
  ocean: [/\b(ocean|direct ocean|beach)\b/i, "Ocean view"],
  water: [/\b(water|ocean|beach|intracoastal|bay|canal|lake|lagoon|river|pond|marina)\b/i, "Water view"],
  golf: [/\bgolf\b/i, "Golf course view"],
  city: [/\b(skyline|city)\b/i, "City / skyline view"],
};

/* ---------- Schools ---------- */
// Public schools a listing's map location is zoned for, with their Florida DOE grades
// (/api/schools, built daily from the districts' official attendance zones). Loaded when used.
export const SCHOOL_LEVELS = { elementary: "elementary", middle: "middle", high: "high", all: "elementary, middle and high" };
export const SCHOOL_COUNTIES = ["Palm Beach", "Broward", "Miami-Dade"];
let schoolGradeMap = null; // { [ListingId]: "ABA" } (elementary, middle, high; "-" = unknown)
export const setSchoolGrades = (m) => { schoolGradeMap = m || null; };
export const schoolGradesLoaded = () => !!schoolGradeMap;
/** True if the listing's zoned school(s) at the level have grade `min` or better ("A" or "B"). */
export function schoolOk(id, min, level = "elementary", map = schoolGradeMap) {
  const g = map && map[id];
  if (!g) return false;
  const idx = level === "middle" ? [1] : level === "high" ? [2] : level === "all" ? [0, 1, 2] : [0];
  return idx.every((i) => /^[A-F]$/.test(g[i]) && g[i] <= min);
}

/* ---------- Seller signals ---------- */
// How far the price has come down from the original list price, in percent (0 when it hasn't).
// Note: a listing withdrawn and relisted gets a new original price, which hides earlier cuts.
export function cutPct(l) {
  const o = Number(l.demo?.OriginalListPrice), p = Number(l.ListPrice);
  if (!(o > 0 && p > 0) || o <= p || o > p * 3) return 0;
  return ((o - p) / o) * 100;
}
// Description phrases that suggest a seller who wants to sell (any one matches).
export const MOTIVATED_PHRASES = ["motivated", "bring all offers", "bring your offers", "bring offers", "all offers considered",
  "priced to sell", "price improvement", "reduced to sell", "must sell", "make an offer", "make offer", "sold as is", "as is",
  "estate sale", "relocating", "seller financing", "owner financing", "quick close", "below appraisal", "below market"];
// A "Single Family" home whose street address ends in a unit number ("16750 NE 14th Avenue 301", "… Drive #12B") is
// one unit of a building or complex: comparing it with houses made it look far below the area.
const UNIT_ADDRESS = /(?:#\s*\w+|\b(?:unit|apt|suite)\s+\w+|\b(?:avenue|ave|street|st|drive|dr|court|ct|boulevard|blvd|place|pl|way|terrace|ter|lane|ln|circle|cir|road|rd|parkway|pkwy|trail|trl|path|loop|run|point|cove|plaza|square)(?:\s+(?:[nsew]|[ns][ew]|north|south|east|west))?\s+(?:[a-z]{1,2}-?)?\d{1,5}(?:-?[a-z]|-\d+)?)$/i;
const NUMBERED_ROAD = /\b(?:county|state|us|service)\s+(?:road|rd)\s+\w+$/i; // "88 County Road 12" (no lookbehind: older iPhones can't read it)
export const isUnitAddress = (street) => { const s = String(street || "").trim(); return UNIT_ADDRESS.test(s) && !NUMBERED_ROAD.test(s); };
/** The middle value of the positive numbers in `a`; between the two middle ones when their number is even. */
export const median = (a) => { const s = a.filter((x) => x > 0).sort((x, y) => x - y), m = s.length >> 1; return !s.length ? null : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/**
 * Compares each home's price per sq ft with the median for the same ZIP and home type (falling
 * back to city + type), and saves the difference on the listing as `areaDiff` (percent; negative =
 * below the area). Needs at least 6 comparable homes. Land and homes without a living area are skipped.
 */
export function annotateArea(listings) {
  const MIN = 6, groups = new Map();
  // Left out (as comparables and from the badge): homes whose price isn't comparable with others of their type,
  // i.e. auctions (often an opening bid), homes with a club joining fee or mandatory membership, homes on rented lots or
  // leased land, and "single family" units: the description calls it a condo (js/remarks.js), or the address has a unit.
  const ok = (l) => l.PropertyType !== "Land" && l.LivingArea >= 300 && l.ListPrice > 0
    && !l.demo?.Auction && !l.demo?.UpfrontFee && !l.demo?.LotRent && !l.demo?.LotRentMissing && !l.demo?.TypeConflict
    && !(l.PropertyType === "Single Family" && isUnitAddress(l.StreetAddress));
  const kz = new Array(listings.length), kc = new Array(listings.length); // group keys, built once per home
  const add = (k, v) => { const g = groups.get(k); if (g) g.push(v); else groups.set(k, [v]); };
  listings.forEach((l, i) => {
    l.areaPct = null; l.areaDiff = null; l.areaMedian = null;
    if (!ok(l)) return;
    kz[i] = `z|${String(l.PostalCode || "").slice(0, 5)}|${l.PropertyType}`; kc[i] = `c|${l.City}|${l.PropertyType}`;
    const v = l.ListPrice / l.LivingArea;
    add(kz[i], v); add(kc[i], v);
  });
  const medians = new Map();
  for (const [k, v] of groups) if (v.length >= MIN) medians.set(k, median(v));
  for (let i = 0; i < listings.length; i++) {
    const l = listings[i];
    if (!kz[i]) continue;
    const m = medians.get(kz[i]) ?? medians.get(kc[i]);
    if (!m) continue;
    l.areaMedian = { ppsf: Math.round(m), by: medians.has(kz[i]) ? `ZIP ${String(l.PostalCode).slice(0, 5)}` : l.City };
    l.areaPct = +(((l.ListPrice / l.LivingArea) / m - 1) * 100).toFixed(8);
    l.areaDiff = Math.round(l.areaPct);
  }
}
export const belowZip = l => /^ZIP [0-9]{5}$/.test(l.areaMedian?.by) && l.areaPct != null && l.areaPct <= -10;

const BOOL_KEYS = [
  "includeUnknown", "reviewedOnly",
  "openHouse", "priceReduced", "newConstruction", "foreclosure", "virtualTour", "hideSenior",
  "pool", "waterfront", "view", "fireplace", "centralAir", "basement", "gated", "solar", "ev",
  "impactWindows", "boatDock", "oceanAccess", "golf", "noFloodZone", "cbs", "str",
  "belowArea", "motivated", "hideOverpriced", "seniorOnly", "shortSale", "noPool", "petsOk", "rentalsOk", "assumable", "awayBusy",
  "auction", "hideAuction", "corner",
];
const NUM_KEYS = ["floorMin", "floorMax", "soldFrom", "soldTo", "parkMax", "commuteMin", "cutMin", "priceMin", "priceMax", "bedsMin", "bathsMin", "sqftMin", "sqftMax", "lotMin", "lotMax", "yearMin", "yearMax", "hoaMin", "hoaMax", "domMax", "garageMin", "photosMin", "minRating", "payMax", "payDown", "payRate"];

export function defaults() {
  return {
    q: "", keyword: "", sort: "relevant", types: [], counties: [], stories: "",
    priceMin: null, priceMax: null, bedsMin: null, bathsMin: null,
    sqftMin: null, sqftMax: null, lotMin: null, lotMax: null, yearMin: null, yearMax: null,
    includeUnknown: false, hoaMin: null, hoaMax: null, domMax: null, garageMin: null, floorPos: "", floorMin: null, floorMax: null, corner: false, photosMin: null, minRating: null, payMax: null, payDown: null, payRate: null,
    reviewedOnly: false, openHouse: false, priceReduced: false, newConstruction: false,
    foreclosure: false, shortSale: false, auction: false, hideAuction: false, virtualTour: false, hideSenior: false, seniorOnly: false,
    pool: false, waterfront: false, view: false, fireplace: false, centralAir: false,
    basement: false, gated: false, solar: false, ev: false,
    impactWindows: false, boatDock: false, oceanAccess: false, golf: false, noFloodZone: false, cbs: false, str: false,
    noPool: false, viewKind: "",
    // Ticked features the buyer marked Optional (comma-separated keys): they don't filter, they rank.
    opt: "",
    // Last sold (county sale records, /api/lastsale): the newest priced sale's year in soldFrom–soldTo.
    // soldMode "" shows only those homes, "hide" leaves them out.
    soldMode: "", soldFrom: null, soldTo: null,
    // Near a park (meters to the nearest named park) / away from busy roads (OpenStreetMap, FDOT)
    parkMax: null, awayBusy: false,
    // From the listing description (PHRASE_FILTERS)
    petsOk: false, rentalsOk: false, assumable: false,
    // Seller signals
    cutMin: null, belowArea: false, motivated: false, hideOverpriced: false,
    // Commute: homes within commuteMin minutes of commuteQ (the area itself is loaded separately).
    commuteQ: "", commuteMin: null, commuteMode: "",
    // Schools: zoned for public schools graded schoolGrade ("A", or "B" = A or B) or better at schoolLevel.
    schoolGrade: "", schoolLevel: "",
    // Possible matches (from the AI): description phrases for a wish no filter covers ("home office"):
    // homes that mention any of them are shown first and tagged, nothing is hidden.
    softQ: "", softLabel: "",
    // "Near me": homes within nearMi miles of the visitor. Where they are is kept apart (setHere below), never in here.
    nearMi: null,
    bounds: null,
  };
}

// Keys that live in the "More filters" drawer (for its count badge).
export const DRAWER_KEYS = [
  "includeUnknown",
  "sqftMin", "sqftMax", "lotMin", "lotMax", "yearMin", "yearMax", "hoaMin", "hoaMax", "domMax", "stories", "garageMin", "photosMin", "payMax",
  "openHouse", "priceReduced", "newConstruction", "foreclosure", "virtualTour", "hideSenior",
  "pool", "waterfront", "view", "fireplace", "centralAir", "basement", "gated", "solar", "ev", "minRating", "keyword",
  "impactWindows", "boatDock", "oceanAccess", "golf", "noFloodZone", "cbs", "str", "schoolGrade",
  "shortSale", "seniorOnly", "noPool", "viewKind", "petsOk", "rentalsOk", "assumable", "parkMax", "awayBusy",
  "auction", "hideAuction", "floorPos", "floorMin", "floorMax", "corner", "soldFrom", "soldTo",
];

// One spelling for common abbreviations, applied to both the search and the listing ("ft lauderdale",
// "port saint lucie", "pt st lucie" all match the feed's "Fort Lauderdale" / "Port St. Lucie").
const CANON = { saint: "st", ft: "fort", pt: "port", mt: "mount" };
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim()
  .split(" ").map((w) => CANON[w] || w).join(" ");

/* ---------- unit floor ---------- */
// Condos: the unit's floor (MLS "Unit Floor #", checked when the listings are pulled) and the building's
// stories: floor 1 is the ground floor, the top floor has no unit above it. Townhouses and villas have no
// unit above them; a one-story one is also on the ground floor. Other homes (and condos with no floor
// given) are null, so a floor filter leaves them out.
/** "Recommended" groups: 0-1 reviewed, 2-3 listed in the last 30 days, then older; land after homes in each. */
export const recommendedGroup = (l, reviewed) => (reviewed ? 0 : 4) + (l.demo?.DaysOnMarket > 30 ? 2 : 0) + (l.PropertyType === "Land" ? 1 : 0);

export function floorInfo(l) {
  const d = l.demo || {};
  if (l.PropertyType === "Townhouse") return { floor: null, of: null, ground: d.StoriesTotal === 1, top: true };
  if (l.PropertyType !== "Condo" || !d.UnitFloor) return null;
  // A unit floor above the building's stories ("floor 2 of 1"): one of the two is wrong, so neither is used.
  if (d.StoriesTotal && d.UnitFloor > d.StoriesTotal) return { floor: null, of: null, ground: false, top: false, conflict: d.UnitFloor };
  const of = d.StoriesTotal || null;
  return { floor: d.UnitFloor, of, ground: d.UnitFloor === 1, top: !!of && d.UnitFloor === of };
}

// Addresses: one spelling for street types and directions ("Road" = "Rd", "North" = "N"), "Florida" = "FL", and
// no unit words ("Unit 407", "Apt 407" and "#407" all match "... Road 407"), on both the search and the listing.
const STREET = { road: "rd", street: "st", avenue: "ave", av: "ave", boulevard: "blvd", drive: "dr", court: "ct", lane: "ln", place: "pl",
  terrace: "ter", circle: "cir", parkway: "pkwy", highway: "hwy", trail: "trl", trace: "trce", point: "pt", square: "sq", plaza: "plz",
  fort: "ft", saint: "st", mount: "mt", north: "n", south: "s", east: "e", west: "w", northeast: "ne", northwest: "nw", southeast: "se", southwest: "sw", florida: "fl" };
const UNIT_WORDS = new Set(["unit", "apt", "apartment", "ste", "suite", "no", "usa"]);
export const addrNorm = (s) => norm(String(s || "").replace(/\b(\d{5})-\d{4}\b/g, "$1")) // ZIP+4: the first five digits
  .split(" ").filter((w) => !UNIT_WORDS.has(w)).map((w) => STREET[w] || w).join(" ");
// "Miami, FL" means the city itself; "Miami" alone also finds Miami Beach, Miami Gardens and the rest of Miami-Dade county.
// Only for names that are cities in the listings ("Brickell, FL" is searched like any other words).
let cities = new Set();
export const setCities = (listings) => { cities = new Set(); for (const c of new Set(listings.map((l) => l.City))) if (c) cities.add(addrNorm(c)); };
const cityAsked = (q) => { const m = /^([^\d,]+),\s*(?:FL|Florida)\.?$/i.exec(String(q).trim()), c = m && addrNorm(m[1]); return c && cities.has(c) ? c : null; };
/** Does a listing match the place typed in the search box (address, ZIP, city, neighborhood or county)? */
export function placeMatches(l, q) {
  const city = cityAsked(q);
  if (city) return addrNorm(l.City) === city;
  const hay = ` ${addrNorm(`${l.UnparsedAddress} ${l.Neighborhood} ${l.PostalCode} ${l.County} county`)} `;
  // A single letter (N, W...) must be a whole word; a number must start a word (house number, unit, the start of a
  // ZIP); other words may match anywhere ("clearw", "palm").
  return addrNorm(q).split(" ").every((t) => !t || (t.length < 2 ? hay.includes(` ${t} `) : /^\d+$/.test(t) ? hay.includes(` ${t}`) : hay.includes(t)));
}

/* ---------- commute area (set by the page once /api/commute answers) ---------- */
let commuteRings = null;
export const setCommuteArea = (rings) => { commuteRings = rings && rings.length ? rings : null; };
export const commuteArea = () => commuteRings;
function insideRing(ring, lng, lat) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export const inCommuteArea = (lat, lng, rings = commuteRings) => !rings || rings.some((r) => insideRing(r, lng, lat));
export const COMMUTE_MODES = { drive: "drive", bike: "bike ride", walk: "walk" };

/* ---------- "near me" ---------- */
// Where the visitor is, only when they asked for it: { lat, lng, acc } (acc: how far off it can be, in miles). It's kept
// apart from the filters, in this open page only, so it can't get into a link, a saved search, the visit counts, the chat or any request.
export const NEAR_MILES = [1, 2, 5, 10, 25];
let herePoint = null;
export const setHere = (p) => { herePoint = p && Number.isFinite(p.lat) && Number.isFinite(p.lng) ? p : null; };
export const here = () => herePoint;
/** Miles from the visitor to a home in a straight line, or null (not known). */
export function milesAway(l, p = herePoint) {
  if (!p || l.NoPin || !Number.isFinite(l.Latitude) || !Number.isFinite(l.Longitude)) return null;
  const rad = Math.PI / 180, dLat = (l.Latitude - p.lat) * rad, dLng = (l.Longitude - p.lng) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(p.lat * rad) * Math.cos(l.Latitude * rad) * Math.sin(dLng / 2) ** 2;
  return 7917.5 * Math.asin(Math.min(1, Math.sqrt(a)));
}
/** "1.2 mi away" ("about ..." when the location is rough). "" for homes that hide their address: a distance would help find them. */
export function awayText(l) {
  const m = l.AddressHidden ? null : milesAway(l);
  if (m == null) return "";
  return `${herePoint.acc > 0.5 ? "about " : ""}${m < 0.1 ? "0.1" : m < 10 ? m.toFixed(1) : Math.round(m)} mi away`;
}
/** The distance to start with: 5 miles, or more when the location is rougher than that. */
export const nearStart = (acc) => NEAR_MILES.find((m) => m >= Math.max(5, acc || 0)) || 25;

// Features that can be marked Optional in the Filters panel (Must is the default).
export const OPT_KEYS = ["pool", "waterfront", "oceanAccess", "boatDock", "impactWindows", "golf", "cbs", "str", "gated", "view",
  "fireplace", "solar", "ev", "noFloodZone", "awayBusy", "petsOk", "rentalsOk", "assumable", "newConstruction", "virtualTour"];
/** The ticked features marked Optional. */
export function optKeys(f) {
  if (!f.opt) return new Set();
  return new Set(String(f.opt).split(",").filter((k) => OPT_KEYS.includes(k) && f[k] === true));
}
// Whether a home has one Optional feature: the same tests as matches() (tests/optional.test.mjs checks they agree),
// done directly because ranking runs them for every home on each change.
const HAS = {
  pool: (d) => d.PoolPrivateYN, waterfront: (d) => d.WaterfrontYN, oceanAccess: (d) => d.OceanAccess, boatDock: (d) => d.BoatDock,
  impactWindows: (d) => d.ImpactWindows, golf: (d) => d.GolfCommunity, cbs: (d) => d.CBS, str: (d) => d.ShortTermRental,
  gated: (d) => d.GatedCommunity, view: (d) => d.View, fireplace: (d) => d.FireplaceYN, solar: (d) => d.SolarPanels, ev: (d) => d.EVCharging,
  noFloodZone: (d) => d.FloodZone === "X", awayBusy: (d) => d.PlacesKnown && !(d.BusyRoadM != null && d.BusyRoadM < BUSY_ROAD_M),
  newConstruction: (d) => d.NewConstructionYN, virtualTour: (d) => d.VirtualTour,
};
export const hasOptFeature = (l, k) => (k in PHRASE_FILTERS ? !!phraseSets[k]?.has(l.ListingId) : !!HAS[k]?.(l.demo || {}));
/** Optional features a home has: { have, total, keys } (keys: the ones it has). */
export function optScore(l, f, opt = optKeys(f)) {
  const keys = [];
  for (const k of opt) if (hasOptFeature(l, k)) keys.push(k);
  return { have: keys.length, total: opt.size, keys };
}

// `kwKeys`: listings whose description matched the keyword search on the server (a Set), if any.
// `motivatedKeys`: listings whose description has motivated-seller wording (a Set), once loaded.
export function matches(l, f, summary, kwKeys, motivatedKeys) {
  const d = l.demo;
  // A feature marked Optional doesn't filter (it ranks: see optScore).
  const opt = f.opt ? optKeys(f) : null;
  const need = opt?.size ? (k) => f[k] && !opt.has(k) : (k) => f[k];
  if (f.q) {
    if (!placeMatches(l, f.q)) return false;
  }
  // Wrong MLS map point (NoPin): found only by searching a place (its address, ZIP or city), and left out of anything
  // that depends on where it is (map area, commute, schools, flood zone, parks and roads).
  if (l.NoPin && (!f.q || f.bounds || f.commuteQ || f.schoolGrade || f.noFloodZone || f.parkMax != null || f.awayBusy || f.nearMi != null)) return false;
  if (f.nearMi != null) { const m = milesAway(l); if (m == null || m > f.nearMi) return false; }
  if (f.priceMin != null && l.ListPrice < f.priceMin) return false;
  if (f.priceMax != null && l.ListPrice > f.priceMax) return false;
  // Unknown counts only match by explicit choice. Land has no beds or baths.
  if (f.bedsMin != null && (l.PropertyType === "Land" || (l.BedroomsTotal == null ? !f.includeUnknown : l.BedroomsTotal < f.bedsMin))) return false;
  if (f.bathsMin != null && (l.PropertyType === "Land" || (l.BathroomsTotalInteger == null ? !f.includeUnknown : l.BathroomsTotalInteger < f.bathsMin))) return false;
  if (f.types.length && !f.types.includes(l.PropertyType)) return false;
  if (f.counties.length && !f.counties.includes(l.County)) return false;
  // Land has no size or year built, and a home that doesn't give one can't be said to fit: left out, whichever end is set.
  if ((f.sqftMin != null || f.sqftMax != null) && !l.LivingArea) return false;
  if (f.sqftMin != null && l.LivingArea < f.sqftMin) return false;
  if (f.sqftMax != null && l.LivingArea > f.sqftMax) return false;
  // A condo's or townhouse's "lot" in the MLS is usually the whole community's land, so a minimum
  // lot size only makes sense for homes that own their lot.
  // Unknown or impossible lot sizes (see js/lotsize.js) don't match a lot-size filter.
  if (!lotOk(l, f.lotMin, f.lotMax)) return false;
  if ((f.yearMin != null || f.yearMax != null) && !d.YearBuilt) return false;
  if (f.yearMin != null && d.YearBuilt < f.yearMin) return false;
  if (f.yearMax != null && d.YearBuilt > f.yearMax) return false;
  // HOA not given in the listing, or a figure that can't be right: unknown, so left out of HOA and monthly cost searches (it would look cheaper than it is).
  if ((f.hoaMin != null || f.hoaMax != null || f.payMax != null) && hoaUnknown(l)) return false;
  // Lot rent mentioned in the description without the amount: unknown, left out of monthly cost searches too.
  if (f.payMax != null && d.LotRentMissing) return false;
  if (f.hoaMin != null && (d.AssociationFee ?? 0) < f.hoaMin) return false;
  if (f.hoaMax != null && d.AssociationFee > f.hoaMax) return false;
  if (f.payMax != null && monthlyCost(l, { down: f.payDown, rate: f.payRate }).total > f.payMax) return false;
  if (f.domMax != null && !listedWithin(l, f.domMax)) return false;
  if (f.stories === "single" && d.StoriesTotal !== 1) return false;
  if (f.stories === "multi" && d.StoriesTotal < 2) return false;
  if (f.garageMin != null && (d.GarageSpaces < f.garageMin || garageOdd(l))) return false;
  if (f.floorPos || f.floorMin != null || f.floorMax != null) {
    const fl = floorInfo(l);
    if (!fl || ((f.floorMin != null || f.floorMax != null) && fl.floor == null)) return false;
    if (f.floorPos === "ground" && !fl.ground) return false;
    if (f.floorPos === "top" && !fl.top) return false;
    if (f.floorMin != null && !(fl.floor >= f.floorMin)) return false;
    if (f.floorMax != null && !(fl.floor <= f.floorMax)) return false;
  }
  if (f.corner && !d.CornerUnit) return false;
  if (!soldOk(l, f)) return false;
  if (f.photosMin != null && !((l.photoCount || 0) >= f.photosMin)) return false; // photo count from the MLS feed

  if (f.openHouse && !openThisWeek(d.OpenHouse)) return false;
  if (f.priceReduced && !d.PriceReduced) return false;
  if (need("newConstruction") && !d.NewConstructionYN) return false;
  // Type of sale: the kinds ticked are shown (a home of any one of them); "Hide auctions" leaves auctions out.
  if ((f.foreclosure || f.shortSale || f.auction) && !((f.foreclosure && d.Foreclosure) || (f.shortSale && d.ShortSale) || (f.auction && d.Auction))) return false;
  if (f.hideAuction && d.Auction) return false;
  if (f.seniorOnly && !d.SeniorCommunityYN) return false;
  if (f.noPool && d.PoolPrivateYN) return false;
  if (f.viewKind && VIEW_KINDS[f.viewKind] && !VIEW_KINDS[f.viewKind][0].test(String(d.View || ""))) return false;
  for (const k of Object.keys(PHRASE_FILTERS)) if (need(k) && !phraseSets[k]?.has(l.ListingId)) return false; // not loaded yet = none
  if (need("virtualTour") && !d.VirtualTour) return false;
  if (f.hideSenior && d.SeniorCommunityYN) return false;

  if (need("pool") && !d.PoolPrivateYN) return false;
  if (need("waterfront") && !d.WaterfrontYN) return false;
  if (need("view") && !d.View) return false;
  if (need("fireplace") && !d.FireplaceYN) return false;
  if (f.centralAir && !d.CentralAir) return false;
  if (need("gated") && !d.GatedCommunity) return false;
  if (need("solar") && !d.SolarPanels) return false;
  if (need("ev") && !d.EVCharging) return false;
  if (need("impactWindows") && !d.ImpactWindows) return false;
  if (need("boatDock") && !d.BoatDock) return false;
  if (need("oceanAccess") && !d.OceanAccess) return false;
  if (need("golf") && !d.GolfCommunity) return false;
  if (need("noFloodZone") && d.FloodZone !== "X") return false;
  // Homes the daily check hasn't placed yet (other counties, new listings) are left out of these.
  if (f.parkMax != null && (!d.PlacesKnown || d.ParkM == null || d.ParkM > f.parkMax)) return false;
  if (need("awayBusy") && (!d.PlacesKnown || (d.BusyRoadM != null && d.BusyRoadM < BUSY_ROAD_M))) return false;
  if (need("cbs") && !d.CBS) return false;
  if (need("str") && !d.ShortTermRental) return false;

  // Seller signals
  if (f.cutMin != null && cutPct(l) < f.cutMin) return false;
  if (f.belowArea && !belowZip(l)) return false;
  if (f.hideOverpriced && l.areaPct != null && l.areaPct >= 20 && d.DaysOnMarket >= 60 && !d.PriceReduced && cutPct(l) === 0) return false;
  if (f.motivated && !(motivatedKeys && motivatedKeys.has(l.ListingId))) return false;

  if (f.reviewedOnly && !summary) return false;
  if (f.minRating != null && (!summary || summary.avg < f.minRating)) return false;

  if (f.keyword) {
    const hay = norm([l.UnparsedAddress, l.Neighborhood, l.PropertyType, d.ArchitecturalStyle, d.PublicRemarks, d.View].filter(Boolean).join(" "));
    const local = norm(f.keyword.replace(/"/g, "")).split(" ").every((t) => hay.includes(t));
    if (!local && !(kwKeys && kwKeys.has(l.ListingId))) return false;
  }
  if (f.commuteQ && commuteRings && !inCommuteArea(l.Latitude, l.Longitude)) return false;
  if (f.schoolGrade && !schoolOk(l.ListingId, f.schoolGrade, f.schoolLevel || "elementary")) return false; // not loaded yet = none
  if (f.bounds) {
    const [s, w, n, e] = f.bounds;
    if (l.Latitude < s || l.Latitude > n || l.Longitude < w || l.Longitude > e) return false;
  }
  return true;
}

/** A size that can't be right (a $72,000 mobile home of "60,000 sq ft"): shown as given, but it doesn't lead a sort by size. */
/** A condo or townhouse with 9, 36 or 909 garage spaces: the building's, or a typo. */
export const garageOdd = (l) => /^(Condo|Townhouse)$/.test(l.PropertyType) && l.demo?.GarageSpaces > 6;
const sizeOdd = (l) => l.LivingArea >= 6000 && l.PricePerSqFt < 60 && l.PropertyType !== "Multi-Family";
export function sortListings(rows, sort, summaries) {
  const r = [...rows];
  const rating = (l) => summaries[l.ListingId]?.avg ?? -1;
  const count = (l) => summaries[l.ListingId]?.count ?? 0;
  switch (sort) {
    // Nearest first. Homes that hide their address come after the others: their place in the list would give the distance away.
    case "near": {
      const at = new Map(r.map((l) => [l, l.AddressHidden ? 1e9 : milesAway(l) ?? 1e9]));
      return r.sort((a, b) => at.get(a) - at.get(b));
    }
    case "newest": return r.sort((a, b) => a.demo.DaysOnMarket - b.demo.DaysOnMarket);
    // Biggest cut first; among equal cuts, the more recently listed first.
    case "cutPct": return r.sort((a, b) => cutPct(b) - cutPct(a) || a.demo.DaysOnMarket - b.demo.DaysOnMarket);
    case "priceAsc": return r.sort((a, b) => a.ListPrice - b.ListPrice);
    case "priceDesc": return r.sort((a, b) => b.ListPrice - a.ListPrice);
    case "ppsf": { const at = (l) => (sizeOdd(l) || !l.PricePerSqFt ? 1e9 : l.PricePerSqFt); return r.sort((a, b) => at(a) - at(b)); } // no size given: last
    case "sqft": { const at = (l) => (sizeOdd(l) ? 0 : l.LivingArea); return r.sort((a, b) => at(b) - at(a)); }
    case "lot": return r.sort((a, b) => (b.demo.LotSizeSquareFeet || 0) - (a.demo.LotSizeSquareFeet || 0)); // unknown last
    case "rating": return r.sort((a, b) => rating(b) - rating(a) || count(b) - count(a));
    case "reviews": return r.sort((a, b) => count(b) - count(a) || rating(b) - rating(a));
    default: {
      // Recommended: reviewed homes and fresh listings first, homes before land, then the newest listing first (the
      // MLS listing ID starts with the date it was entered), so the first page is a mix of the market, not the cheapest
      // homes. Same order as the first-homes file (netlify/functions/idx-listings.mjs starterRows).
      const group = new Int8Array(r.length);
      for (let i = 0; i < r.length; i++) group[i] = recommendedGroup(r[i], count(r[i]) > 0);
      const order = Array.from(r.keys()).sort((a, b) => group[a] - group[b] || (r[a].ListingId < r[b].ListingId ? 1 : r[a].ListingId > r[b].ListingId ? -1 : 0));
      return order.map((i) => r[i]);
    }
  }
}

/* ---------- URL <-> state ---------- */
export function toQuery(f) {
  const d = defaults();
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) {
    if (k === "bounds" || k === "nearMi" || (k === "sort" && v === "near")) continue; // (a link can't say where someone is)
    if (k === "types" || k === "counties") { if (v.length) p.set(k, v.join("|")); continue; }
    if (k === "opt") { const o = [...optKeys(f)].join(","); if (o) p.set(k, o); continue; }
    if (v === d[k] || v === "" || v == null) continue;
    p.set(k, typeof v === "boolean" ? (v ? "1" : "0") : String(v));
  }
  return p.toString();
}

/* ---------- facts that come in files of their own, put on the listings (by the page and by the server) ---------- */
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/** FEMA's flood zone ("" = none found; null = not known): demo.FloodZone is "X" outside the special flood hazard areas. */
export function setFemaZone(l, code) {
  if (code == null || !l?.demo) return;
  l.demo.FloodZoneFema = code || "none";
  l.demo.FloodZone = code === "X" || code === "X0.2" ? "X" : code || null;
}
export function applyFlood(listings, zones) { for (const l of listings) if (has(zones, l.ListingId)) setFemaZone(l, zones[l.ListingId]); }
/** Meters to the nearest park and busy road (null = none nearby): { [ListingId]: [park, road] }. */
export function applyPlaces(listings, near) {
  for (const l of listings) { const v = near[l.ListingId]; if (v) { l.demo.PlacesKnown = true; l.demo.ParkM = v[0]; l.demo.BusyRoadM = v[1]; } }
}
/** Last sold dates: "YYYY-MM", "~YYYY-MM" or "" (no priced sale on record). */
export function applySales(listings, sales) {
  for (const l of listings) {
    if (!l.AddressHidden && has(sales, l.ListingId)) l.demo.LastSale = sales[l.ListingId];
    else delete l.demo.LastSale;
  }
}

/* ---------- Homes we can't judge ---------- */
// School grades, flood zones, parks and roads, and sale dates come from public records that don't cover every county (or
// every home yet). Those filters leave a home out when its answer isn't known, so the page says how many were left out
// for that reason: "0 homes" alone would read as "there are none".
const DATA_FILTERS = {
  school: {
    on: (f) => !!f.schoolGrade, clear: { schoolGrade: "" },
    known: (l, f) => {
      const g = schoolGradeMap?.[l.ListingId];
      if (!g) return false;
      const at = f.schoolLevel === "middle" ? [1] : f.schoolLevel === "high" ? [2] : f.schoolLevel === "all" ? [0, 1, 2] : [0];
      return at.every((i) => /^[A-F]$/.test(g[i])) || at.some((i) => /^[A-F]$/.test(g[i]) && g[i] > f.schoolGrade);
    },
    ok: (l, f) => schoolOk(l.ListingId, f.schoolGrade, f.schoolLevel || "elementary"),
  },
  flood: { on: (f, must) => must("noFloodZone"), clear: { noFloodZone: false }, known: (l) => l.demo.FloodZone != null, ok: (l) => l.demo.FloodZone === "X" },
  places: {
    on: (f, must) => f.parkMax != null || must("awayBusy"), clear: { parkMax: null, awayBusy: false },
    known: (l) => !!l.demo.PlacesKnown,
    ok: ({ demo: d }, f) => (f.parkMax == null || (d.ParkM != null && d.ParkM <= f.parkMax))
      && (!f.awayBusy || optKeys(f).has("awayBusy") || d.BusyRoadM == null || d.BusyRoadM >= BUSY_ROAD_M),
  },
  sold: {
    on: (f) => (f.soldFrom != null || f.soldTo != null) && f.soldMode !== "hide", clear: { soldFrom: null, soldTo: null, soldMode: "" },
    known: (l) => l.demo.LastSale != null, ok: (l, f) => soldOk(l, f),
  },
};
const dataFiltersOn = (f) => {
  const opt = optKeys(f), must = (k) => f[k] && !opt.has(k);
  return Object.keys(DATA_FILTERS).filter((k) => DATA_FILTERS[k].on(f, must));
};
export const usesPublicData = (f) => dataFiltersOn(f).length > 0;
/**
 * Homes that meet every other filter but can't be judged on these: { count, kinds, clear }, or null when there are none.
 * `test(home, filters)` is the page's own matching (it knows the reviews, keywords and map group).
 */
export function unjudged(listings, f, test) {
  const on = dataFiltersOn(f);
  if (!on.length) return null;
  const rest = Object.assign({ ...f }, ...on.map((k) => DATA_FILTERS[k].clear));
  const kinds = new Set();
  let count = 0;
  for (const l of listings) {
    if (l.NoPin) continue; // left out for its wrong map point, not for missing records
    const missing = on.filter((k) => !DATA_FILTERS[k].known(l, f));
    if (!missing.length || !on.every((k) => missing.includes(k) || DATA_FILTERS[k].ok(l, f)) || !test(l, rest)) continue;
    count++;
    for (const k of missing) kinds.add(k);
  }
  return count ? { count, kinds: [...kinds], clear: Object.assign({}, ...[...kinds].map((k) => DATA_FILTERS[k].clear)) } : null;
}

// Filters the server can't check for the first screen of a search link (netlify/functions/idx-listings.mjs): they need
// data the page works out by itself, or rank homes instead of filtering them.
const NEEDS_PAGE = ["softQ", "opt", "commuteQ", "belowArea", "hideOverpriced", "reviewedOnly", "minRating"];
/** The search as the server is asked for it (its address query), or "" when it's the default search or needs the full file. */
export function starterQuery(f) {
  const d = defaults();
  if (f.bounds || f.nearMi != null || f.sort === "rating" || f.sort === "reviews" || NEEDS_PAGE.some((k) => f[k] !== d[k])) return "";
  return toQuery(f);
}
// One rule for controls, typed searches, saved searches and shared links.
export function normalizeFilters(f, patch = {}) {
  for (const [a, b] of [["pool", "noPool"], ["seniorOnly", "hideSenior"], ["auction", "hideAuction"]]) {
    if (f[a] && f[b]) f[patch[a] ? b : a] = false;
  }
  for (const [key, min, max] of [["soldFrom",1900,2100],["soldTo",1900,2100],["floorMin",1,100],["floorMax",1,100],["payDown",0,100],["payRate",0,15],["hoaMin",0,100000]]) {
    if (f[key] != null && !(f[key] >= min && f[key] <= max)) f[key] = null;
  }
  if (f.soldFrom != null && f.soldTo != null && f.soldFrom > f.soldTo) [f.soldFrom, f.soldTo] = [f.soldTo, f.soldFrom];
  if (f.hoaMin != null && f.hoaMax != null && f.hoaMin > f.hoaMax) {
    if (patch.hoaMin != null) f.hoaMax = null;
    else f.hoaMin = null;
  }
  return f;
}
export function fromQuery(qs) {
  const f = defaults();
  const p = new URLSearchParams(qs);
  for (const [k, v] of p) {
    if (k === "types") f.types = v.split("|").filter((t) => HOME_TYPES.includes(t));
    else if (k === "counties") f.counties = v.split("|").map((t) => t.trim()).filter((t) => t && t.length < 40);
    else if (BOOL_KEYS.includes(k)) f[k] = v === "1";
    else if (NUM_KEYS.includes(k)) { const n = Number(v); if (v.trim() && Number.isFinite(n)) f[k] = n; }
    else if (k !== "bounds" && k !== "nearMi" && has(f, k)) f[k] = v;
  }
  if (f.sort === "near") f.sort = defaults().sort;
  if (!["A", "B"].includes(f.schoolGrade)) f.schoolGrade = "";
  if (!has(VIEW_KINDS, f.viewKind)) f.viewKind = "";
  if (!["ground", "top"].includes(f.floorPos)) f.floorPos = "";
  if (f.soldMode !== "hide") f.soldMode = "";
  normalizeFilters(f);
  f.softQ = String(f.softQ || "").slice(0, 300); f.softLabel = String(f.softLabel || "").slice(0, 40);
  if (!has(SCHOOL_LEVELS, f.schoolLevel)) f.schoolLevel = "";
  f.opt = String(f.opt || "").split(",").filter((k) => OPT_KEYS.includes(k)).join(",");
  return f;
}

/* ---------- Chips ---------- */
const money = (n) => n >= 1e6 ? `$${+(n / 1e6).toFixed(2)}M` : `$${Math.round(n / 1e3)}K`;
export const shortMoney = money;

/** Year of the last sale of record (demo.LastSale "YYYY-MM" or "~YYYY-MM"), or null (no priced sale / not known). */
export const lastSaleYear = (l) => { const v = l.demo?.LastSale; return v ? Number(String(v).replace("~", "").slice(0, 4)) || null : null; };
/** Last sold: "Sold in" needs a known sale year in the range; "Not sold in" leaves out only homes known to have sold then. */
export function soldOk(l, f) {
  if (f.soldFrom == null && f.soldTo == null) return true;
  const y = lastSaleYear(l);
  const from = f.soldFrom ?? -Infinity, to = f.soldTo ?? Infinity;
  const inRange = y != null && y >= Math.min(from, to) && y <= Math.max(from, to);
  return f.soldMode === "hide" ? !inRange : inRange;
}
export const soldRange = (f) => f.soldFrom != null && f.soldFrom === f.soldTo ? `${f.soldFrom}` : f.soldTo == null ? `${f.soldFrom} or later` : f.soldFrom == null ? `${f.soldTo} or earlier` : `${f.soldFrom}–${f.soldTo}`;

/** The lot-size rule on its own. */
export function lotOk(l, min, max) {
  if (min == null && max == null) return true;
  const sq = l.demo?.LotSizeSquareFeet;
  if (!sq) return false;
  if (min != null && (sq < min || l.PropertyType === "Condo" || l.PropertyType === "Townhouse")) return false;
  return max == null || sq <= max;
}
/** Lot size typed in the Filters box -> square feet. "5000", "5,000 sqft", "10k" are square feet;
 * "0.5", "2 ac", "1.5 acres" are acres (a bare number under 100 can only be acres). null = empty, NaN = unreadable. */
export function parseLot(v) {
  const s = String(v ?? "").trim().toLowerCase().replace(/[,\s]/g, "");
  if (!s) return null;
  const m = s.match(/^(\d+(?:\.\d+)?|\.\d+)(k)?(sqft|sf|ft2|ft|squarefeet|squarefoot|pies²|pies2|pies|pie²|ac|acre|acres)?$/);
  if (!m) return NaN;
  let n = Number(m[1]) * (m[2] ? 1e3 : 1);
  const acres = m[3] ? m[3].startsWith("ac") : !m[2] && n < 100;
  if (acres) n *= 43560;
  if (n === 0) return null; // 0 = no limit
  return Number.isFinite(n) ? Math.round(n) : NaN;
}
/** Square feet -> what the lot box shows ("5,000 sqft", "1.5 acres"). */
export const fmtLotInput = (v, es = false) => v == null ? "" : v >= 10890 ? `${+(v / 43560).toFixed(2)} acre${v === 43560 ? "" : "s"}` : `${Math.round(v).toLocaleString("en-US")} ${es ? "pies²" : "sqft"}`;

// Lot sizes typed or read from a request aren't always one of the slider steps.
const lotLabel = (v) => v == null ? "Any" : LOT_LABELS[v] ?? (v >= 43560 ? `${+(v / 43560).toFixed(2)} acres` : `${Math.round(v).toLocaleString("en-US")} sqft`);

export function chipsFor(f) {
  const c = [];
  const opt = optKeys(f);
  const add = (label, clear) => c.push({ label, clear });
  if (f.nearMi != null) add(`Within ${f.nearMi} mi of you`, { nearMi: null });
  if (f.q) add(`“${f.q}”`, { q: "" });
  if (f.priceMin != null || f.priceMax != null)
    add(`${f.priceMin != null ? money(f.priceMin) : "Any"} – ${f.priceMax != null ? money(f.priceMax) : "Any"}`, { priceMin: null, priceMax: null });
  if (f.includeUnknown) add("Include unknown bed or bath counts", { includeUnknown: false });
  if (f.bedsMin != null) add(`${f.bedsMin}+ beds`, { bedsMin: null });
  if (f.bathsMin != null) add(`${f.bathsMin}+ baths`, { bathsMin: null });
  for (const c of f.counties) add(`${c} County`, { counties: f.counties.filter((x) => x !== c) });
  for (const t of f.types) add(t, { types: f.types.filter((x) => x !== t) });
  if (f.sqftMin != null || f.sqftMax != null)
    add(`${f.sqftMin ?? "Any"}–${f.sqftMax ?? "Any"} sqft`, { sqftMin: null, sqftMax: null });
  if (f.lotMin != null || f.lotMax != null)
    add(f.lotMin == null ? `Lot under ${lotLabel(f.lotMax)}` : f.lotMax == null ? `Lot ${lotLabel(f.lotMin)}+` : `Lot ${lotLabel(f.lotMin)}–${lotLabel(f.lotMax)}`, { lotMin: null, lotMax: null });
  if (f.yearMin != null || f.yearMax != null) add(`Built ${f.yearMin ?? "…"}–${f.yearMax ?? "…"}`, { yearMin: null, yearMax: null });
  if (f.payMax != null) add(`≤ $${Math.round(f.payMax).toLocaleString()}/mo`, { payMax: null });
  if (f.hoaMin != null) add(`HOA ≥ $${f.hoaMin}`, { hoaMin: null });
  if (f.hoaMax != null) add(f.hoaMax === 0 ? "No HOA" : `HOA ≤ $${f.hoaMax}`, { hoaMax: null });
  if (f.parkMax != null) add(`Within ${PARK_LABELS[f.parkMax] || `${(f.parkMax / 1609).toFixed(1)} mi`} of a park`, { parkMax: null });
  if (f.awayBusy) add(opt.has("awayBusy") ? "Away from busy roads (optional)" : "Away from busy roads", { awayBusy: false });
  if (f.domMax != null) add(f.domMax === 1 ? "New listings" : `≤ ${f.domMax} days listed`, { domMax: null });
  if (f.stories) add(f.stories === "single" ? "Single story" : "Multi-story", { stories: "" });
  if (f.garageMin != null) add(`${f.garageMin}+ garage`, { garageMin: null });
  if (f.floorPos) add(f.floorPos === "ground" ? "Ground floor" : "No units above", { floorPos: "" });
  if (f.floorMin != null || f.floorMax != null)
    add(f.floorMax == null ? `Floor ${f.floorMin}+` : f.floorMin == null ? `Floor ${f.floorMax} or lower` : f.floorMin === f.floorMax ? `Floor ${f.floorMin}` : `Floor ${f.floorMin}–${f.floorMax}`, { floorMin: null, floorMax: null });
  if (f.photosMin != null) add(`${f.photosMin}+ photos`, { photosMin: null });
  if (f.soldFrom != null || f.soldTo != null) add(`${f.soldMode === "hide" ? "Not last sold" : "Last sold"} ${soldRange(f)}`, { soldFrom: null, soldTo: null, soldMode: "" });
  const flags = {
    openHouse: "Open house this week", priceReduced: "Price reduced", newConstruction: "New construction",
    foreclosure: "Foreclosure", shortSale: "Short sale", auction: "Auctions", hideAuction: "No auctions", virtualTour: "Virtual tour", hideSenior: "No 55+", seniorOnly: "55+ communities",
    noPool: "No pool", petsOk: "Description: pets allowed", rentalsOk: "Description: rentals allowed", assumable: "Description: assumable loan",
    pool: "Pool", waterfront: "Waterfront", view: "View", fireplace: "Fireplace", centralAir: "Central air",
    basement: "Description mentions basement", gated: "Gated", solar: "Solar", ev: "EV charging", reviewedOnly: "Has tour reviews",
    impactWindows: "Impact windows", boatDock: "Boat dock", oceanAccess: "Ocean access", golf: "Golf community", noFloodZone: "Outside flood zone",
    cbs: "CBS", str: "STR allowed", corner: "Corner unit",
  };
  for (const [k, label] of Object.entries(flags)) if (f[k]) add(opt.has(k) ? `${label} (optional)` : label, { [k]: false });
  if (f.viewKind && VIEW_KINDS[f.viewKind]) add(VIEW_KINDS[f.viewKind][1], { viewKind: "" });
  if (f.minRating != null) add(`${f.minRating}+ ★ tours`, { minRating: null });
  if (f.cutMin != null) add(`Price cut ${f.cutMin}%+`, { cutMin: null });
  if (f.belowArea) add("Below area $/sqft", { belowArea: false });
  if (f.motivated) add("Motivated wording", { motivated: false });
  if (f.hideOverpriced) add("Hiding likely overpriced", { hideOverpriced: false });
  if (f.keyword) add(`Keyword: ${f.keyword}`, { keyword: "" });
  if (f.softQ) add(`Mentions “${f.softLabel || f.softQ.split("|")[0]}” first`, { softQ: "", softLabel: "" });
  if (f.schoolGrade) add(`Zoned: ${f.schoolGrade === "A" ? "A" : "A/B"}-rated ${f.schoolLevel === "all" ? "schools" : f.schoolLevel || "elementary"}`, { schoolGrade: "", schoolLevel: "" });
  if (f.commuteQ && f.commuteMin) add(`≤ ${f.commuteMin} min ${COMMUTE_MODES[f.commuteMode] || "drive"} to ${f.commuteQ}`, { commuteQ: "", commuteMin: null, commuteMode: "" });
  if (f.bounds) add("Map area", { bounds: null });
  return c;
}

// Listing page "Your search": each active filter (one per chip) tested on its own against one home.
// ok: true (meets it), false (doesn't), null (not known: no beds/baths given, flood or park data not in yet,
// keyword results still loading). key: the filter it's about, for finding that part of the page.
const NOT_FEATURES = new Set(["bounds", "nearMi", "softQ"]);
export function searchChecks(l, f, { summary = null, kwKeys = null, motivatedKeys = null } = {}) {
  const d = l.demo || {};
  const out = [];
  for (const c of chipsFor(f)) {
    const keys = Object.keys(c.clear);
    const key = keys[0];
    if (NOT_FEATURES.has(key)) continue;
    const one = defaults(); // only this filter
    for (const k of keys) one[k] = Array.isArray(f[k]) ? f[k].filter((x) => !c.clear[k].includes(x)) : f[k];
    if (key === "payMax") Object.assign(one, { payDown: f.payDown, payRate: f.payRate });
    if (key === "schoolGrade") one.schoolLevel = f.schoolLevel;
    let ok = matches(l, one, summary, kwKeys, motivatedKeys);
    if (key === "bedsMin" && l.BedroomsTotal == null && l.PropertyType !== "Land") ok = null;
    if (key === "bathsMin" && l.BathroomsTotalInteger == null && l.PropertyType !== "Land") ok = null;
    if (key === "sqftMin" && !l.LivingArea && l.PropertyType !== "Land") ok = null;
    if (key === "yearMin" && !d.YearBuilt && l.PropertyType !== "Land") ok = null;
    if (key === "noFloodZone" && d.FloodZone == null) ok = null;
    if ((key === "parkMax" || key === "awayBusy") && !d.PlacesKnown) ok = null;
    if (key === "keyword" && !ok && !kwKeys) ok = null;
    if (key === "motivated" && !motivatedKeys) ok = null;
    if ((key === "hoaMin" || key === "hoaMax" || key === "payMax") && hoaUnknown(l)) ok = null; // HOA not given or impossible
    if (key === "payMax" && d.LotRentMissing) ok = null; // lot rent amount not given
    if ((key === "floorPos" || key === "floorMin") && l.PropertyType === "Condo" && (!d.UnitFloor || floorInfo(l)?.conflict)) ok = null; // floor not given or doesn't fit
    out.push({ label: c.label, key: key === "viewKind" ? "view" : key === "floorMin" ? "floorPos" : key, ok });
  }
  // "Any of" filters (counties, home types, types of sale): show the ones the home meets, or all of them if none.
  const group = (k) => (k === "foreclosure" || k === "shortSale" || k === "auction" ? "sale" : k === "counties" || k === "types" ? k : null);
  return out.filter((x) => {
    const g = group(x.key);
    return !g || x.ok || !out.some((y) => group(y.key) === g && y.ok);
  });
}

// Words to mark on the listing page for a keyword search: "quoted phrases" stay together, like the server search.
export function keywordTerms(q) {
  const terms = [];
  String(q || "").replace(/"([^"]+)"|(\S+)/g, (_, phrase, word) => { const t = (phrase || word).trim(); if (t) terms.push(t); return ""; });
  return terms.slice(0, 8);
}
