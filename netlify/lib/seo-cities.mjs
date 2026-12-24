// City pages for search engines, in English and Spanish:
//   /fl, /fl/<city>, /fl/<city>/<filter>   and   /es/fl, /es/fl/<city>, /es/fl/<city>/<filter>
// Every number is counted from the listings and the public data the site already has. A filter page exists only where
// the city has enough matching homes and, for flood zones and busy roads, where most of its homes have been checked.
// Not translated, as on the rest of the site: listing text, office names, addresses and the BeachesMLS notice.
import { indexTag, getState, readIndex, indexReadAt, getJSON, setJSON, updateJSON } from "./store.mjs";
import { esc, money, slugify, siteUrl, listingPath, contentPage, publishedReviews, reviewsForListing, avgRating, cityGroups, rowToListing } from "./seo.mjs";
import { defaults, matches, median, cutPct, applyFlood, applyPlaces, setPhraseKeys, PHRASE_FILTERS } from "../../js/filters.js";
import { openHouseFrom, openThisWeek, slotDay, slotTime } from "../../js/openhouse.js";
import { savedOpenHouses } from "./openhouses.mjs";
import { heldFromPages } from "./visibility.mjs";
import { loadFlood } from "./flood.mjs";
import { loadPlaces, compact } from "./places.mjs";
import { searchRemarksAny } from "./remarks.mjs";

const MIN_CITY_LISTINGS = 15, MIN_FILTER_LISTINGS = 10, CITY_PAGE_LISTINGS = 120, READY = 0.8;
// Shown first on /fl and linked from the homepage.
export const FEATURED_CITIES = ["Miami", "Fort Lauderdale", "Boca Raton", "West Palm Beach", "Hollywood", "Miami Beach", "Coral Springs",
  "Pembroke Pines", "Delray Beach", "Boynton Beach", "Pompano Beach", "Jupiter", "Port St. Lucie", "Hialeah", "Homestead"];
const n = (v) => Number(v).toLocaleString("en-US");
const es = (lang) => lang === "es";
const TYPES_ES = { Condo: ["condominio", "condominios"], "Single Family": ["casa independiente", "casas independientes"], Townhouse: ["townhouse", "townhouses"], "Multi-Family": ["multifamiliar", "multifamiliares"], "Mobile/Manufactured": ["casa móvil", "casas móviles"], Land: ["terreno", "terrenos"] };
const TYPES_EN = { Condo: ["condo", "condos"], "Single Family": ["single-family home", "single-family homes"], Townhouse: ["townhouse", "townhouses"], "Multi-Family": ["multi-family property", "multi-family properties"], "Mobile/Manufactured": ["mobile home", "mobile homes"], Land: ["lot", "lots"] };
const typeName = (t, count, lang) => { const x = (es(lang) ? TYPES_ES : TYPES_EN)[t]; return x ? x[count === 1 ? 0 : 1] : String(t || "").toLowerCase(); };

