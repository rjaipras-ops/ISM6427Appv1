// The fourth outside audit (Dec 24, 2026): the findings about money, matching, notes, searches and counts. (Pages and the
// sync: tests/audit5-pages.test.mjs.) A stand-in answers for the county map layer, Groq and the email service.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "audit5-")); process.env.URL = "https://itoured.com"; delete process.env.SESSION_SECRET;
const S = await import("../netlify/lib/store.mjs");
const { homeKey, sameHome } = await import("../js/homekey.js");
const { upfrontFees, lotRent } = await import("../js/remarks.js");
const { monthlyCost } = await import("../js/payment.js");
const { normalizeListing } = await import("../netlify/lib/normalize.mjs");
const { toRow } = await import("../netlify/lib/index-format.mjs");
const { parseSearch, routeSearch } = await import("../js/nlsearch.js");
const { aboutPeople, suggest } = await import("../js/noteideas.js");
const { screen } = await import("../netlify/lib/moderation.mjs");
const P = await import("../netlify/lib/parcels.mjs");
const { clipSender } = await import("../js/clips.js");
// Everything is imported before the first test: Node may start the tests while a file is still waiting for an import, and end
// them (after) in between. Each test gets its own stand-in, and nothing here may reach the network.
const now = Date.now, offline = async (u) => { throw new Error(`no network in tests: ${u}`); };
globalThis.fetch = offline;
afterEach(() => { globalThis.fetch = offline; Date.now = now; });

