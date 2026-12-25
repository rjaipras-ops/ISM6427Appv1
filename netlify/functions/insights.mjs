// POST /api/insights — the browser reports a search or a home view (anonymous; see lib/insights.mjs), or
// the steps of a visit (anonymous; see lib/journey.mjs).
import { record } from "../lib/insights.mjs";
import { recordVisit } from "../lib/journey.mjs";
import { sameOrigin } from "../lib/auth.mjs";

export default async (req) => {
  if (req.method !== "POST" || !sameOrigin(req)) return new Response(null, { status: 204 });
  const body = await req.json().catch(() => null);
  const userAgent = req.headers.get("user-agent") || "";
  await (body?.kind === "journey" ? recordVisit(body, { userAgent }) : record(body, { userAgent })).catch(() => {});
  return new Response(null, { status: 204 });
};

// (Per visitor, per 3 minutes: tests/rate-limits.test.mjs.)
export const config = { path: "/api/insights", rateLimit: { windowLimit: 120, windowSize: 180, aggregateBy: ["ip", "domain"] } };
