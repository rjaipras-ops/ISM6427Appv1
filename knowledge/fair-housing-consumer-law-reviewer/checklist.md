# Checklist

## Fair housing
- No search, filter, ranking, wording or AI answer about who lives in an area or how safe it is
  (race, color, religion, national origin, sex, disability, familial status, age of neighbors,
  crime, "safe", "good neighborhood").
- AI search marks such requests "declined" and still applies the rest; keep it that way.
- Review screening holds common fair-housing wording for the owner's check.
- No crime or demographic overlays next to listings.

## Contact consent (calls, texts, email)
- Checkbox, unchecked by default, separate from other terms.
- Names who may contact the person (LoKation Real Estate, or a licensed agent it refers them to).
- "Consent isn't required to buy anything", message and data rates, "reply STOP".
- The exact text shown is recorded with each request (consent_text, consent_version, language).
- Spanish consent must say the same thing; changes in either language need review in both.
- Referral networks that contact the person themselves (for example Agent Pronto) need consent
  that covers them. Owner decision pending: name the service in the checkbox, or name it in the
  privacy policy only.

## Disclosures
- Referral fee: "If you're referred to another agent, LoKation may receive a referral fee. It
  doesn't change what you pay."
- Florida real estate advertising: the brokerage name appears in ads and on the site.
- Privacy policy lists what is shared with referral agents and networks.

Open items go to `open-questions.md`.

## Reviews (Dec 17, 2026, reviewer levels and badges)
- No incentive tied to sentiment (16 CFR 465.3): points and levels never look at star ratings or tone.
- Language and other proxy fields never go in public data (the review's language reaches only its author).
- Level names don't suggest an industry connection or a real estate title (no "Insider", no "Expert", 465.4).

## Visit steps (Dec 20, 2026)
- Only names from js/visits.js; never language, ZIP, area, price, listing or typed text.
- Never used to change what a visitor sees.
- Any new step or signal must be added to the privacy page's "Visit steps" bullet.
- Browsers sending Global Privacy Control aren't counted. Counting EU visitors would need an ePrivacy look.

## Ad measurement tags (Dec 22, 2026)
- Tags get an action's name only (js/adevents.js): never the listing, area, price, search, name, email, phone or message.
- No personalized ads, customer lists, lookalikes or retargeting (housing ads; Google and Reddit both restrict them).
- Google's tag loads on every page (owner's decision, Dec 22), never with Global Privacy Control, the privacy page's opt-out or a
  European time zone. It must not see a home's address: page title and address are hidden from it (js/adtags.js). Reddit's pixel
  only after a Reddit ad click. New tags or events go in the
  privacy page's "Ad measurement" bullet first.