/* ---------- 5 and 7: buildings, units and parcels ---------- */
test("5. the same unit number in one building is one home, however the building is written", () => {
  for (const b of ["Bldg 2", "Building 2", "Bldg #2", "Building #2", "Bldg. # 2", "Building No. 2"]) {
    const at = (u) => `100 Ocean Dr ${b} #${u}, Miami, FL 33139`;
    assert.equal(sameHome(at("4B"), at("5B")), false, b); assert.equal(homeKey(at("4B")), homeKey("100 Ocean Dr Bldg 2 #4B, Miami, FL 33139"), b);
    const l = (UnitNumber) => normalizeListing({ ListingKey: UnitNumber, UnparsedAddress: `100 Ocean Dr ${b}, Miami, FL 33139`, UnitNumber, City: "Miami", PostalCode: "33139", StateOrProvince: "FL", Latitude: 25.7, Longitude: -80.1, PropertyType: "Residential", PropertySubType: "Condominium", StandardStatus: "Active", ListPrice: 3e5 }).StreetAddress;
    assert.notEqual(homeKey(l("4B"), "33139"), homeKey(l("5B"), "33139"), b); assert.equal(homeKey(l("4B"), "33139"), homeKey(at("4B")), b);
  }
});
const row = (id, addr, unit = "", o = {}) => ({ CO_NO: 23, PARCEL_ID: id, PHY_ADDR1: addr, PHY_ADDR2: unit, PHY_CITY: "MIAMI", PHY_ZIPCD: 33139, ...o });
const place = { County: "Miami-Dade", PostalCode: "33139", Longitude: -80.1, Latitude: 25.7, StreetAddress: "100 Ocean Dr" };
test("7. a parcel is the listing's own, or there is none", () => {
  const pick = (l, ...rows) => { const r = P.pickParcel({ ...place, ...l }, rows); return r.parcel?.PARCEL_ID || r.status; };
  const two = row("B2", "100 OCEAN DR BLDG 2 4B"), three = row("B3", "100 OCEAN DR BLDG 3 4B");
  assert.equal(pick({ StreetAddress: "100 Ocean Dr Bldg 2", UnitNumber: "4B" }, three), "unit_not_found");
  assert.equal(pick({ StreetAddress: "100 Ocean Dr Bldg 2", UnitNumber: "4B" }, three, two), "B2");
  const [a, b] = [row("A", "100 OCEAN DR", "A"), row("202", "100 OCEAN DR", "202")];
  for (const rows of [[a, b], [b, a], [a]]) assert.equal(pick({ PropertyType: "Condo" }, ...rows), "ambiguous");
  assert.equal(pick({ PropertyType: "Condo", UnitNumber: "202" }, a, b), "202");
  assert.equal(pick({ PropertyType: "Single Family" }, row("H", "100 OCEAN DR"), a), "H");
});
test("7. an MLS parcel number that belongs to another street isn't believed; another name of the same street is", async () => {
  let shape = [[[-80.2, 25.6], [-80.19, 25.6], [-80.19, 25.61], [-80.2, 25.6]]]; // far from the listing
  const far = row("0232010010010", "100 PALM AVE"), own = row("0232010010099", "100 OCEAN DR");
  globalThis.fetch = async (u, o) => { const q = new URLSearchParams(o.body), w = q.get("where") || "";
    const hit = w ? [far, own].filter((r) => w.includes(r.PARCEL_ID)) : [own];
    return Response.json({ features: hit.map((r) => ({ attributes: r, geometry: q.get("returnGeometry") === "true" ? { rings: r === far ? shape : [[[-80.101, 25.699], [-80.099, 25.699], [-80.099, 25.701], [-80.101, 25.701], [-80.101, 25.699]]] } : undefined })) }); };
  const look = async () => { const r = await P.lookupParcel({ ...place, PropertyType: "Single Family", ParcelNumber: "02-3201-001-0010" }); return [r.parcel.ParcelId, r.parcel.MatchedBy]; };
  assert.deepEqual(await look(), ["0232010010099", "address"]);
  shape = [[[-80.101, 25.699], [-80.099, 25.699], [-80.099, 25.701], [-80.101, 25.701], [-80.101, 25.699]]]; // where the listing is
  assert.deepEqual(await look(), ["0232010010010", "mls_parcel"]);
});
test("8. owner names off: also gone from records saved while they were on", async () => {
  const { getParcel, MATCH_VERSION } = await import("../netlify/lib/detail.mjs");
  await S.setJSON("hidden-homes", {}); await S.setJSON("parcel/X", { at: new Date().toISOString(), v: MATCH_VERSION, status: "matched", parcel: { ParcelId: "1", Owner: "SOMEBODY" } });
  process.env.IDX_SHOW_OWNER = "true"; assert.equal((await getParcel("X")).parcel.Owner, "SOMEBODY");
  delete process.env.IDX_SHOW_OWNER; const r = await getParcel("X"); assert.equal(r.parcel.Owner, null); assert.equal(r.parcel.ParcelId, "1");
});

