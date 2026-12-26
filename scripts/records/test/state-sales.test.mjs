import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { COUNTY_NO, SDF_COLUMNS } from "../lib/record.mjs";
import { rollCatalog, findCountyFile } from "../sources/dor.mjs";
import { addArchivedSales, stateSaleItems, expandSales, saleMatch, floridaCounty } from "../sources/state-sales.mjs";
import { stateHistory, buildLastSale } from "../sources/lastsale.mjs";
import { applySales, soldOk } from "../../../js/filters.js";
import { stateSales, latestSale } from "../../../js/sales.js";

const dir = await mkdtemp(join(tmpdir(), "sale-check-"));
process.env.IDX_CACHE_DIR = dir;
const { saveLastSale, withStateSales } = await import("../../../netlify/lib/lastsale.mjs");
const { default: publicIndex } = await import("../../../netlify/functions/lastsale.mjs");
const home = { id: "listing1", county: "St. Lucie", type: "Condo", parcelId: "1234-AB-567", address: "100 Test Road #7", unit: "7", zip: "34953" };
const row = { CO_NO: "66", PARCEL_ID: "1234AB567", PHY_ADDR1: "100 TEST RD", PHY_ADDR2: "#7", PHY_ZIPCD: "34953",
  SALE_YR1: "2026", SALE_MO1: "02", SALE_PRC1: 100, QUAL_CD1: "11", MULTI_PAR_SAL1: "", VI_CD1: "I", SAL_CHNG_CD1: "",
  SALE_YR2: "2025", SALE_MO2: "03", SALE_PRC2: 300000, QUAL_CD2: "01", MULTI_PAR_SAL2: "", VI_CD2: "I", SAL_CHNG_CD2: "" };
async function csv(name, rows) {
  const file = join(dir, name), cols = Object.keys(rows[0]);
  await writeFile(file, [cols.join(","), ...rows.map(r => cols.map(c => r[c]).join(","))].join("\n"));
  return file;
}

test("all 67 counties share the catalog, using county numbers for Dade and Saint Lucie", async () => {
  let calls = 0;
  const catalog = rollCatalog(async () => {
    calls++;
    return Object.values(COUNTY_NO).map(no => ({ Name: "County " + no + " Final NAL 2026.zip" }));
  });
  assert.equal(Object.keys(COUNTY_NO).length, 67);
  for (const [county, no] of Object.entries(COUNTY_NO))
    assert.ok((await findCountyFile(county, "NAL", 2026, catalog)).Name.includes(" " + no + " "));
  assert.equal(calls, 1);
  assert.equal(floridaCounty("Saint Lucie County"), "St. Lucie");
  assert.equal(floridaCounty("Dade"), "Miami-Dade");
  assert.equal(floridaCounty("Other"), undefined);
});

test("new statewide date goes through upload, filter and ID-only listing without exposing a bulk price or parcel", async () => {
  const path = await csv("roll.csv", [row]);
  const items = await stateSaleItems("St. Lucie", [home, { ...home, id: "hidden", addressHidden: true }], path);
  const built = await buildLastSale(items);
  assert.deepEqual(built.sales, { listing1: "~2025-03" });
  await saveLastSale(built);
  const pub = await (await publicIndex()).json();
  assert.deepEqual(Object.keys(pub).sort(), ["date", "sales", "source"]);
  const listing = { ListingId: home.id, County: home.county, demo: {} };
  applySales([listing], pub.sales);
  assert.equal(soldOk(listing, { soldFrom: 2025, soldTo: 2025 }), true);
  assert.equal(soldOk(listing, { soldFrom: 2025, soldMode: "hide" }), false);
  const get = async id => (await withStateSales(home.id, { status: "matched", parcel: { ParcelId: id, IdOnly: true } })).parcel;
  listing.Parcel = await get(home.parcelId);
  assert.deepEqual(stateSales(listing), [{ date: "2025-03", price: 300000 }]);
  assert.deepEqual(stateSales({ ...listing, County: "Martin" }), []);
  assert.deepEqual(stateSales({ ...listing, AddressHidden: true }), []);
  assert.equal((await get("1234AA567")).StateSales, undefined);
  assert.deepEqual(await withStateSales(home.id, { status: "no_match", parcel: null }), { status: "no_match", parcel: null });
  const failed = await expandSales([home], async () => { throw new Error("simulated outage"); });
  assert.deepEqual(failed.failed, ["St. Lucie"]);
  await saveLastSale({ sales: { known: "2024-08" }, retain: failed.retain });
  const retained = await (await publicIndex()).json();
  assert.deepEqual(retained.sales, { listing1: "~2025-03", known: "2024-08" });
  assert.ok((await get(home.parcelId)).StateSales);
  const moved = await expandSales([{ ...home, parcelId: "87654321" }], async () => path, { deadline: 0 });
  await saveLastSale({ sales: { known: "2024-08" }, retain: moved.retain });
  assert.equal((await get(home.parcelId)).StateSales, undefined);
  applySales([listing], {});
  assert.equal(listing.demo.LastSale, undefined);
});

