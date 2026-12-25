// POST /api/errors — a visitor's browser reports a script error (anonymous; see lib/errors.mjs).
import { recordError } from "../lib/errors.mjs";
import { sameOrigin } from "../lib/auth.mjs";

export default async (req, context) => {
  // Only this site's pages: browsers always send Origin on this POST.
  if (req.method !== "POST" || !req.headers.get("origin") || !sameOrigin(req)) return new Response(null, { status: 204 });
  const body = await req.json().catch(() => null);
  const visitor = context?.ip || req.headers.get("x-nf-client-connection-ip") || "";
  await recordError(body, { userAgent: req.headers.get("user-agent") || "", visitor }).catch(() => {});
  return new Response(null, { status: 204 });
};

// (Per visitor, per 3 minutes: tests/rate-limits.test.mjs.)
export const config = { path: "/api/errors", rateLimit: { windowLimit: 120, windowSize: 180, aggregateBy: ["ip", "domain"] } };