/* ---------- 9 to 12: money ---------- */
test("9. fees due at closing: each fee with its own amount, once, and never a yearly one", () => {
  const sum = (t) => { const f = upfrontFees(t); return f.some((x) => x.amount == null) ? null : f.reduce((n, x) => n + x.amount, 0); };
  for (const [t, want] of [["HOA is $500 per month and initiation fee is $20,000.", 20000], ["One time joining fee is $80,000. Joining fee of $80,000 due at closing.", 80000],
    ["Mandatory club membership fee of $12,000 per year.", 0], ["Joining fee is $50,000 and capital contribution of $5,000 due at closing.", 55000],
    ["Initiation fee is $1,500 and HOA is $450 a month.", 1500], ["Joining fee $50,000. The joining fee is $75,000.", null], ["Initiation fee applies.", null]]) assert.equal(sum(t), want, t);
});
test("10. HOA and lot rent given by the half year, quarter or year are counted by the month", () => {
  const hoa = (AssociationFeeFrequency) => normalizeListing({ ListingKey: "1", UnparsedAddress: "1 Main St", City: "Miami", PostalCode: "33101", StateOrProvince: "FL", Latitude: 25.7, Longitude: -80.1, PropertyType: "Residential", StandardStatus: "Active", ListPrice: 3e5, AssociationFee: 2400, AssociationFeeFrequency }).demo.AssociationFee;
  assert.deepEqual(["Semi-Annually", "SemiAnnually", "Semiannually", "Annually", "Quarterly", "Monthly"].map(hoa), [400, 400, 400, 200, 800, 2400]);
  assert.deepEqual(["Annual land lease is $3,600.", "Lot rent $900 per quarter.", "Lot rent is $650/mo.", "Semi-annual land lease of $1,200"].map((t) => lotRent(t)?.amount), [300, 300, 650, 200]);
});
test("11. a loan of 0 years has no monthly payment to show: the usual one is used", () => {
  const l = { ListPrice: 4e5, demo: {} };
  assert.ok(Number.isFinite(monthlyCost(l, { years: 0 }).total)); assert.equal(monthlyCost(l, { years: 0 }).pi, monthlyCost(l).pi);
});
test("12. the middle price of an even number of homes is between the two in the middle", async () => {
  const { annotateArea, median } = await import("../js/filters.js");
  assert.equal(median([150, 165, 185, 220, 235, 250]), 202.5); assert.equal(median([150, 165, 185, 220, 235]), 185); assert.equal(median([]), null);
  const all = [150, 165, 185, 220, 235, 250].map((p) => ({ PostalCode: "33101", City: "Miami", PropertyType: "Condo", LivingArea: 1000, ListPrice: p * 1000, demo: {} })); annotateArea(all);
  assert.equal(all[2].areaDiff, -9); // (compared with $220 it was "16% below area")
});

/* ---------- 13, 14 and 17: voice notes ---------- */
test("13, 14. the same words in two rooms are both kept; and one recording is written down and added once, whatever happens", async () => {
  const mk = (id, room) => ({ id, who: "ann", home: { id: "H" }, room, at: 1, ms: 1000, type: "audio/webm", data: new ArrayBuffer(4) });
  const world = (clips, o = {}) => { const w = { clips, note: [], calls: 0, said: new Set(), me: "ann", stuck: false, taken: new Set(), ...o };
    w.tab = () => clipSender({ list: async (who) => w.clips.filter((c) => c.who === who), drop: async (id) => { if (!w.stuck) w.clips = w.clips.filter((c) => c.id !== id); return !w.stuck; },
      hold: async (c) => { w.clips = w.clips.map((x) => (x.id === c.id ? c : x)); }, toText: async () => { w.calls++; await new Promise((r) => setTimeout(r, 15)); w.during?.(); return "It's too small."; },
      claim: async (c) => { const at = w.clips.find((x) => x.id === c.id); if (!at) return null; if (w.taken.has(c.id)) return false; w.taken.add(c.id); return at; },
      wanted: (c) => (c.who === w.me ? true : null), said: (id) => w.said.has(id), add: async (c, t) => { if (!w.said.has(c.id)) { w.note.push(`${c.room}: ${t}`); w.said.add(c.id); } return null; }, changed: () => {}, wait: () => 1, stop: () => {} });
    return w; };
  const same = world([mk("1", "Kitchen"), mk("2", "Bathrooms")]); await same.tab()("ann");
  assert.deepEqual(same.note, ["Kitchen: It's too small.", "Bathrooms: It's too small."]);
  const tabs = world([mk("1", "Kitchen")]); await Promise.all([tabs.tab()("ann"), tabs.tab()("ann")]);
  assert.deepEqual([tabs.calls, tabs.note.length], [1, 1]);
  const stuck = world([mk("1", "Kitchen")], { stuck: true }), t = stuck.tab(); await t("ann"); stuck.taken.clear(); await t("ann"); await stuck.tab()("ann"); // also after a reload
  assert.deepEqual([stuck.calls, stuck.note.length], [1, 1]);
  const out = world([mk("1", "Kitchen")]); out.during = () => { out.me = null; }; assert.equal(await out.tab()("ann"), false);
  assert.deepEqual([out.note.length, out.clips[0].text, out.clips[0].data], [0, "It's too small.", null]); // the words wait for them, without the sound
  out.me = "ann"; out.taken.clear(); assert.equal(await out.tab()("ann"), true); assert.deepEqual([out.calls, out.note.length, out.clips.length], [1, 1, 0]);
});
test("17. Groq's minute and hour go on over midnight in Florida", async () => {
  process.env.GROQ_API_KEY = "k"; const { transcribe } = await import("../netlify/lib/voice.mjs");
  const webm = Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, ...Array(40).fill(1)]), midnight = Date.parse("2026-12-24T05:00:00Z"); let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ text: "hello", duration: 90 }); };
  const say = (sec, who = "a") => { Date.now = () => midnight + sec * 1e3; return transcribe(who, webm, { seconds: 90 }); };
  for (let i = 0; i < 20; i++) assert.equal((await say(-600 + i * 20, `p${i % 5}`)).status, 200); // 30 minutes of sound before midnight
  calls = 0; const r = await say(5, "z"); assert.deepEqual([r.status, calls], [429, 0]); assert.ok(r.body.wait > 2900);
  assert.equal((await say(3601 - 600 + 1, "z")).status, 200);
  // Sent before midnight, answered after: counted on the day it was sent.
  Date.now = now;
});

