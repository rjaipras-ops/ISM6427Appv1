// POST /api/assistant  { messages: [{role, content}], current: {filters} } — the chat assistant
//                      (netlify/lib/assistant.mjs). Returns { reply, patch, unsupported, declined }.
// GET  /api/assistant  — { enabled } so the page knows whether to show the chat bubble.
import { askAssistant, assistantEnabled } from "../lib/assistant.mjs";
import { json, sameOrigin } from "../lib/auth.mjs";

export default async (req, context) => {
  if (req.method === "GET") return json({ enabled: assistantEnabled() }, { headers: { "Cache-Control": "public, max-age=300" } });
  // Browsers always send Origin on this POST; requiring it keeps scripts on other sites from using it.
  if (req.method !== "POST" || !req.headers.get("origin") || !sameOrigin(req)) return json({ error: "Forbidden" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const visitor = context?.ip || req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for") || "";
  const r = await askAssistant(body, visitor);
  if (!r.ok) return json({ error: r.reason }, { status: r.status });
  return json({ reply: r.reply, patch: r.patch, unsupported: r.unsupported, ideas: r.ideas || [], declined: r.declined, second: !!r.second });
};

export const config = { path: "/api/assistant" };
