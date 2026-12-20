// Scheduled hourly: checks listings whose MLS map point is far
// from the other listings in their ZIP against their county parcel, farthest first (netlify/lib/geocheck.mjs).
// Wrong ones are saved in the "geo-checks" blob; the next sync run takes them off the site.
// Logs counts only.
import { idxConfig } from "../lib/config.mjs";
import { getIndex } from "../lib/store.mjs";
import { fetchParcelNumber } from "../lib/detail.mjs";
import { checkLocations } from "../lib/geocheck.mjs";

const BUDGET_MS = 20000; // scheduled functions stop at 30 s; leaves time to save the results

export default async () => {
  if (idxConfig().mock) return;
  const deadline = Date.now() + BUDGET_MS;
  const index = await getIndex();
  const r = await checkLocations(index, deadline, { parcelNumberFor: (key) => fetchParcelNumber(key, { deadline: deadline + 3000 }) });
  console.log(`[geocheck] ${r.checked} checked of ${r.due} due, ${r.wrong.length} wrong`);
};

// Hourly: each run reads the whole listings index (about 20 MB), so every 5 minutes cost real Netlify compute.
export const config = { schedule: "7 * * * *" };
