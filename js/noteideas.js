// "Help the next buyer?": what each sentence of a private tour note is about, worked out on this device by the rules below (no
// AI, nothing sent). Only a suggestion: the buyer sees the label, can change it, and picks what goes into the review form.
// English and Spanish. About the home, the street and the price, never the people (BLOCKED in js/nlsearch.js).
import { BLOCKED } from "./nlsearch.js";
import { reviewFrom } from "./journal.js";

export const NOTE = "note";
export const KINDS = { note: "Just a note", good: "Good point", odor: "Odor concern", noise: "Noise concern", size: "Size concern", condition: "Condition concern",
  layout: "Layout concern", light: "Light concern", cost: "Cost concern", other: "Other concern" };

const plain = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’]/g, "'");
// "The stairs are unsafe" is about the home; "it feels unsafe" and "an unsafe street" aren't.
const DANGER = /\b(?:(?:un)?safe(?:ly|r|st)?|dangerous|peligros[oa]s?|insegur[oa]s?)\b/g, PLACE = /\b(?:neighbou?r\w*|area|street|community|block|zona|barrio|vecin\w*|calle|comunidad|crimen?|crime)\b/;
const PART = /\b(?:stairs?|staircase|steps?|railings?|wiring|electric\w*|outlets?|deck|balcony|roof|ceiling|floors?|pool|driveway|dock|escaleras?|barandas?|barandilla|cables|electric\w*|enchufes?|balcon|techo|pisos?|piscina|muelle)\b/;
export const aboutPeople = (s) => { const t = plain(s); return BLOCKED.test(PART.test(t) && !PLACE.test(t) ? t.replace(DANGER, " ") : t); };

