// Recent sales from Florida's annual parcel roll. Only the three original record-check
// counties need the full private checks. Elsewhere read situs and sale fields only.
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { homeParts } from "../../../js/homekey.js";
import { compareStreets } from "../../../netlify/lib/parcels.mjs";
import { eachRow } from "../lib/csv.mjs";
import { listingStreet, situsStreet, addressKey } from "../lib/address.mjs";
import { COUNTY_NO, SDF_COLUMNS, mergeSales } from "../lib/record.mjs";
import { parcelKey } from "../match.mjs";

const names = new Map(Object.keys(COUNTY_NO).map(c => [c.toLowerCase(), c]));
export function floridaCounty(name) {
  const key = String(name || "").trim().toLowerCase().replace(/ county$/, "").replace(/^(saint|st) /, "st. ");
  return key === "dade" ? "Miami-Dade" : names.get(key);
}

const unit = s => String(s || "").toLowerCase().replace(/^(unit|apt|apartment|suite)\s+/, "").replace(/[^a-z0-9]/g, "").replace(/^0+(?=\d)/, "");
export function saleMatch(l, situs) {
  if (l.addressHidden || !situs) return false;
  const street = listingStreet(l);
  const a = homeParts(street), b = homeParts(situs);
  if (!a || !b || a.num !== b.num || !a.street || !b.street) return false;
  if (!["same", "partly"].includes(compareStreets(street, situs))) return false;
  if (a.building !== b.building || a.unit.split(" ").length !== b.unit.split(" ").length) return false;
  const x = unit(a.unit), y = unit(b.unit);
  if (x !== y || (l.type === "Condo" && (!x || a.bldg || b.bldg))) return false;
  return !unit(l.unit) || unit(l.unit) === x || Boolean(a.building && unit(a.building + l.unit) === x);
}

const columns = ["CO_NO", "PARCEL_ID", "PHY_ADDR1", "PHY_ADDR2", "PHY_ZIPCD",
  ...[1, 2].flatMap(i => ["SALE_PRC", "SALE_YR", "SALE_MO", "QUAL_CD", "MULTI_PAR_SAL", "VI_CD", "SAL_CHNG_CD"].map(k => k + i))];

// Require a unique parcel or a unique full address including unit and ZIP. Count
// candidates even when the other unit has no sales, so it cannot disappear from a tie.
export async function stateSaleItems(county, listings, csv) {
  const ids = new Map(), addresses = new Map();
  const candidates = listings.filter(l => !l.addressHidden && floridaCounty(l.county) === county);
  const add = (map, key, l) => {
    if (!key) return;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(l);
  };
  const numbers = new Set();
  for (const l of candidates) {
    const id = parcelKey(l.parcelId);
    if (id) add(ids, id, l);
    else {
      const k = addressKey(listingStreet(l), l.zip);
      if (k) { numbers.add(k.split(" ")[0]); add(addresses, k, l); }
    }
  }
  const matched = new Map();
  const { header, rows } = await eachRow(csv, r => {
    if (r.CO_NO.trim() !== COUNTY_NO[county]) throw new Error("Wrong county in roll");
    const id = parcelKey(r.PARCEL_ID);
    if (!id) return;
    const byId = ids.get(id);
    const byStreet = numbers.has(r.PHY_ADDR1.trim().split(/\s/, 1)[0])
      ? addresses.get(addressKey(situsStreet(r), r.PHY_ZIPCD)) : null;
    if (!byId && !byStreet) return;
    for (const l of [...(byId || []), ...(byStreet || [])]) {
      if (matched.has(l.id)) { matched.set(l.id, null); continue; }
      const ok = saleMatch(l, situsStreet(r));
      matched.set(l.id, ok ? { id: l.id, county, parcelId: r.PARCEL_ID.trim(), type: l.type, yearBuilt: l.yearBuilt, dorSales: mergeSales(r) } : null);
    }
  }, { pick: columns });
  if (!rows || !columns.every(k => header?.includes(k))) throw new Error("Incomplete county sales file");
  return [...matched.values()].filter(Boolean);
}

// A failed county must not erase its last verified matches or change the original
// county report. Retain only active visible listings with the same county and folio.
export async function expandSales(listings, load, { deadline = Infinity } = {}) {
  const groups = new Map(), items = [], retain = {}, failed = [];
  for (const l of listings) {
    const county = floridaCounty(l.county);
    if (!county || l.addressHidden) continue;
    if (!groups.has(county)) groups.set(county, []);
    groups.get(county).push(l);
  }
  for (const [county, homes] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
    try {
      if (Date.now() >= deadline) throw new Error("Time budget reached");
      const csv = await load(county);
      items.push(...await stateSaleItems(county, homes, csv));
    } catch {
      failed.push(county);
      for (const l of homes) if (parcelKey(l.parcelId)) retain[l.id] = [county, parcelKey(l.parcelId)];
    }
  }
  return { items, retain, failed, counties: groups.size };
}

// Optional prior DOR final Sales Data Files, outside the repository. Match only
// current verified parcels in the same county. Don't follow a split or combine
// back to a different property, or assign a prior building's sale to a new home.
export async function addArchivedSales(items, directory, rollYear) {
  if (!directory) return 0;
  const files = (await readdir(directory)).filter(n => /^SDF\d{2}F\d{4}\d*\.csv$/i.test(n)).sort().reverse();
  const wanted = new Map();
  for (const it of items) {
    const key = COUNTY_NO[it.county] + "|" + it.parcelId;
    if (!wanted.has(key)) wanted.set(key, []);
    wanted.get(key).push(it);
  }
  const cutoffs = new Map(), older = new Map();
  for (const file of files) {
    const [, no, year] = /^SDF(\d{2})F(\d{4})/i.exec(file);
    if (+year >= rollYear) continue;
    const { header } = await eachRow(join(directory, file), r => {
      if (r.CO_NO.trim() !== no || +r.ASMNT_YR !== +year) throw new Error("Archive county or year mismatch");
      const key = no + "|" + r.PARCEL_ID.trim();
      if (!wanted.has(key)) return;
      const sale = mergeSales({}, [r])[0];
      if (!sale || sale.year >= rollYear - 1) return; // current roll wins in the overlap
      if ([1, 2, 4].includes(sale.changeCode)) cutoffs.set(key, Math.max(cutoffs.get(key) || 0, sale.year));
      if (!older.has(key)) older.set(key, []);
      older.get(key).push(sale);
    }, { pick: ["CO_NO", "ASMNT_YR", ...SDF_COLUMNS] });
    if (!["CO_NO", "ASMNT_YR", ...SDF_COLUMNS].every(k => header?.includes(k))) throw new Error("Missing archive columns");
  }
  let count = 0;
  for (const [key, past] of older) for (const it of wanted.get(key)) {
    if (it.dorSales.some(s => [1, 2, 4].includes(s.changeCode))) continue;
    const keep = past.filter(s => s.year > (cutoffs.get(key) || 0) && s.year >= (it.yearBuilt || 0));
    it.dorSales.push(...keep);
    count += keep.length;
  }
  return count;
}
