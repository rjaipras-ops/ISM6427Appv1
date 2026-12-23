// Which MLS feed fields carry a value for multi-family listings (beds, baths, units...) or condos (KIND=condo)?
// Prints field NAMES and how many of the sampled listings have a value in each: never listing data,
// because GitHub Action logs are public. Run by .github/workflows/feed-fields.yml (manual only).
//
// Usage: SPARK_API_BEARER_TOKEN=... node scripts/records/tools/feed-fields.mjs [match-regex]
// VALUES=FieldA,FieldB also prints how often each short value (pick-list choices such as "Corner Unit", or floor
// numbers) appears in those fields: totals only, never which listing has it. Long text is skipped.

import { sparkGet, qs } from "../../../netlify/lib/spark.mjs";
import { idxConfig, ACTIVE } from "../../../netlify/lib/config.mjs";

const cfg = idxConfig();
if (cfg.mock) throw new Error("SPARK_API_BEARER_TOKEN is not set");
// KIND=openhouse-read: runs the site's own open house reader on the live feed and the live listings. Counts only.
if (process.env.KIND === "openhouse-read") {
  process.env.IDX_CACHE_DIR = `${process.env.RUNNER_TEMP || "/tmp"}/openhouse-check`;
  const { refreshOpenHouses } = await import("../../../netlify/lib/openhouses.mjs");
  const { decodeIndex } = await import("../../../js/decode.js");
  const { openThisWeek } = await import("../../../js/openhouse.js");
  const live = await (await fetch("https://itoured.com/api/idx/listings")).json();
  const id = live.fields.indexOf("ListingId"), t0 = Date.now();
  const { homes } = await refreshOpenHouses(Object.fromEntries(live.rows.map((r) => [r[id], r])), { deadline: Date.now() + 60000 });
  console.log(`Read in ${((Date.now() - t0) / 1000).toFixed(1)} s: ${Object.keys(homes).length} homes on the site, ${Object.values(homes).flat().length} open houses, ${JSON.stringify(homes).length} bytes`);
  const l = decodeIndex({ ...live, openHouses: homes });
  const hours = {}; for (const x of l) { const w = openThisWeek(x.demo.OpenHouse); if (w) { const h = new Intl.DateTimeFormat("en-US", { timeZone: x.demo.OpenHouse.tz, hour: "numeric" }).format(w.s); hours[h] = (hours[h] || 0) + 1; } }
  console.log(`This week: ${Object.values(hours).reduce((a, b) => a + b, 0)}; local start hours: ${JSON.stringify(hours)}`);
  process.exit(0);
}
// KIND=remarks: runs the site's own description reader (netlify/lib/detail.mjs fetchRemarks) on 20 live listings. Counts only.
if (process.env.KIND === "remarks") {
  process.env.IDX_CACHE_DIR = `${process.env.RUNNER_TEMP || "/tmp"}/remarks-check`;
  const { fetchRemarks } = await import("../../../netlify/lib/detail.mjs");
  const live = await (await fetch("https://itoured.com/api/idx/listings")).json();
  const id = live.fields.indexOf("ListingId"), mod = live.fields.indexOf("ModificationTimestamp"), step = Math.floor(live.rows.length / 20);
  const pick = Array.from({ length: 20 }, (_, i) => live.rows[i * step]), ms = [], got = [];
  for (const r of pick) { const t = Date.now(); got.push(await fetchRemarks(r[id], r[mod])); ms.push(Date.now() - t); }
  let again = 0; for (const [i, r] of pick.entries()) { const t = Date.now(); if (await fetchRemarks(r[id], r[mod]) === got[i] && Date.now() - t < 50) again++; }
  ms.sort((a, b) => a - b);
  console.log(`Descriptions: ${got.filter(Boolean).length} of 20 read, ${got.filter((x) => x === "").length} empty, ${got.filter((x) => x == null).length} not had; typical ${ms[10]} ms, slowest ${ms[19]} ms; ${again} of 20 from the saved copy the second time`);
  process.exit(0);
}
// KIND=openhouse: is the feed's OpenHouse resource open to our key, how many are upcoming, and which fields are filled?
// KIND=nocity: what do listings with no city have instead? Both print counts, field names and pick-list words only.
if (process.env.KIND === "openhouse" || process.env.KIND === "nocity") {
  const deadline = Date.now() + 8 * 60000;
  const filled = (recs) => { const c = {}; for (const r of recs) for (const [k, v] of Object.entries(r)) { c[k] ??= 0; if (v != null && v !== "" && !(Array.isArray(v) && !v.length)) c[k]++; } return c; };
  const tally = (recs, f) => { const t = {}; for (const r of recs) { const v = String(r[f] ?? "(empty)"); const k = v.length > 40 || /\d{4,}/.test(v) ? "(other)" : v; t[k] = (t[k] || 0) + 1; } return t; };
  const attempt = async (name, fn) => { try { await fn(); } catch (e) { console.log(`${name}: ${String(e.message).replace(/\d{10,}/g, "#").slice(0, 220)}`); } };
  if (process.env.KIND === "openhouse") {
    const all = [];
    await attempt("OpenHouse", async () => {
      let url = `${cfg.baseUrl}/OpenHouse?${qs({ $top: "1000" })}`, pages = 0;
      const t0 = Date.now();
      while (url && pages < 30) { const j = await sparkGet(url, { deadline }); all.push(...(j.value || [])); url = j["@odata.nextLink"]; pages++; }
      console.log(`OpenHouse: ${all.length} records in ${pages} pages, ${((Date.now() - t0) / 1000).toFixed(1)} s${url ? " (more left)" : ""}`);
      console.log("Fields filled:", JSON.stringify(filled(all)));
      for (const f of ["OpenHouseType", "OpenHouseStatus", "LivestreamOpenHouseURL", "AppointmentRequiredYN", "OpenHouseAttendedBy"]) if (all.some((r) => f in r) && !/URL/.test(f)) console.log(f, JSON.stringify(tally(all, f)));
      const days = {}; for (const r of all) { const d = Math.floor((Date.parse(r.OpenHouseStartTime || r.OpenHouseDate) - Date.now()) / 864e5); days[d] = (days[d] || 0) + 1; }
      console.log("Days from now:", JSON.stringify(days));
      // Format of dates and times only (digits masked)
      if (all[0]) console.log("Formats:", ["OpenHouseDate", "OpenHouseStartTime", "OpenHouseEndTime", "ModificationTimestamp"].map((f) => `${f}=${String(all[0][f]).replace(/\d/g, "9")}`).join(" "));
      const hours = {}; for (const r of all) { const h = String(r.OpenHouseStartTime).match(/T(\d\d)/)?.[1]; hours[h] = (hours[h] || 0) + 1; }
      console.log("Start hour as sent:", JSON.stringify(hours));
      console.log("Listings with one:", new Set(all.map((r) => r.ListingKey)).size);
    });
    await attempt("Expand on Property", async () => {
      const j = await sparkGet(`${cfg.baseUrl}/Property?${qs({ $filter: `StandardStatus eq '${ACTIVE}' and StateOrProvince eq 'FL'`, $top: "200", $select: "ListingKey", $expand: "OpenHouse" })}`, { deadline });
      console.log(`Expand: ${(j.value || []).length} listings, ${(j.value || []).filter((r) => (r.OpenHouse || r.OpenHouses || []).length).length} with an open house; keys ${Object.keys(j.value?.[0] || {}).join(",")}`);
    });
  } else {
    await attempt("No city", async () => {
      const recs = [];
      for (const f of ["City eq null", "City eq ''"]) await attempt(f, async () => {
        const j = await sparkGet(`${cfg.baseUrl}/Property?${qs({ $filter: `StandardStatus eq '${ACTIVE}' and StateOrProvince eq 'FL' and ${f}`, $top: "200" })}`, { deadline });
        console.log(`${f}: ${(j.value || []).length}`); recs.push(...(j.value || []));
      });
      const c = filled(recs);
      console.log("Location fields filled:", JSON.stringify(Object.fromEntries(Object.entries(c).filter(([k]) => /city|county|township|municip|address|postal|area/i.test(k)))));
      const parts = {}; for (const r of recs) { const n = String(r.UnparsedAddress || "").split(",").length; parts[n] = (parts[n] || 0) + 1; }
      console.log("Commas+1 in the address:", JSON.stringify(parts));
    });
  }
  process.exit(0);
}
// KIND=statuses: runs the site's own "has this listing ended?" question (netlify/lib/spark.mjs fetchStatuses, visibility.mjs
// hasEnded) on live listings that are for sale and on ones that aren't. Counts and status words only.
if (process.env.KIND === "statuses") {
  const { fetchStatuses } = await import("../../../netlify/lib/spark.mjs");
  const { hasEnded } = await import("../../../netlify/lib/visibility.mjs");
  const deadline = Date.now() + 5 * 60000, keys = {};
  const word = (v) => (/^[A-Za-z][A-Za-z /-]{0,39}$/.test(v) ? v : v ? "(other)" : "(empty)");
  for (const [name, cond] of [["for sale", `eq '${ACTIVE}'`], ["not for sale", `ne '${ACTIVE}'`], ...["Pending", "Active Under Contract", "Withdrawn", "Hold", "Expired", "Canceled", "Coming Soon", "Delete", "Incomplete"].map((x) => [x, `eq '${x}'`])]) {
    try {
      const j = await sparkGet(`${cfg.baseUrl}/Property?${qs({ $filter: `StandardStatus ${cond} and StateOrProvince eq 'FL'`, $top: "50", $select: "ListingKey,StandardStatus" })}`, { deadline });
      keys[name] = (j.value || []).map((r) => String(r.ListingKey));
      console.log(`${name}: ${keys[name].length} sampled`);
    } catch (e) { keys[name] = []; console.log(`${name}: ${String(e.message).replace(/\d{6,}/g, "#").slice(0, 160)}`); }
  }
  const ask = Object.entries(keys).flatMap(([name, k]) => k.slice(0, / sale/.test(name) ? 7 : 5)), t0 = Date.now();
  const got = await fetchStatuses([...ask.slice(0, 49), "20990101000000000000000000"], { deadline });
  console.log(`Asked about ${Math.min(ask.length, 49)} and one that doesn't exist: ${got.size} answers in ${Date.now() - t0} ms`);
  const tally = {};
  for (const a of got.values()) { const k = `${word(a.status)} / ${word(a.mls)} -> ${hasEnded(a) ? "ended" : "still counts"}${a.off ? ", seller said no to reviews" : ""}`; tally[k] = (tally[k] || 0) + 1; }
  console.log(JSON.stringify(tally, null, 1));
  process.exit(0);
}
const match = new RegExp(process.argv[2] || "bed|bath|unit|room|rent|income|lease", "i");
// KIND: "income" (default, multi-family) or "condo" (condominium units).
const KIND = process.env.KIND === "condo" ? "condo" : "income";
const filter = KIND === "condo"
  ? `StandardStatus eq '${ACTIVE}' and PropertyType eq 'Residential' and PropertySubType eq 'Condominium' and StateOrProvince eq 'FL'`
  : `StandardStatus eq '${ACTIVE}' and PropertyType eq 'Residential Income' and StateOrProvince eq 'FL'`;