/* ---------- 15 and 16: tour requests ---------- */
test("15. one tour request is one lead, whichever way it came in, also both at once", async () => {
  Date.now = now; const L = await import("../netlify/lib/leads.mjs"), backup = (await import("../netlify/functions/lead.mjs")).default, forms = (await import("../netlify/functions/submission-created.mjs")).default;
  const id = "0123456789abcdef0123456789abcdef", f = (o) => ({ "form-name": "contact", name: "Ana Buyer", email: "ana@example.com", consent: "yes", message: "hi", ...o });
  const viaBackup = (d) => backup(new Request("https://itoured.com/api/lead", { method: "POST", headers: { origin: "https://itoured.com", "user-agent": "Mozilla/5.0 (iPhone) Safari/604.1", "content-type": "application/json" }, body: JSON.stringify(d) }), { ip: "1.1.1.1" });
  const viaForms = (d) => forms(new Request("https://itoured.com/x", { method: "POST", body: JSON.stringify({ payload: { form_name: "contact", id: "nf1", created_at: new Date().toISOString(), data: d } }) }));
  await Promise.all([viaBackup(f({ request_id: id })), viaForms(f({ request_id: id }))]); await viaBackup(f({ request_id: id }));
  let all = await L.listLeads(); assert.equal(all.length, 1); assert.equal(all[0].via, undefined); // (an email was sent after all)
  await viaBackup(f({ request_id: id.replace(/^0/, "f") })); assert.equal((await L.listLeads()).length, 2); // a second request with the same words
  await viaBackup(f({ request_id: "<x>" })); all = await L.listLeads(); assert.equal(all.length, 3); assert.ok(all.every((r) => /^[\w-]+$/.test(r.id)));
});
test("16. the last place of the day goes to one request, not two", async () => {
  const lead = (await import("../netlify/functions/lead.mjs")).default, key = `leads/usage-${S.flDay()}`;
  await S.setJSON(key, { total: 299, by: {} });
  const post = (i) => lead(new Request("https://itoured.com/api/lead", { method: "POST", headers: { origin: "https://itoured.com", "user-agent": "Mozilla/5.0 (iPhone) Safari/604.1", "content-type": "application/json" }, body: JSON.stringify({ name: `N${i}`, email: `n${i}@example.com`, consent: "yes" }) }), { ip: `2.2.2.${i}` });
  assert.deepEqual((await Promise.all([1, 2, 3].map(post))).map((r) => r.status).sort(), [200, 429, 429]);
  const L = await import("../netlify/lib/leads.mjs"); process.env.GEMINI_API_KEY = "k"; let asked = 0;
  globalThis.fetch = async () => { asked++; return Response.json({ candidates: [{ content: { parts: [{ text: "Hello" }] }, finishReason: "STOP" }] }); };
  const cap = (await L.draftStatus()).dailyLimit; await S.setJSON(`leads/drafts-${S.flDay()}`, { total: cap - 1 });
  const got = await Promise.allSettled([1, 2, 3].map(() => L.aiReply({ name: "A", message: "hi" }, null)));
  assert.equal(got.filter((x) => /used up/.test(x.reason?.message)).length, 2); assert.ok(asked <= 3); assert.equal((await L.draftStatus()).used, cap);
  delete process.env.GEMINI_API_KEY;
});

