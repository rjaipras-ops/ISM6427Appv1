# County-link sample check

After a deploy that touches records links: pick 3 current listings per county (2 condos, 1 house)
in Miami-Dade, Broward, Palm Beach, St. Lucie, Martin, Lee, Collier, Monroe and Indian River.
Call `/api/idx/parcel/<key>` on the live site, then open a few of the links and confirm the
county page shows the same parcel and address. Report a before/after table.

Nov 25, 2026 baseline: 26 of 27 matched (was 13); Lee condo 4105 Residence Dr 117 has an MLS
parcel number for unit 717 (MLS data issue, can't be checked automatically in Lee).

# Header check
`scripts/qa/header-check.cjs` (needs the dev server with AUTH_DEV_LOGIN=true): brokerage name not
cut off, language buttons >= 24px, header 56px, in English/Spanish, signed out/in, 390/360/320px.
Run it after any header change.

## Language switch (added Dec 10, 2026)
A tester found EN/ES did nothing on addresses ending in `#/…` (search after visiting a listing, every listing
page): the switch reloaded to the same address, which browsers treat as an in-page jump. Fixed in js/i18n.js.
Before any deploy touching the header, routing or i18n, run `scripts/qa/lang-switch.cjs` (instructions at its
top). Test each case in a fresh browser: a language already remembered from an earlier tap hides the bug.

## Pre-deploy smoke check (added Dec 10, 2026)
`scripts/qa/smoke.cjs`: search, filters, sort, county list, map, saving, listing page (gallery, cost box,
sticky bar, photo viewer), Saved, My reviews, Look up, Spanish, script errors and sideways scroll on two
phone sizes and a computer, plus the server-made pages. Run it with a saved copy of the live
/api/idx/listings (instructions at its top) before every deploy, together with scripts/qa/lang-switch.cjs.
Every line must say "ok". The chat check only runs where the chat button shows (needs the AI key).
