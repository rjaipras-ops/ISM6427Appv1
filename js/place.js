// About 460 listings come from the MLS with no city (mostly homes outside city limits). Their address says the county
// instead ("12 Main Street, Lee County, FL 33993") rather than leaving a gap ("12 Main Street, , FL"). The city is never
// guessed from the ZIP code. Used by the page and the server.
export const hasCity = (l) => !!l.City && !/^(unincorporated|other|none|unknown)\b/i.test(l.City);
/** The listing's city, else "Lee County", else "". */
export const placeOf = (l) => (hasCity(l) ? l.City : l.County && !/^(other|none|unknown)\b/i.test(l.County) ? `${l.County} County` : "");
/** "12 Main Street, Davie, FL 33325"; without the street when the seller withheld it (or `street: false`). */
export function addressOf(l, { street = !l.AddressHidden, state = "FL", zip = true } = {}) {
  return [street && l.StreetAddress, placeOf(l), `${state}${zip && l.PostalCode ? ` ${l.PostalCode}` : ""}`].filter(Boolean).join(", ");
}
