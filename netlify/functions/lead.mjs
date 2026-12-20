// POST /api/lead — backup path for tour and contact requests. The form normally goes to Netlify Forms (which
// emails the owner and then calls submission-created.mjs). If that post fails, the page sends the same fields
// here, and the request is stored for the owner's Admin > Leads tab, so no request is lost. Private, owner only;
// logs never include the person's details. No IP address is stored (only hashed for the daily limit).
import { createHash, randomUUID } from "node:crypto";
import { leadFromSubmission, listingSnapshot, saveLead } from "../lib/leads.mjs";
import { getListingDetail } from "../lib/detail.mjs";
import { getJSON, setJSON } from "../lib/store.mjs";
import { sameOrigin, json } from "../lib/auth.mjs";

const AUTOMATED = /bot|crawl|spider|slurp|headless|lighthouse|curl|wget|python|scrap|itoured-site-check/i;
const DAILY_LIMIT = 300, PER_VISITOR = 8;
const day = () => new Date().toISOString().slice(0, 10);

async function underLimit(visitor) {
  const key = `leads/usage-${day()}`;
  const u = (await getJSON(key).catch(() => null)) || { total: 0, by: {} };
  const id = createHash("sha256").update(String(visitor || "unknown")).digest("hex").slice(0, 12);
  if (u.total >= DAILY_LIMIT || (u.by[id] || 0) >= PER_VISITOR) return false;
  u.total += 1; u.by[id] = (u.by[id] || 0) + 1;
  await setJSON(key, u).catch(() => {});
  return true;
}

export default async (req, context) => {
  if (req.method !== "POST" || !req.headers.get("origin") || !sameOrigin(req)) return json({ error: "Forbidden" }, { status: 403 });
  if (AUTOMATED.test(req.headers.get("user-agent") || "")) return json({ ok: true });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || JSON.stringify(body).length > 12000) return json({ error: "bad" }, { status: 400 });
  if (body.company) return json({ ok: true }); // honeypot: dropped quietly
  const lead = leadFromSubmission({ payload: { form_name: "contact", id: randomUUID(), created_at: new Date().toISOString(), data: body } });
  if (!lead) return json({ error: "missing" }, { status: 400 });
  if (!(await underLimit(context?.ip || req.headers.get("x-nf-client-connection-ip") || ""))) return json({ error: "limit" }, { status: 429 });
  lead.via = "backup"; // Netlify Forms didn't take it, so there was no email
  let listing = null;
  if (lead.listingKey) listing = listingSnapshot((await getListingDetail(lead.listingKey).catch(() => null))?.listing);
  try {
    await saveLead(lead, listing);
  } catch (e) {
    console.warn("[leads] backup couldn't store a request:", e.message);
    return json({ error: "error" }, { status: 500 });
  }
  console.log("[leads] stored a request through the backup path", listing ? "for a listing" : "(general)");
  return json({ ok: true });
};

export const config = { path: "/api/lead" };
