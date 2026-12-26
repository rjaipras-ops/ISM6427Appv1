// Plain-English search: turns a typed request such as "3 bedrooms, no HOA, pool under 500k in
// Boca Raton" into the site's normal filters. This is pattern matching, not AI: it recognises
// common phrases and reports back exactly what it understood and what it skipped.

import { OPT_KEYS, soldRange, HOME_TYPES } from "./filters.js";

const SQFT_PER_ACRE = 43560;
const WORD_NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twenty: 20, a: 1, an: 1, single: 1, dos: 2, tres: 3, cinco: 5, diez: 10 };
// One spelling for common abbreviations, applied to both the search and the listing ("ft lauderdale",
// "port saint lucie", "pt st lucie" all match the feed's "Fort Lauderdale" / "Port St. Lucie").
const CANON = { saint: "st", ft: "fort", pt: "port", mt: "mount" };
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim()
  .split(" ").map((w) => CANON[w] || w).join(" ");
const ES_NUM = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6 };
const money = (n) => n >= 1e6 ? `$${(n / 1e6).toFixed(2).replace(/\.?0+$/, "")}M` : n >= 1000 ? `$${Math.round(n / 1000)}K` : `$${n}`;

// "$500k", "500,000", "1.2m", "1.2 million", "450 thousand"
const MONEY = String.raw`\$?\s?(\d[\d,]*(?:\.\d+)?)\s?(k|m|mm|mil|million|thousand|grand)?\b`;
function toMoney(num, unit, { assumeThousands = false } = {}) {
  let n = parseFloat(String(num).replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  const u = (unit || "").toLowerCase();
  if (u === "k" || u === "thousand" || u === "grand" || (u === "mil" && n >= 20)) n *= 1e3; // "300 mil" is Spanish for 300,000; "1.2 mil" is 1.2 million
  else if (u) n *= 1e6;
  else if (assumeThousands && n < 10000) n *= 1e3; // "under 500" about a home price means $500,000
  return Math.round(n);
}

// Searching by who lives somewhere (or by safety) isn't something a brokerage site may do.
const PEOPLE_EN = String.raw`white|black|hispanic|latin[oa]|asian|jewish|christian|muslim|catholic|ethnic|immigrant|foreign|gay|lgbtq?|english[- ]speaking|cuban|haitian|mexican|colombian|venezuelan|brazilian|puerto rican|dominican|jamaican|russian|chinese`;
const PEOPLE_ES = String.raw`blanc[oa]s?|negr[oa]s?|hispan[oa]s?|latin[oa]s?|asiatic[oa]s?|judi[oa]s?|cristian[oa]s?|musulman(?:es|a|as)?|catolic[oa]s?|inmigrantes?|extranjer[oa]s?|gays?|cuban[oa]s?|haitian[oa]s?|mexican[oa]s?|colombian[oa]s?|venezolan[oa]s?|brasilen[oa]s?|puertorriquen[oa]s?|dominican[oa]s?|jamaiquin[oa]s?|rus[oa]s?|chin[oa]s?`;
// ("seguro" alone is insurance, and "puerta segura" a lock: in Spanish only a place or the people make it about safety.)
const PLACE_ES = String.raw`(?:zona|area|barrio|vecindario|vecindad|comunidad|ciudad|calle|cuadra|colonia|lugar|sector|urbanizacion)s?`;
export const BLOCKED = new RegExp(String.raw`\b(?:(?:un)?safe(?:st|r|ly)?|safety|(?:low |no |high )?crimes?|criminals?|dangerous|sketchy|ghetto|family[- ]friendly|good for (?:families|kids|children)|no (?:kids|children)|adults? only|kid[- ]friendly`
  + String.raw`|(?:${PEOPLE_EN})(?: \w+)? (?:people|neighbou?rs?|neighbou?rhoods?|areas?|families|communit(?:y|ies)|residents)`
  + String.raw`|(?:people|neighbou?rs?|neighbou?rhood|area|families|community|residents|tenants|owners)(?: here| there| nearby)? (?:is|are|was|were|seems?|looks?|feels?)(?: (?:all|mostly|very|too|mainly|pretty|largely|predominantly))? (?:${PEOPLE_EN})s?`
  + String.raw`|(?:block|street|town|city|development|subdivision) (?:is|was|seems?|looks?|feels?) (?:all|very|too) (?:${PEOPLE_EN})s?|(?:block|street|building|complex|town|city|development|subdivision) (?:is|was|seems?|looks?|feels?) (?:mostly|mainly|largely|predominantly) (?:${PEOPLE_EN})s?`
  + String.raw`|robber(?:y|ies)|robbed|burglar(?:s|y|ies)?|burglari[sz]ed|break-in|break[- ]?ins|broken into|thefts?|thie(?:f|ves)|stolen|shootings?|muggings?|gangs|gang (?:activity|members?|violence)|drug (?:dealers?|dealing|activity)|violence|homicides?|murders?`
  + String.raw`|robos?|asaltos?|atracos?|(?:me|nos|les?|l[oa]s?) (?:robaron|asaltaron|atracaron)|hurtos?|ladron(?:es)?|pandillas?|tiroteos?|balaceras?|violencia|homicidios?|asesinatos?`
  + String.raw`|church(?:es)?|synagogues?|mosques?|temples?`
  + String.raw`|peligros[oa]s?|insegur[oa]s?|inseguridad|(?:el |la )?(?:crimen|criminalidad|delincuencia|delincuentes?)|iglesias?|sinagogas?|mezquitas?|templos?|sin (?:ninos|hijos)|solo adultos`
  + String.raw`|${PLACE_ES}(?: (?:es|son|esta|parece|se siente|muy|mas|bastante|poco|no|super|tan|bien|residencial|que|sea)){0,4} segur[oa]s?|segur[oa]s? (?:${PLACE_ES})|(?:buen[oa]s?|ideal|perfect[oa]s?) para (?:las |los )?(?:familias|ninos)`
  + String.raw`|(?:gente|vecin[oa]s|familias|personas|residentes|inquilinos|habitantes|propietarios|duen[oa]s|${PLACE_ES})(?: (?:es|son|de|muy|mas|casi todos|todos|mayormente|principalmente|en su mayoria)){0,3} (?:${PEOPLE_ES}))\b`);

// Things that share a word with those rules: a safe in the closet, a safety lock, burglar bars, "the pool area".
const HOME_THINGS = /\bsafety (?:locks?|latch(?:es)?|gates?|rails?|railings?|glass|bars?|chains?|nets?|fences?|covers?|switch(?:es)?|valves?|shut ?off|sensors?|beams?)\b|\bbreak[- ]?in[- ](?:resistant|proof)\b|\bsafe(?:ty)?[- ]deposit\b|\b(?:storm|hurricane|tornado)[- ]safe\b|\bsafe rooms?\b|\b(?:wall|floor|gun|fire ?proof|built[- ]in|hidden) safes?\b|\ba safe(?= (?:in|inside|behind|under|built|bolted|for valuables|that|with)\b|\s*[.!]?\s*$)|\bburglar[- ](?:alarms?|bars?|proof|resistant)\b|\banti[- ]theft\b/g;
const ROOM_AREA = /\b(?:pool|patio|deck|lanai|laundry|dining|living|kitchen|garage|storage|stairs?|utility|closet|bar|grill|bbq|play|seating|sitting) areas?\b|\b(?:zona|area)s? de (?:la |el |las |los )?(?=(?:piscina|pool|garage|lavado|lavanderia|cocina|comedor|patio|garaje|escaleras?|estar|juegos|parrilla)\b)|\b(?:zona|area)s? del (?=(?:comedor|patio|garaje)\b)/g;
// "The stairs are unsafe" is about the home; "it feels unsafe" and "an unsafe street" aren't, also when the pool comes up later
// in the sentence: each part of it is read by itself. In a search, wanting something "safe" is always about the place.
const DANGER = /\b(?:(?:un)?safe(?:ly|r|st)?|safety (?:hazards?|issues?|concerns?|problems?)|dangerous|peligros[oa]s?|insegur[oa]s?)\b/g, HAZARD = /\b(?:unsafe(?:ly)?|dangerous|peligros[oa]s?|insegur[oa]s?)\b/g;
const PLACE = /\b(?:neighbou?r\w*|area|street|community|block|zona|barrio|vecin\w*|calle|cuadra|comunidad|crimen?|crime|night|noche|alone|walking (?:home|around|outside|here)|caminar|caminando)\b/;
const PART = /\b(?:stairs?|staircase|steps?|railings?|wiring|electric\w*|outlets?|deck|balcony|roof|ceiling|floors?|pool|driveway|dock|gates?|doors?|windows?|puertas?|ventanas?|porton|escaleras?|barandas?|barandilla|cables|enchufes?|balcon|techo|pisos?|piscina|muelle)\b/;
const plainText = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’]/g, "'");
/** Is this about who lives somewhere or how safe a place is? The same answer for notes, reviews and searches (`search`). */
export function peopleOrSafety(text, { search = false } = {}) {
  const t = plainText(text).replace(ROOM_AREA, (m) => m.replace(/\b(?:areas?|zonas?)\b/, " ")).replace(HOME_THINGS, " ");
  let before = "";
  return t.split(/[,;:.!?\n]|\b(?:but|however|although|though|pero|aunque)\b|\b(?:and|y)\b(?= (?:i|we|you|it|they|the|there|me|nos|se|la|el|es)\b)/).some((part) => {
    // "The stairs are steep, unsafe": still about the stairs.
    const about = PART.test(part) || part.trim().split(/\s+/).length > 3 ? part : `${before} ${part}`;
    if (part.trim()) before = part;
    return BLOCKED.test(PART.test(about) && !PLACE.test(about) ? part.replace(search ? HAZARD : DANGER, " ") : part);
  });
}