/* ---------------- the filter pages ---------------- */
/** slug -> which homes (the site's own filter), what must be known first, and the words in each language. */
export const FILTER_PAGES = {
  "no-flood-zone": {
    filter: { noFloodZone: true }, known: (l) => l.demo.FloodZone != null || l.demo.FloodZoneFema != null,
    en: { link: "Outside high-risk flood zones", title: (c) => `${c}, FL homes outside FEMA flood zones`, h1: (c) => `${c}, FL homes outside FEMA's high-risk flood zones`,
      lede: (k, c) => `${k} for sale in ${c}, FL ${k.startsWith("1 ") ? "is" : "are"} mapped outside FEMA's special flood hazard areas (zone X).`,
      note: "From FEMA's National Flood Hazard Layer at each home's map point. Homes outside these areas can still flood, and lenders and insurers make their own check." },
    es: { link: "Fuera de zonas de alto riesgo de inundación", title: (c) => `Casas en ${c}, FL fuera de zonas de inundación de FEMA`, h1: (c) => `Casas en ${c}, FL fuera de las zonas de alto riesgo de inundación`,
      lede: (k, c) => `${k} en venta en ${c}, FL ${k.startsWith("1 ") ? "está" : "están"} fuera de las zonas especiales de riesgo de inundación de FEMA (zona X), según su mapa.`,
      note: "Según el mapa National Flood Hazard Layer de FEMA en el punto de cada casa. Una casa fuera de estas zonas también puede inundarse; los bancos y las aseguradoras hacen su propia revisión." },
  },
  "away-from-busy-roads": {
    filter: { awayBusy: true }, known: (l) => l.demo.PlacesKnown === true,
    en: { link: "Away from busy roads", title: (c) => `${c}, FL homes away from busy roads`, h1: (c) => `${c}, FL homes away from busy roads`,
      lede: (k, c) => `${k} for sale in ${c}, FL ${k.startsWith("1 ") ? "has" : "have"} no road with 10,000 or more cars a day within about 500 feet.`,
      note: "From Florida Department of Transportation traffic counts. It says nothing about other noise, such as trains, planes or neighbors, so listen for yourself on a tour." },
    es: { link: "Lejos de calles con mucho tráfico", title: (c) => `Casas en ${c}, FL lejos de calles con mucho tráfico`, h1: (c) => `Casas en ${c}, FL lejos de calles con mucho tráfico`,
      lede: (k, c) => `${k} en venta en ${c}, FL no ${k.startsWith("1 ") ? "tiene" : "tienen"} calles con 10,000 autos o más al día a menos de unos 500 pies (150 metros).`,
      note: "Según los conteos de tráfico del Departamento de Transporte de Florida. No incluye otros ruidos, como trenes, aviones o vecinos: escúchelo usted mismo en la visita." },
  },
  "assumable-mortgage": {
    filter: { assumable: true }, phrases: "assumable",
    en: { link: "Assumable mortgage", title: (c) => `${c}, FL homes with assumable mortgages`, h1: (c) => `${c}, FL homes that mention an assumable mortgage`,
      lede: (k, c) => `${k} for sale in ${c}, FL ${k.startsWith("1 ") ? "says" : "say"} in the description that the seller's mortgage can be assumed.`,
      note: "Found in the listing descriptions. The buyer must be approved by the lender, and usually pays the difference between the price and the loan balance. Ask the listing agent for the loan's type, rate and balance." },
    es: { link: "Hipoteca asumible", title: (c) => `Casas en ${c}, FL con hipoteca asumible`, h1: (c) => `Casas en ${c}, FL que mencionan una hipoteca asumible`,
      lede: (k, c) => `${k} en venta en ${c}, FL ${k.startsWith("1 ") ? "dice" : "dicen"} en la descripción que la hipoteca del vendedor se puede asumir.`,
      note: "Encontradas en las descripciones de los anuncios. El banco debe aprobar al comprador, que normalmente paga la diferencia entre el precio y el saldo del préstamo. Pregunte al agente del anuncio por el tipo, la tasa y el saldo." },
  },
  "price-cuts": {
    filter: { priceReduced: true }, sort: (a, b) => cutPct(b) - cutPct(a),
    en: { link: "Price cuts", title: (c) => `${c}, FL homes with price cuts`, h1: (c) => `${c}, FL homes with price cuts`,
      lede: (k, c) => `${k} for sale in ${c}, FL ${k.startsWith("1 ") ? "is" : "are"} now listed below the original asking price. The biggest cuts come first.`,
      note: "Compared with the original asking price in the listing. A cut doesn't mean the home is priced below its market value." },
    es: { link: "Rebajas de precio", title: (c) => `Casas rebajadas en ${c}, FL`, h1: (c) => `Casas en ${c}, FL con rebaja de precio`,
      lede: (k, c) => `${k} en venta en ${c}, FL ${k.startsWith("1 ") ? "cuesta" : "cuestan"} ahora menos que el precio original. Primero, las mayores rebajas.`,
      note: "En comparación con el precio original del anuncio. Una rebaja no significa que la casa cueste menos que su valor de mercado." },
  },
  "open-houses": {
    filter: { openHouse: true }, sort: (a, b) => openThisWeek(a.demo.OpenHouse).s - openThisWeek(b.demo.OpenHouse).s,
    en: { link: "Open houses this week", title: (c) => `${c}, FL open houses this week`, h1: (c) => `Open houses this week in ${c}, FL`,
      lede: (k, c) => `${k} in ${c}, FL ${k.startsWith("1 ") ? "has an open house" : "have open houses"} in the next 7 days, soonest first.`,
      note: "Times come from the listing brokerage and can change, so check before you go. After a visit, keep private notes on iToured or tell the next buyer what the photos don't show." },
    es: { link: "Casas abiertas esta semana (open house)", title: (c) => `Casas abiertas (open house) en ${c}, FL esta semana`, h1: (c) => `Casas abiertas esta semana en ${c}, FL (open house)`,
      lede: (k, c) => `${k} en ${c}, FL ${k.startsWith("1 ") ? "tiene" : "tienen"} visita abierta (open house) en los próximos 7 días, de la más próxima a la más lejana.`,
      note: "La inmobiliaria del anuncio pone los horarios y pueden cambiar: confírmelos antes de ir. Después de la visita, guarde notas privadas en iToured o cuéntele al próximo comprador lo que las fotos no muestran." },
  },
};

