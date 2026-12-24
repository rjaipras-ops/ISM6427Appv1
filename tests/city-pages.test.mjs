// City pages (netlify/lib/seo-cities.mjs): the numbers, the filter pages, Spanish, and what must never be on them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "city-"));
process.env.URL = "https://itoured.com";
const { setIndex, setState, setJSON } = await import("../netlify/lib/store.mjs");
const { normalizeListing } = await import("../netlify/lib/normalize.mjs");
const { toRow } = await import("../netlify/lib/index-format.mjs");
const { cityUrls, FILTER_PAGES } = await import("../netlify/lib/seo-cities.mjs");
const page = (await import("../netlify/functions/seo-city.mjs")).default;
const get = async (p) => { const r = await page(new Request(`https://itoured.com${p}`)); return { status: r.status, to: r.headers.get("location"), cache: r.headers.get("Netlify-CDN-Cache-Control"), html: await r.text() }; };

const idx = {}, soon = Math.round(Date.now() / 6e4) + 60, open = {}, zones = {}, near = {};
const add = (k, o) => { idx[k] = toRow(normalizeListing({ ListingKey: k, ListingId: `R${k}`, City: "Stuart", CountyOrParish: "Martin", PostalCode: "34994", StateOrProvince: "FL", UnparsedAddress: `${k} Main St, Stuart, FL 34994`,
  Latitude: 27.2, Longitude: -80.25, PropertyType: "Residential", PropertySubType: "Single Family Residence", StandardStatus: "Active", ListPrice: 300000, BedroomsTotal: 3, BathroomsTotalInteger: 2, LivingArea: 1500, ListOfficeName: "A & B <Realty>", ...o })); };
for (let i = 1; i <= 20; i++) {
  const k = String(100 + i);
  add(k, { ListPrice: 200000 + i * 10000, OriginalListPrice: 200000 + i * 10000 + (i <= 12 ? i * 5000 : 0) });
  if (i <= 11) open[k] = [[soon + (20 - i) * 60, soon + (20 - i) * 60 + 90]];
  zones[k] = i <= 15 ? "X" : "AE";
  if (i <= 10) near[k] = [100, 0, null, null]; // only half the city checked for roads
}
for (let i = 1; i <= 5; i++) add(`20${i}`, { City: "Tiny" });
add("301", { InternetAddressDisplayYN: false, UnparsedAddress: "9 Hidden Way, Stuart, FL 34994" });
await setIndex(idx); await setState({ mode: "live", version: 1, lastSyncTimestamp: new Date().toISOString() });
await setJSON("openhouses", { homes: open }); await setJSON("flood/zones", { zones }); await setJSON("places/near", { near, parkNames: ["P"], sources: {} });

