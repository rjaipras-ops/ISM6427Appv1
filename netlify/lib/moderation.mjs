// Review moderation: automatic screening, site settings, and who counts as an admin.
//
// Screening holds a review for approval (it is never silently rejected) when it contains:
//  - contact details or links (phone numbers, emails, URLs, social handles)
//  - profanity
//  - wording that can raise fair-housing concerns: comments about who lives in an area or
//    who the home suits (race, religion, national origin, familial status, disability…), or how safe an area is
// The site owner then approves, edits out, or hides it from the admin page.

import { getJSON, updateJSON } from "./store.mjs";
import { aboutPeople } from "../../js/noteideas.js";

const SETTINGS_KEY = "reviews/settings";
const DEFAULT_SETTINGS = { approveAll: false, reviewsDisabled: [], reportThreshold: 3 };

export async function getSettings() {
  return { ...DEFAULT_SETTINGS, ...((await getJSON(SETTINGS_KEY)) || {}) };
}
export async function saveSettings(patch) {
  return updateJSON(SETTINGS_KEY, (now) => cleanSettings({ ...DEFAULT_SETTINGS, ...(now || {}), ...patch }));
}
function cleanSettings(s) {
  s.reviewsDisabled = [...new Set((s.reviewsDisabled || []).map((x) => String(x).trim()).filter(Boolean))].slice(0, 2000);
  s.approveAll = !!s.approveAll;
  s.reportThreshold = Math.min(10, Math.max(1, Number(s.reportThreshold) || 3));
  return s;
}

/** Admins are the Google accounts listed in ADMIN_EMAILS (comma-separated, set in Netlify). */
export function isAdmin(user) {
  if (!user?.email) return false;
  const list = (process.env.ADMIN_EMAILS || "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
  return list.includes(String(user.email).toLowerCase());
}

const PROFANITY = /\b(f+u+c+k+\w*|sh[i1]t+\w*|bitch\w*|bastard|asshole|dick(?:head)?|cunt|motherf\w*|whore|slut|retard\w*)\b/i;
const PROFANITY_ES = /(?<![\p{L}])(?:mierdas?|put[oa]s?|hij[oa]s? de puta|hijueputas?|pendej[oa]s?|cabr[oó]n(?:es|as?)?|chinga\p{L}*|carajo|verga|maric[oó]n(?:es)?|coño|culer[oa]s?)(?![\p{L}])/iu;
const CONTACT = [
  [/\b(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/, "a phone number"],
  [/[\w.+-]+@[\w-]+\.[\w.-]+/, "an email address"],
  [/\b(?:https?:\/\/|www\.)\S+|\b\w+\.(?:com|net|org|io|co)\b/i, "a link"],
  [/(^|\s)@\w{3,}/, "a social media handle"],
];
// Fair-housing: describing people (who lives there / who should live there), not the property.
const FAIR_HOUSING = [
  /\b(white|black|hispanic|latino|latina|asian|african[- ]american|caucasian|mexican|haitian|cuban|jewish|muslim|christian|catholic|hindu|arab|immigrants?|foreigners?)\s+(neighbo(u)?rs?|neighbo(u)?rhood|area|families|people|community|residents|tenants|owners)\b/i,
  /\b(neighbo(u)?rhood|area|community|building|street)\s+(is|was|seems|feels)\s+(mostly|all|very|too)\s+(white|black|hispanic|latino|asian|jewish|muslim|christian|ethnic|foreign)\b/i,
  /\b(ghetto|hood|bad element|those people|undesirables?|sketchy people|section ?8|section eight)\b/i,
  /\b(no|not for|not good for|bad for|avoid if you have)\s+(kids|children|families|families with children)\b/i,
  /\b(perfect|ideal|great)\s+for\s+(a\s+)?(young\s+)?(christian|jewish|muslim|white|black|hispanic|single (man|woman)|couple without kids)\b/i,
  /\b(perfect|ideal|great|good|excellent)\s+for\s+(kids|children|(young\s+|growing\s+)?families)\b/i,
  /\b(?:mostly|mainly|all|everyone(?:\s+(?:here|there))?\s+is|la\s+mayor[ií]a\s+(?:son|es|de)|casi\s+todos\s+(?:son|de)|todos\s+(?:son|de))\s+(?:(?:cuban|haitian|mexican|colombian|venezuelan|brazilian|puerto\s+rican|dominican|jamaican|indian|chinese|russian|canadian|foreign)s?|cuban[oa]s?|haitian[oa]s?|mexican[oa]s?|colombian[oa]s?|venezolan[oa]s?|brasile[nñ][oa]s?|puertorrique[nñ][oa]s?|dominican[oa]s?|jamaiquin[oa]s?|rus[oa]s?|chin[oa]s?|extranjer[oa]s?|negr[oa]s|blanc[oa]s|latin[oa]s|hispan[oa]s|jud[ií][oa]s)\b/i,
  /\b(handicap(ped)?|wheelchair[- ]bound|crippled?|disabled people)\b/i,
];

// The same rule as for tour notes and searches, in English and Spanish (js/nlsearch.js BLOCKED): who lives there, or how safe
// it feels. "The stairs are unsafe" is about the home, and "next to a church" is only where it is.
const LANDMARK = /\b(?:church(?:es)?|synagogues?|mosques?|temples?|iglesias?|sinagogas?|mezquitas?|templos?)\b/gi;
const peopleOrSafety = (text) => text.split(/[\n.!?;]+/).some((s) => aboutPeople(s.replace(LANDMARK, " ")));

/** Returns a list of reasons a review should be held for approval (empty = fine to publish). */
export function screen(fields) {
  const text = Object.values(fields).filter(Boolean).join("\n");
  const reasons = [];
  for (const [re, what] of CONTACT) if (re.test(text)) reasons.push(`Contains ${what}`);
  if (PROFANITY.test(text) || PROFANITY_ES.test(text)) reasons.push("Contains profanity");
  if (FAIR_HOUSING.some((re) => re.test(text)) || peopleOrSafety(text)) reasons.push("Possible fair-housing concern (describes people or safety rather than the property)");
  return reasons;
}
