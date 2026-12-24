// Scheduled, every 3 hours: works out the city pages' numbers and lists (lib/seo-cities.mjs), so the pages open at once.
import { refreshCities } from "../lib/seo-cities.mjs";

export default async () => {
  const t = Date.now(), { head, saved } = await refreshCities();
  console.log(`[cities] ${head ? `${head.cities.length} cities, ` : ""}${Date.now() - t} ms${saved ? "" : " (not saved here: another server did, or there were no listings)"}`);
};

export const config = { schedule: "37 */3 * * *" };