const FEATURES = [
  // [pattern, filter key, label]
  [/\b(private |swimming |heated |salt ?water )?pool\b/, "pool", "Pool"],
  [/\b(water ?front|on the water|canal ?front|lake ?front|ocean ?front|river ?front|bay ?front|intracoastal|on (a |the )?(canal|lake|river|bay))\b/, "waterfront", "Waterfront"],
  [/\b(ocean|gulf) access\b|\bno fixed bridges?\b/, "oceanAccess", "Ocean access"],
  [/\b(boat )?dock\b|\bboat slip\b/, "boatDock", "Boat dock"],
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
  [/\b(with )?(an )?open houses?( (this|next) (week(end)?)| today| tomorrow)?\b|\bcasas? abiertas?( esta semana)?\b/, "openHouse", "Open house this week"],
  [/\b(foreclosures?|bank owned|reo)\b/, "foreclosure", "Foreclosure"],
  [/\bshort sales?\b/, "shortSale", "Short sale"],
  [/\b(pet|dog|cat)[- ]friendly\b|\b(allows?|accepts?|permits?|welcomes?|ok with|okay with) (pets|dogs|cats|a dog|a cat|my dogs?|my cats?)\b|\b(pets|dogs|cats) (allowed|ok|okay|welcome|permitted)\b/, "petsOk", "Pets allowed (description)"],
  [/\b(rentals?|leasing|renting) (allowed|permitted|ok)\b|\b(can|could) (i |we )?(rent|lease)( it)?( out)?\b|\brent (it )?out\b|\binvestor[- ]friendly\b|\bno (rental|leasing) restrictions?\b|\b(rent|lease) (right away|immediately)\b/, "rentalsOk", "Rentals allowed (description)"],
  [/\b((fha|va|conventional) )?assumable( (fha|va|conventional|low[- ]rate|low interest|\d+(\.\d+)? ?%))*( (loans?|mortgages?|rates?|financing))?\b|\bassum(e|ing|ption of) (the |a |an |their |seller s |sellers |existing )*(low[- ]rate |fha |va )*(loans?|mortgages?)\b|\b(take|taking) over (the |a |their |seller s |sellers |existing )*(low[- ]rate |fha |va )*(loans?|mortgages?)\b|\b(hipotecas?|pr stamos?|prestamos?|cr ditos?|creditos?) asumibles?\b|\basumir (la |el )(hipoteca|pr stamo|prestamo)\b/, "assumable", "Assumable loan (description)"],
  [/\b(virtual|3d) tour\b/, "virtualTour", "Virtual tour"],
  [/\b(water|ocean|lake|golf|city|skyline|bay) views?\b|\bwith (a )?views?\b/, "view", "Has a view"],
  [/\b(cbs|concrete block)( construction)?\b/, "cbs", "CBS construction"],
  [/\b(short term rentals?|airbnb|vrbo|str allowed)\b/, "str", "Short-term rentals allowed"],
  [/\b(central (air|a c|ac)|air conditioning)\b/, "centralAir", "Central air"],
  [/\b(basement|s tano|sotano)\b/, "basement", "Description mentions basement"],
];

// Wishes no filter covers but listing descriptions often mention: homes that say so are shown first, nothing is hidden
// (filters.js softQ). The same answer the AI gives for them (its "phrases"), without asking it.
const WISHES = [
  [/\b(?:brand )?new(?:er)? roof\b|\broof (?:is |was )?(?:new|replaced|recently replaced)\b/, "new roof", ["new roof", "newer roof", "roof replaced", "2024 roof", "2025 roof", "2026 roof"]],
  [/\bfenced(?: in)?(?: back)? ?(?:yard|lot)?\b/, "fenced yard", ["fenced"]],
  [/\b(?:in[- ]law|mother[- ]in[- ]law|granny) ?(?:suite|quarters|apartment|unit|flat)?\b|\bguest (?:house|suite)\b/, "in-law suite", ["in-law", "guest house", "guest suite", "casita", "separate entrance"]],
  [/\bfixer(?:[- ]upper)?s?\b|\bhandyman(?: special)?\b|\bneeds? (?:work|tlc|repairs?)\b/, "fixer-upper", ["fixer", "handyman", "tlc", "needs work", "investor special"]],
  [/\brv (?:parking|pad|access|hookup|storage)\b|\b(?:room|space|parking) for (?:an? |my |our )?rv\b/, "RV parking", ["rv parking", "rv pad", "rv access", "rv gate", "rv hookup", "room for rv"]],
  [/\b(?:home )?office\b/, "home office", ["home office", "office"]], [/\bden\b/, "den", ["den"]], [/\bbalcon(?:y|ies)\b/, "balcony", ["balcony"]],
  [/\bboat lifts?\b/, "boat lift", ["boat lift", "boatlift"]],
  [/\b(?:summer|outdoor) kitchen\b/, "summer kitchen", ["summer kitchen", "outdoor kitchen"]], [/\b(?:whole (?:house|home) )?generator\b/, "generator", ["generator"]],
  [/\b(?:seller|owner) financ(?:ing|ed|e)\b/, "seller financing", ["seller financing", "owner financing", "seller finance", "owner finance", "owner will hold", "seller will hold"]],
  [/\brent[- ]to[- ]own\b|\blease[- ](?:option|to[- ]own|to[- ]buy|purchase)\b/, "rent to own", ["rent to own", "lease option", "lease to own", "lease purchase"]],
  [/\b(?:updated|renovated|remodeled|new|modern) kitchen\b/, "updated kitchen", ["updated kitchen", "renovated kitchen", "remodeled kitchen", "new kitchen"]],
  [/\b(?:move[- ]in|turn[- ]?key)(?:[- ](?:ready|condition))?\b/, "move-in ready", ["move-in ready", "turnkey", "move in ready"]],
  [/\b(?:renovated|remodeled)\b/, "renovated", ["renovated", "remodeled"]],
];

const TYPES = [
  [/\bsingle[- ]family( homes?| houses?)?\b|\bdetached (homes?|houses?)\b/, "Single Family"],
  [/\bcondos?\b|\bcondominiums?\b|\bapartments?\b/, "Condo"],
  [/\btown ?(houses?|homes?)\b|\bvillas?\b/, "Townhouse"],
  [/\b(duplex(es)?|triplex(es)?|fourplex|quadplex|multi[- ]?family|investment propert(y|ies)|income propert(y|ies)|rental propert(y|ies))\b/, "Multi-Family"],
  [/\b(mobile|manufactured)( homes?)?\b/, "Mobile/Manufactured"],
  [/\b(vacant|empty|buildable|building|residential) (land|lots?|parcels?)\b|\b(land|lots?) for sale\b|\bvacant\b|\bland\b(?! to (?:build|park|add|keep))/, "Land"],
];

const SHORT_NAMES = [
  [/\bpsl\b/, "Port St. Lucie"], [/\bwpb\b/, "West Palm Beach"], [/\bpbg\b/, "Palm Beach Gardens"], [/\b(ftl|fort laud|ft laud)\b/, "Fort Lauderdale"],
  [/\bdelray\b/, "Delray Beach"], [/\bboynton\b/, "Boynton Beach"], [/\bpompano\b/, "Pompano Beach"], [/\bdeerfield\b/, "Deerfield Beach"],
  [/\bhallandale\b/, "Hallandale Beach"], [/\bdania\b/, "Dania Beach"], [/\bsunny isles\b/, "Sunny Isles Beach"], [/\bjensen\b/, "Jensen Beach"],
  [/\bvero\b/, "Vero Beach"], [/\bboca\b/, "Boca Raton"], [/\bpembroke\b/, "Pembroke Pines"], [/\bpalm beach gardens\b/, "Palm Beach Gardens"],
];

