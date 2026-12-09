import { test } from "node:test";
import assert from "node:assert/strict";

// js/share.js imports the i18n module, which reads localStorage/location at load: give it a minimal page.
globalThis.location = new URL("https://itoured.com/");
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
const { shareTargets } = await import("../js/share.js");

test("fallback share links carry the message and the link, safely encoded", () => {
  const t = shareTargets({ title: "$275,000 · 8236 Summerbreeze Ln, Boca Raton", text: "Take a look at this home on iToured:", url: "https://itoured.com/homes/123-8236-summerbreeze?x=1&y=2" });
  assert.match(t.sms, /^sms:\?&body=Take%20a%20look/);
  assert.match(t.sms, /https%3A%2F%2Fitoured\.com%2Fhomes%2F123-8236-summerbreeze%3Fx%3D1%26y%3D2$/);
  assert.match(t.email, /^mailto:\?subject=%24275%2C000%20%C2%B7%208236/);
  assert.match(t.whatsapp, /^https:\/\/wa\.me\/\?text=Take%20a%20look/);
});