/* ---------------- the homes, with the public data on them ---------------- */
let memo = null; // { tag, at, cities: Map slug -> { slug, name, county, homes, pages: { filter: [homes] }, stats } }
async function cityData() {
  const tag = await indexTag();
  if (memo?.tag === tag && Date.now() - memo.at < 30 * 60e3) return memo.cities;
  const [groups, flood, places, open, assumable] = await Promise.all([cityGroups(), loadFlood(), loadPlaces(), savedOpenHouses(),
    searchRemarksAny(PHRASE_FILTERS.assumable.yes, PHRASE_FILTERS.assumable.no).catch(() => ({ searched: 0, keys: [] }))]);
  const near = compact(places), phrasesReady = Boolean(assumable.searched);
  setPhraseKeys("assumable", new Set(assumable.keys));
  const cities = new Map();
  for (const g of groups.values()) {
    const all = g.listings;
    for (const l of all) { l.ListingId ||= l.ListingKey; l.demo.OpenHouse = open[l.ListingId] ? openHouseFrom(open[l.ListingId], l.County) : null; }
    applyFlood(all, flood.zones || {}); applyPlaces(all, near);
    const homes = all.filter((l) => l.PropertyType !== "Land"), pages = {};
    for (const [slug, p] of Object.entries(FILTER_PAGES)) {
      if (p.phrases && !phrasesReady) continue;
      if (p.known && homes.filter(p.known).length < homes.length * READY) continue;
      const f = { ...defaults(), ...p.filter }, found = homes.filter((l) => !l.NoPin && matches(l, f));
      if (found.length >= MIN_FILTER_LISTINGS) pages[slug] = p.sort ? found.sort(p.sort) : found;
    }
    const known = homes.filter(FILTER_PAGES["no-flood-zone"].known);
    cities.set(g.slug, { slug: g.slug, name: g.name, county: g.county, all, homes, pages, stats: {
      median: median(homes.map((l) => l.ListPrice)), ppsf: median(homes.filter((l) => l.LivingArea > 200).map((l) => l.ListPrice / l.LivingArea)),
      min: homes.reduce((a, l) => Math.min(a, l.ListPrice), Infinity), max: homes.reduce((a, l) => Math.max(a, l.ListPrice), 0),
      cuts: homes.filter((l) => l.demo.PriceReduced).length,
      // (days on market can be out of date on a listing nobody has touched for a while: about 4 in 100)
      fresh: homes.filter((l) => l.demo.DaysOnMarket != null && l.demo.DaysOnMarket <= 7 && Date.now() - Date.parse(l.ModificationTimestamp) < 9 * 864e5).length,
      dry: known.length >= 20 && known.length >= homes.length * READY ? Math.round((100 * known.filter((l) => l.demo.FloodZone === "X").length) / known.length) : null,
    } });
  }
  cities.from = groups.from;
  memo = { tag, at: Date.now(), cities };
  return cities;
}

/* ---------------- worked out every 3 hours, and saved small ---------------- */
// Working out every city takes a new server copy about 12 seconds (the whole listings file, 24 MB). So the scheduled
// function (cities-scheduled.mjs) does it every 3 hours and saves what the pages show, in one of two places in turn, "a"
// and "b": "cities/<a|b>/index" (names and counts) and "cities/<a|b>/<0-63>" (each city's numbers and the listings on its
// pages, as rows of the listings file). "cities/now" says which place is complete and is changed last, so a page never
// mixes two rounds, also when saving was cut off halfway. A page reads that and one part. Without them, or when they're too
// old, one server works it out and saves it for everybody ("cities/lease") while the others wait for it.
const SHARDS = 64, CITIES_MAX_AGE = 3.9 * 3600e3; // (and 8 hours at the edge, seo-city.mjs: MLS data at most 12 hours old)
const shardOf = (slug) => { let h = 0; for (const c of slug) h = (h * 31 + c.charCodeAt(0)) % 9973; return h % SHARDS; };
const byChange = (a, b) => String(b.ModificationTimestamp || "").localeCompare(String(a.ModificationTimestamp || ""));

