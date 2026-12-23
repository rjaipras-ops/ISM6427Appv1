// GET  /api/journal — the signed-in user's tour journal { tours }
// POST /api/journal — { tours: [changed entries] } → { tours } (everything, merged)
import { sessionUser, sameOrigin, json } from "../lib/auth.mjs";
import { getTours, saveTours } from "../lib/journal.mjs";

export default async (req) => {
  const user = await sessionUser(req);
  if (!user) return json({ error: "Sign in first." }, { status: 401 });
  if (req.method === "GET") return json({ tours: await getTours(user.id) });
  if (req.method !== "POST") return json({ error: "Use GET or POST" }, { status: 405 });
  if (!sameOrigin(req)) return json({ error: "Forbidden" }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (!body || !Array.isArray(body.tours)) return json({ error: "Bad request" }, { status: 400 });
  return json({ tours: await saveTours(user.id, body.tours) });
};

export const config = { path: "/api/journal" };
