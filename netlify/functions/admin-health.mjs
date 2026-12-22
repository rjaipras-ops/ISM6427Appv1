// GET /api/admin/health?days=7 — site health for the site owner (ADMIN_EMAILS) only: visitors' browser
// errors, the AI second look's status and the MLS feed's last sync.
import { sessionUser, json } from "../lib/auth.mjs";
import { isAdmin } from "../lib/moderation.mjs";
import { errorSummary } from "../lib/errors.mjs";
import { reasonerStatus } from "../lib/reasoner.mjs";
import { aiSearchStatus } from "../lib/ai-search.mjs";
import { getState } from "../lib/store.mjs";

export default async (req) => {
  if (!isAdmin(await sessionUser(req))) return json({ error: "Not allowed" }, { status: 403 });
  const days = new URL(req.url).searchParams.get("days");
  const [errors, ai, aiSearch, state] = await Promise.all([errorSummary(days), reasonerStatus().catch(() => null), aiSearchStatus().catch(() => null), getState().catch(() => null)]);
  return json({ errors, ai, aiSearch, feed: state ? { lastSyncTimestamp: state.lastSyncTimestamp || null, activeCount: state.activeCount || 0, mode: state.mode || null, phase: state.phase || null, refreshStartedAt: state.phase === "initial" ? state.runStartedAt || null : null } : null });
};

export const config = { path: "/api/admin/health" };
