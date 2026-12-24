// Takes pages out of Netlify's saved copies (its CDN) at once, by tag: when a seller no longer shows the address or the
// listing, a copy made an hour ago would go on showing it. Same request as @netlify/cache's purgeCache. Netlify gives every
// function the token; without it (local server, tests) nothing is sent. A tag can be cleared twice every 5 seconds.
import { slugify } from "./seo.mjs";
export const cityTag = (city) => `city-${slugify(city)}`, homeTag = (key) => `home-${key}`; // a city by its name or its slug

/** True when Netlify took the request. Never throws: the copies then go at their usual time. */
export async function purgePages(tags) {
  const token = process.env.NETLIFY_PURGE_API_TOKEN, site = process.env.SITE_ID || globalThis.Netlify?.context?.site?.id;
  if (!tags.length || !token || !site) return false;
  try {
    const res = await fetch("https://api.netlify.com/api/v1/purge", { method: "POST", signal: AbortSignal.timeout(4000),
      headers: { "Content-Type": "application/json; charset=utf8", Authorization: `Bearer ${token}` }, body: JSON.stringify({ site_id: site, cache_tags: [...new Set(tags)] }) });
    if (!res.ok) console.warn("[purge] Netlify answered", res.status);
    return res.ok;
  } catch (e) { console.warn("[purge] not cleared:", e.message); return false; }
}
