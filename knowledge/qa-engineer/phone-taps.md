# Phone tests: tap, don't click

Dec 16, 2026: the building pin list (one pin per building) passed the phone test, then failed on the live
site. The test used `page.click`, which sends mouse events. A real finger, and `page.tap` in Playwright,
sends touch events, and on touch devices the map's pin layer only keeps pins that are on screen. When a
card grew taller than the map, the map scrolled the pin off screen and the layer removed it with its card.

Rules:
- On phone devices (`hasTouch`), press things with `page.tap`.
- Test map cards on a short phone too (iPhone SE, Galaxy S9+), not only iPhone 13.
- After opening a map card, wait about a second and check it is still open and its pin is on screen.