/* ---------- 18 and 19: words ---------- */
const places = { cities: ["Miami", "Stuart", "Boca Raton"], counties: ["Martin", "Broward"] };
test("18. who lives there and how safe it is: one rule for notes, reviews and searches, in both languages", () => {
  const all = (t) => [aboutPeople(t), screen({ body: t }).length > 0, parseSearch(t, places).blocked];
  for (const t of ["The street has frequent robberies.", "Hay robos en el barrio.", "The area has very few break-ins.", "This block is mostly white.", "Los residentes son latinos.", "It feels unsafe.", "Unsafe area", "The pool area is nice but the neighborhood is dangerous.", "Barrio seguro", "Mostly Cuban residents"]) assert.deepEqual(all(t), [true, true, true], t);
  for (const t of ["There is a safe in the closet.", "The front door has a safety lock.", "Pool area has unsafe wiring.", "La zona de la piscina tiene cables peligrosos.", "The stairs are unsafe.", "Burglar bars on the windows.", "White kitchen, black counters.", "There is a break in the fence.", "Two-gang outlet by the door.", "The kitchen is all white and clean.", "Indian River community dock", "The block walls look solid."]) assert.deepEqual(all(t), [false, false, false], t);
  for (const t of ["safe home with a pool", "barrio seguro con piscina"]) assert.equal(parseSearch(t, places).blocked, true, t); // a wish, not a hazard
  assert.ok(suggest("The stairs are unsafe.")); // offered as something for the review
});
test("19. searches: no auctions, square feet, HOA from an amount up, prices that look like ZIPs, nobody above", () => {
  const Land = { types: ["Land"] }, land = { priceMin: 32000, priceMax: 34000, ...Land };
  for (const [t, want] of [["casas sin subastas", { hideAuction: true }], ["casas > 2,000 pies cuadrados", { sqftMin: 2000 }], ["casas < 1,500 pies cuadrados", { sqftMax: 1500 }],
    ["land between 32000 and 34000", land], ["terrenos entre 32000 y 34000", land], ["land from 32000 to 34000", land], ["terrenos de 32000 a 34000", land], ["land 32000-34000", land], ["condominios sin vecinos arriba", { floorPos: "top", types: ["Condo"] }],
    ["homes in 33101", { q: "33101" }], ["terreno de 5000 a 8000 pies cuadrados", { sqftMin: 5000, sqftMax: 8000, ...Land }], ["condos between 1200 and 1500 sq ft", { sqftMin: 1200, sqftMax: 1500, types: ["Condo"] }], ["HOA under $300", { hoaMax: 300 }], ["homes over $300,000 with no HOA", { priceMin: 300000, hoaMax: 0 }]]) {
    const r = parseSearch(t, places); assert.deepEqual(r.patch, want, t); assert.equal(routeSearch(r, t, { ai: true }), "phrase", t); assert.deepEqual(r.left, [], t);
  }
  assert.equal(parseSearch("homes from 33101 to 33139", places).patch.priceMin, undefined); // two real ZIPs
  for (const t of ["no condos", "casas sin apartamentos"]) { const r = parseSearch(t, places); assert.deepEqual(r.patch.types, ["Single Family", "Townhouse", "Multi-Family", "Mobile/Manufactured", "Land"], t); assert.deepEqual(r.skipped, []); }
  for (const t of ["homes with HOA > $300", "casas con HOA > $300", "homes with HOA of at least $300"]) { const r = parseSearch(t, places); assert.deepEqual(r.patch, { hoaMin: t.includes("at least") ? 300 : 301 }, t); assert.deepEqual(r.skipped, []); assert.equal(routeSearch(r, t, { ai: true }), "phrase", t); }
});

