// Email alerts: once a day, to people who turned them on, and only when something changed on their saved homes or searches.
// OFF until all three are set in Netlify: RESEND_API_KEY (the email service), ALERTS_FROM (such as "iToured <alerts@itoured.com>",
// on a domain checked with that service) and ALERTS_ADDRESS (the postal address the law asks for in such emails, CAN-SPAM).
// Until then the site offers nothing and the daily run ends at once.
//
// An email holds counts, links and the person's own search names: no addresses, prices or photos from the MLS (whether IDX
// rules allow those in emails is an open question for the owner). What counts as news: js/savednews.js, as on the Saved page.
// alerts/<userId>: { on, lang, seen, sentOn }. Turning it off keeps only { on: false }.
import { getJSON, updateJSON, listKeys, readIndex, flDay } from "./store.mjs";
import { signText, checkText } from "./auth.mjs";
import { getSavedIds, getSavedSearches } from "./saved.mjs";
import { siteUrl, esc } from "./seo.mjs";
import { savedOpenHouses } from "./openhouses.mjs";
import { INDEX_FIELDS, INDEX_FLAGS } from "./index-format.mjs";
import { savedNews, pricesShown, searchOpened } from "../../js/savednews.js";
import { annotateArea, setCities, chipsFor, fromQuery } from "../../js/filters.js";
import { translate } from "../../js/i18n.js";
import { decodeIndex } from "../../js/decode.js";
import "../../js/i18n-es.js";

const env = (k) => (process.env[k] || "").trim();
export const alertsReady = () => Boolean(env("RESEND_API_KEY") && env("ALERTS_FROM") && env("ALERTS_ADDRESS"));
const maxADay = () => Number(process.env.ALERTS_DAILY_LIMIT) || 90; // the service's free plan sends 100 a day
const key = (id) => `alerts/${id}`;

export const alertsOn = async (id) => (await getJSON(key(id)).catch(() => null))?.on === true;
export async function setAlerts(id, on, lang = "en") {
  const d = await updateJSON(key(id), (now) => (on ? { ...(now || {}), on: true, lang: lang === "es" ? "es" : "en", seen: now?.on ? now.seen : null } : { on: false }));
  return d.on;
}

/* ---------------- turning it off from the email, without signing in ---------------- */
export const offLink = async (id, lang) => `${siteUrl()}/api/alerts/off?u=${encodeURIComponent(id)}&k=${await signText(`alerts-off:${id}`)}${lang === "es" ? "&lang=es" : ""}`;
export const offAllowed = (id, k) => /^[\w-]{1,64}$/.test(id || "") && checkText(`alerts-off:${id}`, k);

