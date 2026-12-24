// Scheduled, every 3 hours: works out the city pages' numbers and lists (lib/seo-cities.mjs), so the pages open at once.
import { refreshCities } from "../lib/seo-cities.mjs";

export default async () => {
  const t = Date.now(), { head } = await refreshCities();
  console.log(`[cities] ${head.cities.length} cities, ${Date.now() - t} ms`);
};

export const config = { schedule: "37 */3 * * *" };