/* ---------- 4 and 21 ---------- */
test("4. details saved on the page give way to a newer listings file, and only then", async () => {
  const { detailsOutdated } = await import("../js/store.js");
  const d = { ModificationTimestamp: "2026-12-01T10:00:00.000Z", ListPrice: 5, AddressHidden: false }, r = { ModificationTimestamp: "2026-12-01T10:00:00Z", ListPrice: 5 };
  assert.equal(detailsOutdated(d, r), false); assert.equal(detailsOutdated(null, r), false); assert.equal(detailsOutdated(d, undefined), false);
  assert.equal(detailsOutdated(d, { ...r, ModificationTimestamp: "2026-12-01T10:05:00Z" }), true); assert.equal(detailsOutdated(d, { ...r, AddressHidden: true }), true); assert.equal(detailsOutdated(d, { ...r, CommentsOff: true }), true);
  assert.equal(detailsOutdated({ ...d, ModificationTimestamp: "2026-12-01T11:00:00.000Z", ListPrice: 4 }, r), false); // the details are the newer ones
});
test("21. email alerts search the same homes, with the same facts, as the page", async () => {
  Date.now = now; Object.assign(process.env, { RESEND_API_KEY: "k", ALERTS_FROM: "iToured <a@itoured.com>", ALERTS_ADDRESS: "1 Test Rd", SESSION_SECRET: "s" });
  const A = await import("../netlify/lib/alerts.mjs"), { updateSavedSearches } = await import("../netlify/lib/saved.mjs"), daily = (await import("../netlify/functions/alerts-scheduled.mjs")).default;
  const mails = []; globalThis.fetch = async (u, o) => { mails.push(JSON.parse(o.body)); return new Response("{}"); };
  const idOf = (n) => `202612${20 + n}120000000001000000`, homes = {}, soon = Math.round(now() / 6e4) + 1440;
  const put = async (n, o) => { homes[idOf(n)] = toRow(normalizeListing({ ListingKey: idOf(n), ListingId: `R${n}`, City: "Stuart", CountyOrParish: "Martin", PostalCode: "34994", StateOrProvince: "FL", UnparsedAddress: `${n} Ocean Blvd, Stuart, FL 34994`, Latitude: 27.2, Longitude: -80.2, PropertyType: "Residential", StandardStatus: "Active", ListPrice: 400000, ...o })); await S.setIndex(homes); await S.setState({ mode: "live", version: n }); };
  await put(1); await S.setJSON("users/g_1", { id: "g_1", email: "ana@example.com" }); await S.setJSON("openhouses", { homes: {} });
  await updateSavedSearches("g_1", { add: ["q=Stuart", "openHouse=1", "q=Ocean%20Blvd"] }); await A.setAlerts("g_1", true, "en"); await daily();
  await put(2); await S.setJSON("openhouses", { homes: { [idOf(2)]: [[soon, soon + 90]] } });
  await S.setJSON("alerts/g_1", { ...(await S.getJSON("alerts/g_1")), day: "2026-01-01", checkedOn: "2026-01-01" });
  await daily(); assert.equal(mails.length, 1, JSON.stringify(await S.getJSON("alerts/g_1")));
  assert.match(mails[0].text, /Stuart: 1 new home/); assert.match(mails[0].text, /[Oo]pen house[^\n]*: 1 new home/); assert.match(mails[0].text, /Ocean Blvd[^\n]*: 1 new home/);
});
