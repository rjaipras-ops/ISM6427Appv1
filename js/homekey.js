// A stable key for a home, from its street address and ZIP, so tour reviews stay with the house
// across listings (a relisted home gets a new MLS number) and after it leaves the market.
// Shared by the browser (js/store.js, js/app.js) and the server (netlify/lib/reviews.mjs, seo.mjs).
//
//   "1234 SW Main Street #4B, Port St. Lucie, FL 34953"  ->  "1234 sw main st 4b 34953"
//   "1234 SW MAIN ST 4B" + "34953"                       ->  "1234 sw main st 4b 34953"
//   "1234 SW Main Street, Unit 4-B, Port St. Lucie 34953" ->  "1234 sw main st 4b 34953"

const SUFFIX = {
  street: "st", avenue: "ave", av: "ave", drive: "dr", road: "rd", boulevard: "blvd", court: "ct", lane: "ln", place: "pl",
  terrace: "ter", terr: "ter", circle: "cir", parkway: "pkwy", highway: "hwy", trail: "trl", square: "sq", cove: "cv",
  manor: "mnr", crossing: "xing", point: "pt", plaza: "plz", isle: "is", island: "is", landing: "lndg", ridge: "rdg",
};
const DIRECTION = { north: "n", south: "s", east: "e", west: "w", northeast: "ne", northwest: "nw", southeast: "se", southwest: "sw" };
const ORDINAL = /^(\d+)(st|nd|rd|th)$/;
const MARK = new Set(["#", "unit", "apt", "apartment", "ste", "suite", "bldg", "building"]); // what follows is the unit
const ENDS = new Set([...Object.values(SUFFIX), "way", "loop", "run", "path", "pass", "walk", "row", "trace", "trce", "bend", "glen", "mews", "causeway"]);
const DIRS = new Set(Object.values(DIRECTION));

