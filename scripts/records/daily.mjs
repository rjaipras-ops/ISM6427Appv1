// Daily public record check (GitHub Actions: .github/workflows/record-check.yml).
//
//   1. Active Florida listings from the MLS feed.
//   2. The current Florida DOR tax roll files (downloaded only when DOR posts newer ones).
//   3. Match, check, private signals, tax estimate.
//   4. Public school zones and grades for each listing (sources/schools.mjs), for the school filter.
//      FEMA flood zones (sources/flood.mjs): new listings looked up, known ones kept.
//      Parks (OpenStreetMap, from the Florida file the workflow prepares) and busy roads (FDOT traffic
//      counts) near each listing (sources/places.mjs), within a time budget.
//      Last sold date per listing (sources/lastsale.mjs): county appraiser records for new listings,
//      within a time budget, known ones kept.
//   5. Send the private report to the site (POST /api/records/upload, gzip), where it is kept in
//      Netlify Blobs for the admin page's "Record checks" tab.
//
// The repository and its Action logs are PUBLIC: this script prints counts only. Never add a
// console line with an address, listing ID, parcel number, owner or signal.
//
// Environment: SPARK_API_BEARER_TOKEN, RECORDS_UPLOAD_SECRET (both GitHub Actions secrets),
// optional RECORDS_UPLOAD_URL. With --no-upload the report is written to .records-cache/ instead.

import { fileURLToPath } from "node:url";
import { salesStats } from "./market.mjs";
import { gzipSync } from "node:zlib";
import { mkdir, writeFile } from "node:fs/promises";
import { loadConfig } from "./config/index.mjs";
import { sparkListings } from "./sources/spark.mjs";
import { addArchivedSales, expandSales, floridaCounty, saleMatch } from "./sources/state-sales.mjs";
import { ensureCountyCsv, rollCatalog } from "./sources/dor.mjs";
import { checkCounty } from "./run.mjs";
import { toItem, countySummary } from "./stored.mjs";
import { buildSchools } from "./sources/schools.mjs";
import { buildFlood, previousZones, FLOOD_SOURCE } from "./sources/flood.mjs";
import { buildPlaces, PLACES_SOURCES, BUSY_AADT } from "./sources/places.mjs";
import { buildLastSale, previousSales, LASTSALE_SOURCE } from "./sources/lastsale.mjs";

const COUNTIES = ["Palm Beach", "Broward", "Miami-Dade"];
const YEAR = Number(process.env.RECORDS_TAX_YEAR || 2026);
const CACHE = fileURLToPath(new URL("../../.records-cache/dor/", import.meta.url));
const UPLOAD_URL = process.env.RECORDS_UPLOAD_URL || "https://itoured.com/api/records/upload";
const noUpload = process.argv.includes("--no-upload");
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());

