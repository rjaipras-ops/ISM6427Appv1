// Language switch check (EN <-> ES), run before deploys that touch the header, routing or i18n:
//   AUTH_DEV_LOGIN=true npm run dev   then   node scripts/qa/lang-switch.cjs http://localhost:8888/ "Galaxy S9+,iPhone 13,Desktop Chrome"
// Each case starts in a fresh browser, so a remembered language cannot hide a failure. Every line must say "ok".
const { chromium, devices } = require("playwright");
const base = process.argv[2] || "http://localhost:8888/";
(async () => {
  const b = await chromium.launch();
  const out = [];
  for (const dev of (process.argv[3] || "Galaxy S9+").split(",")) {
    for (const signedIn of [false, true]) {
      for (const route of ["", "#/", "#/saved", "home", "?lang=en#/"]) {
        const ctx = await b.newContext({ ...devices[dev] });
        const p = await ctx.newPage();
        await p.goto(base, { waitUntil: "load" });
        if (signedIn) await p.evaluate(async () => fetch("/api/auth/dev", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Dan T.", email: "dantest@example.com" }) }));
        if (route === "home") { await p.waitForTimeout(800); const id = await p.locator(".card").first().getAttribute("data-id"); await p.goto(base + "#/home/" + id); }
        else await p.goto(base + route);
        await p.reload({ waitUntil: "load" }); await p.waitForTimeout(600);
        const r = [];
        for (const to of ["es", "en"]) {
          try { await p.locator(`[data-lang-set="${to}"]`).click({ timeout: 3000 }); await p.waitForLoadState("load"); await p.waitForTimeout(600); r.push(await p.evaluate(() => document.documentElement.lang)); }
          catch (e) { r.push("FAIL"); }
        }
        out.push(`${r[0] === "es" && r[1] === "en" ? "ok  " : "BAD "} ${dev.padEnd(14)} ${signedIn ? "signed in " : "signed out"} ${(route || "/").padEnd(14)} -> ${r.join(" then ")}`);
        await ctx.close();
      }
    }
  }
  console.log(out.join("\n"));
  await b.close();
})();