test("unit, building, county, direction and ambiguous address guard against cross-property sales", async () => {
  assert.equal(saleMatch(home, "100 Test Rd #8"), false);
  assert.equal(saleMatch(home, "100 Test Rd"), false);
  assert.equal(saleMatch({ ...home, address: "100 Test Road Building 2 #7" }, "100 Test Rd Building 3 #7"), false);
  assert.equal(saleMatch({ ...home, address: "100 NW Test Rd #7" }, "100 NE Test Rd #7"), false);
  const noId = { ...home, parcelId: null };
  assert.equal((await stateSaleItems(home.county, [noId], await csv("single.csv", [row]))).length, 1);
  assert.deepEqual(await stateSaleItems(home.county, [noId], await csv("dupe.csv", [row, { ...row, PARCEL_ID: "12345678", SALE_YR2: "" }])), []);
  await assert.rejects(stateSaleItems(home.county, [home], await csv("other.csv", [{ ...row, CO_NO: "53" }])), /Wrong county/);
});

test("state sale dates exclude non-sales, bad months and bundles, and avoid guessing a price", () => {
  const sale = { year: 2025, month: 10, price: 300000, qualCode: "01" };
  for (const bad of [{ month: 0 }, { month: 13 }, { price: 100 }, { qualCode: "11" }, { qualCode: "" },
    { multiParcel: true }, { changeCode: 2 }, { vacantOrImproved: "V" }]) assert.deepEqual(stateHistory([{ ...sale, ...bad }], "Condo"), []);
  assert.deepEqual(stateHistory([sale, { ...sale, price: 320000 }]), [["2025-10", null]]);
  assert.equal(latestSale([{ date: "2024-05-12", marketSale: true, armsLength: true }, { date: "2025-05-01", marketSale: true }, { date: "2026-01-01", marketSale: false }]).date, "2025-05-01");
});

test("archived sales backfill only matched homes, with county, split and construction guards", async () => {
  const archive = await mkdtemp(join(dir, "archive-"));
  const base = { CO_NO: "66", ASMNT_YR: 2023, ...Object.fromEntries(SDF_COLUMNS.map(c => [c, ""])),
    PARCEL_ID: row.PARCEL_ID, SALE_YR: 2022, SALE_MO: 1, SALE_PRC: 215000, QUAL_CD: "01", VI_CD: "I" };
  await writeFile(join(archive, "SDF66F202301.csv"), [Object.keys(base), Object.values(base)].join("\n"));
  const item = { id: "yes", county: home.county, parcelId: row.PARCEL_ID, dorSales: [] };
  const items = [item, { ...item, id: "other", county: "Martin", dorSales: [] }, { ...item, id: "split", dorSales: [{ changeCode: 1 }] },
    { ...item, id: "rebuilt", yearBuilt: 2023, dorSales: [] }];
  assert.equal(await addArchivedSales(items, archive, 2026), 1);
  assert.deepEqual((await buildLastSale(items)).sales, { yes: "~2022-01" });
});

test("one inaccessible county does not block the next county, and an unreadable snapshot prevents publication", async t => {
  const path = await csv("available.csv", [row]);
  const batch = await expandSales([{ ...home, id: "missing", county: "Martin" }, home], async county => {
    if (county === "Martin") throw new Error("unavailable");
    return path;
  });
  assert.deepEqual(batch.failed, ["Martin"]);
  assert.deepEqual(batch.items.map(x => x.id), [home.id]);
  const { previousSales } = await import("../sources/lastsale.mjs");
  t.mock.method(globalThis, "fetch", async () => new Response("unavailable", { status: 503 }));
  assert.equal(await previousSales("https://offline.invalid"), null);
});
