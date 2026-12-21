// GET /robots.txt — points crawlers at the sitemap on whatever the site's main domain is.
// The free preview site (a Netlify branch deploy, see scripts/preview.sh) tells crawlers to stay out, so
// search engines only ever list itoured.com.
import { siteUrl } from "../lib/seo.mjs";

export const isPreview = (context) => ["branch-deploy", "deploy-preview"].includes(context?.deploy?.context);

// Every listing page (/homes/…) runs server code, so crawlers cost Netlify compute (Dec 20, 2026: MJ12bot opened one
// every 4 to 6 seconds, about half the day's compute).
// - SEO tool crawlers (backlink databases) bring no visitors: kept out entirely.
// - AI training crawlers: welcome on the pages about iToured (so models learn what it is), kept off the listing pages
//   (MLS listing data, and 57,000 pages of it).
// - Search engines and the bots that look things up when someone asks ChatGPT, Claude or Perplexity
//   (OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User, PerplexityBot, Perplexity-User) fall under "*": allowed.
// A crawler with its own group ignores the "*" group, so each group repeats Disallow: /api/.
export const SEO_TOOL_BOTS = ["MJ12bot", "AhrefsBot", "SemrushBot", "DotBot", "BLEXBot", "DataForSeoBot", "serpstatbot", "Barkrowler", "PetalBot", "Bytespider"];
export const AI_TRAINING_BOTS = ["GPTBot", "ClaudeBot", "CCBot", "Google-Extended", "Applebot-Extended", "meta-externalagent", "Amazonbot"];
export const liveRobots = (site) => [
  "User-agent: *", "Allow: /", "Disallow: /api/", "",
  ...SEO_TOOL_BOTS.map((b) => `User-agent: ${b}`), "Disallow: /", "",
  ...AI_TRAINING_BOTS.map((b) => `User-agent: ${b}`), "Disallow: /api/", "Disallow: /homes/", "",
  `Sitemap: ${site}/sitemap.xml`, "",
].join("\n");

export default async (req, context) => new Response(
  isPreview(context) ? "User-agent: *\nDisallow: /\n" : liveRobots(siteUrl()),
  { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600", "Netlify-CDN-Cache-Control": "public, durable, s-maxage=3600, stale-while-revalidate=86400" } },
);

export const config = { path: "/robots.txt" };