const pageBit = (s) => 1 << Object.keys(FILTER_PAGES).indexOf(s);
/** Works out every city: { head, shards }, as saved. */
async function buildCities() {
  const [cities, index, reviews, st] = [await cityData(), await readIndex(), await publishedReviews(), await getState().catch(() => null)];
  // (`from`: when these listings were read. One that left the site after that is left out when a page is made.)
  const head = { at: Date.now(), asOf: st?.lastSyncTimestamp || null, from: Math.min(cities.from, indexReadAt()), cities: [] };
  const shards = Array.from({ length: SHARDS }, () => ({ at: head.at, asOf: head.asOf, from: head.from, cities: {} }));
  for (const c of cities.values()) {
    if (c.all.length < MIN_CITY_LISTINGS || !c.homes.length) continue;
    const homes = {}, keep = (list) => list.filter((l) => index[l.ListingKey]).map((l) => { homes[l.ListingKey] ||= l.demo.OpenHouse ? [index[l.ListingKey], l.demo.OpenHouse] : [index[l.ListingKey]]; return l.ListingKey; });
    const reviewed = c.all.filter((l) => reviewsForListing(l, reviews).length), has = new Set(reviewed), types = {};
    for (const l of c.homes) types[l.PropertyType || ""] = (types[l.PropertyType || ""] || 0) + 1;
    const pages = Object.fromEntries(Object.entries(c.pages).map(([s, found]) => [s, { n: found.length, mid: median(found.map((l) => l.ListPrice)),
      list: keep((FILTER_PAGES[s].sort ? found : [...found].sort(byChange)).slice(0, CITY_PAGE_LISTINGS)) }]));
    // Every open house's times and price, so a page can count the ones still to come when it's made.
    const opens = c.homes.filter((l) => l.demo.OpenHouse).map((l) => [l.demo.OpenHouse, l.ListPrice, l.NoPin ? 1 : 0, l.ListingKey]);
    // Every home of the city, small: [price, type, the pages it's on, cut]. One that leaves the site is taken off the counts too.
    const tally = Object.fromEntries(c.all.map((l) => [l.ListingKey, [l.ListPrice, l.PropertyType || "", 0, l.PropertyType !== "Land" && l.demo.PriceReduced ? 1 : 0]]));
    for (const [s, found] of Object.entries(c.pages)) for (const l of found) tally[l.ListingKey][2] |= pageBit(s);
    const about = { slug: c.slug, name: c.name, county: c.county, homes: c.homes.length };
    head.cities.push({ ...about, pages: Object.keys(pages) });
    shards[shardOf(c.slug)].cities[c.slug] = { ...about, all: c.all.length, types, stats: c.stats, opens, tally, pages, reviewed: keep(reviewed),
      newest: keep(c.all.filter((l) => !has.has(l)).sort(byChange).slice(0, CITY_PAGE_LISTINGS)), rows: homes };
  }
  return { head, shards };
}
const NOW = "cities/now", LEASE = "cities/lease", LEASE_MS = 45e3, WAIT_MS = 15e3;
const recent = (d) => (d && Date.now() - d.at < CITIES_MAX_AGE ? d : null);
const pointer = () => getJSON(NOW).catch(() => null);
/** One saved part ("index", or a number) of the complete round, or null when there is none, or it's too old. */
async function savedPart(part) {
  for (let i = 0; i < 2; i++) { // (twice: two rounds may have been saved since the pointer was read)
    const now = recent(await pointer());
    if (!now) return null;
    const d = await getJSON(`cities/${now.slot}/${part}`).catch(() => null);
    if (d?.at === now.at) return d;
  }
  return null;
}
/** Works out and saves every city, unless another server is doing it: then waits for that one. */
async function refreshOnce() {
  const mine = `${Date.now()}-${Math.random()}`, before = (await pointer())?.at || 0;
  const free = (l) => !(l && l.until > Date.now());
  // (When the lease can't be saved nothing else can be either: worked out for this page only.)
  const lease = await updateJSON(LEASE, (l) => (free(l) ? { by: mine, until: Date.now() + LEASE_MS } : undefined)).catch(() => null);
  if (lease && lease.by !== mine) {
    for (const stop = Date.now() + WAIT_MS; Date.now() < stop;) {
      await new Promise((r) => setTimeout(r, 400));
      const now = await pointer();
      if (now && now.at > before && recent(now)) return { saved: false }; // (saved by the other one: the caller reads the one part it needs)
    }
    return { ...(await buildCities()), saved: false }; // the other one didn't finish: for this page only
  }
  try {
    const b = await buildCities();
    if (!lease || !b.head.cities.length) return { ...b, saved: false }; // the listings can't be read: keep what's saved
    const slot = (await getJSON(NOW))?.slot === "a" ? "b" : "a";
    await Promise.all([setJSON(`cities/${slot}/index`, b.head), ...b.shards.map((s, i) => setJSON(`cities/${slot}/${i}`, s))]);
    // Took too long, and another server has begun: its round counts, and it may be writing in the same place.
    if ((await getJSON(LEASE))?.by !== mine) return { ...b, saved: false };
    await setJSON(NOW, { slot, at: b.head.at, asOf: b.head.asOf });
    return { ...b, saved: true };
  } finally { if (lease) await updateJSON(LEASE, (l) => (l?.by === mine ? { by: null, until: 0 } : undefined)).catch(() => {}); }
}
let building = null;
/** Works out and saves every city. Returns { head, shards, saved }, or only { saved: false } when another server just did it. */
export const refreshCities = () => (building ||= refreshOnce().finally(() => { building = null; }));
async function cityPart(part) {
  const saved = await savedPart(part);
  if (saved) return saved;
  const pick = (b) => (part === "index" ? b.head : b.shards[part]), b = await refreshCities();
  return b.head ? pick(b) : (await savedPart(part)) || pick(await buildCities());
}
const cityHead = () => cityPart("index");
/** One city, ready to show, or null (unknown, or too few homes). */
async function cityOf(slug) {
  const shard = await cityPart(shardOf(slug));
  const c = Object.hasOwn(shard.cities, slug) ? shard.cities[slug] : null;
  if (!c) return null;
  // A home that has left the site since then, or whose seller stopped showing its address, isn't shown or counted. Asked last
  // of all, after everything else was read, so what happened meanwhile counts too.
  const held = await heldFromPages(shard.from), tally = Object.entries(c.tally || {}), left = tally.filter(([id]) => !held.has(id)).map(([, x]) => x);
  let now = c;
  if (left.length < tally.length) {
    if (left.length < MIN_CITY_LISTINGS) return null;
    const homes = left.filter(([, type]) => type !== "Land"), types = {}, prices = homes.map(([price]) => price);
    if (!homes.length) return null;
    for (const [, type] of homes) types[type] = (types[type] || 0) + 1;
    now = { ...c, all: left.length, homes: homes.length, types, pages: {}, stats: { ...c.stats, median: median(prices), min: Math.min(...prices), max: Math.max(...prices), cuts: homes.filter((x) => x[3]).length } };
    for (const [s, p] of Object.entries(c.pages)) {
      const on = left.filter((x) => x[2] & pageBit(s));
      if (on.length >= MIN_FILTER_LISTINGS) now.pages[s] = { ...p, n: on.length, mid: median(on.map(([price]) => price)) };
    }
  }
  // Open houses end: the ones still to come are counted now, and with fewer than 10 there is no page of them.
  const opens = (c.opens || []).filter(([oh, , , id]) => openThisWeek(oh) && !held.has(id)), onMap = opens.filter(([, , noPin]) => !noPin), pages = { ...now.pages };
  if (onMap.length < MIN_FILTER_LISTINGS) delete pages["open-houses"];
  else if (pages["open-houses"]) pages["open-houses"] = { ...pages["open-houses"], n: onMap.length, mid: median(onMap.map(([, price]) => price)) };
  const made = new Map(), list = (keys) => keys.filter((k) => !held.has(k)).map((k) => {
    if (!made.has(k)) { const [row, open] = c.rows[k], l = rowToListing(k, row); l.ListingId ||= l.ListingKey; l.demo.OpenHouse = open || null; made.set(k, l); }
    return made.get(k);
  });
  return { ...now, pages, stats: { ...now.stats, open: opens.length }, asOf: shard.asOf, reviewed: list(c.reviewed), newest: () => list(c.newest), listOf: (f) => list(c.pages[f].list) };
}

