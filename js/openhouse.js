// Open houses from the MLS feed's OpenHouse list. The server keeps { ListingId: [[start, end], ...] } in minutes since
// 1970 (netlify/lib/openhouses.mjs) and sends it with the listings file; js/decode.js turns it into
// listing.demo.OpenHouse = { tz, slots: [{ s, e }] } (milliseconds), or null. Ended ones are never shown.
const CENTRAL = new Set(["Escambia", "Santa Rosa", "Okaloosa", "Walton", "Holmes", "Washington", "Bay", "Jackson", "Calhoun"]);
/** The time zone a Florida county keeps (the western Panhandle is an hour behind). */
export const countyTz = (county) => (CENTRAL.has(String(county || "").trim()) ? "America/Chicago" : "America/New_York");

const WEEK = 7 * 864e5;
export function openHouseFrom(raw, county, now = Date.now()) {
  const slots = (raw || []).map(([s, e]) => ({ s: s * 6e4, e: e * 6e4 })).filter((x) => x.e > now);
  return slots.length ? { tz: countyTz(county), slots } : null;
}
export const upcoming = (oh, now = Date.now()) => (oh?.slots || []).filter((x) => x.e > now);
/** The next one that starts within 7 days (or is on now), or null: the "Open house this week" filter and the badge. */
export const openThisWeek = (oh, now = Date.now()) => upcoming(oh, now).find((x) => x.s < now + WEEK) || null;

/** "1–4pm", "11am–1:30pm" */
export function slotTime({ s, e }, tz) {
  const part = (t) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(t).map((x) => [x.type, x.value]));
    return [p.hour + (p.minute === "00" ? "" : `:${p.minute}`), p.dayPeriod.toLowerCase()];
  };
  const [a, ap] = part(s), [b, bp] = part(e);
  return `${a}${ap === bp ? "" : ap}–${b}${bp}`;
}
/** "Sat, Dec 26" (long) or "Sat" / "today" (short), in the home's own time zone. */
export function slotDay({ s }, tz, locale = "en-US", { short = false, now = Date.now() } = {}) {
  const day = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(t);
  if (short && day(s) === day(now)) return "today";
  return new Intl.DateTimeFormat(locale, short ? { timeZone: tz, weekday: "short" } : { timeZone: tz, weekday: "short", month: "short", day: "numeric" }).format(s);
}
