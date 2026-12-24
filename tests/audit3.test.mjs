// The third outside audit (Dec 24, 2026), its server and search findings, each as it was reported. (Voice notes: clips.test.mjs.)
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "audit3-"));
for (const k of ["GROQ_API_BASE", "GEMINI_API_BASE", "GEMINI_MODEL", "REASONER_GEMINI_KEY", "GEMINI_API_KEY_2", "REASONER_GROQ_REQUESTS"]) delete process.env[k];
Object.assign(process.env, { GEMINI_API_KEY: "g", GROQ_API_KEY: "k", URL: "https://itoured.com", VOICE_DAILY_LIMIT: "1" });
const S = await import("../netlify/lib/store.mjs");
const { streetOf, normalizeListing } = await import("../netlify/lib/normalize.mjs");
const { homeKey } = await import("../js/homekey.js");
const { unitUnknown } = await import("../js/homekey.js");
const { parseSearch } = await import("../js/nlsearch.js");
const { setCities, placeMatches } = await import("../js/filters.js");
const { aboutPeople } = await import("../js/noteideas.js");
const { toRow } = await import("../netlify/lib/index-format.mjs");
const AI = await import("../netlify/lib/ai-search.mjs");
const { reasonWithTools } = await import("../netlify/lib/reasoner.mjs");
const { transcribe } = await import("../netlify/lib/voice.mjs");
const { takePlace } = await import("../netlify/lib/limits.mjs");
const { purgePages } = await import("../netlify/lib/purge.mjs");
const page = (await import("../netlify/functions/seo-city.mjs")).default;
const realFetch = globalThis.fetch;
after(() => { globalThis.fetch = realFetch; });
const gemini = (out) => new Response(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(out) }] } }] }));

test("1. building in the address, unit in its own field: every unit is a home of its own", () => {
  const rec = (UnparsedAddress, UnitNumber) => ({ UnparsedAddress, UnitNumber, PropertySubType: "Condominium", City: "Miami", PostalCode: "33101" }), key = (...a) => homeKey(`${streetOf(rec(...a))}, Miami, FL 33101`, "33101");
  assert.equal(key("100 Ocean Drive, Bldg 2, Miami, FL 33101", "4B"), "100 ocean dr 2 4b 33101");
  assert.equal(key("100 Ocean Drive, Bldg 2, Miami, FL 33101", "5B"), "100 ocean dr 2 5b 33101");
  for (const [a, u] of [["100 Ocean Dr Building 2", "Unit 4B"], ["100 Ocean Dr Bldg 2", "2-4B"], ["100 Ocean Dr Bldg 2 Unit 4B", "4B"], ["100 Ocean Dr, Bldg 2, Apt 4-B", "4B"], ["100 Ocean Dr 2 4B", "4B"]]) assert.equal(key(a, u), "100 ocean dr 2 4b 33101", a);
  assert.equal(key("100 Ocean Dr Bldg 12", "2"), "100 ocean dr 12 2 33101"); // not the same as unit 12
  assert.equal(streetOf(rec("1995 SW Silver Pine Way Bldg 119 H1", "H1"), "Condo"), "1995 SW Silver Pine Way Bldg 119 H1"); // as in the feed: nothing twice
  // A building and no unit at all doesn't say which home it is, so nobody's reviews are joined to it.
  assert.equal(unitUnknown("Condo", "1600 NE Dixie Highway Building 10, Jensen Beach, FL 34957"), true);
  assert.equal(unitUnknown("Condo", "100 Ocean Dr Bldg 2 #4B, Miami, FL 33101"), false);
});

const city = async (p) => { const r = await page(new Request(`https://itoured.com${p}`)); return { status: r.status, tag: r.headers.get("Netlify-Cache-Tag"), html: await r.text() }; };
const home = (k, o = {}) => toRow(normalizeListing({ ListingKey: k, ListingId: k, City: "Stuart", CountyOrParish: "Martin", PostalCode: "34994", StateOrProvince: "FL", UnparsedAddress: `${k} Main St, Stuart, FL 34994`, Latitude: 27.2, Longitude: -80.25,
  PropertyType: "Residential", PropertySubType: "Single Family Residence", StandardStatus: "Active", ListPrice: 300000, OriginalListPrice: 340000, BedroomsTotal: 3, BathroomsTotalInteger: 2, LivingArea: 1500, ListOfficeName: "Office", ModificationTimestamp: "2026-12-01T00:00:00Z", ...o }));
