// Florida Department of Revenue tax roll data files (NAL = name-address-legal, SDF = sales).
// Listed through the data portal's SharePoint REST API, downloaded only when DOR posts a newer
// file, unzipped with the system `unzip`, then streamed. Field meanings: DOR "2026 NAL, SDF and
// NAP Users Guide" (config/exemptions-2026.json has its URL).

import { mkdir, readFile, writeFile, stat, readdir, rename, rm } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { eachRow } from "../lib/csv.mjs";
import { COUNTY_NO, NAL_COLUMNS, SDF_COLUMNS } from "../lib/record.mjs";

const run = promisify(execFile);
const PORTAL = "https://floridarevenue.com/property/dataportal";
const FOLDER = "/property/dataportal/Documents/PTO Data Portal/Tax Roll Data Files";
const UA = { "User-Agent": "iToured public-record check (tax roll data files)", Accept: "application/json;odata=nometadata" };


/**
 * Files in one roll folder, e.g. kind "NAL", roll "2026F" (final) or "2026P" (preliminary).
 * The portal sometimes fails a request, so it tries up to 4 times before giving up.
 */
export async function listRollFiles(kind, roll, { attempts = 4, waitMs = 5000 } = {}) {
  const folder = `${FOLDER}/${kind}/${roll}`.replace(/'/g, "''");
  const url = encodeURI(`${PORTAL}/_api/web/GetFolderByServerRelativeUrl('${folder}')/Files`) + "?$select=Name,TimeLastModified,Length,ServerRelativeUrl";
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
      if (res.status === 404) return []; // no such roll folder yet (e.g. the final roll before DOR posts it)
      if (!res.ok) throw new Error(`DOR listing ${kind}/${roll}: HTTP ${res.status}`);
      return (await res.json()).value;
    } catch (err) {
      if (i >= attempts) throw err;
      await new Promise((r) => setTimeout(r, waitMs * i));
    }
  }
}

/** The newest roll for a county and kind: final for the year if posted, otherwise preliminary. */
// One directory lookup per roll per run, including a failed lookup. Match by the number
// in the official filename (Dade vs Miami-Dade, Saint vs St.), never by a name prefix.
export function rollCatalog(list = listRollFiles) {
  const pending = new Map();
  return (kind, roll) => {
    const key = kind + roll;
    if (!pending.has(key)) pending.set(key, list(kind, roll).catch(() => []));
    return pending.get(key);
  };
}

export async function findCountyFile(county, kind, year, catalog = rollCatalog()) {
  if (!Object.hasOwn(COUNTY_NO, county)) throw new Error("Unknown Florida county");
  const no = COUNTY_NO[county];
  for (const roll of [`${year}F`, `${year}P`]) {
    const files = await catalog(kind, roll);
    const f = files.find((x) => /^[^0-9]+ (\d{2}) /.exec(x.Name)?.[1] === no);
    if (f) return { ...f, roll };
  }
  return null;
}

/**
 * Makes sure the county's CSV is in `cacheDir`, downloading only if DOR's file is newer than the
 * cached copy. Returns the CSV path.
 */
export async function ensureCountyCsv(county, kind, year, cacheDir, catalog) {
  await mkdir(cacheDir, { recursive: true });
  const metaPath = join(cacheDir, `${kind}-${COUNTY_NO[county]}-${year}.meta.json`);
  const meta = await readFile(metaPath, "utf8").then(JSON.parse).catch(() => null);
  const remote = await findCountyFile(county, kind, year, catalog);
  if (!remote) {
    // The portal didn't answer (or lists nothing): use the copy from the last run. The daily job
    // caches only the zips, so the CSV may need unzipping again.
    if (meta?.csv && await stat(meta.csv).catch(() => null)) return meta.csv;
    if (meta?.zip && await stat(meta.zip).catch(() => null)) return unzipCsv(meta.zip, meta.zip.replace(/\.zip$/, ""), meta.name);
    throw new Error(`No ${kind} file for ${county} ${year} on the DOR portal, and none cached`);
  }
  const zip = join(cacheDir, `${kind}-${COUNTY_NO[county]}-${remote.roll}.zip`);
  const current = meta?.timeLastModified === remote.TimeLastModified && meta.zip === zip;
  if (current && meta.csv && await stat(meta.csv).catch(() => null)) return meta.csv;
  // Download unless the same file is already cached (the daily job caches only the zips).
  if (!(current && await stat(zip).catch(() => null))) {
    const res = await fetch(`https://floridarevenue.com${encodeURI(remote.ServerRelativeUrl)}`, { headers: { "User-Agent": UA["User-Agent"] }, signal: AbortSignal.timeout(90000) });
    if (!res.ok) throw new Error(`DOR download ${remote.Name}: HTTP ${res.status}`);
    // Keep a working cached copy through interrupted downloads.
    const tmp = zip + ".part";
    try {
      await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp));
      if (remote.Length && (await stat(tmp)).size !== Number(remote.Length)) throw new Error("Incomplete DOR download");
      await run("unzip", ["-tq", tmp]);
      await rename(tmp, zip);
    } finally { await rm(tmp, { force: true }); }
  }
  const csv = await unzipCsv(zip, join(cacheDir, `${kind}-${COUNTY_NO[county]}-${remote.roll}`), remote.Name);
  await writeFile(metaPath, JSON.stringify({ name: remote.Name, roll: remote.roll, timeLastModified: remote.TimeLastModified, zip, csv }, null, 2));
  return csv;
}

/** Unzips a DOR file into outDir and returns the path of the CSV inside it. */
async function unzipCsv(zip, outDir, name) {
  await mkdir(outDir, { recursive: true });
  await run("unzip", ["-o", "-q", zip, "-d", outDir]);
  const csvName = (await readdir(outDir)).find((n) => n.toLowerCase().endsWith(".csv"));
  if (!csvName) throw new Error(`No CSV inside ${name}`);
  return join(outDir, csvName);
}

/** NAL rows (selected columns) for which keep(get) is true. */
export async function readNal(csvPath, keep) {
  const rows = [];
  await eachRow(csvPath, (r) => rows.push(r), { pick: NAL_COLUMNS, filter: keep });
  return rows;
}

/** SDF rows grouped by parcel ID, for the given parcel IDs only. Also returns the months covered. */
export async function readSdf(csvPath, parcelIds) {
  const want = new Set(parcelIds);
  const byParcel = new Map();
  let min = null, max = null;
  await eachRow(csvPath, (r) => {
    const ym = `${r.SALE_YR}-${String(r.SALE_MO).padStart(2, "0")}`;
    if (/^\d{4}-\d{2}$/.test(ym)) { if (!min || ym < min) min = ym; if (!max || ym > max) max = ym; }
    if (!want.has(r.PARCEL_ID)) return;
    if (!byParcel.has(r.PARCEL_ID)) byParcel.set(r.PARCEL_ID, []);
    byParcel.get(r.PARCEL_ID).push(r);
  }, { pick: SDF_COLUMNS });
  return { byParcel, window: min && max ? `${min} to ${max}` : null };
}

/** Short version string for the counties' current DOR files (cache key for the daily job). */
export async function dorVersion(counties, year) {
  const parts = [], catalog = rollCatalog();
  for (const county of counties) for (const kind of ["NAL", "SDF"]) {
    const f = await findCountyFile(county, kind, year, catalog);
    parts.push(f ? `${f.Name}@${f.TimeLastModified}` : `${county}-${kind}-none`);
  }
  const { createHash } = await import("node:crypto");
  return `${year}-${createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 16)}`;
}
