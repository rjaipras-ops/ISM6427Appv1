// GET /api/auth/config — what the sign-in dialog should offer. The Google client ID is public.
import { googleClientId, devLoginEnabled, json } from "../lib/auth.mjs";

// Settings only change with a new deploy: kept 5 minutes at the edge, so most visits don't run this function.
export default async () => json({ googleClientId: googleClientId() || null, devLogin: devLoginEnabled() }, { headers: { "Cache-Control": "public, max-age=300" } });

export const config = { path: "/api/auth/config" };
