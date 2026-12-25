// Programs that open listing page after listing page for no visitor's benefit. Each page costs server time (Netlify
// compute), so they are turned away here, before the page's own code runs and without touching the saved copies.
// Only addresses seen doing this in Netlify's Observability page, one by one: never whole ranges, which could hold people.
// Dec 25, 2026: 95.217.114.145 (a server in Helsinki) opened one /homes/ page every 7.5 seconds, around the clock.
export const BLOCKED = ["95.217.114.145"];

export default async (req, context) => {
  if (!BLOCKED.includes(context.ip)) return; // everyone else: carry on as usual
  return new Response("Automated reading of these pages is not allowed. Questions: https://itoured.com/about", {
    status: 403, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
};

export const config = { path: ["/homes/*", "/reviews/*", "/fl/*", "/es/fl/*"], onError: "bypass" };