// (The ZIP is looked for after the house number: "33139 Ocean Dr" has none.)
const zipIn = (text, zip) => String(zip || "").match(/\b(\d{5})\b/)?.[1] || zipOf(String(text).replace(/^\s*\d+/, ""));
const zipOf = (text) => (text.match(/\b(\d{5})(?:-\d{4})?\s*$/) || text.match(/\b(3[2-4]\d{3})\b/) || [])[1];
// Towers count as buildings: "Tower 2", "Tower B", "North Tower" (but not the street in "4090 Tower Pointe Way").
const HOUSES = new Set(["bldg", "building", "tower", "twr"]);
const NUMBER = { one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", ii: "2", iii: "3", iv: "4" };
const TOWER_ID = String.raw`(?:[a-z]?\d+[a-z]?|[a-z]|ii|iii|iv|one|two|three|four|five|six|north|south|east|west)`;
const PART = String.raw`(?:phase|wing|cluster|block|section|villa)`;
const MARKED = new RegExp(String.raw`^(?:#|(?:unit|apt|apartment|ste|suite|bldg|building|ph|penthouse)\b|(?:tower|twr) ${TOWER_ID}\b|(?:north|south|east|west|[nsew]) (?:tower|twr|bldg|building)\b|${PART} ${TOWER_ID}$)`, "i"), BARE = /^(?:[a-z]-?)?\d{1,4}(?:-?[a-z])?$/i;

/** The street line with its unit, also when the unit comes after a comma ("100 Ocean Dr, Bldg 2, Unit 4B, Miami") or first. */
export function streetLine(text) {
  // ("Bldg #2", "Building No. 2", "BLDG-2", "Building: 2", "Tower2": the building's number, not a unit)
  const seg = String(text || "").replace(/\b(bldg|building|tower|twr)(?=\d)/gi, "$1 ").replace(/(\b(?:north|south|east|west|[nsew]) )?\b(bldg|building|tower|twr)\b(?:[\s.:#-]+|$)(?:no\b\.?\s*(?=\d))?/gi, (m, dir = "", b) => `${dir}${b}${dir && /#/.test(m) ? " #" : " "}`).split(",").map((x) => x.trim());
  if (MARKED.test(seg[0]) && /^\d/.test(seg[1] || "")) seg.splice(0, 2, `${seg[1]} ${seg[0]}`);
  let line = seg[0];
  for (const x of seg.slice(1)) { if (MARKED.test(x)) line += ` ${x}`; else if (BARE.test(x)) line += ` #${x}`; else break; }
  return line;
}

// "4B", "4-B" and "4 B" are one unit; "3 4" (building 3, unit 4) isn't unit 34.
const tight = (words) => words.map((w) => (w === "penthouse" ? "ph" : w.replace(/^0+(?=\d)/, ""))).reduce((out, w) => {
  const last = out[out.length - 1];
  if (last && ((/^\d+$/.test(last) && /^[a-z]$/.test(w)) || (/^(?:[a-z]|ph)$/.test(last) && /^\d/.test(w)))) out[out.length - 1] = last + w; else out.push(w);
  return out;
}, []);
const looksUnit = (w) => /\d/.test(w) || w === "ph" || w === "penthouse" || /^[a-z]$/.test(w);

// "100 Ocean Dr Bldg 2" and "100 Ocean Dr North Tower" say which building, not which unit.
const onlyBuilding = (line) => /\b(?:(?:bldg|building|tower|twr)\s*\w+|(?:north|south|east|west|[nsew]) (?:bldg|building|tower|twr))\s*$/i.test(line) && !/#|\b(?:unit|apt|apartment|ste|suite|ph|penthouse)\b/i.test(line);
const isStreetEnd = (x) => Boolean(SUFFIX[x]) || ENDS.has(x) || x === "a1a";

/**
 * The parts of a home's address: { num, street, unit, zip, street and unit normalized }. `open`: the street line ends
 * like a street, so nothing in it says which unit ("878 Crystal Lake Drive", unlike "318 Mansfield H"). `bldg`: it only
 * says which building; `building`: which one ("2", "b", "north"), or "". Null when there is no house number.
 */
export function homeParts(address, zip) {
  const text = String(address || "");
  let w = streetLine(text).toLowerCase().replace(/\bu\.\s?s\.?(?=\s|$)/g, "us").replace(/#/g, " # ").replace(/([a-z])-(?=\d)/g, "$1").replace(/(\d)-([a-z])\b/g, "$1$2")
    .replace(/[^a-z0-9# ]/g, " ").split(/\s+/).filter(Boolean);
  if (!w.length || !/^\d+[a-z]?$/.test(w[0]) || /^0+$/.test(w[0])) return null;
  // "Ocean Dr North Tower" is "Ocean Dr Tower North". ("Main St E Building 4" is building 4 of Main St E.)
  const towerId = (x) => new RegExp(`^${TOWER_ID}$`).test(x || ""), isTower = (x) => x === "tower" || x === "twr";
  for (let i = 3; i < w.length; i++) {
    const dir = w[i - 1], full = Boolean(DIRECTION[dir]);
    if (HOUSES.has(w[i]) && (full || DIRS.has(dir)) && w.slice(1, i - 1).some(isStreetEnd) && ((full && isTower(w[i])) || !towerId(w[i + 1]))) [w[i - 1], w[i]] = [w[i], dir];
  }
  const tower = (x, i) => isTower(x) && w.slice(1, i).some(isStreetEnd) && towerId(w[i + 1]);
  // Said outright: "#4B", "Unit 4B", "Bldg 2 Apt 4", "Tower 2 #4B".
  const marks = w.map((x, i) => i > 1 && (MARK.has(x) || tower(x, i) || (x === "no" && i > 2 && /^\d/.test(w[i + 1] || "")))), at = marks.indexOf(true);
  let unit = [], building = "";
  if (at > 0) {
    const groups = [[]];
    for (let i = at; i < w.length; i++) {
      if (marks[i]) { groups.push([]); continue; }
      const named = marks[i - 1] && HOUSES.has(w[i - 1]) ? NUMBER[w[i]] || w[i] : w[i];
      if (marks[i - 1] && HOUSES.has(w[i - 1])) building ||= named.replace(/^0+(?=\d)/, "");
      groups[groups.length - 1].push(named);
    }
    unit = groups.map(tight).filter((g) => g.length).reduce((out, g) => (/^[a-z]$/.test(out[out.length - 1] || "") && /^\d/.test(g[0]) ? [...out.slice(0, -1), out[out.length - 1] + g[0], ...g.slice(1)] : [...out, ...g]), []);
    w = w.slice(0, at);
  }
  w = w.map((x) => SUFFIX[x] || DIRECTION[x] || (ORDINAL.test(x) ? x.replace(ORDINAL, "$1") : x));
  // Numbered roads are written many ways: "US Highway 1", "US 1"; "State Road 7", "SR 7"; "N Highway A1A", "N A1A".
  let s = ` ${w.join(" ")} `.replace(/ us hwy (?=\d)/, " us ").replace(/ (?:state|st) rd (?=\d)/, " sr ").replace(/ county rd (?=\d)/, " cr ").replace(/ (?:hwy|state rd|sr) (?=a1a )/, " ");
  w = s.trim().split(" ");
  // The unit right after the street: "1515 E Broward Blvd 323", "3880 N A1A 604", "100 Ocean Dr N 4 B".
  let open = false;
  for (let i = 1; i < w.length; i++) {
    const road = w[i] === "a1a" || (/^\d+$/.test(w[i]) && (["us", "sr", "cr"].includes(w[i - 1]) || (w[i - 1] === "hwy" && (i === 2 || (i === 3 && DIRS.has(w[1]))))));
    const named = w.slice(1, i).some((x) => !DIRS.has(x));
    if (!road && !(ENDS.has(w[i]) && named)) continue;
    let j = i + 1;
    if (DIRS.has(w[j])) j++;
    const rest = w.slice(j);
    if (!rest.length) { open = true; break; }
    if (rest.length <= 3 && looksUnit(rest[0]) && !(ENDS.has(w[i]) && !road && w[i] === "hwy" && i <= 2)) {
      const bare = tight(rest);
      if (bare.join(" ") !== unit.join(" ")) unit = [...bare, ...unit];
      w = w.slice(0, j); open = true; break;
    }
  }
  if (!unit.length && new RegExp(`(?:phase|wing|cluster|block|section) ${TOWER_ID}$`).test(w.join(" ")) && w.slice(1, -2).some(isStreetEnd)) open = true; // "Ocean Dr Phase 2": which unit?
  return { num: w[0], street: w.slice(1).join(" "), unit: unit.join(" "), zip: zipIn(text, zip) || null, open: open && !unit.length, building, bldg: at > 0 && unit.length === 1 && onlyBuilding(streetLine(text)) };
}

/** Normalized key, or null when the address has no house number or no ZIP (not specific enough). */
export function homeKey(address, zip) {
  const p = homeParts(address, zip);
  return p?.zip ? [p.num, p.street, p.unit, p.zip].filter(Boolean).join(" ") : null;
}

/** A condo whose address doesn't say which unit: another listing at the same address may be a different home, so its
 *  reviews are never joined by address alone. */
export const unitUnknown = (type, address) => { const p = type === "Condo" ? homeParts(address) : null; return Boolean(p && (p.open || p.bldg)); };

/** Do two typed addresses mean the same home: house number, street, unit and (when both have one) ZIP? */
export function sameHome(a, b) {
  const [x, y] = [a, b].map((t) => homeParts(t)), m = x?.zip, n = y?.zip;
  return Boolean(x && y) && x.num === y.num && x.street === y.street && x.unit === y.unit && (!m || !n || m === n);
}

/** URL-safe form of a key, for /reviews/<slug>. */
export const homeSlug = (key) => (key ? key.replace(/\s+/g, "-") : null);

/**
 * The key a review belongs to: saved with the review, or worked out from its address (older reviews). Keys saved before
 * Dec 23, 2026 (no keyV) left out a unit written after a comma: read again from the address, never rewritten in storage.
 */
export function reviewHomeKey(r) {
  if (r.homeKey && r.keyV >= 2) {
    // (keyV 2, before Dec 24, 2026: "100 ocean dr tower 2 4b 33101" is "100 ocean dr 2 4b 33101" now)
    if (r.keyV > 2 || !/ (?:tower|twr) /.test(r.homeKey)) return r.homeKey;
    return homeKey(r.homeKey.slice(0, -6), r.homeKey.slice(-5)) || r.homeKey;
  }
  const fromAddress = homeKey(r.address, r.postalCode), m = String(r.homeKey || "").match(/^(\d+[a-z]? .+) (\d{5})$/);
  if (!m) return r.homeKey || fromAddress;
  const old = homeKey(m[1], m[2]) || r.homeKey, stem = old.slice(0, -5);
  return fromAddress?.startsWith(stem) && fromAddress.endsWith(m[2]) ? fromAddress : old;
}