test("2. an address the seller hides is gone from pages worked out before, and so is a listing no longer shown", async () => {
  const idx = {}; for (let i = 1; i <= 20; i++) idx[String(100 + i)] = home(String(100 + i));
  await S.setIndex(idx); await S.setState({ mode: "live", version: 1, lastSyncTimestamp: new Date().toISOString() });
  for (const p of ["/fl/stuart", "/fl/stuart/price-cuts", "/es/fl/stuart"]) { const r = await city(p); assert.match(r.html, /101 Main St/); assert.match(r.html, /102 Main St/); assert.equal(r.tag, "city-stuart"); }
  const { saveHidden, noteOff } = await import("../netlify/lib/visibility.mjs");
  idx["101"] = home("101", { InternetAddressDisplayYN: false });
  await noteOff(["101", "102"]); // (the real sync: tests/audit5.test.mjs)
  await S.setIndex(idx); await S.setState({ mode: "live", version: 2 }); await saveHidden(idx);
  for (const p of ["/fl/stuart", "/fl/stuart/price-cuts", "/es/fl/stuart"]) { const { html } = await city(p); assert.doesNotMatch(html, /10[12] Main St|\/homes\/10[12]-/); assert.match(html, /103 Main St/); }
});
test("2. clearing Netlify's copies: asked once with each tag, and never a reason to fail", async () => {
  assert.equal(await purgePages(["home-1"]), null); // no token: nothing sent
  Object.assign(process.env, { NETLIFY_PURGE_API_TOKEN: "t", SITE_ID: "s" });
  const sent = []; globalThis.fetch = async (url, o) => { sent.push([url, JSON.parse(o.body)]); return new Response(null, { status: sent.length === 1 ? 202 : 429 }); };
  assert.equal(await purgePages(["home-1", "city-stuart", "city-stuart"]), true);
  assert.deepEqual(sent, [["https://api.netlify.com/api/v1/purge", { site_id: "s", cache_tags: ["home-1", "city-stuart"] }]]);
  assert.equal(await purgePages(["home-1"]), false);
  globalThis.fetch = async () => { throw new Error("offline"); }; assert.equal(await purgePages(["home-1"]), false);
  delete process.env.NETLIFY_PURGE_API_TOKEN;
});

test("5. Groq's day: at 89 of 90, one request goes out and Gemini answers the rest", async () => {
  await S.setJSON(`ai/use-${S.flDay()}`, { reasonGroq: { requests: 89 } });
  const calls = { groq: 0, gemini: 0 };
  globalThis.fetch = async (url) => { if (/groq/.test(url)) { calls.groq++; return new Response(JSON.stringify({ choices: [{ message: { tool_calls: [{ id: "1", function: { name: "count_homes", arguments: "{}" } }] } }] })); } calls.gemini++; return gemini({ reply: "done" }); };
  const ask = () => reasonWithTools("rules", [{ role: "user", content: "x" }], { tools: [{ name: "count_homes", description: "", parameters: { type: "object", properties: {} } }], run: async () => ({ count: 1 }) });
  assert.match(await ask(), /done/);
  assert.equal(calls.groq, 1); assert.ok(calls.gemini >= 1);
  assert.equal((await S.getJSON(`ai/use-${S.flDay()}`)).reasonGroq.requests, 90);
  await ask(); assert.equal(calls.groq, 1);
});
test("6. two searches at once with one place left: one is asked, the other is told no", async () => {
  await S.setJSON(`ai-search/usage-${S.flDay()}`, { total: 799, by: {} });
  let calls = 0; globalThis.fetch = async () => { calls++; return gemini({ pool: true }); };
  const r = await Promise.all([AI.aiSearch("lofts with a green kitchen", "1.1.1.1"), AI.aiSearch("homes with private garden space", "2.2.2.2")]);
  assert.deepEqual(r.map((x) => x.ok).sort(), [false, true]); assert.equal(r.find((x) => !x.ok).reason, "limit");
  assert.equal(calls, 1); assert.equal((await AI.aiSearchStatus()).used, 800);
  const taken = await Promise.all(Array.from({ length: 12 }, (_, i) => takePlace("t/x", { total: 9, each: 2, visitor: i % 3 })));
  assert.equal(taken.filter(Boolean).length, 6); // 3 people, 2 each
});
test("7. a recording that can't be counted isn't sent, and the phone is told to keep it", async () => {
  const { mkdirSync } = await import("node:fs");
  mkdirSync(join(dir, `voice/usage-${S.flDay()}.json`), { recursive: true }); // the count can't be saved here
  let calls = 0; globalThis.fetch = async () => { calls++; return new Response(JSON.stringify({ text: "hi", duration: 3 })); };
  for (let i = 0; i < 2; i++) { const r = await transcribe("u1", new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3]), { seconds: 5 }); assert.equal(r.status, 429); assert.ok(r.body.wait > 0); }
  assert.equal(calls, 0);
});

