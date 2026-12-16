// GET /robots.txt — points crawlers at the sitemap on whatever the site's main domain is.
// The free preview site (a Netlify branch deploy, see scripts/preview.sh) tells crawlers to stay out, so
// search engines only ever list itoured.com.
import { siteUrl } from "../lib/seo.mjs";

export const isPreview = (context) => ["branch-deploy", "deploy-preview"].includes(context?.deploy?.context);

export default async (req, context) => new Response(
  isPreview(context)
    ? "User-agent: *\nDisallow: /\n"
    : `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${siteUrl()}/sitemap.xml\n`,
  { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600", "Netlify-CDN-Cache-Control": "public, durable, s-maxage=3600, stale-while-revalidate=86400" } },
);

export const config = { path: "/robots.txt" };
