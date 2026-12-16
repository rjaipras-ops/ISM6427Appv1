// GET  /api/saved  — the signed-in user's saved homes and saved searches { ids, searches }
// POST /api/saved  — { add: [ids], remove: [ids], addSearches: [query], removeSearches: [query] } → { ids, searches }
import { sessionUser, sameOrigin, json } from "../lib/auth.mjs";
import { getSavedIds, updateSaved, getSavedSearches, updateSavedSearches } from "../lib/saved.mjs";

export default async (req) => {
  const user = await sessionUser(req);
  if (!user) return json({ error: "Sign in first." }, { status: 401 });
  if (req.method === "GET") return json({ ids: await getSavedIds(user.id), searches: await getSavedSearches(user.id) });
  if (req.method !== "POST") return json({ error: "Use GET or POST" }, { status: 405 });
  if (!sameOrigin(req)) return json({ error: "Forbidden" }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ error: "Bad request" }, { status: 400 });
  const ids = body.add || body.remove ? await updateSaved(user.id, body) : await getSavedIds(user.id);
  const searches = body.addSearches || body.removeSearches
    ? await updateSavedSearches(user.id, { add: body.addSearches, remove: body.removeSearches })
    : await getSavedSearches(user.id);
  return json({ ids, searches });
};

export const config = { path: "/api/saved" };
