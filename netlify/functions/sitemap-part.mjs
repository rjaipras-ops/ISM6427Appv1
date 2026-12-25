// GET /sitemaps/<n>.xml — one part of the sitemap (see /sitemap.xml for the index).
import { renderSitemapPart } from "../lib/seo.mjs";
import { REVIEWS_TAG } from "../lib/visibility.mjs";

export default async (req) => {
  const n = Number((new URL(req.url).pathname.match(/\/sitemaps\/(\d+)\.xml$/) || [])[1]);
  const xml = n >= 1 ? await renderSitemapPart(n) : null;
  if (!xml) return new Response("Not found", { status: 404 });
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Netlify-Cache-Tag": REVIEWS_TAG, "Cache-Control": "public, max-age=3600", "Netlify-CDN-Cache-Control": "public, durable, s-maxage=3600, stale-while-revalidate=3600" } });
};

// (Per visitor, per 3 minutes: tests/rate-limits.test.mjs.)
export const config = { path: "/sitemaps/*", rateLimit: { windowLimit: 60, windowSize: 180, aggregateBy: ["ip", "domain"] } };
