// Site owner only (ADMIN_EMAILS).
// GET  /api/admin/reports — visitors' problem reports, newest first
// POST /api/admin/reports — { id, action: "done" | "reopen" | "delete" }
import { sessionUser, sameOrigin, json } from "../lib/auth.mjs";
import { isAdmin } from "../lib/moderation.mjs";
import { listReports, updateReport } from "../lib/reports.mjs";

export default async (req) => {
  if (!isAdmin(await sessionUser(req))) return json({ error: "Not allowed" }, { status: 403 });
  if (req.method === "GET") return json(await listReports());
  if (req.method !== "POST" || !sameOrigin(req)) return json({ error: "Forbidden" }, { status: 403 });
  const { id, action } = await req.json().catch(() => ({}));
  if (typeof id !== "string" || !["done", "reopen", "delete"].includes(action)) return json({ error: "Bad request" }, { status: 400 });
  if (!(await updateReport(id, action))) return json({ error: "Not found" }, { status: 404 });
  return json(await listReports());
};

export const config = { path: "/api/admin/reports" };