/** Every address of these pages, for the sitemap. */
export async function cityUrls() {
  const out = ["/fl", "/es/fl"];
  for (const c of (await cityHead()).cities) for (const p of ["", ...c.pages.map((s) => `/${s}`)]) out.push(`/fl/${c.slug}${p}`, `/es/fl/${c.slug}${p}`);
  return out;
}

/* ---------------- the pages ---------------- */
const alternates = (path) => ({ en: path, es: `/es${path}` });
const crumbs = (list) => ({ "@type": "BreadcrumbList", itemListElement: list.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: siteUrl() + path })) });

function homeRow(l, { lang, reviews, filter }) {
  const rv = reviewsForListing(l, reviews), S = es(lang), d = l.demo;
  const bits = [`<b>${money(l.ListPrice)}</b>`,
    l.PropertyType === "Land" ? "" : l.BedroomsTotal ? `${l.BedroomsTotal} ${S ? "hab." : "bd"}, ${l.BathroomsTotalInteger || "n/a"} ${S ? (l.BathroomsTotalInteger === 1 ? "baño" : "baños") : "ba"}` : S ? "hab./baños n/d" : "beds/baths n/a",
    l.LivingArea ? `${n(l.LivingArea)} ${S ? "pies²" : "sq ft"}` : "",
    l.PropertyType ? esc(S ? typeName(l.PropertyType, 1, lang) : l.PropertyType) : "",
    rv.length ? `<b>★ ${avgRating(rv).toFixed(1)}</b> (${rv.length} ${S ? (rv.length > 1 ? "reseñas de visitas" : "reseña de visita") : `tour review${rv.length > 1 ? "s" : ""}`})` : ""].filter(Boolean);
  const cut = filter === "price-cuts" && cutPct(l) >= 1 ? `<br><span class="tag">${S ? "Antes" : "Was"} ${money(d.OriginalListPrice)}, ${S ? "rebajada" : "down"} ${Math.round(cutPct(l))}%</span>` : "";
  const slot = filter === "open-houses" && openThisWeek(d.OpenHouse);
  const when = slot ? `<br><span class="tag">${esc(slotDay(slot, d.OpenHouse.tz, S ? "es-US" : "en-US"))}, ${esc(slotTime(slot, d.OpenHouse.tz))}</span>` : "";
  return `<li><a href="${esc(listingPath(l))}">${esc(l.StreetAddress)}</a> · ${bits.join(" · ")}${cut}${when}<br><small class="muted">${S ? "Anuncio cortesía de" : "Listing courtesy of"} ${esc(l.ListOfficeName || (S ? "la inmobiliaria del anuncio" : "the listing brokerage"))}</small></li>`;
}
const searchLink = (c, lang, filter) => `/?${new URLSearchParams({ q: `${c.name}, FL`, ...Object.fromEntries(Object.keys(filter ? FILTER_PAGES[filter].filter : {}).map((k) => [k, "1"])), ...(es(lang) ? { lang: "es" } : {}) })}`;
const base = (lang) => (es(lang) ? "/es/fl" : "/fl");