// Concerns, most telling first.
const BAD = [
  ["odor", /\b(smell(?:s|ed|y)?|odou?rs?|musty|mildew|stink(?:s|y)?|stench|cigarette|smok(?:e|y)|huele|olor(?:es)?|humedad|moho)\b/],
  ["noise", /\b(noise|noisy|loud|traffic|highway|airplanes?|planes|train|ruidos?|ruidos[oa]s?|trafico|autopista|aviones|tren)\b|\bbusy (?:street|road)\b|\bcalle transitada\b/],
  ["condition", /\b(stain(?:s|ed|ing)?|leak(?:s|y|ing|ed)?|mold|crack(?:s|ed)?|rust(?:y|ed)?|rot(?:s|ten|ting)?|water damage|damag(?:e|ed)|broken|outdated|dated|worn|needs? (?:work|repairs?|updating|paint|replacing)|dirty|peeling|manchas?|goteras?|grietas?|oxido|oxidad[oa]s?|rot[oa]s?|danad[oa]s?|anticuad[oa]s?|desgastad[oa]s?|suci[oa]s?|necesita (?:arreglos?|reparacion(?:es)?|pintura|trabajo))\b|\b(?:old|older|aging|viej[oa]s?) (?:roof|ac|a\/c|air conditioner|appliances?|windows?|kitchen|bathrooms?|oven|floors?|carpet|water heater|plumbing|techo|aire|ventanas|cocina|banos?|pisos?|horno)\b|\b(?:roof|ac|a\/c|appliances|windows|kitchen|bathrooms?|oven|floors?|carpet|water heater|plumbing) (?:is|are|looks?|seems?|feels?) (?:pretty |very |really |a bit |kind of )?(?:old|dated|bad|tired)\b|\b(?:techo|aire|cocina|banos?|pisos?|horno|ventanas) (?:es|esta|estan|se ven?|son) (?:muy |algo |un poco )?viej[oa]s?\b/],
  ["layout", /\b(awkward|choppy|cramped|weird layout|odd layout|bad layout|strange layout|no flow|mal distribuid[oa]s?|distribucion rara|incomod[oa]s?)\b/],
  ["light", /\b(dark|dim|gloomy|no (?:natural )?light|little (?:natural )?light|oscur[oa]s?|poca luz)\b/],
  ["size", /\b(small(?:er)?|tiny|narrow|tight|low ceilings?|no storage|little storage|not enough (?:space|room|storage|closets?)|pequen[oa]s?|chic[oa]s?|chiquit[oa]s?|estrech[oa]s?|poco espacio|techos bajos)\b/],
  ["cost", /\b(overpriced|too expensive|pricey|high (?:hoa|fees?|taxes)|(?:hoa|fees?|taxes) (?:is|are|seems?) (?:too |very |really )?high|expensive|car[oa]s?|cuotas? altas?|sobreprecio)\b/],
];
const GOOD = /\b(beautiful|gorgeous|lovely|love[ds]?|liked|(?:i|we) (?:really )?like|great|amazing|excellent|perfect|nice|bright|spacious|roomy|large|big(?:ger)?|huge|quiet|peaceful|clean|spotless|updated|renovated|remodeled|modern|new(?:er)?|well[- ](?:kept|maintained)|good|plenty|fresh|private|impressive|hermos[oa]s?|bonit[oa]s?|lind[oa]s?|bell[oa]s?|me encant(?:o|a|aron)|me gust(?:o|a|aron)|excelente|perfect[oa]s?|luminos[oa]s?|ampli[oa]s?|espacios[oa]s?|grandes?|tranquil[oa]s?|silencios[oa]s?|limpi[oa]s?|renovad[oa]s?|remodelad[oa]s?|modern[oa]s?|nuev[oa]s?|bien (?:cuidad|mantenid)[oa]s?|buen[oa]?s?)\b/;
const NO = /\b(no|not|never|without|zero|isn't|wasn't|aren't|weren't|didn't|doesn't|don't|couldn't|can't|hardly any|sin|nada de|ni|nunca|tampoco)\b(?:\W+\w+){0,3}\W*$/;
/** Does a word of `re` appear, and is it said to be missing? "yes", "no" (every time after a "no", "without"...) or null. */
function found(re, s) {
  let out = null;
  for (const m of s.matchAll(new RegExp(re.source, "g"))) { if (!NO.test(s.slice(0, m.index).split(/[,;.]|\b(?:but|pero)\b/).pop())) return "yes"; out = "no"; }
  return out;
}

/** The label a sentence probably deserves (a key of KINDS). "note" when it isn't clear, or it's about people. */
export function suggest(sentence) {
  const s = plain(sentence).replace(/^(?:outside|living room|kitchen|bedrooms|bathrooms|street and noise|exterior|sala|cocina|habitaciones|banos|calle y ruido): /, "");
  if (aboutPeople(s)) return NOTE;
  const good = found(GOOD, s), bads = BAD.map(([k, re]) => [k, found(re, s)]).filter(([, f]) => f);
  const bad = bads.find(([, f]) => f === "yes")?.[0];
  if (bad && good === "yes") return NOTE; // "beautiful kitchen but an old roof": both, so theirs to say
  if (bad) return bad;
  if (good === "yes") return "good";
  if (good === "no") return /quiet|tranquil|silencios/.test(s) ? "noise" : /bright|luminos/.test(s) ? "light" : /\bbig|large|spacious|roomy|grande|ampli|espacios/.test(s) ? "size" : /clean|limpi|updated|renovated|kept|cuidad/.test(s) ? "condition" : "other";
  return bads.some(([k]) => k !== "cost") ? "good" : NOTE; // "no smell", "didn't hear any traffic"
}

// Taps of the review form ("What stood out?", js/reviewer.js) that say the same as a sentence with that label.
const TAPS = [
  ["good", /\b(natural light|bright|luminos[oa]s?|mucha luz)\b/, "Great natural light"], ["good", /\b(good|great|nice|perfect) (?:layout|floor ?plan|flow)\b|\bbuena distribucion\b/, "Good layout"],
  ["good", /\b(?:bigger|larger) than\b|\bmas (?:grande|ampli[oa]) (?:de|que)\b/, "Bigger than expected"], ["good", /\bwell[- ](?:kept|maintained)\b|\bspotless\b|\bbien (?:cuidad|mantenid)[oa]\b/, "Well kept"],
  ["good", /\b(storage|closets?|pantry|almacenamiento)\b/, "Good storage"], ["good", /\bviews?\b|\bvistas?\b/, "Great view"], ["good", /\bquiet (?:street|road|block)\b|\bcalle (?:muy )?tranquila\b/, "Quiet street"],
  ["light", /./, "Dark inside"], ["layout", /./, "Awkward layout"], ["size", /\b(small(?:er)?|tiny|pequen[oa]s?|chic[oa]s?|chiquit[oa]s?)\b/, "Smaller than expected"],
  ["condition", /\bwater (?:damage|stains?)\b|\bleak|\bgoteras?\b/, "Signs of water damage"], ["condition", /\b(needs?|necesita|broken|rot[oa]|damaged|danad[oa])\b/, "Needs repairs"],
  ["odor", /./, "Strong odors"], ["noise", /\b(traffic|road|street|highway|cars?|trucks?|trafico|calle|autopista|carros?)\b/, "Road noise"],
];
export const tapsFor = (text, kind) => TAPS.filter(([k, re]) => k === kind && re.test(plain(text))).map(([, , t]) => t);

const LINE = 140; // the review form's one-line fields
/** What someone chose, [{ text, kind }], as the review form's fields. Each sentence goes in once. */
export function shareReview(tour, items, opts = {}) {
  const pre = reviewFrom(tour, items.map((x) => x.text), opts);
  const first = items.findIndex((x) => x.text.trim() === pre.title), rest = items.filter((_, i) => i !== first || !pre.title);
  const line = (test) => { // the ones that fit in one line together; the others stay in the details
    let out = "";
    for (const x of rest) if (!x.used && test(x.kind) && (out ? out.length + 1 : 0) + x.text.length <= LINE) { out += (out ? " " : "") + x.text; x.used = true; }
    return out;
  };
  for (const x of rest) x.used = false;
  const pros = line((k) => k === "good"), cons = line((k) => k !== "good" && k !== NOTE);
  return { ...pre, pros, cons, body: reviewFrom(tour, rest.filter((x) => !x.used).map((x) => x.text), { whole: true }).body,
    tags: [...new Set(items.flatMap((x) => tapsFor(x.text, x.kind)))] };
}