test("8. safety and who lives there stay private, in both languages; the home's own parts don't", () => {
  for (const s of ["The neighborhood is dangerous.", "The neighborhood is unsafe.", "El vecindario es peligroso.", "La zona es segura.", "Es una zona muy segura.", "Un barrio inseguro.", "It didn't feel safe at night.", "I walked there safely.",
    "Hay mucha delincuencia.", "The neighbors are mostly white.", "Vecinos latinos.", "La gente es muy cristiana.", "Ideal para familias.", "Hay una iglesia al lado.", "The street near the stairs is unsafe.", "Seems like a safe neighborhood."]) assert.equal(aboutPeople(s), true, s);
  for (const s of ["The stairs are unsafe.", "Dangerous wiring in the garage.", "Las escaleras son peligrosas.", "El seguro es caro.", "Seguro de inundación alto.", "The kitchen is white.", "Cocina negra.", "Paredes blancas.", "The neighbors have a black fence.", "Zona de juegos.", "Un patio grande y seguro."]) assert.equal(aboutPeople(s), false, s);
});

const places = { cities: ["Miami", "Miami Gardens", "Miami Beach", "Stuart", "St. Lucie", "Port St. Lucie"], counties: ["Miami-Dade", "Martin", "St. Lucie"] };
const patch = (t) => parseSearch(t, places).patch;
test("9. \"in Miami, FL\" with filters is the city itself; the AI's answer too", () => {
  assert.deepEqual(patch("condos in Miami, FL under $400k"), { q: "Miami, FL", priceMax: 400000, types: ["Condo"] });
  assert.equal(patch("condos in Miami under $400k").q, "Miami");
  assert.equal(patch("homes in Port St. Lucie, Florida with a pool").q, "Port St. Lucie, FL");
  const L = (City) => ({ City, UnparsedAddress: `1 A St, ${City}, FL 33101`, PostalCode: "33101", County: "Miami-Dade" });
  setCities([L("Miami"), L("Miami Gardens"), L("Port St. Lucie")]);
  assert.deepEqual([placeMatches(L("Miami"), "Miami, FL"), placeMatches(L("Miami Gardens"), "Miami, FL"), placeMatches(L("Port St. Lucie"), "Port St. Lucie, FL")], [true, false, true]);
  assert.equal(AI.guardPatch({ q: "Miami" }, "lofts in Miami, FL").q, "Miami, FL");
  assert.equal(AI.guardPatch({ q: "Port St. Lucie" }, "lofts in port st. lucie fl").q, "Port St. Lucie, FL");
  for (const [q, t] of [["Miami", "lofts in Miami"], ["Miami, FL", "lofts in Miami, FL"], ["33139", "lofts in 33139 FL"], ["Brickell", "lofts in Miami, FL near Brickell"]]) assert.equal(AI.guardPatch({ q }, t).q, q);
});
test("10. more than and less than, as signs", async () => {
  for (const [t, want] of [["condos priced > $500k", { priceMin: 500000, types: ["Condo"] }], ["condos priced < $500k", { priceMax: 500000, types: ["Condo"] }], ["condos >= 500k", { priceMin: 500000, types: ["Condo"] }], ["condos ≤ $300,000", { priceMax: 300000, types: ["Condo"] }],
    ["homes > 2,000 sq ft", { sqftMin: 2000 }], ["homes under $500k", { priceMax: 500000 }]]) assert.deepEqual(patch(t), want, t);
  await S.del(`ai-search/usage-${S.flDay()}`);
  const asked = []; globalThis.fetch = async (u, o) => { const t = JSON.parse(o.body).contents[0].parts[0].text; asked.push(t); return gemini(/over/.test(t) ? { priceMin: 500000 } : { priceMax: 500000 }); };
  const a = await AI.aiSearch("lofts with a doorman < $500k", "3.3.3.3"), b = await AI.aiSearch("lofts with a doorman > $500k", "3.3.3.3");
  assert.deepEqual([a.patch.priceMax, b.patch.priceMin, b.patch.priceMax], [500000, 500000, undefined]);
});
test("11. \"sin piscina\" is no pool, and never the word \"sin\"", () => {
  assert.deepEqual(patch("casas en Miami sin piscina"), { q: "Miami", noPool: true });
  assert.equal(patch("casa que no tenga piscina").noPool, true); assert.equal(patch("casa que no tenga piscina").pool, undefined);
  assert.deepEqual(patch("casa sin HOA"), { hoaMax: 0 }); assert.deepEqual(patch("casa sin asociación con piscina"), { hoaMax: 0, pool: true });
  const r = parseSearch("casa sin alfombra en Miami", places); assert.equal(r.patch.keyword, undefined); assert.equal(r.skipped.length, 1);
});
test("12. two and a half baths: the MLS counts 3", () => {
  for (const [t, n] of [["3/2.5 in Miami", 3], ["at least 2.5 baths in Miami", 3], ["3/2 in Miami", 2], ["2 baths in Miami", 2], ["1.5 baths", 2]]) assert.equal(patch(t).bathsMin, n, t);
});
test("14. a price isn't a ZIP, and a ZIP isn't a price", () => {
  for (const [t, want] of [["condos under $33,000", { priceMax: 33000, types: ["Condo"] }], ["condos under 33000", { priceMax: 33000, types: ["Condo"] }], ["condos in 33139", { q: "33139", types: ["Condo"] }], ["33139 condos under $400k", { q: "33139", priceMax: 400000, types: ["Condo"] }],
    ["condos under $34,500 in 34994", { q: "34994", priceMax: 34500, types: ["Condo"] }]]) assert.deepEqual(patch(t), want, t);
});

