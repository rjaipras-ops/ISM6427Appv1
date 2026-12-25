// GET /sitemap.xml — every displayable listing page plus the main pages.
import { renderSitemap } from "../lib/seo.mjs";

export default async () => new Response(await renderSitemap(), {
  headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600", "Netlify-CDN-Cache-Control": "public, durable, s-maxage=3600, stale-while-revalidate=86400" },
});

// (Per visitor, per 3 minutes: tests/rate-limits.test.mjs.)
export const config = { path: "/sitemap.xml", rateLimit: { windowLimit: 60, windowSize: 180, aggregateBy: ["ip", "domain"] } };