function filterLinks(c, lang, now) {
  const items = Object.entries(c.pages).filter(([s]) => s !== now).map(([s, p]) => `<li><a href="${base(lang)}/${c.slug}/${s}">${esc(FILTER_PAGES[s][lang].link)}</a> <span class="muted">${n(p.n)}</span></li>`);
  return items.length ? `<ul class="city-list">${items.join("")}</ul>` : "";
}
function asOf(t, lang) {
  return t ? new Date(t).toLocaleDateString(es(lang) ? "es-US" : "en-US", { timeZone: "America/New_York", month: "long", day: "numeric", year: "numeric" }) : "";
}

/** /fl and /es/fl — every city with homes for sale. */
export async function renderCityIndex(lang = "en") {
  const S = es(lang), cities = [...(await cityHead()).cities].sort((a, b) => b.homes - a.homes);
  const total = cities.reduce((a, c) => a + c.homes, 0), bySlug = new Map(cities.map((c) => [c.slug, c]));
  const featured = FEATURED_CITIES.map((x) => bySlug.get(slugify(x))).filter(Boolean);
  const byCounty = new Map();
  for (const c of cities) { const k = c.county || ""; if (!byCounty.has(k)) byCounty.set(k, []); byCounty.get(k).push(c); }
  const order = ["Miami-Dade", "Broward", "Palm Beach"];
  const counties = [...byCounty.keys()].sort((a, b) => ((order.indexOf(a) + 1) || 99) - ((order.indexOf(b) + 1) || 99) || byCounty.get(b).length - byCounty.get(a).length);
  const li = (c) => `<li><a href="${base(lang)}/${c.slug}">${esc(c.name)}</a> <span class="muted">${n(c.homes)} ${S ? "casas" : "homes"}</span></li>`;
  const county = (k) => (k ? (S ? `Condado de ${k}` : `${k} County`) : S ? "Otras" : "Other");
  const body = `    <p class="lede">${S ? `iToured muestra ${n(total)} casas en venta en el sur de Florida y otras zonas del estado, con zonas de inundación, rebajas, casas abiertas y reseñas de compradores que las visitaron.` : `iToured lists ${n(total)} homes for sale across South Florida and beyond, with flood zones, price cuts, open houses and reviews from buyers who toured them in person.`} ${S ? "Elija una ciudad." : "Choose a city."}</p>
    ${featured.length ? `<h2>${S ? "Ciudades más buscadas" : "Popular South Florida cities"}</h2><ul class="city-list">${featured.map(li).join("")}</ul>` : ""}
    ${counties.map((k) => `<h2>${esc(county(k))}</h2><ul class="city-list">${byCounty.get(k).sort((a, b) => a.name.localeCompare(b.name)).map(li).join("")}</ul>`).join("\n    ")}
    <p class="cta"><a class="cta-btn" href="${S ? "/?lang=es" : "/"}">${S ? "Buscar todas las casas" : "Search all homes"}</a></p>`;
  const h1 = S ? "Casas en venta en Florida por ciudad" : "South Florida homes for sale by city";
  return contentPage({ lang, alternates: alternates("/fl"), path: base(lang), h1, body,
    title: S ? "Casas en venta en el sur de Florida por ciudad | iToured" : "South Florida homes for sale by city | iToured",
    desc: S ? `${n(total)} casas en venta por ciudad en iToured, con zonas de inundación, rebajas, casas abiertas y reseñas de compradores que las visitaron.` : `Browse ${n(total)} Florida homes for sale by city on iToured, with flood zones, price cuts, open houses and reviews from buyers who toured them in person.`,
    ld: [{ "@type": "CollectionPage", name: h1, url: siteUrl() + base(lang), inLanguage: lang }] });
}

