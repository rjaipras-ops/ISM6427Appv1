// Both the daily date filter and the county history panel use the newest priced
// sale, even when a still older sale was arm's length. Skip transfers of title.
export function latestSale(sales) {
  let best = null;
  for (const s of sales || []) {
    if (s.marketSale && /^\d{4}-(0[1-9]|1[0-2])(?:-\d\d)?$/.test(s.date) && (!best || s.date > best.date)) best = s;
  }
  return best;
}

export function stateSales(listing) {
  const data = listing.Parcel?.StateSales;
  if (listing.AddressHidden || listing.History || !data || data.county !== listing.County) return [];
  return data.history.map(([date, price]) => ({ date, price }));
}
