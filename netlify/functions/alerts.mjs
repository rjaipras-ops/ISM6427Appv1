// GET  /api/alerts           — { on } for the signed-in person
// POST /api/alerts { on, lang } — turns the daily email on or off (lib/alerts.mjs; 404 until the email service is set up)
// GET  /api/alerts/off?u&k   — the link in each email: a page with one button (mail scanners open links, so opening changes nothing)
// POST /api/alerts/off?u&k   — turns it off; also what mail apps' own "Unsubscribe" button sends
import { sessionUser, sameOrigin, json } from "../lib/auth.mjs";
import { alertsReady, alertsOn, setAlerts, offAllowed } from "../lib/alerts.mjs";
import { contentPage } from "../lib/seo.mjs";
import { PAGE_HEADERS } from "../lib/page-headers.mjs";

export default async (req) => {
  const u = new URL(req.url);
  if (u.pathname.endsWith("/off")) return off(req, u);
  if (!alertsReady()) return json({ error: "Email alerts aren't available." }, { status: 404 });
  const user = await sessionUser(req);
  if (!user) return json({ error: "Sign in first." }, { status: 401 });
  if (req.method === "GET") return json({ on: await alertsOn(user.id) });
  if (req.method !== "POST") return json({ error: "Use GET or POST" }, { status: 405 });
  if (!sameOrigin(req)) return json({ error: "Forbidden" }, { status: 403 });
  const b = await req.json().catch(() => null);
  if (typeof b?.on !== "boolean") return json({ error: "Bad request" }, { status: 400 });
  return json({ on: await setAlerts(user.id, b.on, b.lang) });
};

async function off(req, u) {
  const id = u.searchParams.get("u"), es = u.searchParams.get("lang") === "es", ok = await offAllowed(id, u.searchParams.get("k"));
  const done = ok && req.method === "POST";
  if (done) await setAlerts(id, false);
  const h1 = done ? (es ? "Alertas desactivadas" : "Alerts are off") : es ? "Desactivar las alertas" : "Turn off alerts";
  const body = done ? `<p class="lede">${es ? "Ya no recibirá correos de alertas de iToured. Puede activarlas de nuevo en Guardadas." : "You won't get alert emails from iToured any more. You can turn them on again on the Saved page."}</p>`
    : ok ? `<form method="post"><p class="lede">${es ? "¿Dejar de recibir correos sobre sus casas y búsquedas guardadas?" : "Stop emails about your saved homes and searches?"}</p><p class="cta"><button class="cta-btn" style="border:0;font:inherit;font-weight:600">${es ? "Sí, desactivarlas" : "Yes, turn them off"}</button></p></form>`
      : `<p class="lede">${es ? "Este enlace no es válido. Puede desactivar las alertas en Guardadas, en iToured." : "This link isn't valid. You can turn alerts off on the Saved page on iToured."}</p>`;
  return new Response(contentPage({ lang: es ? "es" : "en", path: "/api/alerts/off", title: `${h1} | iToured`, desc: h1, h1, body, ld: [], mls: false, noindex: true }),
    { status: ok ? 200 : 400, headers: { ...PAGE_HEADERS, "Cache-Control": "no-store" } });
}

export const config = { path: ["/api/alerts", "/api/alerts/off"] };