/* ---------------- the email ---------------- */
const label = (qs, es) => { const f = fromQuery(qs); return chipsFor(f).map((c) => ("q" in c.clear ? f.q : (es && translate(c.label)) || c.label.replace(/^Any – (.+)$/, "up to $1").replace(/^(.+) – Any$/, "$1 or more"))).join(" · "); };
/** { subject, html, text } for one person's news. `drops`: saved homes with a lower price; `searches`: [[query, new homes]]. */
export function writeEmail({ drops, searches, lang, off, address }) {
  const S = lang === "es", base = siteUrl(), es = S ? "&lang=es" : "", n = searches.reduce((a, [, c]) => a + c, 0);
  const homes = (c) => (S ? `${c} ${c === 1 ? "casa nueva" : "casas nuevas"}` : `${c} new ${c === 1 ? "home" : "homes"}`);
  const low = (c) => (S ? `${c} ${c === 1 ? "casa guardada bajó" : "casas guardadas bajaron"} de precio` : `${c} saved ${c === 1 ? "home has" : "homes have"} a lower price`);
  const subject = [drops && low(drops), n && (S ? `${homes(n)} en sus búsquedas` : `${homes(n)} in your searches`)].filter(Boolean).join(S ? " y " : " and ");
  const items = [drops && [low(drops), `${base}/${S ? "?lang=es" : ""}#/saved`],
    ...searches.map(([qs, c]) => [`${label(qs, S)}: ${homes(c)}`, `${base}/?${qs}&sort=newest${es}`])].filter(Boolean);
  const why = S ? "Recibe este correo porque activó las alertas en iToured. Se envía como máximo una vez al día y solo si hay novedades." : "You get this email because you turned on alerts on iToured. It comes at most once a day, and only when something changed.";
  const stop = S ? "Dejar de recibir alertas" : "Turn off alerts", by = `iToured · Rajesh Jaiprashad, LoKation Real Estate · ${address}`;
  const text = `${items.map(([t, u]) => `${t}\n${u}`).join("\n\n")}\n\n${why}\n${stop}: ${off}\n${by}\n`;
  const html = `<!doctype html><html lang="${S ? "es" : "en"}"><body style="margin:0;padding:24px 16px;font:16px/1.5 Arial,sans-serif;color:#1d2a33;background:#fff"><div style="max-width:520px;margin:0 auto">
<p style="font-size:20px;font-weight:bold;color:#0e6b5c;margin:0 0 18px">iToured</p>
${items.map(([t, u]) => `<p style="margin:0 0 14px"><a href="${esc(u)}" style="color:#0b6e63;font-weight:bold">${esc(t)}</a></p>`).join("\n")}
<p style="font-size:13px;color:#5b6b75;border-top:1px solid #e6eaed;padding-top:14px;margin-top:26px">${why}<br><a href="${esc(off)}" style="color:#5b6b75">${stop}</a><br>${esc(by)}</p></div></body></html>`;
  return { subject: subject[0].toUpperCase() + subject.slice(1), html, text };
}
async function send(to, mail, off, once) {
  const res = await fetch("https://api.resend.com/emails", { method: "POST", signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json", "Idempotency-Key": once },
    body: JSON.stringify({ from: env("ALERTS_FROM"), to: [to], ...mail, headers: { "List-Unsubscribe": `<${off}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } }) });
  return res.status; // (never log the address)
}

/* ---------------- the daily run ---------------- */
export async function runAlerts({ budgetMs = 20000, pause = 250 } = {}) {
  const out = { people: 0, sent: 0, failed: 0 };
  if (!alertsReady()) return out;
  const stopAt = Date.now() + budgetMs, day = flDay();
  const people = [];
  let today = 0;
  for (const k of await listKeys("alerts/")) {
    const d = await getJSON(k).catch(() => null);
    if (d?.sentOn === day) today++;
    if (d?.on && d.checkedOn !== day) people.push([k.slice("alerts/".length), d]);
  }
  out.people = people.length;
  if (!people.length) return out;
  // The same homes, with the same fields, as the page searches in (js/decode.js): addresses and places, open houses, clean sizes.
  const [index, openHouses] = [await readIndex(), await savedOpenHouses()], at = INDEX_FIELDS.indexOf("ListingId");
  const listings = decodeIndex({ fields: [...INDEX_FIELDS, "_flags"], flags: INDEX_FLAGS, openHouses, rows: Object.entries(index).map(([k, row]) => (row[at] ? row : row.map((v, i) => (i === at ? k : v)))) });
  if (!listings.length) return out; // the listings can't be read: nothing is known to have changed
  annotateArea(listings);
  setCities(listings);
  const byId = new Map(listings.map((l) => [l.ListingId, l]));
  people.sort((a, b) => String(a[1].sentOn || "").localeCompare(String(b[1].sentOn || ""))); // whoever waited longest first
  for (const [id, d] of people) {
    if (Date.now() > stopAt || today + out.sent >= maxADay()) break;
    const [saved, searches, user] = await Promise.all([getSavedIds(id), getSavedSearches(id), getJSON(`users/${id}`).catch(() => null)]);
    const r = savedNews(d.seen || {}, { saved, searches, byId, listings, day });
    let seen = r.seen, sentOn = d.sentOn || null;
    if (r.fresh && user?.email) {
      const drops = saved.filter((x) => { const s = r.seen.homes[x], l = byId.get(x); return s && l && l.ListPrice < s[2]; }).length;
      const off = await offLink(id, d.lang);
      const status = await send(user.email, writeEmail({ drops, searches: [...r.searches], lang: d.lang, off, address: env("ALERTS_ADDRESS") }), off, `alerts/${id}/${day}`).catch(() => 0);
      if (!((status >= 200 && status < 300) || status === 409)) { // (409: today's was sent already)
        out.failed++;
        if (status === 429 || status === 401 || status === 403) break; // over the limit, or the key is wrong: the rest would fail too
        continue; // not marked: the news is still news at the next run
      }
      out.sent++; sentOn = day;
      seen = pricesShown(seen, byId);
      for (const qs of r.searches.keys()) seen = searchOpened(seen, qs, listings);
      await new Promise((ok) => setTimeout(ok, pause)); // the service takes a few a second
    }
    await updateJSON(key(id), (now) => (now?.on ? { ...now, seen, sentOn, checkedOn: day } : now || { on: false }));
  }
  return out;
}
