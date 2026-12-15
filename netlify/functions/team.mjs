// POST /api/team/ask  { question, agent? } — "Ask the whole team" on itoured.com/team (lib/team.mjs).
// GET  /api/team/ask  — { enabled }.
import { askTeam, teamEnabled } from "../lib/team.mjs";
import { json, sameOrigin } from "../lib/auth.mjs";

export default async (req, context) => {
  if (req.method === "GET") return json({ enabled: teamEnabled() }, { headers: { "Cache-Control": "public, max-age=300" } });
  // Browsers always send Origin on this POST; requiring it keeps other sites' scripts from using it.
  if (req.method !== "POST" || !req.headers.get("origin") || !sameOrigin(req)) return json({ error: "Forbidden" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const visitor = context?.ip || req.headers.get("x-nf-client-connection-ip") || "";
  const r = await askTeam(body.question, visitor, { only: typeof body.agent === "string" ? body.agent : null });
  if (!r.ok) return json({ error: r.reason }, { status: r.status });
  return json({ experts: r.experts, answer: r.answer, declined: !!r.declined });
};

export const config = { path: "/api/team/ask" };
