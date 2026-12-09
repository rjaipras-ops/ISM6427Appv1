// Sharing a home, a search or the site. On phones (and any browser with the Web Share API) this opens
// the device's own share sheet: Messages, WhatsApp, email, AirDrop... Elsewhere a small menu offers
// Copy link, Text message, Email and WhatsApp. Nothing is sent to iToured's server.

import { isEs } from "./i18n.js";

export const SHARE_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/** Links for the fallback menu (pure, so it can be tested). */
export function shareTargets({ title, text, url }) {
  const msg = `${text ? `${text} ` : ""}${url}`;
  return {
    sms: `sms:?&body=${encodeURIComponent(msg)}`,
    email: `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(`${text ? `${text}\n\n` : ""}${url}`)}`,
    whatsapp: `https://wa.me/?text=${encodeURIComponent(msg)}`,
  };
}

/** Copies text to the clipboard (with an older-browser fallback). Returns true on success. */
export async function copyText(url) {
  try { await navigator.clipboard.writeText(url); return true; } catch { /* fall through */ }
  try {
    const ta = Object.assign(document.createElement("textarea"), { value: url });
    ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.append(ta); ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch { return false; }
}

/**
 * Shares { title, text, url }. `toast(msg)` shows a short confirmation. Returns "shared", "copied",
 * "menu" (fallback menu opened) or "cancelled".
 */
export async function share({ title, text, url }, toast = () => {}) {
  if (navigator.share && (!navigator.canShare || navigator.canShare({ title, text, url }))) {
    try { await navigator.share({ title, text, url }); return "shared"; }
    catch (e) { if (e?.name === "AbortError") return "cancelled"; /* not allowed here: use the menu */ }
  }
  const dlg = document.getElementById("shareModal");
  if (!dlg?.showModal) { if (await copyText(url)) toast(isEs ? "Enlace copiado" : "Link copied"); return "copied"; }
  const t = shareTargets({ title, text, url });
  dlg.querySelector("[data-share-title]").textContent = title;
  dlg.querySelector("[data-share-url]").value = url;
  dlg.querySelector("[data-share-sms]").href = t.sms;
  dlg.querySelector("[data-share-email]").href = t.email;
  dlg.querySelector("[data-share-whatsapp]").href = t.whatsapp;
  dlg.querySelector("[data-share-copy]").onclick = async () => {
    const ok = await copyText(url);
    toast(ok ? (isEs ? "Enlace copiado" : "Link copied") : (isEs ? "Copie el enlace del cuadro" : "Copy the link from the box"));
    if (ok) dlg.close();
  };
  dlg.showModal();
  return "menu";
}
