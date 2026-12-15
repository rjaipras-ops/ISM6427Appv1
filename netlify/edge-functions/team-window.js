// itoured.com/team (the agent team class demo) is temporary: it is open until TEAM_UNTIL, then every /team
// page answers "This demo has ended" (410) instead. The team chat (/api/team/ask) closes at the same time
// (netlify/lib/team.mjs). Runs on Netlify's edge, before the static pages are served.
// To change the end date, set TEAM_UNTIL (an ISO date-time) in Netlify, or edit TEAM_CLOSES below.

export const TEAM_CLOSES = "2026-12-19T05:00:00Z"; // the end of Thursday, Dec 18, 2026, Florida time

export const ENDED_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>This demo has ended</title><link rel="stylesheet" href="/css/legal.css"></head>
<body><header class="legal-head"><a href="/"><img src="/assets/brand/toured-icon.svg" width="28" height="28" alt="">iToured</a><span class="legal-firm">LoKation Real Estate</span></header>
<main><h1>This demo has ended</h1><p class="lede">The iToured agent team page was a temporary class demo and is no longer available.</p>
<p class="cta"><a class="cta-btn" href="/">Search South Florida homes</a></p></main></body></html>`;

export const teamCloses = () => Date.parse(globalThis.Netlify?.env?.get?.("TEAM_UNTIL") || TEAM_CLOSES);

export default async (req, context) => {
  if (Date.now() < teamCloses()) return context.next();
  return new Response(ENDED_PAGE, { status: 410, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
};

export const config = { path: ["/team", "/team/*"] };