/** /fl/<city> — the city's numbers, its filter pages and its homes, reviewed ones first. Null for unknown cities. */
export async function renderCityPage(slug, lang = "en") {
  const reviews = await publishedReviews(), c = await cityOf(slug); // (in this order: nothing is waited for after cityOf)
  if (!c) return null;
  const S = es(lang), s = c.stats, rv = (l) => reviewsForListing(l, reviews).length, where = `${c.name}, FL`;
  // Reviews are asked again now: one can have been taken down or held since the city was worked out.
  const reviewed = c.reviewed.filter(rv), newest = c.newest();
  const lots = c.all - c.homes;
  const typeText = Object.entries(c.types).filter(([t]) => t).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, k]) => `${n(k)} ${typeName(t, k, lang)}`).join(", ");
  const day = asOf(c.asOf, lang), row = (l) => homeRow(l, { lang, reviews });
  const fact = (big, label) => (big ? `<div><dt>${label}</dt><dd>${big}</dd></div>` : "");
  const facts = [fact(money(s.median), S ? "precio mediano" : "median asking price"), s.ppsf && fact(money(s.ppsf), S ? "precio mediano por pie²" : "median price per sq ft"),
    s.fresh && fact(n(s.fresh), S ? "nuevas en los últimos 7 días" : "new in the last 7 days"), s.cuts && fact(n(s.cuts), S ? "con rebaja de precio" : "with a price cut"),
    s.open && fact(n(s.open), S ? "con casa abierta esta semana" : "with an open house this week"), s.dry != null && fact(`${s.dry}%`, S ? "fuera de zonas de alto riesgo de inundación" : "outside high-risk flood zones")].filter(Boolean).join("");
  const links = filterLinks(c, lang);
  const count = S ? `${n(c.homes)} ${c.homes === 1 ? "casa" : "casas"}` : `${n(c.homes)} home${c.homes === 1 ? "" : "s"}`;
  const body = `    <p class="lede">${S
    ? `Hay ${count} en venta en ${esc(where)}${c.county ? ` (condado de ${esc(c.county)})` : ""}, de ${money(s.min)} a ${money(s.max)}${typeText ? `: ${typeText}` : ""}.${lots ? ` También ${n(lots)} ${lots === 1 ? "terreno" : "terrenos"}.` : ""}`
    : `There ${c.homes === 1 ? "is" : "are"} ${count} for sale in ${esc(where)}${c.county ? ` (${esc(c.county)} County)` : ""}, from ${money(s.min)} to ${money(s.max)}${typeText ? `: ${typeText}` : ""}.${lots ? ` Plus ${n(lots)} ${lots === 1 ? "lot" : "lots"}.` : ""}`}</p>
    <dl class="facts">${facts}</dl>
    ${day ? `<p class="muted">${S ? `Datos del ${esc(day)}.` : `As of ${esc(day)}.`}${s.dry != null ? ` ${S ? "Zonas de inundación: FEMA." : "Flood zones: FEMA."}` : ""}</p>` : ""}
    ${links ? `<h2>${S ? `Busque en ${esc(c.name)}` : `Narrow down ${esc(c.name)} homes`}</h2>${links}` : ""}
    <p>${reviewed.length
    ? (S ? `${reviewed.length === 1 ? "Una casa tiene" : `${n(reviewed.length)} casas tienen`} reseñas de compradores que las visitaron en persona.` : `${n(reviewed.length)} home${reviewed.length > 1 ? "s have" : " has"} reviews from buyers who walked through in person.`)
    : (S ? `¿Visitó una casa en ${esc(c.name)}? <a href="/?lang=es#/my-tours">Guarde notas privadas</a> para compararla con otras, o cuéntele al próximo comprador lo que las fotos no muestran.` : `Touring homes in ${esc(c.name)}? <a href="/#/my-tours">Keep private notes</a> to compare them, or tell the next buyer <a href="/how-it-works">what the photos don't show</a>.`)}</p>
    ${reviewed.length ? `<h2>${S ? `Casas en ${esc(c.name)} con reseñas de visitas` : `${esc(c.name)} homes with tour reviews`}</h2><ul class="home-list">${reviewed.map(row).join("")}</ul>` : ""}
    <h2>${S ? `Últimos anuncios actualizados en ${esc(c.name)}` : `Latest updated listings in ${esc(c.name)}`}</h2>
    <ul class="home-list">${newest.map(row).join("")}</ul>
    ${showing(reviewed.length + newest.length, c.all, lang)}
    <p class="cta"><a class="cta-btn" href="${esc(searchLink(c, lang))}">${S ? `Ver ${esc(c.name)} en el mapa` : `Search all ${esc(c.name)} homes on the map`}</a></p>
    <p><a href="${base(lang)}">${S ? "Otras ciudades" : "Other cities"}</a>${S ? "" : ` · <a href="/about">About iToured</a> · <a href="/faq">FAQ</a>`}</p>`;
  const extra = [s.cuts && (S ? `${n(s.cuts)} con rebaja` : `${n(s.cuts)} with price cuts`), s.open && (S ? `${n(s.open)} con casa abierta (open house) esta semana` : `${n(s.open)} open houses this week`),
    s.dry != null && (S ? `${s.dry}% fuera de zonas de alto riesgo de inundación` : `${s.dry}% outside high-risk flood zones`)].filter(Boolean).join(", ");
  const path = `/fl/${slug}`;
  return contentPage({ lang, alternates: alternates(path), path: `${es(lang) ? "/es" : ""}${path}`, body,
    title: S ? `Casas en venta en ${where}${reviewed.length ? " con reseñas de visitas" : ""} | iToured` : `${where} homes for sale${reviewed.length ? " with tour reviews" : ""} | iToured`,
    desc: S ? `${count} en venta en ${where}, precio mediano ${money(s.median)}.${extra ? ` ${extra[0].toUpperCase()}${extra.slice(1)}.` : ""}` : `${count} for sale in ${where}, median asking price ${money(s.median)}.${extra ? ` ${extra}.` : ""} See them on iToured.`,
    h1: S ? `Casas en venta en ${where}` : `${where} homes for sale`,
    ld: [{ "@type": "CollectionPage", name: S ? `Casas en venta en ${where}` : `Homes for sale in ${where}`, url: `${siteUrl()}${es(lang) ? "/es" : ""}${path}`, inLanguage: lang,
      about: { "@type": "City", name: c.name, containedInPlace: { "@type": "State", name: "Florida" } } },
    crumbs([["iToured", "/"], [S ? "Ciudades" : "Cities", base(lang)], [c.name, `${base(lang)}/${slug}`]])] });
}
const showing = (shown, all, lang) => (all > shown ? `<p class="muted">${es(lang) ? `Se muestran ${n(shown)} de ${n(all)}.` : `Showing ${n(shown)} of ${n(all)}.`}</p>` : "");

/** /fl/<city>/<filter>. Null when the city has too few of them or its homes haven't been checked for it. */
export async function renderCityFilterPage(slug, filter, lang = "en") {
  if (!Object.hasOwn(FILTER_PAGES, filter)) return null;
  const reviews = await publishedReviews(), c = await cityOf(slug), found = c?.pages[filter]; // (in this order: see renderCityPage)
  if (!found) return null;
  const S = es(lang), T = FILTER_PAGES[filter][lang];
  const count = S ? `${n(found.n)} casas` : `${n(found.n)} homes`, mid = found.mid, links = filterLinks(c, lang, filter), day = asOf(c.asOf, lang), open = filter === "open-houses";
  // (an open house that ended since the city was worked out is left out)
  const shown = c.listOf(filter).filter((l) => !open || openThisWeek(l.demo.OpenHouse));
  const lede = T.lede(count, c.name), path = `/fl/${slug}/${filter}`;
  const body = `    <p class="lede">${esc(lede)} ${S ? `Precio mediano: ${money(mid)}.` : `Median asking price: ${money(mid)}.`}</p>
    <p class="muted">${esc(T.note)}${day ? ` ${S ? `Datos del ${esc(day)}.` : `As of ${esc(day)}.`}` : ""}</p>
    <p class="cta cta-top"><a class="cta-btn" href="${esc(searchLink(c, lang, filter))}">${S ? "Verlas en el mapa" : "See them on the map"}</a><br><small class="muted">${S ? "El mapa también incluye terrenos." : "The map also includes lots."}</small></p>
    <ul class="home-list">${shown.map((l) => homeRow(l, { lang, reviews, filter })).join("")}</ul>
    ${showing(shown.length, found.n, lang)}
    <h2>${S ? `Más en ${esc(c.name)}` : `More in ${esc(c.name)}`}</h2>${links}
    <p><a href="${base(lang)}/${slug}">${S ? `Todas las casas en ${esc(c.name)}` : `All ${esc(c.name)} homes for sale`}</a> · <a href="${base(lang)}">${S ? "Otras ciudades" : "Other cities"}</a></p>`;
  return contentPage({ lang, alternates: alternates(path), path: `${es(lang) ? "/es" : ""}${path}`, title: `${T.title(c.name)} | iToured`, desc: `${lede} ${S ? `Precio mediano ${money(mid)}.` : `Median asking price ${money(mid)}.`}`, h1: T.h1(c.name), body,
    ld: [{ "@type": "CollectionPage", name: T.h1(c.name), url: `${siteUrl()}${es(lang) ? "/es" : ""}${path}`, inLanguage: lang },
      crumbs([["iToured", "/"], [S ? "Ciudades" : "Cities", base(lang)], [c.name, `${base(lang)}/${slug}`], [T.link, `${base(lang)}/${slug}/${filter}`]])] });
}