// No $select: the feed returns every field it has for these listings.
const page = await sparkGet(`${cfg.baseUrl}/Property?${qs({ $filter: filter, $top: "50" })}`, { attempts: 6, deadline: Date.now() + 10 * 60000 });
const recs = page.value || [];
const counts = new Map();
for (const r of recs) for (const [k, v] of Object.entries(r)) {
  const has = v != null && v !== "" && !(Array.isArray(v) && !v.length) && v !== 0;
  if (!counts.has(k)) counts.set(k, 0);
  if (has) counts.set(k, counts.get(k) + 1);
}
console.log(`Sampled ${recs.length} active ${KIND === "condo" ? "condominium" : "Residential Income"} listings; ${counts.size} fields returned.`);
console.log("Fields matching", match, "(listings with a non-empty, non-zero value):");
for (const [k, n] of [...counts].filter(([k]) => match.test(k)).sort((a, b) => b[1] - a[1])) console.log(`  ${k}: ${n}`);

// Value totals for pick-list fields (VALUES env). Values over 40 characters are counted as "(long text)" and not shown.
const valueFields = (process.env.VALUES || "").split(",").map((f) => f.trim()).filter(Boolean);
for (const f of valueFields) {
  const tally = new Map();
  for (const r of recs) {
    const v = r[f];
    const parts = v == null || v === "" ? ["(empty)"] : Array.isArray(v) ? v
      : typeof v === "object" ? Object.keys(v).filter((k) => v[k]) : String(v).split(/\s*,\s*/);
    for (const p of parts.length ? parts : ["(empty)"]) {
      const key = String(p).length > 40 ? "(long text)" : String(p);
      tally.set(key, (tally.get(key) || 0) + 1);
    }
  }
  console.log(`Values of ${f}:`);
  for (const [k, n] of [...tally].sort((a, b) => b[1] - a[1])) console.log(`  ${k}: ${n}`);
}