const ES_PHRASES = [
  [/\b(\d[\d.]*) ?(?:metros cuadrados|mts2|m2)\b/g, (m, n) => `${Math.round(+n * 10.764)} sq ft`], [/\bpies? ?cuadrados?\b|\bpies2\b|\bft2\b/g, "sq ft"],
  [/\b(?:sin|no)(?: tener)? (?:remates|subastas?)\b/g, "no auctions"], [/\b(?:sin|no)(?: tener)? (?:unidades|vecin[oa]s|apartamentos|departamentos|nadie|gente) (?:arriba|encima)\b|\bnadie (?:arriba|encima)\b/g, "no units above"],
  [/\b(\d+|una|un|dos|tres|cuatro|cinco|seis) (?:habitaciones|habitaci n|habitacion|cuartos?|rec maras?|recamaras?|dormitorios?)\b/g, (m, n) => `${ES_NUM[n] || n} beds`],
  [/\b(\d+(?:\.\d)?|un|uno|dos|tres|cuatro) (?:ba os|banos|ba o|bano)\b/g, (m, n) => `${ES_NUM[n] || n} baths`],
  [/\b(?:garaje|cochera) (?:para|de) (\d+|un|dos|tres|cuatro) (?:carros?|autos?|coches?|veh culos?|vehiculos?)\b/g, (m, n) => `${ES_NUM[n] || n} car garage`],
  [/\b(\d+|dos|tres|cuatro) garajes\b/g, (m, n) => `${ES_NUM[n] || n} car garage`], [/\bcocheras?\b/g, "garage"],
  [/\bmedio mill(?:on| n)\b/g, "500k"], [/\bun mill(?:on| n)\b/g, "1 million"], [/\bmill(?:ones|on| n)\b/g, "million"],
  [/\b(dos|tres|cuatro|cinco) (?=(?:a|o|y) \d beds)/g, (m, n) => `${ES_NUM[n]} `], [/\bentre (\$? ?\d[\d.]* ?(?:k|mil|m|million)?) y (?=\$? ?\d)/g, (m, a) => `between ${a} and `],
  [/\bdesde ((?:19|20)\d\d) hasta (?=(?:19|20)\d\d\b)/g, (m, a) => `${a} to `], [/\ba (?:menos de )?(\d+) min(?:utos)? de(l)? /g, (m, n, l) => `within ${n} minutes of ${l ? "el " : ""}`],
  [/\b(?:de|desde) (\$? ?\d[\d.]* ?(?:k|mil|m|million)?) (?:a|hasta) (?=\$ ?\d|\d[\d.]* ?(?:k|mil|m|million|sq ft)\b|\d{6})/g, (m, a) => `between ${a} and `],
  [/\bdesde(?: los)? (?=\$? ?\d)/g, "from "], [/\b(?:m nimo|minimo)(?: de)?\b/g, "at least"],
  [/\bconstruid[oa]s? en\b/g, "built in"], [/\bconstruid[oa]s?\b/g, "built"], [/\bentre ((?:19|20)\d\d) y (?=(?:19|20)\d\d)/g, (m, a) => `${a} to `], [/\bdespu(?: s|es) del?\b(?= ?(?:19|20)\d\d)/g, "after"], [/\bantes del?\b(?= ?(?:19|20)\d\d)/g, "before"],
  [/\bpor debajo de\b/g, "under"], [/\b(?:un |una )?(?:m ximo|maximo|m xima|maxima)(?: de)?\b/g, "up to"], [/\bpresupuesto\b/g, "budget"], [/\ba partir de\b(?= ?\$?\d)/g, "over"], [/\b(?:al mes|por mes|mensual(?:es)?)\b/g, "a month"],
  [/\bsin asociaci(?: n|on)\b/g, "no hoa"], [/\b(?:patio|terreno|lote|jard n|jardin) (?:grande|amplio)\b/g, "big yard"],
  [/\b(?:dos|2) (?:pisos|plantas|niveles)\b/g, "two story"], [/\bun(?:a)? sol[oa] (?:piso|planta|nivel)\b/g, "single story"],
  [/\b(?:acepta|acepten|aceptan|admite|admiten|permite|permiten|permitan) mascotas\b/g, "pets allowed"],
  [/\bcasas? m ?viles\b|\bcasas? (?:m vil|movil|m viles|moviles|prefabricadas?)\b/g, "mobile home"], [/\bterrenos?\b|\blotes?\b/g, "vacant land"],
  [/\bbarat[oa]s?\b|\becon ?micas?\b|\beconomicas?\b/g, "cheap"], [/\b(?:paneles solares|energ a solar|energia solar)\b/g, "solar panels"], [/\bchimenea\b/g, "fireplace"],
  [/\bd ?plex\b/g, "duplex"], [/\bcerca (?:de la|a la) playa\b/g, "near the beach"], [/\b(?:para|necesita) (?:remodelar|reparar|reparaciones)\b/g, "fixer upper"],
  [/\bpatio cercado\b/g, "fenced yard"], [/\btecho nuevo\b/g, "new roof"], [/\bcocina (?:remodelada|renovada|actualizada|nueva)\b/g, "updated kitchen"], [/\b(?:remodelad|renovad)[ao]s?\b/g, "renovated"], [/\bbalc n\b/g, "balcony"],
  [/\bpiscina\b/g, "pool"], [/\bgaraje\b/g, "garage"], [/\bsin (?:hoa|cuota(?:s)?(?: de (?:hoa|mantenimiento|asociaci n))?)\b/g, "no hoa"],
  [/\bfrente al (?:agua|canal|lago)\b/g, "waterfront"], [/\b(?:frente al mar|vista al (?:mar|oc ano|oceano))\b/g, "ocean view"], [/\bvista al agua\b/g, "water view"],
  [/\bmenos de\b/g, "under"], [/\b(?:m s de|mas de)\b/g, "over"], [/\b(?:al menos|por lo menos|como m nimo|como minimo)\b/g, "at least"], [/\b(?:sin|no) (?:restricci n|restriccion|restricciones) (?:de|para|en el) (?:alquiler(?:es)?|renta|rentar|alquilar)\b/g, "no rental restrictions"], [/\bhasta\b(?= ?\$?\d)/g, "up to"],
  [/\b(?:condominios?|apartamentos?)\b/g, "condo"], [/\bcasas? unifamiliar(?:es)?\b/g, "single family"], [/\badosad[ao]s?\b/g, "townhouse"],
  [/\b(?:comunidad )?cerrada\b/g, "gated"], [/\b(?:muelle|embarcadero)\b/g, "dock"], [/\bventanas de impacto\b/g, "impact windows"],
  [/\bconstrucci n nueva|construccion nueva|nueva construcci n\b/g, "new construction"], [/\bjuec?ejuicios?\b|\bejecuci n hipotecaria\b/g, "foreclosure"],
  [/\bventas? corta?s?\b/g, "short sale"], [/\buna planta\b|\bun piso\b(?! [0-9])/g, "single story"],
  // (after the ones above that say "sin" themselves) "sin piscina", "que no tenga piscina"
  [/\b(?:que )?no (?:tenga|tengan|quiero|queremos|necesito|necesitamos)(?: una?)?\b/g, "no"], [/\bsin\b/g, "no"],
];

const STOP = new Set(("find show me give get see list listings listing homes home houses house properties property places place for sale with and a an the in that have has having i we want need looking look search "
  + "please at least or more of to near around is are which any some all my our us on it this these those something anything be can you would like there who where do does also but only just "
  + "what whats s now right really nearby close by within miles neighborhood neighbourhood community communities area areas payment payments story stories built bedroom bedrooms bathroom bathrooms nice good great if even better must required requires essential not no without minimum maximum max min under over above below than less up price priced cost costs asking "
  // Spanish filler words (the Spanish site sends the same box here)
  + "casa casas hogar vivienda viviendas propiedad propiedades con en de del la el los las un una unos unas para que quiero queremos busco buscamos buscando necesito y o mi mis por venta "
  + "precio precios costo costos cuesta cuestan cueste cuesten valor "
  + "dollar dollars usd d lar d lares dolar dolares fl florida afford si se al es sea tenga tengan tiene quisiera buscar vende venden muy "
  // never a description keyword: the buyer's own age or situation
  + "owner owners seller sellers they were was been got "
  + "am im senior seniors retired retiree retirees elderly older old young age").split(" "));

// "Nice to have" wording: features in that part of the request become Optional (filters.js OPT_KEYS), so they
// rank homes instead of removing them. Matched on the cleaned text (apostrophes and accents become spaces).
const OPT_RE = /\b(?:would be (?:nice|great|good|ideal|a plus|a bonus)|(?:it )?d be nice|nice to have|nice if|ideally|preferably|preferred|i d prefer|if possible|optional(?:ly)?|bonus(?! rooms?\b)(?: if| points)?|a plus|plus if|even better(?: if)?|not (?:a )?must|not (?:a )?deal ?breaker|not required|not necessary|maybe|if (?:it )?(?:has|comes with)|opcional(?:es|mente)?|idealmente|de preferencia|preferiblemente|si es posible|ser a (?:bueno|ideal)|no es necesario|no es obligatorio)\b/;
const MUST_RE = /\b(?:must|need|needs|required|requires|has to|have to|essential|necesito|obligatori)/;
/** "> $500k" and "≤ 2,000 sq ft" in words: the signs are dropped with the other punctuation later. */
export const signsToWords = (text) => String(text || "").replace(/\s*(?:>\s*=|≥|&gt;=)\s*(?=\$?\s?\d)/g, " at least ").replace(/\s*(?:>|&gt;)\s*(?=\$?\s?\d)/g, " over ").replace(/\s*(?:<\s*=?|≤|&lt;)\s*(?=\$?\s?\d)/g, " under ");
// "2 1/2", "2½", "two and a half" baths or acres in digits.
const halves = (text) => String(text || "").replace(/(\d)\s*½/g, "$1.5").replace(/½|\b1\/2(?=\s*(?:an? )?acres?\b)/g, (h, i, s) => (h === "½" || !/\d[\s-]+$/.test(s.slice(0, i)) ? "half" : h))
  .replace(/\b(\d|one|two|three|four|five|six)[\s-]+1\/2(?=[\s-]*(?:baths?|bathrooms?|ba\b|acres?\b))/gi, (m, n) => `${WORD_NUM[n.toLowerCase()] ?? n}.5`)
  .replace(/\b(\d|one|two|three|four|five|six|un|dos|tres|cuatro|cinco) (?:and a half|y medio|y media)(?= (?:ba|acre))/gi, (m, n) => `${WORD_NUM[n.toLowerCase()] ?? ES_NUM[n.toLowerCase()] ?? n}.5`)
  .replace(/\b(\d|dos|tres|cuatro) ba(?:ñ|n)os y medio\b/gi, (m, n) => `${ES_NUM[n.toLowerCase()] ?? n}.5 baths`);
const prep = (text) => ` ${signsToWords(halves(text)).toLowerCase().replace(/[^a-z0-9 $,./+%\-]/g, " ").replace(/(\d),(?=\d{3})/g, "$1").replace(/,/g, " ").replace(/\s+/g, " ")} `
  .replace(/(\bsq\.? ?)?\b(saint|ft|pt|mt)\b\.?/g, (w, sq, a) => (sq ? w : CANON[a])); // "sq ft" stays (no lookbehind: iPhones before iOS 16.4 can't read it)
/** The parts of a request that are "nice to have". "pool, ideally a dock and impact windows" -> [" a dock and impact
 *  windows "]; "pool, a dock would be nice" -> [" a dock "]; "nice to have: dock, solar" -> [" dock ", " solar "]. */
