// GET /api/admin/insights?days=30 — search insights for the site owner (ADMIN_EMAILS) only.
// With &part=ai: how much of each AI service is used (lib/ai-report.mjs).
// With &part=visits: the visit steps instead (Admin > Visits, lib/journey.mjs).
import { sessionUser, json } from "../lib/auth.mjs";
import { isAdmin } from "../lib/moderation.mjs";
import { summary } from "../lib/insights.mjs";
import { visitSummary } from "../lib/journey.mjs";
import { reasonerStatus } from "../lib/reasoner.mjs";
import { aiSearchStatus } from "../lib/ai-search.mjs";
import { voiceStatus } from "../lib/voice.mjs";
import { aiReport } from "../lib/ai-report.mjs";

export default async (req) => {
  if (!isAdmin(await sessionUser(req))) return json({ error: "Not allowed" }, { status: 403 });
  const q = new URL(req.url).searchParams;
  if (q.get("part") === "visits") return json(await visitSummary(q.get("days")));
  if (q.get("part") === "ai") return json(await aiReport(q.get("days")));
  const [s, ai, aiSearch, voice] = await Promise.all([summary(q.get("days")), reasonerStatus().catch(() => null), aiSearchStatus().catch(() => null), voiceStatus().catch(() => null)]);
  return json({ ...s, ai, aiSearch, voice });
};

export const config = { path: "/api/admin/insights" };
