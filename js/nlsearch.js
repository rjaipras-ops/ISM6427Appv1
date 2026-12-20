// Plain-English search: turns a typed request such as "3 bedrooms, no HOA, pool under 500k in
// Boca Raton" into the site's normal filters. This is pattern matching, not AI: it recognises
// common phrases and reports back exactly what it understood and what it skipped.

import { OPT_KEYS } from "./filters.js";

const SQFT_PER_ACRE = 43560;
const WORD_NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, a: 1, single: 1 };
// One spelling for common abbreviations, applied to both the search and the listing ("ft lauderdale",
// "port saint lucie", "pt st lucie" all match the feed's "Fort Lauderdale" / "Port St. Lucie").
const CANON = { saint: "st", ft: "fort", pt: "port", mt: "mount" };
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim()
  .split(" ").map((w) => CANON[w] || w).join(" ");
const money = (n) => n >= 1e6 ? `$${(n / 1e6).toFixed(2).replace(/\.?0+$/, "")}M` : n >= 1000 ? `$${Math.round(n / 1000)}K` : `$${n}`;

// "$500k", "500,000", "1.2m", "1.2 million", "450 thousand"
const MONEY = String.raw`\$?\s?(\d[\d,]*(?:\.\d+)?)\s?(k|m|mm|mil|million|thousand|grand)?\b`;
function toMoney(num, unit, { assumeThousands = false } = {}) {
  let n = parseFloat(String(num).replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  const u = (unit || "").toLowerCase();
  if (u === "k" || u === "thousand" || u === "grand") n *= 1e3;
  else if (u) n *= 1e6;
  else if (assumeThousands && n < 10000) n *= 1e3; // "under 500" about a home price means $500,000
  return Math.round(n);
}

// Searching by who lives somewhere (or by safety) isn't something a brokerage site may do.
export const BLOCKED = /\b(safe(st|r)?|safety|(low |no |high )?crime|dangerous|sketchy|ghetto|family[- ]friendly|good for (families|kids|children)|no (kids|children)|adults? only|kid[- ]friendly|(white|black|hispanic|latino|asian|jewish|christian|muslim|catholic|ethnic|immigrant|gay|lgbtq?|english[- ]speaking)( \w+)? (people|neighbou?rs?|neighbou?rhoods?|areas?|families|communit(y|ies)|residents)|church(es)?|synagogues?|mosques?|temples?)\b/;

const FEATURES = [
  // [pattern, filter key, label]
  [/\b(private |swimming |heated |salt ?water )?pool\b/, "pool", "Pool"],
  [/\b(water ?front|on the water|canal ?front|lake ?front|ocean ?front|river ?front|bay ?front|intracoastal|on (a |the )?(canal|lake|river|bay))\b/, "waterfront", "Waterfront"],
  [/\b(ocean|gulf) access\b|\bno fixed bridges?\b/, "oceanAccess", "Ocean access"],
  [/\b(boat )?dock\b|\bboat (slip|lift)\b/, "boatDock", "Boat dock"],
  [/\bgolf( course| community)?\b/, "golf", "Golf community"],
  [/\bgated( community)?\b|\bguard gated?\b/, "gated", "Gated community"],
  [/\bfire ?place\b/, "fireplace", "Fireplace"],
  [/\b(impact|hurricane)( resistant)? (windows?|glass|doors?)\b/, "impactWindows", "Impact windows"],
  [/\bsolar( panels?| power(ed)?)?\b/, "solar", "Solar panels"],
  [/\b(ev|electric (car|vehicle)) charg(er|ing)\b/, "ev", "EV charging"],
  [/\b(new construction|newly built|brand new|new build)\b/, "newConstruction", "New construction"],
  [/\b(motivated|eager|desperate|serious) (sellers?|owners?)\b|\bmust sell\b|\bbring (all )?offers\b|\bpriced to sell\b/, "motivated", "Motivated seller wording"],
  [/\b(below|under) (market|area|value|comps?)\b|\bunder ?priced\b|\bgood deals?\b|\bbargains?\b|\bpriced (low|well)\b/, "belowArea", "Priced below area"],
  [/\b(no|not|exclude|hide|without) (overpriced|over priced)\b|\bnot overpriced\b|\brealistic(ally)? priced\b/, "hideOverpriced", "Hiding likely overpriced"],
  [/\b(price (reduced|reduction|cut|drop)s?|reduced price|reduced)\b/, "priceReduced", "Price reduced"],
  [/\bopen house\b/, "openHouse", "Open house"],
  [/\b(foreclosures?|bank owned|reo)\b/, "foreclosure", "Foreclosure"],
  [/\bshort sales?\b/, "shortSale", "Short sale"],
  [/\b(pet|dog|cat)[- ]friendly\b|\b(allows?|accepts?|permits?|welcomes?|ok with|okay with) (pets|dogs|cats|a dog|a cat|my dogs?|my cats?)\b|\b(pets|dogs|cats) (allowed|ok|okay|welcome|permitted)\b/, "petsOk", "Pets allowed (description)"],
  [/\b(rentals?|leasing|renting) (allowed|permitted|ok)\b|\b(can|could) (i |we )?(rent|lease)( it)?( out)?\b|\brent (it )?out\b|\binvestor[- ]friendly\b|\bno (rental|leasing) restrictions?\b|\b(rent|lease) (right away|immediately)\b/, "rentalsOk", "Rentals allowed (description)"],
  [/\b((fha|va|conventional) )?assumable( (fha|va|conventional|low[- ]rate|low interest|\d+(\.\d+)? ?%))*( (loans?|mortgages?|rates?|financing))?\b|\bassum(e|ing|ption of) (the |a |an |their |seller s |sellers |existing )*(low[- ]rate |fha |va )*(loans?|mortgages?)\b|\b(take|taking) over (the |a |their |seller s |sellers |existing )*(low[- ]rate |fha |va )*(loans?|mortgages?)\b|\b(hipoteca|pr stamo|prestamo|cr dito|credito) asumible\b|\basumir (la |el )(hipoteca|pr stamo|prestamo)\b/, "assumable", "Assumable loan (description)"],
  [/\b(virtual|3d) tour\b/, "virtualTour", "Virtual tour"],
  [/\b(water|ocean|lake|golf|city|skyline|bay) views?\b|\bwith (a )?views?\b/, "view", "Has a view"],
  [/\b(cbs|concrete block)( construction)?\b/, "cbs", "CBS construction"],
  [/\b(short term rentals?|airbnb|vrbo|str allowed)\b/, "str", "Short-term rentals allowed"],
  [/\b(central (air|a c|ac)|air conditioning)\b/, "centralAir", "Central air"],
  [/\bbasement\b/, "basement", "Basement"],
];

const TYPES = [
  [/\bsingle[- ]family( homes?| houses?)?\b|\bdetached (homes?|houses?)\b/, "Single Family"],
  [/\bcondos?\b|\bcondominiums?\b|\bapartments?\b/, "Condo"],
  [/\btown ?(houses?|homes?)\b|\bvillas?\b/, "Townhouse"],
  [/\b(duplex(es)?|triplex(es)?|fourplex|quadplex|multi[- ]?family|investment propert(y|ies)|income propert(y|ies)|rental propert(y|ies))\b/, "Multi-Family"],
  [/\b(mobile|manufactured)( homes?)?\b/, "Mobile/Manufactured"],
  [/\b(vacant|empty|buildable|building|residential) (land|lots?|parcels?)\b|\b(land|lots?) for sale\b|\bvacant\b|\bland\b/, "Land"],
];

const SHORT_NAMES = [
  [/\bpsl\b/, "Port St. Lucie"], [/\bwpb\b/, "West Palm Beach"], [/\bpbg\b/, "Palm Beach Gardens"], [/\b(ftl|fort laud|ft laud)\b/, "Fort Lauderdale"],
  [/\bdelray\b/, "Delray Beach"], [/\bboynton\b/, "Boynton Beach"], [/\bpompano\b/, "Pompano Beach"], [/\bdeerfield\b/, "Deerfield Beach"],
  [/\bhallandale\b/, "Hallandale Beach"], [/\bdania\b/, "Dania Beach"], [/\bsunny isles\b/, "Sunny Isles Beach"], [/\bjensen\b/, "Jensen Beach"],
  [/\bvero\b/, "Vero Beach"], [/\bboca\b/, "Boca Raton"], [/\bpembroke\b/, "Pembroke Pines"], [/\bpalm beach gardens\b/, "Palm Beach Gardens"],
];

const STOP = new Set(("find show me give get see list listings listing homes home houses house properties property places place for sale with and a an the in that have has having i we want need looking look search "
  + "please at least or more of to near around is are which any some all my our us on it this these those something anything be can you would like there who where do does also but only just "
  + "really nearby close by within miles neighborhood neighbourhood community communities area areas payment payments story stories built bedroom bedrooms bathroom bathrooms nice good great if even better must required requires essential not no without minimum maximum max min under over above below than less up price priced cost costs asking "
  // Spanish filler words (the Spanish site sends the same box here)
  + "casa casas hogar vivienda viviendas propiedad propiedades con en de del la el los las un una unos unas para que quiero queremos busco buscamos buscando necesito y o mi mis por venta "
  // never a description keyword: the buyer's own age or situation
  + "am im senior seniors retired retiree retirees elderly older old young age").split(" "));

// "Nice to have" wording: features in that part of the request become Optional (filters.js OPT_KEYS), so they
// rank homes instead of removing them. Matched on the cleaned text (apostrophes and accents become spaces).
const OPT_RE = /\b(?:would be (?:nice|great|good|ideal|a plus|a bonus)|(?:it )?d be nice|nice to have|nice if|ideally|preferably|preferred|i d prefer|if possible|optional(?:ly)?|bonus(?! rooms?\b)(?: if| points)?|a plus|plus if|even better(?: if)?|not (?:a )?must|not (?:a )?deal ?breaker|not required|not necessary|maybe|(?<!only )if (?:it )?(?:has|comes with)|opcional(?:es|mente)?|idealmente|de preferencia|preferiblemente|si es posible|ser a (?:bueno|ideal)|no es necesario|no es obligatorio)\b/;
const MUST_RE = /\b(?:must|need|needs|required|requires|has to|have to|essential|necesito|obligatori)/;
const prep = (text) => ` ${String(text || "").toLowerCase().replace(/[^a-z0-9 $,./+%\-]/g, " ").replace(/(\d),(?=\d{3})/g, "$1").replace(/,/g, " ").replace(/\s+/g, " ")} `
  .replace(/(?<!\bsq\.? ?)\b(saint|ft|pt|mt)\b\.?/g, (w, a) => CANON[a]);
/** The parts of a request that are "nice to have". "pool, ideally a dock and impact windows" -> [" a dock and impact
 *  windows "]; "pool, a dock would be nice" -> [" a dock "]; "nice to have: dock, solar" -> [" dock ", " solar "]. */
export function optionalParts(text) {
  const out = [];
  let more = false; // the clauses after "nice to have:" / "ideally a dock," keep listing optional features
  for (const raw of String(text || "").split(/[,;!?\n:]|\.(?!\d)|\bbut\b|\bpero\b/i)) {
    const c = prep(raw), m = c.match(OPT_RE);
    if (m) {
      const before = c.slice(0, m.index), after = c.slice(m.index + m[0].length);
      const filler = (x) => x.replace(/\b(to|have|get|find|having|if|it|has|had|a|an|the|for|with|also|too|tener|con|si)\b/g, " ").replace(/[^a-z]/g, "");
      if (filler(after).length >= 3) { out.push(after); more = true; }
      else { if (filler(before).length >= 3) out.push(before); more = !filler(before).length; }
    } else if (more && !MUST_RE.test(c) && !/\d/.test(c)) out.push(c);
    else more = false;
  }
  return out;
}

/**
 * @param {string} text  what the user typed
 * @param {{cities?: string[], counties?: string[]}} places  names present in the listings
 * @returns {{patch: object, understood: string[], skipped: string[], blocked: boolean, isPrompt: boolean}}
 */
export function parseSearch(text, { cities = [], counties = [] } = {}) {
  // Keep $ , . / + - (they matter for "$3,000/mo" and "55+"); everything else becomes a space.
  // Same abbreviations as the listings; "w palm beach" / "n miami" style directions spelled out.
  let t = prep(text)
    .replace(/\b(w|n|s|e)\.? (?=(palm|miami|lauderdale|fort|boca|hollywood|delray|jupiter|naples|palm beach))/g, (m, d) => ({ w: "west ", n: "north ", s: "south ", e: "east " })[d]);
  // A place name as typed; not part of a longer hyphenated name ("Miami" in "Miami-Dade") and not a county.
  const placeRe = (name, tail = "") => new RegExp(`\\b${norm(name).split(" ").join("[ .\\-]+")}\\.?${tail}(?![a-z0-9-])${tail ? "" : "(?!\\s+county)"}`);
  const patch = {}, understood = [], skipped = [];
  let filterHits = 0;
  // Replace the first match of `re` with a space and return the match (so text isn't read twice).
  let last = ""; // the text the latest take() matched, so a filter knows which words it came from
  const take = (re) => { const m = t.match(re); if (m) { t = t.replace(m[0], " "); last = m[0]; } return m; };
  const hits = [];
  const hit = (obj, label) => { Object.assign(patch, obj); hits.push({ keys: Object.keys(obj), at: last.trim(), i: understood.length }); understood.push(label); filterHits++; };
  const optParts = optionalParts(text);
  t = t.replace(new RegExp(OPT_RE.source, "g"), " "); // "ideally", "would be nice" aren't description keywords

  let m;
  const blocked = BLOCKED.test(t);
  if (blocked) t = t.replace(new RegExp(BLOCKED.source, "g"), " ");
  // The buyer describing their own (or family's) age is not a search filter: drop it, so "I'm over 55"
  // isn't read as a price and "I'm a senior" doesn't become a keyword or a 55+ filter.
  t = t.replace(/\b(?:i m|im|i am|we re|we are|my (?:wife|husband|partner|parents?|mom|dad|mother|father) (?:is|are))\s+(?:a |an )?(?:over |almost |nearly )?(?:\d{2}(?: years old| yrs old)?|seniors?|retired|retirees?|older|elderly)\b/g, " ")
    .replace(/\b(?:over|55 and over|55 and older) ?(?:55)? (?=communit|homes? |housing|condos? |developments?)/g, (s) => (/55/.test(s) ? "55 plus " : s))
    .replace(/\bover (?:55|60|62|65)(?! ?(?:k|thousand|grand|\d|,))\b(?!\s*(?:communit|homes?|housing|condos?|developments?))/g, " ");

  // ----- commute: "within 30 minutes of downtown Miami", "20 minute drive to Boca Raton" -----
  if ((m = take(/\b(?:within|under|less than|up to|max(?:imum)?)?\s?(\d{1,2}|half an hour|an hour)\s?(?:min(?:ute)?s?|mins)?\s?(drive|driving|bike|biking|walk|walking)?\s?(?:of|from|to)\s+([a-z][a-z0-9 .'-]{2,40}?)(?=\s*(?:$|,|\band\b|\bwith\b|\bunder\b))/))) {
    const raw = m[1] === "half an hour" ? 30 : m[1] === "an hour" ? 60 : Number(m[1]);
    const min = [10, 15, 20, 30, 45, 60].reduce((a, b) => (Math.abs(b - raw) < Math.abs(a - raw) ? b : a)); // the commute control's choices
    const mode = /bik/.test(m[2] || "") ? "bike" : /walk/.test(m[2] || "") ? "walk" : "drive";
    const place = m[3].trim().replace(/^(my |the )/, "").replace(/\b[a-z]/g, (c) => c.toUpperCase());
    if (/^(beach|beaches|ocean|water)$/i.test(place)) skipped.push("near the beach (distance to the beach isn't available yet)");
    else if (raw >= 5 && raw <= 90 && place.length >= 3) hit({ commuteQ: place, commuteMin: min, commuteMode: mode }, `Within ${min} min ${mode === "drive" ? "drive" : mode === "bike" ? "bike ride" : "walk"} of ${place}`);
  }


  // ----- location: ZIP, city, county (before numbers are read as prices) -----
  // Cities first, longest name first, so "Port St. Lucie" isn't read as St. Lucie County and
  // "West Palm Beach" isn't read as Palm Beach.
  if ((m = take(/\b(3[0-4]\d{3})\b/))) { patch.q = m[1]; understood.push(`ZIP ${m[1]}`); }
  if (!patch.q) {
    const city = [...cities].filter((c) => c && c.length > 2).sort((a, b) => b.length - a.length).find((c) => placeRe(c).test(t));
    if (city) { t = t.replace(placeRe(city), " "); patch.q = city; understood.push(city); }
  }
  // Short names locals use ("Delray", "PSL", "WPB"), when the full name is in the listings.
  if (!patch.q) {
    for (const [re, full] of SHORT_NAMES) {
      const real = cities.find((c) => norm(c) === norm(full));
      if (real && re.test(t)) { t = t.replace(re, " "); patch.q = real; understood.push(real); break; }
    }
  }
  for (const c of [...counties].sort((a, b) => b.length - a.length)) {
    const n = norm(c);
    if (!n) continue;
    // "Palm Beach" alone is the town; the county needs the word "county".
    const tail = n === "palm beach" || n === "martin" ? " county" : "( county)?";
    const re = n === "miami dade" ? /\b(miami[ -]dade|dade)( county)?(?![a-z0-9])/ : placeRe(c, tail);
    if (re.test(t)) {
      t = t.replace(re, " ");
      patch.counties = [...(patch.counties || []), c]; understood.push(`${c} County`); filterHits++;
    }
  }

  // ----- HOA (before the monthly payment, so "HOA under 400 a month" isn't read as a payment) -----
  const PER_MONTH = String.raw`(?:\s?(?:\/|per |a |each )\s?(?:mo|month)\b)?`;
  if (take(/\b(no|without|zero|w o)( an| any| monthly)? (hoa|h o a|association|condo|maintenance)( fees?| dues)?\b|\bhoa free\b|\bno fees?\b/)) hit({ hoaMax: 0 }, "No HOA fee");
  else if ((m = take(new RegExp(String.raw`\b(?:low |cheap )?(?:hoa|association|condo fees?|maintenance)(?: fees?| dues)?\s?(?:is |of )?(?:under|below|less than|up to|max(?:imum)?(?: of)?|no more than)\s?${MONEY}${PER_MONTH}`)))) {
    const n = toMoney(m[1], m[2]); if (n != null) hit({ hoaMax: n }, `HOA up to ${money(n)}/mo`);
  } else if (take(/\blow (hoa|association|condo|maintenance)( fees?| dues)?\b/)) hit({ hoaMax: 300 }, "HOA up to $300/mo");

  // ----- monthly payment -----
  if ((m = take(new RegExp(String.raw`(?:payment|monthly)?\s?(?:under|below|less than|up to|max(?:imum)?(?: of)?|no more than)?\s?${MONEY}\s?(?:\/|per |a |each )?\s?(?:mo|month|monthly)\b(?: payment)?`)))
    || (m = take(new RegExp(String.raw`\b(?:monthly payments?|payments?|monthly)\s(?:of |is |around |at )?(?:under|below|less than|up to|max(?:imum)?(?: of)?|no more than)\s?${MONEY}`)))) {
    const n = toMoney(m[1], m[2]);
    if (n) hit({ payMax: n }, `Payment up to $${n.toLocaleString("en-US")}/mo`);
  }

  // ----- beds / baths -----
  const NUM = String.raw`(\d+(?:\.\d)?|one|two|three|four|five|six)`;
  const num = (s) => WORD_NUM[s] ?? parseFloat(s);
  if ((m = take(/\b(\d)\s?\/\s?(\d)(?:\.5)?\b/))) hit({ bedsMin: +m[1], bathsMin: +m[2] }, `${m[1]}+ beds, ${m[2]}+ baths`);
  if ((m = take(new RegExp(String.raw`\b${NUM}\s?\+?\s?(?:or more )?(?:bed ?rooms?|beds?|br|bd|bdrm)s?\b`)))) { const n = Math.floor(num(m[1])); if (n >= 1 && n <= 10) hit({ bedsMin: n }, `${n}+ beds`); }
  if ((m = take(new RegExp(String.raw`\b${NUM}\s?\+?\s?(?:or more )?(?:full )?(?:bath ?rooms?|baths?|ba)\b`)))) { const n = Math.floor(num(m[1])); if (n >= 1 && n <= 10) hit({ bathsMin: n }, `${n}+ baths`); }

  // ----- size, lot, year, garage, stories -----
  const SQ = String.raw`(?:sq\.? ?ft\.?|sqft|square (?:feet|foot)|sf)`;
  if ((m = take(new RegExp(String.raw`\b(under|below|less than|up to|max(?:imum)?)\s?(\d[\d,]{2,})\s?${SQ}`)))) { const n = +m[2].replace(/,/g, ""); hit({ sqftMax: n }, `Up to ${n.toLocaleString("en-US")} sq ft`); }
  else if ((m = take(new RegExp(String.raw`\b(?:over|above|more than|at least|min(?:imum)?)?\s?(\d[\d,]{2,})\s?\+?\s?${SQ}`)))) { const n = +m[1].replace(/,/g, ""); hit({ sqftMin: n }, `${n.toLocaleString("en-US")}+ sq ft`); }
  if ((m = take(/\b(half|quarter|\d+(?:\.\d+)?|one|two|three|four|five)\s?\+?\s?(an )?acres?( lots?| parcels?| of land| property| properties)?\b/))) {
    const a = m[1] === "half" ? 0.5 : m[1] === "quarter" ? 0.25 : num(m[1]);
    if (a > 0) hit({ lotMin: Math.round(a * SQFT_PER_ACRE) }, `Lot ${a}+ acre${a > 1 ? "s" : ""}`);
  }
  if (patch.lotMin == null && take(/\b(on |with |some |large |lots of )?(acreage|acres)\b/)) hit({ lotMin: SQFT_PER_ACRE }, "Lot 1+ acre");
  if (patch.lotMin == null && take(/\b(big|large|huge|oversized|deep|spacious) (lot|yard|back ?yard|property)\b/)) hit({ lotMin: 10890 }, "Lot ¼+ acre");
  if ((m = take(/\b(?:built|constructed)?\s?(after|since|newer than|in or after|from)\s((?:19|20)\d{2})\b/))) hit({ yearMin: +m[2] }, `Built ${m[2]} or later`);
  if ((m = take(/\b(?:built|constructed)?\s?(before|older than|prior to)\s((?:19|20)\d{2})\b/))) hit({ yearMax: +m[2] }, `Built ${m[2]} or earlier`);
  if ((m = take(new RegExp(String.raw`\b${NUM}\s?\+?[- ]?car garage\b`)))) { const n = Math.floor(num(m[1])); hit({ garageMin: n }, `${n}+ car garage`); }
  else if (take(/\bno garage\b/)) skipped.push("no garage");
  else if (take(/\bgarage\b/)) hit({ garageMin: 1 }, "Garage");
  if ((m = take(new RegExp(String.raw`\b(?:at least |min(?:imum)? (?:of )?)?${NUM}\s?\+?\s?(?:or more )?(?:photos|pictures|pics|fotos)\b`)))) { const n = Math.floor(num(m[1])); if (n > 0) hit({ photosMin: n }, `${n}+ photos`); }
  if (take(/\b(single|one|1)[- ]stor(y|ey)\b|\branch( style)?\b/)) hit({ stories: "single" }, "Single story");
  else if (take(/\b(two|2|three|3|multi)[- ]stor(y|ey)\b/)) hit({ stories: "multi" }, "Multi-story");

  // ----- unit floor (condos by their floor; townhouses and villas count as no units above) -----
  // "First floor master" is a bedroom, not a ground-floor unit.
  const ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
  const FL = String.raw`(\d{1,2}|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)(?:st|nd|rd|th)?`;
  const flNum = (s) => ORD[s] ?? +s;
  if ((m = take(new RegExp(String.raw`\b(?:on )?(?:the )?${FL} (?:floor|fl|level) (?:or |and )(?:higher|above|up)\b|\b(?:floor|level) (\d{1,2})\s?(?:\+|or higher|or above|and up)`)))) {
    const n = flNum(m[1] ?? m[2]); if (n >= 1 && n <= 100) hit({ floorMin: n }, `Floor ${n}+`);
  } else if ((m = take(new RegExp(String.raw`\babove the ${FL} (?:floor|level)\b`)))) {
    const n = flNum(m[1]) + 1; if (n <= 100) hit({ floorMin: n }, `Floor ${n}+`);
  }
  if ((m = take(new RegExp(String.raw`\b(?:on )?(?:the )?${FL} (?:floor|fl|level) (?:or |and )(?:lower|below|down)\b`)))) {
    const n = flNum(m[1]); if (n >= 1) hit({ floorMax: n }, `Floor ${n} or lower`);
  } else if ((m = take(new RegExp(String.raw`\bbelow the ${FL} (?:floor|level)\b`)))) {
    const n = flNum(m[1]) - 1; if (n >= 1) hit({ floorMax: n }, `Floor ${n} or lower`);
  }
  const TOP_RE = /\b(top|highest|uppermost) (floor|level)( units?)?\b|\bno (units?|one|body|neighbou?rs?|apartments?|condos?) (above|upstairs|over ?head)\b|\bnobody (above|upstairs)\b|\bsin (unidades|vecinos) arriba\b|\bu?ltimo piso\b/;
  let top = false;
  while (take(TOP_RE)) top = true; // "top floor, no units above" is one wish
  if (top) hit({ floorPos: "top" }, "No units above");
  else if (take(/\b(ground|first|1st|bottom)[- ](floor|level)\b(?! (master|primary|owner|bed|bedroom|suite|bath|guest|office|den|laundry))( units?)?|\bplanta baja\b|\bprimer piso\b/)) hit({ floorPos: "ground" }, "Ground floor");
  if (take(/\b(corner|end)[- ]units?\b|\bunidad (de )?esquina\b/)) hit({ corner: true }, "Corner unit");

  // ----- price -----
  const P = { assumeThousands: true };
  if ((m = take(new RegExp(String.raw`\b(?:between|from)\s?${MONEY}\s?(?:and|to|-)\s?${MONEY}`))) || (m = take(new RegExp(String.raw`${MONEY}\s?(?:to|-)\s?${MONEY}`)))) {
    let hi = toMoney(m[3], m[4], P), lo = toMoney(m[1], m[2] || m[4], P);
    if (lo && hi) { if (lo > hi) [lo, hi] = [hi, lo]; hit({ priceMin: lo, priceMax: hi }, `${money(lo)} to ${money(hi)}`); }
  } else {
    if ((m = take(new RegExp(String.raw`\b(?:under|below|less than|up to|max(?:imum)?(?: of| price)?|no more than|budget(?: of| is)?|cheaper than)\s?${MONEY}`)))) { const n = toMoney(m[1], m[2], P); if (n) hit({ priceMax: n }, `Up to ${money(n)}`); }
    if ((m = take(new RegExp(String.raw`\b(?:over|above|more than|at least|min(?:imum)?(?: of| price)?|starting at|from)\s?${MONEY}`)))) { const n = toMoney(m[1], m[2], P); if (n) hit({ priceMin: n }, `${money(n)} or more`); }
    if (patch.priceMax == null && patch.priceMin == null && (m = take(new RegExp(String.raw`(?:\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k|m|million|thousand)?|\b(\d[\d,]*(?:\.\d+)?)\s?(k|m|million|thousand))\b`)))) {
      const n = toMoney(m[1] ?? m[3], m[2] ?? m[4], P); if (n) hit({ priceMax: n }, `Up to ${money(n)}`);
    }
  }

  // ----- senior communities, flood zone, reviews, timing, status, sort -----
  if (take(/\b(no|not|non|exclude|without|hide)( a| in a| in)? ?(55 plus|over 55|55 ?\+?|55 and (over|older)|senior|age restricted|retirement)\s*(communit(y|ies)|homes?|housing)?(?![a-z0-9])/)) hit({ hideSenior: true }, "Hide 55+ communities");
  // Only when the buyer asks for an age-restricted community, never from the buyer describing their own
  // age ("I'm a senior", "I'm over 55", "for my retirement"): narrowing by the buyer's age is steering.
  else if (take(/\b(55 plus|55 ?\+|age restricted)\s*(communit(y|ies)|homes?|housing|condos?|developments?)?(?![a-z0-9])|\b(senior|retirement|over 55|55 and (over|older))\s+(communit(y|ies)|homes?|housing|condos?|developments?)\b/)) hit({ seniorOnly: true }, "55+ communities only");
  if (take(/\b(no|not|non|exclude|excluding|without|hide|skip)( an| the)? auctions?\b|\bnot (at |up for |sold at )?auction\b|\bsin subastas?\b/)) hit({ hideAuction: true }, "Hide auctions");
  else if (take(/\b(auctions?|auctioned|up for auction|sold at auction)( homes?| properties| listings)?\b|\bsubastas?\b/)) hit({ auction: true }, "Auctions only");
  if (take(/\b(not in|no|outside( of)?|out of|low risk|minimal)( a| the)? flood( zone| risk)?\b|\bflood zone x\b/)) hit({ noFloodZone: true }, "Not in a flood zone");
  // Parks and busy roads (OpenStreetMap parks, Florida DOT traffic counts). "Quiet" is about traffic only.
  if (take(/\b(across( the street)? from|next to|by|on|walk(ing distance)? to|steps (from|to))( a| the)? park\b/)) hit({ parkMax: 400 }, "Within ¼ mi of a park");
  else if (take(/\b(near|close to|close by|nearby|near by)( a| the)? parks?\b|\bparks? (nearby|near by|close by)\b|\bcerca de(l| un)? parque\b/)) hit({ parkMax: 800 }, "Within ½ mi of a park");
  if (take(/\bquiet (street|road|block|cul ?de ?sac)\b|\b(not|isn ?t|never) on a (busy|main|major) (street|road)\b|\baway from (traffic|busy roads?|main roads?|major roads?|the highway)\b|\bno (traffic|road) noise\b|\bcalle tranquila\b/)) hit({ awayBusy: true }, "Away from busy roads");
  if (take(/\b(with|has|have|having)( tour)? reviews?\b|\breviewed\b|\btour reviews?\b/)) hit({ reviewedOnly: true }, "Has tour reviews");
  if (take(/\b(listed|new) today\b|\blast 24 hours\b/)) hit({ domMax: 1 }, "Listed in the last day");
  else if (take(/\b(new listings?|newly listed|just listed|this week|last (7|seven) days|past week)\b/)) hit({ domMax: 7 }, "Listed in the last 7 days");
  else if (take(/\b(last|past) (30 days|month)\b|\bthis month\b/)) hit({ domMax: 30 }, "Listed in the last 30 days");
  if (take(/\b(pending|under contract)\b/)) hit({ statusPending: true }, "Include pending");
  // "price drop of 10%", "cut 15%+", "biggest price drops"
  if ((m = take(/\b(?:price )?(?:cut|drop|reduc\w*|down)\w* (?:of |by |at least )?(\d{1,2}) ?(?:%|percent)\+?(?: or more)?|\b(\d{1,2}) ?(?:%|percent)\+? (?:price )?(?:cut|drop|reduc\w*|off|below original)/))) {
    const n = Number(m[1] || m[2]); if (n > 0 && n < 80) hit({ cutMin: n, sort: "cutPct" }, `Price cut ${n}%+`);
  }
  // "biggest price drops" = sort by the cut; "with price cuts" = only homes that have one (and sort).
  if (take(/\b(biggest|largest|most|steepest) (price )?(cuts|drops|reductions)\b/)) hit({ sort: "cutPct" }, "Biggest price cuts first");
  else if (take(/\b(with|had|have|having|recent) (a |any )?price (cuts?|drops?|reductions?)\b|\bprice (cuts|drops|reductions)\b/)) hit({ sort: "cutPct", cutMin: patch.cutMin ?? 1 }, "Has a price cut");
  if (take(/\b(cheapest|lowest price(d)?|least expensive)\b/)) hit({ sort: "priceAsc" }, "Cheapest first");
  else if (take(/\b(most expensive|highest price(d)?|priciest)\b/)) hit({ sort: "priceDesc" }, "Most expensive first");
  else if (take(/\b(newest|most recent|latest)\b/)) hit({ sort: "newest" }, "Newest first");
  else if (take(/\b(biggest|largest)\b/)) hit({ sort: "sqft" }, "Largest first");

  // ----- schools: homes zoned for A- (or A/B-) rated public schools (Florida DOE grades) -----
  {
    const lvl = String.raw`(?:(elementary|middle|high) )?`;
    const all = /\ball (?:a|a rated|a-rated) schools\b|\ba schools all the way\b/;
    let sm;
    if (take(all)) hit({ schoolGrade: "A", schoolLevel: "all" }, "Zoned for A-rated elementary, middle and high schools");
    else if ((sm = take(new RegExp(String.raw`\b(?:an a|an "a"|a-rated|a rated|grade a|top-rated|top rated|best rated|highly rated|high-rated) ${lvl}schools?\b`)))) {
      hit({ schoolGrade: "A", ...(sm[1] ? { schoolLevel: sm[1] } : {}) }, `Zoned for an A-rated ${sm[1] || "elementary"} school`);
    } else if ((sm = take(new RegExp(String.raw`\b(?:good|great|b-rated|b rated|a or b(?: rated)?) ${lvl}schools?\b`)))) {
      hit({ schoolGrade: "B", ...(sm[1] ? { schoolLevel: sm[1] } : {}) }, `Zoned for an A- or B-rated ${sm[1] || "elementary"} school`);
    }
    t = t.replace(/\b(next to|near|close to|zoned for|in the zone for|with)\s+(?=\s)/g, " ");
  }

  // ----- views -----
  if (take(/\b(direct )?ocean ?(views?|front)\b|\bbeach ?front\b|\bview of the ocean\b/)) hit({ viewKind: "ocean" }, "Ocean view");
  else if (take(/\b(water|bay|intracoastal|lake|canal|river) views?\b/)) hit({ viewKind: "water" }, "Water view");
  else if (take(/\bgolf (course )?views?\b/)) hit({ viewKind: "golf" }, "Golf course view");
  else if (take(/\b(city|skyline) views?\b/)) hit({ viewKind: "city" }, "City / skyline view");

  // ----- home type -----
  for (const [re, type] of TYPES) if (take(re)) { patch.types = [...(patch.types || []), type]; understood.push(type); filterHits++; }

  // ----- features ("no pool" can't be filtered: say so rather than doing the opposite) -----
  for (const [re, key, label] of FEATURES) {
    const neg = new RegExp(String.raw`\b(no|not|without|w o)( a| an| any)? (?:` + re.source.replace(/^\\b/, "") + ")");
    if (take(neg)) {
      if (key === "pool") hit({ noPool: true }, "No pool");
      else skipped.push(`no ${label.toLowerCase()} (the site can only require a feature, not exclude it)`);
      while (take(re)); continue;
    }
    if (take(re)) hit({ [key]: true }, label);
  }

  // ----- "no special assessment", "without carpet": the site can't exclude these, and a keyword would
  // find exactly the listings that mention them, so say so instead -----
  while ((m = take(/\b(?:no|not|without|non|never)\s+(?:a |an |any )?([a-z][a-z-]*(?: [a-z][a-z-]*)?)/))) {
    const what = m[1].split(" ").filter((w) => !STOP.has(w)).join(" ");
    if (what) skipped.push(`no ${what} (the site can't exclude that)`);
  }

  // ----- whatever is left: search listing descriptions for it -----
  const rest = norm(t).split(" ").filter((w) => w && !STOP.has(w) && !/^\d+$/.test(w));
  if (rest.length && rest.length <= 4 && filterHits) { patch.keyword = rest.join(" "); understood.push(`Description mentions “${rest.join(" ")}”`); }
  else if (rest.length && filterHits) skipped.push(rest.join(" "));

  // ----- "would be nice": features from those parts are Optional (rank homes, don't remove them) -----
  if (optParts.length) {
    const opt = new Set();
    for (const h of hits) {
      const k = h.keys.find((x) => OPT_KEYS.includes(x) && patch[x] === true);
      if (k && h.at && optParts.some((p) => p.includes(h.at))) { opt.add(k); understood[h.i] += " (optional)"; }
    }
    if (opt.size) patch.opt = OPT_KEYS.filter((k) => opt.has(k)).join(",");
  }

  // `complete`: every part of the request became a filter, so there's nothing for the AI to add.
  const complete = filterHits > 0 && !skipped.length && !patch.keyword && !blocked;
  return { patch, understood, skipped, blocked, isPrompt: filterHits > 0 || blocked, complete, words: norm(text).split(" ").filter(Boolean).length };
}
