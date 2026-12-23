// GET /api/admin/health?days=7 — site health for the site owner (ADMIN_EMAILS) only: visitors' browser
// errors, the AI second look's status and the MLS feed's last sync.
// GET /api/admin/health?storage=1 — tries the storage service: are saves at the same moment kept? (store.mjs storageCheck)
import { sessionUser, json } from "../lib/auth.mjs";
import { isAdmin } from "../lib/moderation.mjs";
import { errorSummary } from "../lib/errors.mjs";
import { reasonerStatus } from "../lib/reasoner.mjs";
import { aiSearchStatus } from "../lib/ai-search.mjs";
import { getState, storageCheck } from "../lib/store.mjs";

export default async (req) => {
  const url = new URL(req.url), tryStorage = url.searchParams.get("storage");
  // The preview site is behind Netlify's own login, and Google sign-in may not work there: this check is open on it. It
  // uses an entry of its own and says nothing about anyone.
  if (tryStorage && /^preview--/.test(url.hostname)) {
    const c = await storageCheck().catch((e) => ({ failed: String(e.message).slice(0, 200) }));
    return json({ result: c.single && c.together ? "Working" : "Not working", ...c });
  }
  if (!isAdmin(await sessionUser(req))) return json({ error: "Not allowed" }, { status: 403 });
  if (tryStorage) {
    try { return json(await storageCheck()); } catch (e) { return json({ failed: String(e.message).slice(0, 200) }); }
  }
  const days = url.searchParams.get("days");
  const [errors, ai, aiSearch, state] = await Promise.all([errorSummary(days), reasonerStatus().catch(() => null), aiSearchStatus().catch(() => null), getState().catch(() => null)]);
  return json({ errors, ai, aiSearch, feed: state ? { lastSyncTimestamp: state.lastSyncTimestamp || null, activeCount: state.activeCount || 0, mode: state.mode || null, phase: state.phase || null, refreshStartedAt: state.phase === "initial" ? state.runStartedAt || null : null } : null });
};

export const config = { path: "/api/admin/health" };
