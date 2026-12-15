// Which MLS feed fields carry a value for multi-family listings (beds, baths, units...) or condos (KIND=condo)?
// Prints field NAMES and how many of the sampled listings have a value in each: never listing data,
// because GitHub Action logs are public. Run by .github/workflows/feed-fields.yml (manual only).
//
// Usage: SPARK_API_BEARER_TOKEN=... node scripts/records/tools/feed-fields.mjs [match-regex]

import { sparkGet, qs } from "../../../netlify/lib/spark.mjs";
import { idxConfig, ACTIVE } from "../../../netlify/lib/config.mjs";

const cfg = idxConfig();
if (cfg.mock) throw new Error("SPARK_API_BEARER_TOKEN is not set");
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