async function main() {
  const config = loadConfig(YEAR);
  const started = Date.now();
  const catalog = rollCatalog();
  const { listings: statewide, parcelNumbers } = await sparkListings();
  for (const l of statewide) l.county = floridaCounty(l.county) || l.county;
  const listings = statewide.filter(l => COUNTIES.includes(l.county));
  console.log(`MLS: ${listings.length} active listings in ${COUNTIES.join(", ")}; parcel numbers in feed: ${parcelNumbers ? "yes" : "no"}`);

  const report = { date: today(), runAt: new Date().toISOString(), taxYear: YEAR, counties: {}, items: [] };
  const saleItems = []; // matched listings, for the Last sold dates below
  for (const county of COUNTIES) {
    const ls = listings.filter((l) => l.county === county);
    if (!ls.length) throw new Error(`No ${county} listings from the MLS feed; stopping so a partial report doesn't replace a full one`);
    const nalCsv = await ensureCountyCsv(county, "NAL", YEAR, CACHE, catalog);
    const sdfCsv = await ensureCountyCsv(county, "SDF", YEAR, CACHE, catalog);
    const label = `Florida DOR ${YEAR} tax roll, ${county} (${nalCsv.split("/").slice(-2)[0]})`;
    const res = await checkCounty(ls, { nalCsv, sdfCsv, config, source: { label } });
    const s = countySummary(res.results);
    report.counties[county] = { ...s, source: res.source };
    for (const r of res.results) {
      const it = toItem(r); if (it) report.items.push(it);
      if (r.status !== "checked" || r.listing.addressHidden) continue;
      const verified = saleMatch(r.listing, r.match.situs);
      // Keep the existing county appraiser lookups. State prices require a verified situs.
      if (verified || county !== "Miami-Dade") saleItems.push({ id: r.listing.id, county, type: r.listing.type, yearBuilt: r.listing.yearBuilt,
        parcelId: r.match.parcelId, dorSales: verified ? r.record.sales : [] });
    }
    // Closed-sale statistics (public records, counts and medians only) for the weekly market report.
    try { (report.market ||= {})[county] = { source: label, ...(await salesStats(nalCsv, sdfCsv)) }; }
    catch (e) { console.log(`${county}: market statistics skipped (${e.message})`); }
    console.log(`${county}: ${s.listings} listings, ${s.checked} checked, ${s.unmatched + s.lowConfidence} not matched, ${s.withFlags} with differences, ${s.closerLook} for a closer look`);
    const list = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ");
    console.log(`  matched by: ${list(s.byMethod)}`);
    console.log(`  flags by check: ${list(s.flagsByCheck) || "none"}`);
  }

  // School zones and grades (public data). A failure here never stops the record check: the site
  // keeps the last good school data.
  try {
    const byCounty = Object.fromEntries(COUNTIES.map((c) => [c, listings.filter((l) => l.county === c)]));
    report.schools = { date: report.date, ...(await buildSchools(byCounty, { log: console.log })) };
  } catch (e) {
    console.log(`Schools skipped: ${String(e?.message || e).slice(0, 200)}`);
  }

  // FEMA flood zones (public data): only listings the site doesn't know yet are looked up, within
  // a time budget; the rest wait for the next run. A failure never stops the record check.
  try {
    const previous = await previousZones(new URL(UPLOAD_URL).origin);
    const { zones, stats } = await buildFlood(listings, previous, { budgetMs: Number(process.env.FLOOD_BUDGET_MIN || 15) * 60000 });
    report.flood = { date: report.date, source: FLOOD_SOURCE, zones };
    console.log(`Flood zones: ${stats.known} already known, ${stats.lookedUp} looked up, ${stats.failed} failed, ${stats.noLocation} without a map location, ${stats.left} left for later runs`);
  } catch (e) {
    console.log(`Flood zones skipped: ${String(e?.message || e).slice(0, 200)}`);
  }

  // Parks (OpenStreetMap) and busy roads (Florida DOT traffic counts) near each listing. A failure
  // never stops the record check: the site keeps its last good data.
  try {
    const byCounty = Object.fromEntries(COUNTIES.map((c) => [c, listings.filter((l) => l.county === c)]));
    const { near, parkNames, stats } = await buildPlaces(byCounty, { log: console.log });
    report.places = { date: report.date, sources: PLACES_SOURCES, busyAadt: BUSY_AADT, near, parkNames };
    console.log(`Places: ${stats.listings} listings, ${stats.nearPark} within 2 miles of a park (${stats.insidePark} inside one), ${stats.nearBusyRoad} within 1 km of a busy road, ${stats.noLocation} without a map location`);
  } catch (e) {
    console.log(`Places skipped: ${String(e?.message || e).slice(0, 200)}`);
  }

  // Last sold date per listing (county appraiser records, tax roll fallback): only listings the site
  // doesn't know yet are looked up, within a time budget. A failure never stops the record check.
  try {
    const previous = await previousSales(new URL(UPLOAD_URL).origin);
    if (!previous) throw new Error("previous sale dates unavailable, keeping the last complete snapshot");
    const extra = statewide.filter(l => !COUNTIES.includes(l.county));
    const expanded = await expandSales(extra, c => ensureCountyCsv(c, "NAL", YEAR, CACHE, catalog),
      { deadline: Math.min(started + 58 * 60000, Date.now() + 16 * 60000) });
    console.log(`Florida sales: ${expanded.items.length} matches in ${expanded.counties - expanded.failed.length} additional counties, ${expanded.failed.length} deferred`);
    const allSales = [...saleItems, ...expanded.items];
    await addArchivedSales(allSales, process.env.RECORDS_SALES_ARCHIVE, YEAR);
    const budgetMs = Math.min(Number(process.env.LASTSALE_BUDGET_MIN || 25) * 60000, started + 66 * 60000 - Date.now());
    const { sales, details, stats } = await buildLastSale(allSales, previous, { budgetMs });
    report.lastSale = { date: report.date, source: LASTSALE_SOURCE, sales, details, retain: expanded.retain };
    console.log(`Last sold: ${stats.listings} matched listings, ${stats.known} already known, ${stats.lookedUp} looked up, ${stats.failed} failed, ${stats.taxRoll} from the tax roll only, ${stats.unknown} unknown, ${stats.left} left for later runs`);
  } catch (e) {
    console.log(`Last sold skipped: ${String(e?.message || e).slice(0, 200)}`);
  }

  const body = gzipSync(JSON.stringify(report));
  if (noUpload) {
    await mkdir(CACHE, { recursive: true });
    const f = fileURLToPath(new URL(`../../.records-cache/report-${report.date}.json`, import.meta.url));
    await writeFile(f, JSON.stringify(report, null, 1));
    console.log(`Report written locally (${report.items.length} items).`);
  } else {
    const secret = (process.env.RECORDS_UPLOAD_SECRET || "").trim();
    if (!secret) throw new Error("RECORDS_UPLOAD_SECRET is not set");
    const res = await fetch(UPLOAD_URL, {
      // Base64 text, not raw gzip: Netlify hands text bodies to functions as strings.
      method: "POST", body: body.toString("base64"),
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "text/plain", "X-Body-Encoding": "gzip-base64", "User-Agent": "iToured record check" },
    });
    const text = await res.text().catch(() => "");
    if (!res.ok) throw new Error(`Upload failed: HTTP ${res.status} ${text.slice(0, 120)}`);
    console.log(`Uploaded ${report.items.length} items (${Math.round(body.length / 1024)} KB).`);
  }
  console.log(`Done in ${Math.round((Date.now() - started) / 1000)} s.`);
}

main().catch((e) => {
  // Message only: a stack trace or error object could carry data from a listing.
  console.error(`Record check failed: ${String(e?.message || e).slice(0, 300)}`);
  process.exit(1);
});
