// POST /api/journal/voice — a recording (the request body) → { text }. Signed-in users only; see lib/voice.mjs.
import { sessionUser, sameOrigin, json } from "../lib/auth.mjs";
import { transcribe, MAX_AUDIO } from "../lib/voice.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, { status: 405 });
  if (!sameOrigin(req)) return json({ error: "Forbidden" }, { status: 403 });
  const user = await sessionUser(req);
  if (!user) return json({ error: "Sign in to use voice notes." }, { status: 401 });
  if (Number(req.headers.get("content-length")) > MAX_AUDIO) return json({ error: "That recording is too long. Keep it under 90 seconds." }, { status: 413 });
  const r = await transcribe(user.id, new Uint8Array(await req.arrayBuffer()), { seconds: req.headers.get("x-clip-seconds") });
  return json(r.body, { status: r.status });
};

export const config = { path: "/api/journal/voice" };
