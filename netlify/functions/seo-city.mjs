// GET /fl, /fl/<city>, /fl/<city>/<filter> and the same under /es (Spanish) — indexable city pages (lib/seo-cities.mjs).
import { PAGE_HEADERS, FRESH } from "../lib/page-headers.mjs";
import { cityTag } from "../lib/purge.mjs";
import { renderCityIndex, renderCityPage, renderCityFilterPage } from "../lib/seo-cities.mjs";

export default async (req) => {
  const u = new URL(req.url);
  // Kept 4 hours, and at most 4 more while a new one is made; the cities are worked out every 3 hours: MLS data on a
  // page may be 12 hours old at most, and search engines read hundreds of these a day.
  const headers = { ...PAGE_HEADERS, "Cache-Control": "public, max-age=1800", "Netlify-CDN-Cache-Control": "public, durable, s-maxage=14400, stale-while-revalidate=14400" };
  const m = u.pathname.match(/^(\/es)?\/fl(?:\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?)?\/?$/);
  if (!m) return new Response("Not found", { status: 404 });
  if (u.pathname.endsWith("/")) return Response.redirect(new URL(u.pathname.replace(/\/+$/, ""), u.origin).toString(), 301);
  const [, es, city, filter] = m, lang = es ? "es" : "en";
  const html = filter ? await renderCityFilterPage(city, filter, lang) : city ? await renderCityPage(city, lang) : await renderCityIndex(lang);
  // No such page (any more): one level up. (Temporary: a city can have enough open houses again next week.)
  if (!html) return Response.redirect(new URL(u.pathname.replace(/\/[^/]+$/, ""), u.origin).toString(), 302);
  if (html.includes("<b>★ ")) Object.assign(headers, FRESH);
  // Open houses end: that page is kept an hour.
  else if (filter === "open-houses") headers["Netlify-CDN-Cache-Control"] = "public, durable, s-maxage=3600, stale-while-revalidate=3600";
  if (city) headers["Netlify-Cache-Tag"] = cityTag(city); // cleared at once when a seller stops showing an address (lib/sync.mjs)
  return new Response(html, { headers });
};

// (Per visitor, per 3 minutes: tests/rate-limits.test.mjs.)
export const config = { path: ["/fl", "/fl/*", "/es/fl", "/es/fl/*"], rateLimit: { windowLimit: 60, windowSize: 180, aggregateBy: ["ip", "domain"] } };
