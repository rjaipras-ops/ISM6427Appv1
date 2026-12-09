// GET  /api/saved  — the signed-in user's saved homes { ids }
// POST /api/saved  — { add: [ids], remove: [ids] } → { ids }
import { sessionUser, sameOrigin, json } from "../lib/auth.mjs";
import { getSavedIds, updateSaved } from "../lib/saved.mjs";

export default async (req) => {
  const user = await sessionUser(req);
  if (!user) return json({ error: "Sign in first." }, { status: 401 });
  if (req.method === "GET") return json({ ids: await getSavedIds(user.id) });
  if (req.method !== "POST") return json({ error: "Use GET or POST" }, { status: 405 });
  if (!sameOrigin(req)) return json({ error: "Forbidden" }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ error: "Bad request" }, { status: 400 });
  return json({ ids: await updateSaved(user.id, body) });
};

export const config = { path: "/api/saved" };