test("13. open houses that ended are not counted, and with too few there is no page", async () => {
  const idx = {}, homes = {}, t = Date.now(), min = (ms) => Math.round((t + ms) / 6e4);
  for (let i = 1; i <= 20; i++) { const k = String(100 + i); idx[k] = home(k, { ListPrice: 200000 + i * 1000 }); if (i <= 11) homes[k] = [[min(i * 3600e3 - 1800e3), min(i * 3600e3)]]; }
  await S.setIndex(idx); await S.setState({ mode: "live", version: 9 }); await S.setJSON("openhouses", { homes }); await S.del("hidden-homes"); await S.del("off-pages");
  await (await import("../netlify/lib/seo-cities.mjs")).refreshCities();
  const real = Date.now, at = (h) => { Date.now = () => t + h * 3600e3; };
  try {
    assert.match((await city("/fl/stuart/open-houses")).html, /11 homes in Stuart, FL have open houses/);
    at(1.1); const { html } = await city("/fl/stuart/open-houses"); // one is over
    assert.match(html, /10 homes in Stuart, FL have open houses/); assert.equal((html.match(/<li><a href="\/homes\//g) || []).length, 10); assert.doesNotMatch(html, /Showing/); assert.match(html, /\$207,000/);
    at(3.1); assert.equal((await city("/fl/stuart/open-houses")).status, 302);
    const s = (await city("/fl/stuart")).html; assert.match(s, /with an open house this week<\/dt><dd>8</); assert.doesNotMatch(s, /stuart\/open-houses/);
  } finally { Date.now = real; }
});
