// GET /homes/<ListingKey>-<slug> — indexable listing page (see netlify/lib/seo.mjs).
import { PAGE_HEADERS, FRESH } from "../lib/page-headers.mjs";
import { homeTag } from "../lib/purge.mjs";
import { findListing, listingPath, renderListingPage, renderGonePage, siteUrl, publishedReviews, reviewsForListing, reviewPageForListing } from "../lib/seo.mjs";
import { listingExtras } from "../lib/listing-extras.mjs";
import { heldFromPages } from "../lib/visibility.mjs";
import { indexReadAt } from "../lib/store.mjs";

let shell = { at: 0, html: null };
async function appShell(req) {
  if (shell.html && Date.now() - shell.at < 10 * 60e3) return shell.html;
  const res = await fetch(new URL("/index.html", req.url));
  shell = { at: Date.now(), html: await res.text() };
  return shell.html;
}

export default async (req) => {
  const u = new URL(req.url);
  const m = u.pathname.match(/^\/homes\/([0-9A-Za-z]+)(?:-[a-z0-9-]*)?\/?$/);
  const html = await appShell(req);
  // Kept an hour, and at most 10 more while a new one is made: MLS data on a page may be 12 hours old at most.
  const headers = { ...PAGE_HEADERS, "Cache-Control": "public, max-age=300", "Netlify-CDN-Cache-Control": "public, durable, s-maxage=3600, stale-while-revalidate=36000" };
  if (!m) return new Response(renderGonePage(html), { status: 404, headers });
  const l = await findListing(m[1]), from = indexReadAt();
  if (!l) {
    // Off the market: its tour reviews live on at the home's permanent review page.
    const page = await reviewPageForListing(m[1]).catch(() => null);
    if (page) return Response.redirect(new URL(page, u.origin).toString(), 302); // (not for good: the home may be listed again)
    return new Response(renderGonePage(html), { status: 410, headers });
  }
  const path = listingPath(l);
  // One address per listing: send old or partial slugs to the current one.
  if (u.pathname !== path) return Response.redirect(new URL(path, u.origin).toString(), 301);
  const [reviews, extras] = await Promise.all([
    publishedReviews().then((pr) => reviewsForListing(l, pr)).catch(() => []),
    listingExtras(l).catch(() => ({})),
  ]);
  // Last of all: did this home, or one listed under "nearby", leave the site or hide its address while the page was made?
  const held = await heldFromPages(from).catch(() => null);
  if (!held || (held.has(l.ListingKey) && !l.AddressHidden)) // the plain app for now: it asks for the listing as it is this minute
    return new Response(html, { status: 503, headers: { ...PAGE_HEADERS, "Cache-Control": "no-store", "Retry-After": "300" } });
  if (extras.nearby) extras.nearby = extras.nearby.filter(([key]) => !held.has(key));
  // Cleared at once when the seller of this home, or of one listed under "nearby", stops showing the address (lib/sync.mjs).
  headers["Netlify-Cache-Tag"] = [l.ListingKey, ...(extras.nearby || []).map(([key]) => key)].map(homeTag).join(",");
  // Reviews can stop being shown when a seller asks: copies of pages with reviews are kept for minutes, not a day.
  if (reviews.length) Object.assign(headers, FRESH);
  else if (extras.remarksMissing) headers["Netlify-CDN-Cache-Control"] = "public, durable, s-maxage=600, stale-while-revalidate=600";
  return new Response(renderListingPage(html, l, { canonical: siteUrl() + path, reviews, extras }), { headers });
};

// (Per visitor, per 3 minutes: tests/rate-limits.test.mjs.)
export const config = { path: "/homes/*", rateLimit: { windowLimit: 60, windowSize: 180, aggregateBy: ["ip", "domain"] } };
