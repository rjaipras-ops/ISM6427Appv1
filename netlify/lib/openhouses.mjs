// Open houses: the feed's OpenHouse list (about 700 upcoming ones on 400 listings; one request, about 3 seconds), read
// by the scheduled sync at most once an hour and kept in the "openhouses" blob as { at, homes: { key: [[start, end]] } }
// in minutes since 1970. The whole list is replaced each time, so a cancelled one is gone within the hour.
// Only public ones, and only the times: agents' remarks can hold gate codes and phone numbers.
import { idxConfig } from "./config.mjs";
import { sparkGet, qs } from "./spark.mjs";
import { getJSON, setJSON } from "./store.mjs";
import { INDEX_FIELDS } from "./index-format.mjs";
import { countyTz } from "../../js/openhouse.js";

export const OPEN_KEY = "openhouses";
export const OPEN_EVERY_MS = 60 * 60e3;
const COUNTY = INDEX_FIELDS.indexOf("County");
const localHour = (ms, tz) => Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(ms));

/** Feed records → { key: [[startMin, endMin], ...] }: listings we show, upcoming, with believable times. */
export function cleanOpenHouses(records, index, now = Date.now()) {
  const homes = {};
  for (const r of records) {
    const key = String(r.ListingKey || ""), row = index[key];
    if (!row || (r.OpenHouseType && !/public/i.test(r.OpenHouseType))) continue;
    const s = Date.parse(r.OpenHouseStartTime), e = Date.parse(r.OpenHouseEndTime);
    // Typing mistakes: years away, no end, longer than 12 hours, or starting in the middle of the night (a few in 700).
    if (!(s < now + 90 * 864e5) || !(e > now) || !(e > s) || e - s > 12 * 3600e3) continue;
    const h = localHour(s, countyTz(row[COUNTY]));
    if (h < 7 || h > 20) continue;
    (homes[key] ||= []).push([Math.round(s / 6e4), Math.round(e / 6e4)]);
  }
  for (const k of Object.keys(homes)) {
    const seen = new Set();
    homes[k] = homes[k].sort((a, b) => a[0] - b[0]).filter(([s]) => !seen.has(s) && seen.add(s)).slice(0, 6);
  }
  return homes;
}

/** Reads the feed's list and saves it. Returns { homes, changed }. */
export async function refreshOpenHouses(index, { deadline } = {}) {
  const { baseUrl, flavor } = idxConfig();
  if (flavor !== "reso") return { homes: {}, changed: false };
  const records = [];
  let url = `${baseUrl}/OpenHouse?${qs({ $select: "ListingKey,OpenHouseStartTime,OpenHouseEndTime,OpenHouseType", $top: "1000" })}`;
  for (let page = 0; url && page < 10; page++) {
    const j = await sparkGet(url, { attempts: 2, deadline });
    records.push(...(j.value || []));
    url = j["@odata.nextLink"] || null;
  }
  const homes = cleanOpenHouses(records, index);
  const changed = JSON.stringify((await getJSON(OPEN_KEY))?.homes || {}) !== JSON.stringify(homes);
  if (changed) await setJSON(OPEN_KEY, { at: new Date().toISOString(), homes });
  return { homes, changed };
}
export const savedOpenHouses = async () => (await getJSON(OPEN_KEY).catch(() => null))?.homes || {};