test("a city page gives the city's numbers and never says that nobody reviewed anything", async () => {
  const { html, status } = await get("/fl/stuart");
  assert.equal(status, 200);
  assert.match(html, /<title>Stuart, FL homes for sale \| iToured<\/title>/);
  assert.match(html, /20 homes for sale in Stuart, FL \(Martin County\), from \$210,000 to \$400,000/);
  assert.match(html, /with a price cut<\/dt><dd>12</); assert.match(html, /open house this week<\/dt><dd>11</); assert.match(html, /flood zones<\/dt><dd>75%</);
  assert.doesNotMatch(html, /have tour reviews yet|No Stuart/);
  assert.match(html, /courtesy of A &amp; B &lt;Realty&gt;/); assert.match(html, /provided by BeachesMLS/); assert.doesNotMatch(html, /Hidden Way/);
});
test("filter pages: only with 10 or more homes and the data to tell; otherwise one level up", async () => {
  const cuts = await get("/fl/stuart/price-cuts");
  assert.match(cuts.html, /12 homes for sale in Stuart, FL are now listed below the original asking price/);
  assert.ok(cuts.html.indexOf("112 Main St") < cuts.html.indexOf("101 Main St"), "biggest cut first");
  assert.match(cuts.html, /href="\/\?q=Stuart%2C\+FL&amp;priceReduced=1"/);
  const oh = await get("/fl/stuart/open-houses");
  assert.ok(oh.html.indexOf("111 Main St") < oh.html.indexOf("101 Main St"), "soonest first"); assert.match(oh.cache, /s-maxage=3600/);
  assert.match((await get("/fl/stuart/no-flood-zone")).html, /15 homes for sale in Stuart/);
  for (const [p, to] of [["/fl/stuart/away-from-busy-roads", "/fl/stuart"], ["/fl/stuart/assumable-mortgage", "/fl/stuart"], ["/fl/stuart/constructor", "/fl/stuart"], ["/fl/tiny", "/fl"], ["/es/fl/nowhere", "/es/fl"]]) {
    const r = await get(p); assert.deepEqual([r.status, r.to], [302, `https://itoured.com${to}`], p);
  }
  assert.equal((await get("/fl/stuart/")).status, 301); assert.equal((await get("/fl/a/b/c")).status, 404);
});
test("the Spanish pages are Spanish, and each points to the other", async () => {
  for (const p of ["/fl", "/fl/stuart", "/fl/stuart/price-cuts", "/fl/stuart/no-flood-zone", "/fl/stuart/open-houses"]) {
    const en = (await get(p)).html, es = (await get(`/es${p}`)).html;
    for (const h of [en, es]) assert.match(h, new RegExp(`hreflang="en" href="https://itoured.com${p}"><link rel="alternate" hreflang="es" href="https://itoured.com/es${p}"`));
    assert.match(es, /<html lang="es">/); assert.match(es, new RegExp(`rel="canonical" href="https://itoured.com/es${p}"`)); assert.match(es, /href="\/\?[^"]*lang=es"/);
    const text = es.replace(/<head>[\s\S]*<\/head>|<p class="idx-note">[\s\S]*?<\/p>|<small[\s\S]*?<\/small>|<[^>]+>/g, " ");
    assert.doesNotMatch(text, /\b(homes?|for sale|price|cities|this week|with|search|showing|median|sq ft|beds?|baths?)\b/i, p);
  }
});
test("the sitemap lists each page once, in both languages, and only pages that exist", async () => {
  const urls = await cityUrls();
  assert.equal(new Set(urls).size, urls.length);
  assert.deepEqual(urls.filter((u) => !u.startsWith("/es")).sort(), ["/fl", "/fl/stuart", "/fl/stuart/no-flood-zone", "/fl/stuart/open-houses", "/fl/stuart/price-cuts"]);
  for (const u of urls) assert.equal((await get(u)).status, 200, u);
  assert.ok(Object.values(FILTER_PAGES).every((p) => p.en.note && p.es.note)); // every one says where its data comes from
});
test("\"Miami, FL\" is the city itself, \"Miami\" is everything around it, and other places are searched as before", async () => {
  const { placeMatches, setCities } = await import("../js/filters.js");
  const h = (City, Neighborhood = "") => ({ City, Neighborhood, County: "Miami-Dade", PostalCode: "33101", UnparsedAddress: `1 Bay Dr, ${City}, FL 33101` });
  const all = [h("Miami"), h("Miami Beach"), h("Hialeah"), h("Miami", "Brickell")]; setCities(all);
  const n = (q) => all.filter((l) => placeMatches(l, q)).length;
  assert.deepEqual(["Miami, FL", "miami, Florida", "Miami", "Miami Beach, FL", "Brickell, FL", "1 Bay Dr, Miami, FL"].map(n), [2, 2, 4, 1, 1, 4]);
});
test("cities are worked out ahead and saved: a page reads one small file, and old ones are never shown", async () => {
  const { refreshCities } = await import("../netlify/lib/seo-cities.mjs"), { getJSON, setJSON, updateJSON } = await import("../netlify/lib/store.mjs");
  const page = (await import("../netlify/functions/seo-city.mjs")).default, get = async (u) => (await page(new Request(`https://itoured.com${u}`))).text();
  await refreshCities();
  const slot = async () => (await getJSON("cities/now")).slot, at = await slot();
  const head = await getJSON(`cities/${at}/index`); assert.ok(head.cities.some((c) => c.slug === "stuart"));
  const n = (await Promise.all(Array.from({ length: 64 }, async (_, i) => [i, await getJSON(`cities/${at}/${i}`)]))).find(([, s]) => s.cities.stuart)[0];
  // What's saved is what's shown (no working out again)...
  await updateJSON(`cities/${at}/${n}`, (s) => { s.cities.stuart.stats.median = 123456; return s; });
  assert.match(await get("/fl/stuart"), /\$123,456/);
  // ...unless it's too old (the schedule stopped) or missing: worked out again, and saved for the next page.
  await updateJSON("cities/now", (s) => ({ ...s, at: s.at - 4 * 3600e3 }));
  assert.doesNotMatch(await get("/fl/stuart"), /\$123,456/);
  assert.ok(Date.now() - (await getJSON("cities/now")).at < 60e3); assert.notEqual(await slot(), at); // (in the other place)
  await setJSON(`cities/${await slot()}/${n}`, null); assert.match(await get("/fl/stuart"), /Stuart, FL homes for sale/);
  const { config } = await import("../netlify/functions/cities-scheduled.mjs"); assert.equal(config.schedule, "37 */3 * * *");
});
