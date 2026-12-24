// Pre-deploy smoke check: the main pages and flows on two phone sizes and a computer.
//   npm run dev   (in another terminal)   then
//   node scripts/qa/smoke.cjs http://localhost:8888/ [listings.json]
// The optional listings file (a saved copy of /api/idx/listings from the live site) makes the
// check run on real listings; listing details are then read from the live site.
// Prints one line per check; every line must start with "ok". Run before every deploy.
const { chromium, devices } = require("playwright");
const fs = require("fs");
const base = (process.argv[2] || "http://localhost:8888/").replace(/\/?$/, "/");
const indexFile = process.argv[3];
const LIVE = "https://itoured.com";
const IGNORE = /Failed to load resource|ERR_TUNNEL|ERR_PROXY|net::ERR|gis is not defined|google|gstatic/i;
const results = [];
// SMOKE_QUIET=1 (the daily GitHub run, whose log is public): check names and ok/BAD only, never the details
// (prices, links or error text from the page).
const QUIET = !!process.env.SMOKE_QUIET;
const check = (name, ok, extra = "") => results.push(`${ok ? "ok  " : "BAD "} ${name}${extra && !QUIET ? " — " + extra : ""}`);

async function newPage(b, dev) {
  const opts = dev === "desktop" ? { viewport: { width: 1360, height: 860 } } : { ...devices[dev] };
  // Marked as automated, so the site's visitor stats and error log leave this check out.
  if (opts.userAgent) opts.userAgent += " HeadlessChrome iToured-site-check";
  const ctx = await b.newContext(opts);
  if (indexFile) {
    await ctx.route("**/api/idx/listings*", (r) => r.fulfill({ body: fs.readFileSync(indexFile), contentType: "application/json" }));
    for (const pat of ["**/api/idx/listing/**", "**/api/idx/parcel/**"]) {
      await ctx.route(pat, async (r) => { const u = new URL(r.request().url()); try { r.fulfill({ response: await r.fetch({ url: LIVE + u.pathname }) }); } catch { r.abort(); } });
    }
  }
  const p = await ctx.newPage();
  p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  p.on("console", (m) => { if (m.type() === "error" && !IGNORE.test(m.text())) p.errs.push(m.text()); });
  return { ctx, p };
}
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const errs = (p) => { const e = p.errs.splice(0); return e.length ? e.slice(0, 2).join(" | ").slice(0, 200) : ""; };

