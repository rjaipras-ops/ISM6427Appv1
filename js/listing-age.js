/** When a listing was entered in the MLS (its ID starts with that time, UTC), in ms; 0 when the ID says nothing. */
export function enteredAt(id) {
  const m = /^(20\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)\d{12}$/.exec(id || "");
  return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : 0;
}

// MLS days on market can stay frozen until the next edit. The last MLS modification
// gives a conservative lower bound for older rows. A 24-hour search needs an instant.
export function marketDays(l, now = Date.now()) {
  const days = l.demo?.DaysOnMarket;
  const modified = Date.parse(l.ModificationTimestamp);
  if (!Number.isFinite(modified)) return days;
  return Math.max(days || 0, Math.floor((now - modified) / 86400000));
}
export function listedWithin(l, maximum, now = Date.now()) {
  const days = marketDays(l, now);
  if (maximum !== 1) return days != null && days <= maximum;
  const entered = enteredAt(l.ListingId);
  return entered > 0 && entered <= now && now - entered < 86400000 && !(days > 1);
}
