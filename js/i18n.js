// Spanish version of the site. English is the default; the choice is remembered on this device and
// can be set by link (?lang=es / ?lang=en).
//
// How it works: text the site writes itself (buttons, labels, headings, help) is translated as it
// appears on the page, by exact phrase (ES) or by pattern (PATTERNS, for text with numbers or names; both in js/i18n-es.js).
// Listing content from the MLS (descriptions, office names, addresses) and reviews written by users
// are not translated: they're shown exactly as provided (elements marked translate="no" are skipped,
// and only whole phrases in the dictionary are ever replaced).
// Admin pages stay in English.

const KEY = "itoured.lang";

function pickLang() {
  try {
    const q = new URLSearchParams(location.search).get("lang");
    if (q === "es" || q === "en") { localStorage.setItem(KEY, q); return q; }
    return localStorage.getItem(KEY) === "es" ? "es" : "en";
  } catch { return "en"; }
}
export const LANG = pickLang();
export const isEs = LANG === "es";
export const LOCALE = isEs ? "es-US" : "en-US";

export function setLang(lang) {
  try { localStorage.setItem(KEY, lang); } catch { /* private mode */ }
  const u = new URL(location.href);
  u.searchParams.delete("lang");
  // Going to the same address only jumps within the page when it ends in #/… (search, listings),
  // so reload in that case; otherwise drop ?lang= from the address as we reload.
  if (u.href === location.href) location.reload();
  else location.replace(u.toString());
}

// The dictionary (ES, by exact phrase) and PATTERNS (text with numbers or names) are in js/i18n-es.js, which only visitors
// reading in Spanish download: index.html loads it before the app. If it doesn't arrive, the site shows in English.
let ES = {}, PATTERNS = [];
export function useDictionary(phrases, patterns) { ES = phrases; PATTERNS = patterns; }

/** Spanish for a piece of text the site wrote itself, or null if there's none. */
export function translate(text) {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return null;
  if (ES[t] != null) return ES[t];
  for (const [re, rep] of PATTERNS) if (re.test(t)) return t.replace(re, rep);
  return null;
}

/** Translates the text and labels under `root` (in place), skipping translate="no" content. */
export function translateTree(root) {
  if (!isEs || !root) return;
  const skip = (el) => el && el.closest && el.closest('[translate="no"], script, style, .admin-wrap, #view-admin');
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
  for (const n of nodes) {
    if (skip(n.parentElement) || n.parentElement?.closest("textarea")) continue; // (what someone typed; its placeholder is ours)
    const es = translate(n.nodeValue);
    // Only when it changes: words spelled the same in both languages ("No", "HOA") would loop.
    if (es != null && es !== n.nodeValue.trim()) n.nodeValue = n.nodeValue.replace(/\S[\s\S]*\S|\S/, es);
  }
  const els = root.querySelectorAll ? [root, ...root.querySelectorAll("[placeholder],[aria-label],[title],option")] : [];
  for (const el of els) {
    if (!el.getAttribute || skip(el)) continue;
    for (const a of ["placeholder", "aria-label", "title"]) {
      const v = el.getAttribute(a);
      const es = v && translate(v);
      if (es != null && es !== v) el.setAttribute(a, es);
    }
  }
}

/** Translates the page now and everything the app adds later. */
export function startTranslating() {
  if (!isEs) return;
  document.documentElement.lang = "es";
  // The visitor chose Spanish: stop Chrome offering to translate the page back to English.
  document.documentElement.classList.add("notranslate");
  if (!document.querySelector('meta[name="google"]')) document.head.insertAdjacentHTML("beforeend", '<meta name="google" content="notranslate">');
  translateTree(document.body);
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === "characterData") { translateTree(m.target.parentElement || m.target); continue; }
      for (const n of m.addedNodes) {
        if (n.nodeType === 1) translateTree(n);
        else if (n.nodeType === 3 && n.parentElement) translateTree(n.parentElement);
      }
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