(async () => {
  const b = await chromium.launch();
  let seoHome = "";
  // SMOKE_DEVICES="desktop" checks one screen only (several can then run side by side)
  for (const dev of (process.env.SMOKE_DEVICES || "Galaxy S9+,iPhone 13,desktop").split(",")) {
    const phone = dev !== "desktop";
    const { ctx, p } = await newPage(b, dev);
    const T = (s) => `[${dev}] ${s}`;
    try {
      // Search page
      await p.goto(base, { waitUntil: "load" }); await p.waitForTimeout(3000);
      // The first homes show from a small starter file; wait until every home has loaded
      await p.waitForFunction(() => !/Loading/.test(document.querySelector("#resultCount")?.textContent || "Loading"), null, { timeout: 30000 }).catch(() => {});
      const count = await p.locator("#resultCount").textContent();
      check(T("search page loads listings"), /\d[\d,]* homes?/.test(count) && (await p.locator(".card").count()) > 0, count);
      check(T("search page: no sideways scroll"), (await overflow(p)) <= 1, `overflow ${await overflow(p)}px`);
      // Typing slowly (a pause after each key lets the search run) must keep every space: "4174 Inverrary Dr"
      if (phone) await p.tap("#q"); else await p.click("#q");
      await p.locator("#q").pressSequentially("100 E Main St", { delay: 350 });
      const typed = await p.inputValue("#q");
      check(T("search box keeps spaces while typing"), typed === "100 E Main St", `"${typed}"`);
      // "homes for sale in <city>" is that city, not a street with those words (found nothing until Dec 23, 2026)
      await p.fill("#q", "homes for sale in Boca Raton"); await p.press("#q", "Enter"); await p.waitForTimeout(1500);
      const inCity = await p.locator("#resultCount").textContent();
      check(T("homes for sale in a city"), Number(inCity.replace(/[^\d]/g, "")) > 100 && (await p.inputValue("#q")) === "Boca Raton", inCity);
      await p.fill("#q", ""); await p.locator("#q").dispatchEvent("input"); await p.keyboard.press("Escape"); await p.waitForTimeout(600);
      // Beds filter
      if (phone) { await p.click("#moreBtn"); await p.waitForTimeout(400); await p.locator('#drawer [data-seg="bedsMin"] button[data-v="2"]').click(); await p.locator("#drawer .drawer-foot .btn").first().click(); }
      else { await p.click('[data-dd="beds"] > .pill'); await p.locator('[data-dd="beds"] [data-seg="bedsMin"] button[data-v="2"]').click(); await p.keyboard.press("Escape"); await p.mouse.click(5, 300); }
      await p.waitForTimeout(600);
      const chips = await p.locator("#chips .chip").allTextContents();
      check(T("beds filter adds a chip and filters"), chips.some((c) => /2\+ beds/.test(c)) && (await p.locator("#resultCount").textContent()) !== count, chips.join(", "));
      // Sort by price
      await p.selectOption("#sort", "priceAsc"); await p.waitForTimeout(500);
      const prices = await p.$$eval(".card .price", (els) => els.slice(0, 5).map((e) => Number(e.childNodes[0].textContent.replace(/[^\d]/g, ""))));
      check(T("sort by price, low to high"), prices.length > 1 && prices.every((v, i) => !i || v >= prices[i - 1]), prices.join(", "));
      await p.goto(base, { waitUntil: "load" }); await p.waitForTimeout(2500);
      // County dropdown (desktop) / Filters panel (phones): collapsed with a Show all button
      if (!phone) { await p.click('[data-dd="county"] > .pill'); await p.waitForTimeout(300); }
      else { await p.click("#moreBtn"); await p.waitForTimeout(300); }
      const tog = p.locator(phone ? "#drawer .county-toggle" : '[data-dd="county"] .county-toggle');
      const before = await p.locator(phone ? "#drawer .county-list label:visible" : '[data-dd="county"] .county-list label:visible').count();
      await tog.click(); await p.waitForTimeout(200);
      const after = await p.locator(phone ? "#drawer .county-list label:visible" : '[data-dd="county"] .county-list label:visible').count();
      check(T("county list collapses and expands"), before > 0 && after > before, `${before} → ${after}`);
      await tog.click();
      if (phone) await p.locator("#drawer .drawer-head .iconbtn").click(); else await p.keyboard.press("Escape");
      await p.waitForTimeout(300);
      // Phone map toggle
      if (phone) {
        await p.click("#mobileMapBtn"); await p.waitForTimeout(800);
        const mapOn = await p.locator("#map").isVisible();
        await p.click("#mobileMapBtn"); await p.waitForTimeout(500);
        check(T("map opens and closes"), mapOn && (await p.locator(".card").first().isVisible()));
      }
      // Save a home → badge, Saved page
      await p.locator(".card .save-btn").first().click(); await p.waitForTimeout(400);
      const badge = await p.locator(phone ? ".tabbar .saved-badge" : ".mainnav .saved-badge").textContent().catch(() => "");
      check(T("saving a home shows the Saved badge"), badge.trim() === "1", `badge "${badge}"`);
      // Listing page
      const id = await p.locator(".card").first().getAttribute("data-id");
      seoHome = id;
      await p.goto(base + "#/home/" + id); await p.waitForTimeout(3000);
      check(T("listing page: gallery, cost box, cash to close"), (await p.locator(".carousel-open, .gal-label").count()) > 0 && /Down payment/.test(await p.locator("#calc").innerText().catch(() => "")));
      // The full details (description, all photos) come in a second request; the page says so when they fail.
      await p.waitForFunction(() => { const t = document.querySelector("#remarks")?.textContent || ""; return t && !/^Loading/.test(t); }, null, { timeout: 12000 }).catch(() => {});
      const about = await p.locator("#remarks").textContent().catch(() => "");
      check(T("listing page: description loads"), about.trim().length > 0 && !/^Loading|temporarily unavailable/.test(about), `"${about.slice(0, 60)}"`);
      check(T("listing page: no sideways scroll"), (await overflow(p)) <= 1, `overflow ${await overflow(p)}px`);
      await p.evaluate(() => window.scrollTo(0, 900)); await p.waitForTimeout(300);
      const stick = await p.evaluate(() => { const c = document.querySelector("#view-detail .crumbs")?.getBoundingClientRect(); const t = document.querySelector(".topbar").getBoundingClientRect(); return c && Math.abs(c.top - t.bottom) <= 2; });
      check(T("listing page: Back/Share/Save bar stays at the top"), !!stick);
      if (phone) check(T("listing page: Request a tour bar"), await p.locator("#tourBar").isVisible());
      await p.evaluate(() => window.scrollTo(0, 0));
      if (await p.locator(".carousel-open").count()) {
        await p.locator(".carousel-open").first().click(); await p.waitForTimeout(500);
        const open = await p.locator("#photoModal").evaluate((d) => d.open);
        await p.keyboard.press("Escape"); await p.waitForTimeout(300);
        check(T("photo viewer opens and closes"), open && !(await p.locator("#photoModal").evaluate((d) => d.open)));
      }
      // The quick review form opens and says what's missing before asking anyone to sign in (nothing is posted).
      if (await p.locator("#writeReview").count() && await p.evaluate(() => !!document.querySelector("#reviewForm"))) {
        await p.locator("#writeReview").click(); await p.waitForTimeout(400);
        if (await p.locator("#reviewForm .tag-pick").count()) { // (skipped until the live site has it)
          await p.locator("#reviewForm [name=title]").fill("Smoke test, not posted"); await p.locator("#reviewForm [name=certified]").check(); await p.locator("#reviewPost").click(); await p.waitForTimeout(400);
          const err = await p.locator("#reviewErr").innerText();
          check(T("quick review form: opens, fits, says what's missing"), /overall rating/i.test(err) && !(await p.locator("#authModal").evaluate((d) => d.open)) && (await p.locator("#reviewForm").evaluate((x) => x.scrollWidth - x.clientWidth)) <= 1, err);
          await p.evaluate(() => { try { localStorage.removeItem("toured.reviewDraft"); } catch { /* private mode */ } });
        }
        const x = p.locator("#reviewModal .modal-x"), hasX = await x.count(); // (Cancel until the live site has the X)
        if (hasX) { await p.locator("#reviewModal").evaluate((d) => { d.scrollTop = 9999; }); await x.click(); } else await p.locator("#reviewForm [value=cancel]").click();
        await p.waitForTimeout(300);
        if (hasX) check(T("quick review form: X closes it, also when scrolled down"), !(await p.locator("#reviewModal").evaluate((d) => d.open)));
      }
      // Private tour notes: write one, find it in My tours, remove it (kept in this test browser only; skipped until the live site has them).
      if (await p.locator("#tourSlot [data-tour-notes]").count()) {
        await p.locator("#tourSlot [data-tour-notes]").click(); await p.waitForSelector("#tourModal[open]", { timeout: 8000 }).catch(() => {});
        await p.locator("label[for=t-decision-0]").click(); await p.fill("#tourNote", "Smoke test note"); await p.locator("#tourDone").click(); await p.waitForTimeout(400);
        const slot = await p.locator("#tourSlot").innerText(), here = p.url();
        await p.goto(base + "#/my-tours"); await p.waitForSelector(".tj-card", { timeout: 8000 }).catch(() => {});
        const kept = (await p.locator(".tj-card").count()) === 1 && /Smoke test note/.test(await p.locator(".tj-card").innerText()) && (await overflow(p)) <= 1;
        p.once("dialog", (d) => d.accept());
        await p.locator('.tj-card [data-tj="edit"]').click(); await p.locator("#tourRemove").click(); await p.waitForTimeout(400);
        check(T("tour notes: write one, find it in My tours, remove it"), /Smoke test note/.test(slot) && kept && !(await p.locator(".tj-card").count()), errs(p));
        await p.goto(here); await p.waitForSelector("#view-detail .crumbs [data-back]"); await p.waitForTimeout(800);
      }
      await p.locator("#view-detail .crumbs [data-back]").click(); await p.waitForTimeout(1200);
      check(T("Back to search returns to the list"), (await p.locator("#view-search").isVisible()) && (await p.locator(".card").count()) > 0);
      // A listing's own address (from Google or a shared link): the server's summary gives way to the full page, and the map still works
      await p.goto(base + "homes/" + id, { waitUntil: "load" });
      await p.waitForFunction(() => !document.querySelector("#seoListing") && document.querySelector("#view-detail .d-price"), null, { timeout: 20000 }).catch(() => {});
      const opened = (await p.locator("#view-detail .d-price").isVisible().catch(() => false)) && !(await p.locator("#seoListing").count());
      await p.locator("#view-detail .crumbs [data-back]").click().catch(() => {}); await p.waitForTimeout(1200);
      if (phone) { await p.click("#mobileMapBtn"); await p.waitForTimeout(800); }
      await p.waitForSelector("#map .leaflet-marker-icon", { state: "attached", timeout: 10000 }).catch(() => {}); // pins come a moment after the map
      const pins = await p.locator("#map .leaflet-marker-icon").count(), mapH = (await p.locator("#map").boundingBox())?.height || 0;
      if (phone) { await p.click("#mobileMapBtn"); await p.waitForTimeout(300); }
      check(T("listing link opens, then the map works"), opened && pins > 0 && mapH > 200, `opened ${opened}, ${pins} pins, map ${Math.round(mapH)}px`);
      // Other views
      for (const [h, sel, name] of [["#/saved", "#view-saved .card", "Saved page lists the saved home"], ["#/my-reviews", "#view-myreviews h1, #view-myreviews .empty, #view-myreviews button", "My reviews page"], ["#/lookup", "#view-mlssearch input, #view-mlssearch h1", "Look up page"]]) {
        await p.goto(base + h); await p.waitForTimeout(1200);
        check(T(name), (await p.locator(sel).count()) > 0 && (await overflow(p)) <= 1);
      }
      // Chat assistant opens and closes (search page)
      await p.goto(base, { waitUntil: "load" }); await p.waitForTimeout(2000);
      if (await p.locator(".asst-bubble").isVisible()) {
        await p.locator(".asst-bubble").click(); await p.waitForTimeout(400);
        const open = await p.locator("#asstPanel").isVisible();
        await p.keyboard.press("Escape"); await p.waitForTimeout(300);
        check(T("chat assistant opens"), open);
      }
      // Spanish
      await p.goto(base + "?lang=es", { waitUntil: "load" }); await p.waitForTimeout(2500);
      check(T("Spanish search page"), (await p.evaluate(() => document.documentElement.lang)) === "es" && /casas?/.test(await p.locator("#resultCount").textContent()));
      await p.goto(base + "?lang=en", { waitUntil: "load" }); await p.waitForTimeout(800);
      const e = errs(p);
      check(T("no script errors"), !e, e);
    } catch (err) {
      check(T("run finished"), false, err.message.split("\n")[0].slice(0, 200));
    }
    await ctx.close();
  }
  // Server-made pages
  const { ctx, p } = await newPage(b, "iPhone 13");
  for (const path of ["about", "faq", "how-it-works", "privacy", "terms", "fl", "sitemap.xml", "robots.txt"]) {
    const res = await p.goto(base + path, { waitUntil: "load" }).catch(() => null);
    check(`[pages] /${path}`, res && res.status() === 200 && (path.includes(".") || (await overflow(p)) <= 1), res ? `status ${res.status()}` : "no response");
  }
  const e = errs(p); check("[pages] no script errors", !e, e);
  // A home someone opened must stay in the search it was found with (its details once wiped the sale date, parks...).
  for (const q of ["soldFrom=2022&soldTo=2023", "parkMax=805&awayBusy=1", "noFloodZone=1"]) {
    const count = async () => { await p.waitForFunction(() => /^[\d,]+ homes?/.test(document.querySelector("#resultCount")?.textContent || ""), null, { timeout: 25000 }).catch(() => {}); return (await p.locator("#resultCount").textContent()).match(/^[\d,]+/)?.[0]; };
    await p.goto(`${base}?${q}`); await p.waitForTimeout(4000);
    const before = await count();
    if (!(await p.locator("#cards .card").count())) continue; // sample data has no sale dates, parks or flood zones
    for (const i of [0, 1]) {
      await p.locator("#cards .card .price").nth(i).click(); await p.waitForTimeout(2500);
      await p.goBack(); await p.waitForTimeout(1200);
    }
    const after = await count();
    check(`[search] opened homes stay in the search (${q})`, before === after, `${before} before, ${after} after`);
  }
  // A filter that needs records we don't have must say so, not just "0 homes" (St. Lucie has no sale dates on file).
  // (Skipped until the live site has the change, like the check above.)
  if (process.env.SMOKE_ALL || /function unjudged/.test(await (await p.request.get(`${base}js/filters.js`)).text().catch(() => ""))) {
    await p.goto(`${base}?counties=St.%20Lucie&soldFrom=2020`);
    await p.waitForFunction(() => /\d homes?/.test(document.querySelector("#resultCount")?.textContent || ""), null, { timeout: 25000 }).catch(() => {});
    const said = () => p.evaluate(() => [...document.querySelectorAll("#dataNote, #empty")].filter((e) => !e.hidden).map((e) => e.innerText).join(" "));
    for (let i = 0; i < 20 && !/we don't have/.test(await said()); i++) await p.waitForTimeout(500);
    const text = await said();
    check("[search] says when records are missing", /we don't have .*sale dates/.test(text), text.slice(0, 120));
    const lost = await p.goto(`${base}no-such-page`), words = await p.locator("body").innerText();
    check("[page] a wrong address gets iToured's own page", lost.status() === 404 && /can't find that page/i.test(words), words.slice(0, 60));
  }
  // "Use my location", tapped while the map is still putting up its first pins: only homes near the visitor, nearest first, on the
  // map too (pins of the page before used to stay), and the location in no link and no request to iToured.
  {
    const c = await b.newContext({ viewport: { width: 1300, height: 850 }, geolocation: { latitude: 26.3683, longitude: -80.1289, accuracy: 15 }, permissions: ["geolocation"] });
    const n = await c.newPage(); let leak = "";
    n.on("request", (r) => { const u = new URL(r.url()); if (u.host === new URL(base).host && /26\.368|80\.128/.test(u.search + (r.postData() || ""))) leak = u.pathname; });
    await n.goto(base, { waitUntil: "load" });
    await n.waitForFunction(() => /\d homes?/.test(document.querySelector("#resultCount")?.textContent || ""), null, { timeout: 25000 }).catch(() => {});
    if (await n.locator("#nearBtn").count()) { // (not on the live site until it's deployed)
      await n.click("#nearBtn"); await n.waitForTimeout(5000);
      const s = await n.evaluate(() => {
        const num = (t) => Number(String(t || "").replace(/\D/g, ""));
        const pins = [...document.querySelectorAll(".leaflet-marker-icon")].reduce((sum, e) => sum + (e.querySelector(".pin-stack b") ? 1 + num(e.querySelector(".pin-stack b").textContent) : e.querySelector(".pin") ? 1 : num(e.textContent)), 0);
        return { pins, list: num(document.querySelector("#resultCount").textContent), mi: [...document.querySelectorAll("#cards .near-mi")].map((x) => parseFloat(x.textContent)), url: location.search + location.hash };
      });
      check("[near] homes near me: nearest first, same homes on the map, location stays on the device",
        s.list > 0 && s.pins > 0 && s.pins <= s.list && s.mi.length > 1 && s.mi.every((v, i) => v <= 5 && (!i || v >= s.mi[i - 1])) && !leak && !/26\.|80\./.test(s.url), JSON.stringify({ ...s, mi: s.mi.slice(0, 3), leak }));
    }
    await c.close();
  }
  // A slow phone: a search, or a tap on Near me, made before the page is ready is done once it is.
  for (const what of ["search", "near"]) {
    const c = await b.newContext({ ...devices["Galaxy S9+"], geolocation: { latitude: 26.3683, longitude: -80.1289, accuracy: 15 }, permissions: ["geolocation"] });
    const n = await c.newPage();
    await n.route("**/api/idx/starter*", async (r) => { await new Promise((d) => setTimeout(d, 2500)); r.continue().catch(() => {}); });
    await n.goto(base, { waitUntil: "commit" }); await n.waitForSelector("#moreBtn"); await n.waitForTimeout(400);
    if (await n.evaluate(() => !!window.itEarly && !window.itEarly.done)) { // (not on the live site until it's deployed)
      if (what === "near") await n.tap("#nearBtn"); else { await n.fill("#q", "3 beds in Boca Raton"); await n.press("#q", "Enter"); }
      await n.waitForFunction((w) => (w === "near" ? /near you/ : /Boca Raton/).test(document.querySelector("#listTitle").textContent) && /^[\d,]+ homes/.test(document.querySelector("#resultCount").textContent), what, { timeout: 25000 }).catch(() => {});
      const t = await n.evaluate(() => `${document.querySelector("#listTitle").textContent}, ${document.querySelector("#resultCount").textContent}`);
      check(`[early] ${what === "near" ? "Near me tapped" : "a search made"} while the page loads isn't lost`, what === "near" ? /near you/.test(t) : /Boca Raton/.test(t), t);
    }
    await c.close();
  }
  // Search engines: robots.txt must be readable (Google stops visiting when it isn't) and let them in.
  const robots = await p.goto(base + "robots.txt").then((r) => r.text()).catch(() => "");
  check("[google] robots.txt lets search engines in", /^User-agent: \*\nAllow: \/\n/m.test(robots) && /\nSitemap: https:/.test(robots), robots.slice(0, 80));
  await ctx.close();
  // A listing page and the home page as Google sees them, with /api/ kept out by robots.txt: the facts stay, with no error.
  if (seoHome) {
    const g = await newPage(b, "Galaxy S9+");
    await g.ctx.route((u) => (u.pathname.startsWith("/api/") && u.pathname + u.search !== "/api/idx/starter") || u.pathname.startsWith("/data/"), (r) => r.abort());
    await g.p.goto(base + "homes/" + seoHome, { waitUntil: "load" }); await g.p.waitForTimeout(4000);
    const t = await g.p.evaluate(() => document.body.innerText);
    check("[google] listing page keeps its facts", /Key facts/i.test(t) && /Listing courtesy of/i.test(t) && !/Couldn't load|aren't loading|unavailable/i.test(t), `${t.split(/\s+/).length} words`);
    await g.p.goto(base, { waitUntil: "load" }); await g.p.waitForTimeout(4000);
    const n = await g.p.locator("#cards .card").count();
    check("[google] home page shows homes", n > 20, `${n} homes`);
    await g.ctx.close();
  }
  // Tour requests: Netlify Forms must take the "contact" form (a 404 means form detection is off, and requests
  // only reach Admin > Leads through the backup, with no email). The honeypot field is filled, so Netlify files
  // this as spam: no email, no lead. Live site only (the local dev server has no Netlify Forms).
  if (!/localhost|127\.0\.0\.1/.test(base)) {
    const r = await fetch(base, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "itoured-site-check" },
      body: "form-name=contact&company=site-check&name=Site+check&email=site-check%40example.com&message=Automated+site+check" }).catch(() => null);
    check("[forms] Netlify Forms takes tour requests", r && r.ok, r ? `status ${r.status}${r.status === 404 ? " (form detection is off: Netlify > Forms)" : ""}` : "no response");
  }
  await b.close();
  console.log(results.join("\n"));
  const bad = results.filter((r) => r.startsWith("BAD")).length;
  console.log(bad ? `${bad} problem(s)` : "All checks passed");
  process.exit(bad ? 1 : 0);
})();
