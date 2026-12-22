// POST /api/auth/dev  { name, email } — LOCAL TESTING ONLY (AUTH_DEV_LOGIN=true, never on Netlify).
import { devLoginEnabled, userIdFor, isNewUser, upsertUser, sessionCookie, json } from "../lib/auth.mjs";

export default async (req) => {
  if (!devLoginEnabled() || req.method !== "POST") return json({ error: "Not found" }, { status: 404 });
  const { name = "", email = "" } = await req.json().catch(() => ({}));
  if (!name.trim() || !/^\S+@\S+$/.test(email)) return json({ error: "Name and email required" }, { status: 400 });
  const id = userIdFor("dev", email.toLowerCase()), created = await isNewUser(id);
  const user = await upsertUser({ id, displayName: name.trim().slice(0, 40), email: email.toLowerCase(), provider: "dev" });
  return json({ user, created }, { headers: { "Set-Cookie": await sessionCookie(req, user) } });
};

export const config = { path: "/api/auth/dev" };
