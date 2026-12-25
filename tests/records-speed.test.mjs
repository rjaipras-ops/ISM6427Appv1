// County records and sale history (Dec 25): what's saved is kept when the current rules agree with it, one request instead of two,
// a late answer is still saved, and a street or unit written another way.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lookupParcel, stillFits } from "../netlify/lib/parcels.mjs";

const RING = [[-80.0, 26.0], [-80.0, 26.001], [-79.999, 26.001], [-79.999, 26.0], [-80.0, 26.0]];
const row = (o) => ({ PARCEL_ID: "12345678901234567", CO_NO: 60, PHY_ADDR1: "2149 WINGATE BND", PHY_ADDR2: "", PHY_ZIPCD: 33414, ACT_YR_BLT: 1990, TOT_LVG_AR: 1550, DOR_UC: "001", ...o });
const home = (o) => ({ ListingKey: "A", StreetAddress: "2149 Wingate Bend", UnitNumber: null, ParcelNumber: "12345678901234567", PostalCode: "33414", Longitude: -80.5, Latitude: 26.5,
  County: "Palm Beach", ListPrice: 400000, PropertyType: "Single Family", LivingArea: 1482, YearBuilt: 1990, ...o });
let asked = [];
async function ask(l, r) {
  const before = globalThis.fetch; asked = [];
  globalThis.fetch = async (u, o) => { const b = new URLSearchParams(String(o.body)); asked.push(b.get("where") ? "number" : "place"); return Response.json({ features: b.get("where") && r ? [{ attributes: r, geometry: { rings: [RING] } }] : [] }); };
  try { return await lookupParcel(l, { includeOwner: false }); } finally { globalThis.fetch = before; }
}

test("the record and its outline come in one request", async () => {
  const r = await ask(home({ Longitude: -79.9995, Latitude: 26.0005 }), row());
  assert.equal(r.status, "matched"); assert.deepEqual(asked, ["number"]); assert.equal(r.parcel.Shape.length, 1); assert.equal("_rings" in r.parcel, false);
});
test("the street or unit written another way: fine when the county number, size and year agree, also with a map point that's off", async () => {
  assert.equal((await ask(home(), row())).status, "matched");
  const condo = home({ PropertyType: "Condo", StreetAddress: "6400 NW 2nd Avenue 124", UnitNumber: "124", LivingArea: 1414, YearBuilt: 1979 });
  assert.equal((await ask(condo, row({ PHY_ADDR1: "6400 NW 2ND AVE 1240", TOT_LVG_AR: 1414, ACT_YR_BLT: 1979 }))).parcel?.SitusAddress, "6400 NW 2ND AVE 1240");
  assert.notEqual((await ask(condo, row({ PHY_ADDR1: "6400 NW 2ND AVE 1240", TOT_LVG_AR: 900, ACT_YR_BLT: 1979 }))).status, "matched");
  assert.notEqual((await ask(condo, row({ PHY_ADDR1: "6400 NW 2ND AVE 1250", TOT_LVG_AR: 1414, ACT_YR_BLT: 1979 }))).status, "matched");
});
test("still turned down: another street with another size or year, and another house number", async () => {
  assert.notEqual((await ask(home({ StreetAddress: "1000 NW 10th Avenue" }), row({ PHY_ADDR1: "1000 NE 10TH AVE", TOT_LVG_AR: 2600 }))).status, "matched");
  assert.notEqual((await ask(home({ StreetAddress: "1000 NW 10th Avenue", YearBuilt: 2004 }), row({ PHY_ADDR1: "1000 NE 10TH AVE" }))).status, "matched");
  assert.notEqual((await ask(home({ StreetAddress: "700 Osprey Point Circle" }), row({ PHY_ADDR1: "672 OSPREY POINT CIR", TOT_LVG_AR: 1482 }))).status, "matched");
});
test("a saved record is kept only when number, street, unit and house all agree", () => {
  const p = (o) => ({ ParcelId: "12345678901234567", SitusAddress: "2149 WINGATE CT", ...o }), l = (o) => home({ StreetAddress: "2149 Wingate Court", ...o });
  assert.ok(stillFits(l(), p())); assert.ok(stillFits(l({ ParcelNumber: null }), p()));
  assert.ok(stillFits(l({ PropertyType: "Condo", StreetAddress: "2149 Wingate Court 5", UnitNumber: "5" }), p({ SitusAddress: "2149 WINGATE CT 5" })));
  assert.ok(stillFits(l({ PropertyType: "Condo" }), { ParcelId: "12345678901234567", IdOnly: true }));
  for (const [a, b] of [[{ ParcelNumber: "99999999901234567" }, {}], [{ StreetAddress: "2151 Wingate Court" }, {}], [{ StreetAddress: "2149 Wingate Lane" }, {}], [{ StreetAddress: "2149 N Wingate Court" }, {}],
    [{ PropertyType: "Condo" }, {}], [{ UnitNumber: "5" }, {}], [{ UnitNumber: "5" }, { SitusAddress: "2149 WINGATE CT 6" }], [{ AddressHidden: true }, {}], [{ ParcelNumber: null }, { IdOnly: true }], [{}, { SitusAddress: "" }]])
    assert.equal(stillFits(l(a), p(b)), false, JSON.stringify([a, b]));
});
test("the page asks again when the state's server is slow or doesn't answer, and says so", () => {
  const app = readFileSync(new URL("../js/app.js", import.meta.url), "utf8"), detail = readFileSync(new URL("../netlify/lib/detail.mjs", import.meta.url), "utf8");
  assert.match(app, /loadParcel\(id\)\.catch\(/); assert.match(app, /tries < 3/);
  assert.match(detail, /later\?\.\(work/); assert.match(readFileSync(new URL("../netlify/functions/idx-parcel.mjs", import.meta.url), "utf8"), /waitUntil/);
});