export function optionalParts(text) {
  const out = [];
  let more = false; // the clauses after "nice to have:" / "ideally a dock," keep listing optional features
  for (const raw of String(text || "").split(/[,;!?\n:]|\.(?!\d)|\bbut\b|\bpero\b/i)) {
    const c = prep(raw).replace(/\bonly if\b/g, "only_if"), m = c.match(OPT_RE); // "only if" is a condition, not a "nice to have"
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

// "No HOA or pool" and "sin piscina ni HOA" mean neither: "no hoa no pool". Only when both are things the site knows, so
// "no HOA or low HOA" stays what it is.
const THING = [...TYPES.map(([re]) => re.source), ...FEATURES.map(([re]) => re.source), String.raw`(?:hoa|h o a)(?: fees?| dues)?|(?:association|maintenance|condo) (?:fees?|dues)|garage|auctions?|foreclosures?|(?:rental|leasing) restrictions?|special assessments?|flood zones?|55 ?(?:\+|plus)(?: communit(?:y|ies))?`]
  .map((x) => x.replace(/\\b(?=\(|\w)/g, "").replace(/\((?!\?)/g, "(?:")).join("|");
const NOT_EACH = new RegExp(String.raw`\b(no|not|without|w o) ((?:any |an? )?(?:${THING})(?: (?:any |an? )?(?:${THING}))*) (?:or|nor|ni|o) (?:any |an? |no )?(?=(?:${THING})(?![a-z]))`);
const ONE_THING = new RegExp(String.raw`(?:${THING})(?![a-z])`, "g");
function eachNot(t) {
  for (let i = 0; i < 6; i++) {
    const now = t.replace(NOT_EACH, (m, no, list) => `${list.replace(/\b(?:any|an?) /g, "").replace(ONE_THING, (x) => `no ${x}`)} no `);
    if (now === t) break;
    t = now;
  }
  return t;
}

/**
 * Where a typed search goes: "phrase" (the filters read here), "ai", or "text" (matched against addresses, places and
 * neighborhoods as typed). `finds`: does any home match the text as typed? "homes for sale in Stuart FL" doesn't: it's Stuart.
 */
// "near me", "within 2 miles of my location", "cerca de mí", "a 5 millas de aquí": where the visitor is, which only their
// own device can answer. Taken out before the rest is read (or sent to the AI): { miles (null = not said), minutes, rest }, or null.
// "near my office" and "cerca de mi trabajo" are other places, and stay in the text.
const ME = String.raw`(?:me|my (?:current |present )?(?:location|position)|here|where i am|where i m at)\b(?! \w*(?:office|work|job))`;
const MI = String.raw`(?:mi (?:ubicacion|posicion)(?: actual)?|donde estoy|aqui|mi(?= *(?:$|[,.;]|\d|\$|(?:con|de|y|por|para|hasta|bajo|debajo|menos|mas|en|sin|que|a|entre|desde)\b)))(?![a-z])`;
const NUM = String.raw`(\d+(?:\.\d+)?|an?|one|two|three|five|ten|una?|dos|tres|cinco|diez)`;
const NEAR_ME = [
  new RegExp(String.raw`\b(?:(?:located )?(?:with ?in|under|less than|up to)(?: about| a)? )?${NUM}[- ]?(miles?|mi|kilometers?|km|minutes?|mins?)(?: radius)? (?:of|from|to|around|near) ${ME}`),
  new RegExp(String.raw`\b(?:a |en |dentro de )?(?:un radio de |menos de |no mas de )?${NUM} ?(millas?|kilometros?|km|minutos?|min) (?:de|a la redonda de) ${MI}`),
  new RegExp(String.raw`\b(?:the )?(?:near(?:by|est)?(?: to)?|close(?:st)? to|around|next to|by|at|in|from|using) ${ME}`),
  new RegExp(String.raw`\b(?:mas )?cerca(?:n[oa]s?)?(?: de| a)? ${MI}`), /\b(?:cerca|alrededor) de donde estoy\b/,
  /\b(?:use )?my (?:current )?location\b/, /\b(?:usar )?mi ubicacion\b/, /^\s*(?:homes?|houses?|condos?|listings?|properties|casas?) nearby\s*$|^\s*nearby(?= (?:homes?|houses?|condos?|townhouses?|listings?|properties)\b)/,
];
// Less certain ways to say it, used when the search names no place of its own: "homes nearby", "in my area", "within 10 miles", "casas cerca".
const HOMES = String.raw`(?:homes?|houses?|condos?|townhouses?|townhomes?|villas?|listings?|properties|land|casas?|apartamentos?|propiedades|condominios?)(?: for sale| en venta)?`;
const FAR = String.raw`(miles?|mi|kilometers?|km|millas?|kilometros?)(?![a-z])`;
const NEAR_VAGUE = [
  /\b(?:in|around|near|en|cerca de) (?:my|mi) (?:area|neighbou?rhood|zona|barrio|vecindario)(?![a-z])/,
  new RegExp(String.raw`\b(?:with ?in|dentro de)(?: about| un radio de)? ${NUM}[- ]?${FAR}(?: radius)?(?! ?(?:of|from|to|de|del)\b)`),
  new RegExp(String.raw`\b(?:in |en )?(?:an? |un radio de )?${NUM}[- ]?${FAR} (?:radius|a la redonda)(?! ?(?:of|from|around|de|del)\b)`),
  new RegExp(String.raw`\b(?=${HOMES} (?:near ?by|close ?by|around here|cerca)(?: *$| (?:with|under|below|con|hasta|bajo)\b))`),
];
export function nearMe(text) {
  const raw = String(text || "").normalize("NFC");
  // Same length as what was typed, so what's left keeps its accents, signs and spelling.
  const t = Array.from(raw.toLowerCase(), (c) => (c.length > 1 ? " ".repeat(c.length) : c === "’" || c === "'" ? " " : c.normalize("NFD")[0])).join("");
  if (t.length !== raw.length) return null;
  for (const re of [...NEAR_ME, ...NEAR_VAGUE]) {
    const m = re.exec(t); if (!m) continue;
    const vague = NEAR_VAGUE.includes(re);
    if (vague && !m[0]) { // "condos nearby": the word itself goes, the kind of home stays
      const w = /\b(?:near ?by|close ?by|around here|cerca)\b/.exec(t.slice(m.index)), at = m.index + w.index;
      return { miles: null, minutes: null, rest: `${raw.slice(0, at)} ${raw.slice(at + w[0].length)}`.replace(/\s+/g, " ").trim(), vague };
    }
    const n = m[1] ? WORD_NUM[m[1]] || ES_NUM[m[1]] || Number(m[1]) || null : null, unit = m[2] || "";
    const timed = /^min/.test(unit), miles = n && !timed ? Math.round((/^k/.test(unit) ? n / 1.609 : n) * 10) / 10 : null;
    const keep = /nearby/.test(m[0]) && !m[1] ? raw.slice(m.index, m.index + m[0].length).replace(/nearby/i, " ") : " ";
    const rest = `${raw.slice(0, m.index)}${keep}${raw.slice(m.index + m[0].length)}`.replace(/\s+/g, " ").replace(/^[\s,;]+|[\s,;]+$/g, "");
    const far = !vague && !n ? nearMe(rest) : null; // "near me within 10 miles": the distance said apart
    if (far?.vague && far.miles) return { ...far, vague: undefined };
    return { miles: miles ? Math.min(100, Math.max(0.5, miles)) : null, minutes: timed ? n : null, rest, ...(vague ? { vague } : {}) };
  }
  return null;
}
export function routeSearch(r, text, { ai = false, finds = () => false } = {}) {
  if (r.isPrompt) return ai && !r.complete ? "ai" : "phrase";
  // "homes in Stuart" as typed would match Homestead Ave in Martin County: it's a request, not a name.
  const asks = /^(?:(?:show|find) me )?(?:homes?|houses?|properties|listings|casas?|propiedades)\b.*? (?:in|near|en|for sale|en venta)\b/i.test(text.trim());
  if (asks && (ai || r.patch.q)) return r.patch.q && !r.left.length ? "phrase" : ai ? "ai" : "phrase";
  if (r.words < 2 || /^\d+\s(?!(?:miles?|mi|millas?|km|min(?:ute|uto)?s?)\s(?:from|of|to|de|del)\s)/i.test(text.trim()) || finds()) return "text"; // a street address stays one, on the market or not
  if (r.patch.q && !r.left.length) return "phrase";
  return ai ? "ai" : r.patch.q ? "phrase" : "text";
}

/**
 * @param {string} text  what the user typed
 * @param {{cities?: string[], counties?: string[]}} places  names present in the listings
 * @returns {{patch: object, understood: string[], skipped: string[], blocked: boolean, isPrompt: boolean}}
 */
export function parseSearch(text, { cities = [], counties = [], now = new Date() } = {}) {
  const YEAR = now.getFullYear();
  // Keep $ , . / + - (they matter for "$3,000/mo" and "55+"); everything else becomes a space.
  // Same abbreviations as the listings; "w palm beach" / "n miami" style directions spelled out.
  let t = prep(text)
    .replace(/\b(w|n|s|e)\.? (?=(palm|miami|lauderdale|fort|boca|hollywood|delray|jupiter|naples|palm beach))/g, (m, d) => ({ w: "west ", n: "north ", s: "south ", e: "east " })[d]);
  // Common Spanish requests (the Spanish site uses the same box), read as their English versions. Accented
  // letters are already spaces here ("baños" -> "ba os", "más" -> "m s").
  for (const [re, en] of ES_PHRASES) t = t.replace(re, en);
  t = t.replace(/\bhalf (?:a )?million\b/g, "500k").replace(/\b(?:a )?quarter (?:of a )?million\b/g, "250k");
  t = eachNot(t);
  // Two amounts side by side are prices, not ZIPs: "land between 32000 and 34000", "terrenos de 32000 a 34000", "32000-34000".
  // (Two that both look like real ZIPs, "from 33101 to 33139", stay as they are.)
  const zips = (a, b) => [a, b].every((n) => /^3[2-4]\d{3}$/.test(n) && !n.endsWith("00"));
  t = t.replace(/\b(between|from|de|desde|entre) (\$?) ?(\d{5,6}) ?(?:and|to|a|y|hasta|-) ?(\$?) ?(\d{5,6})\b(?! ?(?:sq|sf\b|square|acres?\b))/g, (m, w, s1, a, s2, b) => (!s1 && !s2 && zips(a, b) ? m : `between $${a} and $${b}`))
    .replace(/\b(\d{2,3}[05]00) ?(?:to|a|-) ?(\d{2,3}[05]00)\b(?! ?(?:sq|sf\b|square|acres?\b))/g, "between $$$1 and $$$2");
  t = t.replace(/\b(\d|one|two|three|four|five|six)-(?=bed|bath|br\b|bd|car\b|stor)/g, "$1 "); // "3-bedroom"
  // A place name as typed; not part of a longer hyphenated name ("Miami" in "Miami-Dade") and not a county.
  const placeRe = (name, tail = "") => new RegExp(`\\b${norm(name).split(" ").join("[ .\\-]+")}\\.?${tail}(?![a-z0-9-])${tail ? "" : "(?!\\s+county)"}`);
  const patch = {}, understood = [], skipped = [];
  let settled = 0; // of `skipped`: wishes nobody can turn into a filter, so there is no point in asking the AI
  let filterHits = 0;
  // Replace the first match of `re` with a space and return the match (so text isn't read twice).
  let last = ""; // the text the latest take() matched, so a filter knows which words it came from
  const take = (re) => { const m = t.match(re); if (m) { t = t.replace(m[0], " "); last = m[0]; } return m; };
  const hits = [];
  const hit = (obj, label) => { Object.assign(patch, obj); hits.push({ keys: Object.keys(obj), at: last.trim(), i: understood.length }); understood.push(label); filterHits++; };
  const optParts = optionalParts(text).map((c) => ES_PHRASES.reduce((x, [re, en]) => x.replace(re, en), c));
  t = t.replace(new RegExp(OPT_RE.source, "g"), " "); // "ideally", "would be nice" aren't description keywords

  let m;
  const blocked = peopleOrSafety(t, { search: true }) || peopleOrSafety(text, { search: true }); // (accents are spaces in t)
  if (blocked) t = t.replace(new RegExp(BLOCKED.source, "g"), " ");
  // The buyer describing their own (or family's) age is not a search filter: drop it, so "I'm over 55"
  // isn't read as a price and "I'm a senior" doesn't become a keyword or a 55+ filter.
  t = t.replace(/\b(?:i m|im|i am|we re|we are|my (?:wife|husband|partner|parents?|mom|dad|mother|father) (?:is|are))\s+(?:a |an )?(?:over |almost |nearly )?(?:\d{2}(?: years old| yrs old)?|seniors?|retired|retirees?|older|elderly)\b/g, " ")
    .replace(/\b(?:over|55 and over|55 and older) ?(?:55)? (?=communit|homes? |housing|condos? |developments?)/g, (s) => (/55/.test(s) ? "55 plus " : s))
    .replace(/\bover (?:55|60|62|65)(?! ?(?:k|thousand|grand|\d|,))\b(?!\s*(?:communit|homes?|housing|condos?|developments?))/g, " ");

  // ----- "days on market under 30", "under 30 days on market" (before 30 is read as a price) -----
  if ((m = take(/\bdays on (?:the )?market (?:is |of )?(?:under|less than|below|up to|at most|fewer than|max(?:imum)?) (\d{1,3})\b|\b(?:under|less than|below|up to|at most|fewer than|max(?:imum)?) (\d{1,3}) days on (?:the )?market\b/))) {
    const d = Number(m[1] ?? m[2]); if (d >= 1 && d <= 365) hit({ domMax: d }, `Listed in the last ${d} day${d > 1 ? "s" : ""}`);
  } else if ((m = take(/\bdays on (?:the )?market (?:is )?(?:over|more than|above|at least) (\d{1,3})\b|\b(?:over|more than|above|at least) (\d{1,3}) days on (?:the )?market\b/))) {
    skipped.push(`over ${m[1] ?? m[2]} days on the market (the site can only ask for newer listings)`); settled++;
  }

  // ----- commute: "within 30 minutes of downtown Miami", "20 minute drive to Boca Raton" -----
  if ((m = take(/\b(?:within|under|less than|up to|max(?:imum)?)?\s?(\d{1,2}|half an hour|an hour)\s?(?:min(?:ute)?s?|mins)?\s?(drive|driving|bike|biking|walk|walking)?\s?(?:of|from|to)\s+([a-z][a-z0-9 .'-]{2,40}?)(?=\s*(?:$|,|\band\b|\bwith\b|\bunder\b))/))) {
    const raw = m[1] === "half an hour" ? 30 : m[1] === "an hour" ? 60 : Number(m[1]);
    const min = [10, 15, 20, 30, 45, 60].reduce((a, b) => (Math.abs(b - raw) < Math.abs(a - raw) ? b : a)); // the commute control's choices
    const mode = /bik/.test(m[2] || "") ? "bike" : /walk/.test(m[2] || "") ? "walk" : "drive";
    const place = m[3].trim().replace(/^(my |the )/, "").replace(/\b[a-z]/g, (c) => c.toUpperCase());
    if (/^(beach|beaches|ocean|water)$/i.test(place)) skipped.push("near the beach (distance to the beach isn't available yet)"), settled++;
    else if (raw >= 5 && raw <= 90 && place.length >= 3) hit({ commuteQ: place, commuteMin: min, commuteMode: mode }, `Within ${min} min ${mode === "drive" ? "drive" : mode === "bike" ? "bike ride" : "walk"} of ${place}`);
  }


  if (take(/\b(?:near|by|close to|on|next to|walk(?:ing distance)? to|steps (?:from|to)) (?:the |a )?beach(?:es)?\b/)) { skipped.push("near the beach (distance to the beach isn't available yet)"); settled++; }

  // ----- location: ZIP, city, county (before numbers are read as prices) -----
  // Cities first, longest name first, so "Port St. Lucie" isn't read as St. Lucie County and
  // "West Palm Beach" isn't read as Palm Beach.
  // ("$33,000", "under 33000": a price, not a ZIP)
  m = [...t.matchAll(/(\$ ?|\b(?:under|below|less than|up to|at most|max(?:imum)?(?: of| price)?|no more than|budget(?: of| is)?|cheaper than|over|above|more than|at least|min(?:imum)?(?: of| price)?|starting at|priced at) )?\b(3[0-4](?!000)\d{3})\b(?! ?(?:k|sq|sf|square)\b)/g)]
    .find((x) => !x[1] && String(text).includes(x[2]));
  if (m) { t = t.replace(m[0], " "); patch.q = m[2]; understood.push(`ZIP ${m[2]}`); }
  if (!patch.q) {
    const city = [...cities].filter((c) => c && c.length > 2).sort((a, b) => b.length - a.length).find((c) => placeRe(c).test(t));
    if (city) {
      // "in Miami, FL" is the city itself, as when it's typed alone (filters.js placeMatches); "in Miami" also finds Miami Beach.
      const fl = new RegExp(`${placeRe(city).source}\\s+(?:fl|florida)\\b`), only = fl.test(t);
      t = t.replace(only ? fl : placeRe(city), " "); patch.q = only ? `${city}, FL` : city; understood.push(patch.q);
    }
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

  // ----- last sold (county sale records): "sold in 2022", "bought 2020-2021", "not sold in the last 2 years" -----
  // Before year built and price, which would read "since 2020" / "from 2020" as theirs.
  const NUMW = String.raw`(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|twenty|dos|tres|cinco|diez)`;
  const nw = (x) => WORD_NUM[x] ?? Number(x);
  const YR = String.raw`((?:19|20)\d{2})`;
  const YRS = String.raw`(?:years?|yrs?|a os|anos)`;
  {
    // ("venta" alone is "for sale": only "ultima venta" counts.)
    const SOLD = String.raw`(?:(?:last |u?ltima )?(?:sold|bought|purchased|resold|changed hands|traded hands|vendid[ao]s?|comprad[ao]s?)|u?ltima venta)`;
    const FILL = String.raw`(?:\s+(?:homes?|houses?|properties|condos?|townhouses?|ones?|listings?|anything|any|that|which|were|was|have|has|had|been|got|me|to|see|show|want|i|recently|ever|casas?|que|se|hayan|han|fueron|sido))*`;
    const NEG = String.raw`(?:not|never|don t want|don t show|do not want|no|nothing|none|hide|exclude|excluding|skip|without|haven t|hasn t|wasn t|weren t|didn t|nada|ninguna|sin)`;
    const RANGES = [
      // between 2020 and 2021 / 2020-2021 / from 2020 to 2021
      [String.raw`(?:in |en |between |entre |from |de )?${YR} ?(?:and|to|-|or|through|thru|y|o|a|hasta) ?${YR}`, (m) => [+m[1], +m[2]]],
      // in the last 2 years / past year / en los ultimos 2 anos
      [String.raw`(?:in |within |en |durante )?(?:the |los |el )?(?:last|past|u?ltimos?|ltimos?) ${NUMW}? ?${YRS}`, (m) => [YEAR - (m[1] ? nw(m[1]) : 1) + 1, null]],
      // in the 1990s / 90s
      [String.raw`(?:in |en )?(?:the |los )?(19|20)?(\d)0 ?s\b`, (m) => { const d = +(m[1] || (+m[2] <= 3 ? 20 : 19)) * 100 + +m[2] * 10; return [d, d + 9]; }],
      [String.raw`(?:in |en )?${YR} (?:or|and|o) (later|after|since|newer|up|despu s|earlier|before|prior|older|antes)\b`, (m) => (/earlier|before|prior|older|antes/.test(m[2]) ? [null, +m[1]] : [+m[1], null])],
      [String.raw`(?:since|after|in or after|from|desde|despu s de) ${YR}`, (m, w) => [/after|despu/.test(w) && !/in or/.test(w) ? +m[1] + 1 : +m[1], null]],
      [String.raw`(?:before|prior to|antes de) ${YR}`, (m) => [null, +m[1] - 1]],
      [String.raw`(?:in |en |during )?${YR}`, (m) => [+m[1], +m[1]]],
    ];
    let done = false;
    for (const [rx, fn] of RANGES) {
      const re = new RegExp(String.raw`\b(${NEG}${FILL}\s+)?${SOLD}${FILL} ` + rx, "");
      const sm = t.match(re);
      if (!sm) continue;
      const neg = !!sm[1];
      const [from, to] = fn(sm.slice(1), sm[0]);
      if ((from != null && (from < 1900 || from > YEAR + 1)) || (to != null && (to < 1900 || to > YEAR + 1))) continue;
      take(re);
      const o = { soldFrom: from, soldTo: to, soldMode: neg ? "hide" : "" };
      hit({ ...(from != null ? { soldFrom: from } : {}), ...(to != null ? { soldTo: to } : {}), ...(neg ? { soldMode: "hide" } : {}) }, `${neg ? "Not last sold" : "Last sold"} ${soldRange(o)}`);
      done = true; break;
    }
    // "owned for 10+ years", "same owner for 10 years" = last sold at least that long ago
    if (!done && (m = take(new RegExp(String.raw`\b(?:same |one )?owners? (?:for |since )?(?:at least |over |more than )?${NUMW}\+? ?${YRS}|\bowned (?:for )?(?:at least |over |more than )?${NUMW}\+? ?${YRS}`)))) {
      const n = nw(m[1] ?? m[2]); if (n >= 1 && n <= 80) hit({ soldTo: YEAR - n }, `Last sold ${YEAR - n} or earlier`);
    }
  }
  // Year built: "built between 1990 and 2005", "built in 2020", "built in the 90s", "built in the last 10 years",
  // "less than 10 years old" (before the single-sided "built after/before" below).
  if ((m = take(new RegExp(String.raw`\b(?:built|constructed|year built)(?: in| from| between)? ${YR} ?(?:and|to|-|through|thru) ?${YR}`)))) {
    const [a, b] = [+m[1], +m[2]].sort((x, y) => x - y); hit({ yearMin: a, yearMax: b }, `Built ${a}–${b}`);
  } else if ((m = take(new RegExp(String.raw`\b(?:built|constructed|year built) in (?:the )?(19|20)?(\d)0 ?s\b`)))) {
    const d = +(m[1] || (+m[2] <= 3 ? 20 : 19)) * 100 + +m[2] * 10; hit({ yearMin: d, yearMax: d + 9 }, `Built ${d}–${d + 9}`);
  } else if ((m = take(new RegExp(String.raw`\b(?:built|constructed) (?:in |within )?(?:the )?(?:last|past) ${NUMW}? ?${YRS}|\b(?:less than|under|newer than|no older than|at most) ${NUMW} ${YRS} old\b`)))) {
    const n = nw(m[1] ?? m[2] ?? "1"); if (n >= 1 && n <= 100) hit({ yearMin: YEAR - n }, `Built ${YEAR - n} or later`);
  } else if ((m = take(new RegExp(String.raw`\b(?:built |constructed |year built )?(?:in )?${YR} (?:or|and) (later|newer|after|up|earlier|older|before)\b`)))) {
    if (/earlier|older|before/.test(m[2])) hit({ yearMax: +m[1] }, `Built ${m[1]} or earlier`); else hit({ yearMin: +m[1] }, `Built ${m[1]} or later`);
  } else if ((m = take(new RegExp(String.raw`\b(?:built|constructed|year built) (?:in )?${YR}\b(?! ?(?:or|and) (?:later|newer|after|earlier|older|before))`)))) {
    hit({ yearMin: +m[1], yearMax: +m[1] }, `Built in ${m[1]}`);
  }
  // Lot size given in square feet or as a maximum, and size ranges (before "N sq ft" is read as the home's size).
  {
    const SQL = String.raw`(?:sq\.? ?ft\.?|sqft|square (?:feet|foot)|sf)`;
    const AC = String.raw`(half|quarter|\d+(?:\.\d+)?|an|a|one|two|three|four|five|ten)\s?(?:an |a )?acres?`;
    const acres = (x) => x === "half" ? 0.5 : x === "quarter" ? 0.25 : nw(x);
    const lotLabel = (sq) => sq >= 10890 ? `${+(sq / SQFT_PER_ACRE).toFixed(2)} acre${sq === SQFT_PER_ACRE ? "" : "s"}` : `${sq.toLocaleString("en-US")} sq ft`;
    if ((m = take(new RegExp(String.raw`\b(?:lots? (?:size )?(?:of )?)?(?:between |from )?(\d+(?:\.\d+)?|half|quarter|one|two|three|five|ten) ?(?:acres? )?(?:and|to|-) ?(\d+(?:\.\d+)?|one|two|three|five|ten|twenty) acres?\b`)))) {
      const [a, b] = [acres(m[1]), acres(m[2])].sort((x, y) => x - y);
      if (a > 0 && b > a) hit({ lotMin: Math.round(a * SQFT_PER_ACRE), lotMax: Math.round(b * SQFT_PER_ACRE) }, `Lot ${a}–${b} acres`);
    }
    if ((m = take(new RegExp(String.raw`\blots? (?:size )?(?:under|below|less than|smaller than|up to|no more than|max(?:imum)?(?: of)?) (?:(\d[\d,]{2,})\s?${SQL}|${AC})`)))
      || (m = take(new RegExp(String.raw`\b(?:under|below|less than|smaller than|up to|no more than) (?:(\d[\d,]{2,})\s?${SQL}|${AC}) (?:lots?|yards?|of land)\b`)))
      || (m = take(new RegExp(String.raw`\b(?:under|below|less than|smaller than|no more than|up to) ()${AC}\b`)))) {
      const sq = m[1] ? +m[1].replace(/,/g, "") : Math.round(acres(m[2]) * SQFT_PER_ACRE);
      if (sq >= 500) hit({ lotMax: sq }, `Lot under ${lotLabel(sq)}`);
    }
    if ((m = take(new RegExp(String.raw`\blots? (?:size )?(?:of |over |above |at least |more than |min(?:imum)? (?:of )?)?(\d[\d,]{2,})\s?\+?\s?${SQL}\+?|\b(?:over |above |at least |more than )?(\d[\d,]{2,})\s?\+?\s?${SQL}\+? (?:lots?|yards?)\b`)))) {
      const sq = +(m[1] ?? m[2]).replace(/,/g, ""); if (sq >= 500) hit({ lotMin: sq }, `Lot ${lotLabel(sq)}+`);
    }
    if ((m = take(new RegExp(String.raw`\b(?:between |from )?(\d[\d,]{2,}) ?(?:${SQL} )?(?:and|to|-) ?(\d[\d,]{2,})\s?${SQL}`)))) {
      const [a, b] = [+m[1].replace(/,/g, ""), +m[2].replace(/,/g, "")].sort((x, y) => x - y);
      if (a >= 100 && b > a) hit({ sqftMin: a, sqftMax: b }, `${a.toLocaleString("en-US")}–${b.toLocaleString("en-US")} sq ft`);
    }
  }

  // ----- HOA (before the monthly payment, so "HOA under 400 a month" isn't read as a payment) -----
  const PER_MONTH = String.raw`(?:\s?(?:\/|per |a |each )\s?(?:mo|month)\b)?`;
  const MORE = "(?:over|above|more than|at least|min(?:imum)?(?: of)?|greater than)";
  // A fee comparison belongs to HOA, even if the buyer phrases it as a ceiling.
  if ((m = take(new RegExp(String.raw`\bno (?:hoa|association|condo fees?)(?: fees?| dues)? (?:over|above|more than|greater than)\s?${MONEY}${PER_MONTH}`)))) {
    const hoaMax = toMoney(m[1], m[2]);
    hit({ hoaMax }, `HOA up to ${money(hoaMax)}/mo`);
  } else if ((m = take(new RegExp(String.raw`\b(?:hoa|association|condo fees?)(?: fees?| dues)? (over|above|more than|at least|greater than)\s?${MONEY}${PER_MONTH} (?:and )?(under|below|less than|up to|at most)\s?${MONEY}${PER_MONTH}`)))) {
    const lo = toMoney(m[2], m[3]) + (m[1] === "at least" ? 0 : 1);
    const hi = toMoney(m[5], m[6]) - (/^(up to|at most)$/.test(m[4]) ? 0 : 1);
    if (lo <= hi) hit({ hoaMin: lo, hoaMax: hi }, `HOA ${money(lo)}–${money(hi)}/mo`);
    else { skipped.push("Conflicting HOA limits"); settled++; }
  } else if (take(/\b(no|without|zero|w o)( an| any| monthly)? (?:(?:hoa|h o a|association)( fees?| dues)?|(?:condo|maintenance) (?:fees?|dues))\b|\bhoa free\b|\bno fees?\b/)) hit({ hoaMax: 0 }, "No HOA fee");
  else if ((m = take(new RegExp(String.raw`\b(?:hoa|association|condo fees?|maintenance)(?: fees?| dues)?\s?(?:is |of )?(?:between |from )?${MONEY}\s?(?:and|to|-)\s?${MONEY}${PER_MONTH}`)))) {
    const [lo, hi] = [toMoney(m[1], m[2]), toMoney(m[3], m[4])].sort((a, b) => a - b);
    hit({ hoaMin: lo, hoaMax: hi }, `HOA ${money(lo)}–${money(hi)}/mo`);
  } else if ((m = take(new RegExp(String.raw`\b(?:hoa|association|condo fees?|maintenance)(?: fees?| dues)?\s?(?:is |of )?${MORE}\s?${MONEY}${PER_MONTH}`)))
    || (m = take(new RegExp(String.raw`\b${MORE}\s?${MONEY}${PER_MONTH} ?(?:hoa(?: fees?| dues)?|(?:association|condo|maintenance) (?:fees?|dues))\b`)))) {
    const amount = toMoney(m[1], m[2]);
    const inclusive = /\b(at least|min(?:imum)?)\b/.test(m[0]);
    if (amount != null) {
      const hoaMin = amount + (inclusive ? 0 : 1); // MLS monthly fees are whole dollars.
      hit({ hoaMin }, `HOA at least ${money(hoaMin)}/mo`);
    }
  }
  else if ((m = take(new RegExp(String.raw`\b(?:low |cheap )?(?:hoa|association|condo fees?|maintenance)(?: fees?| dues)?\s?(?:is |of )?(?:under|below|less than|up to|max(?:imum)?(?: of)?|no more than)\s?${MONEY}${PER_MONTH}`)))) {
    const n = toMoney(m[1], m[2]); if (n != null) hit({ hoaMax: n }, `HOA up to ${money(n)}/mo`);
  } else if ((m = take(new RegExp(String.raw`\b(?:under|below|less than|up to|max(?:imum)?(?: of)?|no more than) \$?\s?(\d{2,4})${PER_MONTH} ?(?:hoa(?: fees?| dues)?|(?:association|condo|maintenance) (?:fees?|dues))\b`)))) {
    hit({ hoaMax: +m[1] }, `HOA up to ${money(+m[1])}/mo`); // "under $300 HOA"
  } else if (take(/\blow (hoa|association|condo|maintenance)( fees?| dues)?\b/)) hit({ hoaMax: 300 }, "HOA up to $300/mo");

  // Loan transfer rates are not searchable. Never treat "under 3%" as a $3,000 price cap.
  if (/\b(?:assumable|asumibles?)\b/.test(t) && (m = take(/\b(?:under|below|less than|up to|at most|above|over|more than|at least) \d{1,2}(?:\.\d+)? ?(?:%|percent\b)(?! down\b)(?: (?:interest )?rate\b)?/))) {
    skipped.push("Assumable loan rate " + m[0]); settled++;
  }

  // ----- down payment and rate for the monthly payment ("with 10% down", "at a 6.5% rate") -----
  if ((m = take(/\b(?:with |putting |put |pay )?(\d{1,2}(?:\.\d)?) ?(?:%|percent) (?:down|down payment)\b|\bdown payment (?:of )?(\d{1,2}(?:\.\d)?) ?(?:%|percent)/))) {
    const n = Number(m[1] ?? m[2]); if (n >= 0 && n <= 100) hit({ payDown: n }, `${n}% down`);
  }
  if ((m = take(/\b(?:at |with )?(?:an? )?(\d(?:\.\d{1,3})?) ?(?:%|percent) (?:interest |mortgage )?rate\b|\b(?:interest |mortgage )?rate (?:of |at )?(\d(?:\.\d{1,3})?) ?(?:%|percent)/))) {
    const n = Number(m[1] ?? m[2]); if (n > 0 && n < 20) hit({ payRate: n }, `${n}% rate`);
  }

  // ----- monthly payment -----
  if ((m = take(new RegExp(String.raw`(?:payment|monthly)?\s?(?:under|below|less than|up to|max(?:imum)?(?: of)?|no more than)?\s?${MONEY}\s?(?:\/|per |a |each )?\s?(?:mo|month|monthly)\b(?: payment)?`)))
    || (m = take(new RegExp(String.raw`\b(?:monthly payments?|payments?|monthly)\s(?:of |is |around |at )?(?:under|below|less than|up to|max(?:imum)?(?: of)?|no more than)\s?${MONEY}`)))) {
    const n = toMoney(m[1], m[2]);
    if (n) hit({ payMax: n }, `Payment up to $${n.toLocaleString("en-US")}/mo`);
  }

  // ----- beds / baths -----
  const NUM = String.raw`(\d+(?:\.\d)?|one|two|three|four|five|six)`;
  const num = (s) => WORD_NUM[s] ?? parseFloat(s);
  // "More than 3 beds" is 4 or more. The site can only ask for at least so many, so "up to 3 beds" is said, not turned around.
  t = t.replace(new RegExp(String.raw`\b(?:over|more than|greater than) ${NUM} ?(?=bed|br\b|bd|bath|ba\b)`, "g"), (m, n) => `${Math.floor(num(n)) + 1} `);
  while ((m = take(new RegExp(String.raw`\b(?:under|below|less than|fewer than|up to|at most|no more than|max(?:imum)?(?: of)?) ${NUM} ?(bed|bath)(?: ?rooms?|s)?\b`)))) {
    skipped.push(`${/under|below|less|fewer/.test(m[0]) ? "fewer than" : "up to"} ${m[1]} ${m[2]}s (the site can only ask for at least that many)`); settled++;
  }
  // "2 to 3 bedrooms", "de 2 a 3 habitaciones": at least 2, and the 3 is said.
  for (const [what, most] of [["bed(?: ?rooms?|s)?|br|bd", "beds"], ["(?:full )?(?:bath(?: ?rooms?|s)?|ba)", "baths"]]) {
    const range = new RegExp(String.raw`\b(?:between |from |de |desde )?(\d(?:\.5)?|one|two|three|four|five|six) ?(?:to|-|or|and|a|o|y|hasta) ?(\d(?:\.5)?|one|two|three|four|five|six) ?(?:${what})\b`), r = t.match(range);
    if (!r) continue;
    const [lo, hi] = [num(r[1]), num(r[2])].map(what[0] === "b" ? Math.floor : Math.ceil);
    if (!(lo >= 1 && hi > lo)) continue;
    take(range);
    hit({ [`${most}Min`]: lo }, `${lo}+ ${most}`);
    skipped.push(`up to ${hi} ${most} (the site can only ask for at least that many)`); settled++;
  }
  // The MLS counts a half bath as one: a home with 2.5 baths is listed with 3, so "2.5 baths" asks for 3 or more.
  if ((m = take(/\b(\d)\s?\/\s?(\d(?:\.5)?)\b/))) { const b = Math.ceil(+m[2]); hit({ bedsMin: +m[1], bathsMin: b }, `${m[1]}+ beds, ${b}+ baths`); }
  if ((m = take(new RegExp(String.raw`\b${NUM}\s?\+?\s?(?:or more )?(?:bed ?rooms?|beds?|br|bd|bdrm)s?\b`)))) { const n = Math.floor(num(m[1])); if (n >= 1 && n <= 10) hit({ bedsMin: n }, `${n}+ beds`); }
  if ((m = take(new RegExp(String.raw`\b${NUM}\s?\+?\s?(?:or more )?(?:full )?(?:bath ?rooms?|baths?|ba)\b`)))) { const n = Math.ceil(num(m[1])); if (n >= 1 && n <= 10) hit({ bathsMin: n }, `${n}+ baths`); }

  // ----- size, lot, year, garage, stories -----
  const SQ = String.raw`(?:sq\.? ?ft\.?|sqft|square (?:feet|foot)|sf)`;
  if (patch.sqftMin != null) { /* range already read */ }
  else if ((m = take(new RegExp(String.raw`\b(under|below|less than|up to|max(?:imum)?)\s?(\d[\d,]{2,})\s?${SQ}`)))) { const n = +m[2].replace(/,/g, ""); hit({ sqftMax: n }, `Up to ${n.toLocaleString("en-US")} sq ft`); }
  else if ((m = take(new RegExp(String.raw`\b(?:over|above|more than|at least|min(?:imum)?)?\s?(\d[\d,]{2,})\s?\+?\s?${SQ}`)))) { const n = +m[1].replace(/,/g, ""); hit({ sqftMin: n }, `${n.toLocaleString("en-US")}+ sq ft`); }
  if (patch.lotMin == null && patch.lotMax == null && (m = take(/\b(half|quarter|\d+(?:\.\d+)?|one|two|three|four|five|ten)\s?\+?\s?(an )?acres?( lots?| parcels?| of land| property| properties)?\b/))) {
    t = t.replace(/\blots? (?:size )?(?:of |over |at least |more than |min(?:imum)? (?:of )?)?(?=\s)/, " "); // "lot over 1 acre"
    const a = m[1] === "half" ? 0.5 : m[1] === "quarter" ? 0.25 : num(m[1]);
    if (a > 0) hit({ lotMin: Math.round(a * SQFT_PER_ACRE) }, `Lot ${a}+ acre${a > 1 ? "s" : ""}`);
  }
  if (patch.lotMin == null && patch.lotMax == null && take(/\b(on |with |some |large |lots of )?(acreage|acres)\b/)) hit({ lotMin: SQFT_PER_ACRE }, "Lot 1+ acre");
  if (patch.lotMin == null && take(/\b(big|large|huge|oversized|deep|spacious) (lot|yard|back ?yard|property)\b/)) hit({ lotMin: 10890 }, "Lot ¼+ acre");
  if (patch.yearMin == null && (m = take(/\b(?:built|constructed)?\s?(after|since|newer than|in or after|from)\s((?:19|20)\d{2})\b/))) hit({ yearMin: +m[2] }, `Built ${m[2]} or later`);
  if (patch.yearMax == null && (m = take(/\b(?:built|constructed)?\s?(before|older than|prior to)\s((?:19|20)\d{2})\b/))) hit({ yearMax: +m[2] }, `Built ${m[2]} or earlier`);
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
    if ((m = take(new RegExp(String.raw`\b(?:under|below|less than|up to|at most|max(?:imum)?(?: of| price)?|no more than|budget(?: of| is)?|cheaper than)\s?${MONEY}`)))) { const n = toMoney(m[1], m[2], P); if (n) hit({ priceMax: n }, `Up to ${money(n)}`); }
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
  const quiet = /\bquiet (street|road|block|cul ?de ?sac)\b|\b(not|isn ?t|never) on a (busy|main|major) (street|road)\b|\baway from (traffic|busy roads?|main roads?|major roads?|the highway)\b|\bno (traffic|road) noise\b|\bquiet (neighbou?rhood|area)\b|\bcalle tranquila\b/;
  if (take(quiet)) { while (take(quiet)); hit({ awayBusy: true }, "Away from busy roads"); }
  // Needs "+", "rated" or a review word, so "5 star resort amenities" isn't a rating filter.
  if ((m = take(/\b(\d(?:\.5)?) ?\+ ?stars?\b(?: tour)?(?: (?:reviews?|ratings?|tours?))?|\b(?:rated |reviews? (?:of )?|rating (?:of )?)(\d(?:\.5)?) ?stars?\b(?: (?:and up|or (?:more|better|higher|above)))?|\b(\d(?:\.5)?) ?stars? (?:and up|or (?:more|better|higher|above)|reviews?|ratings?|rated|tours?)\b/))) {
    m[1] = m[1] ?? m[2] ?? m[3];
    const n = Number(m[1]), v = n >= 4.5 ? 4.5 : n >= 4 ? 4 : n >= 3 ? 3 : null;
    if (v) hit({ minRating: v }, `${v}+ star tour reviews`);
  }
  if (take(/\b(with|has|have|having)( tour)? reviews?\b|\breviewed\b|\btour reviews?\b/)) hit({ reviewedOnly: true }, "Has tour reviews");
  if ((m = take(new RegExp(String.raw`\b(?:listed|on (?:the )?market|new)(?: for)?(?: in| within)? (?:the )?(?:last|past|less than|under|within|fewer than) ${NUMW} (days?|weeks?|months?)\b|\b(?:last|past) ${NUMW} (days?|weeks?)\b`)))) {
    const n = nw(m[1] ?? m[3]), unit = m[2] ?? m[4], d = n * (/week/.test(unit) ? 7 : /month/.test(unit) ? 30 : 1);
    if (d >= 1 && d <= 365) hit({ domMax: d }, `Listed in the last ${d} day${d > 1 ? "s" : ""}`);
  } else if (take(/\b(last|past) (two|2) weeks\b/)) hit({ domMax: 14 }, "Listed in the last 14 days");
  if (take(/\b(listed|new) today\b|\blast 24 hours\b/)) hit({ domMax: 1 }, "Listed in the last day");
  else if (take(/\b(new listings?|newly listed|just listed|this week|last (7|seven) days|past week)\b/)) hit({ domMax: 7 }, "Listed in the last 7 days");
  else if (take(/\b(last|past) (30 days|month)\b|\bthis month\b/)) hit({ domMax: 30 }, "Listed in the last 30 days");
  if (take(/\b(?:no|not|exclude|excluding|without|hide|skip)(?: any)? (?:contingent|under contract|active under contract)(?: listings| offers?| homes)?\b|\b(?:only active|active only|active listings only|just active)\b/)) hit({}, "Active listings only");
  if (take(/\b(?:no|not|exclude|excluding|without|hide|skip)(?: any)? pending(?: listings| homes)?\b/)) hit({}, "Active listings only");
  else if (take(/\b(pending|under contract)\b/)) hit({}, "Only active listings are shown");
  // "price drop of 10%", "cut 15%+", "biggest price drops"
  if ((m = take(/\b(?:price )?(?:cut|drop|reduc\w*|down)\w* (?:of |by |at least )?(\d{1,2}) ?(?:%|percent)\+?(?: or more)?|\b(\d{1,2}) ?(?:%|percent)\+? (?:price )?(?:cut|drop|reduc\w*|off|below original)/))) {
    const n = Number(m[1] || m[2]); if (n > 0 && n < 80) hit({ cutMin: n, sort: "cutPct" }, `Price cut ${n}%+`);
  }
  // "biggest price drops" = sort by the cut; "with price cuts" = only homes that have one (and sort).
  if (take(/\b(biggest|largest|most|steepest) (price )?(cuts|drops|reductions)\b/)) hit({ sort: "cutPct" }, "Biggest price cuts first");
  else if (take(/\b(with|had|have|having|recent) (a |any )?price (cuts?|drops?|reductions?)\b|\bprice (cuts|drops|reductions)\b/)) hit({ sort: "cutPct", cutMin: patch.cutMin ?? 1 }, "Has a price cut");
  if (take(/\b(?:lowest|cheapest|best|least)(?: price)? (?:per|a) (?:square foot|sq ?ft|sqft|foot)\b|\bprice per (?:square foot|sq ?ft|sqft) (?:lowest|cheapest)\b/)) hit({ sort: "ppsf" }, "Lowest price per sq ft first");
  else if (take(/\b(biggest|largest|most) (lots?|land|yards?|acreage)\b/)) hit({ sort: "lot" }, "Biggest lot first");
  else if (take(/\b(highest|best|top)[- ](rated|reviewed)(?! ?(?:elementary |middle |high )?schools?)( homes| tours| listings)?\b|\bbest (tour )?reviews\b/)) hit({ sort: "rating" }, "Best tour reviews first");
  else if (take(/\bmost (tour )?(reviews|reviewed)\b/)) hit({ sort: "reviews" }, "Most tour reviews first");
  if (take(/\b(cheapest|lowest price(d)?|least expensive)\b/) || (!patch.sort && take(/\b(cheap|affordable|inexpensive)\b(?! housing)/))) hit({ sort: "priceAsc" }, "Cheapest first");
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

  // ----- home type ("house" alone is a single-family home, as the AI reads it) -----
  const excluded = new Set();
  for (const [re, type] of TYPES) {
    const not = new RegExp(String.raw`\b(?:no|not|without|w o|except|excluding)(?: an?| any)? (?:${re.source})`);
    if (!take(not)) continue; // "no condos" isn't "condos"
    while (take(not)); // "no townhouses or villas"
    excluded.add(type);
  }
  for (const [re, type] of TYPES) if (take(re)) { patch.types = [...(patch.types || []), type]; understood.push(type); filterHits++; }
  const house = /\b(?:(open|guest|club|pool|whole|carriage) )?houses?\b(?! (?:hunt|payment|boat))/; // not "open house", "guest house"
  if (!patch.types && (m = t.match(house)) && !m[1] && take(house)) hit({ types: ["Single Family"] }, "Single Family");

  if (excluded.size) {
    const types = (patch.types || HOME_TYPES).filter(type => !excluded.has(type));
    if (types.length) { patch.types = types; understood.push(...types.filter(type => !understood.includes(type))); filterHits++; }
    else { delete patch.types; skipped.push("Conflicting home types"); settled++; }
  }

  // ----- features -----
  for (const [re, key, label] of FEATURES) {
    const neg = new RegExp(String.raw`\b(no|not|without|w o)( a| an| any)? (?:` + re.source.replace(/^\\b/, "") + ")");
    if (take(neg)) {
      if (key === "pool") hit({ noPool: true }, "No pool");
      else skipped.push(`no ${label.toLowerCase()} (the site can only require a feature, not exclude it)`);
      while (take(re)); continue;
    }
    if (take(re)) hit({ [key]: true }, label);
  }

  if (take(/\b(?:no|not|without) (?:any |a )?special assessments?\b/)) { skipped.push("no special assessment (the site can't exclude that)"); settled++; }
  // ----- "no special assessment", "without carpet": the site can't exclude these, and a keyword would
  // find exactly the listings that mention them, so say so instead -----
  while ((m = take(/\b(?:no|not|without|non|never)\s+(?:a |an |any )?((?:(?:homes?|houses?|condos?|properties|that|which|were|was|been|have|has|the|ones?|listings?)\s+)*[a-z][a-z-]*(?: [a-z][a-z-]*)?)/))) {
    const what = m[1].split(" ").filter((w) => !STOP.has(w)).join(" ");
    if (what) skipped.push(`no ${what} (the site can't exclude that)`);
  }

  // ----- wishes only a description can mention: one is answered here, several go to the AI -----
  let soft = "", wishes = 0;
  for (const [re, label, phrases] of WISHES) {
    if (!take(re)) continue;
    while (take(re)); // "home office with an office"
    if (!wishes++) { soft = label; patch.softQ = phrases.join("|"); patch.softLabel = label; filterHits++; } else skipped.push(label);
  }

  // ----- whatever is left: search listing descriptions for it -----
  const left = norm(t).split(" ").filter((w) => w && !STOP.has(w)), rest = left.filter((w) => !/^\d+$/.test(w));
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
  // (A number nobody used means something was missed.)
  const complete = (filterHits > 0 || settled > 0) && skipped.length === settled && !left.length && !patch.keyword && !blocked;
  return { patch, understood, skipped, blocked, soft, isPrompt: filterHits > 0 || blocked || settled > 0, complete, left, words: norm(text).split(" ").filter(Boolean).length };
}

// Only exact, testable requests move out of the unsupported list. Keep more
// specific wishes (for example "assumable loans under 3%") for owner review.
export function supportedRequest(text) {
  const q = String(text || "").trim().toLowerCase();
  if (/^(?:assumable (?:loans?|mortgages?)|(?:hipotecas?|pr[ée]stamos?) asumibles?)$/.test(q)) return "assumable";
  if (/^(?:no|without|sin) (?:condos?|condominios?|apartamentos?)$/.test(q)) return "types";
  if (/^hoa (?:over|above|at least|more than|>|m[áa]s de) \$?[\d,]+$/.test(q) && parseSearch(q).patch.hoaMin != null) return "hoaMin";
  return null;
}
