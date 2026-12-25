// Stands in front of the pages and answers that cost the most to make (listing, city and review pages, a home's details
// and county record), before their own code runs:
// 1. One of the two limits per visitor on the site (the other is on the listings file, netlify/functions/idx-listings.mjs).
//    Netlify counts and answers 429. It allows only 2 such limits per project on the smaller plans (5 on Pro).
//    25 were deployed on Dec 25, 2026 and none answered 429 in a test from one address: so one limit over many addresses.
// 2. Programs that open listing page after listing page for no visitor's benefit are turned away by address. Only addresses
//    seen doing this in Netlify's Observability page, one by one: never whole ranges, which could hold people.
//    Dec 25, 2026: 95.217.114.145 (a server in Helsinki) opened one /homes/ page every 7.5 seconds.
export const BLOCKED = ["95.217.114.145"];

export default async (req, context) => {
  if (!BLOCKED.includes(context.ip)) return; // everyone else: carry on as usual
  return new Response("Automated reading of these pages is not allowed. Questions: https://itoured.com/about", {
    status: 403, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
};

export const config = {
  path: ["/homes/*", "/reviews/*", "/fl", "/fl/*", "/es/fl", "/es/fl/*", "/sitemaps/*", "/api/idx/listing/*", "/api/idx/parcel/*"],
  onError: "bypass", // if this ever breaks, the pages still open
  // A person swiping through photos on the cards asked for 15 homes in 36 seconds (Dec 25): 100 was too close to that.
  rateLimit: { windowLimit: 200, windowSize: 180, aggregateBy: ["ip", "domain"] },
};
