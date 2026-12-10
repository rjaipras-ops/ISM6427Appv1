// GET /api/admin/insights?days=30 — search insights for the site owner (ADMIN_EMAILS) only.
import { sessionUser, json } from "../lib/auth.mjs";
import { isAdmin } from "../lib/moderation.mjs";
import { summary } from "../lib/insights.mjs";
import { reasonerStatus } from "../lib/reasoner.mjs";

export default async (req) => {
  if (!isAdmin(await sessionUser(req))) return json({ error: "Not allowed" }, { status: 403 });
  const [s, ai] = await Promise.all([summary(new URL(req.url).searchParams.get("days")), reasonerStatus().catch(() => null)]);
  return json({ ...s, ai });
};

export const config = { path: "/api/admin/insights" };
