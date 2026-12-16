# Phone tests: tap, don't click

Dec 16, 2026: the building pin list (one pin per building) passed the phone test, then failed on the live
site. The test used `page.click`, which sends mouse events. A real finger, and `page.tap` in Playwright,
sends touch events, and on touch devices the map's pin layer only keeps pins that are on screen. When a
card grew taller than the map, the map scrolled the pin off screen and the layer removed it with its card.

Rules:
- On phone devices (`hasTouch`), press things with `page.tap`.
- Test map cards on a short phone too (iPhone SE, Galaxy S9+), not only iPhone 13.
- After opening a map card, wait about a second and check it is still open and its pin is on screen.

## Test the way people actually use it (Dec 16, 2026)

Recent searches passed every test and still never appeared on the owner's phone. The test cleared the
search box before tapping it. Real people tap the box with their last search still in it, and after pressing
search the box keeps the keyboard focus, so a second tap is not a new focus. A feature that only works on a
clean screen does not work.

Before calling a feature done:
- Run it as a returning user: do a search first, leave the text in the box, change filters, then use the feature.
- Repeat the exact steps the owner would take on a phone, in order, with taps, without resetting the page between them.
- If a test has to clear or reset something to pass, that is a finding, not a setup step.
