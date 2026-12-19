// POST /api/report — a visitor reports a problem with the site (see lib/reports.mjs; private, owner only).
import { saveReport } from "../lib/reports.mjs";
import { sameOrigin, sessionUser, json } from "../lib/auth.mjs";

export default async (req, context) => {
  // Only this site's pages: browsers always send Origin on this POST.
  if (req.method !== "POST" || !req.headers.get("origin") || !sameOrigin(req)) return json({ error: "Forbidden" }, { status: 403 });
  const body = await req.json().catch(() => null);
  const user = await sessionUser(req).catch(() => null);
  const visitor = context?.ip || req.headers.get("x-nf-client-connection-ip") || "";
  const r = await saveReport(body, { userAgent: req.headers.get("user-agent") || "", visitor, user }).catch(() => ({ ok: false, reason: "error" }));
  if (r.ok) { console.log("[reports] stored a report"); return json({ ok: true }); }
  // A bot's report is dropped quietly; people see why theirs didn't go.
  if (r.reason === "automated" || r.reason === "spam") return json({ ok: true });
  return json({ error: r.reason }, { status: r.reason === "limit" ? 429 : r.reason === "error" ? 500 : 400 });
};

export const config = { path: "/api/report" };
