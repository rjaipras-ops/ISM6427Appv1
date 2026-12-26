import { landEligible, lotUnits } from "./lotsize.js";
import * as store from "./store.js";
import { latestSale, stateSales } from "./sales.js";
import { groupBySpot, fanOrder, photoFanPlan } from "./spots.js";
import {
  PRICE_STEPS, SQFT_STEPS, LOT_STEPS, LOT_LABELS, HOME_TYPES, SEGMENTS, DRAWER_KEYS,
  defaults, normalizeFilters, belowZip, matches, sortListings, toQuery, fromQuery, chipsFor, shortMoney, cutPct, annotateArea, MOTIVATED_PHRASES,
  setCommuteArea, commuteArea, COMMUTE_MODES, setSchoolGrades, schoolGradesLoaded, SCHOOL_COUNTIES,
  applyFlood, applyPlaces, applySales, setFemaZone,
  unjudged, usesPublicData,
  PHRASE_FILTERS, setPhraseKeys, phraseKeysLoaded, searchChecks, keywordTerms, OPT_KEYS, optKeys, optScore, floorInfo,
  parseLot, fmtLotInput, starterQuery, addrNorm, placeMatches, setCities, NEAR_MILES, setHere, here, milesAway, awayText, nearStart,
} from "./filters.js";
import { addressOf, placeOf } from "./place.js";
import { openThisWeek, upcoming, slotDay, slotTime } from "./openhouse.js";
import { monthlyCost, parseMoney, PAY_DEFAULTS, hoaOdd, hoaUnknown } from "./payment.js";
import { dataIssues, dataIssueCounts } from "./datacheck.js";
import { upfrontFees, lotRent, openingBid } from "./remarks.js";
import { reviewerStats, firstReviews, isFirstToTour, LEVELS, BADGES, POINTS, MAX_HELPFUL_PER_REVIEW, MAX_REVIEWS_PER_DAY, nextStepText, MATCH, WORTH, STOOD_OUT, tapAnswers } from "./reviewer.js";
import { DECISIONS } from "./journal.js";
import { taxBillLink, formatPcn, SEARCH_ONLY_TAX_SITES } from "./taxlinks.js";
import { RANGES, buildRanges, syncRanges, wireRanges } from "./ranges.js";
import { taxEstimates } from "./taxes.js";
import { houseSVG, typeIcon } from "./art.js";
import { SITE } from "./config.js";
import { outreachEmail, FOLLOW_UP_DAYS } from "./outreach.js";
import { share, SHARE_ICON, copyText } from "./share.js";
import { startTranslating, setLang, isEs, LOCALE, translate } from "./i18n.js";
import { parseSearch, routeSearch, nearMe } from "./nlsearch.js";
import { homeKey, sameHome, homeSlug, reviewHomeKey } from "./homekey.js";
import { satelliteThumb, satelliteMap, addParcelOutline } from "./imagery.js";
import { carouselHTML, initCarousel, openLightbox } from "./gallery.js";
import { startJourney, step, signal, homesShown, optOut, onStep, adClick, stepsSoFar, pageWithAd } from "./journey.js";
import { AD_EVENTS, GOOGLE_TAG } from "./adevents.js";
import { STEPS, SIGNALS, SCREENS, WHY, SOURCES, LOADS, trackingOnly, withoutTracking, adSourceOf } from "./visits.js";

/* ---------------- helpers ---------------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt$ = (n) => "$" + Math.round(n).toLocaleString("en-US");
const fmtN = (n) => Math.round(n).toLocaleString("en-US");
const fmtDate = (iso) => new Date(iso + (iso.length === 10 ? "T12:00:00" : "")).toLocaleDateString(LOCALE, { month: "short", day: "numeric", year: "numeric" });
const stars = (v, size = "") => {
  const full = Math.round(v * 2) / 2;
  let s = "";
  for (let i = 1; i <= 5; i++) s += i <= full ? "★" : (i - 0.5 === full ? "★" : `<span class="off">★</span>`);
  return `<span class="stars ${size}" aria-label="${v.toFixed(1)} out of 5 stars">${s}</span>`;
};
// Copy a listing's address.
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-copy-addr]");
  if (!b) return;
  e.preventDefault();
  toast(await copyText(b.dataset.copyAddr) ? (isEs ? "Dirección copiada" : "Address copied") : (isEs ? "No se pudo copiar" : "Couldn't copy"));
});

// Share buttons: a home, the current search, or the site (js/share.js).
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-share]");
  if (!b) return;
  e.preventDefault();
  const origin = location.origin;
  const kind = b.dataset.share;
  if (kind === "listing") {
    const l = S.byId?.get(b.dataset.id);
    if (!l) return;
    const where = l.AddressHidden ? addressOf(l, { zip: false }) : [l.StreetAddress, placeOf(l)].filter(Boolean).join(", ");
    const path = listingHref(l);
    share({
      title: `${fmt$(l.ListPrice)} · ${where}`,
      text: isEs ? "Mira esta casa en iToured:" : "Take a look at this home on iToured:",
      url: path.startsWith("#") ? `${origin}/${path}` : `${origin}${path}`,
    }, toast);
  } else if (kind === "search") {
    share({
      title: (S.f.nearMi == null && $("#listTitle")?.textContent) || "South Florida homes for sale",
      text: isEs ? "Mira estas casas en iToured:" : "Here are the homes I'm looking at on iToured:",
      url: shareUrl(),
    }, toast);
  } else {
    share({
      title: "iToured",
      text: isEs ? "iToured: casas en venta en el sur de Florida, con reseñas de quienes las visitaron." : "iToured: South Florida homes for sale, with reviews from people who toured them.",
      url: `${origin}/`,
    }, toast);
  }
});
// The search on screen, without the ad parameters this visitor arrived with.
function shareUrl() { const q = withoutTracking(location.search); return `${location.origin}${location.pathname}${q ? "?" + q : ""}${location.hash.replace(/#\/home\/.*$/, "")}`; }
document.querySelectorAll(".share-ico:empty").forEach((el) => { el.innerHTML = SHARE_ICON; });

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), 2600);
}
const HEART = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="none" stroke="#1b2228" stroke-width="2" stroke-linejoin="round"/></svg>`;
const CHECK = `<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="m3 8.5 3 3 7-7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/* ---------------- state ---------------- */
const S = {
  listings: [],
  byId: new Map(),
  f: fromQuery(location.search),
  summaries: store.getReviewSummaries(),
  saved: store.getSaved(),
  user: store.getUser(),
  results: [],
  // Where listings came from: "live" (BeachesMLS feed), "mock" (test mode), "demo" (static file).
  feed: { mode: "demo", lastSyncTimestamp: null, version: 0 },
  // Details loaded per MLS listing (photos, remarks, office contact, public records).
  details: new Map(),
  redo: new Set(), // homes whose saved details were dropped because a newer listings file changed them
};

/* ---------------- boot ---------------- */
init().catch((e) => {
  console.error(e);
  // A listing page keeps the summary the server wrote (no homes to show, so nothing better to put there).
  if (document.querySelector("#seoListing.seo-full")) return;
  $("#feedBanner").hidden = true; $("#resultCount").textContent = "";
  $("#cards").innerHTML = `<div class="empty"><h2>Homes aren't loading right now</h2><p>Check your connection, then try again.</p><p><button class="btn" type="button" id="loadAgain">Try again</button></p><p><a href="/fl">Homes by city</a></p></div>`;
  $("#loadAgain").addEventListener("click", () => location.reload());
});

async function init() {
  startTranslating(); // Spanish version: no-op in English
  startJourney(visitContext); // anonymous visit steps (Admin > Visits); first, so visits that leave while loading count
  // EN | ES switch: the current language is highlighted; tapping the other one switches.
  for (const b of document.querySelectorAll("[data-lang-set]")) {
    const on = (b.dataset.langSet === "es") === isEs;
    b.setAttribute("aria-pressed", String(on));
    b.addEventListener("click", () => { if (!on) setLang(b.dataset.langSet); });
  }
  // The first homes (and the home a link opened) come in a small file and show at once; the full file loads
  // behind it (a returning visitor's saved copy, else the download index.html started). The saved copy is read
  // only after the first homes are drawn: decoding it takes a slow phone a second or more.
  const backend = store.initBackend(), rates = store.loadRates();
  const starterOk = starterUseful();
  const starter = starterOk ? await Promise.race([store.loadStarter(), new Promise((r) => setTimeout(() => r(null), 4000))]) : null;
  const loadFull = async () => { const c = await store.loadCachedFeed(); return { feed: c || await store.loadFeed(), cached: !!c }; };
  let cached = false, feed;
  if (starter && (starter.listings.length || starter.matched === 0)) {
    feed = starter;
    S.partial = true;
    // The first homes of the search in the address (an ad link), with its exact count, or null (the default search).
    S.starter = starter.filters ? { filters: starter.filters, matched: starter.matched, untouched: true } : null;
    if (S.starter) for (const ev of ["pointerdown", "wheel", "keydown"]) $("#map").addEventListener(ev, () => { S.starter.untouched = false; }, { passive: true, once: true });
    S.fullReady = new Promise((resolve) => { S.onFull = resolve; });
  } else {
    // No first homes for this search: the other files its filters need come at the same time as the full file.
    if (/^#?\/?$/.test(location.hash)) store.warmSearch(S.f);
    ({ feed, cached } = await loadFull());
  }
  const [, rate] = await Promise.all([backend, rates]);
  // Payment estimates use this week's average 30-year rate (Freddie Mac, via FRED) when available.
  if (rate) { PAY_DEFAULTS.rate = rate.rate30; S.rate = rate; }
  const payRateInput = document.querySelector('input[name="payRate"]');
  if (payRateInput) payRateInput.placeholder = String(PAY_DEFAULTS.rate);
  S.user = store.getUser(); S.saved = store.getSaved();
  S.summaries = store.getReviewSummaries(S.listings);
  document.querySelector("#seoListing.seo-full")?.remove(); // the server's summary makes way for the app (route() draws the home before the next paint)
  applyFeed(feed);
  buildControls();
  initMap();
  renderAccount();
  renderBrokerage();
  store.onAuthChange(async (u) => {
    if (u?.id !== S.user?.id) S.fromTours = null; // (notes someone was about to share)
    const was = S.user, other = u?.id !== was?.id;
    S.user = u; S.saved = store.getSaved(); S.summaries = store.getReviewSummaries(S.listings);
    if (other) reviewAccountChanged(was);
    if (toursUI) toursUI.then((t) => t.accountChanged()).catch(() => {});
    if (u?.isAdmin) optOut(); renderAccount(); route(); renderStranded(); if (u) syncTours(true); await syncSaves(); noteReviewerProgress(); });
  noteReviewerProgress();
  renderStranded();
  syncSaves();
  wireEvents();
  syncControls();
  observeSearchbar();
  window.addEventListener("hashchange", route);
  window.addEventListener("hashchange", () => $("#account")?.classList.remove("open"));
  route();
  doEarly();
  if (S.user?.isAdmin) optOut();
  initOptionalFeatures();
  initAssistant();
  reapplyAfterUpdate(); // a search that needed the newest version of the page (see resolveAiPatch)
  startBackgroundRefresh();
  if (cached) setTimeout(() => checkForUpdates().catch(() => {}), 0); // saved listings shown: get the current ones
  if (S.partial) requestAnimationFrame(() => setTimeout(async () => { // after the first homes are on screen
    let full;
    try { full = await loadFull(); } catch (e) { console.error(e); full = null; }
    // A search on description words, sale dates...: have those too, so the homes on screen don't blink away while they load.
    if (starterShown()) { keywordKeys(); motivatedKeys(); await Promise.all([ensureSchoolGrades(), ensureFloodZones(), ensurePlaces(), ensureLastSale(), ensurePhraseKeys(), kw.pending, motivated.pending]).catch(() => {}); }
    applyFull(full);
  }, 0));
}
// What the visitor did before the page was ready (index.html itEarly): a search, or a tap on Near me or Filters.
function doEarly() {
  const e = window.itEarly || {}, box = $("#q");
  e.done = true;
  if ($("#view-search").hidden) return;
  if (e.next === "search" && box.value.trim()) $("#searchForm").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  else if (e.next === "nearBtn" || e.next === "moreBtn") $(`#${e.next}`).click();
  else if (e.typed) box.dispatchEvent(new Event("input", { bubbles: true }));
}
// Is the small first-homes file worth showing? Yes for the default search, a listing link, and a search the server can
// answer (an ad link's city, price, type...); not for a search that needs more data than it has, or a page that lists
// saved or reviewed homes.
function starterUseful() {
  const h = location.hash || "#/";
  if (/^#\/home\//.test(h) || /^\/homes\//.test(location.pathname)) return true;
  if (h === "#/lookup") return true; // needs no homes: don't hold it for the full file
  if (h !== "#/" && h !== "#") return false;
  return !filtersActive(S.f) || !!starterQuery(S.f);
}
/** While only the first homes are here: are they the answer to the search on screen now (nobody changed a filter)? */
const starterShown = () => !!(S.partial && S.starter && !S.group && !S.f.bounds && S.f.nearMi == null && S.starter.filters === toQuery(S.f));
// The filters that are on, for the visit steps: their names and picked values, never what someone typed.
function filterNames(f) {
  const typed = [f.q && "typed words", f.keyword && "a keyword", f.commuteQ && "commute time"].filter(Boolean);
  return [...typed, ...chipsFor({ ...f, q: "", keyword: "", softQ: "", softLabel: "", commuteQ: "" }).map((c) => c.label)].join(", ");
}
function filtersActive(f) { return !!(f.q || chipsFor(f).length || f.sort !== defaults().sort); }
// The full listings file arrived: every view is redrawn from it.
function applyFull(full) {
  if (!S.partial) return;
  const refit = starterShown() && S.starter.untouched; // the first homes framed the map; now frame every match, unless the visitor moved it
  S.partial = false;
  S.onlyFirst = !full; // the full file didn't come: the count says these are the first homes only
  if (full) applyFeed(full.feed);
  S.summaries = store.getReviewSummaries(S.listings);
  buildCountyFilters();
  syncControls();
  S.onFull?.();
  updateSavedBadge();
  if (routeWhenFull) { routeWhenFull = false; route(); }
  else { refreshViews(); if (refit && !$("#view-search").hidden) scheduleMarkers(S.results, true); }
  if (full?.cached) setTimeout(() => checkForUpdates().catch(() => {}), 0);
}
let routeWhenFull = false;

// Agent contact helpers: phone/email are optional in config.js.
const phoneLink = () => (SITE.phone ? ` · <a href="tel:${esc(SITE.phone.replace(/[^0-9+]/g, ""))}">${esc(SITE.phone)}</a>` : "");
// Tour requests are posted to Netlify Forms, which emails them to the agent. The agent's email
// address is set in Netlify (Forms → notifications) and never appears in the site's code.
let contactBy = null; // the account an open tour request or problem report belongs to (reviewAccountChanged)
function contactAgent(subject, message, home = "") {
  const dlg = $("#contactModal");
  const f = $("#contactForm");
  f.reset();
  contactBy = store.accountId();
  f.request_id.value = newRequestId();
  f.querySelector("[type=submit]").disabled = false; // (an earlier request may still be on its way)
  $("#contactTitle").textContent = home ? "Request a tour" : "Contact us";
  $("#agentNote").hidden = true;
  f.subject.value = subject;
  f.home.value = home;
  f.message.value = message;
  const u = store.getUser?.();
  if (u) { f.name.value = u.displayName || ""; f.email.value = u.email || ""; }
  $("#contactStatus").textContent = "";
  step(home ? "tourOpen" : "contactOpen");
  dlg.showModal();
}
/* Report a problem (footer, chat, listing pages): private to the site owner, see netlify/lib/reports.mjs. */
function reportProblem({ from = "footer", kind = "broken", what = "" } = {}) {
  const dlg = $("#problemModal"), f = $("#problemForm");
  if (!dlg) return;
  f.reset();
  contactBy = store.accountId();
  f.kind.value = kind;
  f.what.value = what;
  f.dataset.from = from;
  f.dataset.no = String((Number(f.dataset.no) || 0) + 1);
  const u = store.getUser?.();
  if (u?.email) f.email.value = u.email;
  $("#problemStatus").textContent = "";
  f.querySelector("[type=submit]").disabled = false;
  dlg.showModal();
  f.what.focus();
}
async function submitReport(e) {
  e.preventDefault();
  const f = e.target, status = $("#problemStatus"), btn = f.querySelector("[type=submit]");
  if (f.what.value.trim().length < 5) { status.textContent = "Please describe the problem in a few words."; f.what.focus(); return; }
  if (f.email.value && !f.email.checkValidity()) { status.textContent = "That email address doesn't look right."; f.email.focus(); return; }
  btn.disabled = true;
  status.textContent = "Sending…";
  const no = f.dataset.no, still = () => f.dataset.no === no; // (as with tour requests: the answer may come when another report is open)
  const m = (location.hash || "").match(/^#\/home\/([\w-]+)/);
  try {
    await store.sendReport({ kind: f.kind.value, what: f.what.value, email: f.email.value.trim(), company: f.company.value,
      page: location.href, listing: m ? m[1] : null, lang: isEs ? "es" : "en", from: f.dataset.from || "footer",
      screen: { w: innerWidth, h: innerHeight } });
    if (still()) $("#problemModal").close();
    step("report");
    toast("Thanks! Your report was sent to the site owner.");
  } catch (err) {
    const why = err.message === "limit" ? "You've sent several reports today. Please try again tomorrow." : "Your report couldn't be sent. Please try again in a minute.";
    if (!still()) { toast(why); return; }
    btn.disabled = false;
    status.textContent = why;
  }
}
document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-problem]"); // ([data-report] is the review Report button)
  if (!a) return;
  e.preventDefault();
  reportProblem({ from: a.dataset.problem === "listing" ? "listing" : "footer", kind: a.dataset.problem === "listing" ? "listing" : "broken" });
});

// One request, one number: Netlify Forms and the backup may both get the same request (an answer that came too late, a second
// tap on Send), and the owner should see it once (netlify/lib/leads.mjs).
const newRequestId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
async function submitContact(e) {
  e.preventDefault();
  const f = e.target;
  f.request_id.value ||= newRequestId();
  if (!f.reportValidity()) return;
  // The answer can come after this window was closed and opened for another home: then that form is left alone.
  const id = f.request_id.value, home = f.home.value, still = () => f.request_id.value === id;
  const btn = f.querySelector("[type=submit]");
  btn.disabled = true;
  $("#contactStatus").textContent = "Sending…";
  try {
    // Someone who already has an agent shouldn't be referred to another one.
    if (f.has_agent.value === "Yes") { signal("hasAgent"); $("#agentNote").hidden = false; btn.disabled = false; $("#contactStatus").textContent = ""; return; }
    f.page.value = pageWithAd(location.href); // with the ad it came from, so Admin > Leads can tell
    f.consent_text.value = `${$("#consentText").textContent.trim()} ${$("#feeText").textContent.trim()}`;
    f.consent_version.value = "2026-11-24";
    f.language.value = isEs ? "Spanish" : "English"; // so the agent can answer in the visitor's language
    f.consent_at.value = new Date().toISOString();
    const fields = new FormData(f);
    // Netlify Forms emails the request to the agent. If it doesn't take it, the site's own backup stores it
    // for Admin > Leads (netlify/functions/lead.mjs), so the request isn't lost.
    let sent = false;
    try {
      const res = await fetch("/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields).toString(), signal: AbortSignal.timeout(15000) });
      sent = res.ok;
    } catch {}
    if (!sent) {
      signal("formFail");
      const res = await fetch("/api/lead", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(fields)), signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(res.status);
    }
    if (still()) $("#contactModal").close();
    step(home ? "tourSent" : "contactSent");
    toast("Thanks! A local agent will be in touch soon.");
  } catch {
    if (home) signal("tourFail");
    if (!still()) toast(home ? "Your earlier tour request didn't send. Please ask again from that home's page." : "Your earlier message didn't send. Please try again.");
    else $("#contactStatus").innerHTML = `Sorry, that didn't send. Please try again in a moment${SITE.phone ? `, or call or text ${esc(SITE.agentName)} at <a href="tel:${esc(SITE.phone.replace(/[^0-9+]/g, ""))}">${esc(SITE.phone)}</a>` : ""}.`;
  } finally { if (still()) btn.disabled = false; }
}

// BeachesMLS rule 20.2.5: the site must clearly identify the brokerage, visible on arrival.
function renderBrokerage() {
  const el = $("#brokerage");
  if (!el) return;
  // Only the brokerage at the top; the agent's name and license are in the footer on every page.
  el.innerHTML = `<span class="broker-firm">${esc(SITE.brokerage)}</span>`;
  el.title = [`${SITE.agentName}, ${SITE.brokerage}`, SITE.phone].filter(Boolean).join(" · ");
  el.onclick = () => {
    $("#aboutTitle").textContent = SITE.agentName;
    $(".about-firm").innerHTML = `${esc(SITE.brokerage)} · Florida real estate license ${esc(SITE.licenseNo)}${SITE.phone ? `<br>${phoneLink().replace(/^ · /, "")}` : ""}`;
    $("#aboutModal").showModal();
  };
  $("#aboutContact").onclick = () => { $("#aboutModal").close(); contactAgent("Message from iToured", "", ""); };
}

/* ---------------- feed (BeachesMLS IDX) ---------------- */
function applyFeed(feed) {
  S.feed = { mode: feed.mode, lastSyncTimestamp: feed.lastSyncTimestamp, version: feed.version, total: feed.total || 0 };
  S.feedAt = feed.fetchedAt ?? Date.now(); // when this copy came from the server (a saved copy: when it was saved)
  S.listings = feed.listings;
  setCities(S.listings);
  S.byId = new Map(S.listings.map((l) => [l.ListingId, l]));
  S.feedNo = (S.feedNo || 0) + 1;
  // Details opened earlier must not bring back what this file has changed (an address the seller hid, an old price).
  for (const [id, x] of S.details) {
    const l = S.byId.get(id);
    if (l ? store.detailsOutdated(x.fields, l) || (l.AddressHidden && x.parcel) : !feed.starter) { S.details.delete(id); S.redo.add(id); }
  }
  if (!feed.starter) annotateArea(S.listings); // price per sq ft vs. the area (seller signals); needs every home
  renderFeedBanner();
  renderFooter();
}
const isMls = (l) => l?.Source === "mls";
const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString(LOCALE, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
function ago(iso) {
  if (!iso) return "—";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} hr ago` : fmtDateTime(iso);
}
// BeachesMLS logo (required on IDX listings). Text mark until the official logo file is configured.
function mlsMark() {
  return SITE.mlsLogo
    ? `<img class="mls-logo" src="${esc(SITE.mlsLogo)}" alt="BeachesMLS">`
    : `<span class="mls-mark" title="Listing provided by BeachesMLS">BMLS</span>`;
}
function renderFeedBanner() {
  const el = $("#feedBanner");
  if (!el) return;
  const m = S.feed.mode;
  el.hidden = false;
  el.className = `feed-banner feed-${m}`;
  el.innerHTML = m === "live" && !S.feed.lastSyncTimestamp
    ? `${mlsMark()} <span>Loading listings… ${S.listings.length.toLocaleString()} so far</span>`
    : m === "live"
    ? `${mlsMark()} <span>Updated <b class="feed-updated" title="Listings from BeachesMLS, last synced ${esc(fmtDateTime(S.feed.lastSyncTimestamp))}">${esc(ago(S.feed.lastSyncTimestamp))}</b></span>`
    : m === "mock"
      ? `<b>Sample data (test mode).</b> <span>These sample listings use satellite images in place of photos. Real BeachesMLS listings and photos appear automatically once the feed key is configured.</span>`
      : m === "pending"
        ? `<span>Live BeachesMLS listings are coming soon. <a href="#/mls-search">Search all listings now</a>.</span>`
        : `<b>Demo data.</b> <span>Not a live listing service.</span>`;
}
function renderFooter() {
  const mls = S.feed.mode === "live" || S.feed.mode === "mock";
  $("#agentFoot").innerHTML = `<b>${esc(SITE.agentName)}</b>, ${esc(SITE.brokerage)}${SITE.phone ? ` · ${esc(SITE.phone)}` : ""} · Lic. ${esc(SITE.licenseNo)}` +
    (mls ? `<span class="idx-disclaimer">${mlsMark()} ${esc(SITE.mlsDisclaimer())}</span>` : "");
  $("#globalFoot").innerHTML = `<p><b>${esc(SITE.agentName)}</b>, Florida real estate sales associate · License ${esc(SITE.licenseNo)} · ${esc(SITE.brokerage)}${SITE.phone ? ` · ${esc(SITE.phone)}` : ""}</p>
    <p>${mls ? `${esc(SITE.mlsDisclaimer())} · ` : ""}<a href="/about">About</a> · <a href="/how-it-works">How it works</a> · <a href="/faq">FAQ</a> · <a href="/fl">Cities</a> · <a href="#" data-install>Get the app</a> · <a href="#/contact">Contact</a> · <a href="#" data-problem>Report a problem</a> · <a href="privacy.html">Privacy</a> · <a href="terms.html">Terms</a></p>`;
}

// Keep listings fresh while the page is open, without moving the map or closing anything.
// The whole listings file is about 4 MB, so an open page (or a return visit with a saved copy) gets a new one
// at most once an hour (SITE.feedRefreshMinutes); a listing page always loads that home's current details.
function startBackgroundRefresh() {
  if (S.feed.mode === "demo" || S.feed.mode === "pending") return;
  const tick = () => checkForUpdates().catch(() => {});
  setInterval(tick, 5 * 60e3);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") tick(); });
}
async function checkForUpdates() {
  if (S.partial) return; // the full file is still loading
  if (Date.now() - (S.feedAt || 0) < (SITE.feedRefreshMinutes || 60) * 60e3) return;
  const st = await store.getSyncStatus();
  if (!st) return;
  if (st.version === S.feed.version && st.mode === S.feed.mode) {
    S.feedAt = Date.now();
    S.feed.lastSyncTimestamp = st.lastSyncTimestamp;
    renderFeedBanner();
    $$(".feed-refreshed").forEach((e) => (e.textContent = fmtDateTime(st.lastSyncTimestamp)));
    return;
  }
  const feed = await store.loadFeed();
  if (feed.mode === "demo" && S.feed.mode !== "demo") return; // offline for a moment: keep what's shown
  applyFeed(feed);
  refreshViews();
}
let refreshQueued = false;
function refreshViews() {
  if (!$("#view-search").hidden) {
    // Don't yank an open map popup; refresh when it closes.
    if (map && map._popup && map.hasLayer(map._popup)) {
      if (!refreshQueued) { refreshQueued = true; map.once("popupclose", () => { refreshQueued = false; renderResults({ fitMap: false }); }); }
    } else renderResults({ fitMap: false });
  }
  const m = (location.hash || "").match(/^#\/home\/([\w-]+)/);
  if (m && S.feed.mode !== "demo" && !S.byId.has(m[1])) showGoneNotice();
  else if (m && S.redo.has(m[1]) && !$("#photoModal")?.open) renderDetail(S.byId.get(m[1])); // the open home changed
  S.redo.clear();
  $$(".feed-refreshed").forEach((e) => (e.textContent = fmtDateTime(S.feed.lastSyncTimestamp)));
}
function showGoneNotice() {
  const host = $("#view-detail");
  if (!host || host.hidden || $(".gone-notice", host)) return;
  host.insertAdjacentHTML("afterbegin", `<div class="gone-notice" role="status"><b>This home is no longer available.</b> It went off-market, so it's been removed from search. <a href="#/">Back to search</a></div>`);
}

/* ---------------- controls ---------------- */
const fmtMoneyInput = (v) => "$" + Math.round(v).toLocaleString("en-US");
function fillSelect(sel, steps, { min, label = shortMoney } = {}) {
  sel.innerHTML = `<option value="">${min ? "No min" : "No max"}</option>` +
    steps.filter((v) => v > 0).map((v) => `<option value="${v}">${label(v)}</option>`).join("");
}

function buildControls() {
  buildRanges(); // price, payment, size, lot and HOA sliders (js/ranges.js)
  buildCountyFilters();

  for (const el of $$("[data-seg]")) {
    const key = el.dataset.seg;
    el.innerHTML = SEGMENTS[key].map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="false">${l}</button>`).join("");
  }
  for (const g of $$(".type-grid")) g.innerHTML = HOME_TYPES.map((t) =>
    `<label><input type="checkbox" name="type" value="${t}" />${typeIcon(t)}${t}</label>`).join("");

  drawHistogram();
}

// County checkboxes from the listings: the busiest counties first, with counts. The list is
// collapsed to the busiest few (plus any that are checked) with a button to show them all.
const COUNTIES_SHOWN = 8;
let countiesExpanded = false;
function buildCountyFilters() {
  const n = new Map();
  for (const l of S.listings) if (l.County) n.set(l.County, (n.get(l.County) || 0) + 1);
  for (const c of S.f.counties) if (!n.has(c)) n.set(c, 0);
  const list = [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  for (const el of $$(".county-list")) {
    el.innerHTML = list.map(([c, k], i) => `<label class="check${i >= COUNTIES_SHOWN ? " county-more" : ""}"><input type="checkbox" name="county" value="${esc(c)}" /> ${esc(c)} <span class="muted">${k ? fmtN(k) : ""}</span></label>`).join("");
    let btn = el.nextElementSibling?.classList.contains("county-toggle") ? el.nextElementSibling : null;
    if (list.length <= COUNTIES_SHOWN) { btn?.remove(); el.classList.remove("collapsed"); continue; }
    if (!btn) { btn = document.createElement("button"); btn.type = "button"; btn.className = "linkbtn county-toggle"; el.after(btn); }
    btn.dataset.total = String(list.length);
  }
  setCountiesExpanded(countiesExpanded);
}
function setCountiesExpanded(on) {
  countiesExpanded = on;
  for (const el of $$(".county-list")) el.classList.toggle("collapsed", !on);
  for (const b of $$(".county-toggle")) {
    b.textContent = on ? "Show fewer" : `Show all ${b.dataset.total} counties`;
    b.setAttribute("aria-expanded", String(on));
  }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest(".county-toggle"); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  setCountiesExpanded(!countiesExpanded);
  if (!countiesExpanded) b.previousElementSibling?.scrollTo({ top: 0 });
}, true); // capture: the dropdown panel stops clicks from bubbling (so it doesn't close itself)

let histFor = null, histCounts = null; // counted once per listings file (redrawn live while a price thumb moves)
function drawHistogram(lo = S.f.priceMin, hi = S.f.priceMax) {
  const c = $("#priceHist");
  const ctx = c.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  c.width = 280 * dpr; c.height = 56 * dpr; ctx.scale(dpr, dpr);
  const bins = PRICE_STEPS.length - 1;
  if (histFor !== S.listings) {
    histFor = S.listings; histCounts = new Array(bins).fill(0);
    for (const l of S.listings) {
      let i = PRICE_STEPS.findIndex((v, k) => l.ListPrice >= v && l.ListPrice < (PRICE_STEPS[k + 1] ?? Infinity));
      histCounts[Math.min(Math.max(i, 0), bins - 1)]++;
    }
  }
  const counts = histCounts;
  const max = Math.max(...counts);
  const w = 280 / bins;
  counts.forEach((n, i) => {
    const inRange = (lo == null || PRICE_STEPS[i] >= lo) && (hi == null || PRICE_STEPS[i] < hi);
    ctx.fillStyle = inRange ? "#0b6e63" : "#d5dbe0";
    const h = (n / max) * 52;
    ctx.fillRect(i * w + 1, 56 - h, w - 2, h);
  });
}

let qTyping = false; // words in the search box that haven't been searched yet
// Push state -> controls.
function syncControls() {
  const f = S.f;
  // While the buyer is typing, leave the box alone when it already says the same thing: rewriting it would
  // drop a space they just typed ("9671 " -> "9671") and move the cursor to the end.
  // The same for words not searched yet ("3 beds in Stu"): the full listings file arriving isn't a reason to take them away.
  const qBox = $("#q"), early = window.itEarly;
  if (!(document.activeElement === qBox && (qTyping || qBox.value.trim() === String(f.q || "").trim())) && !(early?.typed && !early.done)) qBox.value = f.q;
  const sort = $("#sort"), nearest = $("option[value=near]", sort); // "Nearest first" is there only while it means something
  if (f.nearMi != null && !nearest) sort.insertAdjacentHTML("afterbegin", `<option value="near">Nearest first</option>`);
  else if (f.nearMi == null) nearest?.remove();
  sort.value = f.sort;
  $("#nearBtn").setAttribute("aria-pressed", String(f.nearMi != null));
  drawNear();
  for (const el of $$("#filterbar [name], #moreForm [name]")) {
    if (el.name === "type") el.checked = f.types.includes(el.value);
    else if (el.name === "county") el.checked = f.counties.includes(el.value);
    else if (el.type === "checkbox") el.checked = !!f[el.name];
    else if (el.classList.contains("money")) { if (document.activeElement !== el) el.value = f[el.name] != null ? fmtMoneyInput(f[el.name]) : ""; }
    else if (el.classList.contains("lot-in")) { if (document.activeElement !== el) el.value = fmtLotInput(f[el.name], isEs); }
    else el.value = f[el.name] ?? "";
  }
  // Must / Optional next to each ticked feature
  const opt = optKeys(f);
  for (const mo of $$("#moreForm .mo")) {
    const k = mo.dataset.mo, on = !!f[k];
    mo.hidden = !on; mo.closest(".check").classList.toggle("has-mo", on);
    $("[data-mo-v=must]", mo).setAttribute("aria-pressed", String(!opt.has(k)));
    $("[data-mo-v=opt]", mo).setAttribute("aria-pressed", String(opt.has(k)));
  }
  for (const seg of $$("[data-seg]")) {
    const v = f[seg.dataset.seg];
    for (const b of $$("button", seg)) b.setAttribute("aria-pressed", String(String(v ?? "") === b.dataset.v));
  }
  // Pill labels
  const setPill = (k, text, on) => { const s = $(`[data-label=${k}]`); s.textContent = text; s.closest(".pill").classList.toggle("is-set", on); };
  const pr = f.priceMin != null || f.priceMax != null;
  setPill("price", pr ? `${f.priceMin != null ? shortMoney(f.priceMin) : "Any"} – ${f.priceMax != null ? shortMoney(f.priceMax) : "Any"}` : "Price", pr);
  const bb = f.bedsMin != null || f.bathsMin != null;
  setPill("beds", bb ? [f.bedsMin != null && `${f.bedsMin}+ bd`, f.bathsMin != null && `${f.bathsMin}+ ba`].filter(Boolean).join(", ") : "Beds & baths", bb);
  setPill("county", f.counties.length ? (f.counties.length === 1 ? f.counties[0] : `${f.counties.length} counties`) : "County", f.counties.length > 0);
  setPill("type", f.types.length ? (f.types.length === 1 ? f.types[0] : `Home type (${f.types.length})`) : "Home type", f.types.length > 0);
  const sigN = [f.cutMin != null, f.belowArea, f.motivated, f.hideOverpriced].filter(Boolean).length;
  setPill("signals", sigN ? `Seller signals (${sigN})` : "Seller signals", sigN > 0);
  setPill("commute", f.commuteQ && f.commuteMin ? `≤ ${f.commuteMin} min ${COMMUTE_MODES[f.commuteMode] || "drive"}` : "Commute", !!f.commuteQ);
  if (!f.commuteQ && commuteArea()) { setCommuteArea(null); drawCommute(null); }
  const d = defaults();
  const moreN = DRAWER_KEYS.filter((k) => f[k] !== d[k] && f[k] !== "").length;
  $("#moreCount").hidden = !moreN; $("#moreCount").textContent = moreN;
  $("#moreBtn").classList.toggle("is-set", moreN > 0);
  $("#boundsToggle").checked = !!f.bounds;
  syncSaveSearchBtn();
  syncRanges(f);
  drawHistogram();
}

// Anonymous search insights for the admin page (netlify/lib/insights.mjs). Filter changes are
// reported once they've settled for a few seconds; map panning and sorting aren't reported.
const insight = { timer: 0, last: "", text: "", unmet: null, how: null }; // how: what read a typed search
function sendInsight(ev) {
  try { fetch("/api/insights", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ev), keepalive: true }).catch(() => {}); } catch { /* ignore */ }
}
/* Recent and saved searches: whole filter sets, kept in this browser (saved ones also on the account when signed in).
   A search is stored as its filters written as a URL query, the same text the address bar shows (map area and sort
   order left out). Recent searches made before filters were kept are plain typed text. */
const RECENT_KEY = "toured.recentSearches", RECENT_MAX = 6;
const PIN_SVG = `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.3" fill="currentColor"/></svg>`;
const CLOCK_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
const starSvg = (on) => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" fill="${on ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
// Entries are { qs } (filters) or { text } (typed before filter sets were kept).
function recentSearches() {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    if (!Array.isArray(list)) return [];
    return list.map((e) => (typeof e === "string" ? (e.trim() ? { text: e } : null) : e && typeof e.qs === "string" && e.qs ? { qs: e.qs } : null))
      .filter(Boolean).slice(0, RECENT_MAX);
  } catch { return []; }
}
function writeRecent(list) { try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX).map((e) => (e.qs ? { qs: e.qs } : e.text)))); } catch { /* private mode */ } }
function clearRecentSearches() { try { localStorage.removeItem(RECENT_KEY); } catch { /* private mode */ } }
/** The current filters as a saved-search query, or "" when nothing is chosen. */
function searchQuery(f = S.f) {
  const g = { ...f, bounds: null, nearMi: null, sort: defaults().sort };
  if (g.q && g.q.trim().length < 3) g.q = ""; // half-typed
  return chipsFor(g).length ? toQuery(g) : "";
}
/** The words shown for a search: its filters, as on the filter chips. */
function searchParts(qs) {
  const f = fromQuery(qs);
  return chipsFor(f).map((c) => ("q" in c.clear ? { text: f.q, own: true } : { text: c.label }));
}
const partsHTML = (parts) => parts.map((p) => (p.own ? `<span translate="no">${esc(p.text)}</span>` : `<span>${esc(p.text)}</span>`)).join(`<span class="recent-dot" aria-hidden="true"> · </span>`);
// The recent entry this visit is building: changing filters updates it; a typed search, a reset, or picking
// another search starts or switches entries.
const recentVisit = { qs: null, timer: 0 };
function noteRecent() {
  clearTimeout(recentVisit.timer);
  recentVisit.timer = setTimeout(saveRecent, 2500);
}
function startRecent() { saveRecent(); recentVisit.qs = null; }
function saveRecent() {
  if (!recentVisit.timer) return;
  clearTimeout(recentVisit.timer); recentVisit.timer = 0;
  const qs = searchQuery();
  if (!qs) return;
  // A different place typed in the box is a new search, not a change to the last one.
  const prevQ = recentVisit.qs ? fromQuery(recentVisit.qs).q.toLowerCase() : "", q = S.f.q.toLowerCase();
  if (prevQ && q && !q.startsWith(prevQ) && !prevQ.startsWith(q)) recentVisit.qs = null;
  writeRecent([{ qs }, ...recentSearches().filter((e) => e.qs !== qs && (!recentVisit.qs || e.qs !== recentVisit.qs))]);
  recentVisit.qs = qs;
}
addEventListener("pagehide", saveRecent);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") saveRecent(); });

function showRecent(typed = "") {
  const pop = $("#recentPop"); if (!pop) return;
  const t = String(typed).trim().toLowerCase();
  const label = (e) => (e.qs ? searchParts(e.qs).map((p) => p.text).join(" ") : e.text).toLowerCase();
  const fits = (e) => !t || (label(e).includes(t) && label(e) !== t);
  const saved = store.getSavedSearches();
  const savedSet = new Set(saved);
  const savedRows = saved.map((qs) => ({ qs })).filter(fits);
  const recentRows = recentSearches().filter((e) => !savedSet.has(e.qs)).filter(fits);
  const row = (e, on) => {
    const parts = e.qs ? searchParts(e.qs) : [{ text: e.text, own: true }];
    if (!parts.length) return "";
    const run = e.qs ? `data-run-qs="${esc(e.qs)}"` : `data-run-text="${esc(e.text)}"`;
    const star = e.qs ? `<button type="button" class="recent-star" data-star-qs="${esc(e.qs)}" aria-pressed="${on}" aria-label="${on ? "Remove from saved searches" : "Save this search"}">${starSvg(on)}</button>` : "";
    return `<li class="recent-row${on ? " is-saved" : ""}"><button type="button" class="recent-item" ${run}>${on ? starSvg(true) : CLOCK_SVG}<span class="recent-label">${partsHTML(parts)}</span></button>${star}</li>`;
  };
  $("#savedSearchList").innerHTML = savedRows.map((e) => row(e, true)).join("");
  $("#recentList").innerHTML = recentRows.map((e) => row(e, false)).join("");
  $("#savedSearchSec").hidden = !savedRows.length;
  $("#recentSec").hidden = !recentRows.length;
  const near = canLocate() && (!t || (t.length > 1 && /^(?:use my location|near ?(?:me|by)|homes near me|my location|current location|cerca de m[ií]|usar mi ubicaci[oó]n|casas cerca de m[ií]|mi ubicaci[oó]n)/.test(t)) || (t.length > 2 && ["near me", "my location", "use my location", "current location", "cerca de mi", "mi ubicacion", "usar mi ubicacion"].some((w) => w.startsWith(t))));
  $("#nearSec").hidden = !near;
  pop.hidden = !near && !savedRows.length && !recentRows.length;
}
function hideRecent() { const pop = $("#recentPop"); if (pop) pop.hidden = true; }
/** Saved and recent searches as one-tap chips on the search page, shown when no search is running (owner report:
 *  inside the search box list alone, nobody could tell they were there). Saved ones (★) first. */
function renderRecentStrip() {
  const el = $("#recentStrip"); if (!el) return;
  const saved = store.getSavedSearches(), savedSet = new Set(saved);
  const rows = [...saved.map((qs) => ({ qs, on: true })), ...recentSearches().filter((e) => !savedSet.has(e.qs)).map((e) => ({ ...e, on: false }))]
    .map((e) => ({ ...e, parts: e.qs ? searchParts(e.qs) : [{ text: e.text, own: true }] }))
    .filter((e) => e.parts.length).slice(0, 10);
  el.hidden = !rows.length || !!searchQuery();
  if (el.hidden) { el.innerHTML = ""; return; }
  el.innerHTML = `<span class="recent-strip-h">Recent searches</span><div class="recent-chips">${rows.map((e) =>
    `<button type="button" class="recent-chip${e.on ? " is-saved" : ""}" ${e.qs ? `data-run-qs="${esc(e.qs)}"` : `data-run-text="${esc(e.text)}"`}>${e.on ? starSvg(true) : CLOCK_SVG}<span class="recent-chip-label">${partsHTML(e.parts)}</span></button>`).join("")}</div>`;
}
/** Puts a saved or recent search's filters back, exactly as they were. */
function runSavedSearch(qs) {
  saveRecent();
  const f = { ...fromQuery(qs), bounds: null };
  const commute = f.commuteQ && S.features?.commute ? [f.commuteQ, f.commuteMin || 30, f.commuteMode || "drive"] : null;
  if (f.commuteQ && !commute) { f.commuteQ = ""; f.commuteMin = null; f.commuteMode = ""; }
  if (location.hash !== "#/" && location.hash !== "") location.hash = "#/";
  hideSearchNote();
  const fresh = news.searches.has(qs); // new homes since last time: those first
  S.f = { ...f, sort: fresh ? "newest" : S.f.sort };
  if (!S.partial && store.getSavedSearches().includes(qs)) import("./savednews.js").then((N) => { store.putSeen(N.searchOpened(store.getSeen(), qs, S.listings)); checkNews(); }).catch(() => {});
  recentVisit.qs = qs;
  setFilters({});
  if (commute) applyCommute(...commute, { quiet: true });
}
/** The "Save search" button by the results: shown once any filter is chosen. */
function syncSaveSearchBtn() {
  renderRecentStrip();
  const b = $("#saveSearchBtn"); if (!b) return;
  const qs = searchQuery();
  b.hidden = !qs;
  if (!qs) return;
  const on = store.getSavedSearches().includes(qs);
  b.setAttribute("aria-pressed", String(on));
  b.classList.toggle("is-on", on);
  b.querySelector(".share-ico").innerHTML = starSvg(on);
  b.querySelector(".share-txt").textContent = on ? "Search saved" : "Save search";
  b.setAttribute("aria-label", on ? "Remove from saved searches" : "Save this search");
}
function toggleSavedSearch(qs) {
  const on = store.setSearchSaved(qs, !store.getSavedSearches().includes(qs));
  syncSaveSearchBtn();
  updateSavedBadge();
  if (location.hash === "#/saved") renderSaved();
  toast(on ? "Search saved. Tap the search box to see it." : "Removed from saved searches");
  if (on) { step("saveSearch"); setTimeout(() => engaged("save"), 1500); }
  return on;
}
function noteSearch(text) {
  if (text) insight.text = String(text).slice(0, 120);
  clearTimeout(insight.timer);
  insight.timer = setTimeout(() => {
    // Only what changed from the defaults (map position, sort order and payment assumptions left out).
    const d = defaults(), f = {};
    for (const [k, v] of Object.entries(S.f)) {
      if (["bounds", "sort", "payDown", "payRate"].includes(k)) continue;
      if (JSON.stringify(v) !== JSON.stringify(d[k])) f[k] = v;
    }
    const sig = JSON.stringify(f);
    if (!insight.text && !insight.unmet && (sig === "{}" || sig === insight.last)) return;
    insight.last = sig;
    step("search");
    if (insight.unmet?.length) signal("unmet");
    sendInsight({ kind: "search", f, text: insight.text || undefined, unmet: insight.unmet || undefined, how: insight.how || undefined });
    insight.text = ""; insight.unmet = null; insight.how = null;
  }, 4000);
}

function setFilters(patch, { fromMap = false } = {}) {
  if (!fromMap) clearFailedFilters();
  normalizeFilters(Object.assign(S.f, patch), patch);
  if (patch.q || patch.commuteQ === "" || patch.nearMi != null) commuteSeq++;
  if ((patch.q || patch.commuteQ) && patch.nearMi == null) S.f.nearMi = null; // another place was asked for
  if (S.f.nearMi == null && S.f.sort === "near") S.f.sort = defaults().sort;
  if (S.f.opt) S.f.opt = [...optKeys(S.f)].join(","); // an unticked feature forgets Optional (ticked again, it's a Must)
  if (!fromMap) { noteSearch(); noteRecent(); }
  // The address follows the filters; an ad link's click ID and campaign tags stay in it (js/visits.js trackingOnly).
  const qs = [toQuery(S.f), trackingOnly(location.search)].filter(Boolean).join("&");
  history.replaceState(null, "", `${location.pathname}${qs ? "?" + qs : ""}${location.hash}`);
  syncControls();
  // The map moves only when the place changes (city, ZIP, county, commute area). Adding or removing any other
  // filter keeps the map where the buyer put it.
  const loc = locSig(S.f), fit = !fromMap && !S.f.bounds && loc !== fittedLoc;
  if (!fromMap && loc !== fittedLoc) S.group = null; // a new place: the map group is gone
  if (!fromMap) fittedLoc = loc;
  renderResults({ fitMap: fit });
}
// Back from a map group to every home that matches the filters.
function clearGroup() { S.group = null; renderResults({ fitMap: false }); }
const locSig = (f) => JSON.stringify([f.q || "", f.counties || [], f.commuteQ || "", f.commuteQ ? f.commuteMin : 0, f.commuteQ ? f.commuteMode : "", f.nearMi != null && here() ? [f.nearMi, here().lat, here().lng] : 0]);
let fittedLoc = null;

/* ---------------- plain-English search ---------------- */
// City and county names in the current listings (rebuilt when the listings change).
let placesCache = { n: -1, v: { cities: [], counties: [] } };
function searchPlaces() {
  if (placesCache.n !== S.listings.length) {
    placesCache = { n: S.listings.length, v: {
      cities: [...new Set(S.listings.map((l) => l.City).filter(Boolean))],
      counties: [...new Set(S.listings.map((l) => l.County).filter(Boolean))],
    } };
  }
  return placesCache.v;
}
async function applyPhraseSearch(r, { aiFailed = false, near = null } = {}) {
  const seq = ++commuteSeq;
  clearFailedFilters();
  if (r.patch.commuteQ && !(await loadCommuteArea(r.patch.commuteQ, r.patch.commuteMin || 30, r.patch.commuteMode || "drive"))) {
    const { commuteQ, commuteMin, commuteMode, ...rest } = r.patch;
    r = { ...r, patch: rest, understood: r.understood.filter((u) => !u.startsWith("Within ")), skipped: [...r.skipped, `within ${commuteMin} min of ${commuteQ} (that place wasn't found)`] };
  }
  // Last sold: if the sale dates aren't gathered yet, say so instead of showing no homes.
  if (r.patch.soldFrom != null || r.patch.soldTo != null) {
    await ensureLastSale({ ...defaults(), ...r.patch });
    if (!soldDataReady()) {
      const { soldFrom, soldTo, soldMode, ...rest } = r.patch;
      r = { ...r, patch: rest, understood: r.understood.filter((u) => !/last sold/i.test(u)), skipped: [...r.skipped, "last sold date (sale dates are still being gathered)"] };
    }
  }
  if (seq !== commuteSeq) return;
  if (r.skipped.length) insight.unmet = r.skipped.map((s) => ({ w: s.replace(/ \(.*$/, "") }));
  if (near) r = { ...r, understood: [...(near.mi ? [`Within ${near.mi} mi of you`] : []), ...r.understood], skipped: [...r.skipped, ...near.skipped], note: near.note };
  if (r.understood.length) { S.f = { ...defaults(), ...r.patch }; setFilters({ bounds: null, ...nearPatch(near) }); }
  else { $("#q").value = S.f.q; if (insight.unmet) noteSearch(); }
  showSearchNote({ ...r, aiFailed });
}

// AI reading of a request (netlify/lib/ai-search.mjs). Falls back to the phrase search on any failure.
const aiSearch = { enabled: false, seq: 0 };
fetch("/api/search/ai").then((r) => r.json()).then((d) => { aiSearch.enabled = !!d.enabled; }).catch(() => {});
// How many listings a set of filters would return (including the server-side description search).
async function countMatches(f) {
  if (S.partial) await S.fullReady; // counts need every home
  const keys = f.keyword && S.feed.mode !== "demo" ? await store.searchDescriptions(f.keyword) : null;
  let n = 0;
  if (f.motivated && !motivated.keys && S.feed.mode !== "demo") { motivatedKeys(f); await motivated.pending; }
  if (f.schoolGrade) await ensureSchoolGrades(f);
  await Promise.all([ensureFloodZones(f), ensurePlaces(f), ensureLastSale(f), ensurePhraseKeys(f)]);
  ensureFloodZones(f); ensurePlaces(f); ensureLastSale(f); // the second call puts the facts on the listings
  const mk = motivatedKeys(f);
  for (const l of S.listings) if (matches(l, f, S.summaries[l.ListingId], keys, mk)) n++;
  return n;
}
// Turns filters from the AI (search box or chat assistant) into the site's filters: keeps only places
// that exist in the listings, and if nothing matches every part of the request, drops the "nice to
// have" parts one at a time (description keyword first, then lot and size minimums).
// Returns { f, dropped } or null when nothing usable was understood.
async function resolveAiPatch(rawPatch) {
  const seq = ++commuteSeq;
  clearFailedFilters();
  const patch = { ...(rawPatch || {}) };
  // A filter this copy of the page doesn't know: the site was updated while the page was open (the AI on the
  // server knows the new filter). Reload once and apply the request then, instead of quietly showing every home.
  const unknown = Object.keys(patch).filter((k) => !(k in defaults()));
  if (unknown.length) {
    if (reloadForUpdate(rawPatch)) return new Promise(() => {}); // the page is reloading
    for (const k of unknown) delete patch[k]; // reloaded a moment ago already: apply what this page can
  }
  const places = searchPlaces();
  const same = (a, b) => a.toLowerCase().replace(/[^a-z0-9]/g, "") === b.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (patch.counties) { patch.counties = patch.counties.map((c) => places.counties.find((x) => same(x, c))).filter(Boolean); if (!patch.counties.length) delete patch.counties; }
  if (!Object.keys(patch).length) return null;
  const dropped = [];
  // A travel time ("within 30 minutes of downtown Miami"): load that area first, so counts include it.
  if (patch.commuteQ) {
    const r = await loadCommuteArea(patch.commuteQ, patch.commuteMin || 30, patch.commuteMode || "drive");
    if (!r) { dropped.push(`within ${patch.commuteMin || 30} min of ${patch.commuteQ}`); delete patch.commuteQ; delete patch.commuteMin; delete patch.commuteMode; }
  } else if (S.f.commuteQ) { setCommuteArea(null); drawCommute(null); }
  // Parks and traffic: if the data isn't there yet, say so instead of showing no homes.
  if (patch.parkMax != null || patch.awayBusy) {
    await ensurePlaces({ ...defaults(), ...patch });
    if (places.unavailable) {
      if (patch.parkMax != null) dropped.push("near a park (park data not available yet)");
      if (patch.awayBusy) dropped.push("away from busy roads (traffic data not available yet)");
      delete patch.parkMax; delete patch.awayBusy;
    }
  }
  if (patch.soldFrom != null || patch.soldTo != null) {
    await ensureLastSale({ ...defaults(), ...patch });
    if (!soldDataReady()) { dropped.push("last sold date (sale dates are still being gathered)"); delete patch.soldFrom; delete patch.soldTo; delete patch.soldMode; }
  }
  let f = { ...defaults(), ...patch };
  const label = (k) => chipsFor({ ...defaults(), [k]: f[k] }).map((c) => c.label)[0] || k;
  for (const k of [null, "keyword", "motivated", "lotMin", "sqftMin", "yearMin", "garageMin"]) {
    if (k) { if (f[k] == null || f[k] === "") continue; dropped.push(label(k)); f = { ...f, [k]: defaults()[k] }; }
    if (await countMatches(f)) break;
  }
  if (dropped.length && !(await countMatches(f))) { f = { ...defaults(), ...patch }; dropped.length = 0; } // relaxing didn't help: show what was asked
  return seq === commuteSeq ? { f, dropped } : null;
}
// After a reload for a site update (see resolveAiPatch): apply the AI's request that started it.
const REAPPLY = "itoured-reapply";
function reloadForUpdate(patch) {
  try {
    if (Date.now() - Number(sessionStorage.getItem(`${REAPPLY}-at`) || 0) < 10 * 60e3) return false; // never loop
    sessionStorage.setItem(`${REAPPLY}-at`, String(Date.now()));
    sessionStorage.setItem(REAPPLY, JSON.stringify(patch || {}));
  } catch { return false; }
  location.reload();
  return true;
}
async function reapplyAfterUpdate() {
  let patch = null;
  try { patch = JSON.parse(sessionStorage.getItem(REAPPLY) || "null"); sessionStorage.removeItem(REAPPLY); } catch { /* none */ }
  if (!patch) return;
  if (!document.body.classList.contains("on-search")) location.hash = "#/";
  const r = await resolveAiPatch(patch);
  if (!r) return;
  S.f = r.f;
  setFilters({ bounds: null });
  const softFor = S.f.softQ ? (S.f.softLabel || "") : "";
  showSearchNote({ ai: true, soft: softFor, understood: chipsFor(S.f).filter((c) => !("softQ" in c.clear)).map((c) => c.label), skipped: [], dropped: r.dropped,
    updated: true });
}
async function runAiSearch(text, phrase, near = null) {
  const seq = ++aiSearch.seq;
  const n = $("#nlNote");
  n.dataset.kind = "result"; n.hidden = false;
  n.innerHTML = `<p><span class="nl-spin" aria-hidden="true"></span> Reading your request…</p>`;
  try {
    const res = await fetch("/api/search/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(res.status);
    const ai = await res.json();
    if (seq !== aiSearch.seq) return; // a newer search replaced this one
    const r = await resolveAiPatch(ai.patch);
    if (seq !== aiSearch.seq) return;
    if (!r) { if (phrase.isPrompt || near?.mi) return applyPhraseSearch({ ...phrase, blocked: phrase.blocked || ai.declined }, { near }); throw new Error("nothing understood"); }
    insight.unmet = (ai.ideas || []).length ? ai.ideas : null;
    if (ai.known && insight.how) insight.how = "known";
    S.f = r.f;
    setFilters({ bounds: null, ...nearPatch(near) });
    const softFor = S.f.softQ ? (S.f.softLabel || "") : "";
    showSearchNote({ ai: true, second: !!ai.second, note: near?.note, soft: softFor, understood: chipsFor(S.f).filter((c) => !("softQ" in c.clear)).map((c) => c.label),
      skipped: [...(ai.unsupported || []).filter((w) => !softFor || w.toLowerCase() !== softFor.toLowerCase()), ...(near?.skipped || [])], dropped: r.dropped, blocked: !!ai.declined || phrase.blocked });
  } catch {
    if (seq !== aiSearch.seq) return;
    if (insight.how) insight.how = "failed";
    if (phrase.isPrompt || phrase.patch.q || near?.mi) { signal("aiFail"); applyPhraseSearch(phrase, { aiFailed: true, near }); }
    else { hideSearchNote(); setFilters({ q: text, bounds: null }); }
  }
}

// Admin: how an AI step went today, from its counts ("Working", "Partly working: 8 of 11 worked", "Failing").
// Today's tally (Florida days). With no tries yet today, that's what it says, with yesterday's tally and how the
// last try went: one old timeout isn't "Failing".
function aiTally(r, last, yesterday) {
  const ok = r?.ok || 0, failed = r?.failed || 0;
  if (!ok && !failed) {
    const y = yesterday && (yesterday.ok || yesterday.failed) ? ` · yesterday ${yesterday.ok || 0} of ${(yesterday.ok || 0) + (yesterday.failed || 0)} worked` : "";
    const lt = last ? ` · the last one ${last.ok ? "worked" : `failed (${esc(String(last.code))})`}` : "";
    return `<b>Not used yet today</b>${y}${lt}`;
  }
  const err = last && !last.ok && last.code ? `; last error: ${esc(String(last.code))}` : "";
  if (!failed) return `<b class="ai-ok">Working</b> (${ok} of ${ok} today)`;
  if (!ok) return `<b class="ai-bad">Failing</b> (0 of ${failed} worked today${err})`;
  return `<b class="ai-warn">Partly working</b> (${ok} of ${ok + failed} worked today${err})`;
}
const aiSearchLine = (s) => !s ? "" : `<p class="ai-status">AI search (first reading): ${!s.enabled ? `<b class="ai-bad">Off</b> (no AI key set)` : aiTally(s, s.lastError ? { ok: false, code: s.lastError.code } : null, s.yesterday)}${s.lastError ? ` · last error ${esc(fmtDateTime(s.lastError.at))}` : ""}. When it fails, visitors get the simpler phrase search.</p>`;
const voiceLine = (v) => !v ? "" : `<p class="ai-status">Voice notes (My tours): ${!v.enabled ? `<b class="ai-bad">Off</b> (no GROQ_API_KEY set)` : aiTally(v, v.lastCode ? { ok: false, code: v.lastCode } : null)} · at most ${v.dailyLimit} a day.</p>`;

/* ---------------- near me ---------------- */
// "Use my location" in the search box's list, or "near me" typed in it. The browser is asked only then, and the answer
// stays in this page (js/filters.js setHere): no request to iToured carries it.
const canLocate = () => !!navigator.geolocation && window.isSecureContext !== false;
let nearSeq = 0; // a newer search, or closing the note, drops an answer that comes late
/** Where the visitor is: { lat, lng, acc } or { why: "denied" | "none" }. */
function locate() {
  return new Promise((done) => {
    if (!canLocate()) { done({ why: "none" }); return; }
    const ok = (p) => done({ lat: p.coords.latitude, lng: p.coords.longitude, acc: (p.coords.accuracy || 0) / 1609.34 });
    // A precise answer first (someone standing on a street); if that takes too long (indoors), a rough one.
    navigator.geolocation.getCurrentPosition(ok, (e) => (e.code === 1 ? done({ why: "denied" })
      : navigator.geolocation.getCurrentPosition(ok, (e2) => done({ why: e2.code === 1 ? "denied" : "none" }), { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 })),
    { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 });
  });
}
const NO_PLACE = {
  denied: "iToured isn't allowed to see your location. Allow it in your browser's settings for this site, or type a city or ZIP.",
  none: "Your location couldn't be found. Try again, or type a city or ZIP.",
};
const roughNote = (p) => (p.acc > 0.5 ? `Your location is approximate (it can be off by about ${Math.max(1, Math.round(p.acc))} mi), so distances are too.` : "");
/** Asks where the visitor is, with a note while it waits. Null when a newer search took over. */
async function askNear() {
  const seq = ++nearSeq; aiSearch.seq++;
  const n = $("#nlNote");
  n.dataset.kind = "result"; n.hidden = false;
  n.innerHTML = `<button class="nl-x" type="button" data-nlclose aria-label="Dismiss">×</button><p><span class="nl-spin" aria-hidden="true"></span> <span>Finding your location…</span></p><p class="nl-caveat">If your browser asks, choose Allow. Your location stays on this device.</p>`;
  const p = await locate();
  if (seq !== nearSeq) return null;
  if (!p.why) setHere(p);
  return p;
}
const nearPatch = (near) => (near?.mi ? { nearMi: near.mi, ...(S.f.sort === defaults().sort ? { sort: "near" } : {}) } : {});
function nearNote(text) { // a short note of its own under the search box
  const n = $("#nlNote"); n.dataset.kind = "result"; n.hidden = false;
  n.innerHTML = `<button class="nl-x" type="button" data-nlclose aria-label="Dismiss">×</button><p>${esc(text)}</p>`;
}
/** "Use my location": homes around the visitor; the other filters stay, another place in the search goes. */
async function useMyLocation(miles = null) {
  const p = await askNear();
  if (!p) return;
  if (p.why) { nearNote(NO_PLACE[p.why]); return; }
  hideSearchNote();
  saveRecent(); recentVisit.qs = null;
  setFilters({ q: "", counties: [], commuteQ: "", commuteMin: null, commuteMode: "", bounds: null, nearMi: miles ?? Math.max(S.f.nearMi || 0, nearStart(p.acc)), sort: "near" });
  if (roughNote(p)) nearNote(roughNote(p));
}
let nearLayer = null, nearDrawn = "";
/** The visitor's dot on the map and the distance around it. */
function drawNear() {
  const p = S.f.nearMi != null ? here() : null, sig = p && map ? `${p.lat},${p.lng},${S.f.nearMi}` : "";
  if (sig === nearDrawn) return;
  nearLayer?.remove(); nearLayer = null; nearDrawn = sig;
  if (!sig) return;
  if (!map.getPane("here")) Object.assign(map.createPane("here").style, { zIndex: 640, pointerEvents: "none" });
  nearLayer = L.featureGroup([
    L.circle([p.lat, p.lng], { radius: S.f.nearMi * 1609.34, color: "#1a6fd4", weight: 1.5, dashArray: "5 6", fillOpacity: 0.04, interactive: false }),
    // Above the pins, or a group of homes would hide it; taps go through to them.
    L.circleMarker([p.lat, p.lng], { radius: 8, color: "#fff", weight: 3, fillColor: "#1a6fd4", fillOpacity: 1, className: "here-dot", pane: "here", interactive: false }),
  ]).addTo(map);
}
const nearChip = (c) => `<span class="chip chip-near"><select id="nearSel" aria-label="Distance from you">${[...new Set([...NEAR_MILES, S.f.nearMi])].sort((a, b) => a - b)
  .map((m) => `<option value="${m}"${m === S.f.nearMi ? " selected" : ""}>Within ${m} mi of you</option>`).join("")}</select><button type="button" data-clear='${esc(JSON.stringify(c.clear))}' aria-label="Remove filter ${esc(c.label)}"><b>✕</b></button></span>`;
/** No homes around the visitor: how far the nearest one is that fits the other filters, or null when none does. */
function nearestHome(meets) {
  const f = { ...S.f, nearMi: null }; let best = null;
  for (const l of S.listings) { if (l.AddressHidden || l.NoPin) continue; const m = milesAway(l); if (m != null && (best == null || m < best) && meets(l, f)) best = m; }
  return best;
}

function hideSearchNote() { const n = $("#nlNote"); n.hidden = true; n.dataset.kind = ""; }
function showSearchNote(r) {
  const n = $("#nlNote");
  if (r.hint) { n.dataset.kind = "hint"; n.innerHTML = `<p>Press <b>Enter</b> to search for that.</p>`; n.hidden = false; return; }
  n.dataset.kind = "result";
  const blocked = r.blocked ? `<p class="nl-warn">iToured can't search by who lives in an area or by how safe it is. Try home features, price and location instead.</p>` : "";
  n.innerHTML = `<button class="nl-x" type="button" data-nlclose aria-label="Dismiss">×</button>
    ${r.note ? `<p>${esc(r.note)}</p>` : ""}
    ${r.understood.length ? `<p><b>Searching for:</b> ${r.understood.map((u) => `<span>${esc(u)}</span>`).join(" · ")}</p>` : ""}
    ${r.updated ? `<p>iToured was just updated, so the page reloaded to apply your search.</p>` : ""}
    ${r.dropped?.length ? `<p class="nl-warn"><b>No homes matched everything, so these were left out:</b> ${r.dropped.map(esc).join("; ")}</p>` : ""}
    ${r.soft ? `<p><b>Shown first:</b> homes whose description mentions ${esc(r.soft)}. Nothing else is hidden; check each listing.</p>` : ""}
    ${r.skipped.length ? `<p class="nl-warn"><b>Couldn't apply:</b> ${r.skipped.map((s) => `<span>${esc(s)}</span>`).join("; ")}</p>` : ""}
    ${blocked}
    <p class="nl-caveat">${r.ai
      ? `AI read your request and turned it into filters${r.second ? ", taking a second, closer look at the harder parts" : ""}. It can misread things, so check the filters and adjust if needed.`
      : "Simple phrase search, not AI: it knows common requests (beds, baths, price, HOA, home type, city, popular features) and can miss or misread others. Check the filters and adjust if needed."}</p>`;
  n.hidden = false;
}

/* ---------------- optional features (on when their keys are set in Netlify) ---------------- */
// The Google Ads tag (and Reddit's pixel, when its ID is set in Netlify, for visitors from a Reddit ad): js/adtags.js.
// It loads after the page is up, never before homes; js/adtags.js says who it is skipped for.
function startAds(ads) {
  const click = adClick();
  const go = () => import("./adtags.js").then((m) => { const send = m.startAdTags(ads, click); stepsSoFar().forEach(send); onStep(send); }).catch(() => {});
  const idle = window.requestIdleCallback ? (fn) => requestIdleCallback(fn, { timeout: 3000 }) : (fn) => setTimeout(fn, 1000);
  idle(go);
}
async function initOptionalFeatures() {
  let feat = {};
  try { feat = await (await fetch("/api/features")).json(); } catch { /* off */ }
  S.features = feat;
  if (feat?.alerts && location.hash === "#/saved") renderSaved(); // the email alerts switch
  if (!canTalk()) $("[data-tour-live]")?.remove();
  else saidWaiting();
  if (toursUI) toursUI.then((t) => t.redrawVoice()).catch(() => {}); // notes opened before this answered
  startAds(feat.ads);
  if (!feat.commute) {
    if (S.f.commuteQ) setFilters({ commuteQ: "", commuteMin: null, commuteMode: "" });
    return;
  }
  $("#commuteDd").hidden = false;
  $("#commuteForm").addEventListener("submit", (e) => {
    e.preventDefault();
    applyCommute($("#commuteQ").value.trim(), Number($("#commuteMin").value), $("#commuteMode").value);
  });
  $("#commuteClear").addEventListener("click", () => { commuteSeq++; $("#commuteNote").textContent = ""; $("#commuteQ").value = ""; setFilters({ commuteQ: "", commuteMin: null, commuteMode: "" }); });
  // A shared link or reload with a commute search: load its area again (cached on the server).
  if (S.f.commuteQ) applyCommute(S.f.commuteQ, S.f.commuteMin || 30, S.f.commuteMode || "drive", { quiet: true });
}

// The travel-time area for a commute filter set by the search box or chat. Returns the area, or null.
let commuteSeq = 0;
async function loadCommuteArea(q, minutes, mode) {
  const seq = commuteSeq;
  try {
    const res = await fetch(`/api/commute?${new URLSearchParams({ q, min: String(minutes), mode })}`, { signal: AbortSignal.timeout(15000) });
    const r = await res.json();
    if (seq !== commuteSeq || !res.ok || r.error || !r.rings) return null;
    setCommuteArea(r.rings);
    drawCommute(r);
    $("#commuteQ").value = q; $("#commuteMin").value = String(minutes); $("#commuteMode").value = mode;
    $("#commuteNote").textContent = `Around ${r.place.label}. Typical travel times without traffic; rush hour can take much longer. Routing by OpenRouteService.`;
    return r;
  } catch { return null; }
}

async function applyCommute(q, minutes, mode, { quiet = false } = {}) {
  const seq = ++commuteSeq;
  const note = $("#commuteNote");
  const setNote = (text, err) => { note.textContent = text; note.classList.toggle("is-error", !!err); };
  if (q.length < 3) { setNote("Type an address or place.", true); return; }
  $("#commuteQ").value = q; $("#commuteMin").value = String(minutes); $("#commuteMode").value = mode;
  setNote("Finding homes within reach…");
  let r;
  try {
    const res = await fetch(`/api/commute?${new URLSearchParams({ q, min: String(minutes), mode })}`);
    r = await res.json();
  } catch { r = { error: "The travel-time service didn't answer. Please try again." }; }
  if (seq !== commuteSeq) return;
  if (r.error) {
    setNote(r.error, true);
    if (quiet) setFilters({ commuteQ: "", commuteMin: null, commuteMode: "" });
    return;
  }
  setNote(`Around ${r.place.label}. Typical travel times without traffic; rush hour can take much longer. Routing by OpenRouteService.`);
  setCommuteArea(r.rings);
  drawCommute(r);
  closeDropdowns();
  setFilters({ commuteQ: q, commuteMin: minutes, commuteMode: mode, bounds: null });
  if (commuteLayer && mapVisible()) frameSearch(commuteLayer.getBounds(), 20);
}

let commuteLayer = null;
function drawCommute(r) {
  if (commuteLayer) { commuteLayer.remove(); commuteLayer = null; }
  if (!r || !map) return;
  const poly = L.polygon(r.rings.map((ring) => ring.map(([x, y]) => [y, x])), { color: "#0e6b5c", weight: 2, fillOpacity: 0.07, interactive: false });
  const pin = L.circleMarker([r.place.lat, r.place.lng], { radius: 7, color: "#fff", weight: 2, fillColor: "#0e6b5c", fillOpacity: 1 }).bindTooltip(r.place.label);
  commuteLayer = L.featureGroup([poly, pin]).addTo(map);
}

/* ---------------- events ---------------- */
function wireEvents() {
  // Dropdown open/close
  for (const dd of $$(".dd")) {
    const btn = $(".pill", dd);
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = !dd.classList.contains("is-open");
      closeDropdowns();
      dd.classList.toggle("is-open", open);
      btn.setAttribute("aria-expanded", String(open));
      if (open) fitDropdown($(".dd-panel", dd));
    });
    $(".dd-panel", dd).addEventListener("click", (e) => e.stopPropagation());
  }
  $$(".dd-foot .see-homes").forEach((b) => b.addEventListener("click", closeDropdowns));
  document.addEventListener("click", closeDropdowns);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeDropdowns(); closeDrawer(); } });

  // Generic inputs
  const onInput = (e) => {
    const el = e.target;
    if (!el.name) return;
    // The same controls exist in the top bar and the Filters panel: read the group that changed.
    const box = el.closest("#moreForm, #filterbar");
    if (el.name === "type") return setFilters({ types: $$("[name=type]:checked", box).map((i) => i.value) });
    if (el.name === "county") return setFilters({ counties: $$("[name=county]:checked", box).map((i) => i.value) });
    if (el.type === "checkbox") return setFilters({ [el.name]: el.checked });
    if (el.name === "keyword") return setFilters({ keyword: el.value.trim() });
    if (el.name === "schoolGrade" || el.name === "schoolLevel" || el.name === "viewKind") return setFilters({ [el.name]: el.value });
    if (el.classList.contains("lot-in")) {
      const v = parseLot(el.value);
      if (Number.isNaN(v)) { toast("Enter a lot size like 5,000 (square feet) or 0.5 (acres)"); syncControls(); return; }
      return setFilters({ [el.name]: v });
    }
    if (el.classList.contains("money")) {
      const v = parseMoney(el.value);
      if (el.value.trim() && v == null) { toast("Enter an amount like 450k, $1.2M or 3,000"); syncControls(); return; }
      return setFilters({ [el.name]: v });
    }
    if (el.type === "number" && (el.validity.rangeOverflow || el.validity.rangeUnderflow || el.validity.badInput)) {
      toast(el.validationMessage); syncControls(); return;
    }
    const v = el.value === "" ? null : Number(el.value);
    setFilters({ [el.name]: Number.isFinite(v) ? v : null });
  };
  $("#filterbar").addEventListener("change", onInput);
  $("#moreForm").addEventListener("change", onInput);
  // Must / Optional: a ticked feature is a must by default; Optional ones don't remove homes, they rank them.
  for (const k of OPT_KEYS) {
    const label = $(`#moreForm input[type=checkbox][name="${k}"]`)?.closest(".check");
    if (!label) continue;
    label.insertAdjacentHTML("beforeend", `<span class="mo" data-mo="${k}" role="group" aria-label="Must have or optional" hidden><button type="button" data-mo-v="must" aria-pressed="true">Must</button><button type="button" data-mo-v="opt" aria-pressed="false">Optional</button></span>`);
  }
  $("#moreForm").addEventListener("click", (e) => {
    const b = e.target.closest("[data-mo-v]"); if (!b) return;
    e.preventDefault(); e.stopPropagation(); // inside the checkbox's label: don't untick it
    const k = b.closest(".mo").dataset.mo, opt = optKeys(S.f);
    if (b.dataset.moV === "opt") opt.add(k); else opt.delete(k);
    setFilters({ opt: [...opt].join(",") });
  });
  // While a thumb moves: the Price button and the price chart follow it (the homes update on release).
  wireRanges((patch) => setFilters(patch), (key, lo, hi) => {
    countWhileSliding(key, lo, hi);
    if (key !== "price") return;
    const on = lo != null || hi != null, s = $("[data-label=price]");
    s.textContent = on ? `${lo != null ? shortMoney(lo) : "Any"} – ${hi != null ? shortMoney(hi) : "Any"}` : "Price";
    s.closest(".pill").classList.toggle("is-set", on);
    drawHistogram(lo, hi);
  }, () => S.f);
  // Tidy typed amounts ("450k" → "$450,000") when leaving the field.
  document.addEventListener("focusout", (e) => { if (e.target.classList?.contains("money")) setTimeout(syncControls, 0); });
  $("#moreForm").addEventListener("submit", (e) => e.preventDefault());

  for (const seg of $$("[data-seg]")) {
    seg.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      const key = seg.dataset.seg;
      const v = b.dataset.v;
      setFilters({ [key]: key === "stories" || key === "floorPos" || key === "soldMode" ? v : v === "" ? null : Number(v) });
    });
  }

  // (When GEMINI_API_KEY is set, requests the phrase search can't fully handle are read by AI.)
  // The search box takes a place (filters as you type) or a plain-English request such as
  // "3 beds, no HOA, pool under 500k" (applied when you press Enter). See js/nlsearch.js.
  // (While the full file loads, a place that isn't in the first homes may still be in the rest.)
  const searchRoute = (r, text) => routeSearch(r, text, { ai: aiSearch.enabled, finds: () => S.partial || S.listings.some((l) => placeMatches(l, text)) });
  let qTimer;
  $("#q").addEventListener("input", (e) => {
    clearTimeout(qTimer); nearSeq++; qTyping = !!e.target.value.trim();
    const text = e.target.value.trim();
    qTimer = setTimeout(() => {
      if (nearMe(text)) { showSearchNote({ hint: true }); return; }
      const live = parseSearch(text, searchPlaces());
      if (searchRoute(live, text) !== "text") { showSearchNote({ hint: true }); return; }
      hideSearchNote();
      setFilters({ q: text, bounds: null });
    }, 250);
  });
  $("#emptyLookup").addEventListener("click", (e) => { S.lookupAddress = e.currentTarget.dataset.address || ""; });
  $("#searchForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    clearTimeout(qTimer);
    let text = $("#q").value.trim(); // (read first: the box is refilled when the full file arrives)
    qTyping = false;
    nearSeq++;
    if (S.partial) { // place names need every home: wait for the full file
      $("#q").blur(); $("#resultCount").textContent = "Loading all homes…";
      await S.fullReady;
      $("#q").value = text;
    }
    if (text) { noteSearch(text); startRecent(); }
    hideRecent();
    $("#q").blur(); // closes the phone keyboard so the results show (a later tap on the box lists recent searches)
    if (location.hash.startsWith("#/home")) location.hash = "#/";
    // "near me": the browser says where that is; the rest of the words are read as always (and only the rest goes to the AI).
    let me = nearMe(text), near = null, r = parseSearch(me ? me.rest : text, searchPlaces());
    if (me?.vague && (r.patch.q || r.patch.commuteQ || r.patch.counties)) { me = null; r = parseSearch(text, searchPlaces()); } // "Stuart, 10 mile radius" isn't around the visitor
    if (me) {
      text = me.rest;
      insight.how = "phrase";
      const only = !r.isPrompt && !r.patch.q && !r.left.length; // "homes near me" and nothing else
      const timed = me.minutes ? [`${me.minutes} min from you (showing homes by distance instead)`] : [];
      if (only && !timed.length) { await useMyLocation(me.miles); return; }
      if (r.patch.q || r.patch.commuteQ) near = { mi: null, skipped: ["near me (your search names another place)"] };
      else {
        const p = await askNear();
        if (!p) return;
        near = p.why ? { mi: null, skipped: ["near me"], note: NO_PLACE[p.why] } : { mi: me.miles || nearStart(p.acc), skipped: timed, note: roughNote(p) };
      }
      if (only) { applyPhraseSearch(r, { near }); return; }
    }
    // Requests the phrase search can't fully handle go to the AI (when it's switched on); a plain
    // place name, or a request it understood completely, never does.
    const route = searchRoute(r, text);
    if (text) insight.how = route;
    if (route === "ai") { runAiSearch(text, r, near); return; }
    if (route === "phrase" || near) applyPhraseSearch(r, { near });
    else { hideSearchNote(); setFilters({ q: text, bounds: null }); }
    saveRecent(); // pressing search is a deliberate search: list it in Recent right away, not 2.5 s later
  });
  // Saved and recent searches: tapping the search box lists them (even with a search already in it); typing
  // narrows them to the ones that match; tapping one puts its filters back; the star saves or un-saves it.
  const q = $("#q");
  let recentHide;
  q.addEventListener("focus", () => { clearTimeout(recentHide); showRecent(); });
  q.addEventListener("click", () => { if ($("#recentPop").hidden) showRecent(); });
  q.addEventListener("input", () => showRecent(q.value));
  q.addEventListener("keydown", (e) => { if (e.key === "Escape") hideRecent(); });
  // It stays open while the keyboard is in the box or in the list, and closes when it leaves both.
  const pop = $("#recentPop"), leaving = () => { clearTimeout(recentHide); recentHide = setTimeout(() => { if (document.activeElement !== q && !pop.contains(document.activeElement)) hideRecent(); }, 150); };
  q.addEventListener("blur", leaving);
  pop.addEventListener("focusout", leaving);
  pop.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); q.focus(); hideRecent(); } });
  // pointerdown (before the box loses focus) so a tap on a search isn't lost.
  $("#recentPop").addEventListener("pointerdown", (e) => e.preventDefault());
  $("#nearBtn").hidden = !canLocate();
  if (innerWidth <= 480) { const t = innerWidth > 350 ? "City, ZIP or “3 beds”" : "City or ZIP"; $("#q").placeholder = (isEs && translate(t)) || t; } // the longer example doesn't fit next to "Near me"
  $("#nearBtn").addEventListener("click", () => { hideRecent(); useMyLocation(); });
  $("#recentPop").addEventListener("click", (e) => {
    if (e.target.closest("[data-near]")) { hideRecent(); q.blur(); useMyLocation(); return; }
    if (e.target.closest("[data-recent-clear]")) { clearRecentSearches(); recentVisit.qs = null; renderRecentStrip(); showRecent(q.value === S.f.q ? "" : q.value); return; }
    const star = e.target.closest("[data-star-qs]");
    if (star) {
      const keys = pop.contains(document.activeElement), qs = star.dataset.starQs; // (the list is drawn again: the keyboard stays on this star)
      toggleSavedSearch(qs); showRecent(q.value === S.f.q ? "" : q.value);
      if (keys) ($$("[data-star-qs]", pop).find((x) => x.dataset.starQs === qs) || q).focus();
      return;
    }
    const b = e.target.closest("[data-run-qs], [data-run-text]");
    if (!b) return;
    hideRecent();
    if (b.dataset.runText != null) { q.value = b.dataset.runText; $("#searchForm").requestSubmit(); return; }
    q.blur();
    runSavedSearch(b.dataset.runQs);
  });
  $("#saveSearchBtn").addEventListener("click", () => { const qs = searchQuery(); if (qs) toggleSavedSearch(qs); });
  $("#recentStrip").addEventListener("click", (e) => {
    const b = e.target.closest("[data-run-qs], [data-run-text]");
    if (!b) return;
    if (b.dataset.runText != null) { q.value = b.dataset.runText; $("#searchForm").requestSubmit(); return; }
    runSavedSearch(b.dataset.runQs);
  });
  $("#nlNote").addEventListener("click", (e) => { if (e.target.closest("[data-nlclose]")) { nearSeq++; hideSearchNote(); } });
  $("#sort").addEventListener("change", (e) => setFilters({ sort: e.target.value }));

  const reset = () => {
    commuteSeq++; aiSearch.seq++; nearSeq++; clearTimeout(qTimer);
    $("#commuteQ").value = $("#commuteNote").textContent = "";
    startRecent(); S.f = defaults(); S.group = null; hideSearchNote(); setFilters({});
  };
  $("#retryFilters").addEventListener("click", () => { clearFailedFilters(); renderResults(); });
  $("#resetBtn").addEventListener("click", reset);
  $("#drawerReset").addEventListener("click", reset);
  document.addEventListener("click", (e) => { if (e.target.closest("[data-action=reset]")) reset(); });

  $("#chips").addEventListener("click", (e) => {
    const c = e.target.closest("[data-clear], [data-group-clear]"); if (!c) return;
    if (c.hasAttribute("data-group-clear")) { clearGroup(); return; }
    setFilters(JSON.parse(c.dataset.clear));
  });

  $("#chips").addEventListener("change", (e) => {
    if (e.target.id !== "nearSel") return;
    setFilters({ nearMi: Number(e.target.value) });
    $("#nearSel")?.focus({ preventScroll: true }); // (the chips are drawn again)
  });

  $("#moreBtn").addEventListener("click", openDrawer);
  $$("#drawer [data-close]").forEach((el) => el.addEventListener("click", closeDrawer));

  $("#boundsToggle").addEventListener("change", (e) => setFilters({ bounds: e.target.checked ? boundsArr() : null }, { fromMap: true }));
  $("#mobileMapBtn").addEventListener("click", () => {
    // While a map group is open, this button says "☰ List 5 homes" and lists that group.
    if (fanOpen) { $("#fanList").click(); return; }
    const on = $("#view-search").classList.toggle("show-map");
    if (on) { window.scrollTo(0, 0); step("map"); }
    mapBtnLabel();
    setTimeout(() => { if (on) { map?.invalidateSize(); flushMarkers(); if (needsFit) fitToResults(); } }, 50);
  });

  // Cards: save button + hover sync with map
  document.addEventListener("click", (e) => {
    const b = e.target.closest(".save-btn"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const on = store.toggleSaved(b.dataset.id);
    S.saved = store.getSaved();
    $$(`.save-btn[data-id="${b.dataset.id}"]`).forEach((x) => { x.setAttribute("aria-pressed", String(on)); x.setAttribute("aria-label", on ? "Remove from saved" : "Save home"); x.classList.toggle("pop", on); });
    toast(on ? (S.user || !store.savesFollowAccount() ? "Saved to your homes" : "Saved. Sign in to keep it on every device.") : "Removed from saved homes");
    updateSavedBadge();
    if (on) { step("save"); setTimeout(() => engaged("save"), 1500); }
    if (location.hash === "#/saved") renderSaved();
  });
  // "Toured this home?" on a card: straight to the review form, without leaving the list.
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-toured]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const l = S.byId.get(b.dataset.toured);
    if (l) openReviewForm({ ...l, onReviewChange: () => (location.hash === "#/saved" ? renderSaved() : renderResults()) });
  });
  $("#cards").addEventListener("mouseover", (e) => hot(e.target.closest(".card")?.dataset.id));
  $("#cards").addEventListener("mouseleave", () => hot(null));

  // Auth modal
  $("#authForm").addEventListener("submit", async (e) => {
    if (e.submitter?.value !== "ok") { $("#authModal").close(); return; }
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await store.signIn({ displayName: fd.get("displayName"), email: fd.get("email") });
      signedIn();
    } catch (err) { $("#authStatus").textContent = err.message; }
  });
  $("#contactForm").addEventListener("submit", submitContact);
  $("#problemForm")?.addEventListener("submit", submitReport);
  $("#authModal").addEventListener("close", () => { if (!S.user) authThen = null; });
}

// A filter menu never runs past the screen (or under the phone's tab bar): it scrolls inside, and its
// "See N homes" button stays in view at the bottom.
function fitDropdown(panel) {
  panel.style.maxHeight = ""; panel.classList.remove("is-tall");
  const tabs = $(".tabbar"), shown = tabs && getComputedStyle(tabs).display !== "none";
  const room = (shown ? tabs.getBoundingClientRect().top : innerHeight) - panel.getBoundingClientRect().top - 8;
  if (panel.offsetHeight <= room) return;
  panel.style.maxHeight = `${Math.max(200, Math.round(room))}px`; panel.classList.add("is-tall"); panel.scrollTop = 0;
}
function closeDropdowns() {
  $$(".dd.is-open").forEach((d) => { d.classList.remove("is-open"); $(".pill", d).setAttribute("aria-expanded", "false"); });
}
let lastFocus;
function openDrawer() {
  lastFocus = document.activeElement;
  $("#drawer").hidden = false;
  $("#drawer .drawer-head .iconbtn").focus();
}
function closeDrawer() {
  if ($("#drawer").hidden) return;
  $("#drawer").hidden = true;
  lastFocus?.focus?.();
}
function observeSearchbar() {
  const sb = $(".searchbar");
  // Phones: once you scroll into the results, the sticky bar keeps only the search box and filter
  // row, so the "Searching for" note and the filter chips don't cover the list. Back at the top
  // they show again.
  let ticking = false;
  window.addEventListener("scroll", () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const y = window.scrollY, on = document.body.classList.contains("sb-compact");
      document.querySelector("#view-detail .crumbs")?.classList.toggle("stuck", y > 8);
      if (!on && y > 140) document.body.classList.add("sb-compact");
      else if (on && y < 30) document.body.classList.remove("sb-compact");
    });
  }, { passive: true });
  let sbH = -1;
  new ResizeObserver(() => {
    const h = sb.offsetHeight;
    if (h !== sbH) { sbH = h; document.documentElement.style.setProperty("--searchbar-h", h + "px"); }
    // After the next frame, so the map's size is read once the page has been laid out (not in between).
    requestAnimationFrame(() => {
      map?.invalidateSize();
      if (pendingMarkers && mapVisible()) scheduleMarkers(...pendingMarkers); // e.g. a phone turned to a wider screen
      if (needsFit) fitToResults();
    });
  }).observe(sb);
}

/* ---------------- auth ---------------- */
document.addEventListener("click", (e) => { if (e.target.closest("[data-signin]")) { e.preventDefault(); requireAuth(() => {}); } });
let authThen = null;
function requireAuth(then, why = "") {
  if (S.user) return then();
  authThen = then;
  step("signinOpen");
  $("#authForm").reset();
  $("#authStatus").textContent = "";
  $("#authWhy").textContent = why;
  $("#authWhy").hidden = !why;
  $("#authModal").showModal();
  showSignIn();
}
async function showSignIn() {
  $("#authForm").hidden = store.isRemote() && !store.authConfig().devLogin;
  if (!store.authReady()) { // the service didn't answer when the page loaded: ask again now
    $("#authStatus").textContent = "One moment…";
    await store.connect();
    if (!$("#authModal").open) return;
    if (S.user) { $("#authModal").close(); if (authThen) { const fn = authThen; authThen = null; fn(); } return; } // they were signed in all along
    if (!store.authReady()) { $("#authStatus").textContent = "Sign-in isn't working right now. Please try again in a minute."; return; }
    $("#authStatus").textContent = "";
  }
  const cfg = store.authConfig();
  // Browser-only demo, or local testing: show the simple name/email form.
  $("#authForm").hidden = store.isRemote() && !cfg.devLogin;
  if (store.isRemote() && cfg.googleClientId) renderGoogleButton(cfg.googleClientId);
  else if (store.isRemote() && !cfg.devLogin) $("#authStatus").textContent = "Sign-in is being set up and will be available shortly.";
}
function signedIn() {
  step("signedIn");
  if (store.takeNewAccount()) step("signup");
  $("#authModal").close();
  toast(`Signed in as ${S.user?.displayName || "you"}`);
  if (authThen) { const fn = authThen; authThen = null; fn(); }
}

// "Sign in with Google" via Google Identity Services. Google shows its own account picker;
// we receive an ID token and the server verifies it before starting a session.
let gsiLoad;
function loadGsi() {
  gsiLoad ||= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = resolve;
    s.onerror = () => { gsiLoad = null; reject(new Error("Couldn't reach Google. Check your connection and try again.")); };
    document.head.append(s);
  });
  return gsiLoad;
}
let gsiReady = false;
async function renderGoogleButton(clientId) {
  const el = $("#gsiButton");
  el.innerHTML = `<span class="muted">Loading Google sign-in…</span>`;
  try {
    await loadGsi();
    if (!gsiReady) {
      google.accounts.id.initialize({
        client_id: clientId,
        ux_mode: "popup",
        callback: async ({ credential }) => {
          $("#authStatus").textContent = "Signing you in…";
          try { await store.signInWithGoogle(credential); signedIn(); }
          catch (err) { $("#authStatus").textContent = err.message; }
        },
      });
      gsiReady = true;
    }
    el.innerHTML = "";
    google.accounts.id.renderButton(el, { theme: "outline", size: "large", shape: "pill", text: "continue_with", logo_alignment: "left", width: 300 });
  } catch (err) {
    el.innerHTML = "";
    $("#authStatus").textContent = err.message;
  }
}
const reviewsOffFor = store.reviewsOffFor; // a seller asked for no reviews

// Reviews that were never posted (js/store.js strandedReviews): say so, and offer to post them.
let strandedClosed = false;
function renderStranded() {
  const el = $("#stranded"), r = !strandedClosed && store.strandedReviews()[0];
  el.hidden = !r;
  if (!r) return;
  el.innerHTML = `<p><b>Your review wasn't posted.</b> <span>Something went wrong on our side when you reviewed this home:</span> <span translate="no">${esc(r.address)}</span></p>
    <div><button class="btn" type="button" id="strandedPost">Check it and post</button><button class="linkbtn" type="button" id="strandedDrop">Delete it</button>
    <button class="stranded-x" type="button" id="strandedClose" aria-label="Close">✕</button></div>`;
  $("#strandedClose").onclick = () => { strandedClosed = true; el.hidden = true; };
  $("#strandedDrop").onclick = () => { if (!confirm(translated("Delete this review? It was never posted."))) return; store.dropStranded(r.id); renderStranded(); };
  $("#strandedPost").onclick = () => {
    const l = S.byId.get(r.listingId), z = r.postalCode || homeKey(r.address)?.slice(-5) || null;
    const { ratings = {}, observations, positives, positivesNote } = r;
    openReviewForm({ ...(l || { ListingId: r.listingId, UnparsedAddress: r.address, StreetAddress: r.address.split(",")[0], PostalCode: z }), onReviewChange: route }, null, {
      fields: { tourType: r.tour.type, tourDate: r.tour.date, title: r.title, body: r.body || "", pros: r.pros || "", cons: r.cons || "", match: r.match, worth: r.worth, tags: r.tags || [],
        ...Object.fromEntries(Object.entries(ratings).map(([k, v]) => [`rate-${k}`, String(v)])) },
      extra: { observations, positives, positivesNote },
      onPosted: () => { store.dropStranded(r.id); renderStranded(); },
    });
  };
}

document.addEventListener("click", () => { $("#account")?.classList.remove("open"); $("#acctBtn")?.setAttribute("aria-expanded", "false"); });
function renderAccount() {
  const el = $("#account");
  if (S.user) {
    const initials = S.user.displayName.split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();
    const face = S.user.picture
      ? `<img class="avatar" src="${esc(S.user.picture)}" alt="" referrerpolicy="no-referrer" title="${esc(S.user.email || "")}">`
      : `<span class="avatar" title="${esc(S.user.email || "")}">${esc(initials)}</span>`;
    el.innerHTML = `<button class="avatar-btn" id="acctBtn" type="button" aria-haspopup="true" aria-expanded="false" aria-label="Account menu">${face}</button>
      <div class="acct-menu" id="acctMenu">${S.user.isAdmin ? `<a class="linkbtn admin-link" href="#/admin">Admin</a>` : ""}<button class="linkbtn" id="signOut" type="button">Sign out</button></div>`;
    $("#signOut").onclick = async () => {
      if (toursUI) await toursUI.then((t) => t.finishVoice()).catch(() => {}); // a voice note still being written down
      toast(await store.signOut() ? "Signed out" : "Signed out on this page, but we couldn't reach the server to finish. Keep the page open until you're back online.");
    };
    const setOpen = (on) => { el.classList.toggle("open", on); $("#acctBtn")?.setAttribute("aria-expanded", String(on)); };
    $("#acctBtn").onclick = (e) => { e.stopPropagation(); setOpen(!el.classList.contains("open")); };
    $("#acctMenu").onclick = () => setOpen(false);
  } else {
    el.innerHTML = `<button class="btn btn-ghost" id="signIn" type="button">Sign in</button>`;
    $("#signIn").onclick = () => requireAuth(() => {});
  }
}

/* ---------------- map ---------------- */
// Basemap: Esri World Street Map (free with attribution, no key). If its tiles
// keep failing, fall back to OpenStreetMap's standard tiles.
// (CARTO's basemaps were dropped: they now require an API key.)
function addBasemap(m) {
  const esri = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
    attribution: 'Tiles &copy; <a href="https://www.esri.com/">Esri</a> &mdash; Esri, HERE, Garmin, USGS, NGA, EPA, USDA, NPS',
    maxZoom: 19, keepBuffer: 4, // a wider ring of tiles kept around the view: fewer blank edges while dragging
  }).addTo(m);
  let errors = 0;
  esri.on("tileerror", () => {
    if (++errors !== 6) return;
    m.removeLayer(esri);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19, keepBuffer: 4,
    }).addTo(m);
  });
}
// Keep the search area independent of the moving viewport. In particular,
// "Search as I move" can narrow the list to just one home or even none.
let searchView = null;
function syncMapReset() {
  if (!searchView) return;
  const { center, zoom } = searchView;
  // Leaflet rounds pan offsets to whole pixels.
  $("#resetMapView").hidden = map.getZoom() === zoom &&
    map.project(center, zoom).distanceTo(map.project(map.getCenter(), zoom)) <= 1;
}

function resetMapView() {
  if (!searchView) return;
  // A zoom animation can otherwise finish after the reset and undo it.
  if (map._animatingZoom) { map.once("zoomend", resetMapView); return; }
  closePhotoFan();
  markerLayer.unspiderfy?.();
  map.closePopup();
  ownMove = false;
  map.setView(searchView.center, searchView.zoom, { animate: false });
  map.getContainer().focus({ preventScroll: true });
}

// Use the same symmetric padding and projected center as Leaflet fitBounds.
// A wider search can leave a closer view in place until Reset view is tapped.
function frameSearch(bounds, padding, maxZoom = map.getMaxZoom(), keepCloser = false) {
  const zoom = Math.min(map.getBoundsZoom(bounds, false, L.point(padding * 2, padding * 2)), maxZoom);
  const sw = map.project(bounds.getSouthWest(), zoom), ne = map.project(bounds.getNorthEast(), zoom);
  searchView = { center: map.unproject(sw.add(ne).divideBy(2), zoom), zoom };
  if (!keepCloser || zoom >= map.getZoom()) map.setView(searchView.center, zoom);
  syncMapReset();
}

// Fit the map to the current results. Skipped while the map is hidden (phones),
// because Leaflet can't size a hidden map; it runs again when the map is shown.
let needsFit = false;
function fitToResults() {
  if (!map) return;
  const el = $("#map");
  if (!el.offsetWidth || !el.offsetHeight) { needsFit = true; return; }
  needsFit = false;
  map.invalidateSize();
  if (!S.results.some((l) => !l.NoPin)) return;
  if (S.f.nearMi != null && here()) { frameSearch(L.latLng(here().lat, here().lng).toBounds(S.f.nearMi * 1609.34 * 2), 8); return; }
  // A number may be a house number in progress. Only frame a complete ZIP
  // with actual matches, ignoring stray street numbers when setting Reset view.
  const query = (S.f.q || "").trim();
  let rows = S.results.filter((l) => !l.NoPin);
  if (/^\d+$/.test(query)) {
    if (query.length !== 5) return;
    rows = rows.filter((l) => String(l.PostalCode || "").slice(0, 5) === query);
    if (!rows.length) return;
  }
  // With no place in the search, frame South Florida (Homestead to Port St. Lucie) instead of
  // zooming out to every listing in the state. Homes elsewhere are still there if you pan or search.
  if (!S.f.q && !S.f.counties.length) {
    const [s, w, n, e] = SITE.focusBounds;
    const local = rows.filter((l) => l.Latitude >= s && l.Latitude <= n && l.Longitude >= w && l.Longitude <= e);
    if (local.length) rows = local;
  }
  // A few listings carry a wrong MLS map point (a Palm Beach home near Pensacola): frame where the homes really are.
  rows = mapCore(rows);
  // One address (or a building's few units) zooms in close; anything bigger stops at street level.
  const close = S.f.q && rows.length <= 5;
  const bounds = L.latLngBounds(rows.map((l) => [l.Latitude, l.Longitude])), maxZoom = close ? 17 : 14;
  // Never zoom out while matching homes are already on screen (the owner, Dec 20: picking Palm Beach County while
  // looking at Boca must keep Boca). The map moves out only when nothing that matches is in view.
  const view = map.getBounds();
  frameSearch(bounds, 40, maxZoom, rows.some((l) => view.contains([l.Latitude, l.Longitude])));
}
/** The homes without far-away strays: drops points much farther from the middle than nearly all the others. */
function mapCore(rows) {
  if (rows.length < 8) return rows;
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const lat = med(rows.map((l) => l.Latitude)), lng = med(rows.map((l) => l.Longitude));
  const km = (l) => 111 * Math.hypot(l.Latitude - lat, (l.Longitude - lng) * Math.cos((lat * Math.PI) / 180));
  const d = rows.map(km), sorted = [...d].sort((x, y) => x - y);
  const limit = Math.max(25, 3 * sorted[Math.floor(sorted.length * 0.9)]);
  const core = rows.filter((l, i) => d[i] <= limit);
  return core.length ? core : rows;
}
let map, markerLayer, markers = new Map(), galleryMaps = [];
// Grouping distance in screen pixels per zoom (see the cluster layer in initMap).
const clusterRadius = (zoom) => { const z = Math.round(zoom); return z <= 12 ? 50 : z === 13 ? 36 : z === 14 ? 24 : 18; };
function initMap() {
  if (!window.L) { // map library failed to load: keep search usable without it
    $("#map").innerHTML = `<p class="muted" style="padding:20px">Map unavailable.</p>`;
    map = null; return;
  }
  // Smooth zoom (the owner, Dec 21): quarter steps, so a trackpad swipe or a mouse wheel glides instead of jumping a
  // whole level at a time; the + / − buttons still move one level.
  map = L.map("map", {
    zoomControl: true, preferCanvas: false,
    zoomSnap: 0.25, zoomDelta: 1, wheelPxPerZoomLevel: 110, wheelDebounceTime: 25,
  }).setView(SITE.mapCenter, SITE.mapZoom);
  window.__itMap = map; // (browser tests read the view)
  addBasemap(map);
  searchView = { center: map.getCenter(), zoom: map.getZoom() };
  $("#resetMapView span").textContent = isEs ? "Vista inicial" : "Reset view";
  $("#resetMapView").addEventListener("click", resetMapView);
  map.on("moveend", syncMapReset);
  // On phones the cluster layer drops pins the moment they leave the screen, which also closes their card. A
  // building's list is sized to the map's height so the card and its pin always fit on screen together.
  const setMapH = () => map.getContainer().style.setProperty("--map-h", `${map.getSize().y}px`);
  setMapH();
  map.on("resize", setMapH);
  // Any card taller than the map (a home card on a short phone) scrolls inside itself instead, for the same reason.
  if (!L.Popup.prototype._fitsMap) {
    const layout = L.Popup.prototype._updateLayout;
    L.Popup.prototype._updateLayout = function () {
      if (this._map) this.options.maxHeight = Math.max(140, this._map.getSize().y - 130);
      layout.call(this);
    };
    L.Popup.prototype._fitsMap = true;
  }
  // When a group fans out, each home gets the slot that keeps the lines from its real spot short, so no two
  // lines cross (the map library hands out slots in an arbitrary order).
  if (L.MarkerCluster && !L.MarkerCluster.prototype._fanOrdered) {
    const spiderfy = L.MarkerCluster.prototype._animationSpiderfy;
    L.MarkerCluster.prototype._animationSpiderfy = function (children, positions) {
      try {
        const m = this._group._map;
        positions = roomForPrices(positions, m.latLngToLayerPoint(this._latlng), m.getSize());
        const order = fanOrder(children.map((c) => m.latLngToLayerPoint(c.getLatLng())), positions);
        positions = order.map((j) => positions[j]);
      } catch { /* keep the library's order */ }
      return spiderfy.call(this, children, positions);
    };
    L.MarkerCluster.prototype._fanOrdered = true;
  }
  // Phones: tapping a home in an open group shows the small card at the bottom (openFanDock), not the pop-up card,
  // which would cover the whole group.
  if (!L.Marker.prototype._fanDock) {
    const open = L.Marker.prototype._openPopup;
    L.Marker.prototype._openPopup = function (e) {
      if (isPhone() && fanOpen && fanPins.includes(this)) { L.DomEvent.stop(e); openFanDock(this); return; }
      if (this.stackIds && !this.stackFocus && openPhotoFan(this)) { L.DomEvent.stop(e); return; }
      open.call(this, e);
    };
    L.Marker.prototype._fanDock = true;
  }
  // Cluster nearby pins so tens of thousands of listings stay fast. Far out (a city or more on screen) nearby
  // pins are grouped; from neighborhood zoom in, only pins that would sit on top of each other are (about a
  // price pin's height apart), so the map shows each home and groups mean "these overlap". Homes at the same
  // spot (units of one building) share one building pin at every zoom.
  markerLayer = (L.markerClusterGroup
    ? L.markerClusterGroup({
        chunkedLoading: true, maxClusterRadius: clusterRadius, showCoverageOnHover: false,
        chunkProgress: (processed, total) => { if (processed >= total && total === markersExpect && markersDone) { const f = markersDone; markersDone = null; f(); } },
        spiderfyOnMaxZoom: false, zoomToBoundsOnClick: false, spiderfyDistanceMultiplier: 2.2,
        spiderLegPolylineOptions: { weight: 0, opacity: 0 }, // replaced by lines from each home's real spot
        iconCreateFunction: (c) => L.divIcon({ className: "pin-icon", html: `<div class="pin-cluster">${c.getAllChildMarkers().reduce((n, m) => n + (m.options.homes || 1), 0).toLocaleString("en-US")}</div>`, iconSize: [0, 0] }),
      })
    : L.layerGroup()).addTo(map);
  // Tapping a group fans its pins out in place at the current zoom. Only a big group (too many pins to fan out
  // readably, with prices on them) zooms in, and only as far as it takes to split it.
  const fanMax = () => (isPhone() ? 12 : 20);
  // One handler owns activation at every zoom, including the last zoom level.
  markerLayer.on?.("clusterclick clusterkeypress", (e) => {
    if (e.type === "clusterkeypress" && e.originalEvent?.key !== "Enter") return;
    const c = e.layer;
    if (markersLoading) return; // pins are still being added (a moment): fanning out now breaks the map library
    if (markerLayer._spiderfied === c) markerLayer.unspiderfy(); // tapping the fan's (faded) center closes it
    else if (c.getChildCount() <= fanMax() || map.getZoom() >= map.getMaxZoom()) {
      if (!openPhotoFan(c)) c.spiderfy();
    }
    else c.zoomToBounds({ padding: [40, 40] });
  });
  // While a group is fanned out, the other pins fade so the fanned ones stand out. Each fanned pin gets a dot on
  // its home's real spot and a line to it, so the true locations stay visible. Ways back: the "✕ Close group"
  // button at the top of the map, a tap on the map, or Esc.
  // A double-click starts with a single click. Give Leaflet time to recognize
  // the zoom before treating it as a tap outside the cards.
  let closeTap;
  map.on("click", () => {
    const group = photoGroup;
    if (!group) return;
    clearTimeout(closeTap);
    closeTap = setTimeout(() => { if (photoGroup === group) closePhotoFan(); }, 320);
  });
  map.on("dblclick zoomstart", () => clearTimeout(closeTap));
  map.on("dragstart", () => closePhotoFan());
  map.on("resize zoomend", resizePhotoFan);
  const fanBar = $("#fanBar");
  let fanSpots = null;
  markerLayer.on?.("spiderfied", (e) => {
    e.markers.forEach((m) => m._icon?.classList.add("is-fanned"));
    fanSpots?.remove();
    fanSpots = L.layerGroup(e.markers.flatMap((m) => {
      const real = m._preSpiderfyLatlng || m.getLatLng();
      return [
        L.polyline([real, m.getLatLng()], { color: "#0f5f4c", weight: 1.5, opacity: 0.7, interactive: false }),
        L.circleMarker(real, { radius: 4.5, weight: 2, color: "#fff", fillColor: "#0f5f4c", fillOpacity: 1, interactive: false }),
      ];
    })).addTo(map);
    $("#map").classList.add("fan-on");
    // "☰ List N homes": the homes in this group (a building pin holds several), for showing them in the list.
    const fanned = new Set(e.markers);
    fanIds = [...markers].filter(([, m]) => fanned.has(m)).map(([id]) => id);
    $("#fanList").textContent = listNLabel(fanIds.length);
    if (fanBar) fanBar.hidden = false;
    fanPins = e.markers;
    fanOpen = true; mapBtnLabel(); step("mapGroup");
    keepOnMap(fanPins.map((m) => m.getLatLng()));
  });
  markerLayer.on?.("unspiderfied", (e) => {
    e.markers.forEach((m) => m._icon?.classList.remove("is-fanned"));
    fanSpots?.remove(); fanSpots = null;
    $("#map").classList.remove("fan-on");
    if (fanBar) fanBar.hidden = true;
    fanOpen = false; closeFanDock(); fanPins = [];
    mapBtnLabel();
  });
  $("#fanClose")?.addEventListener("click", () => { closePhotoFan(true); map.closePopup(); markerLayer.unspiderfy?.(); });
  // Only this group's homes in the list (a "Map group" chip shows all again). Not saved with the search.
  $("#groupFull")?.addEventListener("click", clearGroup);
  // Phones, on the map while a group is open or listed: back to the list of every home.
  $("#mapFull")?.addEventListener("click", () => {
    closePhotoFan(); map.closePopup(); markerLayer.unspiderfy?.(); fanOpen = false;
    if (S.group) clearGroup();
    mapBtnLabel();
    if ($("#view-search").classList.contains("show-map")) $("#mobileMapBtn").click();
    window.scrollTo(0, 0);
  });
  $("#fanList")?.addEventListener("click", () => {
    if (!fanIds.length) return;
    S.group = new Set(fanIds);
    closePhotoFan();
    map.closePopup(); markerLayer.unspiderfy?.();
    fanOpen = false; // the group closes with an animation: the phone button below must not read it as still open
    renderResults({ fitMap: false });
    if ($("#view-search").classList.contains("show-map")) $("#mobileMapBtn").click(); // phones: show the list
    $(".list-wrap")?.scrollTo?.(0, 0); window.scrollTo(0, 0);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (photoGroup) { closePhotoFan(true); return; }
    if (!markerLayer._spiderfied) return;
    if (!$("#fanDock").hidden) closeFanDock(); else markerLayer.unspiderfy();
  });
  const zoomClass = () => $("#map").classList.toggle("zoomed-out", map.getZoom() < 12);
  map.on("zoomend", zoomClass); zoomClass();
  // "Search as I move the map": only real moves of a visible map. On phones the map is hidden when
  // the list is shown, and a hidden map reports a zero-size area that would empty the list.
  map.on("moveend", () => { if (ownMove) { ownMove = false; return; } if (S.f.bounds && mapVisible()) setFilters({ bounds: boundsArr() }, { fromMap: true }); });
  // "View on iToured map": pins near the edge are redrawn as the map moves, so keep the home's highlight.
  map.on("moveend zoomend", () => setTimeout(() => {
    if (mapFocusId && location.hash.startsWith("#/map/")) $(pinSel(mapFocusId))?.classList.add("is-hot");
  }, 0));
}
function mapVisible() { const el = $("#map"); return !!(el && el.offsetWidth > 0 && el.offsetHeight > 0); }
function boundsArr() {
  if (!map) return null;
  const b = map.getBounds();
  return [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map((n) => +n.toFixed(5));
}
function pinPrice(p) { return p >= 1e6 ? `$${(p / 1e6).toFixed(p >= 1e7 ? 0 : 1)}M` : `$${Math.round(p / 1e3)}K`; }

// Pins are drawn after the list is on screen, and on phones only once the map is opened: building
// tens of thousands of pins is the slowest part of a search. The latest request wins.
let pendingMarkers = null, markerFrame = 0, markersLoading = false;
function scheduleMarkers(rows, fit) {
  if (!map) return;
  // On a hidden phone map the full feed can replace the starter rows before
  // the first draw. Keep the requested fit, unless a map view now takes priority.
  const queuedFit = pendingMarkers?.[1] && !S.f.bounds && !location.hash.startsWith("#/map/");
  pendingMarkers = [rows, fit || !!queuedFit];
  cancelAnimationFrame(markerFrame);
  // Checked after the list has been drawn: measuring the map right after the cards are written would make the
  // browser lay out the whole page an extra time before the homes show. On phones the map is usually closed;
  // flushMarkers() then runs when it's opened.
  markerFrame = requestAnimationFrame(() => setTimeout(() => { if (mapVisible()) flushMarkers(); }, 0));
}
/** Draws pins still waiting to be drawn. Returns true if it drew them. */
function flushMarkers() {
  cancelAnimationFrame(markerFrame);
  if (!pendingMarkers || !map) return false;
  const [rows, fit] = pendingMarkers;
  pendingMarkers = null;
  renderMarkers(rows.filter((l) => !l.NoPin), fit); // a wrong MLS map point gets no pin
  return true;
}
const markerCache = new Map(); // ListingId -> { l, key, m }: pins reused while the home is unchanged
let drawnRows = [];
function renderMarkers(rows, fit) {
  if (!map) return;
  // Back from a home opened out of an open group: the same homes are on the map, so the group (and its card) stays.
  if (fanOpen && !fit && rows.length === drawnRows.length && rows.every((l, i) => l === drawnRows[i])) return;
  // Zooming with "Search as I move" can replace surrounding pins. Keep the
  // selection only while every original listing still matches and is unchanged.
  if (photoGroup) {
    const visible = new Set(rows);
    if (fit || !photoGroup.homes.every((home) => visible.has(home))) closePhotoFan();
  }
  drawnRows = rows;
  markerLayer.unspiderfy?.(); // a fanned-out group can't stay open while its pins are replaced
  // The cluster layer puts pins up a few at a time, and clearing it doesn't stop a batch that isn't all in yet: a search
  // made in the first seconds kept thousands of pins that don't match. What's left of that batch becomes nothing to add.
  if (markersLoading && markerBatch && markerLayer.addLayers) { markerBatch.fill(L.layerGroup()); markerBatch.push(markerBatch[0]); }
  markerLayer.clearLayers(); markers.clear();
  if (focusPin) { focusPin.remove(); focusPin = null; }
  const batch = [];
  // Homes at the same point (a condo building's units, within a few meters): one pin with a list of them.
  for (const group of groupBySpot(rows)) {
    if (group.length > 1) { const m = stackMarker(group); batch.push(m); for (const l of group) markers.set(l.ListingId, m); continue; }
    const l = group[0];
    const reviewed = !!S.summaries[l.ListingId];
    const pending = l.demo.StandardStatus !== "Active";
    const key = `${l.ListPrice}|${reviewed}|${pending}`;
    const cached = markerCache.get(l.ListingId);
    if (cached && cached.l === l && cached.key === key) { batch.push(cached.m); markers.set(l.ListingId, cached.m); continue; }
    const icon = L.divIcon({
      className: "pin-icon",
      html: `<div class="pin ${reviewed ? "has-reviews" : ""} ${pending ? "is-pending" : ""}" data-id="${l.ListingId}" data-ids="${l.ListingId}">${pinPrice(l.ListPrice)}</div>`,
      iconSize: [0, 0],
    });
    const m = L.marker([l.Latitude, l.Longitude], { icon, homeId: l.ListingId, riseOnHover: true, keyboard: true, title: l.UnparsedAddress })
      .bindPopup(() => `<div class="map-pop">${cardHTML(l, { compact: true })}</div>`, { closeButton: false, offset: [0, -6], autoPanPaddingTopLeft: [12, 64], autoPanPaddingBottomRight: [12, 24] })
      .on("mouseover", () => hot(l.ListingId, false))
      .on("mouseout", () => hot(null, false));
    batch.push(m);
    markers.set(l.ListingId, m);
    markerCache.set(l.ListingId, { l, key, m });
  }
  // The cluster layer adds pins in chunks; the "View on iToured map" home is marked once they're all in.
  const done = () => {
    markersLoading = false;
    if (mapFocusId) { if (location.hash.startsWith("#/map/")) setTimeout(markHomeOnMap, 0); else mapFocusId = null; }
  };
  markersLoading = true;
  markerBatch = batch;
  if (markerLayer.addLayers) { markersDone = done; markersExpect = batch.length; markerLayer.addLayers(batch); if (markersDone === done && !markerLayer._map) done(); }
  else { batch.forEach((m) => m.addTo(markerLayer)); done(); }
  if (fit && rows.length) fitToResults();
}
let markerBatch = null, markersDone = null, markersExpect = -1; // called by the cluster layer when the last chunk of this batch is in
// The pin that holds a home (its own, or its building's).
const pinSel = (id) => `.pin[data-ids~="${String(id).replace(/[^\w-]/g, "")}"]`;
// Same point on the map (about a meter): the units of one building.
const POP_OPTS = { closeButton: false, offset: [0, -6], maxWidth: 320, autoPanPaddingTopLeft: [12, 64], autoPanPaddingBottomRight: [12, 24] };
/** One pin for several homes at the same point: the lowest price and "+N"; its card lists them all. */
function stackMarker(group) {
  const homes = [...group].sort((a, b) => a.ListPrice - b.ListPrice);
  const ids = homes.map((l) => l.ListingId);
  const key = homes.map((l) => `${l.ListingId}:${l.ListPrice}:${!!S.summaries[l.ListingId]}:${l.demo.StandardStatus}`).join("|");
  const cacheKey = `stack:${ids.join(" ")}`;
  const cached = markerCache.get(cacheKey);
  if (cached && cached.key === key) return cached.m;
  const reviewed = homes.some((l) => S.summaries[l.ListingId]);
  const icon = L.divIcon({
    className: "pin-icon",
    html: `<div class="pin pin-stack ${reviewed ? "has-reviews" : ""}" data-id="${ids[0]}" data-ids="${ids.join(" ")}">${pinPrice(homes[0].ListPrice)}<b>+${homes.length - 1}</b></div>`,
    iconSize: [0, 0],
  });
  const m = L.marker([homes[0].Latitude, homes[0].Longitude], { icon, riseOnHover: true, keyboard: true, homes: homes.length,
    title: stackTitle(homes) });
  m.stackIds = ids;
  m.bindPopup(() => stackPopupHTML(m), POP_OPTS)
    .on("popupclose", () => { m.stackFocus = null; })
    .on("mouseover", () => hot(ids[0], false))
    .on("mouseout", () => hot(null, false));
  markerCache.set(cacheKey, { key, m });
  return m;
}
/** Homes share a pin when the MLS gives them the exact same map point. Usually that is one building, but for
 *  some complexes the MLS uses one point for several buildings; then the street numbers differ. */
function oneAddress(homes) {
  const keys = new Set(homes.filter((l) => !l.AddressHidden && l.StreetAddress)
    .map((l) => l.StreetAddress.toLowerCase().split(/\s+/).slice(0, 2).join(" ")));
  return keys.size <= 1;
}
function stackTitle(homes) { return `${homes.length} homes at this ${oneAddress(homes) ? "address" : "spot"}`; }
/** A building pin's card: the list of its homes, or one home's card with a way back to the list. */
function stackPopupHTML(m) {
  const homes = m.stackIds.map((id) => S.byId.get(id)).filter(Boolean);
  const focus = m.stackFocus && S.byId.get(m.stackFocus);
  if (focus) {
    return `<div class="map-pop"><button class="linkbtn stack-back" type="button" data-stack-back>← All ${homes.length} homes here</button>${cardHTML(focus, { compact: true })}</div>`;
  }
  return `<div class="map-pop stack-pop"><p class="stack-title"><b>${stackTitle(homes)}</b></p>${oneAddress(homes) ? "" : '<p class="muted stack-sub">The MLS gives these homes one map point, often one point for a whole complex. Each shows its own address.</p>'}<p class="muted stack-sub">Cheapest first. Tap one to see it.</p>
    <div class="stack-list">${homes.map((l) => `<button class="stack-row${l.demo.StandardStatus !== "Active" ? " is-pending" : ""}" type="button" data-stack-pick="${l.ListingId}">
      <span class="stack-price">${fmt$(l.ListPrice)}${S.summaries[l.ListingId] ? ' <span class="star">★</span>' : ""}${l.demo.StandardStatus !== "Active" ? ' <span class="stack-pend">Pending</span>' : ""}</span>
      <span class="stack-facts facts">${factsHTML(l, "card")}</span>
      <span class="stack-addr">${esc(l.AddressHidden ? placeOf(l) || "Florida" : l.StreetAddress)}</span></button>`).join("")}</div></div>`;
}
document.addEventListener("click", (e) => {
  const pick = e.target.closest("[data-stack-pick]"), back = e.target.closest("[data-stack-back]");
  if (!pick && !back) return;
  const popup = map?._popup, m = popup?._source;
  if (!m?.stackIds) return;
  e.preventDefault();
  m.stackFocus = pick ? pick.dataset.stackPick : null;
  popup.setContent(stackPopupHTML(m));
  popup.update();
  hot(m.stackFocus || m.stackIds[0]);
});
function hot(id, scroll = false) {
  if (!id && dockAt >= 0) id = dockHomes[dockAt][0].ListingId; // the small card's home stays highlighted
  $$(".pin.is-hot, .card.is-hot").forEach((e) => e.classList.remove("is-hot"));
  // The home opened with "View on iToured map" stays highlighted while you hover other pins.
  if (mapFocusId && location.hash.startsWith("#/map/")) $(pinSel(mapFocusId))?.classList.add("is-hot");
  if (!id) return;
  $(pinSel(id))?.classList.add("is-hot");
  const c = $(`#cards .card[data-id="${id}"]`);
  c?.classList.add("is-hot");
  if (scroll) c?.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

/* ---------------- cards ---------------- */
// Listing page: how the home is built, near the top (MLS fields, plus the county's year built).
function constructionType(text) {
  const t = String(text || "").toLowerCase();
  const block = /\bcbs\b|block|concrete|masonry|\bicf\b|poured/.test(t), frame = /frame|wood/.test(t), steel = /steel/.test(t);
  if (block && frame) return "Concrete block & frame";
  if (block) return "Concrete block (CBS)";
  if (frame) return "Wood frame";
  if (steel) return "Steel";
  return null;
}
function structureHTML(l) {
  const d = l.demo, p = l.Parcel;
  if (l.PropertyType === "Land") return "";
  const type = constructionType(d.Construction);
  const year = d.YearBuilt || p?.YearBuilt;
  const age = year ? new Date().getFullYear() - year : null;
  const county = p?.YearBuilt && (p.YearBuilt !== d.YearBuilt || (p.EffectiveYearBuilt && p.EffectiveYearBuilt !== p.YearBuilt))
    ? `<small class="muted">County: built ${p.YearBuilt}${p.EffectiveYearBuilt && p.EffectiveYearBuilt !== p.YearBuilt ? `, effective ${p.EffectiveYearBuilt}` : ""}</small>` : "";
  const loading = isMls(l) && !S.details.get(l.ListingId)?.fields;
  const items = [
    ["Construction", type ? `${esc(type)}${d.Construction && !type.toLowerCase().includes(d.Construction.trim().toLowerCase()) ? `<small class="muted">${esc(d.Construction)}</small>` : ""}` : (loading ? `<span class="muted">Loading…</span>` : `<span class="muted">Not listed</span>`)],
    ["Year built", year ? `${year}${age >= 0 ? ` <span class="muted">· ${age} yr${age === 1 ? "" : "s"} old</span>` : ""}${county}` : `<span class="muted">Not listed</span>`],
    d.Roof && ["Roof", esc(d.Roof)],
    (d.StormProtection || d.ImpactWindows) && ["Storm protection", esc(d.StormProtection || "Impact windows")],
    d.Windows && !d.StormProtection && ["Windows", esc(d.Windows)],
    d.Foundation && ["Foundation", esc(d.Foundation)],
    d.StoriesTotal && [l.PropertyType === "Condo" ? "Stories (building)" : "Stories", d.StoriesTotal],
  ].filter(Boolean);
  return `<section class="section structure" id="structure"><h2>Construction</h2>
    <div class="structure-grid">${items.map(([k, v]) => `<div data-f="${HL_FACT[k] || ""}"><small>${k}</small><div>${v}</div></div>`).join("")}</div>
    <p class="muted structure-src">${isEs
      ? `Según el anuncio${county ? " y los registros del condado" : ""}. Confírmelo con una inspección, y con inspecciones de mitigación de viento y de cuatro puntos para el seguro.`
      : `From the listing${county ? " and county records" : ""}. Confirm with an inspection, and a wind-mitigation and four-point inspection for insurance.`}</p></section>`;
}

// Listing page: price cuts and price per sq ft vs. the area, in plain numbers.
function sellerSignalsHTML(l) {
  const d = l.demo, items = [], cut = cutPct(l);
  const diff = l.areaDiff != null ? `<b>${l.areaDiff > 0 ? "+" : ""}${l.areaDiff}%</b>` : "";
  if (isEs) {
    if (cut >= 1) items.push(`Rebaja de <b>${cut.toFixed(1)}%</b> desde el precio original de ${fmt$(d.OriginalListPrice)}`);
    if (d.DaysOnMarket != null) items.push(`<b>${d.DaysOnMarket}</b> día${d.DaysOnMarket === 1 ? "" : "s"} en el mercado`);
    if (l.areaDiff != null) items.push(`${fmt$(l.ListPrice / l.LivingArea)}/pie² frente a la mediana de ${fmt$(l.areaMedian.ppsf)} en ${esc(l.areaMedian.by)} (${diff})`);
  } else {
  if (cut >= 1) items.push(`Price cut <b>${cut.toFixed(1)}%</b> from the original ${fmt$(d.OriginalListPrice)}`);
  if (d.DaysOnMarket != null) items.push(`<b>${d.DaysOnMarket}</b> day${d.DaysOnMarket === 1 ? "" : "s"} on market`);
  if (l.areaDiff != null) items.push(`${fmt$(l.ListPrice / l.LivingArea)}/sqft vs. ${fmt$(l.areaMedian.ppsf)} median for ${esc(l.PropertyType.toLowerCase())} homes in ${esc(l.areaMedian.by)} (${diff})`);
  }
  if (!items.length) return "";
  return `<p class="seller-signals" title="Calculated by iToured from the listing's prices and other active listings nearby">${items.join(" · ")}</p>`;
}

function badgesFor(l) {
  const d = l.demo, b = [];
  if (d.StandardStatus === "Pending") b.push(`<span class="badge badge-pending">Pending</span>`);
  else if (d.StandardStatus === "Active Under Contract") b.push(`<span class="badge badge-pending">Under contract</span>`);
  if (d.Auction) b.push(`<span class="badge badge-auction" title="Sold at auction: the price may be an opening bid">Auction</span>`);
  const open = openThisWeek(d.OpenHouse);
  if (open) b.push(`<span class="badge badge-open">Open ${slotDay(open, d.OpenHouse.tz, LOCALE, { short: true })} ${slotTime(open, d.OpenHouse.tz)}</span>`);
  if (d.DaysOnMarket <= 7) b.push(`<span class="badge badge-new">New · ${d.DaysOnMarket === 0 ? "today" : d.DaysOnMarket + "d"}</span>`);
  const cut = cutPct(l);
  if (d.PriceReduced || cut >= 1) b.push(`<span class="badge badge-reduced" title="Down ${cut.toFixed(1)}% from the original list price">↓ ${shortMoney(d.OriginalListPrice - l.ListPrice)}${cut >= 1 ? ` · ${Math.round(cut)}%` : ""}</span>`);
  if (belowZip(l)) b.push(`<span class="badge badge-below" title="Price per sq ft is ${-l.areaDiff}% below the median for ${esc(l.PropertyType)} homes in ${esc(l.areaMedian.by)}">${-l.areaDiff}% below area</span>`);
  return b.slice(0, 3).join("");
}

// Real, crawlable address for a listing (same scheme as netlify/lib/seo.mjs listingPath). Clicks
// stay inside the app: see the a.card handler below.
const slugify = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 90);
const listingHref = (l) => l.Source === "mls"
  ? `/homes/${l.ListingId}-${slugify(l.AddressHidden ? `${l.City} fl ${l.PostalCode}` : `${l.StreetAddress} ${l.City} fl ${l.PostalCode}`)}`
  : `#/home/${l.ListingId}`;
document.addEventListener("click", (e) => {
  const a = e.target.closest("a.card[data-id], a.fd-card[data-id], a.pf-link[data-id]");
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (e.target.closest("button")) return; // save button etc. handle themselves
  e.preventDefault();
  location.hash = `#/home/${a.dataset.id}`;
});

// Show both units on the property page and land cards.
const lotDetail = sq => esc(lotUnits(sq, isEs));
// Beds/baths/size for homes; lot size for land (and anything without a house on it).
const lotText = sq => sq ? `<b class="lot-both">${lotDetail(sq)}</b>` : null;
function factsHTML(l, where) {
  const lot = lotText(l.demo.LotSizeSquareFeet);
  if (l.PropertyType === "Land" || (!l.BedroomsTotal && !l.LivingArea)) return lot ? `<span class="lot-pair">${lot}</span>` : `<span>${l.demo.LotSizeListedAcres != null ? "Lot size unclear" : "Vacant land"}</span>`;
  const b = where === "detail" ? ["beds", "baths"] : ["bd", "ba"];
  const n = (v) => (v == null ? `<b title="${isEs ? "No indicado en el anuncio" : "Not given in the listing"}">n/a</b>` : `<b>${v}</b>`);
  const units = l.PropertyType === "Multi-Family" && l.demo?.Units > 1 ? `<span><b>${l.demo.Units}</b> units</span>` : "";
  const total = units && l.BedroomsTotal != null && where === "detail" ? " total" : "";
  return `${units}<span data-f="bedsMin">${n(l.BedroomsTotal)} ${b[0]}${total}</span><span data-f="bathsMin">${n(l.BathroomsTotalInteger)} ${b[1]}${total}</span><span data-f="sqftMin">${l.LivingArea ? `<b>${fmtN(l.LivingArea)}</b>` : n(null)} sqft</span>`;
}

// Condo unit floor: "3 of 8", with "top floor" / "ground floor" (listing page); "floor 3" on cards.
function floorFact(l) {
  const fl = floorInfo(l);
  if (fl?.conflict) return `${fl.conflict} <span class="muted">· ${isEs ? `el edificio figura con ${l.demo.StoriesTotal} piso${l.demo.StoriesTotal > 1 ? "s" : ""}` : `building listed as ${l.demo.StoriesTotal} stor${l.demo.StoriesTotal > 1 ? "ies" : "y"}`}</span>`;
  if (!fl?.floor) return "";
  const where = fl.ground ? (isEs ? "planta baja" : "ground floor") : fl.top ? (isEs ? "último piso" : "top floor") : "";
  return `${fl.floor}${fl.of ? ` ${isEs ? "de" : "of"} ${fl.of}` : ""}${where ? ` <span class="muted">· ${where}</span>` : ""}`;
}

function cardHTML(l, { compact = false, note = "" } = {}) {
  const s = S.summaries[l.ListingId];
  const saved = S.saved.has(l.ListingId);
  const rating = s
    ? `<span class="rating-mini"><span class="star">★</span>${s.avg.toFixed(1)} <span class="n">· ${s.count} tour${s.count > 1 ? "s" : ""}</span></span>`
    : compact || l.CommentsOff || reviewsOffFor(l.ListingId, l.MlsNumber, store.homeKeyOf(l)) ? `<span class="no-reviews">No tour reviews yet</span>`
      : `<button class="toured-btn" type="button" data-toured="${esc(l.ListingId)}">Toured this home?</button>`;
  return `<a class="card" href="${listingHref(l)}" data-id="${l.ListingId}">
    <div class="card-media">${cardMedia(l)}<div class="badges">${badgesFor(l)}</div>
      ${compact ? "" : `<button class="save-btn" type="button" data-id="${l.ListingId}" aria-pressed="${saved}" aria-label="${saved ? "Remove from saved" : "Save home"}">${HEART}</button>`}
    </div>
    <div class="card-body">
      <div class="price">${fmt$(l.ListPrice)}${l.demo.PriceReduced && !compact ? `<s>${fmt$(l.demo.OriginalListPrice)}</s>` : ""}${compact ? "" : `<span class="est-pay" title="Estimated monthly cost: ${S.f.payDown ?? 20}% down, ${S.f.payRate ?? PAY_DEFAULTS.rate}% 30-yr, plus est. taxes, insurance and HOA${l.demo.LotRent ? " and lot rent" : ""}${l.demo.HoaMissing ? " (HOA not given in the listing, not included)" : hoaOdd(l) ? " (the HOA fee in the listing looks wrong, not included)" : ""}${l.demo.LotRentMissing ? " (lot rent not given in the listing, not included)" : ""}">Est. ${fmt$(monthlyCost(l, { down: S.f.payDown, rate: S.f.payRate }).total)}${hoaUnknown(l) || l.demo.LotRentMissing ? "+" : ""}/mo</span>`}</div>
      ${note}<div class="facts">${factsHTML(l, "card")}${compact ? "" : `<span>${esc(l.PropertyType)}${l.PropertyType === "Condo" && l.demo.UnitFloor ? `<span class="card-floor" data-f="floorPos"> · floor ${l.demo.UnitFloor}</span>` : ""}</span>`}</div>
      ${!compact && optScores.has(l.ListingId) ? `<span class="opt-tag${optScores.get(l.ListingId) ? "" : " none"}" title="Optional features this home has">${optScores.get(l.ListingId)}/${optKeys(S.f).size} optional</span>` : ""}
      ${!compact && S.f.softQ && soft.q === S.f.softQ && soft.keys?.has(l.ListingId) ? `<span class="mention-tag" title="The listing description mentions it. Check the listing.">Mentions ${esc(S.f.softLabel || "your request")}</span>` : ""}
      ${l.NoPin && !compact ? `<span class="mention-tag nopin-tag" title="The map location in this listing doesn't match its address">Not on the map</span>` : ""}
      ${S.f.nearMi != null && awayText(l) ? `<p class="near-mi">${PIN_SVG}<span>${awayText(l)}</span></p>` : ""}
      <p class="addr">${esc(l.UnparsedAddress)}</p>
      ${isMls(l) ? `<p class="courtesy">${mlsMark()}<span>Courtesy of ${esc(l.ListOfficeName)}</span></p>` : ""}
      ${compact ? `<div style="margin-top:6px">${rating}</div>`
        : `<div class="card-foot">${rating}${isMls(l) ? "" : `<span class="office" title="${esc(l.ListOfficeName)}">${esc(l.ListOfficeName)}</span>`}</div>`}
    </div>
  </a>`;
}

// MLS listings show their primary photo; homes without one (and demo data) show satellite imagery.
function cardMedia(l) {
  if (!l.primaryPhotoUrl) return satelliteThumb(l, { fallback: houseSVG(l) });
  return `<div class="card-photo">
    <div class="sat-fallback">${houseSVG(l)}</div>
    <div class="ph-track"><img src="${esc(l.primaryPhotoUrl)}" alt="Photo of ${esc(l.AddressHidden ? l.City : l.StreetAddress)}" loading="lazy" decoding="async"
      onerror="this.closest('.card-photo').classList.add('photo-failed')"></div>
    ${l.photoCount > 1 ? `<button class="ph-nav prev" type="button" data-ph="-1" aria-label="Previous photo" hidden>‹</button><button class="ph-nav next" type="button" data-ph="1" aria-label="Next photo">›</button>
    <span class="photo-count">${l.photoCount} photos</span>` : ""}
  </div>`;
}

// Card photos: a sideways strip that follows the finger (native scroll snapping), or arrows on
// computers. The full photo list is fetched (same request as the listing page, cached the same way)
// the first time someone touches or points at a card's photo, then added to the strip.
// The list and the map can show the same home. Share only in-flight requests.
// S.details, invalidated when the feed changes, owns the photo list.
const photoRequests = new Map();
async function cardPhotoList(id) {
  const cached = S.details.get(id)?.fields?.photos;
  if (cached?.length) return cached;
  if (photoRequests.has(id)) return photoRequests.get(id);
  const request = detailsNow(id).then((r) => {
    if (!r || r.gone || !S.byId.has(id)) return null;
    const { Parcel, ...fields } = r;
    S.details.set(id, { ...S.details.get(id), at: Date.now(), fields });
    return fields.photos;
  }).catch(() => null).finally(() => photoRequests.delete(id));
  photoRequests.set(id, request);
  return request;
}
/** Fills a card's strip with all its photos (once). Resolves to the strip, or null. */
async function fillCardPhotos(media) {
  if (media.dataset.filled) return media.querySelector(".ph-track");
  const id = media.closest(".card, .pf-home")?.dataset.id; const l = id && S.byId.get(id);
  if (!l || !media.querySelector(".ph-nav")) return null;
  if (media._filling) return media._filling;
  media._filling = (async () => {
    const list = await cardPhotoList(id);
    const track = media.querySelector(".ph-track");
    if (!list?.length || !track || !media.isConnected) { media._swipedEarly = false; return null; }
    const first = list[0].medium || list[0].url;
    const rest = (first === l.primaryPhotoUrl ? list.slice(1) : list).slice(0, 40);
    const source = media.closest(".pf-home") ? "data-src" : "src";
    track.insertAdjacentHTML("beforeend", rest.map((p, i) => `<img ${source}="${esc((source === "data-src" && p.thumb) || p.medium || p.url)}" alt="Photo ${i + 2} of ${esc(l.AddressHidden ? l.City : l.StreetAddress)}" loading="lazy" decoding="async">`).join(""));
    media.dataset.filled = "1";
    media.dataset.total = String(track.children.length);
    // The finger already swiped left while the list was loading: finish that swipe.
    if (media._swipedEarly && track.children.length > 1) track.scrollTo({ left: track.clientWidth, behavior: "smooth" });
    media._swipedEarly = false;
    updateCardPhoto(media);
    return track;
  })().finally(() => { media._filling = null; });
  return media._filling;
}
function updateCardPhoto(media) {
  const track = media.querySelector(".ph-track"); if (!track) return;
  const n = track.children.length, i = Math.round(track.scrollLeft / (track.clientWidth || 1));
  const prev = media.querySelector(".ph-nav.prev"), next = media.querySelector(".ph-nav.next"), count = media.querySelector(".photo-count");
  if (prev) prev.hidden = i <= 0;
  if (next) next.hidden = media.dataset.filled ? i >= n - 1 : false;
  if (media.closest(".pf-home")) {
    for (let k = Math.max(1, i - 1); k <= i + 1; k++) {
      const img = track.children[k];
      if (img?.dataset.src) { img.src = img.dataset.src; delete img.dataset.src; }
    }
  }
  if (count && media.dataset.filled) count.textContent = `${i + 1} / ${n}`;
}
// Start loading the photos as soon as a finger or pointer reaches the photo, so the strip is
// ready by the time the swipe happens.
document.addEventListener("pointerdown", (e) => { const m = e.target.closest(".card-photo"); if (m) fillCardPhotos(m); }, { passive: true, capture: true });
document.addEventListener("pointerover", (e) => { const m = e.target.closest(".card-photo"); if (m && e.pointerType === "mouse" && !m.closest(".pf-home")) fillCardPhotos(m); }, { passive: true });
// A left swipe that ends before the photos have loaded is remembered and finished when they arrive.
document.addEventListener("touchstart", (e) => { const m = e.target.closest(".card-photo"); if (m && !m.closest(".pf-home") && e.touches.length === 1) { m._x0 = e.touches[0].clientX; m._y0 = e.touches[0].clientY; } }, { passive: true });
document.addEventListener("touchend", (e) => {
  const m = e.target.closest(".card-photo"); if (!m || m.dataset.filled || m._x0 == null) return;
  const t = e.changedTouches[0], dx = t.clientX - m._x0, dy = t.clientY - m._y0;
  if (dx < -40 && Math.abs(dx) > Math.abs(dy)) m._swipedEarly = true;
  m._x0 = null;
}, { passive: true });
document.addEventListener("scroll", (e) => {
  const t = e.target; if (!(t instanceof Element) || !t.classList.contains("ph-track")) return;
  const m = t.closest(".card-photo"); if (!m) return;
  if (!m.dataset.filled) fillCardPhotos(m);
  cancelAnimationFrame(m._raf); m._raf = requestAnimationFrame(() => updateCardPhoto(m));
}, { passive: true, capture: true });
document.addEventListener("click", async (e) => {
  const b = e.target.closest(".card-photo .ph-nav"); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  slidePhoto(b.closest(".card-photo"), Number(b.dataset.ph));
}, true);
async function slidePhoto(media, direction) {
  const track = await fillCardPhotos(media);
  if (!track || !media.isConnected) return;
  track.scrollBy({ left: direction * track.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
}
// On a fan card a horizontal gesture always belongs to the photo, even on the
// first swipe, when there may still be only one image in the strip.
function wireFanPhoto(card) {
  const track = card.querySelector(".ph-track"), media = card.querySelector(".card-photo");
  if (!track || !media.querySelector(".ph-nav")) return;
  track.tabIndex = 0;
  track.setAttribute("role", "group");
  track.setAttribute("aria-label", isEs ? "Fotos de la propiedad" : "Property photos");
  media.querySelector(".photo-count").setAttribute("aria-live", "polite");
  track.addEventListener("dragstart", (e) => e.preventDefault());
  let start;
  track.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    track.setPointerCapture(e.pointerId);
    start = e;
  });
  track.addEventListener("pointerup", (e) => {
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = e.clientX - start.clientX, dy = e.clientY - start.clientY;
    start = null;
    if (Math.abs(dx) > Math.max(24, Math.abs(dy))) slidePhoto(media, dx < 0 ? 1 : -1);
  });
  track.addEventListener("pointercancel", () => { start = null; });
  media.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    slidePhoto(media, e.key === "ArrowRight" ? 1 : -1);
  });
}

// Keyword search: descriptions live on the server, so ask it which listings match, then re-render.
const kw = { q: "", keys: null, pending: null };
// Listings with motivated-seller wording in the description (fetched once per feed version, when used).
const motivated = { version: null, keys: null, pending: null };
function motivatedKeys(f = S.f) {
  if (!f.motivated || S.feed.mode === "demo") return null;
  if (motivated.version === S.feed.version) return motivated.keys;
  motivated.version = S.feed.version; motivated.keys = null;
  const p = motivated.pending = store.searchDescriptionsAny(MOTIVATED_PHRASES).then((keys) => {
    if (motivated.pending !== p) return;
    motivated.failed = !keys; motivated.keys = keys || new Set();
    renderResults();
  });
  return null;
}

const DATA_NAMES = { school: "school grades", flood: "flood zones", places: "park and road data", sold: "sale dates" };
// FEMA flood zones (/api/flood), loaded the first time "Not in a flood zone" is used. The feed has no
// flood zone, so this fills in demo.FloodZone ("X" outside FEMA's special flood hazard areas).
// Applied again whenever the listings file is replaced (as are parks, roads and sale dates below).
const flood = { pending: null, loaded: false, zones: null, appliedTo: null };
function ensureFloodZones(f = S.f) {
  if ((!f.noFloodZone && f.payMax == null) || S.feed.mode === "demo") return null;
  if (flood.loaded) {
    if (flood.appliedTo !== S.listings) { applyFlood(S.listings, flood.zones); flood.appliedTo = S.listings; }
    return null;
  }
  flood.pending ||= store.loadFloodZones().then((d) => { flood.loaded = true; flood.failed = !d; flood.zones = d?.zones || {}; renderResults(); });
  return flood.pending;
}

// Parks and busy roads (/api/places), loaded the first time "Near a park" or "Away from busy roads" is
// used. Fills in demo.ParkM / demo.BusyRoadM (meters; null = none nearby) and demo.PlacesKnown.
const places = { pending: null, loaded: false, unavailable: false, near: null, appliedTo: null };
function ensurePlaces(f = S.f) {
  if ((f.parkMax == null && !f.awayBusy) || S.feed.mode === "demo") return null;
  if (places.loaded) {
    if (places.appliedTo !== S.listings) { applyPlaces(S.listings, places.near); places.appliedTo = S.listings; }
    return null;
  }
  places.pending ||= store.loadPlaces().then((d) => {
    places.failed = !d; places.loaded = true;
    places.near = d?.near || {};
    places.unavailable = !Object.keys(places.near).length; // not loaded yet by the daily check, or the server is down
    renderResults();
  });
  return places.pending;
}

// Last sold dates (/api/lastsale, county sale records), loaded the first time the Last sold filter is used.
// Fills in demo.LastSale ("YYYY-MM", "~YYYY-MM" or "" = no priced sale on record) on the current listings,
// again whenever the listings file is replaced.
const lastSale = { pending: null, sales: null, appliedTo: null };
const soldDataReady = () => !!lastSale.sales && Object.values(lastSale.sales).some(Boolean);
function ensureLastSale(f = S.f) {
  if ((f.soldFrom == null && f.soldTo == null) || S.feed.mode === "demo") return null;
  if (lastSale.sales) {
    if (lastSale.appliedTo !== S.listings) {
      applySales(S.listings, lastSale.sales);
      lastSale.appliedTo = S.listings;
      const n = S.listings.reduce((count, l) => count + Number(Boolean(l.demo.LastSale)), 0);
      for (const el of $$(".sold-status")) el.textContent = S.partial ? "" : n
        ? `Sale dates on file for ${n.toLocaleString("en-US")} homes.` : "Sale dates are still being gathered.";
    }
    return null;
  }
  lastSale.pending ||= store.loadLastSale().then((d) => {
    lastSale.failed = !d; lastSale.sales = d?.sales || {};
    ensureLastSale(f);
    renderResults();
  });
  return lastSale.pending;
}

// Description-phrase filters (pets, rentals): listings whose description has a "yes" phrase and no
// "no" phrase, from the server's description search. Loaded the first time each is used.
const phrases = {}, failedPhrases = new Set();
function ensurePhraseKeys(f = S.f) {
  const waits = [];
  for (const [name, set] of Object.entries(PHRASE_FILTERS)) {
    if (!f[name] || phraseKeysLoaded(name)) continue;
    if (S.feed.mode === "demo") { setPhraseKeys(name, new Set()); continue; }
    phrases[name] ||= store.searchDescriptionsAny(set.yes, set.no).then((keys) => {
      if (!keys) failedPhrases.add(name);
      setPhraseKeys(name, keys || new Set());
      phrases[name] = null;
      renderResults();
    });
    waits.push(phrases[name]);
  }
  return waits.length ? Promise.all(waits) : null;
}

// School zone grades (/api/schools), loaded the first time a school filter is used.
const schools = { pending: null, failed: false, info: null };
function ensureSchoolGrades(f = S.f) {
  if (!f.schoolGrade || schoolGradesLoaded()) return null;
  schools.pending ||= store.loadSchoolGrades().then((d) => {
    schools.info = d; schools.failed = !d;
    setSchoolGrades(d?.grades || {});
    renderResults();
  });
  return schools.pending;
}

// Possible matches: listings whose description has any of the AI's phrases (S.f.softQ), shown first.
const soft = { q: "", keys: null, pending: null };
function softKeys() {
  const q = S.f.softQ || "";
  if (!q || S.feed.mode === "demo") return null;
  if (soft.q === q) return soft.keys;
  soft.q = q; soft.keys = null;
  const p = soft.pending = store.searchDescriptionsAny(q.split("|")).then((keys) => {
    if (soft.pending !== p) return;
    soft.keys = keys || new Set();
    renderResults();
  });
  return null;
}

// A failed load must settle for this render without becoming a permanent empty result.
function clearFailedFilters() {
  for (const state of [flood, places, lastSale, schools]) {
    if (!state.failed) continue;
    state.pending = null; state.failed = false;
    if (state === schools) setSchoolGrades(null);
    else {
      state.appliedTo = null;
      if (state === lastSale) state.sales = null;
      else state.loaded = false;
    }
  }
  for (const name of failedPhrases) setPhraseKeys(name, null);
  failedPhrases.clear();
  if (motivated.failed) { motivated.version = null; motivated.failed = false; }
  if (kw.failed) { kw.q = ""; kw.failed = false; }
}
function filterLoadFailed(f) {
  return (schools.failed && f.schoolGrade) || (flood.failed && (f.noFloodZone || f.payMax != null)) ||
    (places.failed && (f.parkMax != null || f.awayBusy)) || (lastSale.failed && (f.soldFrom != null || f.soldTo != null)) ||
    (motivated.failed && f.motivated) || (kw.failed && f.keyword) || [...failedPhrases].some(k => f[k]);
}
function keywordKeys() {
  const q = S.f.keyword || "";
  if (!q || S.feed.mode === "demo") return null;
  if (kw.q === q) return kw.keys;
  kw.q = q; kw.keys = null; kw.waiting = true; kw.failed = false;
  const p = kw.pending = store.searchDescriptions(q).then((keys) => {
    if (kw.pending !== p) return; // a newer search replaced this one
    kw.keys = keys; kw.waiting = false; kw.failed = !keys;
    renderResults();
  });
  return null;
}

/* "See 1,234 homes": how many homes match, on the Filters button and under each filter menu. Counted here in the
   browser from the listings already loaded, so it costs no request. */
let seeN = null;
function seeCount(n) { // null: not known yet (the full file or a check is still loading)
  if (n === seeN) return;
  seeN = n;
  const text = n == null ? "See homes" : n === 0 ? "No homes match" : `See ${fmtN(n)} home${n === 1 ? "" : "s"}`;
  for (const b of $$(".see-homes")) b.textContent = text;
}
// While a slider moves, the count follows the thumb. The other filters are checked once per drag; each move then
// only looks at the homes that passed them.
const slideCount = { key: null, f: null, rows: null, timer: 0, patch: null };
function countWhileSliding(key, lo, hi) {
  if (S.partial || seeN == null) return; // not counted yet, so nothing to follow
  const { lo: loKey, hi: hiKey } = RANGES[key];
  slideCount.patch = { ...(loKey ? { [loKey]: lo } : {}), [hiKey]: hi };
  if (slideCount.timer) return;
  slideCount.timer = setTimeout(() => {
    slideCount.timer = 0;
    const kwKeys = keywordKeys(), mk = motivatedKeys();
    const count = (rows, f) => rows.filter((l) => matches(l, f, S.summaries[l.ListingId], kwKeys, mk));
    if (slideCount.key !== key || !slideCount.rows) {
      const open = { ...S.f, ...(loKey ? { [loKey]: null } : {}), [hiKey]: null };
      const pool = S.group ? S.listings.filter((l) => S.group.has(l.ListingId)) : S.listings;
      slideCount.key = key; slideCount.rows = count(pool, open);
    }
    seeCount(count(slideCount.rows, { ...S.f, ...slideCount.patch }).length);
  }, 60);
}
function stopSlideCount() { clearTimeout(slideCount.timer); slideCount.timer = 0; slideCount.key = slideCount.rows = null; }

let cardsDrawn = false, cardsDraw = 0, optScores = new Map();
function renderResults({ fitMap = false } = {}) {
  stopSlideCount();
  document.documentElement.classList.remove("has-search");
  // Only the first homes are here so far: a search waits for the full file (its results need every home), unless
  // they are that search's own first homes (picked and counted by the server with the same rules).
  const ready = starterShown();
  // (Also when the first screen is empty for a filter that needs public records: only the full list can say why.)
  if (S.partial && (!ready || (!S.starter.matched && usesPublicData(S.f))) && (filtersActive(S.f) || S.group)) {
    $("#cards").innerHTML = `<div class="cards-wait"><span class="nl-spin" aria-hidden="true"></span> Loading all homes…</div>`;
    $("#empty").hidden = $("#dataNote").hidden = true;
    $("#resultCount").textContent = "Loading all homes…";
    seeCount(null);
    $("#chips").innerHTML = chipsFor(S.f).map((c) => `<span class="chip">${esc(c.label)}</span>`).join("");
    return;
  }
  S.summaries = store.getReviewSummaries(S.listings);
  const kwKeys = keywordKeys();
  const mk = motivatedKeys();
  // Every file a filter needs is asked for at once, not one after another.
  const waits = [ensureSchoolGrades(), ensureFloodZones(), ensurePlaces(), ensureLastSale(), ensurePhraseKeys()].filter(Boolean);
  const schoolWait = waits.length > 0 && !ready;
  $("#retryFilters").hidden = !filterLoadFailed(S.f);
  const meets = (l, f) => matches(l, f, S.summaries[l.ListingId], kwKeys, mk) && (!S.group || S.group.has(l.ListingId));
  let rows = ready ? S.listings.slice() : S.f.payMax != null && !flood.loaded && S.feed.mode !== "demo" ? [] : sortListings(S.listings.filter((l) => meets(l, S.f)), S.f.sort, S.summaries);
  // Homes left out only because no school grade, flood zone, park or sale record is on file for them.
  const left = S.partial || S.onlyFirst || waits.length ? null : unjudged(S.listings, S.f, meets);
  const leftText = left && `${fmtN(left.count)} ${rows.length ? "more " : ""}${left.count === 1 ? "home matches" : "homes match"} your other filters, but we don't have ${left.kinds.map((k) => DATA_NAMES[k]).join(" or ")} for ${left.count === 1 ? "it" : "them"}.`;
  $("#dataNote").hidden = !left || !rows.length;
  $("#dataNote").textContent = left && rows.length ? leftText : "";
  const sk = softKeys();
  if (sk?.size) rows = [...rows.filter((l) => sk.has(l.ListingId)), ...rows.filter((l) => !sk.has(l.ListingId))];
  // Optional features: homes with more of them first (the chosen sort stays within each group).
  const opt = optKeys(S.f);
  optScores = new Map();
  if (opt.size) {
    // Grouped by how many they have (keeps the order within a group; faster than sorting again).
    const groups = Array.from({ length: opt.size + 1 }, () => []);
    for (const l of rows) { const n = optScore(l, S.f, opt).have; optScores.set(l.ListingId, n); groups[opt.size - n].push(l); }
    rows = groups.flat();
  }
  S.results = rows;
  seeCount(ready ? S.starter.matched : S.partial || schoolWait || (S.f.keyword && kw.waiting) || (S.f.motivated && !mk && S.feed.mode !== "demo") ? null : rows.length);
  const cards = $("#cards");
  // Page opening: draw the first cards now and the rest of the 200 right after the first paint (faster
  // first homes on phones). Later draws put all 200 in at once, so the browser can restore the scroll spot.
  const now = cardsDrawn ? 200 : 24, draw = ++cardsDraw;
  cards.innerHTML = !rows.length && schoolWait ? `<div class="cards-wait"><span class="nl-spin" aria-hidden="true"></span></div>` : rows.slice(0, now).map((l) => cardHTML(l)).join("");
  if (rows.length > now) requestAnimationFrame(() => setTimeout(() => {
    if (draw === cardsDraw) cards.insertAdjacentHTML("beforeend", rows.slice(now, 200).map((l) => cardHTML(l)).join(""));
  }, 0));
  cardsDrawn = true;
  $("#empty").hidden = rows.length > 0 || !!schoolWait;
  if (!rows.length) { // an address with no match gets its own note (the home may be sold, or not listed in the MLS)
    const addr = /^\d+\s+\S/.test(S.f.q || "");
    // "Has tour reviews": say why (no reviews yet, or none among these filters) instead of "widen the price range".
    const anyReviewed = S.f.reviewedOnly && !addr ? S.listings.filter((l) => S.summaries[l.ListingId]).length : -1;
    // "Near me" with nothing around: how far the nearest home is, and one tap to get to it.
    const far = S.f.nearMi != null && here() && !left && anyReviewed <= 0 ? nearestHome(meets) : null;
    const reach = far != null && NEAR_MILES.find((m) => m > S.f.nearMi && m >= far);
    const cant = left && !addr && anyReviewed < 0;
    $("#empty h2").textContent = addr ? "No home for sale at this address" : cant ? `We can't check ${left.kinds.map((k) => DATA_NAMES[k]).join(" or ")} here` : anyReviewed === 0 ? "No tour reviews yet" : anyReviewed > 0 ? "No reviewed homes match these filters" : "No homes match these filters";
    $("#empty p").textContent = addr ? "It may be sold or off the market. Check the spelling, or search the street name only."
      : anyReviewed === 0 ? "iToured is new, so no home for sale has a tour review yet. Toured one? Find it and write the first review: it helps the next buyer."
      : anyReviewed > 0 ? `${anyReviewed} home${anyReviewed === 1 ? " has" : "s have"} tour reviews so far. Try removing other filters.`
      : cant ? leftText
      : "Try widening the price range or removing a feature.";
    const drop = $("#emptyUnjudged");
    drop.hidden = !cant;
    drop.textContent = cant && left.kinds.length > 1 ? "Remove those filters" : "Remove this filter";
    drop.onclick = cant ? () => setFilters(left.clear) : null;
    if (far != null) {
      $("#empty h2").textContent = `No homes within ${S.f.nearMi} ${S.f.nearMi === 1 ? "mile" : "miles"} of you`;
      $("#empty p").textContent = far > 100 ? `The homes on iToured are mostly in South Florida. The nearest one that fits your search is about ${fmtN(Math.round(far))} miles away.`
        : `The nearest one that fits your search is about ${far < 10 ? far.toFixed(1) : Math.round(far)} miles away.`;
      drop.hidden = false;
      drop.textContent = reach ? `Show homes within ${reach} miles` : "Show homes everywhere";
      drop.onclick = () => setFilters({ nearMi: reach || null });
    }
    $("#empty [data-action=reset]").classList.toggle("btn-ghost", !!cant || far != null);
    $("#empty [data-action=reset]").textContent = anyReviewed === 0 ? "Show all homes" : "Clear all filters";
    // Not for sale: Look up finds any Florida home (taxes, sale history, tour reviews), with the address filled in.
    $("#emptyLookup").hidden = !addr;
    $("#emptyLookup").dataset.address = addr ? S.f.q.trim() : "";
  }
  if (S.listings.length && !schoolWait) { homesShown(); if (rows.length) step("results"); else signal("zero", filterNames(S.f)); } // (visit steps)
  const reviewed = rows.filter((l) => S.summaries[l.ListingId]).length;
  $("#resultCount").textContent = schoolWait ? (S.f.schoolGrade && !schoolGradesLoaded() ? "Checking school zones…" : (S.f.noFloodZone || S.f.payMax != null) && !flood.loaded ? "Checking flood zones…" : (S.f.parkMax != null || S.f.awayBusy) && !places.loaded ? "Checking parks and roads…" : (S.f.soldFrom != null || S.f.soldTo != null) && !lastSale.sales ? "Checking sale records…" : "Checking descriptions…")
    : `${fmtN(rows.length)} home${rows.length === 1 ? "" : "s"}${reviewed ? ` · ${reviewed} with tour reviews` : ""}${S.f.schoolGrade && schools.failed ? " · school data unavailable right now" : ""}${(S.f.parkMax != null || S.f.awayBusy) && places.unavailable ? " · park and traffic data isn't available yet" : ""}`;
  // The one-line pitch: on the default search only (a visitor from an ad sees what iToured is for).
  { const pitch = $("#listPitch"); if (pitch) pitch.hidden = filtersActive(S.f); }
  if (ready) $("#resultCount").textContent = `${fmtN(S.starter.matched)} home${S.starter.matched === 1 ? "" : "s"}`;
  else if (S.onlyFirst && S.feed.total > S.listings.length) $("#resultCount").textContent = filtersActive(S.f) ? `${fmtN(rows.length)} of the first ${fmtN(S.listings.length)} homes` : `Showing ${fmtN(rows.length)} of ${fmtN(S.feed.total)} homes`;
  else if (S.partial) $("#resultCount").textContent = S.feed.total ? `Loading all ${fmtN(S.feed.total)} homes…` : "Loading all homes…";
  // A search that starts with a number is an address (or a house number being typed): "9936 homes for sale" read as a count.
  $("#listTitle").textContent = S.f.nearMi != null ? "Homes for sale near you" : S.f.q ? (/^\d/.test(S.f.q.trim()) ? `Homes matching "${S.f.q.trim()}"` : `${titleCase(S.f.q)} homes for sale`)
    : S.f.counties.length === 1 ? `${S.f.counties[0]} County homes for sale` : "South Florida homes for sale";
  $("#groupBar").hidden = !S.group;
  mapBtnLabel();
  if (S.group) $("#groupBarText").textContent = `Map group: ${rows.length} home${rows.length === 1 ? "" : "s"}`;
  $("#chips").innerHTML = (S.group ? `<button class="chip chip-group" type="button" data-group-clear aria-label="Show all homes again">Map group (${S.group.size}) <b>✕</b></button>` : "") + chipsFor(S.f).map((c) => "nearMi" in c.clear ? nearChip(c) :
    `<button class="chip" type="button" data-clear='${esc(JSON.stringify(c.clear))}' aria-label="Remove filter ${esc(c.label)}">${esc(c.label)} <b>✕</b></button>`).join("");
  renderRecentReviews();
  scheduleMarkers(rows, fitMap);
}
// "Recently reviewed homes": the newest published tour reviews of homes still for sale. Shown on the
// unfiltered search page only, and hidden until there are real reviews (never sample ones).
function renderRecentReviews() {
  const el = $("#recentReviews"); if (!el) return;
  const unfiltered = !S.f.q && !chipsFor(S.f).length && !S.group;
  const seen = new Set(), items = [];
  if (unfiltered) {
    const all = store.getAllReviews().filter((r) => !r.sample && (!r.status || r.status === "published"))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    for (const r of all) {
      const l = S.byId.get(r.listingId);
      if (!l || seen.has(l.ListingId) || l.CommentsOff || reviewsOffFor(l.ListingId, l.MlsNumber, store.homeKeyOf(l))) continue;
      seen.add(l.ListingId); items.push({ r, l });
      if (items.length >= 8) break;
    }
  }
  el.hidden = !items.length;
  if (!items.length) { el.innerHTML = ""; return; }
  el.innerHTML = `<h2 id="recentReviewsTitle">Recently reviewed homes</h2>
    <div class="rr-row">${items.map(({ r, l }) => `<a class="rr-card" href="${listingHref(l)}">
      <div class="rr-media">${cardMedia(l).replace(/<button class="ph-nav[\s\S]*?<\/button>/g, "")}</div>
      <div class="rr-body">
        <span class="rr-stars" aria-label="${r.ratings.overall} out of 5">${"★".repeat(Math.round(r.ratings.overall))}<span>${"★".repeat(5 - Math.round(r.ratings.overall))}</span></span>
        ${r.title ? `<b class="rr-title">“${esc(r.title)}”</b>` : ""}
        <span class="rr-addr">${fmt$(l.ListPrice)} · ${esc([l.StreetAddress || l.UnparsedAddress, placeOf(l)].filter(Boolean).join(", "))}</span>
        ${isMls(l) ? `<span class="rr-courtesy">${mlsMark()} Courtesy of ${esc(l.ListOfficeName)}</span>` : ""}
      </div></a>`).join("")}</div>`;
}
const titleCase = (s) => s.replace(/\b\w/g, (m) => m.toUpperCase());

// This visit came from an ad (its parameters stay in the address): the Look up page asks for a review first.
const adVisit = !!adSourceOf(location.search);

/* ---------------- routing ---------------- */
// What's on screen, for the end of a visit (js/journey.js): the screen, and what was happening on it.
// Read from the address, so it's right even before the page has finished opening.
function visitContext() {
  const h = location.hash || "";
  const screen = /^#\/home\//.test(h) || /^\/homes\//.test(location.pathname) ? "listing" : h === "#/saved" ? "saved" : h === "#/my-tours" ? "tours" : h === "#/my-reviews" ? "reviews"
    : /^#\/(lookup|mls-search)/.test(h) ? "lookup" : /^#\/(admin|contact)/.test(h) ? "other"
    : $("#view-search")?.classList.contains("show-map") ? "map" : "search";
  const open = (id) => !!$(id)?.open;
  const why = open("#contactModal") ? ($("#contactForm").home.value ? "tourForm" : "contactForm")
    : open("#authModal") ? "signin" : open("#reviewModal") ? "reviewForm"
    : !S.listings.length || (screen === "search" || screen === "map") && !cardsDrawn ? "loading"
    : (screen === "search" || screen === "map") && !S.results?.length && !$("#empty").hidden ? "zero"
    : $("#installBar") && !$("#installBar").hidden ? "install"
    : window.__touredErrors ? "error" : "none";
  return { screen, why };
}
function show(id) {
  for (const v of ["view-search", "view-detail", "view-saved", "view-myreviews", "view-mlssearch", "view-admin"]) $("#" + v).hidden = v !== id;
  $(".searchbar").hidden = id !== "view-search";
  $$(".mainnav a").forEach((a) => a.classList.toggle("is-active",
    (id === "view-search" && a.getAttribute("href") === "#/") ||
    (id === "view-saved" && a.getAttribute("href") === "#/saved") ||
    (id === "view-myreviews" && a.getAttribute("href") === "#/my-tours") ||
    (id === "view-mlssearch" && a.getAttribute("href") === "#/lookup")));
  $$(".tabbar a").forEach((a) => a.classList.toggle("is-active", a.dataset.view === id || (id === "view-detail" && a.dataset.view === "view-search")));
  document.body.classList.toggle("on-search", id === "view-search");
}
let firstSearchRender = true;
function route() {
  // Arrived on an indexable listing page (/homes/<key>-<slug>): continue in the app.
  if (window.__SEO_LISTING__) {
    const key = window.__SEO_LISTING__; window.__SEO_LISTING__ = null;
    document.getElementById("seoListing")?.remove();
    history.replaceState(null, "", `/${location.search}#/home/${key}`);
  }
  const h = location.hash || "#/";
  const m = h.match(/^#\/home\/([\w-]+)/);
  // Only the first homes are here so far: other pages (saved homes, reviews, a home not among them) wait.
  if (S.partial && !(m ? S.byId.has(m[1]) : h === "#/lookup" || h === "#/" || h === "#" || h === "")) {
    routeWhenFull = true;
    show("view-detail");
    $("#view-detail").innerHTML = `<div class="cards-wait"><span class="nl-spin" aria-hidden="true"></span> Loading…</div>`;
    return;
  }
  if (m && S.byId.has(m[1])) {
    const l = S.byId.get(m[1]);
    show("view-detail"); renderDetail(l); window.scrollTo(0, 0); step("listing"); homesShown(); engaged(l.ListingId);
    if (insight.lastView !== l.ListingId) { insight.lastView = l.ListingId; sendInsight({ kind: "view", listingId: l.ListingId, city: l.City }); }
    return;
  }
  if (m) {
    // No longer listed: if it has tour reviews, they live on at the home's review page.
    const r = store.getReviews(m[1]).find((x) => !x.status || x.status === "published");
    const hk = r && reviewHomeKey(r);
    if (hk) { location.href = `/reviews/${homeSlug(hk)}`; return; }
    toast("That home is no longer available.");
  }
  if (h === "#/saved") { show("view-saved"); renderSaved(); step("savedPage"); return; }
  if (h === "#/my-reviews") { show("view-myreviews"); renderMyReviews(); return; }
  if (h === "#/my-tours") { show("view-myreviews"); renderMyTours(); return; }
  if (h === "#/admin") { show("view-admin"); renderAdmin(); return; }
  if (h === "#/lookup") {
    show("view-mlssearch"); renderMlsSearch(); step("lookup");
    if (S.lookupAddress) { const a = S.lookupAddress; S.lookupAddress = ""; $("#tpAddr").value = a; panelLookup(a); }
    return;
  }
  if (h === "#/mls-search") {
    // Old links: the Flexmls page is only a backup while the live feed is unavailable.
    if (S.feed.mode === "pending") { show("view-mlssearch"); renderMlsSearch({ withFlexmls: true }); return; }
    history.replaceState(null, "", location.pathname + location.search + "#/lookup");
    show("view-mlssearch"); renderMlsSearch(); return;
  }
  if (h === "#/contact") {
    history.replaceState(null, "", location.pathname + location.search + "#/");
    route();
    contactAgent(`Message from iToured`, "", "");
    return;
  }
  if (S.feed.mode === "pending") { show("view-mlssearch"); renderMlsSearch({ withFlexmls: true }); return; }
  const onMap = h.match(/^#\/map\/([\w-]+)/);
  const focus = onMap && S.byId.get(onMap[1]);
  show("view-search");
  document.title = "iToured: South Florida homes for sale, reviewed by buyers who toured them";
  renderResults({ fitMap: firstSearchRender && !S.f.bounds && !focus });
  if (firstSearchRender) fittedLoc = locSig(S.f);
  firstSearchRender = false;
  setTimeout(maybeOfferInstall, 1500); // back at the list after looking at homes
  setTimeout(() => { map?.invalidateSize(); showDockAgain(); if (focus) showHomeOnMap(focus); }, 0);
}

// "View on iToured map" from a listing page: the search map, centered on the home at street level, its pin
// highlighted and its card open. On phones the map view opens. A home outside the current filters
// gets a temporary pin (removed the next time the pins are drawn).
let focusPin = null, mapFocusId = null;
// Phone Map / List button. While a map group is open (or its homes are the ones listed) it says "☰ List 5 homes",
// and a smaller "Return to full list" sits at the top right of the map, away from it. fanIds: the open group's homes.
let fanOpen = false, fanIds = [];
const listNLabel = (n) => `☰ List ${n} home${n === 1 ? "" : "s"}`;
function mapBtnLabel() {
  const b = $("#mobileMapBtn"); if (!b) return;
  const onMap = !!$("#view-search")?.classList.contains("show-map"), n = fanOpen ? fanIds.length : S.group ? S.results?.length || 0 : 0;
  b.textContent = !onMap ? "Map" : n ? listNLabel(n) : "List";
  b.classList.toggle("is-group", onMap && n > 0);
  $("#mapFull").hidden = !(fanOpen || S.group);
  if (!onMap) closeFanDock();
}
const isPhone = () => matchMedia("(max-width: 860px)").matches;

/* An open map group: every pin shows its price (also zoomed out, where other pins are dots). On phones, tapping one
   opens a small card at the bottom of the map; swiping it goes through the group's homes, with each home's pin
   highlighted, so the group stays in view. */
let fanPins = [], ownMove = false;
// A photo fan sits beside Leaflet, so swiping a photo cannot drag or zoom the map.
// The cluster and all its real markers stay intact, including multi-unit building pins.
let photoGroup = null;
function closePhotoFan(restore = false) {
  if (!photoGroup) return;
  const { trigger } = photoGroup;
  trigger?.classList.remove("pf-origin");
  photoGroup = null;
  const pane = $("#photoFan");
  pane.hidden = true;
  pane.innerHTML = "";
  $("#map").classList.remove("fan-on", "photo-open");
  $("#fanBar").hidden = true;
  fanOpen = false; fanIds = [];
  hot(null); mapBtnLabel();
  if (restore && trigger?.isConnected) trigger.focus({ preventScroll: true });
}

function openPhotoFan(pin) {
  if (markerLayer._spiderfied || markersLoading) return false;
  const homes = (pin.stackIds || pin.getAllChildMarkers().flatMap((m) => m.stackIds || [m.options.homeId]))
    .map((id) => S.byId.get(id)).filter(Boolean).sort((a, b) => a.ListPrice - b.ListPrice);
  if (homes.length < 2 || !homes.some((l) => l.primaryPhotoUrl)) return false;
  closePhotoFan();
  map.closePopup();
  // A zoom can split or merge the original cluster, removing its marker.
  photoGroup = { origin: pin.getLatLng(), homes, trigger: pin.getElement(), start: 0 };
  fanIds = homes.map((l) => l.ListingId);
  fanOpen = true;
  $("#map").classList.add("fan-on", "photo-open");
  $("#fanList").textContent = listNLabel(homes.length);
  $("#fanBar").hidden = false;
  mapBtnLabel();
  if (!drawPhotoFan()) { closePhotoFan(); return false; }
  step("mapGroup");
  photoGroup.trigger?.classList.add("pf-origin");
  if (document.activeElement === photoGroup.trigger) $("#fanClose").focus({ preventScroll: true });
  return true;
}

function resizePhotoFan() {
  if (photoGroup && mapVisible() && !drawPhotoFan()) closePhotoFan();
}

function drawPhotoFan() {
  const { origin, homes } = photoGroup;
  const pane = $("#photoFan"), size = map.getSize(), rect = $("#map").getBoundingClientRect();
  const edge = 10;
  const top = Math.ceil(Math.max(isPhone() ? 82 : 96, ...[$("#fanBar"), $("#mapFull")].map((el) => el.getBoundingClientRect().bottom - rect.top + 10)));
  const bottom = Math.floor(Math.min(size.y - 24, isPhone() ? $("#mobileMapBtn").getBoundingClientRect().top - rect.top - 10 : size.y));
  const plan = photoFanPlan(homes.length, size.x - 2 * edge, bottom - top);
  if (!plan) return false;
  const { capacity, w, h, halfX, halfY, pager } = plan;
  const start = Math.floor(photoGroup.start / capacity) * capacity;
  photoGroup.start = start;
  const page = homes.slice(start, start + capacity);
  const center = map.latLngToContainerPoint(origin);
  const clamp = (v, a, b) => Math.max(a, Math.min(v, b));
  const x = clamp(center.x, edge + halfX, size.x - edge - halfX);
  const y = clamp(center.y, top + halfY, bottom - pager - halfY);
  if (x !== center.x || y !== center.y) {
    ownMove = true;
    map.panBy([Math.round(center.x - x), Math.round(center.y - y)], { animate: false });
  }
  const points = page.map((l) => map.latLngToContainerPoint([l.Latitude, l.Longitude]));
  const slots = plan.slots(page.length).map((p) => ({ x: p.x + x, y: p.y + y }));
  // End the connector at the facing edge. Drawing to the centre of a wide
  // card would route an outer line underneath its neighbour.
  const anchors = slots.map((s) => s.y !== y
    ? { x: s.x, y: s.y - Math.sign(s.y - y) * h / 2 }
    : { x: s.x - Math.sign(s.x - x) * w / 2, y: s.y });
  const layout = [start, page.length, w, h, pager].join(":");
  const reuse = photoGroup.layout === layout;
  const order = reuse ? photoGroup.order : fanOrder(points, anchors);
  const lines = points.map((p, i) => {
    const end = anchors[order[i]];
    return `<line x1="${p.x}" y1="${p.y}" x2="${end.x}" y2="${end.y}"/>`;
  }).join("");
  const dots = points.map((p, i) => {
    const closest = Math.min(...points.filter((_, j) => j !== i).map((q) => p.distanceTo(q)));
    if (points.slice(0, i).some((q) => p.distanceTo(q) < 5)) return "";
    return `<circle cx="${p.x}" cy="${p.y}" r="${closest < 5 ? 4 : Math.min(5, closest / 2 - 1)}"/>`;
  }).join("");
  // Project the same cards onto the new map without resetting focus, swipes,
  // the current photo, or a gallery request that's still in progress.
  if (reuse) {
    pane.querySelector("svg").innerHTML = lines + dots;
    pane.querySelectorAll(".pf-home").forEach((card, i) => {
      const p = slots[order[i]];
      card.style.left = `${p.x - w / 2}px`;
      card.style.top = `${p.y - h / 2}px`;
    });
    const pages = pane.querySelector(".pf-pages");
    if (pages) { pages.style.left = x + "px"; pages.style.top = (y + halfY + 7) + "px"; }
    return true;
  }
  photoGroup.layout = layout;
  photoGroup.order = order;
  const controls = pager ? `<div class="pf-pages" style="top:${y + halfY + 7}px;left:${x}px">
    <button type="button" data-page="-1" aria-label="${isEs ? "Casas anteriores" : "Previous homes"}" ${!start ? "disabled" : ""}>‹</button>
    <span aria-live="polite">${start + 1}–${start + page.length} ${isEs ? "de" : "of"} ${homes.length}</span>
    <button type="button" data-page="1" aria-label="${isEs ? "Más casas" : "Next homes"}" ${start + page.length === homes.length ? "disabled" : ""}>›</button></div>` : "";
  pane.innerHTML = `<svg aria-hidden="true" width="100%" height="100%">${lines}${dots}</svg>` +
    page.map((l, i) => {
      const p = slots[order[i]], label = l.AddressHidden ? placeOf(l) || "Florida" : l.StreetAddress || l.City;
      const office = l.ListOfficeName || "";
      const unit = !l.AddressHidden && l.PropertyType === "Condo" &&
        /\s+((?:#\s*|(?:unit|apt)\.?\s+)[\w-]+|[a-z]*\d[\w-]*)\s*$/i.exec(label);
      return `<article class="pf-home${h < 158 ? " pf-short" : ""}" data-id="${esc(l.ListingId)}" aria-label="${esc(label)}"
        style="left:${p.x - w / 2}px;top:${p.y - h / 2}px;width:${w}px;height:${h}px">
        <div class="pf-media">${cardMedia(l)}${isMls(l) ? mlsMark() : ""}${l.demo.StandardStatus !== "Active" ? '<span class="pf-pending">Pending</span>' : ""}</div>
        <a class="pf-link" data-id="${esc(l.ListingId)}" href="${esc(listingHref(l))}">
          <b>${fmt$(l.ListPrice)}${S.summaries[l.ListingId] ? ' <span class="star">★</span>' : ""}</b>
          <span class="pf-address" title="${esc(label)}" translate="no"><bdi dir="ltr">${esc(unit ? label.slice(0, unit.index) : label)}</bdi>${unit ? ` <bdi class="pf-unit" dir="ltr">${esc(unit[1])}</bdi>` : ""}</span>
          <span class="pf-office" title="${esc(office)}"><span translate="no">${esc(office)}</span></span>
        </a></article>`;
    }).join("") + controls;
  pane.hidden = false;
  pane.querySelectorAll("[data-page]").forEach((btn) => btn.addEventListener("click", () => {
    const dir = Number(btn.dataset.page);
    photoGroup.start = start + dir * capacity;
    if (!drawPhotoFan()) { closePhotoFan(); return; }
    const focus = pane.querySelector(`[data-page="${dir}"]:enabled`) || pane.querySelector("[data-page]:enabled");
    focus?.focus({ preventScroll: true });
  }));
  pane.querySelectorAll(".pf-home").forEach((card) => {
    wireFanPhoto(card);
    card.addEventListener("mouseenter", () => hot(card.dataset.id));
    card.addEventListener("mouseleave", () => hot(null));
  });
  return true;
}

/** Fan positions with room for the prices: small groups get wider, and on phones the group is fitted to the map. */
function roomForPrices(positions, center, size) {
  const span = (k) => Math.max(...positions.map((p) => p[k])) - Math.min(...positions.map((p) => p[k])) || 1;
  let sx = positions.length < 9 || !isPhone() ? 1.25 : 1, sy = 1;
  if (isPhone()) { sx = Math.min(sx, Math.max(0.75, (size.x - 100) / span("x"))); sy = Math.min(1, Math.max(0.6, (size.y - 170) / span("y"))); }
  return positions.map((p) => L.point(center.x + (p.x - center.x) * sx, center.y + (p.y - center.y) * sy));
}
/** Moves the map just enough that these points (with their prices) aren't cut off or under the buttons. The visitor
 *  didn't move it, so "Search as I move the map" ignores it. When they don't all fit, `first` is the one that must. */
function keepOnMap(latlngs, first = null) {
  if (!latlngs.length || !mapVisible()) return;
  const size = map.getSize(), pt = (x) => map.latLngToContainerPoint(x), pts = latlngs.map(pt), dock = $("#fanDock");
  const bottom = !dock.hidden ? size.y - dock.offsetTop : isPhone() ? 84 : 12;
  const shift = (vals, from, to) => {
    const lo = Math.min(...vals), hi = Math.max(...vals);
    if (hi - lo > to - from) return (lo + hi) / 2 - (from + to) / 2;
    return lo < from ? lo - from : hi > to ? hi - to : 0;
  };
  const by = [["x", 50, size.x - 50], ["y", Math.min(70, size.y - bottom - 20), size.y - bottom - 18]].map(([k, from, to]) => {
    const all = shift(pts.map((p) => p[k]), from, to);
    return Math.round(all + (first ? shift([pt(first)[k] - all], from, to) : 0));
  });
  if (by[0] || by[1]) { ownMove = true; map.panBy(by, { duration: 0.25 }); }
}
const pinHomes = (m) => (m.stackIds || [...markers].filter(([, x]) => x === m).map(([id]) => id)).map((id) => S.byId.get(id)).filter(Boolean);
let dockHomes = [], dockAt = -1; // the small card: [home, its pin], and which one is showing
function openFanDock(m) {
  const dock = $("#fanDock");
  if (dock.hidden) {
    dockHomes = fanPins.map((x) => [x, pinHomes(x)]).filter(([, h]) => h.length).sort((a, b) => a[1][0].ListPrice - b[1][0].ListPrice)
      .flatMap(([x, homes]) => homes.map((l) => [l, x]));
    if (!dockHomes.length) return;
    dock.innerHTML = `<button class="fd-close" type="button" aria-label="Close this card"><span id="fdCount"></span> <b aria-hidden="true">✕</b></button>
      <div class="fd-strip">${dockHomes.map(([l]) => `<a class="fd-card" href="${listingHref(l)}" data-id="${l.ListingId}" draggable="false"><div class="fd-photo"></div><div class="fd-body">
        <b class="fd-price">${fmt$(l.ListPrice)}${S.summaries[l.ListingId] ? ` <span class="star">★</span><span class="fd-stars">${S.summaries[l.ListingId].avg.toFixed(1)}</span>` : ""}${l.demo.StandardStatus !== "Active" ? ' <span class="stack-pend">Pending</span>' : ""}</b>
        <div class="facts">${factsHTML(l, "card")}</div><p class="addr">${esc(l.UnparsedAddress)}</p>
        ${isMls(l) ? `<p class="courtesy">${mlsMark()}<span>Courtesy of ${esc(l.ListOfficeName)}</span></p>` : `<p class="courtesy"><span>${esc(l.ListOfficeName)}</span></p>`}</div></a>`).join("")}</div>`;
    dock.hidden = false; dockAt = -1;
    document.body.classList.add("dock-open");
    const strip = $(".fd-strip", dock);
    let frame = 0;
    strip.addEventListener("scroll", () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { if (strip.offsetWidth) showDockHome(Math.round(strip.scrollLeft / dockStep(strip))); }); }, { passive: true });
    $(".fd-close", dock).addEventListener("click", closeFanDock);
  }
  const i = dockHomes[dockAt]?.[1] === m ? dockAt : dockHomes.findIndex(([, x]) => x === m);
  const strip = $(".fd-strip", dock);
  strip.scrollTo({ left: i * dockStep(strip), behavior: "instant" });
  showDockHome(i);
}
const dockStep = (strip) => (strip.children[1] ? strip.children[1].offsetLeft - strip.children[0].offsetLeft : strip.offsetWidth) || 1;
/** Some browsers forget how far the strip was swiped while a home's page was open. */
function showDockAgain() {
  const strip = $(".fd-strip");
  if (strip && dockAt >= 0) strip.scrollTo({ left: dockAt * dockStep(strip), behavior: "instant" });
}
function showDockHome(i) {
  i = Math.max(0, Math.min(dockHomes.length - 1, i));
  if ($("#fanDock").hidden || i === dockAt) return;
  dockAt = i;
  const [l, m] = dockHomes[i];
  $("#fdCount").textContent = `${i + 1} of ${dockHomes.length}`;
  // Photos for this card and the ones next to it only: a building can have a hundred homes.
  for (let k = i - 1; k <= i + 2; k++) {
    const box = $(".fd-strip").children[k]?.querySelector(".fd-photo"), h = dockHomes[k]?.[0];
    if (!box || box.firstChild) continue;
    box.innerHTML = h.primaryPhotoUrl ? `<div class="card-photo"><div class="sat-fallback">${houseSVG(h)}</div><img src="${esc(h.primaryPhotoUrl)}" alt="Photo of ${esc(h.StreetAddress)}" decoding="async" onerror="this.closest('.card-photo').classList.add('photo-failed')"></div>`
      : satelliteThumb(h, { fallback: houseSVG(h) });
  }
  hot(l.ListingId);
  keepOnMap(fanPins.map((x) => x.getLatLng()), m.getLatLng());
}
function closeFanDock() {
  const dock = $("#fanDock");
  if (dock.hidden) return;
  dock.hidden = true; dock.innerHTML = ""; dockHomes = []; dockAt = -1;
  document.body.classList.remove("dock-open");
  hot(null);
  if (fanOpen) keepOnMap(fanPins.map((x) => x.getLatLng()));
}
function showHomeOnMap(l) {
  if (!map) return;
  mapFocusId = l.ListingId;
  const v = $("#view-search");
  if (v && !v.classList.contains("show-map") && matchMedia("(max-width: 860px)").matches) {
    v.classList.add("show-map");
    mapBtnLabel();
    window.scrollTo(0, 0);
  }
  needsFit = false;
  setTimeout(() => {
    map.invalidateSize();
    map.setView([l.Latitude, l.Longitude], 17, { animate: false });
    if (!flushMarkers()) markHomeOnMap(); // drawing the pins marks the home when they're in
  }, 60);
}
/** Highlights the focused home and opens its card: its own pin, or a temporary one if the filters leave it out. */
function markHomeOnMap() {
  const l = mapFocusId && S.byId.get(mapFocusId);
  if (!map || !l || pendingMarkers || markersLoading) return; // called again once the pins are in
  if (focusPin) { focusPin.remove(); focusPin = null; }
  const m = markers.get(l.ListingId);
  if (m && markerLayer.hasLayer(m)) {
    if (m.stackIds) m.stackFocus = l.ListingId;
    const open = () => { m.openPopup(); hot(l.ListingId); };
    if (markerLayer.zoomToShowLayer) markerLayer.zoomToShowLayer(m, open); else open();
  } else {
    focusPin = L.marker([l.Latitude, l.Longitude], { icon: L.divIcon({ className: "pin-icon", html: `<div class="pin is-hot" data-id="${l.ListingId}">${pinPrice(l.ListPrice)}</div>`, iconSize: [0, 0] }), zIndexOffset: 1000 })
      .bindPopup(() => `<div class="map-pop">${cardHTML(l, { compact: true })}<p class="muted map-pop-note">Not in your current search filters</p></div>`, { closeButton: false, offset: [0, -6], autoPanPaddingTopLeft: [12, 64], autoPanPaddingBottomRight: [12, 24] })
      .addTo(map);
    focusPin.openPopup();
  }
}

/* ---------------- detail ---------------- */
function renderDetail(l) {
  const mls = isMls(l);
  const extra = mls ? S.details.get(l.ListingId) : null;
  if (extra) addDetails(l, extra);
  const d = l.demo;
  // All reviews of this home, including ones from earlier listings (marked as such).
  const reviews = store.getReviewsForHome(l).map((r) => (r.listingId !== l.ListingId ? { ...r, earlier: true } : r));
  const s = S.summaries[l.ListingId];
  const saved = S.saved.has(l.ListingId);
  const mine = S.user && reviews.find((r) => r.userId === S.user.id);
  // Turned off by the site (a seller asked the owner): no reviews at all. The MLS opt-out (l.CommentsOff): reviews
  // are still taken but shown nowhere until the listing ends.
  const reviewsOff = reviewsOffFor(l.ListingId, l.MlsNumber, store.homeKeyOf(l));
  const sellerOff = !reviewsOff && !!l.CommentsOff;
  document.title = `${l.StreetAddress} — ${fmt$(l.ListPrice)} | iToured`;
  // "est." badges mark generated placeholder values; MLS listings never have any.
  const est = mls ? "" : `<span class="est" title="Placeholder until an MLS feed is connected">est.</span>`;
  const pr = `<span class="est est-pr" title="From the county property appraiser's tax roll (FL Dept. of Revenue)">public record</span>`;
  const fromPR = (k) => !mls && (d._fromParcel || []).includes(k);
  const statusDot = d.StandardStatus === "Active" ? "" : "pending";

  const keyFacts = mls ? [
    ["Property type", esc(l.PropertyType)],
    d.YearBuilt && ["Year built", d.YearBuilt],
    d.LotSizeSquareFeet ? ["Lot size", lotDetail(d.LotSizeSquareFeet)]
      : d.LotSizeListedAcres != null && ["Lot size", `<span class="lot-unclear">Unclear. The listing says ${fmtN(d.LotSizeListedAcres)} acres, which doesn't fit the price (likely an entry error). Check the county record on this page, or ask the listing agent.</span>`],
    l.PricePerSqFt && ["Price / sqft", fmt$(l.PricePerSqFt)],
    ["HOA", d.AssociationFee ? `${fmt$(d.AssociationFee)}/mo${hoaOdd(l) ? ` <span class="fact-warn">Looks wrong. Ask the listing agent.</span>` : ""}` : d.HoaMissing ? "Not given" : "None listed"],
    ["Garage", d.GarageSpaces ? `${d.GarageSpaces} space${d.GarageSpaces > 1 ? "s" : ""}` : "None listed"],
    d.StoriesTotal && [l.PropertyType === "Condo" ? "Stories (building)" : "Stories", d.StoriesTotal],
    floorFact(l) && ["Unit floor", floorFact(l)],
    d.UnitDescription && ["Unit", esc(d.UnitDescription)],
    d.DaysOnMarket != null && ["Days on market", d.DaysOnMarket],
    ["County", esc(l.County)],
    d.TaxAnnualAmount && ["Annual taxes (per listing)", fmt$(d.TaxAnnualAmount)],
    d.ArchitecturalStyle && ["Style", esc(d.ArchitecturalStyle)],
  ].filter(Boolean) : [
    ["Property type", esc(l.PropertyType)],
    ["Year built", d.YearBuilt + " " + (fromPR("YearBuilt") ? pr : est)],
    ["Lot size", d.LotSizeSquareFeet ? `${lotDetail(d.LotSizeSquareFeet)} ${fromPR("LotSizeSquareFeet") ? pr : est}` : "—"],
    ["Price / sqft", fmt$(l.PricePerSqFt)],
    ["HOA", (d.AssociationFee ? `${fmt$(d.AssociationFee)}/mo` : "None") + " " + est],
    ["Garage", (d.GarageSpaces ? `${d.GarageSpaces} space${d.GarageSpaces > 1 ? "s" : ""}` : "None") + " " + est],
    ["Stories", d.StoriesTotal + " " + est],
    ["Days listed", d.DaysOnMarket + " " + est],
    ["County", esc(l.County)],
    ["Flood zone", d.FloodZone + (d.FloodZone === "X" ? " (minimal risk)" : " (flood insurance likely required)") + " " + est],
    ["Est. tax after purchase", fmt$(d.TaxAnnualAmount) + "/yr " + est],
    ["Style", d.ArchitecturalStyle + " " + est],
  ];
  const hasStructure = l.PropertyType !== "Land"; // structureHTML shows a Construction section
  // [the search filter it answers (for highlighting), text]
  const features = [
    d.PoolPrivateYN && ["pool", "Private pool"], d.WaterfrontYN && ["waterfront", "Waterfront"], d.View && ["view", `${esc(d.View)} view`],
    d.FireplaceYN && ["fireplace", "Fireplace"], d.CentralAir && ["centralAir", "Central air"], d.GatedCommunity && ["gated", "Gated community"],
    // Concrete block and impact glass already show in the Construction section, so they aren't repeated here.
    d.SolarPanels && ["solar", "Solar panels"], d.ImpactWindows && !hasStructure && ["impactWindows", "Impact windows & doors"],
    d.CBS && !(hasStructure && constructionType(d.Construction)) && ["cbs", "CBS (concrete block) construction"], d.ShortTermRental && ["str", "Short-term rentals allowed"],
    d.BoatDock && ["boatDock", "Private boat dock"], d.OceanAccess && ["oceanAccess", "Ocean access"], d.GolfCommunity && ["golf", "Golf community"], d.EVCharging && ["ev", "EV charging"], d.VirtualTour && ["virtualTour", "Virtual tour available"],
    d.NewConstructionYN && ["newConstruction", "New construction"], d.SeniorCommunityYN && ["seniorOnly", "55+ community"],
  ].filter(Boolean);

  const photos = mls ? (extra?.fields?.photos || (l.primaryPhotoUrl ? [{ url: l.primaryPhotoUrl, medium: l.primaryPhotoUrl, thumb: l.primaryPhotoUrl, caption: "" }] : [])) : [];
  const remarks = mls ? (extra ? (d.PublicRemarks || "No remarks provided by the listing broker.") : "Loading listing details…") : d.PublicRemarks;

  const gallery = mls ? `
    <div class="gallery">
      <div id="galPhotos">${carouselHTML(photos, { address: l.UnparsedAddress, fallback: houseSVG(l), loading: !extra })}</div>
      ${l.NoPin ? `<div class="gal-nopin"><p><b>Not on the map</b>The map location in this listing doesn't match its address, so the map, flood zone, schools and nearby places are left off. Open the address in Google Maps, or ask the listing agent.</p></div>` : `
      <div><div class="gal-map" id="galMain" role="region" aria-label="Satellite view of the property"></div><span class="gal-label">Satellite</span></div>
      <div><div class="gal-map" id="galStreet" role="region" aria-label="Street map"></div><span class="gal-label">Map</span></div>`}
    </div>` : `
    <div class="gallery">
      <div><div class="gal-map" id="galMain" role="region" aria-label="Satellite view of the property${l.Parcel?.Shape ? " with the county parcel boundary outlined" : ""}"></div>
        <a class="photos-link" href="${esc(photoGalleryUrl(l))}" target="_blank" rel="noopener noreferrer">View photos ↗</a>
        <span class="gal-label">${l.Parcel?.Shape ? "Satellite · parcel boundary from county records" : "Satellite view"}</span></div>
      <div><div class="gal-map" id="galWide" role="region" aria-label="Satellite view of the neighborhood"></div><span class="gal-label">Neighborhood</span></div>
      <div><div class="gal-map" id="galStreet" role="region" aria-label="Street map"></div><span class="gal-label">Map</span></div>
    </div>`;

  // Only where this listing's own reviews can't be shown (seller's MLS opt-out, or turned off in Admin).
  const nearby = reviewsOff || sellerOff ? nearbyReviewsHTML(l) : "";
  const reviewsSection = reviewsOff ? `
        <section class="section" id="reviews">
          <h2>Tour reviews</h2>
          <p class="muted">Reviews are turned off for this listing at the seller's request.</p>
          ${nearby}
        </section>` : sellerOff ? `
        <section class="section" id="reviews">
          <h2>Tour reviews</h2>
          <p class="muted">The seller asked that tour reviews not be shown while this home is for sale.</p>
          <div class="cta-review">
            <p>${mine ? "Thanks — your review will be published after this home leaves the market. You can see it in My reviews." : "Toured it? You can still write a review: it will be published after the home leaves the market."}</p>
            ${mine ? "" : `<button class="btn" type="button" id="writeReview">Write a tour review</button>`}
          </div>
          ${nearby}
        </section>` : `
        <section class="section" id="reviews">
          <h2>Tour reviews</h2>
          ${reviewSummaryHTML(s)}
          <div class="cta-review">
            <p>${mine ? "Thanks — you've reviewed this home." : saved ? "You saved this home. Did you tour it? Share what the listing doesn't tell you." : "Toured this home? Share what the listing doesn't tell you."}</p>
            ${mine ? "" : `<button class="btn" type="button" id="writeReview">Write a tour review</button>`}
          </div>
          <div id="reviewList">${reviews.length ? reviews.map(reviewHTML).join("") : !store.reviewsLoaded() ? `<p class="muted" style="padding:12px 0">Tour reviews aren't loading right now. Trying again…</p>` : `<p class="muted" style="padding:12px 0">No reviews yet. Reviews can only be written by signed-in users who certify they toured the home in person.</p>`}</div>
          ${reviews.some((r) => !r.sample && reviewerInfo().level(r.userId).key !== "visitor") ? `<p class="muted rv-explain">Levels next to names (Scout, Contributor, Top Reviewer) count published reviews and Helpful votes, never star ratings.</p>` : ""}
          ${mls ? `<p class="muted not-mls">Tour reviews are opinions of iToured users, not information from BeachesMLS or the listing broker.</p>` : ""}
          ${nearby}
        </section>`;

  $("#view-detail").innerHTML = `
    <div class="crumbs">
      <a class="linkbtn" href="#/" data-back>← Back to search</a>
      <div class="crumb-actions">
        <button class="share-btn" type="button" data-share="listing" data-id="${l.ListingId}"><span class="share-ico">${SHARE_ICON}</span><span class="share-txt">Share</span></button>
        <button class="save-btn" style="position:static" type="button" data-id="${l.ListingId}" aria-pressed="${saved}" aria-label="${saved ? "Remove from saved" : "Save home"}">${HEART}</button>
      </div>
    </div>
    ${gallery}
    <div class="detail-grid">
      <div>
        <div id="hlBar" class="hl-bar" hidden></div>
        <div class="badges" style="position:static;margin-bottom:8px">${badgesFor(l)}</div>
        <p class="d-price">${fmt$(l.ListPrice)}${d.PriceReduced ? ` <s style="font-size:16px;color:var(--ink-3);font-weight:500">${fmt$(d.OriginalListPrice)}</s>` : ""}</p>
        ${d.Auction ? `<p class="d-auction"><b>Auction.</b> ${openingBid(d.PublicRemarks) ? "The description gives this price as the suggested opening bid. The sale price is set by bidding." : "The sale price is set by bidding, so it may end up above this price."}</p>` : ""}
        <div class="d-facts">${factsHTML(l, "detail")}</div>
        <h1 class="d-addr" translate="no">${esc(l.UnparsedAddress)}</h1>
        <div class="addr-actions">
          ${l.AddressHidden ? "" : `<button class="linkbtn" type="button" data-copy-addr="${esc(l.UnparsedAddress)}">Copy address</button><span aria-hidden="true">·</span>`}
          ${l.NoPin ? "" : `<a class="linkbtn" href="#/map/${esc(l.ListingId)}">View on iToured map</a><span aria-hidden="true">·</span>`}
          <a class="linkbtn" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(l.AddressHidden ? addressOf(l) : l.UnparsedAddress)}" target="_blank" rel="noopener noreferrer">Open in Google Maps ↗</a>
        </div>
        <div id="tourSlot">${tourSlotHTML(l)}</div>
        <div class="status-line">
          <span><span class="dot ${statusDot}"></span> ${esc(d.StandardStatus)} ${est}</span>
          <span>·</span><span>${esc(l.Neighborhood)}</span><span>·</span><span>${esc(l.County)} County</span>
          ${s && !reviewsOff && !sellerOff ? `<span>·</span><a href="#reviews" class="rating-mini" style="text-decoration:none;color:inherit"><span class="star">★</span>${s.avg.toFixed(1)} <span class="n">(${s.count} certified tour${s.count > 1 ? "s" : ""})</span></a>` : ""}
        </div>
        ${sellerSignalsHTML(l)}
        ${dataCheckHTML(l)}
        ${upcoming(d.OpenHouse).length ? `<div class="open-house" data-f="openHouse"><b>Open house</b><ul>${upcoming(d.OpenHouse).map((x) => `<li>${slotDay(x, d.OpenHouse.tz, LOCALE)}, ${slotTime(x, d.OpenHouse.tz)}</li>`).join("")}</ul><small class="muted">Times come from the listing agent. Check before you go.</small></div>` : ""}
        <section class="section" id="keyfacts">
          <h2>Key facts</h2>
          <div class="keyfacts">${keyFacts.map(([k, v]) => `<div class="kf" data-f="${HL_FACT[k] || ""}"><div><small>${k}</small><strong>${v}</strong></div></div>`).join("")}</div>
        </section>
        <div id="landRecords"></div>
        ${structureHTML(l)}
        ${reviewsSection}
        ${publicRecordsHTML(l)}
        ${mls ? `<section class="section idx-attrib-sec" aria-label="Listing brokerage">${idxAttributionHTML(l)}</section>` /* listing brokerage, MLS # and update times, its own block right above the description */ : ""}
        <section class="section" id="about">
          <h2>About this home</h2>
          <p id="remarks" class="remarks-clamp" translate="no">${esc(remarks)}</p>
          <button type="button" class="linkbtn remarks-more" id="remarksMore" hidden aria-expanded="false" aria-controls="remarks">Show more</button>
        </section>
        ${l.NoPin ? "" : `${floodHTML(l)}
        <div id="placesSlot"></div>
        <div id="schoolsSlot"></div>
        <div id="solarSlot"></div>`}
        ${features.length ? `<section class="section"><h2>Features ${est}</h2><ul class="feature-list">${features.map(([k, x]) => `<li data-f="${k}">${x}</li>`).join("")}</ul></section>` : ""}
        <section class="section" style="border:0">
          ${mls ? `
          <p class="idx-source">${mlsMark()}<span>Listing information provided by BeachesMLS through IDX. Listing courtesy of <b>${esc(l.ListOfficeName)}</b>. MLS #${esc(l.MlsNumber || "—")}. Last updated ${esc(fmtDateTime(l.ModificationTimestamp))}; feed refreshed <span class="feed-refreshed">${esc(fmtDateTime(S.feed.lastSyncTimestamp))}</span>.</span></p>
          <p class="idx-disclaimer">${esc(SITE.mlsDisclaimer())}</p>
          <p class="muted" style="font-size:13px">Displayed by ${esc(SITE.agentName)}, ${esc(SITE.brokerage)}. Public records, tax estimates, school zones and grades, flood zones, parks and traffic, satellite imagery and tour reviews on this page are not from BeachesMLS.</p>
          <p class="muted" style="font-size:13px">See something wrong on this page? <a href="#" data-problem="listing">Report a problem</a></p>` : `
          <p class="muted" style="font-size:13px">Listed by <b>${esc(l.ListOfficeName)}</b>. Listing facts retrieved ${fmtDate(l.SourceRetrieved)} from public listing data (<a href="${esc(l.SourceUrl)}" target="_blank" rel="noopener noreferrer">source</a>). Fields marked ${est} are placeholders. Tour reviews are user opinions and are not verified by the listing broker.</p>
          <p class="muted" style="font-size:12px">Demo data — not from an MLS feed.</p>`}
        </section>
      </div>
      <aside>
        <div class="side-card">
          <h3>Want to see it in person?</h3>
          <p class="muted" style="font-size:14px">Request a tour and a licensed local agent will reach out, usually within the hour. After you tour, come back to keep your notes or write a tour review.</p>
          <button class="btn" type="button" id="reqTour">Request a tour</button>
          ${reviewsOff || (sellerOff && mine) ? "" : `<button class="btn btn-ghost" type="button" style="margin-top:8px" id="sideReview">${mine ? "View your review" : "I toured this home"}</button>`}
        </div>
        <div class="side-card calc" id="calc"></div>
      </aside>
    </div>
    <div class="tour-bar" id="tourBar"><div class="tour-bar-text"><b>${fmt$(l.ListPrice)}</b><span>${esc([!l.AddressHidden && l.StreetAddress, placeOf(l)].filter(Boolean).join(", "))}</span></div>
      <button class="btn" type="button" id="reqTourBar">Request a tour</button></div>`;
  fitRemarks();
  requestAnimationFrame(fitRemarks); // after fonts and layout settle
  watchHighlights(l);

  $("#tourSlot").onclick = (e) => { if (e.target.closest("[data-tour-notes]")) openTourNotes(l); if (e.target.closest("[data-tour-live]")) goLiveTour(l); };
  syncTours();
  $("#writeReview")?.addEventListener("click", () => openReviewForm(l));
  $("#sideReview")?.addEventListener("click", () => mine ? $("#reviewList").scrollIntoView({ behavior: "smooth" }) : openReviewForm(l));
  const requestTour = () => {
    const home = `${l.UnparsedAddress}${l.MlsNumber ? ` (MLS #${l.MlsNumber})` : ""}`;
    contactAgent(`Tour request: ${home}`, isEs ? `Me gustaría visitar ${l.UnparsedAddress} (precio ${fmt$(l.ListPrice)}).` : `I'd like to tour ${l.UnparsedAddress} (listed at ${fmt$(l.ListPrice)}).`, home);
  };
  $("#reqTour").addEventListener("click", requestTour);
  $("#reqTourBar").addEventListener("click", requestTour); // phones: pinned above the tab bar
  $("#reviewList")?.addEventListener("click", async (e) => {
    const h = e.target.closest("[data-helpful]");
    if (h && store.isRemote() && !S.user) { requireAuth(() => renderDetail(l)); return; }
    if (h) { if (store.markHelpful(h.dataset.helpful)) { renderDetail(l); toast("Thanks for the feedback"); } else toast("You already marked this helpful"); }
    const del = e.target.closest("[data-delete]");
    if (del && confirm("Delete your review?")) { await store.deleteReview(del.dataset.delete, S.user); S.summaries = store.getReviewSummaries(S.listings); renderDetail(l); toast("Review deleted"); }
  });
  renderCalc(l);

  if (mls) {
    initCarousel($("#galPhotos"), photos, {
      address: l.UnparsedAddress,
      onOpen: (i) => { step("photos"); openLightbox(photos, i, { address: l.UnparsedAddress, compliance: idxAttributionHTML(l, { compact: true }) }) },
    });
  }

  if (window.L && !l.NoPin) {
    galleryMaps.forEach((m) => m.remove());
    galleryMaps = mls
      ? [satelliteMap("galMain", l)]
      : [satelliteMap("galMain", l), satelliteMap("galWide", l, { zoom: 17, interactive: false })];
    const street = L.map("galStreet", { zoomControl: false, scrollWheelZoom: false, dragging: false, doubleClickZoom: false, touchZoom: false, keyboard: false })
      .setView([l.Latitude, l.Longitude], 15);
    addBasemap(street);
    L.marker([l.Latitude, l.Longitude], { icon: L.divIcon({ className: "pin-icon", html: `<div class="pin">${pinPrice(l.ListPrice)}</div>`, iconSize: [0, 0] }) }).addTo(street);
    galleryMaps.push(street);
  }

  if (mls) { loadMlsExtras(l); showLand(l); }
  if (!l.NoPin) { // nothing that depends on the map point when the listing's point is wrong
    loadElevationFor(l);
    loadFloodFor(l);
    loadPlacesFor(l);
    loadSchoolsFor(l);
    loadSolarFor(l);
  }
}

// Questionable listing data (js/datacheck.js): what looks wrong or is missing, for the buyer to ask about.
function dataCheckHTML(l) {
  const issues = isMls(l) ? dataIssues(l) : [];
  if (!issues.length) return "";
  return `<div class="data-check" role="note"><h3>Check with the listing agent</h3>
    <ul>${issues.map((x) => `<li data-check="${x.key}">${esc(x.note)}</li>`).join("")}</ul>
    <p class="muted">Listing details are typed in by the listing agent. See something else wrong? <a href="#" data-problem="listing">Report a problem</a></p></div>`;
}

// Listing firm, MLS #, last-updated and the BeachesMLS mark (IDX rules: firm name plus an email or
// phone, in type no smaller than the listing details). Shown on the listing and in the photo viewer.
function idxAttributionHTML(l, { compact = false } = {}) {
  const contact = [
    l.ListOfficePhone && `<a href="tel:${esc(String(l.ListOfficePhone).replace(/[^0-9+]/g, ""))}">${esc(l.ListOfficePhone)}</a>`,
    l.ListOfficeEmail && `<a href="mailto:${esc(l.ListOfficeEmail)}">${esc(l.ListOfficeEmail)}</a>`,
  ].filter(Boolean).join(" · ");
  return `<div class="idx-attrib${compact ? " idx-attrib-compact" : ""}">
    <div class="idx-firm">${mlsMark()}<span>Listing courtesy of <b>${esc(l.ListOfficeName || "—")}</b>${contact ? ` · ${contact}` : ""}</span></div>
    <div class="idx-meta">MLS #: <b>${esc(l.MlsNumber || "—")}</b> · Last updated ${esc(fmtDateTime(l.ModificationTimestamp))} · Feed refreshed <span class="feed-refreshed">${esc(fmtDateTime(S.feed.lastSyncTimestamp))}</span></div>
    ${compact ? `<div class="idx-disclaimer">${esc(SITE.mlsDisclaimer())}</div>` : ""}
  </div>`;
}

/** Puts a home's full details on it, keeping what the site itself added for the filters (sale date, open houses, flood
    zone, parks and roads): without those an opened home dropped out of the search it was found with (Dec 23, 2026). */
const addDetails = (l, extra) => store.mergeDetails(l, extra.fields, extra.parcel);

// Loads full details (all photos, remarks, office contact) and public records for an MLS listing.
const loading = new Set();
/** A home's details. When a new listings file came in meanwhile and says something newer, they're asked for again. */
async function detailsNow(id) {
  const no = S.feedNo, r = await store.loadListingDetail(id);
  return !r.gone && no !== S.feedNo && store.detailsOutdated(r, S.byId.get(id)) ? store.loadListingDetail(id) : r;
}
function showLand(l) {
  const root = $("#landRecords"), id = l.ListingId;
  if (!root) return;
  if (!landEligible(l)) { root.replaceChildren(); return; }
  const current = () => location.hash === "#/home/" + id && !S.byId.get(id)?.AddressHidden;
  import("./land.js").then(({ mountLand }) => {
    if (root.isConnected && current()) mountLand(root,l,!!S.details.get(id)?.fields,isEs,current);
  }).catch(() => {}); // A failure of the optional maps must not block the listing.
}
async function loadMlsExtras(l) {
  const id = l.ListingId;
  const cached = S.details.get(id) || {};
  const stale = !cached.at || Date.now() - cached.at > (SITE.refreshMinutes || 5) * 60e3;
  const onThisListing = () => location.hash === `#/home/${id}`;
  const home = () => S.byId.get(id) || l; // (a new listings file has its own copy of the home)

  if (stale && !loading.has(`d:${id}`)) {
    loading.add(`d:${id}`);
    detailsNow(id).then((r) => {
      if (r.gone) { handleGone(l); return; }
      const { Parcel, ...fields } = r;
      S.details.set(id, { ...(S.details.get(id) || {}), at: Date.now(), fields });
      if (onThisListing() && !document.getElementById("photoModal")?.open) renderDetail(home());
    }).catch(() => {
      if (onThisListing() && !cached.fields) $("#remarks") && ($("#remarks").textContent = "Listing details are temporarily unavailable. Please try again shortly.");
    }).finally(() => loading.delete(`d:${id}`));
  }

  if ((cached.parcelStatus === undefined || cached.parcelStatus === "pending") && !loading.has(`p:${id}`)) {
    loading.add(`p:${id}`);
    const tries = cached.parcelTries || 0;
    store.loadParcel(id).catch(() => ({ status: "error", parcel: null })).then((r) => {
      if (r.status === "error") r = { status: "pending", parcel: null }; // no answer isn't "no record": say it's slow, and ask again
      const l = home();
      if (l.AddressHidden) r = { status: "no_match", parcel: null }; // hidden while this was on its way: the record would give it away
      const entry = S.details.get(id) || {};
      S.details.set(id, { ...entry, parcel: r.parcel, parcelStatus: r.status, parcelTries: tries + 1 });
      l.Parcel = r.parcel;
      if (!onThisListing()) return;
      const sec = $("#records");
      if (sec) sec.outerHTML = publicRecordsHTML(l);
      showLand(l);
      const st = $("#structure");
      if (st) st.outerHTML = structureHTML(l);
      loadHistoryFor(l);
      if (r.parcel?.Shape && galleryMaps[0]) {
        const poly = addParcelOutline(galleryMaps[0], r.parcel.Shape);
        galleryMaps[0].fitBounds(poly.getBounds(), { padding: [30, 30], maxZoom: 20, animate: false } /* no zoom animation: the page can redraw (and remove this map) mid-animation, which made Leaflet throw */);
      }
      // The state's server was slow: ask again while the page is open (what came meanwhile was saved).
      if (r.status === "pending" && tries < 3) setTimeout(() => { if (onThisListing() && S.details.get(id)?.parcelStatus === "pending") loadMlsExtras(home()); }, [6000, 15000, 40000][tries]);
    }).finally(() => loading.delete(`p:${id}`));
  }
}

function handleGone(l) {
  S.listings = S.listings.filter((x) => x.ListingId !== l.ListingId);
  S.byId.delete(l.ListingId);
  S.details.delete(l.ListingId);
  showGoneNotice();
}

// Your Flexmls IDX Lite search, embedded (BeachesMLS-provided; compliance handled by Flexmls).
// "Look up any home": tour reviews, taxes, sale history and county records for any address.
// withFlexmls = the backup page used only while the live MLS feed is unavailable: the free
// Flexmls IDX search beside the lookup panel.
function renderMlsSearch({ withFlexmls = false } = {}) {
  const el = $("#view-mlssearch");
  const mode = withFlexmls ? "flexmls" : "lookup";
  if (el.dataset.mode === mode) return; // keep the visitor's lookup (and the iframe) when coming back
  el.dataset.mode = mode;
  const panelHTML = `<aside class="toured-panel" aria-label="iToured home lookup">
        <form class="tp-form" id="tpForm" role="search">
          ${adVisit && !withFlexmls ? `<label class="tp-help tp-help-top" for="tpAddr">Any home in Florida, for sale or not.</label>` : `<label class="tp-label" for="tpAddr">${withFlexmls ? "Looking at a home?" : "Enter an address"}</label>
          <p class="tp-help">${withFlexmls ? "Copy its address from the MLS search and paste it here." : "Any home in Florida, for sale or not."}</p>`}
          <div class="searchbox tp-box">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="m20 20-3.5-3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
            <input id="tpAddr" type="search" placeholder="e.g. 523 Jackson Ave, Greenacres" autocomplete="off" required role="combobox" aria-expanded="false" aria-controls="tpSuggest">
            <ul class="tp-suggest" id="tpSuggest" aria-label="Homes for sale" hidden></ul>
          </div>
          <button class="btn tp-go" type="submit">${adVisit && !withFlexmls ? "Find the home" : "Look up"}</button>
        </form>
        <div class="tp-result" id="tpResult" aria-live="polite"></div>
      </aside>`;
  el.classList.toggle("lookup-page", !withFlexmls);
  el.innerHTML = withFlexmls
    ? `<h1>MLS Search</h1>
    <p class="muted" style="margin-bottom:14px">Search every active BeachesMLS listing with photos, powered by Flexmls IDX for ${esc(SITE.agentName)}, ${esc(SITE.brokerage)}. Found a home you like? Paste its address in the iToured panel to see tour reviews, taxes and public records.</p>
    <div class="mls-layout">
      <div class="idx-frame-wrap">
        <iframe src="${esc(SITE.idxLiteUrl)}" title="BeachesMLS listing search (Flexmls IDX)" loading="lazy"></iframe>
      </div>
      ${panelHTML}
    </div>
    <p class="muted" style="font-size:13px;margin-top:10px">Search not loading? <a href="${esc(SITE.idxLiteUrl)}" target="_blank" rel="noopener noreferrer">Open MLS search in a new tab ↗</a></p>`
    : `<h1>${adVisit ? "Which home did you tour?" : "Look up any home"}</h1>
    <p class="muted" style="margin-bottom:16px">${adVisit ? "Enter the address and tell the next buyer what the photos didn't show." : "See tour reviews, property taxes, sale history and county records for any home, whether it's for sale or not. Toured a home? You can review it here too."}</p>
    ${panelHTML}`;
  $("#tpForm").addEventListener("submit", (e) => { e.preventDefault(); $("#tpAddr").blur(); panelLookup($("#tpAddr").value); }); // (blur: puts the phone's keyboard away)
  wireSuggest();
  $("#tpResult").addEventListener("click", panelClick);
  $("#tpResult").addEventListener("change", (e) => {
    if (e.target.id === "tpUnit" && e.target.value) panelLookup(e.target.dataset.address, e.target.value);
  });
  renderPanelHome();
}

/* ---------- iToured lookup panel (Look up page) ---------- */
const panel = { property: null, seq: 0 };
const normAddr = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ").replace(/\b(STREET|ST|AVENUE|AVE|ROAD|RD|DRIVE|DR|LANE|LN|COURT|CT|CIRCLE|CIR|BOULEVARD|BLVD|TERRACE|TER|PLACE|PL|WAY|TRAIL|TRL)\b/g, "").replace(/\b(\d+)(ST|ND|RD|TH)\b/g, "$1").replace(/\s+/g, " ").trim();

// Homes with reviews (listings and looked-up properties), newest activity first.
function reviewedHomes() {
  const seen = new Map();
  for (const r of store.getAllReviews()) {
    const e = seen.get(r.listingId) || { key: r.listingId, address: r.address || S.byId.get(r.listingId)?.UnparsedAddress, last: r.createdAt };
    if (r.createdAt > e.last) e.last = r.createdAt;
    seen.set(r.listingId, e);
  }
  return [...seen.values()].filter((e) => e.address).sort((a, b) => b.last.localeCompare(a.last)).slice(0, 8);
}

function renderPanelHome() {
  panel.property = null;
  const homes = reviewedHomes();
  const draft = store.getDraft();
  $("#tpResult").innerHTML = (draft ? `<div class="tp-draft"><p>You started a review of <b>${esc(draft.home.UnparsedAddress)}</b>.</p>
      <button class="btn" type="button" data-tp="draft">Finish your review</button></div>` : "") + (homes.length ? `
    <h3 class="tp-h">Homes with tour reviews</h3>
    <ul class="tp-list">${homes.map((h) => {
      const s = S.summaries[h.key] || store.getReviewSummaries(S.listings)[h.key];
      return `<li><button type="button" class="tp-home" data-key="${esc(h.key)}" data-address="${esc(h.address)}">
        <span class="tp-home-addr">${esc(h.address)}</span>
        ${s ? `<span class="rating-mini"><span class="star">★</span>${s.avg.toFixed(1)} <span class="n">· ${s.count} tour${s.count > 1 ? "s" : ""}</span></span>` : ""}
      </button></li>`;
    }).join("")}</ul>` : adVisit ? "" : `<p class="muted tp-empty">Tour reviews, property taxes and county records for any home in Florida.</p>`);
}

// Looking up a home: a home for sale is known at once from the listings; any other address is confirmed in about half
// a second (store.locateAddress). The county records (seconds, sometimes unavailable) fill in below when they arrive:
// writing a review never waits for them.
async function panelLookup(address, parcelKey = "") {
  address = String(address || "").trim();
  if (!address) return;
  closeSuggest();
  const my = ++panel.seq, current = () => my === panel.seq;
  const out = $("#tpResult");
  const showHome = (p) => {
    if (!current()) return;
    const first = panel.property?.at !== my;
    renderPanelProperty({ ...p, at: my });
    if (first) out.scrollIntoView({ block: "nearest" }); // short phones: the review button would be under the tab bar
  };
  const listed = !parcelKey && listedHome(address);
  let shown = null;
  if (listed) showHome(shown = { ...listed, records: "loading" });
  else out.innerHTML = `<p class="tp-status"><span class="tp-spinner" aria-hidden="true"></span> Looking up ${esc(address)}…</p>`;

  const records = loadRecords(shown?.address || address, parcelKey, current);
  if (!shown && !parcelKey) {
    // Whichever answers first: the address check, or the full record (saved from an earlier lookup).
    const first = await Promise.race([store.locateAddress(address), records.then((r) => (r.status === "matched" || r.status === "choose_unit" ? r : new Promise(() => {})))]);
    if (!current()) return;
    if (first.status === "located") showHome(shown = { ...first.property, records: "loading" });
    else if (first.status === "choose") {
      out.innerHTML = `<div class="tp-card"><p class="tp-addr">Which address?</p>
        <ul class="tp-list">${first.addresses.map((a) => `<li><button type="button" class="tp-home" data-address="${esc(a)}"><span class="tp-home-addr">${esc(a)}</span></button></li>`).join("")}</ul>
        <button type="button" class="linkbtn" data-tp="clear">← Look up another home</button></div>`;
      return;
    } else if (first.status === "not_found" || first.status === "outside_area") return panelMessage(first.message);
  }
  const r = await records;
  if (!current()) return;
  if (r.status === "matched") return showHome({ ...r.property, ...(shown?.listed ? { key: shown.key, address: shown.address, street: shown.street, postalCode: shown.postalCode, listed: true } : {}) });
  if (r.status === "choose_unit") return showHome({ ...(shown || r.property), records: "units", units: r.units, typed: address });
  if (shown) return showHome({ ...shown, records: "none" });
  // Even the address check failed (its server is down): the address as typed is enough for a review if it has a ZIP.
  const hk = r.status !== "not_found" && r.status !== "outside_area" && homeKey(address);
  if (hk) return showHome({ key: `A-${homeSlug(hk)}`, address, street: address.split(",")[0], postalCode: hk.slice(-5), county: null, lat: null, lng: null, parcel: null, records: "none" });
  panelMessage(r.message);
}
function panelMessage(message) {
  $("#tpResult").innerHTML = `<div class="tp-card"><p>${esc(message || "Lookup is temporarily unavailable. Please try again.")}</p>
    <button type="button" class="linkbtn" data-tp="clear">← Back</button></div>`;
}
async function loadRecords(address, parcelKey, wanted) {
  let r;
  for (let attempt = 0; attempt < 3 && wanted(); attempt++) {
    r = await store.lookupProperty(address, parcelKey);
    if (r.status !== "slow") break;
  }
  return r || { status: "error" };
}

/* Homes for sale that match what's typed, from the listings already in the browser (no request). */
let suggestIndex = null; // [listing, "1020 se 9 ave fort lauderdale fl 33316"], rebuilt when the listings change
function listedMatches(text, max = 6) {
  const words = addrNorm(text).split(" ").filter(Boolean);
  if (!/^\d/.test(words[0] || "") || words.length < 2) return []; // a house number and the start of a street
  if (suggestIndex?.of !== S.listings) suggestIndex = { of: S.listings, rows: S.listings.filter((l) => !l.AddressHidden && l.StreetAddress).map((l) => [l, addrNorm(l.UnparsedAddress)]) };
  const start = `${words[0]} `, out = [];
  for (const [l, a] of suggestIndex.rows) {
    if (!a.startsWith(start)) continue;
    const have = a.split(" ");
    if (words.every((w, i) => (i === words.length - 1 ? have.some((h) => h.startsWith(w)) : have.includes(w)))) { out.push(l); if (out.length >= max) break; }
  }
  return out;
}
const listedProperty = (l) => ({ key: l.ListingId, listed: true, address: l.UnparsedAddress, street: l.StreetAddress, postalCode: l.PostalCode, county: l.County, lat: l.Latitude, lng: l.Longitude, parcel: null });
/** The one home for sale at a typed address, or null (several units, or not for sale). */
function listedHome(address) {
  const homes = listedMatches(address, 2);
  const typed = addrNorm(address).split(" ").length, street = homes[0] ? addrNorm(homes[0].StreetAddress).split(" ").length : 0;
  return homes.length === 1 && typed >= street ? listedProperty(homes[0]) : null; // (the whole street name, unit included)
}
function closeSuggest() { const ul = $("#tpSuggest"); if (ul) { ul.hidden = true; ul.innerHTML = ""; $("#tpAddr").setAttribute("aria-expanded", "false"); } }
function showSuggest() {
  const ul = $("#tpSuggest"), homes = listedMatches($("#tpAddr").value);
  if (!homes.length) return closeSuggest();
  ul.innerHTML = homes.map((l) => `<li><button type="button" data-suggest="${esc(l.ListingId)}">${esc(l.UnparsedAddress)}</button></li>`).join("");
  ul.hidden = false;
  $("#tpAddr").setAttribute("aria-expanded", "true");
}
function wireSuggest() {
  const input = $("#tpAddr");
  let t;
  input.addEventListener("input", () => { clearTimeout(t); t = setTimeout(showSuggest, 120); });
  input.addEventListener("focus", showSuggest);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeSuggest();
    if (e.key === "ArrowDown") { const b = $("#tpSuggest button"); if (b) { e.preventDefault(); b.focus(); } }
  });
  $("#tpSuggest").addEventListener("keydown", (e) => {
    const all = $$("#tpSuggest button"), i = all.indexOf(document.activeElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); (all[i + (e.key === "ArrowDown" ? 1 : -1)] || input).focus(); }
    if (e.key === "Escape") { closeSuggest(); input.focus(); }
  });
  $("#tpSuggest").addEventListener("click", (e) => {
    const l = S.byId.get(e.target.closest("[data-suggest]")?.dataset.suggest);
    if (!l) return;
    input.value = l.UnparsedAddress;
    panelLookup(l.UnparsedAddress);
  });
  $("#tpForm").addEventListener("focusout", (e) => { if (!$("#tpForm").contains(e.relatedTarget)) setTimeout(() => { if (!$("#tpForm")?.contains(document.activeElement)) closeSuggest(); }, 150); });
}

function panelListing(p) {
  // A listing-shaped object so the shared review form, reviews and imagery work for any home.
  return {
    ListingId: p.key, UnparsedAddress: p.address, StreetAddress: p.street, PostalCode: p.postalCode,
    County: p.county, Latitude: p.lat, Longitude: p.lng, Parcel: p.parcel, ListPrice: null,
    onReviewChange: () => renderPanelProperty(panel.property?.address === p.address ? panel.property : p), // (records may have arrived meanwhile)
  };
}

function renderPanelProperty(p) {
  panel.property = p;
  S.summaries = store.getReviewSummaries(S.listings);
  const l = panelListing(p);
  const pc = p.parcel || {};
  // Reviews of this address from any listing of it, as well as ones written here.
  const reviews = store.getReviewsForHome(l);
  const s = store.getReviewSummaries([l])[l.ListingId];
  const mine = S.user && reviews.find((r) => r.userId === S.user.id);
  // Is this home also in iToured's own listing data? Link to its full page.
  const match = (p.listed && S.byId.get(p.key)) || S.listings.find((x) => normAddr(x.StreetAddress) === normAddr(p.street) && String(x.PostalCode) === String(p.postalCode));
  const reviewsOff = reviewsOffFor(p.key, null, store.homeKeyOf(l));
  // Listed now by a seller who said no to reviews (any listing of the same home).
  const pk = store.homeKeyOf(l), sellerOff = !reviewsOff && (!!match?.CommentsOff || Boolean(pk && S.listings.some((x) => x.CommentsOff && String(x.PostalCode) === String(p.postalCode) && store.homeKeyOf(x) === pk)));
  const facts = [
    ["Land use", esc(pc.LandUse || "—")],
    ["Year built", pc.YearBuilt || "—"],
    ["Living area (county)", pc.LivingAreaSqFt ? `${fmtN(pc.LivingAreaSqFt)} sqft` : "—"],
    ["Lot size", pc.LotSqFt ? lotDetail(pc.LotSqFt) : "—"],
    ["Market (just) value", pc.JustValue ? fmt$(pc.JustValue) : "—"],
    ["Taxable value", pc.TaxableValueNonSchool ? fmt$(pc.TaxableValueNonSchool) : "—"],
    ["Homestead", pc.Homestead ? "Yes" : "No"],
    ["Est. tax (current owner)", pc.EstTaxCurrentOwner ? `${fmt$(pc.EstTaxCurrentOwner)}/yr` : "—"],
    ["Est. tax after a sale", pc.JustValue ? `${fmt$(taxEstimates({ County: p.county, ListPrice: 0, demo: {} }, pc).afterBuy)}/yr` : "—"],
    ["Last sale", saleText(pc.LastSale)],
    ["Prior sale", saleText(pc.PriorSale)],
  ];
  const write = `<button class="btn${adVisit ? " tp-write" : ""}" type="button" data-tp="review">${adVisit ? "Write a review" : "Toured it? Write a review"}</button>`;
  const records = p.records === "loading" ? `<p class="tp-status"><span class="tp-spinner" aria-hidden="true"></span> Loading county records…</p>`
    : p.records === "units" ? "" // chosen above
    : p.records === "none" ? `<p class="muted">County records for this home aren't available right now. You can still write a review.</p>`
    : `<div class="tp-facts">${facts.map(([k, v]) => `<div><small>${k}</small><div>${v}</div></div>`).join("")}</div>
    <div class="tp-links">
      ${taxBillLink(p.county, pc.ParcelId, pc.AltKey) ? `<a class="btn btn-ghost" href="${esc(taxBillLink(p.county, pc.ParcelId, pc.AltKey))}" target="_blank" rel="noopener noreferrer">Tax bills &amp; payment status ↗</a>` : ""}
      ${pc.Links?.appraiser ? `<a class="btn btn-ghost" href="${esc(pc.Links.appraiser)}" target="_blank" rel="noopener noreferrer">Owner &amp; full property record ↗</a>` : ""}
    </div>
    ${SEARCH_ONLY_TAX_SITES.has(p.county) ? taxHint(p.county, pc.ParcelId) : ""}`;
  $("#tpResult").innerHTML = `<div class="tp-card">
    <p class="tp-addr">${esc(p.address)}</p>
    ${pc.ParcelId ? `<p class="muted tp-sub">${esc(p.county)} County · Parcel ${esc(pc.ParcelId)}${p.building ? " · building record (add a unit # for a specific unit)" : ""}</p>` : ""}
    ${p.units ? `<label class="field">Which unit?
        <select id="tpUnit" data-address="${esc(p.typed)}">
          <option value="">Choose a unit (${p.units.length})</option>
          ${p.units.map((u) => `<option value="${esc(u.key)}">${esc(u.address)}</option>`).join("")}
        </select>
      </label>` : ""}

    ${reviewsOff ? `<p class="muted">Reviews are turned off for this home at the seller's request.</p>` : sellerOff ? `
      <p class="muted">The seller asked that tour reviews not be shown while this home is for sale.</p>
      <p class="muted">${mine ? "Your review will be published after the home leaves the market." : "You can still write one: it will be published after the home leaves the market."}</p>
      ${mine ? "" : write}` : `
      ${s ? `<div class="tp-score"><b>${s.avg.toFixed(1)}</b> ${stars(s.avg)} <span class="muted">${s.count} certified tour${s.count > 1 ? "s" : ""}</span></div>` : `<p class="muted">No tour reviews yet.</p>`}
      ${mine ? "" : write}
      <div class="tp-reviews">${reviews.slice(0, 3).map(reviewHTML).join("")}</div>
      ${reviews.length > 3 ? `<p class="muted" style="font-size:13px">+ ${reviews.length - 3} more review${reviews.length - 3 > 1 ? "s" : ""}</p>` : ""}`}
    ${match ? `<a class="btn btn-ghost tp-full" href="#/home/${esc(match.ListingId)}" target="_blank" rel="noopener">See the full iToured listing ↗</a>` : ""}

    ${p.lat ? `<div class="tp-media">${satelliteThumb(l, { fallback: houseSVG({ ...l, PropertyType: /condo|co-op/i.test(pc.LandUse || "") ? "Condo" : "Single Family", demo: {} }) })}</div>` : ""}
    ${records ? `<h3 class="tp-h">Public records &amp; taxes</h3>
    <p class="not-mls">County property records · not from BeachesMLS</p>
    ${records}` : ""}

    <div class="tp-agent">
      <p><b>Want to see it in person?</b><br>A licensed local agent will reach out, usually within the hour.</p>
      <button class="btn${adVisit ? " btn-ghost" : ""}" type="button" data-tp="tour">Request a tour</button>
    </div>
    <button type="button" class="linkbtn" data-tp="clear">← Look up another home</button>
  </div>`;
}

function panelClick(e) {
  const home = e.target.closest(".tp-home");
  if (home) {
    const l = S.byId.get(home.dataset.key);
    if (l) { window.open(`#/home/${l.ListingId}`, "_blank", "noopener"); return; }
    $("#tpAddr").value = home.dataset.address;
    panelLookup(home.dataset.address, /^P-/.test(home.dataset.key || "") ? home.dataset.key : "");
    return;
  }
  const act = e.target.closest("[data-tp]")?.dataset.tp;
  const p = panel.property;
  if (act === "clear") { panel.seq++; $("#tpAddr").value = ""; renderPanelHome(); $("#tpAddr").focus(); }
  if (act === "draft") { const d = store.getDraft(); if (d) openReviewForm({ ...d.home, onReviewChange: () => panelLookup(d.home.UnparsedAddress) }); }
  if (act === "review" && p) {
    // Tour notes go into the form only for the very same home: another unit of the building is another home.
    const from = S.fromTours && sameHome(p.address, S.fromTours.address) ? S.fromTours.prefill : null;
    if (S.fromTours && !from) toast("This isn't the home your notes are about, so they weren't filled in.");
    openReviewForm(panelListing(p), null, from && { ...from, onPosted: () => { S.fromTours = null; } });
  }
  if (act === "tour" && p) {
    contactAgent(`Tour request: ${p.address}`, isEs ? `Me gustaría visitar ${p.address}.` : `I'd like to tour ${p.address}.`, p.address);
  }
  const h = e.target.closest("[data-helpful]");
  if (h && p && store.isRemote() && !S.user) { requireAuth(() => renderPanelProperty(p)); return; }
  if (h && p) { if (store.markHelpful(h.dataset.helpful)) { renderPanelProperty(p); toast("Thanks for the feedback"); } else toast("You already marked this helpful"); }
  const del = e.target.closest("[data-delete]");
  if (del && p && confirm("Delete your review?")) store.deleteReview(del.dataset.delete, S.user).then(() => { renderPanelProperty(p); toast("Review deleted"); });
  const ed = e.target.closest("[data-edit-review]");
  const mine = ed && p && store.getReviewsByUser(S.user?.id).find((x) => x.id === ed.dataset.editReview);
  if (mine) openReviewForm(Object.assign(panelListing(p), { onReviewChange: () => renderPanelProperty(p) }), mine);
}
// Demo listings only: opens the listing straight into Zillow's full-screen photo viewer
// (?mmlb=g,0) instead of the listing page. Photos stay hosted on Zillow.
const photoGalleryUrl = (l) => `${l.SourceUrl}?mmlb=g,0`;

/* ---------------- public records (FL Dept. of Revenue parcel data) ---------------- */
const MONTHS = ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function saleText(sale) {
  if (!sale) return "—";
  return `${fmt$(sale.price)} · ${sale.month ? MONTHS[sale.month] + " " : ""}${sale.year}${sale.qualified ? "" : ` <span class="muted" style="font-size:12px">(non-arm's-length)</span>`}`;
}
function publicRecordsHTML(l) {
  const mls = isMls(l);
  const st = mls ? S.details.get(l.ListingId)?.parcelStatus : "matched";
  const p = l.Parcel;
  if (p) setTimeout(() => loadHistoryFor(l), 0);
  const label = mls ? `<p class="not-mls">County property records · not from BeachesMLS</p>` : "";
  // Where there's no direct link (a county we don't link to yet, or a condo unit that couldn't be
  // matched), search for this exact property on the county appraiser / tax collector sites instead.
  const addr = String(l.UnparsedAddress || "").trim();
  const web = (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;
  const search = { Broward: "https://web.bcpa.net/BcpaClient/#/Record-Search", "Palm Beach": "https://pbcpao.gov/", "St. Lucie": "https://apps.paslc.gov/property-search/",
    "Miami-Dade": "https://apps.miamidadepa.gov/PropertySearch/" }[l.County] || web(`${l.County} County property appraiser ${addr}`);
  const taxSearch = taxBillLink(l.County, "") || web(`${l.County} County tax collector property tax ${addr}`);
  if (mls && (st === undefined || st === "pending")) {
    return `<section class="section" id="records"><h2>Public records &amp; taxes</h2>${label}
      <p class="muted">${st === "pending" ? "County records are taking longer than usual. They'll show here when they arrive." : "Loading public records…"}</p></section>`;
  }
  if (!p) {
    return `<section class="section" id="records"><h2>Public records &amp; taxes</h2>${label}
      <p class="muted">We couldn't match this listing to its county parcel automatically${l.UnitNumber || /\d\s*$/.test(l.StreetAddress || "") ? " (condo units are sometimes recorded differently by the county)" : ""}. You can look it up by address:</p>
      <div class="records-links">
        <a class="btn" href="${esc(taxSearch)}" target="_blank" rel="noopener noreferrer">Search ${esc(l.County)} tax bills ↗</a>
        <a class="btn btn-ghost" href="${esc(search)}" target="_blank" rel="noopener noreferrer">Search the property appraiser ↗</a>
      </div></section>`;
  }
  const state = stateSales(l);
  if (p.IdOnly) {
    // Known only by the parcel number on the MLS listing: the state's statewide parcel data has just
    // the building, not this unit (true of every Miami-Dade condo). The county links are exact.
    const bill = p.Links?.bill || taxBillLink(l.County, p.ParcelId, p.AltKey) || web(`${l.County} County tax collector ${p.ParcelId}`);
    const pa = p.Links?.appraiser || web(`${l.County} County property appraiser ${p.ParcelId}`);
    return `<section class="section" id="records"><h2>Public records &amp; taxes</h2>${label}
      <div class="records-grid"><div><small>Parcel ID</small><div><span style="font-variant-numeric:tabular-nums">${esc(p.ParcelId)}</span></div></div>
        ${state.length ? `<div><small>Last sale</small>${stateSaleText(state[0])}</div>` : ""}</div>
      ${stateHistoryHTML(state)}
      <p class="muted">We could not verify a separate tax assessment for this unit. See the county records for details.</p>
      <div class="records-links">
        <a class="btn" href="${esc(bill)}" target="_blank" rel="noopener noreferrer">Tax bills &amp; payment status ↗</a>
        <a class="btn btn-ghost" href="${esc(pa)}" target="_blank" rel="noopener noreferrer">Owner &amp; full property record ↗</a>
      </div>
      ${SEARCH_ONLY_TAX_SITES.has(l.County) ? taxHint(l.County, p.ParcelId) : ""}
      <p class="muted" style="font-size:12px;margin-top:10px">Parcel number from the MLS listing.</p></section>`;
  }
  const showOwner = p.Owner && (!mls || SITE.showOwnerOnMlsListings);
  const listVsJust = p.JustValue ? Math.round(((l.ListPrice - p.JustValue) / p.JustValue) * 100) : null;
  const rows = [
    showOwner && ["Owner of record", esc(p.Owner)],
    ["Parcel ID", `<span style="font-variant-numeric:tabular-nums">${esc(p.ParcelId)}</span>`],
    ["Land use", esc(p.LandUse)],
    p.LotSqFt && ["Lot size", lotDetail(p.LotSqFt)],
    ["Market (just) value", `${fmt$(p.JustValue)}${listVsJust != null ? ` <span class="muted" style="font-size:12px">· list price is ${Math.abs(listVsJust)}% ${listVsJust >= 0 ? "above" : "below"}</span>` : ""}`],
    ["Assessed value", fmt$(p.AssessedValue)],
    ["Taxable value", fmt$(p.TaxableValueNonSchool)],
    ["Land value", fmt$(p.LandValue)],
    ["Homestead exemption", p.Homestead ? "Yes" : "No"],
    ["Year built (actual / effective)", `${p.YearBuilt || "—"} / ${p.EffectiveYearBuilt || "—"}`],
    ["Living area (county)", p.LivingAreaSqFt ? `${fmtN(p.LivingAreaSqFt)} sqft <span class="muted" style="font-size:12px">· listing says ${fmtN(l.LivingArea)}</span>` : "—"],
  ].filter(Boolean);
  const h = l.History; // county appraiser data, loaded after the parcel (see loadHistoryFor)
  const t = taxEstimates(l, p, h);
  const lastMarket = latestSale(h?.sales);
  if (h) rows.push(["Last sale", lastMarket ? `${fmt$(lastMarket.price)} · ${fmtMonthYear(lastMarket.date)}` : h.sales?.length ? "No market sale on record" : "None shown by the county"]);
  else rows.push(["Last sale", state.length ? stateSaleText(state[0]) : saleText(p.LastSale)]);
  return `<section class="section" id="records">
    <h2>Public records &amp; taxes</h2>
    ${label}
    <div class="records-grid">${rows.map(([k, v]) => `<div><small>${k}</small><div>${v}</div></div>`).join("")}</div>
    <div class="tax-compare">
      <div><small>Current owner's taxes</small><b>${fmt$(t.current)}/yr</b>
        <span class="muted">${esc(t.currentNote)} · ${t.currentHomestead ? "with homestead exemption" : "no homestead exemption"}</span></div>
      <div><small>Est. taxes after you buy</small><b>${fmt$(t.afterBuy)}/yr</b>
        <span class="muted">About ${fmt$(t.afterBuyHomestead)}/yr if it's your primary home (homestead)</span></div>
    </div>
    <p class="muted tax-why">${isEs
      ? `Después de una venta, el condado reajusta el valor imponible, así que el valor limitado y las exenciones del vendedor no pasan al comprador.
      Este estimado usa ${fmt$(t.newTaxable)} (el mayor entre el valor de mercado del condado y el 85 % del precio) a ${t.millage.toFixed(2)} milésimas${t.exactMillage ? "" : " (aprox.)"}${t.fixed ? ` más ${fmt$(t.fixed)} en cargos fijos del condado` : ""}.`
      : `After a sale the county resets the taxable value, so the seller's capped value and exemptions don't carry over.
      This estimate uses ${fmt$(t.newTaxable)} (the higher of the county's market value or 85% of the price) at ${t.millage.toFixed(2)} mills${t.exactMillage ? "" : " (approx.)"}${t.fixed ? ` plus ${fmt$(t.fixed)} in fixed county charges` : ""}.`}</p>
    ${stateHistoryHTML(state) || saleHistoryHTML(h)}
    <div class="records-links">
      ${(() => {
        const bill = taxBillLink(l.County, p.ParcelId, p.AltKey) || web(`${l.County} County tax collector ${p.ParcelId}`);
        const pa = p.Links?.appraiser || web(`${l.County} County property appraiser ${p.ParcelId}`);
        const searched = !taxBillLink(l.County, p.ParcelId, p.AltKey) || !p.Links?.appraiser;
        return `<a class="btn" href="${esc(bill)}" target="_blank" rel="noopener noreferrer">Tax bills &amp; payment status ↗</a>
          <a class="btn btn-ghost" href="${esc(pa)}" target="_blank" rel="noopener noreferrer">${showOwner ? `${esc(l.County)} property appraiser ↗` : "Owner &amp; full property record ↗"}</a>
          ${searched ? `<p class="muted" style="font-size:12px;flex-basis:100%;margin:4px 0 0">We don't link straight to ${esc(l.County)} County's records yet, so these search for parcel ${esc(p.ParcelId)}.</p>` : ""}`;
      })()}
    </div>
    ${SEARCH_ONLY_TAX_SITES.has(l.County) ? taxHint(l.County, p.ParcelId) : ""}
    <p class="muted" style="font-size:12px;margin-top:10px">${isEs
      ? `Fuente: registro de impuestos a la propiedad del condado de ${esc(String(p.AssessmentYear))} (publicado a nivel estatal por el Departamento de Ingresos de la Florida), vinculado a este anuncio ${p.MatchedBy === "mls_parcel" ? "por el número de parcela del anuncio del MLS" : "por ubicación y dirección"}. Los estimados de impuestos usan la tasa real del condado cuando está disponible (si no, una tasa aproximada) y no incluyen las exenciones propias del comprador aparte de homestead; el enlace del recaudador de impuestos muestra las facturas reales y si están pagadas. Verifique si hay impuestos impagos o certificados de impuestos antes del cierre.${showOwner ? "" : " El propietario registrado aparece en el sitio del tasador de propiedades del condado."}`
      : `Source: ${esc(String(p.AssessmentYear))} county property tax roll (published statewide by the Florida Department of Revenue), matched to this listing ${p.MatchedBy === "mls_parcel" ? "by the parcel number on the MLS listing" : "by location and address"}. Tax estimates use the county's actual tax rate when available (otherwise an approximate rate) and don't include the buyer's own exemptions beyond homestead; the tax collector link shows the actual bills and whether they've been paid. Check for unpaid taxes or tax certificates before closing.${showOwner ? "" : " The owner of record is shown on the county property appraiser's site."}`}</p>
  </section>`;
}
/* ---------------- flood & elevation ---------------- */
// Ground elevation (USGS) next to the listing's flood zone, with FEMA's official map for the address.
function loadFloodFor(l) {
  if (!isMls(l) || l.demo?.FloodZoneFema) return;
  store.loadHomeFacts(l.ListingId).then((x) => {
    const r = x?.flood; // { known, zone, risk, source, date }
    if (!r?.known) return;
    setFemaZone(l, r.zone || "");
    if (location.hash === `#/home/${l.ListingId}`) { const sec = $("#flood"); if (sec) sec.outerHTML = floodHTML(l); }
  });
}
const FEMA_RISK = { X: "minimal risk · outside FEMA's special flood hazard areas", "X0.2": "moderate risk (0.2% annual chance) · outside the special flood hazard areas", D: "undetermined risk" };
function floodHTML(l) {
  const d = l.demo || {};
  const fema = d.FloodZoneFema;
  if (fema) {
    const z = fema === "none" ? null : fema;
    const label = !z ? `<span class="muted">No FEMA zone mapped here</span>`
      : `Zone ${esc(z === "X0.2" ? "X (shaded)" : z)} · ${esc(FEMA_RISK[z] || "high risk · flood insurance is usually required with a mortgage")}`;
    return floodSection(l, "Flood zone (FEMA map)", label);
  }
  const zone = isMls(l) ? d.FloodZone : null;
  const note = zone === "X" ? " · lower risk" : /^[AV]/i.test(String(zone)) ? " · flood insurance is usually required with a mortgage" : " · check the FEMA map";
  return floodSection(l, "Flood zone (from the listing)", zone ? `${esc(zone)}${note}` : `<span class="muted">Not stated in the listing</span>`);
}
function floodSection(l, zoneLabel, zoneHTML) {
  const fema = `https://msc.fema.gov/portal/search?AddressQuery=${encodeURIComponent(l.AddressHidden ? addressOf(l, { zip: false }) : l.UnparsedAddress || "")}`;
  const e = S.elevation?.get(l.ListingId);
  const elev = e === undefined ? `<span class="muted">Loading…</span>`
    : e === null ? `<span class="muted">Not available</span>`
    : `About ${e.feet < 1 ? "1" : Math.round(e.feet)} ft above sea level <span class="muted" style="font-size:12px">· ${esc(e.source)}</span>`;
  return `<section class="section" id="flood"><h2>Flood &amp; elevation</h2>
    <div class="records-grid">
      <div><small>Ground elevation</small><div>${elev}</div></div>
      <div><small>${zoneLabel}</small><div>${zoneHTML}</div></div>
    </div>
    <p class="muted" style="font-size:13px">Elevation is the ground at the home's map location (NAVD88), not the floor height. Flood insurance depends on the FEMA flood zone and the home's elevation certificate, so ask the seller for the certificate.</p>
    <div class="records-links"><a class="btn btn-ghost" href="${esc(fema)}" target="_blank" rel="noopener noreferrer">FEMA flood map for this address ↗</a></div>
  </section>`;
}
/* ---------------- parks & traffic (OpenStreetMap parks, Florida DOT traffic counts) ---------------- */
const nearbyCache = new Map();
const feetOrMiles = (m) => (m < 300 ? `${Math.max(50, Math.round((m * 3.281) / 50) * 50).toLocaleString(LOCALE)} ft` : `${(m / 1609.34).toFixed(1)} mi`);
function loadPlacesFor(l) {
  if (!isMls(l)) return;
  const draw = (r) => {
    const slot = $("#placesSlot");
    if (!slot || location.hash !== `#/home/${l.ListingId}`) return;
    slot.innerHTML = placesHTML(r);
  };
  if (nearbyCache.has(l.ListingId)) return draw(nearbyCache.get(l.ListingId));
  store.loadHomeFacts(l.ListingId).then((x) => { const r = x?.places; if (r?.known) { nearbyCache.set(l.ListingId, r); draw(r); } });
}
function placesHTML(r) {
  const park = r.park
    ? (r.park.meters === 0 ? `<span translate="no">${esc(r.park.name)}</span> <span class="muted">· the home's map location is inside the park</span>` : `<span translate="no">${esc(r.park.name)}</span> <span>· ${feetOrMiles(r.park.meters)} away</span>`)
    : `<span class="muted">None within 2 miles</span>`;
  const road = r.road
    ? `About ${Number(r.road.carsPerDay).toLocaleString(LOCALE)} cars a day · ${feetOrMiles(r.road.meters)} away`
    : `<span class="muted">None within 1 km (0.6 mi)</span>`;
  return `<section class="section" id="places"><h2>Parks &amp; traffic</h2>
    <div class="records-grid">
      <div><small>Nearest park</small><div>${park}</div></div>
      <div><small>Nearest busy road (${Number(r.busyAadt || 10000).toLocaleString(LOCALE)}+ cars a day)</small><div>${road}</div></div>
    </div>
    <p class="muted" style="font-size:13px">Straight-line distance from the home's map location, not walking distance. Parks: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>. Traffic: Florida DOT annual average daily traffic counts, which cover state-counted roads only. Not from BeachesMLS.</p>
  </section>`;
}
/* ---------------- rooftop solar (Google Solar API; shown only when the site has a key) ---------------- */
function solarHTML(s) {
  const n = (x) => Number(x).toLocaleString("en-US");
  const rows = [
    s.sunHoursPerYear && ["Sunshine on the roof", `${n(s.sunHoursPerYear)} hours a year`],
    s.maxPanels && ["Room for", `up to ${n(s.maxPanels)} panels${s.roofAreaSqFt ? ` · about ${n(s.roofAreaSqFt)} sq ft of usable roof` : ""}`],
    s.typical && ["A typical system here", `${s.typical.kw} kW (${s.typical.panels} panels) · about ${n(s.typical.kwhPerYear)} kWh a year`],
  ].filter(Boolean);
  return `<section class="section" id="solar"><h2>Solar potential</h2>
    <div class="records-grid">${rows.map(([k, v]) => `<div><small>${k}</small><div>${v}</div></div>`).join("")}</div>
    <p class="muted" style="font-size:12px">Estimated by Google's Solar API from aerial imagery${s.imageryDate ? ` (${esc(s.imageryDate)})` : ""}. Energy figures are before inverter losses; get a quote from a licensed installer.</p>
  </section>`;
}
function loadSolarFor(l) {
  if (!["Single Family", "Townhouse", "Multi-Family"].includes(l.PropertyType) || l.AddressHidden) return;
  store.loadSolar(l.ListingId).then((r) => {
    if (!r?.available || location.hash !== `#/home/${l.ListingId}`) return;
    const slot = $("#solarSlot");
    if (slot) slot.outerHTML = solarHTML(r.solar);
  });
}

/* ---------------- zoned public schools (district attendance zones + Florida DOE grades) ---------------- */
const SCHOOL_DISTRICTS = {
  "Palm Beach": ["School District of Palm Beach County", "https://www.palmbeachschools.org/departments/planning-and-intergovernmental-relations/gis-map-catalog"],
  Broward: ["Broward County Public Schools", "https://www.browardschools.com/bcps-departments/strategy-innovation/demographics-enrollment-planning/maps-and-data/maps/boundary-maps"],
  "Miami-Dade": ["Miami-Dade County Public Schools", "https://www.dadeschools.net/"],
};
const LEVEL_LABEL = { elementary: "Elementary school", middle: "Middle school", high: "High school" };
function schoolsHTML(l, r) {
  const [district, url] = SCHOOL_DISTRICTS[l.County] || ["the school district", null];
  const rows = r.schools.map((x) => `<div><small>${LEVEL_LABEL[x.level]}</small><div><span translate="no">${esc(x.name)}</span>
    ${x.grade ? `<span class="grade-badge grade-${esc(x.grade)}" aria-label="${isEs ? "Calificación" : "Grade"} ${esc(x.grade)}">${esc(x.grade)}</span>` : `<span class="muted">· not graded</span>`}</div></div>`).join("");
  return `<section class="section" id="schools"><h2>Schools</h2>
    <div class="records-grid">${rows}</div>
    <p class="muted" style="font-size:13px">Public schools this home's map location is zoned for, from ${esc(district)}'s attendance zones, with ${esc(r.gradesYear || "the latest")} Florida Department of Education school grades (A to F). Zones can change, and magnet, choice and charter schools enroll differently: confirm the assigned schools with the district before you buy.</p>
    <div class="records-links">${url ? `<a class="btn btn-ghost" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(district)} ↗</a>` : ""}
      <a class="btn btn-ghost" href="https://www.fldoe.org/accountability/accountability-reporting/school-grades/" target="_blank" rel="noopener noreferrer">Florida school grades ↗</a></div>
  </section>`;
}
function loadSchoolsFor(l) {
  if (!isMls(l) || !SCHOOL_COUNTIES.includes(l.County)) return;
  store.loadHomeFacts(l.ListingId).then((x) => {
    const r = x?.schools;
    if (!r?.schools?.length || location.hash !== `#/home/${l.ListingId}`) return;
    const slot = $("#schoolsSlot");
    if (slot) slot.outerHTML = schoolsHTML(l, r);
  });
}

function loadElevationFor(l) {
  S.elevation ||= new Map();
  if (S.elevation.has(l.ListingId)) return;
  S.elevation.set(l.ListingId, undefined);
  store.loadElevation(Number(l.Latitude), Number(l.Longitude)).then((e) => {
    S.elevation.set(l.ListingId, e || null);
    if (location.hash === `#/home/${l.ListingId}`) { const sec = $("#flood"); if (sec) sec.outerHTML = floodHTML(l); }
  });
}

const fmtMonthYear = (iso) => (iso ? new Date(iso + "T12:00:00").toLocaleDateString(LOCALE, { month: "short", year: "numeric" }) : "");
const stateDate = date => fmtMonthYear(date + "-01");
const stateSaleText = ({ price, date }) => (price ? fmt$(price) + " · " : "") + esc(stateDate(date));
function stateHistoryHTML(sales) {
  if (!sales.length) return "";
  const table = sales.length > 1 ? `<h3>Sale history</h3>
    <table><thead><tr><th>Date</th><th class="num">Price</th></tr></thead>
    <tbody>${sales.map(s => `<tr><td>${esc(stateDate(s.date))}</td><td class="num">${s.price ? fmt$(s.price) : "—"}</td></tr>`).join("")}</tbody></table>` : "";
  return `<div class="sale-history">${table}
    <p class="muted" style="font-size:12px">Florida Department of Revenue records. Some older and recent sales may be missing.</p></div>`;
}
function saleHistoryHTML(h) {
  if (!h?.sales?.length) return "";
  return `<div class="sale-history"><h3>Sale history</h3>
    <table><thead><tr><th>Date</th><th class="num">Price</th><th>Type</th></tr></thead><tbody>
    ${h.sales.slice(0, 6).map((x) => `<tr class="${x.marketSale ? "" : "nonsale"}"><td>${esc(fmtMonthYear(x.date))}</td>
      <td class="num">${x.marketSale ? fmt$(x.price) : x.price ? `<span title="Nominal amount on a non-sale transfer">${fmt$(x.price)}</span>` : "—"}</td>
      <td>${esc(x.marketSale ? (x.armsLength ? "Sale" : "Sale (not arm's-length)") : "Transfer, not a sale")}${x.type ? ` <span class="muted">· ${esc(titleCase(x.type))}</span>` : ""}</td></tr>`).join("")}
    </tbody></table>
    <p class="muted" style="font-size:12px">From the county property appraiser. Recent sales can take a few weeks to appear.</p></div>`;
}
// Load the county appraiser's sale history and actual bill, then redraw the records section.
function loadHistoryFor(l) {
  const p = l.Parcel;
  if (!p?.ParcelId || l.History !== undefined || !["Broward", "Palm Beach"].includes(l.County)) return;
  l.History = null;
  store.loadHistory(l.County, p.ParcelId).then((h) => {
    if (!h) return;
    l.History = h;
    const sec = $("#records");
    if (sec && location.hash === `#/home/${l.ListingId}`) sec.outerHTML = publicRecordsHTML(l);
  });
}
// Tax sites that can't open one parcel by link (Palm Beach, Martin): show the number with a copy button.
function taxHint(county, parcelId) {
  const shown = county === "Palm Beach" ? formatPcn(parcelId) : String(parcelId || "");
  const copy = county === "Palm Beach" ? String(parcelId || "").replace(/\D/g, "") : String(parcelId || "");
  return `<p class="pbc-hint">${esc(county)}'s tax site opens to a search: paste parcel <b>${esc(shown)}</b>
    <button type="button" class="linkbtn" data-copy="${esc(copy)}">Copy</button></p>`;
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-copy]");
  if (!b) return;
  try { await navigator.clipboard.writeText(b.dataset.copy); toast("Parcel number copied"); }
  catch { toast(`Parcel number: ${b.dataset.copy}`); }
});

function reviewSummaryHTML(s) {
  if (!s) return "";
  return `<div class="reviews-head">
    <div>
      <div class="score-big">${s.avg.toFixed(1)}</div>
      ${stars(s.avg)}
      <p class="muted" style="margin-top:4px">${s.count} certified tour${s.count > 1 ? "s" : ""}</p>
    </div>
    <div class="cat-bars">
      ${store.RATING_CATEGORIES.filter((c) => c.key !== "overall" && s.cats[c.key] != null).map((c) =>
        `<div class="cat-bar"><span>${c.label}</span><span class="track"><span class="fill" style="width:${(s.cats[c.key] / 5) * 100}%"></span></span><b>${s.cats[c.key].toFixed(1)}</b></div>`).join("")}
    </div>
  </div>`;
}

/* ---------------- reviewer levels and badges (js/reviewer.js) ---------------- */
// Worked out from the reviews the page already has; recomputed only when they change.
let rvMemo = { key: "", levels: new Map(), first: new Map() };
const typeOfListing = (id) => S.byId.get(id)?.PropertyType || null;
function reviewerInfo() {
  const all = store.getAllReviews();
  const key = `${all.length}|${all.reduce((n, r) => n + (Number(r.helpful) || 0), 0)}|${all.filter((r) => !r.status || r.status === "published").length}`;
  if (rvMemo.key !== key) {
    const first = firstReviews(all), levels = new Map();
    rvMemo = { key, first, levels, all };
  }
  const m = rvMemo;
  return {
    level(userId) {
      if (!m.levels.has(userId)) m.levels.set(userId, reviewerStats(m.all, userId, { first: m.first, typeOf: typeOfListing }).level);
      return m.levels.get(userId);
    },
    isFirst: (r) => isFirstToTour(r, m.first),
    stats: (userId) => reviewerStats(m.all, userId, { first: m.first, typeOf: typeOfListing }),
  };
}
function levelTagHTML(userId) {
  const L = reviewerInfo().level(userId);
  return L.key === "visitor" ? "" : `<span class="rv-level rv-${L.key}" title="${esc(L.about)}">${esc(L.name)}</span>`;
}
/** Toasts a new level or badge once (remembered per account in this browser); quiet the first time it runs. */
function noteReviewerProgress() {
  if (!S.user) return;
  const s = reviewerInfo().stats(S.user.id);
  const now = { level: s.level.key, badges: s.badges.filter((b) => b.earned).map((b) => b.key) };
  const k = `toured.reviewer.${S.user.id}`;
  let before = null;
  try { before = JSON.parse(localStorage.getItem(k) || "null"); localStorage.setItem(k, JSON.stringify(now)); } catch { /* private mode */ }
  if (!before) return;
  const rank = (key) => LEVELS.findIndex((L) => L.key === key);
  const news = [];
  if (rank(now.level) > rank(before.level)) news.push(`You reached ${s.level.name}! See your progress in My reviews.`);
  const got = s.badges.filter((b) => b.earned && !before.badges.includes(b.key)).map((b) => `${b.icon} ${b.name}`);
  if (got.length) news.push(`${got.length === 1 ? "New badge" : "New badges"}: ${got.join(", ")}`);
  news.forEach((t, i) => setTimeout(() => toast(t), i * 2600));
}

// "Tour reviews nearby": up to 3 other reviewed homes within about a quarter mile, nearest first, on listings
// whose own reviews can't be shown (owner's choice, Dec 21). Reviews of other homes only, never this one (so listings whose seller said no to reviews show
// none of their own). Homes with reviews turned off, wrong map points and sample reviews are left out.
const NEARBY_M = 400;
function nearbyReviewsHTML(l) {
  const lat = Number(l.Latitude), lng = Number(l.Longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || l.NoPin) return "";
  const hk = store.homeKeyOf(l), items = [];
  for (const [id, s] of Object.entries(S.summaries || {})) {
    const x = S.byId.get(id);
    if (!x || !s?.count || x.ListingId === l.ListingId || x.NoPin || x.CommentsOff) continue;
    const xk = store.homeKeyOf(x);
    if (hk && xk === hk) continue;
    const m = 111000 * Math.hypot(Number(x.Latitude) - lat, (Number(x.Longitude) - lng) * Math.cos((lat * Math.PI) / 180));
    if (!(m <= NEARBY_M) || reviewsOffFor(x.ListingId, x.MlsNumber, xk)) continue;
    const r = store.getReviewsForHome(x).find((v) => !v.sample && (!v.status || v.status === "published"));
    if (r) items.push({ x, s, m, r });
  }
  if (!items.length) return "";
  items.sort((a, b) => a.m - b.m);
  const where = (m) => m < 40 ? "Same building" : m < 160 ? "Next door or across the street" : `${(m / 1609).toFixed(1)} mi away`;
  return `<div class="nearby-reviews">
          <h3>Tour reviews nearby</h3>
          <p class="muted">Reviews of other homes within a quarter mile, not this one.</p>
          <ul>${items.slice(0, 3).map(({ x, s, m, r }) => `<li>
            <a href="#/home/${esc(x.ListingId)}"><b>${esc(x.AddressHidden ? placeOf(x) || "Florida" : x.StreetAddress)}</b></a>
            <span class="muted nb-where">${where(m)}</span>
            <div class="nb-score">${stars(s.avg)} <b>${s.avg.toFixed(1)}</b> <span class="muted">(${s.count} tour${s.count > 1 ? "s" : ""})</span></div>
            <p class="nb-quote" translate="no">“${esc(r.title)}”</p>
          </li>`).join("")}</ul>
        </div>`;
}

function reviewHTML(r) {
  const isMine = S.user && r.userId === S.user.id;
  const pending = isMine && r.status === "pending", hidden = isMine && r.status === "hidden", off = isMine && r.turnedOff && !hidden;
  const waits = isMine && !hidden && !off && r.heldFor; // "seller", or "check": the MLS hasn't answered yet
  return `<article class="review${pending || hidden || waits || off ? " review-held" : ""}">
    ${waits === "seller" ? `<p class="held-note">Only you can see this for now: the seller asked that reviews not be shown while this home is for sale. It will be published after the home leaves the market.</p>` : waits ? `<p class="held-note">Only you can see this for now: we're checking this home's listing with the MLS. It will be published when that's done, unless the seller asked that reviews not be shown.</p>` : pending ? `<p class="held-note">Only you can see this for now: it will appear after a quick check.</p>` : ""}
    ${off ? `<p class="held-note">Only you can see this: reviews are turned off for this home at the seller's request.</p>` : ""}
    ${hidden ? `<p class="held-note">This review was hidden by the site after a review of its content.</p>` : ""}
    <div class="review-top">
      <span class="avatar" aria-hidden="true">${esc(r.displayName.slice(0, 1).toUpperCase())}</span>
      <div>
        <b>${esc(r.displayName)}</b> ${r.sample ? `<span class="sample-flag">Sample</span>` : levelTagHTML(r.userId)}
        <div class="review-meta">Toured ${fmtDate(r.tour.date)} · ${esc(store.TOUR_TYPES[r.tour.type] || r.tour.type)} · Posted ${fmtDate(r.createdAt.slice(0, 10))}${r.earlier ? ` · <span class="earlier-tag" title="This review was written when the home was listed earlier, or from Look up a home. Its condition may have changed since.">Earlier tour</span>` : ""}${reviewerInfo().isFirst(r) ? ` · <span class="rv-first" title="The first review of this home on iToured">🥇 First review</span>` : ""}</div>
      </div>
      <span class="verified-pill" title="The reviewer certified they toured this home in person">${CHECK} Certified tour</span>
    </div>
    <div style="margin-top:8px">${stars(r.ratings.overall)}</div>
    <h4 translate="no">${esc(r.title)}</h4>
    ${r.body ? `<p translate="no">${esc(r.body)}</p>` : ""}
    ${tapAnswers(r).length ? `<div class="review-taps">${tapAnswers(r).map(([q, v]) => `<span><span>${q}</span>: <b>${v}</b></span>`).join("")}</div>` : ""}
    ${r.pros || r.cons ? `<div class="pros-cons">${r.pros ? `<div class="pro"><b>Liked</b><span translate="no">${esc(r.pros)}</span></div>` : ""}${r.cons ? `<div class="con"><b>Watch out for</b><span translate="no">${esc(r.cons)}</span></div>` : ""}</div>` : ""}
    ${r.tags?.length ? `<div class="review-tags">${r.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div>` : ""}
    <div class="helpful">
      ${r.status && r.status !== "published" ? "" : `<button type="button" data-helpful="${r.id}">👍 Helpful${r.helpful ? ` (${r.helpful})` : ""}</button>`}
      ${isMine ? `<button type="button" class="linkbtn" data-edit-review="${r.id}">Edit</button><button type="button" class="linkbtn danger" data-delete="${r.id}">Delete</button>` : store.isRemote() && !r.sample ? `<button type="button" class="linkbtn report-link" data-report="${r.id}">Report</button>` : ""}
    </div>
  </article>`;
}

/* ---------------- mortgage calc ---------------- */
function renderCalc(l) {
  const el = $("#calc");
  const st = { down: S.f.payDown ?? PAY_DEFAULTS.down, rate: S.f.payRate ?? PAY_DEFAULTS.rate, years: PAY_DEFAULTS.years };
  const usable = (box, v) => Number.isFinite(v) && v >= Number(box.min) && v <= Number(box.max);
  const draw = () => {
    const { pi, tax, ins, flood, hoa, total } = monthlyCost(l, { ...st, useListingTax: true });
    const { lot } = monthlyCost(l, { ...st, useListingTax: true });
    const parts = [["Principal & interest", pi, "#0b6e63"], ["Property tax", tax, "#5aa6c9"], ["Home insurance", ins, "#f2a516"], ["Flood insurance", flood, "#7a5af5"], ["HOA", hoa, "#e8563f"], ["Lot rent", lot, "#8a6d3b"]].filter((p) => p[1] > 0);
    const lotNote = lotRent(l.demo?.PublicRemarks), lotUnknown = !!l.demo?.LotRentMissing || (lotNote && !lot);
    $(".total", el).textContent = fmt$(total) + (lotUnknown || hoaUnknown(l) ? "+" : "") + "/mo";
    $(".bar", el).innerHTML = parts.map(([, v, c]) => `<span style="width:${(v / total) * 100}%;background:${c}"></span>`).join("");
    $(".legend", el).innerHTML = parts.map(([k, v, c]) => `<span><i style="background:${c}"></i>${k}: ${fmt$(v)}</span>`).join("");
    if (l.demo?.HoaMissing) $(".legend", el).insertAdjacentHTML("beforeend", `<span class="hoa-missing">HOA not included: not given in the listing</span>`);
    else if (hoaOdd(l)) $(".legend", el).insertAdjacentHTML("beforeend", `<span class="hoa-missing">HOA not included: the fee in the listing looks wrong</span>`);
    if (lotUnknown) $(".legend", el).insertAdjacentHTML("beforeend", `<span class="hoa-missing">Lot rent not included: the description mentions it but not the amount</span>`);
    else if (lot) $(".legend", el).insertAdjacentHTML("beforeend", `<span class="muted lot-from">Lot rent from the listing description</span>`);
    // Cash needed to buy: the down payment plus closing costs, which Freddie Mac puts at 2%–5% of the price.
    const price = Number(l.ListPrice) || 0, downAmt = price * Math.min(Math.max(st.down, 0), 100) / 100;
    const cLo = price * 0.02, cHi = price * 0.05, r = (v) => Math.round(v / 10) * 10;
    // One-time fees the description says are due at purchase (club joining fee, capital contribution: js/remarks.js).
    const fees = upfrontFees(l.demo?.PublicRemarks), feeSum = fees.reduce((t, x) => t + (x.amount || 0), 0);
    $(".cash", el).innerHTML = `<h4>Cash needed to buy (est.)</h4>
      <div class="cash-row"><span>Down payment (${+Number(st.down).toFixed(2)}%)</span><b>${fmt$(r(downAmt))}</b></div>
      <div class="cash-row"><span>Closing costs (2%–5%)</span><b>${fmt$(r(cLo))}–${fmt$(r(cHi))}</b></div>
      ${fees.map((x) => `<div class="cash-row cash-fee"><span>${x.amount ? "Fee in the description" : "Fee mentioned, amount not given"}</span><b>${x.amount ? fmt$(x.amount) : "?"}</b></div>`).join("")}
      <div class="cash-row cash-total"><span>Total at closing</span><b>${fmt$(r(downAmt + cLo + feeSum))}–${fmt$(r(downAmt + cHi + feeSum))}${fees.some((x) => !x.amount) ? "+" : ""}</b></div>
      ${fees.length ? `<p class="cash-fee-note">From the listing description: ${[...new Set(fees.map((x) => x.text))].map((x) => `“${esc(x)}”`).join(" ")} Ask the listing agent what's due at closing and whether any of it is refundable.</p>` : ""}
      <p class="muted cash-note"><span>Closing costs usually run 2% to 5% of the price; your lender's Loan Estimate has the real figure. The deposit you pay when the contract is signed counts toward this total, not on top of it.</span> <span>Source:</span> <a href="https://myhome.freddiemac.com/buying/understanding-costs" target="_blank" rel="noopener noreferrer">Freddie Mac</a></p>`;
  };
  el.innerHTML = `<h3>Monthly cost estimate</h3><div class="total"></div><div class="bar"></div><div class="legend"></div><div class="cash"></div>
    <div style="margin-top:12px">
      <label>Down payment (%)<input type="number" min="0" max="100" step="1" value="${st.down}" data-k="down"></label>
      <label>Interest rate (%)<input type="number" min="0" max="20" step="0.05" value="${st.rate}" data-k="rate"></label>
      <label>Loan term (yrs)<input type="number" min="5" max="40" step="5" value="${st.years}" data-k="years"></label>
    </div>
    ${S.rate ? `<p class="muted calc-rate">Rate: this week's average 30-year fixed rate, ${S.rate.rate30}% (Freddie Mac, week of ${esc(fmtDate(S.rate.asOf))}). Your rate depends on your credit and loan.</p>` : ""}`;
  el.addEventListener("input", (e) => { const k = e.target.dataset.k; if (!k) return; const v = parseFloat(e.target.value); if (usable(e.target, v)) { st[k] = v; draw(); } });
  // Left empty or out of range: the estimate keeps the last usable number, and the box shows it again.
  el.addEventListener("change", (e) => { const k = e.target.dataset.k; if (k && !usable(e.target, parseFloat(e.target.value))) e.target.value = st[k]; });
  draw();
}

/* ---------------- review form ---------------- */
// An unfinished review stays in this browser for 7 days (signing in can reload the page on some phones, and people get
// interrupted). Never the certification: that's ticked when posting.
// Kept for the account that started it (js/store.js), and posted only by that account.
let reviewBy = null; // the open form: { who: account id, or null while not signed in }
/** Someone else is signed in now: a review another account started leaves the screen, and waits for that account. */
function reviewAccountChanged(was = null) {
  const id = S.user?.id;
  // A tour request or problem report another account started: its name, phone, message and consent go, also when they only signed out.
  if (contactBy && contactBy !== id) {
    for (const m of ["#contactModal", "#problemModal"]) { $(`${m} form`)?.reset(); if ($(m)?.open) $(m).close(); }
    contactBy = null;
  } else if ($("#contactModal").open || $("#problemModal")?.open) contactBy = id || null;
  if ($("#reportModal").open) $("#reportModal").close();
  if (!reviewBy || !$("#reviewModal").open || !id) return; // (signed out: they can sign in again and go on)
  if (!reviewBy.who) reviewBy.who = id; // written as a guest, posted by who signs in
  if (reviewBy.who === id) return;
  $("#reviewModal").close();
  $("#reviewForm").innerHTML = "";
  setTimeout(() => toast("This review was started on another account, so it wasn't posted. It's kept for that account."), 900); // (after "Signed in as…")
}
function saveDraft(l, form, who) {
  const fd = new FormData(form);
  const fields = Object.fromEntries([...fd].filter(([k]) => k !== "certified" && k !== "tag"));
  if (fd.has("tag")) fields.tags = fd.getAll("tag");
  if (!Object.entries(fields).some(([k, v]) => k !== "tourDate" && String(v).trim())) return; // nothing filled in yet
  const { ListingId, UnparsedAddress, StreetAddress, PostalCode, County, Latitude, Longitude } = l;
  store.saveDraft({ home: { ListingId, UnparsedAddress, StreetAddress, PostalCode, County, Latitude, Longitude }, fields }, who);
}
// `prefill`: what someone chose to share from their private tour notes (js/tours.js); it goes in like typed text.
function openReviewForm(l, existing = null, prefill = null) {
  const form = $("#reviewForm"), by = { who: store.accountId() };
  if (!existing) step("reviewOpen");
  const localDay = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const today = localDay(Date.now()), minDate = localDay(Date.now() - 364 * 864e5); // the visitor's own day: in the evening UTC is already tomorrow
  const picks = (name, opts, type = "radio") => `<span class="tag-pick" role="${type === "radio" ? "radiogroup" : "group"}" aria-labelledby="q-${name}">${opts.map(([v, t], i) => `<input type="${type}" name="${name}" value="${esc(v)}" id="p-${name}-${i}"><label for="p-${name}-${i}">${t}</label>`).join("")}</span>`;
  const starRow = (c, req = "") => `<div class="rate-row"><span>${c.label}${req}</span>
        <span class="star-input" role="radiogroup" aria-label="${c.label}">
          ${[5, 4, 3, 2, 1].map((n) => `<input type="radio" id="r-${c.key}-${n}" name="rate-${c.key}" value="${n}"><label for="r-${c.key}-${n}" title="${n} star${n > 1 ? "s" : ""}">★</label>`).join("")}
        </span></div>`;
  if (!existing && S.user && store.getReviews(l.ListingId).some((r) => r.userId === S.user.id)) { toast("You've already reviewed this home."); (l.onReviewChange || renderDetail)(l); return; }
  form.innerHTML = `
    <h2 id="reviewTitle">${existing ? "Edit your review" : "Review your tour"}</h2>
    <p class="muted">${esc(l.UnparsedAddress)}</p>
    ${S.user ? "" : `<p class="signin-needed" id="reviewSignin">You'll sign in with Google when you post. Only your first name and last initial are shown.</p>`}
    <div class="quick-q"><b id="q-tourType">How did you tour it? *</b>${picks("tourType", [["open_house", "Open house"], ["private_showing", "Private showing"], ["builder_tour", "Builder tour"]])}</div>
    <label class="quick-q quick-date"><b>Date you toured *</b><input type="date" name="tourDate" required max="${today}" min="${minDate}" value="${today}"></label>
    <div class="quick-q quick-stars">${starRow({ key: "overall", label: "Overall" }, " *")}</div>
    <div class="quick-q"><b id="q-match">Compared with the photos</b>${picks("match", Object.entries(MATCH))}</div>
    <div class="quick-q"><b id="q-worth">Worth touring?</b>${picks("worth", Object.entries(WORTH))}</div>
    <div class="quick-q"><b id="q-tag">What stood out?</b>${picks("tag", STOOD_OUT.map((t) => [t, t]), "checkbox")}</div>
    <label class="field quick-line">One thing the next buyer should know *<textarea name="title" rows="2" maxlength="140" required placeholder="e.g. Exactly like the photos, but the street is busy"></textarea>
      <small>Describe the home and street, not the people who live nearby.</small></label>
    <details class="more-review" id="moreReview">
      <summary>Add more detail</summary>
      <div class="rate-grid">${store.RATING_CATEGORIES.filter((c) => c.key !== "overall").map((c) => starRow(c)).join("")}</div>
      <label class="field" for="reviewBody">Your tour, in detail</label>
      <div class="write-ideas">
        <b>Not sure what to write? Things buyers only learn in person:</b>
        <ul>
          <li>Visible moisture staining, or signs of previous water damage</li>
          <li>Road noise, or a busier street than you expected</li>
          <li>Poor workmanship or signs of deferred maintenance</li>
          <li>An awkward floor plan that the photos hide</li>
          <li>Positive surprises, like better natural light or a quieter neighborhood than expected</li>
        </ul>
      </div>
      <textarea id="reviewBody" name="body" maxlength="2000"></textarea>
      <div class="field-row">
        <label class="field">What you liked<input name="pros" maxlength="140"></label>
        <label class="field">Watch out for<input name="cons" maxlength="140"></label>
      </div>
    </details>
    <label class="certify"><input type="checkbox" name="certified" required>
      <span>I certify that I personally toured <b>${esc(l.StreetAddress)}</b> in person on the date above, that this review reflects my own experience, and that I am not the owner, listing agent, or affiliated with the seller.</span></label>
    <div class="form-error" id="reviewErr" role="alert"></div>
    <div class="modal-actions">
      <button class="linkbtn" value="cancel" formnovalidate>Cancel</button>
      <button class="btn" value="ok" id="reviewPost">${existing ? "Save changes" : S.user ? "Post review" : "Sign in and post"}</button>
    </div>`;
  const setTaps = (v) => {
    for (const k of ["match", "worth"]) for (const x of $$(`[name=${k}]`, form)) x.checked = x.value === v[k];
    for (const x of $$("[name=tag]", form)) x.checked = !!v.tags?.includes(x.value);
  };
  if (existing) { // fill in the review being edited (the tour has to be certified again)
    form.tourDate.value = existing.tour?.date || today;
    form.tourType.value = existing.tour?.type || form.tourType.value;
    for (const [k, v] of Object.entries(existing.ratings || {})) { const r = form.querySelector(`#r-${k}-${v}`); if (r) r.checked = true; }
    form.title.value = existing.title || ""; form.body.value = existing.body || "";
    form.pros.value = existing.pros || ""; form.cons.value = existing.cons || "";
    setTaps(existing);
  }
  const draft = existing ? null : prefill?.fields ? prefill : store.getDraft(l.ListingId);
  if (draft) setTaps(draft.fields);
  for (const [k, v] of Object.entries(draft?.fields || {})) {
    if (k === "tags") continue;
    if (k.startsWith("rate-")) { const r = form.querySelector(`#r-${CSS.escape(k.slice(5))}-${CSS.escape(v)}`); if (r) r.checked = true; }
    else if (form.elements[k] && (k !== "tourDate" || v >= minDate)) form.elements[k].value = v;
  }
  if (prefill && !prefill.fields && !existing) {
    if (prefill.tourDate >= minDate && prefill.tourDate <= today) form.tourDate.value = prefill.tourDate;
    if (prefill.rating) form.querySelector(`#r-overall-${prefill.rating}`).checked = true;
    if (prefill.title) form.title.value = prefill.title;
    if (prefill.body) form.body.value = prefill.body;
    if (prefill.pros) form.pros.value = prefill.pros;
    if (prefill.cons) form.cons.value = prefill.cons;
    if (prefill.tags?.length) setTaps({ tags: prefill.tags });
  }
  // The detailed part opens by itself when it already holds something.
  $("#moreReview").open = Boolean(form.elements.body.value || form.elements.pros.value || form.elements.cons.value || $("#moreReview .star-input input:checked"));
  form.oninput = existing ? null : () => saveDraft(l, form, by.who);
  const showErrors = (list) => { $("#reviewErr").innerHTML = list.map(esc).join("<br>"); $("#reviewErr").scrollIntoView({ block: "nearest" }); };
  const readForm = () => {
    const fd = new FormData(form);
    const ratings = {};
    for (const c of store.RATING_CATEGORIES) { const v = fd.get(`rate-${c.key}`); if (v) ratings[c.key] = Number(v); }
    return {
      tourDate: fd.get("tourDate"), tourType: fd.get("tourType"), ratings,
      title: String(fd.get("title") || "").replace(/\s+/g, " ").trim(), body: fd.get("body"), pros: fd.get("pros"), cons: fd.get("cons"),
      match: fd.get("match"), worth: fd.get("worth"), tags: fd.getAll("tag"), certified: fd.get("certified") === "on", lang: isEs ? "es" : "en",
      ...(prefill?.extra || {}),
    };
  };
  form.onsubmit = async (e) => {
    if (e.submitter?.value !== "ok") return;
    e.preventDefault();
    const input = readForm();
    // What's missing, before asking anyone to sign in.
    const missing = store.validateReview(input, { user: S.user || {}, listing: null, editing: true });
    if (missing.length) { showErrors(missing); return; }
    $("#reviewErr").textContent = "";
    if (!S.user) {
      // Not signed in: sign in now, then post what they wrote (the form stays open behind).
      requireAuth(() => {
        $("#reviewSignin")?.remove();
        if (reviewBy !== by || !$("#reviewModal").open) return; // another account's review: closed (reviewAccountChanged)
        $("#reviewPost").textContent = "Post review";
        if (store.getReviews(l.ListingId).some((r) => r.userId === S.user?.id)) { $("#reviewErr").textContent = "You've already reviewed this home. Edit that review from My reviews."; return; }
        form.requestSubmit($("#reviewPost"));
      }, "Sign in to post your review. It stays open behind this window, so nothing you typed is lost.");
      return;
    }
    if (by.who && by.who !== S.user.id) { reviewAccountChanged(); return; }
    by.who = S.user.id;
    $("#reviewPost").disabled = true; // one press, one review
    try {
      const saved = existing
        ? await store.updateReview(existing.id, input, { listing: l, user: S.user })
        : await store.addReview(input, { listing: l, user: S.user });
      $("#reviewModal").close();
      if (!existing) { store.clearDraft(by.who); prefill?.onPosted?.(); setTimeout(() => engaged("review"), 1000); step("reviewSent"); if (!saved?.held && !saved?.heldFor) step("reviewLive"); }
      S.summaries = store.getReviewSummaries(S.listings);
      if (l.onReviewChange) l.onReviewChange(l);
      else { renderDetail(l); ($("#reviewList") || $("#reviews"))?.scrollIntoView({ behavior: "smooth" }); }
      toast(saved?.heldFor === "seller" ? "Thanks! Your review is saved. It will be published after this home leaves the market."
        : saved?.heldFor ? "Thanks! Your review is saved. It will be published once we've checked this home's listing with the MLS."
        : saved?.held ? "Thanks! Your review will appear after a quick check." : existing ? "Review updated" : "Review posted — thanks for helping other buyers");
      if (!saved?.held) setTimeout(noteReviewerProgress, 2600); // "You're now a Scout" after the thank-you
    } catch (err) {
      if (!existing) saveDraft(l, form, by.who); // also there on the next visit
      showErrors(err.errors || [err.message]);
    }
    $("#reviewPost")?.removeAttribute("disabled");
  };
  reviewBy = by;
  $("#reviewModal").showModal();
  $("#reviewModal").scrollTop = 0;
}

/* ---------------- report a review ---------------- */
let reportingId = null;
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-report]");
  if (!b) return;
  requireAuth(() => {
    reportingId = b.dataset.report;
    $("#reportForm").reset();
    $("#reportStatus").textContent = "";
    $("#reportReasons").innerHTML = Object.entries(store.REPORT_REASONS).map(([k, t], i) =>
      `<label class="check"><input type="radio" name="reason" value="${k}" ${i === 0 ? "" : ""} required> ${esc(t)}</label>`).join("");
    $("#reportModal").showModal();
  });
});
$("#reportForm").addEventListener("submit", async (e) => {
  if (e.submitter?.value !== "ok") return;
  e.preventDefault();
  const fd = new FormData(e.target);
  if (!fd.get("reason")) { $("#reportStatus").textContent = "Choose a reason."; return; }
  try {
    const r = await store.reportReview(reportingId, fd.get("reason"), fd.get("note"));
    $("#reportModal").close();
    toast(r.already ? "You've already reported this review." : "Thanks, we'll take a look.");
  } catch (err) { $("#reportStatus").textContent = err.message; }
});

/* ---------------- chat assistant (netlify/lib/assistant.mjs) ----------------
   A chat bubble that answers home-buying questions and runs searches. The AI only sees the
   conversation and the current filters; results, counts and listing details come from the MLS index
   here in the browser, so no listing data is sent to the AI service. */
const asst = { history: [], busy: false, el: null };
const ASST_KEY = "itoured.assistant";
// Words that mean "something on the site is broken" (English and Spanish), so the report button shows even when
// the AI doesn't flag it.
const SITE_PROBLEM = /\b(bug|glitch|broken|crash(es|ed|ing)?|error|(isn'?t|is not|not|doesn'?t|does not|won'?t|will not|stopped) (work|working|load|loading|show|showing|open|opening)|can'?t (load|open|see|click|tap)|no (funciona|carga|abre)|se (cae|traba|congela)|falla)\b/i;
async function initAssistant() {
  let on = false;
  try { on = (await (await fetch("/api/assistant")).json()).enabled; } catch {}
  if (!on) return;
  try { asst.history = JSON.parse(sessionStorage.getItem(ASST_KEY) || "[]").slice(-20); } catch { asst.history = []; }
  const t = isEs
    ? { open: "Pregúntale a iToured", title: "Asistente de iToured", sub: "IA · puede equivocarse", ph: "Pregunte o describa una casa…", send: "Enviar",
        hi: "¡Hola! Dígame qué casa busca (zona, precio, habitaciones…) y la busco por usted, o pregúnteme sobre cómo comprar en el sur de la Florida.",
        chips: ["Condominio de 2 hab. en Broward por menos de $250K", "Casa con piscina cerca de la playa", "¿Qué es una cuota especial (special assessment)?"],
        report: "Reportar un problema del sitio", reportBtn: "Reportar un problema",
        note: "No comparta datos personales aquí. Las respuestas las escribe la IA Gemini de Google." }
    : { open: "Ask iToured", title: "iToured assistant", sub: "AI · can make mistakes", ph: "Ask or describe a home…", send: "Send",
        hi: "Hi! Tell me what you're looking for (area, price, bedrooms…) and I'll search for you, or ask me anything about buying a home in South Florida.",
        chips: ["2-bed condo in Broward under $250K", "House with a pool near the beach", "What's a special assessment?"],
        report: "Report a problem with the site", reportBtn: "Report a problem",
        note: "Please don't share personal details here. Replies are written by Google's Gemini AI." };
  const wrap = document.createElement("div");
  wrap.className = "asst";
  wrap.innerHTML = `
    <button class="asst-bubble" type="button" aria-controls="asstPanel" aria-expanded="false" aria-label="${t.open}" translate="no">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4h0A1.5 1.5 0 0 1 4 14.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>
      <span>${t.open}</span></button>
    <section class="asst-panel" id="asstPanel" role="dialog" aria-label="${t.title}" hidden>
      <header class="asst-head"><img src="assets/brand/toured-icon.svg" width="30" height="30" alt="" />
        <div><b>${t.title}</b><small>${t.sub}</small></div>
        <button class="asst-x" type="button" aria-label="${isEs ? "Cerrar" : "Close"}">×</button></header>
      <div class="asst-log" aria-live="polite"></div>
      <div class="asst-chips" translate="no">${t.chips.map((c) => `<button type="button">${esc(c)}</button>`).join("")}<button type="button" class="asst-chip-report" data-asst-report>${esc(t.report)}</button></div>
      <form class="asst-form"><label class="sr-only" for="asstInput">${t.ph}</label>
        <textarea id="asstInput" rows="1" maxlength="1000" placeholder="${t.ph}"></textarea>
        <button type="submit">${t.send}</button></form>
      <p class="asst-note">${t.note}</p>
    </section>`;
  document.body.appendChild(wrap);
  asst.el = wrap;
  const panel = wrap.querySelector(".asst-panel"), bubble = wrap.querySelector(".asst-bubble");
  const log = wrap.querySelector(".asst-log"), input = wrap.querySelector("textarea"), chips = wrap.querySelector(".asst-chips");
  const save = () => { try { sessionStorage.setItem(ASST_KEY, JSON.stringify(asst.history.slice(-20))); } catch {} };
  const say = (role, html) => {
    const d = document.createElement("div");
    d.className = `asst-msg asst-${role}`;
    if (role === "me" || role === "bot") d.setAttribute("translate", "no"); // the visitor's and the AI's own words
    d.innerHTML = html; log.appendChild(d); log.scrollTop = log.scrollHeight; return d;
  };
  const text = (s) => esc(s).replace(/\n/g, "<br>");
  const render = () => { log.innerHTML = ""; say("bot", text(t.hi)); for (const m of asst.history) say(m.role === "user" ? "me" : "bot", text(m.content)); chips.hidden = asst.history.length > 0; };
  const open = () => { step("chatOpen"); panel.hidden = false; bubble.hidden = true; bubble.setAttribute("aria-expanded", "true"); document.body.classList.add("asst-open"); render(); input.focus(); };
  const close = () => { panel.hidden = true; bubble.hidden = false; bubble.setAttribute("aria-expanded", "false"); document.body.classList.remove("asst-open"); };
  bubble.addEventListener("click", open);
  wrap.querySelector(".asst-x").addEventListener("click", close);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) close(); });

  // A search result inside the chat: what was searched, the count, the top three homes, a link to all.
  const resultHTML = (r, ai) => {
    const n = S.results.length;
    const homes = S.results.slice(0, 3).map((l) => `<a class="asst-home" href="#/home/${esc(l.ListingId)}">
        ${l.primaryPhotoUrl ? `<img src="${esc(l.primaryPhotoUrl)}" alt="" loading="lazy" />` : `<span class="asst-noimg"></span>`}
        <span><b>${fmt$(l.ListPrice)}</b> · ${l.BedroomsTotal ? `${l.BedroomsTotal} ${isEs ? "hab." : "bd"}, ${l.BathroomsTotalInteger ?? "n/a"} ${isEs ? "baños" : "ba"}` : esc(l.PropertyType)}
          <br><span translate="no">${esc(l.StreetAddress || "")}${l.City ? `, ${esc(l.City)}` : ""}</span>
          <small>${isEs ? "Cortesía de" : "Courtesy of"} <span translate="no">${esc(l.ListOfficeName || "")}</span> · BeachesMLS</small></span></a>`).join("");
    const chipsTxt = chipsFor(S.f).map((c) => `<span>${esc(c.label)}</span>`).join(" · "); // one element each, so the Spanish site translates them
    return `<p class="asst-found"><b>${n.toLocaleString(LOCALE)} ${isEs ? (n === 1 ? "casa" : "casas") : (n === 1 ? "home" : "homes")}</b>${chipsTxt ? ` · ${chipsTxt}` : ""}</p>
      ${r.dropped.length ? `<p class="asst-warn">${isEs ? "Ninguna casa cumplía todo, así que quité:" : "No homes matched everything, so I left out:"} ${r.dropped.map(esc).join("; ")}</p>` : ""}
      ${ai.unsupported?.length ? `<p class="asst-warn">${isEs ? "No pude aplicar:" : "Couldn't apply:"} ${ai.unsupported.map(esc).join("; ")}</p>` : ""}
      ${homes}
      ${n > 3 ? `<button class="asst-all" type="button">${isEs ? `Ver las ${n.toLocaleString(LOCALE)} casas` : `See all ${n.toLocaleString(LOCALE)} homes`}</button>` : ""}`;
  };

  const addReportBtn = (q) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "asst-report"; b.textContent = t.reportBtn;
    // The kind of problem guessed from their words; they can change it.
    const kind = /\b(map|pin|mapa)\b/i.test(q) ? "map" : /\b(filters?|search|filtros?|b[uú]squeda)\b/i.test(q) ? "search"
      : /\b(listing|photos?|price|address|anuncio|fotos?|precio|direcci[oó]n)\b/i.test(q) ? "listing" : "broken";
    b.addEventListener("click", () => reportProblem({ from: "chat", what: q, kind }));
    log.appendChild(b); log.scrollTop = log.scrollHeight;
  };
  async function ask(q) {
    q = q.trim().slice(0, 1000);
    if (!q || asst.busy) return;
    asst.busy = true;
    if (S.partial) await S.fullReady; // its home counts need every home
    step("chatAsk");
    chips.hidden = true;
    input.value = "";
    asst.history.push({ role: "user", content: q });
    save();
    say("me", text(q));
    const typing = say("bot asst-typing", "<i></i><i></i><i></i>");
    const current = Object.fromEntries(Object.entries(S.f).filter(([k]) => !["bounds", "nearMi", "payDown", "payRate"].includes(k) && !(k === "sort" && S.f.sort === "near")));
    try {
      const res = await fetch("/api/assistant", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: asst.history.slice(-12), current }), signal: AbortSignal.timeout(45000) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || res.status);
      typing.remove();
      asst.history.push({ role: "assistant", content: d.reply });
      save();
      const msg = say("bot", text(d.reply));
      // Something on the site is broken: a button that opens "Report a problem" with their words filled in.
      if (d.report || SITE_PROBLEM.test(q)) addReportBtn(q);
      if (d.declined) say("bot asst-warn", isEs ? "iToured no puede buscar según quién vive en una zona ni qué tan segura es. Pruebe con características, precio y ubicación." : "iToured can't search by who lives in an area or by how safe it is. Try home features, price and location instead.");
      if ((d.ideas || []).length) { insight.unmet = d.ideas; if (!d.patch) noteSearch(); }
      if (d.patch) {
        if (!document.body.classList.contains("on-search")) { location.hash = "#/"; await new Promise((r) => setTimeout(r, 50)); }
        const r = await resolveAiPatch(d.patch);
        if (r) {
          const nearMi = r.f.q || r.f.counties.length || r.f.commuteQ ? null : S.f.nearMi; // "add a pool" keeps "near me"
          S.f = r.f;
          setFilters({ bounds: null, nearMi, ...(nearMi != null && r.f.sort === defaults().sort ? { sort: "near" } : {}) });
          const box = document.createElement("div");
          box.className = "asst-result";
          box.innerHTML = resultHTML(r, d);
          msg.after(box);
          box.querySelector(".asst-all")?.addEventListener("click", () => { close(); document.querySelector("#cards")?.scrollIntoView({ behavior: "smooth", block: "start" }); });
          box.querySelectorAll(".asst-home").forEach((a) => a.addEventListener("click", () => { if (innerWidth <= 860) close(); }));
          log.scrollTop = log.scrollHeight;
        }
      }
    } catch (err) {
      typing.remove();
      asst.history.pop();
      save();
      const m = String(err.message);
      say("bot asst-err", m === "limit" || m === "busy" || m === "429"
        ? (isEs ? "Hay muchas preguntas ahora mismo. Intente de nuevo en un minuto, o use la búsqueda de arriba." : "Lots of questions right now. Please try again in a minute, or use the search box above.")
        : (isEs ? "El asistente no está disponible ahora. Intente de nuevo." : "The assistant isn't available right now. Please try again."));
      if (SITE_PROBLEM.test(q)) addReportBtn(q);
    } finally {
      asst.busy = false;
      input.focus();
    }
  }
  wrap.querySelector(".asst-form").addEventListener("submit", (e) => { e.preventDefault(); ask(input.value); });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(input.value); } });
  chips.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.asstReport != null) { reportProblem({ from: "chat" }); return; }
    ask(b.textContent);
  });
}

/* ---------------- admin (site owner) ---------------- */
const admin = { filter: "attention", rows: [], settings: null };
async function renderAdmin() {
  const el = $("#view-admin");
  if (!S.user?.isAdmin) {
    el.innerHTML = `<h1>Admin</h1><div class="empty"><h2>Sign in with the site owner's account</h2><p>This page is only available to the site owner.</p>${S.user ? "" : `<button class="btn" type="button" id="adminIn">Sign in</button>`}</div>`;
    $("#adminIn")?.addEventListener("click", () => requireAuth(() => route()));
    return;
  }
  if (admin.tab === "insights") return renderInsights();
  if (admin.tab === "visits") return renderVisits();
  if (admin.tab === "health") return renderHealth();
  if (admin.tab === "records") return renderRecords();
  if (admin.tab === "leads") return renderLeads();
  if (admin.tab === "market") return renderMarket();
  el.innerHTML = `${adminTabs()}<h1>Review moderation</h1><p class="muted">Loading…</p>`;
  try {
    const [list, settings] = await Promise.all([store.adminListReviews(), store.adminGetSettings()]);
    admin.rows = list.reviews; admin.settings = settings;
  } catch (err) { el.innerHTML = `<h1>Review moderation</h1><p class="form-error">${esc(err.message)}</p>`; return; }
  drawAdmin();
}
const adminTabs = () => `<div class="seg admin-switch">${[["reviews", "Reviews"], ["leads", "Leads"], ["market", "Market report"], ["insights", "Search insights"], ["visits", "Visits"], ["records", "Record checks"], ["health", "Site health"]].map(([k, t]) =>
  `<button type="button" data-admview="${k}" aria-pressed="${(admin.tab || "reviews") === k}">${t}</button>`).join("")}</div>`;
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-admview]");
  if (!b) return;
  admin.tab = b.dataset.admview;
  renderAdmin();
});

const FEATURE_LABELS = { hoaMin: "Minimum HOA", assumable: "Assumable loan", pool: "Pool", waterfront: "Waterfront", view: "View", fireplace: "Fireplace", centralAir: "Central air", basement: "Basement",
  gated: "Gated community", solar: "Solar panels", ev: "EV charging", impactWindows: "Impact windows", boatDock: "Boat dock", oceanAccess: "Ocean access",
  golf: "Golf community", noFloodZone: "Not in a flood zone", cbs: "CBS construction", str: "Short-term rentals OK", newConstruction: "New construction",
  priceReduced: "Price reduced", openHouse: "Open house this week", foreclosure: "Foreclosure", virtualTour: "Virtual tour", hideSenior: "Hide 55+ communities",
  shortSale: "Short sale", auction: "Auctions only", hideAuction: "Hide auctions", seniorOnly: "55+ communities only", noPool: "No pool", petsOk: "Pets allowed (description)", rentalsOk: "Rentals allowed (description)", assumable: "Assumable loan (description)",
  schoolA: "Zoned for A-rated schools", schoolB: "Zoned for A/B-rated schools", view_ocean: "Ocean view", view_water: "Water view", view_golf: "Golf view", view_city: "City view", commute: "Commute time",
  reviewedOnly: "Has tour reviews", noHoa: "No HOA", belowArea: "Priced below area", motivated: "Motivated seller wording", hideOverpriced: "Hide likely overpriced",
  floor_ground: "Ground floor", floor_top: "No units above", floorRange: "Floor range", corner: "Corner unit" };
/* Site health: visitors' browser errors (js/errlog.js -> netlify/lib/errors.mjs), the AI second look and the
   MLS feed, in one place for the site owner. The daily site check's results are on GitHub (Actions tab). */
const PAGE_NAMES = { search: "Search", listing: "Listing page", saved: "Saved homes", tours: "My tours", reviews: "My reviews", lookup: "Look up", admin: "Admin", map: "View on iToured map", page: "Other page", other: "Other" };
async function renderHealth() {
  const el = $("#view-admin");
  const days = admin.healthDays || 7;
  el.innerHTML = `${adminTabs()}<h1>Site health</h1><p class="muted">Loading…</p>`;
  let d, rep;
  try { [d, rep] = await Promise.all([store.adminHealth(days), store.adminReports().catch(() => null)]); } catch (err) { el.innerHTML = `${adminTabs()}<h1>Site health</h1><p class="form-error">${esc(err.message)}</p>`; return; }
  const e = d.errors, a = d.ai, l = a?.last, f = d.feed;
  const syncAge = f?.lastSyncTimestamp ? Math.round((Date.now() - Date.parse(f.lastSyncTimestamp)) / 60000) : null;
  const feedOk = syncAge != null && syncAge < 6 * 60;
  // A full re-pull (after new index fields): homes stay up and are refreshed one by one; new listings and changes wait for it.
  const refreshing = f?.phase === "initial" && f?.lastSyncTimestamp;
  const aiState = !a ? "Unknown" : !a.enabled ? `<b class="ai-bad">Off</b> (no AI key set)` : aiTally(a.results, l, a.yesterday);
  const list = (o) => Object.entries(o || {}).sort((x, y) => y[1] - x[1]).map(([k, n]) => `${esc(PAGE_NAMES[k] || k)} ${n}`).join(", ");
  el.innerHTML = `${adminTabs()}<h1>Site health</h1>
    <p class="muted">Problems on itoured.com in one place. Visitors' errors are anonymous: the error, where in the code and the kind of page, never who or what they typed.</p>
    <ul class="health-list">
      <li><span>Listings feed (BeachesMLS)</span>${f?.lastSyncTimestamp ? `${refreshing ? `<b class="ai-warn">Refreshing every listing</b>${f.refreshStartedAt ? ` since ${esc(fmtDateTime(f.refreshStartedAt))}` : ""} (takes about an hour; new listings and changes show when it's done)` : feedOk ? `<b class="ai-ok">Updating</b>` : `<b class="ai-bad">Not updated for ${Math.round(syncAge / 60)} hours</b>`} · last update ${esc(fmtDateTime(f.lastSyncTimestamp))} · ${fmtN(f.activeCount || 0)} active listings` : `<b class="ai-bad">No update yet</b>`}</li>
      ${d.aiSearch ? `<li><span>AI search (first reading)</span>${!d.aiSearch.enabled ? `<b class="ai-bad">Off</b> (no AI key set)` : aiTally(d.aiSearch, d.aiSearch.lastError ? { ok: false, code: d.aiSearch.lastError.code } : null, d.aiSearch.yesterday)}</li>` : ""}
      <li><span>AI reasoning (second look)</span>${aiState}${a ? ` · used ${a.today} of ${a.dailyLimit} times today` : ""}${l ? ` · last try ${esc(fmtDateTime(l.at))}` : ""}</li>
      <li><span>Visitors' browser errors</span>${e.total ? `<b class="ai-bad">${fmtN(e.total)} in the last ${e.days} days</b> (${e.errors.length} different)` : `<b class="ai-ok">None in the last ${e.days} days</b>`}</li>
      <li><span>Problem reports from visitors</span>${!rep ? "Couldn't load" : rep.open ? `<b class="ai-bad">${fmtN(rep.open)} open</b>${rep.reports.length > rep.open ? ` · ${fmtN(rep.reports.length - rep.open)} fixed` : ""} · see below` : `<b class="ai-ok">None open</b>${rep.reports.length ? ` · ${fmtN(rep.reports.length)} fixed` : ""}`}</li>
      <li><span>Storage</span><button class="linkbtn" type="button" id="storageCheck">Check that saves are kept</button> <span id="storageResult" role="status"></span></li>
      <li><span>Daily site check</span>Runs every morning on GitHub (repository → Actions → Daily site check). If something breaks, GitHub opens an issue titled “Site check failed” and emails you.</li>
    </ul>
    ${reportsHTML(rep)}
    ${dataChecksAdminHTML()}
    <h2 class="health-h">Visitors' browser errors</h2>
    <div class="seg ins-range">${[1, 7, 14].map((n) => `<button type="button" data-healthdays="${n}" aria-pressed="${n === days}">${n === 1 ? "Today" : `Last ${n} days`}</button>`).join("")}</div>
    ${e.errors.length ? `<div class="health-errors">${e.errors.map((x) => `<section class="ins-card health-err">
      <h2>${esc(x.msg)}</h2>
      <p class="muted">${fmtN(x.count)} time${x.count === 1 ? "" : "s"} · last ${esc(fmtDateTime(x.last))} · first ${esc(fmtDateTime(x.first))}</p>
      <p>Where: <code>${esc(x.src || "?")}${x.line ? `:${x.line}` : ""}</code>${x.kind === "promise" ? " (in a background step)" : ""}</p>
      <p>Pages: ${list(x.pages)} · Browsers: ${esc(Object.entries(x.browsers || {}).map(([k, n]) => `${k} ${n}`).join(", "))}${x.langs?.es ? ` · Spanish ${x.langs.es}` : ""}</p>
    </section>`).join("")}</div>
    <p class="muted">Tell Claude about an error here (copy its message) and it can find and fix the cause.</p>` : `<p class="muted">No errors from visitors' browsers${days === 1 ? " today" : ` in the last ${days} days`}.</p>`}`;
}
// Tries the storage service with a test entry of its own: are saves made at the same moment all kept?
document.addEventListener("click", async (e) => {
  if (e.target.id !== "storageCheck") return;
  const out = $("#storageResult"); e.target.disabled = true; out.textContent = "Checking…";
  try {
    const c = await store.adminStorageCheck(), ok = !c.failed && c.single && c.together, codes = c.codes?.length ? ` (codes ${c.codes.join(", ")})` : "";
    out.innerHTML = ok ? `<b class="ai-ok">Working</b>: ${c.tags && c.refusesOld && c.createsOnce ? "saves made at the same moment are all kept" : "saves are kept, one at a time (version check not available)"}${esc(codes)}` : `<b class="ai-bad">Not working</b>: ${esc(c.failed || (c.single ? "single saves are kept, but one made at the same moment as others was lost" : "a save was lost in the test"))}${esc(c.error ? `: ${c.error}` : "")}${esc(codes)}. Tell Claude.`;
  } catch (err) { out.textContent = err.message; }
  e.target.disabled = false;
});
// Listings with questionable data (js/datacheck.js), counted over every listing on the site.
function dataChecksAdminHTML() {
  const counts = dataIssueCounts(S.listings || []);
  const total = (S.listings || []).filter((l) => dataIssues(l).length).length;
  return `<h2 class="health-h">Questionable listing data</h2>
    <p class="muted">${fmtN(total)} of ${fmtN(S.listings?.length || 0)} listings have something that looks wrong or is missing. Their pages show it under “Check with the listing agent”. Only the listing agent can fix it in the MLS.</p>
    <ul class="health-list">${counts.map((c) => `<li><span>${esc(c.label)}</span><b>${fmtN(c.n)}</b></li>`).join("")}</ul>`;
}
// Visitors' problem reports (Report a problem): open ones first, newest first.
const REPORT_KINDS = { broken: "Something isn't working", listing: "Listing information", map: "Map", search: "Search or filters", other: "Something else" };
const REPORT_FROM = { footer: "page footer", chat: "chat assistant", listing: "listing page" };
function reportsHTML(rep) {
  if (!rep?.reports?.length) return `<h2 class="health-h">Problem reports</h2><p class="muted">No reports yet. Visitors can send one from "Report a problem" in the footer, the chat assistant and listing pages.</p>`;
  const list = [...rep.reports].sort((x, y) => (x.status === "open" ? 0 : 1) - (y.status === "open" ? 0 : 1) || y.at.localeCompare(x.at));
  return `<h2 class="health-h">Problem reports</h2><div class="health-errors">${list.map((r) => {
    const home = r.listing && S.byId.get(r.listing);
    return `<section class="ins-card health-report${r.status === "open" ? "" : " is-done"}">
      <h3>${esc(REPORT_KINDS[r.kind] || r.kind)}${r.status === "open" ? "" : ` <span class="muted">· fixed</span>`}</h3>
      <p class="report-what" translate="no">${esc(r.what)}</p>
      <p class="muted">${esc(fmtDateTime(r.at))} · from the ${esc(REPORT_FROM[r.from] || r.from)} · ${esc(r.browser || "")}${r.screen ? `, ${esc(r.screen)}` : ""}${r.lang === "es" ? " · Spanish" : ""}</p>
      ${r.page ? `<p>Page: <a href="${esc(r.page)}" target="_blank" rel="noopener"><code>${esc(r.page.length > 90 ? r.page.slice(0, 90) + "…" : r.page)}</code></a></p>` : ""}
      ${r.listing ? `<p>Listing: ${home ? `<a href="#/home/${esc(r.listing)}">${esc(home.UnparsedAddress)}</a>` : `${esc(r.listing)} <span class="muted">(no longer listed)</span>`}</p>` : ""}
      ${r.email ? `<p>Reply to: <a href="mailto:${esc(r.email)}">${esc(r.email)}</a>${r.account?.name ? ` (${esc(r.account.name)}, signed in)` : ""}</p>` : r.account?.name ? `<p>Signed in as ${esc(r.account.name)} (no email given)</p>` : ""}
      <div class="report-actions">${r.status === "open"
        ? `<button class="btn" type="button" data-report-act="done" data-report-id="${esc(r.id)}">Mark fixed</button>`
        : `<button class="linkbtn" type="button" data-report-act="reopen" data-report-id="${esc(r.id)}">Open again</button>`}
        <button class="linkbtn" type="button" data-report-act="delete" data-report-id="${esc(r.id)}">Delete</button></div>
    </section>`;
  }).join("")}</div>`;
}
document.addEventListener("click", async (ev) => {
  const b = ev.target.closest("[data-report-act]");
  if (!b) return;
  if (b.dataset.reportAct === "delete" && !confirm("Delete this report?")) return;
  b.disabled = true;
  try { await store.adminReportPost({ id: b.dataset.reportId, action: b.dataset.reportAct }); renderHealth(); }
  catch (err) { b.disabled = false; toast(err.message); }
});
document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-healthdays]");
  if (!b) return;
  admin.healthDays = Number(b.dataset.healthdays);
  renderHealth();
});
async function renderInsights() {
  const el = $("#view-admin");
  const days = admin.insightDays || 30;
  el.innerHTML = `${adminTabs()}<h1>Search insights</h1><p class="muted">Loading…</p>`;
  let d;
  try { d = await store.adminInsights(days); } catch (err) { el.innerHTML = `${adminTabs()}<h1>Search insights</h1><p class="form-error">${esc(err.message)}</p>`; return; }
  const table = (title, rows, label = (k) => k, note = "") => `<section class="ins-card"><h2>${title}</h2>${note ? `<p class="muted ins-note">${note}</p>` : ""}${rows.length
    ? `<ol class="ins-list">${rows.map(([k, n]) => { const w = Math.max(4, Math.round((n / rows[0][1]) * 100)); return `<li><span class="ins-bar" style="width:${w}%"></span><span class="ins-k">${label(k)}</span><b>${n.toLocaleString("en-US")}</b></li>`; }).join("")}</ol>`
    : `<p class="muted">No data yet.</p>`}</section>`;
  const home = (id) => { const l = S.byId.get(id); return l ? `<a href="#/home/${esc(id)}">${esc(l.UnparsedAddress)}</a> <span class="muted">${fmt$(l.ListPrice)}</span>` : `<span class="muted">${esc(id)} (no longer listed)</span>`; };
  const maxDay = Math.max(1, ...d.byDay.map((x) => x.searches + x.views));
  el.innerHTML = `${adminTabs()}<h1>Search insights</h1>
    <p class="muted">What visitors searched for and opened on iToured. Anonymous totals: no names, accounts or IP addresses are kept, and search engines are left out. Counts are approximate.</p>
    <div class="seg ins-range">${[7, 30, 90].map((n) => `<button type="button" data-insdays="${n}" aria-pressed="${n === days}">Last ${n} days</button>`).join("")}</div>
    <div class="ins-stats"><div><b>${d.searches.toLocaleString("en-US")}</b><span>searches</span></div><div><b>${d.typedCount.toLocaleString("en-US")}</b><span>typed requests</span></div><div><b>${d.views.toLocaleString("en-US")}</b><span>homes opened</span></div></div>
    ${d.ai ? (() => { const a = d.ai, l = a.last;
      const state = !a.enabled ? `<b class="ai-bad">Off</b> (no AI key set)` : aiTally(a.results, l, a.yesterday);
      return `${aiSearchLine(d.aiSearch)}${voiceLine(d.voice)}<p class="ai-status">AI reasoning (second look): ${state} · ${esc((l && l.model) || a.model)} · used ${a.today} of ${a.dailyLimit} times today${l ? ` · last try ${esc(fmtDateTime(l.at))}${l.ms ? `, ${(l.ms / 1000).toFixed(1)} s` : ""}${l.lookups ? `, ${l.lookups} listing lookup${l.lookups === 1 ? "" : "s"}` : ""}` : ""}</p>`; })() : ""}
    <section class="ins-card ai-use" id="aiUse"><h2>AI use today</h2><p class="muted">Loading…</p></section>
    <div class="ins-days" aria-label="Activity per day">${d.byDay.map((x) => `<span title="${x.day}: ${x.searches} searches, ${x.views} homes opened" style="height:${Math.round(((x.searches + x.views) / maxDay) * 100)}%"></span>`).join("")}</div>
    ${(() => {
      const rows = d.unmet || [], idea = Object.fromEntries(rows.map(([w, , n]) => [w, n]));
      return `<div class="ins-wide">${table("Requests we can't filter yet", rows.map(([w, n]) => [w, n]),
        (w) => `${esc(w)}${idea[w] ? `<span class="ins-idea">Needs: ${esc(idea[w])}</span>` : ""}`,
        "Parts of searches and chat requests that no filter covers, most asked first, with what the AI thinks a filter would need. Pick the ones worth building.")}
        ${d.supported?.length ? table("Previously missed requests with filters", d.supported, esc, "Includes older searches. Check recurring misses in search and chat.") : ""}</div>`;
    })()}
    <div class="ins-grid">
      ${table("Typed requests", d.typed, esc, "Exactly what people typed in the search box.")}
      ${table("Places searched", d.places, esc)}
      ${table("Most-opened homes", d.listings, home)}
      ${table("Cities of homes opened", d.viewCities, esc)}
      ${table("Price ranges", d.prices, esc, "Based on the maximum price set.")}
      ${table("Monthly payment limits", d.payments, esc)}
      ${table("Bedrooms", d.beds, esc)}
      ${table("Home types", d.types, esc)}
      ${table("Features wanted", d.features, (k) => esc(FEATURE_LABELS[k] || k))}
      ${table("Description keywords", d.keywords, esc)}
      ${table("Counties", d.counties, esc)}
      ${table("Bathrooms", d.baths, esc)}
    </div>`;
  el.onclick = (e) => { const b = e.target.closest("[data-insdays]"); if (b) { admin.insightDays = Number(b.dataset.insdays); renderInsights(); } };
  const box = $("#aiUse");
  store.adminAiUse(days).then((u) => { box.innerHTML = aiUseHTML(u); }).catch((err) => { box.innerHTML = `<h2>AI use today</h2><p class="form-error">${esc(err.message)}</p>`; });
}
/** How much of each AI service is used (netlify/lib/ai-report.mjs). */
function aiUseHTML(u) {
  const n = (x) => Number(x || 0).toLocaleString("en-US"), usd = (x) => `$${Number(x || 0).toFixed(2)}`, share = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "–");
  const of = (r) => `${n(r.used)} of ${n(r.limit)}${r.unit ? ` ${r.unit}` : ""}`; // (under the name on phones)
  const row = (r) => { const p = r.limit ? Math.round((r.used / r.limit) * 100) : 0; return `<tr><th scope="row">${esc(r.name)}<small>${of(r)}</small></th>
    <td class="ai-of">${of(r)}</td><td class="${p >= 90 ? "ai-bad" : p >= 70 ? "ai-warn" : ""}"><b>${p}%</b></td>
    <td>${r.requests == null ? "–" : n(r.requests)}</td><td>${r.requests == null ? "–" : n(r.failed)}</td><td>${r.requests == null ? "–" : n(r.limited)}</td></tr>`; };
  const s = u.searches, t = u.tours, fact = (label, value, more) => `<div><b>${value}</b><span>${label}</span><small>${more}</small></div>`;
  return `<h2>AI use today</h2>
    <p class="muted ins-note">Used against the site's own daily limits, which are set to stay inside the free plans. Groq publishes its limits${u.groqLimit ? ` (this account: ${n(u.groqLimit)} reasoning requests a day)` : ""}; Google shows yours only at <a href="https://aistudio.google.com/rate-limit" target="_blank" rel="noopener">aistudio.google.com/rate-limit</a>. One search or chat message can take several requests.</p>
    <div class="ai-scroll"><table><thead><tr><th scope="col">Service</th><th scope="col" class="ai-of">Used</th><th scope="col"></th><th scope="col">Requests</th><th scope="col">Failed</th><th scope="col">Over limit</th></tr></thead><tbody>${u.rows.map(row).join("")}</tbody></table></div>
    <div class="ai-facts">
      ${fact("AI cost this month", usd(u.cost.text + u.cost.voice), `What it would be on paid plans: ${usd(u.cost.text)} text, ${usd(u.cost.voice)} voice. On the free plans it's $0.`)}
      ${fact("typed searches answered without asking an AI", share(s.noAi, s.total), `${n(s.noAi)} of ${n(s.total)}, last ${u.days} days${s.failed ? `; the AI didn't answer ${n(s.failed)}` : ""}`)}
      ${fact("average recording", u.voice.seconds ? `${u.voice.seconds} s` : "–", `${n(u.voice.clips)} written down this month`)}
      ${fact("reviews posted from voice notes", n(t.voiceReviews), `${n(t.noteReviews)} from tour notes of any kind, last ${u.days} days`)}
      ${fact("of visits with tour notes were for another home", share(t.again, t.notes), `${n(t.again)} of ${n(t.notes)}, last ${u.days} days: people using My tours more than once`)}
    </div>`;
}

/* Visits: how far visits get, what got in the way and where they ended (js/journey.js, netlify/lib/journey.mjs).
   Anonymous daily totals, site owner only. */
async function renderVisits() {
  const el = $("#view-admin");
  const days = admin.visitDays || 30;
  el.innerHTML = `${adminTabs()}<h1>Visits</h1><p class="muted">Loading…</p>`;
  let d;
  try { d = await store.adminVisits(days); } catch (err) { el.innerHTML = `${adminTabs()}<h1>Visits</h1><p class="form-error">${esc(err.message)}</p>`; return; }
  const n = (x) => (x || 0).toLocaleString("en-US");
  const pct = (x, of) => (!of ? "–" : x && x / of < 0.01 ? "<1%" : `${Math.round(((x || 0) / of) * 100)}%`);
  const V = d.visits.all;
  const bar = (x, of) => `<span class="ins-bar" style="width:${of ? Math.max(3, Math.round(((x || 0) / of) * 100)) : 0}%"></span>`;
  const table = (title, rows, note = "", of = V, ofLabel = "of visits") => `<section class="ins-card"><h2>${title}</h2>${note ? `<p class="muted ins-note">${note}</p>` : ""}${rows.length
    ? `<ol class="ins-list">${rows.map(([label, x]) => `<li>${bar(x, rows[0][1])}<span class="ins-k">${esc(label)}</span><b>${n(x)} <small class="muted">${pct(x, of)}</small></b></li>`).join("")}</ol><p class="muted vis-of">% ${ofLabel}</p>`
    : `<p class="muted">No data yet.</p>`}</section>`;
  // Problems, each with what it was. Older counts (and kinds without details) show the number only.
  const DETAILED = ["error", "slow", "zero"];
  const top = d.signals[0]?.[1];
  const problems = `<section class="ins-card"><h2>Problems during visits</h2><p class="muted ins-note">Things that went wrong or got in the way, once per visit, and what each one was.</p>${d.signals.length
    ? `<ol class="ins-list">${d.signals.map(([k, x]) => {
      const rows = d.details?.[k] || [], older = x - rows.reduce((a, [, c]) => a + c, 0);
      return `<li>${bar(x, top)}<span class="ins-k">${esc(SIGNALS[k] || k)}</span><b>${n(x)} <small class="muted">${pct(x, V)}</small></b></li>${DETAILED.includes(k)
        ? `<li class="vis-detail"><ul>${rows.map(([t, c]) => `<li><span>${esc(t)}</span><b>${n(c)}</b></li>`).join("")}${older > 0 ? `<li class="muted"><span>Counted before details were kept</span><b>${n(older)}</b></li>` : ""}</ul>${k === "error" ? `<button type="button" class="linkbtn" data-admview="health">See where each error happened</button>` : ""}</li>` : ""}`;
    }).join("")}</ol><p class="muted vis-of">% of visits</p>` : `<p class="muted">No data yet.</p>`}</section>`;
  const byAd = (t) => {
    const all = t?.rows?.[0]?.all || 0;
    if (!all) return `<p class="muted">No visits counted yet.</p>`;
    const cols = [["all", "All visits"], ...t.ads.map((k) => [k, `${SOURCES[k]}s`.replace("Another ads", "Other ads")]), ["free", "Not from an ad"]];
    return `<div class="vis-scroll"><table class="vis-table vis-funnel"><thead><tr><th>Step</th>${cols.map(([, h]) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${t.rows.map((r, i) =>
      `<tr><td>${esc(STEPS[r.step])}</td>${cols.map(([k]) => `<td><b>${n(r[k])}</b>${i ? ` <small class="muted">${pct(r[k], t.rows[0][k])}</small>` : ""}</td>`).join("")}</tr>`).join("")}</tbody></table></div>${t.ads.length ? "" : `<p class="muted">No visits from ads yet.</p>`}`;
  };
  // Which ad accounts are told about these actions (IDs set in Netlify, netlify/lib/ads.mjs).
  const adStatus = () => {
    const names = Object.values(AD_EVENTS).filter((e) => e.google).map((e) => e.label.toLowerCase()).join(", ");
    return `<b>Ad tags:</b> Google Ads (${GOOGLE_TAG}) is told once per visit about: ${esc(names)}.${S.features?.ads?.reddit ? " Reddit's pixel is on for visitors from Reddit ads." : ""} Visitors who send a do-not-track signal, turned it off on the privacy page or are in Europe aren't reported.`;
  };
  const tour = d.funnel.find((r) => r.step === "tourSent")?.all || 0;
  const ended = d.exits.reduce((a, x) => a + x.n, 0);
  const maxDay = Math.max(1, ...d.byDay.map((x) => x.visits));
  el.innerHTML = `${adminTabs()}<h1>Visits</h1>
    <p class="muted">How far visits get on iToured, what got in the way, and where they ended. Anonymous totals: no names, accounts, IP addresses, cookies or typed text are kept in these counts (Google's ad tag, separate from them, sets its own cookies). Your own visits on devices where you've signed in as admin, preview copies, browsers that ask not to be tracked and most automated visitors (bots, test browsers) are left out. A visit ends when the page is closed or left and not opened again within 30 minutes. Counts are approximate.</p>
    <div class="seg ins-range">${[7, 30, 90].map((x) => `<button type="button" data-visdays="${x}" aria-pressed="${x === days}">Last ${x} days</button>`).join("")}</div>
    <div class="ins-stats"><div><b>${n(V)}</b><span>visits</span></div><div><b>${pct(d.visits.phone, V)}</b><span>on phones</span></div><div><b>${pct(d.funnel.find((r) => r.step === "listing")?.all, V)}</b><span>opened a home</span></div><div><b>${n(tour)}</b><span>visits that sent a tour request</span></div></div>
    <div class="ins-days" aria-label="Visits per day">${d.byDay.map((x) => `<span title="${x.day}: ${x.visits} visits" style="height:${Math.round((x.visits / maxDay) * 100)}%"></span>`).join("")}</div>
    <section class="ins-card ins-wide"><h2>How far visits get</h2>
      <p class="muted ins-note">Each step counts a visit once. "Lost" is the share of visits from the step above that didn't reach this one. Compare it with the Visits column to see where the most visits stop.</p>
      ${V ? `<div class="vis-scroll"><table class="vis-table vis-funnel"><thead><tr><th>Step</th><th>Visits</th><th>% of visits</th><th>Lost</th><th>Phone</th><th>Computer</th></tr></thead><tbody>
      ${d.funnel.map((r, i) => { const prev = i ? d.funnel[i - 1] : null;
        return `<tr><td>${esc(STEPS[r.step])}</td><td><b>${n(r.all)}</b></td><td>${pct(r.all, V)}</td><td>${prev ? (prev.all ? `${Math.max(0, Math.round((1 - r.all / prev.all) * 100))}%` : "–") : ""}</td><td>${n(r.phone)} <small class="muted">${pct(r.phone, d.visits.phone)}</small></td><td>${n(r.computer)} <small class="muted">${pct(r.computer, d.visits.computer)}</small></td></tr>`; }).join("")}
      </tbody></table></div>` : `<p class="muted">No data yet.</p>`}</section>
    <section class="ins-card ins-wide"><h2>What visitors did, by ad</h2>
      <p class="muted ins-note">Told from the ad's link. Google marks its search and YouTube ads the same way, so a YouTube ad counts as "Google ad" unless its link says utm_source=youtube. The small numbers are the share of that column's visits. Counted since Dec 22, 2026; earlier visits aren't in this table.</p>
      ${byAd(d.sourceFunnel)}
      <p class="muted ins-note">${adStatus()}</p></section>
    <section class="ins-card ins-wide"><h2>Where visits ended</h2>
      <p class="muted ins-note">The screen each visit ended on, and what was open or happening at that moment. "Nothing unusual" means the visitor just left.</p>
      ${d.exits.length ? `<div class="vis-scroll"><table class="vis-table"><thead><tr><th>Screen</th><th>What was happening</th><th>Visits</th><th>% of ended visits</th></tr></thead><tbody>
      ${d.exits.map((x) => `<tr${x.why !== "none" ? ` class="vis-flag"` : ""}><td>${esc(SCREENS[x.screen] || x.screen)}</td><td>${esc(WHY[x.why] || x.why)}</td><td><b>${n(x.n)}</b></td><td>${pct(x.n, ended)}</td></tr>`).join("")}
      </tbody></table></div>` : `<p class="muted">No data yet.</p>`}</section>
    <div class="ins-grid">
      ${problems}
      ${table("Other things people did", d.other.map((r) => [STEPS[r.step] || r.step, r.all]))}
      ${table("How fast the first homes showed", d.loads.map(([k, x]) => [LOADS[k] || k, x]), "From opening the page to the first homes on screen, once per visit. Visits that started on Look up, Saved or another page aren't timed.", d.loads.reduce((a, [, x]) => a + x, 0), "of timed visits")}
      ${table("How visits started", d.sources.map(([k, x]) => [SOURCES[k] || k, x]), "Only the kind of site a visitor came from is kept, never its address.")}
      ${table("First screen", d.entries.map(([k, x]) => [SCREENS[k] || k, x]))}
    </div>`;
  el.onclick = (e) => { const b = e.target.closest("[data-visdays]"); if (b) { admin.visitDays = Number(b.dataset.visdays); renderVisits(); } };
}

/* Record checks: the private daily public-record report (netlify/lib/records.mjs). Site owner only. */
const rec = { county: "", check: "", status: "open", q: "", page: 1, date: "" };
async function renderRecords() {
  const el = $("#view-admin");
  if (!el.querySelector(".rec-wrap")) el.innerHTML = `${adminTabs()}<h1>Record checks</h1><p class="muted">Loading…</p>`;
  let d;
  try { d = await store.adminRecords(rec); } catch (err) { el.innerHTML = `${adminTabs()}<h1>Record checks</h1><p class="form-error">${esc(err.message)}</p>`; return; }
  if (!d.date) {
    el.innerHTML = `${adminTabs()}<h1>Record checks</h1><div class="empty"><h2>No report yet</h2><p>The daily check (GitHub Actions) hasn't sent a report. Run it from the repository's Actions tab, or wait for the next scheduled run.</p></div>`;
    return;
  }
  const n = (x) => Number(x || 0).toLocaleString("en-US");
  const counties = Object.entries(d.counties || {});
  const opt = (v, label, cur) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(label)}</option>`;
  const statusOpts = (cur) => Object.entries(d.statuses).map(([k, t]) => opt(k, t, cur)).join("");
  const money = (v) => (v == null ? "—" : fmt$(v));
  const item = (it) => `<article class="rec-item rec-${esc(it.status)}" data-recid="${esc(it.id)}">
    <div class="rec-top"><a href="#/home/${esc(it.id)}"><b>${esc(it.street)}</b>, ${esc(it.city || "")} ${esc(it.zip)}</a>
      <span class="muted">${esc(it.type)} · ${money(it.listPrice)} · MLS ${esc(it.mls || "")} · listed ${esc(it.listDate || "?")} · ${esc(it.county)}</span></div>
    <p class="rec-match muted">Matched by ${esc(it.match.method)} (confidence ${it.match.confidence}) to parcel ${esc(it.match.parcelId)}, roll address “${esc(it.match.situs)}”</p>
    ${it.flags.length ? `<table class="rec-table"><thead><tr><th>Check</th><th>Listing</th><th>Public record</th></tr></thead><tbody>${it.flags.map((f) => `<tr><td>${esc(f.check)}</td><td>${esc(f.listing ?? "—")}</td><td>${esc(f.record ?? "—")}<div class="muted rec-note">${esc(f.note)}</div></td></tr>`).join("")}</tbody></table>` : ""}
    ${it.context.length ? `<ul class="rec-context">${it.context.map((c) => `<li><b>${esc(c.check)}:</b> ${esc(c.record ?? "")} <span class="muted">${esc(c.note)}</span></li>`).join("")}</ul>` : ""}
    ${it.tax ? `<p class="rec-tax">Taxes (ad valorem, ${d.taxYear} rates, ${esc(it.tax.district)}): seller now ${money(it.tax.seller)} · MLS ${money(it.tax.mlsAmount)} · buyer ${money(it.tax.buyerHomestead)} with homestead, ${money(it.tax.buyerNonHomestead)} without</p>` : ""}
    ${it.private.signals.length ? `<div class="rec-private"><b>Private signals${it.private.closerLook ? " · closer look" : ""} (score ${it.private.score})</b><ul>${it.private.signals.map((s) => `<li>${esc(s.note)}</li>`).join("")}</ul></div>` : ""}
    <div class="rec-status"><label>Status <select data-recstatus>${statusOpts(it.status)}</select></label>
      <input data-recnote placeholder="Note (optional)" value="${esc(it.statusNote)}" maxlength="500">
      ${it.flagsChanged ? `<span class="rec-changed">Flags changed since you marked this</span>` : ""}</div>
    ${it.followUp ? `<p class="rec-follow${it.followUp.due ? " due" : ""}">Emailed the listing office ${it.followUp.days === 0 ? "today" : `${it.followUp.days} day${it.followUp.days === 1 ? "" : "s"} ago`}${it.followUp.due ? `: the listing still differs. A follow-up is due.` : `. Follow-up after ${FOLLOW_UP_DAYS} days if it still differs.`}</p>` : ""}
    ${it.outreach ? `<div class="rec-out"><button class="btn btn-ghost" type="button" data-recout>${it.followUp?.due ? "Write a follow-up" : it.followUp ? "Email the office again" : "Email the listing office"}</button><div class="rec-out-box" hidden></div></div>` : ""}
  </article>`;
  el.innerHTML = `${adminTabs()}<div class="rec-wrap"><h1>Record checks</h1>
    <p class="muted">Private. Active listings compared with the Florida Department of Revenue tax roll. Only you can see this page; nothing here is shown on listings. Owner names are never stored.</p>
    <p class="muted rec-src">Report of ${esc(d.date)} (run ${esc(new Date(d.runAt).toLocaleString())}). ${counties.map(([c, s]) => `${esc(c)}: ${esc(s.source?.label || "")}${s.source?.salesWindow ? `, sales ${esc(s.source.salesWindow)}` : ""}`).join(" · ")}</p>
    <div class="ins-stats">${counties.map(([c, s]) => `<div><b>${n(s.withFlags)}</b><span>${esc(c)}: with differences</span><span>${n(s.closerLook)} closer look · ${n(s.checked)} of ${n(s.listings)} checked · ${n(s.unmatched + s.lowConfidence)} not matched</span></div>`).join("")}</div>
    <form class="rec-filters" id="recFilters">
      <select name="county">${opt("", "All counties", rec.county)}${counties.map(([c]) => opt(c, c, rec.county)).join("")}</select>
      <select name="check">${opt("", "All checks", rec.check)}${opt("closer", "Closer look (private)", rec.check)}${d.checks.map((c) => opt(c, c, rec.check)).join("")}</select>
      <select name="status">${opt("open", "Open (new or changed)", rec.status)}${opt("followup", `Follow-up due (${n(d.followUpsDue)})`, rec.status)}${Object.entries(d.statuses).filter(([k]) => k !== "new").map(([k, t]) => opt(k, t, rec.status)).join("")}${opt("all", "All statuses", rec.status)}</select>
      <select name="date">${d.dates.map((x) => opt(x, x === d.dates[0] ? `${x} (latest)` : x, d.date)).join("")}</select>
      <input name="q" placeholder="Address or MLS #" value="${esc(rec.q)}">
      <button class="btn" type="submit">Filter</button>
    </form>
    ${d.followUpsDue || d.resolved ? `<p class="rec-outsum">${d.followUpsDue ? `<b>${n(d.followUpsDue)}</b> follow-up${d.followUpsDue === 1 ? "" : "s"} due. ` : ""}${d.resolved ? `${n(d.resolved)} listing${d.resolved === 1 ? "" : "s"} you emailed no longer differ${d.resolved === 1 ? "s" : ""} from the record (fixed, sold or withdrawn).` : ""}</p>` : ""}
    <p class="muted">${n(d.total)} listing${d.total === 1 ? "" : "s"} · page ${d.page} of ${d.pages}</p>
    <div class="rec-list">${d.items.length ? d.items.map(item).join("") : `<p class="muted" style="padding:16px 0">Nothing here.</p>`}</div>
    <div class="rec-pager">${d.page > 1 ? `<button class="btn btn-ghost" type="button" data-recpage="${d.page - 1}">Previous</button>` : ""}${d.page < d.pages ? `<button class="btn btn-ghost" type="button" data-recpage="${d.page + 1}">Next</button>` : ""}</div>
  </div>`;
  $("#recFilters").onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    Object.assign(rec, { county: f.get("county"), check: f.get("check"), status: f.get("status"), q: f.get("q").trim(), date: f.get("date"), page: 1 });
    renderRecords();
  };
  el.onclick = (e) => {
    const b = e.target.closest("[data-recpage]");
    if (b) { rec.page = Number(b.dataset.recpage); renderRecords(); window.scrollTo(0, 0); return; }
    const o = e.target.closest("[data-recout]");
    if (o) openOutreach(o.closest("[data-recid]"), d.items.find((x) => x.id === o.closest("[data-recid]").dataset.recid), d);
  };
  el.onchange = async (e) => {
    const box = e.target.closest("[data-recid]");
    if (!box || !e.target.matches("[data-recstatus], [data-recnote]")) return;
    const status = box.querySelector("[data-recstatus]").value, note = box.querySelector("[data-recnote]").value;
    try { await store.adminRecordStatus(box.dataset.recid, status, note); box.className = `rec-item rec-${status}`; box.querySelector(".rec-changed")?.remove(); toast("Saved"); }
    catch (err) { toast(err.message || "Couldn't save"); }
  };
}

/* Listing outreach: a neutral note to the listing office about listing-vs-record differences (js/outreach.js).
   The office's email comes from the listing record; the owner sends it from their own email app. */
async function openOutreach(card, it, d) {
  const box = card.querySelector(".rec-out-box");
  if (!box.hidden) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = `<p class="muted">Loading the listing office…</p>`;
  let l = null;
  try { const r = await store.loadListingDetail(it.id); l = r?.gone ? null : r; } catch {}
  const src = Object.values(d.counties || {}).map((c) => c.source?.label).find(Boolean) || "";
  const draft = outreachEmail(it, { agent: { name: SITE.agentName, brokerage: SITE.brokerage, phone: SITE.phone }, source: src, followUpOf: it.followUp ? it.statusAt : null });
  const to = l?.ListOfficeEmail || "";
  box.innerHTML = `
    <p class="rec-out-to">${l ? `To: <b>${esc(l.ListOfficeName || "Listing office")}</b> ${to ? `&lt;${esc(to)}&gt;` : `<span class="muted">(no office email in the listing: add the address in your email app${l.ListOfficePhone ? `, or call ${esc(l.ListOfficePhone)}` : ""})</span>`}` : `<span class="form-error">This listing is no longer active or couldn't be loaded.</span>`}</p>
    <label class="field">Subject<input data-osubj value="${esc(draft.subject)}" maxlength="200"></label>
    <label class="field">Message<textarea data-obody rows="11">${esc(draft.body)}</textarea></label>
    <div class="lead-actions"><a class="btn" data-omail href="#">Open in email</a><button class="btn btn-ghost" type="button" data-ocopy>Copy</button></div>
    <p class="muted lead-small">Only listing details vs. the county record are included: never sale history, values, owner details or private signals. Opening it in email marks the listing “Contacted listing agent” and starts the ${FOLLOW_UP_DAYS}-day follow-up clock.</p>`;
  const subj = box.querySelector("[data-osubj]"), body = box.querySelector("[data-obody]"), mail = box.querySelector("[data-omail]");
  const sync = () => { if (mail) mail.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subj.value)}&body=${encodeURIComponent(body.value)}`; };
  sync(); subj.oninput = body.oninput = sync;
  const mark = async () => {
    const note = card.querySelector("[data-recnote]").value || `Emailed listing office ${new Date().toLocaleDateString("en-US")}`;
    try { await store.adminRecordStatus(it.id, "contacted_agent", note, true); card.querySelector("[data-recstatus]").value = "contacted_agent"; card.querySelector("[data-recnote]").value = note; card.className = "rec-item rec-contacted_agent"; toast("Marked: contacted listing agent"); }
    catch (err) { toast(err.message || "Couldn't save"); }
  };
  mail?.addEventListener("click", mark);
  box.querySelector("[data-ocopy]").onclick = async () => {
    try { await navigator.clipboard.writeText(`${subj.value}\n\n${body.value}`); toast("Copied. Mark the status when you send it."); } catch { toast("Couldn't copy; select the text instead."); }
  };
}

/* Market report: weekly drafts in English and Spanish (netlify/lib/market.mjs). Site owner only.
   The editable box is the publishable part (public-record sales); the BeachesMLS part stays private. */
const mkt = { lang: "en" };
async function renderMarket() {
  const el = $("#view-admin");
  el.innerHTML = `${adminTabs()}<h1>Market report</h1><p class="muted">Loading…</p>`;
  let d;
  try { d = await store.adminMarket(); } catch (err) { el.innerHTML = `${adminTabs()}<h1>Market report</h1><p class="form-error">${esc(err.message)}</p>`; return; }
  const text = { en: d.saved?.en || d.draft.en.public, es: d.saved?.es || d.draft.es.public };
  const n = (x) => (x == null ? "—" : Number(x).toLocaleString("en-US"));
  const salesRows = Object.entries(d.sales?.counties || {}).flatMap(([c, v]) => (v.months || []).slice(-6).map((m) => `<tr><td>${esc(c)}</td><td>${esc(m.ym)}</td><td>${esc(m.group)}</td><td>${n(m.count)}</td><td>${fmt$(m.median)}</td></tr>`)).join("");
  const draw = () => {
    const st = d.saved?.status;
    el.innerHTML = `${adminTabs()}<div class="mkt-wrap"><h1>Market report</h1>
      <p class="muted">A weekly summary for your newsletter, social posts or blog. Drafts are written from the numbers (no AI). You edit, approve and copy; nothing is published from here. Numbers describe homes and prices only, never who lives in an area.</p>
      <p class="mkt-status">Week of <b>${esc(d.week)}</b> · ${st === "approved" ? `<span class="lead-sug lead-sug-handle">Approved ${esc(new Date(d.saved.at).toLocaleDateString())}</span>` : st === "draft" ? `<span class="lead-pri">Draft saved</span>` : `<span class="lead-pri">New draft</span>`}</p>
      <div class="seg mkt-lang">${[["en", "English"], ["es", "Español"]].map(([k, t]) => `<button type="button" data-mktlang="${k}" aria-pressed="${mkt.lang === k}">${t}</button>`).join("")}</div>
      <label class="field">Publishable (public-record sales)<textarea id="mktText" rows="14">${esc(text[mkt.lang])}</textarea></label>
      <div class="lead-actions">
        <button class="btn" type="button" data-mktsave="approved">Approve both languages</button>
        <button class="btn btn-ghost" type="button" data-mktsave="draft">Save draft</button>
        <button class="btn btn-ghost" type="button" id="mktCopy">Copy</button>
        <button class="linkbtn" type="button" id="mktReset">Start over from this week's numbers</button>
      </div>
      <section class="mkt-private"><h2>Private: active listings (BeachesMLS)</h2>
        <p class="muted">Not for publishing until BeachesMLS confirms that statistics from the IDX feed may be published (it's on your list of questions for them). Use it for your own conversations with clients. Counted ${esc(new Date(d.mlsAt).toLocaleString())}${d.prevWeek ? `; compared with the week of ${esc(d.prevWeek)}` : "; week-over-week changes start next week"}.</p>
        <pre class="mkt-pre">${esc(d.draft[mkt.lang].private)}</pre></section>
      <details class="mkt-data"><summary>Sales numbers behind the draft</summary>
        ${salesRows ? `<table class="rec-table"><thead><tr><th>County</th><th>Month</th><th>Type</th><th>Qualified sales</th><th>Median price</th></tr></thead><tbody>${salesRows}</tbody></table>`
          : `<p class="muted">No sales numbers yet. They arrive with the next daily record check.</p>`}
      </details></div>`;
    const ta = $("#mktText");
    ta.oninput = () => { text[mkt.lang] = ta.value; };
  };
  draw();
  el.onclick = async (e) => {
    const l = e.target.closest("[data-mktlang]");
    if (l) { mkt.lang = l.dataset.mktlang; return draw(); }
    const sv = e.target.closest("[data-mktsave]");
    if (sv) {
      try { d.saved = await store.adminMarketSave({ week: d.week, en: text.en, es: text.es, status: sv.dataset.mktsave }); toast(sv.dataset.mktsave === "approved" ? "Approved" : "Draft saved"); draw(); }
      catch (err) { toast(err.message); }
      return;
    }
    if (e.target.id === "mktCopy") { try { await navigator.clipboard.writeText(text[mkt.lang]); toast("Copied"); } catch { toast("Couldn't copy; select the text instead."); } }
    if (e.target.id === "mktReset") { text.en = d.draft.en.public; text.es = d.draft.es.public; draw(); }
  };
}

/* Leads: private copies of tour requests with triage and a reply to send (netlify/lib/leads.mjs). Site owner only.
   Nothing is sent from the site: "Open in email" and "Text" open the owner's own apps with the reply filled in. */
const leadsUi = { filter: "open", open: null };
const PRIORITY = { hot: "Hot", warm: "Warm", nurture: "Nurture" };
async function renderLeads() {
  const el = $("#view-admin");
  if (!el.querySelector(".leads-wrap")) el.innerHTML = `${adminTabs()}<h1>Leads</h1><p class="muted">Loading…</p>`;
  let d;
  try { d = await store.adminLeads(); } catch (err) { el.innerHTML = `${adminTabs()}<h1>Leads</h1><p class="form-error">${esc(err.message)}</p>`; return; }
  const openSt = new Set(["new", "contacted", "touring"]);
  const rows = d.leads.filter((r) => leadsUi.filter === "all" ? true : leadsUi.filter === "open" ? openSt.has(r.status) : r.status === leadsUi.filter);
  const count = (f) => d.leads.filter((r) => f === "all" || (f === "open" ? openSt.has(r.status) : r.status === f)).length;
  const when = (iso) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  el.innerHTML = `${adminTabs()}<div class="leads-wrap"><h1>Leads</h1>
    <p class="muted">Private. A copy of each tour request from the site's form (Netlify still emails you each one). Only you can see this page. Replies are never sent from here: “Open in email” and “Text” open your own apps with the reply filled in.</p>
    <form class="leads-settings" id="leadSettings"><label class="field-inline">Counties you handle yourself
      <input name="counties" value="${esc((d.settings.myCounties || []).join(", "))}" placeholder="e.g. Palm Beach, Broward" maxlength="300"></label>
      <button class="btn btn-ghost" type="submit">Save</button>
      <small class="muted">Requests for homes in other counties are marked “Refer”.</small></form>
    <div class="seg leads-filter">${[["open", "Open"], ...Object.entries(d.statuses).filter(([k]) => !openSt.has(k)), ["all", "All"]].map(([k, t]) =>
      `<button type="button" data-leadfilter="${k}" aria-pressed="${leadsUi.filter === k}">${esc(t)} (${count(k)})</button>`).join("")}</div>
    <div class="lead-list">${rows.length ? rows.map((r) => `<article class="lead-row" data-leadid="${esc(r.id)}">
      <button type="button" class="lead-sum" data-leadopen="${esc(r.id)}" aria-expanded="${leadsUi.open === r.id}">
        <span class="lead-pri lead-${esc(r.priority)}">${PRIORITY[r.priority] || ""}</span>
        <span class="lead-main"><b>${esc(r.name)}</b><span class="muted">${esc(r.home || "General message")}${r.county ? ` · ${esc(r.county)}` : ""}</span></span>
        <span class="lead-meta"><span class="lead-sug lead-sug-${esc(r.suggestion)}">${r.suggestion === "refer" ? "Refer" : "Handle"}</span>${r.language === "Spanish" ? `<span class="lead-lang">ES</span>` : ""}${r.via === "backup" ? `<span class="lead-lang" title="Netlify Forms didn't take this request, so no email was sent. Saved by the site's backup.">No email</span>` : ""}
          <span class="muted">${esc(d.statuses[r.status] || r.status)} · ${when(r.at)}</span></span>
      </button><div class="lead-detail" ${leadsUi.open === r.id ? "" : "hidden"}></div></article>`).join("")
      : `<div class="empty"><h2>No requests here</h2><p>New tour requests appear here a few seconds after they're sent.</p></div>`}</div></div>`;
  $("#leadSettings").onsubmit = async (e) => {
    e.preventDefault();
    try { await store.adminLeadPost({ action: "settings", myCounties: e.target.counties.value.split(",").map((x) => x.trim()).filter(Boolean) }); toast("Saved. New requests use these counties."); }
    catch (err) { toast(err.message); }
  };
  el.onclick = async (e) => {
    const f = e.target.closest("[data-leadfilter]");
    if (f) { leadsUi.filter = f.dataset.leadfilter; leadsUi.open = null; return renderLeads(); }
    const o = e.target.closest("[data-leadopen]");
    if (o) {
      const box = o.nextElementSibling, id = o.dataset.leadopen;
      const show = box.hidden;
      el.querySelectorAll(".lead-detail").forEach((x) => { x.hidden = true; x.previousElementSibling.setAttribute("aria-expanded", "false"); });
      leadsUi.open = show ? id : null;
      if (show) { box.hidden = false; o.setAttribute("aria-expanded", "true"); box.innerHTML = `<p class="muted">Loading…</p>`; drawLead(box, id, d.statuses); }
    }
  };
  if (leadsUi.open) { const b = el.querySelector(`[data-leadid="${CSS.escape(leadsUi.open)}"] .lead-detail`); if (b) drawLead(b, leadsUi.open, d.statuses); }
}
async function drawLead(box, id, statuses) {
  let d;
  try { d = await store.adminLead(id); } catch (err) { box.innerHTML = `<p class="form-error">${esc(err.message)}</p>`; return; }
  const l = d.lead, li = l.listing;
  const tel = l.phone.replace(/[^\d+]/g, "");
  box.innerHTML = `
    <div class="lead-cols">
      <section><h3>Request</h3>
        <dl class="lead-dl">
          <dt>Email</dt><dd><a href="mailto:${esc(l.email)}">${esc(l.email)}</a></dd>
          <dt>Phone</dt><dd><a href="tel:${esc(tel)}">${esc(l.phone)}</a></dd>
          <dt>Home</dt><dd>${li ? `<a href="#/home/${esc(li.key)}">${esc(li.address)}</a><br><span class="muted">${esc(li.type || "")} · ${fmt$(li.price)}${li.mls ? ` · MLS ${esc(li.mls)}` : ""}${li.office ? ` · ${esc(li.office)}` : ""}</span>` : esc(l.home || l.subject || "General message")}</dd>
          <dt>Timeline</dt><dd>${esc(l.timeline || "—")}</dd>
          <dt>Financing</dt><dd>${esc(l.financing || "—")}</dd>
          <dt>Has an agent</dt><dd>${esc(l.hasAgent || "—")}</dd>
          <dt>Language</dt><dd>${esc(l.language)}</dd>
          ${l.message ? `<dt>Message</dt><dd class="lead-msg">${esc(l.message)}</dd>` : ""}
          <dt>Consent</dt><dd>${l.consent.given ? `Given ${esc(new Date(l.consent.at || l.at).toLocaleString())} (version ${esc(l.consent.version || "?")})` : "Not recorded"}
            ${l.consent.text ? `<details><summary>Wording they agreed to</summary><p class="muted">${esc(l.consent.text)}</p></details>` : ""}</dd>
        </dl>
        <h3>Triage</h3>
        <p><span class="lead-pri lead-${esc(l.triage.priority)}">${PRIORITY[l.triage.priority]}</span> <span class="lead-sug lead-sug-${esc(l.triage.suggestion)}">${l.triage.suggestion === "refer" ? "Suggest: refer" : "Suggest: handle it yourself"}</span></p>
        <ul class="lead-reasons">${l.triage.reasons.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      </section>
      <section><h3>Reply</h3>
        <label class="field">Subject<input data-lsubj value="${esc(d.reply.subject)}" maxlength="200"></label>
        <label class="field">Message<textarea data-lbody rows="9">${esc(d.reply.body)}</textarea></label>
        <div class="lead-actions">
          ${d.aiDrafts ? `<button class="btn btn-ghost" type="button" data-lai>Draft with AI</button>` : ""}
          <a class="btn" data-lmail href="#">Open in email</a>
          ${tel ? `<a class="btn btn-ghost" data-lsms href="#">Text</a>` : ""}
          <button class="btn btn-ghost" type="button" data-lcopy="reply">Copy</button>
        </div>
        ${d.aiDrafts ? `<p class="muted lead-small">AI drafts don't see the person's name, email or phone number (they're removed first). Read the draft before sending.</p>` : ""}
        <h3>Referral</h3>
        <textarea class="lead-ref" data-lref rows="7" readonly>${esc(d.referral)}</textarea>
        <div class="lead-actions"><button class="btn btn-ghost" type="button" data-lcopy="ref">Copy referral details</button></div>
        <p class="muted lead-small">For a referral agreement with another agent or a referral network. Before using a network that contacts the buyer itself, see the open consent question in the compliance notes.</p>
        <h3>Status</h3>
        <div class="lead-status"><select data-lstatus>${Object.entries(statuses).map(([k, t]) => `<option value="${k}"${k === l.status ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>
          <input data-lnotes placeholder="Notes (only you see these)" value="${esc(l.notes || "")}" maxlength="2000">
          <button class="linkbtn lead-del" type="button" data-ldel>Delete request</button></div>
      </section>
    </div>`;
  const subj = box.querySelector("[data-lsubj]"), body = box.querySelector("[data-lbody]");
  const sync = () => {
    box.querySelector("[data-lmail]").href = `mailto:${encodeURIComponent(l.email)}?subject=${encodeURIComponent(subj.value)}&body=${encodeURIComponent(body.value)}`;
    const sms = box.querySelector("[data-lsms]");
    if (sms) sms.href = `sms:${tel}?&body=${encodeURIComponent(body.value)}`;
  };
  sync();
  subj.oninput = body.oninput = sync;
  const save = async (patch, msg = "Saved") => {
    try { await store.adminLeadPost({ id, ...patch }); toast(msg); } catch (err) { toast(err.message || "Couldn't save"); }
  };
  // Opening the reply in email or text marks the request contacted (the owner can change it back).
  box.querySelectorAll("[data-lmail], [data-lsms]").forEach((a) => a.addEventListener("click", () => {
    const st = box.querySelector("[data-lstatus]");
    if (st.value === "new") { st.value = "contacted"; save({ status: "contacted" }, "Marked contacted"); }
  }));
  box.querySelector("[data-lai]")?.addEventListener("click", async (e) => {
    const b = e.currentTarget; b.disabled = true; b.textContent = "Drafting…";
    try { const r = await store.adminLeadPost({ id, action: "ai-draft" }); body.value = r.body; sync(); toast("Draft ready. Read it before sending."); }
    catch (err) { toast(err.message); }
    finally { b.disabled = false; b.textContent = "Draft with AI"; }
  });
  box.querySelectorAll("[data-lcopy]").forEach((b) => b.addEventListener("click", async () => {
    const text = b.dataset.lcopy === "ref" ? box.querySelector("[data-lref]").value : `${subj.value}\n\n${body.value}`;
    try { await navigator.clipboard.writeText(text); toast("Copied"); } catch { toast("Couldn't copy; select the text instead."); }
  }));
  box.querySelector("[data-lstatus]").onchange = (e) => save({ status: e.target.value });
  box.querySelector("[data-lnotes]").onchange = (e) => save({ notes: e.target.value });
  box.querySelector("[data-ldel]").onclick = async () => {
    if (!confirm("Delete this request from the Leads tab? (Netlify keeps its own copy under Forms.)")) return;
    try { await store.adminLeadPost({ id, action: "delete" }); leadsUi.open = null; renderLeads(); } catch (err) { toast(err.message); }
  };
}

const needsAttention = (r) => r.status === "pending" || (r.reports?.length && r.status !== "hidden") || (r.status === "hidden" && r.moderation?.action === "auto-hidden");
/** Accounts that posted 3+ reviews within 24 hours: worth a look now that reviews earn levels and badges. */
function fastReviewersHTML(rows) {
  const byUser = {};
  for (const r of rows) (byUser[r.userId] ||= []).push(r);
  const out = [];
  for (const list of Object.values(byUser)) {
    const t = list.map((r) => Date.parse(r.createdAt)).sort((a, b) => a - b);
    let best = 0, at = 0;
    for (let i = 0, j = 0; i < t.length; i++) { while (t[i] - t[j] > 864e5) j++; if (i - j + 1 > best) { best = i - j + 1; at = t[i]; } }
    if (best >= 3) out.push({ who: list[0].reviewerEmail, name: list[0].displayName, best, total: list.length, at });
  }
  if (!out.length) return "";
  out.sort((a, b) => b.at - a.at);
  return `<section class="admin-fast"><h2>Check these reviewers</h2>
    <p class="muted">These accounts posted 3 or more reviews within 24 hours. That can be a real house hunter on a busy weekend, or someone posting reviews of homes they didn't tour.</p>
    <ul>${out.map((x) => `<li><b>${esc(x.name)}</b>${x.who ? ` · ${esc(x.who)}` : ""} · ${x.best} reviews in 24 hours (latest ${esc(fmtDateTime(new Date(x.at).toISOString()))}) · ${x.total} in all</li>`).join("")}</ul></section>`;
}
function drawAdmin() {
  const el = $("#view-admin");
  const counts = { attention: admin.rows.filter(needsAttention).length, published: admin.rows.filter((r) => r.status === "published").length,
    hidden: admin.rows.filter((r) => r.status === "hidden").length, all: admin.rows.length };
  const rows = admin.rows.filter((r) => admin.filter === "all" ? true : admin.filter === "attention" ? needsAttention(r) : r.status === admin.filter);
  const st = admin.settings;
  el.innerHTML = `${adminTabs()}<h1>Review moderation</h1>
    ${fastReviewersHTML(admin.rows)}
    <div class="admin-settings">
      <label class="check"><input type="checkbox" id="admApproveAll" ${st.approveAll ? "checked" : ""}>
        <span><b>Approve every review before it's published</b><br><small class="muted">Off: reviews publish right away unless screening flags them (contact info, profanity, fair-housing wording).</small></span></label>
      <label class="field-inline">Hide a review automatically after
        <select id="admThreshold">${[1, 2, 3, 4, 5].map((n) => `<option ${n === st.reportThreshold ? "selected" : ""}>${n}</option>`).join("")}</select> report(s)</label>
    </div>
    <div class="seg admin-tabs">${[["attention", "Needs attention"], ["published", "Published"], ["hidden", "Hidden"], ["all", "All"]].map(([k, t]) =>
      `<button type="button" data-admtab="${k}" aria-pressed="${admin.filter === k}">${t} (${counts[k]})</button>`).join("")}</div>
    <div class="admin-list">${rows.length ? rows.map(adminReviewHTML).join("") : `<p class="muted" style="padding:16px 0">Nothing here.</p>`}</div>
    <section class="admin-optout">
      <h2>Reviews turned off (seller and owner requests)</h2>
      <p class="muted">Enter a listing's MLS number (e.g. R11012345), the listing ID from its page address, or the home's street address with ZIP (e.g. 123 SW Main St, Port St. Lucie, FL 34953). An address covers every listing of that home, now and later, and its permanent review page. Reviews disappear and new ones can't be posted.</p>
      <form id="admOptForm" class="admin-opt-form"><input id="admOptInput" placeholder="MLS number, listing ID or full address with ZIP" required><button class="btn" type="submit">Turn off reviews</button></form>
      <ul class="admin-opt-list">${(st.reviewsDisabled || []).map((k) => {
        const l = S.listings.find((x) => x.ListingId === k || x.MlsNumber === k);
        return `<li><span><b>${esc(k)}</b>${l ? ` · ${esc(l.UnparsedAddress)}` : ""}</span><button type="button" class="linkbtn" data-optremove="${esc(k)}">Turn reviews back on</button></li>`;
      }).join("") || `<li class="muted">None.</li>`}</ul>
    </section>`;
  el.onclick = async (e) => {
    const tab = e.target.closest("[data-admtab]");
    if (tab) { admin.filter = tab.dataset.admtab; drawAdmin(); return; }
    const act = e.target.closest("[data-admact]");
    if (act) {
      const { admact: action, id } = act.dataset;
      if (action === "delete" && !confirm("Delete this review permanently?")) return;
      try {
        await store.adminAct(id, action);
        if (action === "delete") admin.rows = admin.rows.filter((r) => r.id !== id);
        else { const r = admin.rows.find((x) => x.id === id); r.status = action === "hide" ? "hidden" : "published"; if (action === "approve") r.reports = []; r.moderation = { action }; }
        await store.reloadReviews(); S.summaries = store.getReviewSummaries(S.listings);
        drawAdmin(); toast({ approve: "Published", hide: "Hidden", restore: "Published", delete: "Deleted" }[action]);
      } catch (err) { toast(err.message); }
      return;
    }
    const rm = e.target.closest("[data-optremove]");
    if (rm) { admin.settings = await store.adminSaveSettings({ reviewsDisabled: admin.settings.reviewsDisabled.filter((k) => k !== rm.dataset.optremove) }); drawAdmin(); toast("Reviews turned back on"); }
  };
  $("#admApproveAll").onchange = async (e) => { admin.settings = await store.adminSaveSettings({ approveAll: e.target.checked }); toast(e.target.checked ? "New reviews now wait for your approval" : "Reviews publish automatically unless flagged"); };
  $("#admThreshold").onchange = async (e) => { admin.settings = await store.adminSaveSettings({ reportThreshold: Number(e.target.value) }); toast("Saved"); };
  $("#admOptForm").onsubmit = async (e) => {
    e.preventDefault();
    const v = $("#admOptInput").value.trim();
    if (!v) return;
    admin.settings = await store.adminSaveSettings({ reviewsDisabled: [...admin.settings.reviewsDisabled, v] });
    drawAdmin(); toast("Reviews turned off for that home");
  };
}
function adminReviewHTML(r) {
  const home = S.byId.get(r.listingId);
  const where = home ? `<a href="#/home/${esc(r.listingId)}">${esc(home.UnparsedAddress)}</a>` : esc(r.address || r.listingId);
  const badge = { published: "Published", pending: "Waiting for approval", hidden: r.moderation?.action === "auto-hidden" ? "Hidden (reports)" : "Hidden" }[r.status];
  return `<article class="admin-review status-${r.status}">
    <div class="admin-review-top"><span class="status-badge">${badge}</span> ${where}</div>
    <div class="review-meta">${esc(r.displayName)}${r.reviewerEmail ? ` · ${esc(r.reviewerEmail)}` : ""} · posted ${fmtDate(r.createdAt.slice(0, 10))} · toured ${fmtDate(r.tour.date)} · ${"★".repeat(r.ratings.overall)}</div>
    ${r.status === "published" && r.shown === false ? `<p class="admin-flags">Not shown on the site now: ${r.heldFor === "seller" ? "the home is listed by a seller who said no to reviews. Shown by itself when that listing ends or the seller changes it." : r.heldFor ? "the home's listing is being checked with the MLS." : "reviews are turned off for this home."}</p>` : ""}
    ${r.flags?.length ? `<p class="admin-flags">Screening: ${r.flags.map(esc).join("; ")}</p>` : ""}
    ${r.reports?.length ? `<p class="admin-flags">Reports (${r.reports.length}): ${r.reports.map((x) => esc(x.reason) + (x.note ? ` — “${esc(x.note)}”` : "")).join("; ")}</p>` : ""}
    <h4>${esc(r.title)}</h4>${r.body ? `<p>${esc(r.body)}</p>` : ""}
    ${tapAnswers(r).length || r.tags?.length ? `<p class="muted">${[...tapAnswers(r).map(([q, v]) => `${q}: ${v}`), ...(r.tags || [])].map(esc).join(" · ")}</p>` : ""}
    ${r.pros ? `<p><b>Liked:</b> ${esc(r.pros)}</p>` : ""}${r.cons ? `<p><b>Watch out for:</b> ${esc(r.cons)}</p>` : ""}
    <div class="admin-actions">
      ${r.status !== "published" ? `<button class="btn" type="button" data-admact="${r.status === "hidden" ? "restore" : "approve"}" data-id="${r.id}">${r.status === "hidden" ? "Restore" : "Approve"}</button>` : ""}
      ${r.status === "published" && r.reports?.length ? `<button class="btn btn-ghost" type="button" data-admact="approve" data-id="${r.id}">Keep (clear reports)</button>` : ""}
      ${r.status !== "hidden" ? `<button class="btn btn-ghost" type="button" data-admact="hide" data-id="${r.id}">Hide</button>` : ""}
      <button class="linkbtn danger" type="button" data-admact="delete" data-id="${r.id}">Delete</button>
    </div>
  </article>`;
}

/* ---------------- saved / my reviews ---------------- */
// The badge describes unread changes. Once seen, go back to the saved-home count.
function updateSavedBadge() {
  const n = S.saved.size, { drops, newHomes } = news;
  const cap = count => count > 99 ? "99+" : String(count);
  const parts = [], label = [isEs ? "Casas guardadas" : "Saved homes"];
  if (n) label[0] += ` (${n})`;
  if (drops) {
    parts.push(isEs ? (drops === 1 ? "Rebaja" : `${cap(drops)} rebajas`) : (drops === 1 ? "Price drop" : `${cap(drops)} drops`));
    label.push(isEs ? `${drops} rebaja${drops === 1 ? "" : "s"} de precio` : `${drops} price drop${drops === 1 ? "" : "s"}`);
  }
  if (newHomes) {
    parts.push(isEs ? `${cap(newHomes)} nueva${newHomes === 1 ? "" : "s"}` : `${cap(newHomes)} new`);
    label.push(isEs ? `${newHomes} ${newHomes === 1 ? "casa nueva" : "casas nuevas"} en búsquedas guardadas` :
      `${newHomes} new ${newHomes === 1 ? "listing" : "listings"} in saved searches`);
  }
  for (const a of $$('a[href="#/saved"]')) {
    let b = a.querySelector(".saved-badge");
    if (!b) { b = document.createElement("span"); b.className = "saved-badge"; b.setAttribute("aria-hidden", "true"); a.append(b); }
    b.textContent = parts.length ? parts.join(a.closest(".tabbar") ? "\n" : " · ") : cap(n);
    b.hidden = !n && !parts.length;
    a.classList.toggle("has-news", parts.length > 0);
    a.classList.toggle("has-both", parts.length === 2);
    a.setAttribute("aria-label", label.join(", "));
  }
  clearTimeout(news.timer);
  news.timer = setTimeout(checkNews, 300);
}
// Price changes on saved homes and new homes in saved searches (js/savednews.js), once every home is here.
const emptyNews = () => ({ homes: new Map(), searches: new Map(), drops: 0, newHomes: 0, fresh: 0, timer: 0 });
let news = emptyNews();
async function checkNews() {
  const searches = store.getSavedSearches();
  if (S.partial || S.onlyFirst || !S.listings.length || (!S.saved.size && !searches.length)) { if (news.fresh) { clearTimeout(news.timer); news = emptyNews(); updateSavedBadge(); } return; }
  const N = await import("./savednews.js").catch(() => null);
  if (!N) return;
  if (searches.some(q => new URLSearchParams(q).has("payMax"))) {
    const budget = { payMax: 0 };
    const pending = ensureFloodZones(budget);
    if (pending) { await pending; return checkNews(); }
  }
  const r = N.savedNews(store.getSeen(), { saved: S.saved, searches, byId: S.byId, listings: S.listings, day: new Date().toLocaleDateString("en-CA") });
  store.putSeen(r.seen);
  const same = r.drops === news.drops && r.newHomes === news.newHomes && String([...r.searches]) === String([...news.searches]) && JSON.stringify([...r.homes]) === JSON.stringify([...news.homes]);
  news = { ...news, homes: r.homes, searches: r.searches, drops: r.drops, newHomes: r.newHomes, fresh: r.fresh };
  if (same) return;
  updateSavedBadge();
  if (location.hash === "#/saved") renderSaved();
}
/** The email alerts switch on the Saved page: only for signed-in people, and only once the site can send them (features.alerts). */
let mailAlerts = { who: null, on: null };
function alertsHTML() {
  if (!S.features?.alerts || !S.user) return "";
  if (mailAlerts.who !== S.user.id) {
    const who = S.user.id;
    mailAlerts = { who, on: null };
    store.emailAlerts().then((r) => { if (mailAlerts.who !== who || !r) return; mailAlerts.on = r.on; const b = $("#mailAlerts"); if (b) b.outerHTML = alertsHTML(); });
  }
  return `<label class="mail-alerts" id="mailAlerts"${mailAlerts.on == null ? " hidden" : ""}><input type="checkbox"${mailAlerts.on ? " checked" : ""}><span><b>Email me when something changes</b><small>Price drops on saved homes and new homes in saved searches. At most one email a day.</small></span></label>`;
}
document.addEventListener("change", async (e) => {
  const box = e.target.closest?.("#mailAlerts input"); if (!box) return;
  const want = box.checked; box.disabled = true;
  const r = await store.emailAlerts(want, isEs ? "es" : "en");
  if (r) mailAlerts.on = r.on;
  box.disabled = false; box.checked = !!mailAlerts.on;
  toast(!r ? "That didn't save. Please try again." : r.on ? "Email alerts are on" : "Email alerts are off");
});
/** "Price dropped $15,000 since Dec 20" on a saved home's card. */
function priceNews(l) {
  const x = news.homes.get(l.ListingId);
  if (!x || x.to !== l.ListPrice) return "";
  const day = new Date(x.since + "T12:00:00").toLocaleDateString(LOCALE, { month: "short", day: "numeric" });
  return `<p class="price-news${x.to < x.from ? " is-down" : ""}">${x.to < x.from ? "Price dropped" : "Price went up"} ${fmt$(Math.abs(x.from - x.to))} since ${day}</p>`;
}
async function syncSaves() {
  S.saved = await store.syncSaved();
  updateSavedBadge();
  $$(".save-btn").forEach((x) => { const on = S.saved.has(x.dataset.id); x.setAttribute("aria-pressed", String(on)); x.setAttribute("aria-label", on ? "Remove from saved" : "Save home"); });
  if (location.hash === "#/saved") renderSaved();
}
document.addEventListener("click", (e) => {
  if (!e.target.closest("#view-saved")) return;
  const star = e.target.closest("[data-star-qs]");
  if (star) { toggleSavedSearch(star.dataset.starQs); return; }
  const run = e.target.closest("[data-run-qs]");
  if (run) runSavedSearch(run.dataset.runQs);
});
function renderSaved() {
  const rows = S.listings.filter((l) => S.saved.has(l.ListingId));
  if (S.saved.size && !S.partial) import("./savednews.js").then((N) => { // shown now: the dot goes, the notes stay
    store.putSeen(N.pricesShown(store.getSeen(), S.byId));
    clearTimeout(news.timer); news.timer = setTimeout(checkNews, 1500);
  }).catch(() => {});
  const gone = S.saved.size - rows.length; // saved homes that are no longer for sale
  const synced = store.savesFollowAccount() && S.user;
  const keep = store.savesFollowAccount() && !S.user
    ? `<div class="keep-saves"><p>${rows.length ? "<b>Keep these homes.</b> Saves live only in this browser until you sign in. Sign in to keep them and see them on your other devices." : (store.getSavedSearches().length ? "Saved homes and searches on your account? Sign in to see them here." : "Saved homes on your account? Sign in to see them here.")}</p><button class="btn" type="button" data-signin>Sign in</button></div>` : "";
  const searches = store.getSavedSearches().map((qs) => ({ qs, parts: searchParts(qs) })).filter((x) => x.parts.length);
  const searchesHTML = searches.length ? `<section class="saved-searches" aria-labelledby="savedSearchesTitle"><h2 id="savedSearchesTitle">Saved searches</h2>
    <ul class="recent-list">${searches.map((x) => `<li class="recent-row is-saved"><button type="button" class="recent-item" data-run-qs="${esc(x.qs)}">${starSvg(true)}<span class="recent-label">${partsHTML(x.parts)}</span>${news.searches.has(x.qs) ? `<span class="new-count">${fmtN(news.searches.get(x.qs))} new</span>` : ""}</button><button type="button" class="recent-star" data-star-qs="${esc(x.qs)}" aria-pressed="true" aria-label="Remove from saved searches">${starSvg(true)}</button></li>`).join("")}</ul></section>` : "";
  $("#view-saved").innerHTML = `${searchesHTML ? `<h1>Saved</h1>${searchesHTML}<h2 class="saved-homes-h">Saved homes</h2>` : "<h1>Saved homes</h1>"}<p class="muted" style="margin-bottom:18px">${rows.length} saved · ${synced ? "kept on your account" : "stored in this browser"}${gone > 0 ? ` · ${gone} no longer for sale` : ""}</p>
    ${keep}${alertsHTML()}
    ${rows.length ? `<div class="cards">${rows.map((l) => cardHTML(l, { note: priceNews(l) })).join("")}</div>` : `<div class="empty"><h2>Nothing saved yet</h2><p>Tap the heart on any home to keep it here.</p><a class="btn" href="#/" style="text-decoration:none;display:inline-block">Browse homes</a></div>`}`;
}
// Phones: a long description is cut to a few lines with "Show more" (as Zillow does), so the listing brokerage
// under it and the sections after it stay close.
function fitRemarks() {
  const p = $("#remarks"), b = $("#remarksMore");
  if (!p || !b) return;
  if (b.getAttribute("aria-expanded") === "true") return;
  b.hidden = p.scrollHeight <= p.clientHeight + 2;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("#remarksMore");
  if (!b) return;
  const open = b.getAttribute("aria-expanded") !== "true";
  $("#remarks").classList.toggle("is-open", open);
  b.setAttribute("aria-expanded", String(open));
  b.textContent = open ? "Show less" : "Show more";
  if (!open) $("#about")?.scrollIntoView({ block: "start" });
});
addEventListener("resize", () => fitRemarks());

/* ---------------- listing page: highlight what the search asked for ---------------- */
// A "Your search" bar at the top of the listing page lists every active filter with ✓ (this home meets it),
// ✗ (it doesn't) or ? (not known), and the matching parts of the page are tinted; keyword-search words are
// marked in the text. One switch turns the highlighting off (remembered on the device).
// Which filter each key fact or construction item answers, by its English label (set before translation).
const HL_FACT = { "Unit floor": "floorPos", Unit: "corner", "Property type": "types", "Year built": "yearMin", "Lot size": "lotMin", HOA: "hoaMax", Garage: "garageMin",
  Stories: "stories", "Stories (building)": "stories", "Days on market": "domMax", "Days listed": "domMax", County: "counties",
  Construction: "cbs", "Storm protection": "impactWindows", Windows: "impactWindows" };
// Other parts of the page a filter is about.
const HL_PLACES = { q: ".d-addr", priceMin: ".d-price", payMax: "#calc", priceReduced: ".d-price s, .seller-signals",
  cutMin: ".d-price s, .seller-signals", belowArea: ".seller-signals", hideOverpriced: ".seller-signals",
  noFloodZone: "#flood", parkMax: "#places", awayBusy: "#places", schoolGrade: "#schools", reviewedOnly: "#reviews", minRating: "#reviews" };
// Where marked words are looked for: listing text from the MLS (not tour reviews or the brokerage block).
const HL_TEXT = "#remarks, .d-addr, .kf strong, .structure-grid > div > div, .feature-list li";
const HL_KEY = "itoured.highlight";
const hlOn = () => { try { return localStorage.getItem(HL_KEY) !== "off"; } catch { return true; } };
const reEsc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// A search term as a pattern: words may be split by spaces or punctuation, and match as prefixes ("shutter" → "shutters").
const termRe = (t, flags = "i") => new RegExp(`(?:^|\\b)${String(t).trim().split(/\s+/).map(reEsc).join("[\\s\\-,./]+")}\\w*`, flags);
function hlWords(key) {
  const f = S.f;
  if (key === "keyword") return keywordTerms(f.keyword);
  if (Object.prototype.hasOwnProperty.call(PHRASE_FILTERS, key)) return PHRASE_FILTERS[key].yes;
  if (key === "motivated") return MOTIVATED_PHRASES;
  return [];
}
/** Wraps each match of the words in <mark class="hl-m"> inside the elements; returns the marks. */
function markWords(els, words) {
  const res = words.filter(Boolean).map((w) => termRe(w, "gi"));
  const marks = [];
  for (const el of els) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = []; for (let n = walker.nextNode(); n; n = walker.nextNode()) if (!n.parentElement.closest("mark")) nodes.push(n);
    for (const node of nodes) {
      const text = node.nodeValue; const spans = [];
      for (const re of res) { re.lastIndex = 0; for (let m; (m = re.exec(text));) { if (!m[0]) { re.lastIndex++; continue; } spans.push([m.index, m.index + m[0].length]); } }
      if (!spans.length) continue;
      spans.sort((a, b) => a[0] - b[0]);
      const frag = document.createDocumentFragment(); let at = 0;
      for (const [a, b] of spans) {
        if (a < at) continue; // overlaps the previous match
        if (a > at) frag.append(text.slice(at, a));
        const m = document.createElement("mark"); m.className = "hl-m"; m.textContent = text.slice(a, b);
        frag.append(m); marks.push(m); at = b;
      }
      if (at < text.length) frag.append(text.slice(at));
      node.replaceWith(frag);
      if (marks.length > 80) return marks;
    }
  }
  return marks;
}
/** For a keyword found only in MLS details the page doesn't list: which detail, and its text. */
function hiddenMatch(l, words) {
  const d = l.demo || {};
  const src = { ...(d.MoreDetails || {}), Style: d.ArchitecturalStyle, View: d.View };
  for (const w of words) {
    const re = termRe(w);
    for (const [k, v] of Object.entries(src)) if (v && re.test(String(v))) return { field: k, text: String(v), word: w };
  }
  return null;
}
let hlObs = null, hlTimer = 0, hlListing = null, hlTargets = [], hlOpened = null;
function applyHighlights(l) {
  const bar = $("#hlBar"); if (!bar) return;
  const col = bar.parentElement, page = $("#view-detail");
  // Undo the last pass.
  page.querySelectorAll(".hl-on").forEach((e) => e.classList.remove("hl-on"));
  page.querySelectorAll("mark.hl-m").forEach((m) => { const p = m.parentNode; m.replaceWith(...m.childNodes); p.normalize(); });
  const checks = searchChecks(l, S.f, { summary: S.summaries[l.ListingId], kwKeys: kw.q === S.f.keyword ? kw.keys : null, motivatedKeys: S.f.motivated ? motivated.keys : null });
  const on = hlOn();
  hlTargets = [];
  for (const c of checks) {
    let first = null;
    if (on && c.ok !== false) {
      const els = [...col.querySelectorAll(`[data-f="${c.key}"]`), ...(HL_PLACES[c.key] ? page.querySelectorAll(HL_PLACES[c.key]) : [])];
      els.forEach((e) => e.classList.add("hl-on"));
      first = els[0] || null;
      const words = hlWords(c.key);
      if (words.length) {
        const marks = markWords(col.querySelectorAll(HL_TEXT), words);
        c.count = marks.length;
        first = marks[0] || first;
        // Only once the description is in (MLS listings load it after the page opens), so the line isn't wrong meanwhile.
        if (!marks.length && c.key === "keyword" && c.ok && (!isMls(l) || S.details.get(l.ListingId)?.fields)) c.hidden = hiddenMatch(l, words) || { field: "" };
      }
    }
    hlTargets.push(first);
  }
  // On phones the description is cut short: open it when the first match is in the hidden part (once per home).
  const rm = $("#remarks"), firstMark = rm?.querySelector("mark.hl-m");
  if (firstMark && hlOpened !== l.ListingId && !rm.classList.contains("is-open") && $("#remarksMore") && !$("#remarksMore").hidden
    && firstMark.getBoundingClientRect().bottom > rm.getBoundingClientRect().bottom - 4) {
    hlOpened = l.ListingId; $("#remarksMore").click();
  }
  // The bar (rewritten only when it changes, so the Spanish translation isn't undone).
  const sig = JSON.stringify([on, checks.map((c) => [c.label, c.ok, c.count || 0, c.hidden?.field || "", !!hlTargets[checks.indexOf(c)]])]);
  if (!checks.length) { bar.hidden = true; bar.innerHTML = ""; bar.dataset.sig = ""; }
  else if (bar.dataset.sig !== sig) {
    bar.dataset.sig = sig; bar.hidden = false;
    const icon = (ok) => (ok === true ? `<span class="hl-ic" aria-hidden="true">✓</span><span class="sr-only">Yes</span>`
      : ok === false ? `<span class="hl-ic" aria-hidden="true">✗</span><span class="sr-only">No</span>` : `<span class="hl-ic" aria-hidden="true">?</span><span class="sr-only">Not listed</span>`);
    const hidden = on && checks.find((c) => c.hidden)?.hidden;
    bar.innerHTML = `<div class="hl-head"><b>Your search</b>
        <label class="hl-switch"><input type="checkbox" id="hlToggle" ${on ? "checked" : ""}><span class="hl-track" aria-hidden="true"></span><span>Highlight</span></label></div>
      ${on ? `<div class="hl-items">${checks.map((c, i) => `<button type="button" class="hl-item ${c.ok === true ? "yes" : c.ok === false ? "no" : "unk"}" data-hl="${i}" ${hlTargets[i] ? "" : "disabled"}>${icon(c.ok)}<span>${esc(c.label)}</span>${c.count > 1 ? `<span class="hl-n">${c.count}×</span>` : ""}</button>`).join("")}</div>
      ${hidden?.field ? `<p class="hl-hidden"><span>Keyword found in</span> <b>${esc(hidden.field)}</b>: <span translate="no">${esc(hidden.text)}</span></p>`
        : hidden ? `<p class="hl-hidden">Keyword found in the listing's other MLS details, not shown on this page.</p>` : ""}` : ""}`;
    if (hidden?.field) markWords(bar.querySelectorAll(".hl-hidden [translate=no]"), [hidden.word]);
  }
  hlObs?.takeRecords(); // our own changes don't count as new content
}
function watchHighlights(l) {
  hlListing = l;
  hlObs?.disconnect();
  // After the translation pass (it runs on the new content first), then whenever a section fills in later.
  setTimeout(() => { if (hlListing === l) applyHighlights(l); }, 0);
  hlObs = new MutationObserver(() => {
    clearTimeout(hlTimer);
    hlTimer = setTimeout(() => { if (hlListing === l && $("#hlBar")) applyHighlights(l); }, 150);
  });
  hlObs.observe($("#view-detail"), { childList: true, subtree: true, characterData: true });
}
document.addEventListener("change", (e) => {
  if (e.target.id !== "hlToggle") return;
  try { localStorage.setItem(HL_KEY, e.target.checked ? "on" : "off"); } catch { /* private mode */ }
  if (hlListing) applyHighlights(hlListing);
});
document.addEventListener("click", (e) => {
  const b = e.target.closest(".hl-item[data-hl]"); if (!b) return;
  const el = hlTargets[+b.dataset.hl]; if (!el?.isConnected) return;
  const rm = $("#remarks");
  if (rm?.contains(el) && !rm.classList.contains("is-open") && $("#remarksMore") && !$("#remarksMore").hidden) $("#remarksMore").click();
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.remove("hl-flash"); void el.offsetWidth; el.classList.add("hl-flash");
});
// The home a review belongs to, for editing from My reviews (the listing if it's still for sale).
function reviewHome(r) {
  const l = S.byId.get(r.listingId);
  const base = l || { ListingId: r.listingId, UnparsedAddress: r.address || "this home", StreetAddress: String(r.address || "this home").split(",")[0] };
  return { ...base, onReviewChange: () => { S.summaries = store.getReviewSummaries(S.listings); renderMyReviews(); } };
}
document.addEventListener("click", async (e) => {
  const view = e.target.closest("#view-myreviews, #view-detail");
  const ed = e.target.closest("[data-edit-review]");
  if (ed && view) {
    e.preventDefault();
    const r = store.getReviewsByUser(S.user?.id).find((x) => x.id === ed.dataset.editReview);
    if (!r) return;
    const home = view.id === "view-myreviews" ? reviewHome(r) : (S.byId.get(r.listingId) || reviewHome(r));
    openReviewForm(home, r);
    return;
  }
  const del = e.target.closest("#view-myreviews [data-delete]");
  if (del && confirm("Delete your review?")) {
    await store.deleteReview(del.dataset.delete, S.user);
    S.summaries = store.getReviewSummaries(S.listings);
    renderMyReviews();
    toast("Review deleted");
  }
});

function reviewerCardHTML(s) {
  const pct = Math.round(s.progress * 100);
  return `<section class="rv-card" aria-label="Your reviewer level">
    <div class="rv-head">
      <span class="avatar" aria-hidden="true">${esc(S.user.displayName.slice(0, 1).toUpperCase())}</span>
      <div><div class="rv-levelname"><span class="rv-level rv-${s.level.key}">${esc(s.level.name)}</span></div>
        <div class="rv-nums"><span><b>${fmtN(s.points)}</b> points</span><span><b>${fmtN(s.count)}</b> published ${s.count === 1 ? "review" : "reviews"}</span><span><b>${fmtN(s.helpful)}</b> Helpful ${s.helpful === 1 ? "vote" : "votes"}</span></div></div>
    </div>
    ${s.helpful ? `<p class="rv-helped">Your reviews helped other buyers ${fmtN(s.helpful)} ${s.helpful === 1 ? "time" : "times"}.</p>` : ""}
    <div class="rv-progress"><div class="rv-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="Progress to the next level"><span style="width:${pct}%"></span></div>
      <p class="muted">${esc(nextStepText(s))}</p></div>
    <h2 class="rv-h">Badges</h2>
    <ul class="rv-badges">${s.badges.map((b) => `<li class="rv-badge${b.earned ? " is-earned" : ""}"><span class="rv-icon" aria-hidden="true">${b.icon}</span><span><b>${esc(b.name)}</b>${b.detail ? ` <span class="muted" translate="no">${esc(b.detail)}</span>` : ""}<small>${b.earned ? "Earned" : esc(b.how)}</small></span></li>`).join("")}</ul>
    <details class="rv-how"><summary>How points and levels work</summary>
      <ul>
        <li>${POINTS.review} points for each published tour review.</li>
        <li>+${POINTS.detailed} when you rate every category and fill in “What you liked” or “Watch out for”.</li>
        <li>+${POINTS.first} for the first review of a home, once it has been up 3 days.</li>
        <li>+${POINTS.helpful} for each Helpful vote from another buyer, up to ${MAX_HELPFUL_PER_REVIEW} per review.</li>
        <li>Up to ${MAX_REVIEWS_PER_DAY} reviews a day count toward points and levels. Points never depend on your star rating or whether your review is positive or negative.</li>
        <li>Points have no cash value and can't be exchanged for anything.</li>
        <li>Levels: ${LEVELS.slice(1).map((L) => `${esc(L.name)} (${esc(L.about.toLowerCase())})`).join(", ")}.</li>
        <li>Only you see your points. Other buyers see your level next to your name.</li>
      </ul></details>
  </section>`;
}
/* ---------------- My tours: the private tour journal (screens: js/tours.js, loaded when first needed) ---------------- */
let toursUI = null;
const translated = (x) => (isEs && translate(x)) || x; // for the browser's own question boxes
function loadToursUI() {
  toursUI ||= import("./tours.js").then((m) => m.setup({
    S, store, esc, toast, step, requireAuth, openReviewForm, reviewsOffFor, listedMatches, addrNorm, listingHref, factsHTML, isMls, mlsMark, houseSVG, typeIcon,
    fmt$, fmtN, fmtDate, placeOf,
    monthly: (l) => `${fmt$(monthlyCost(l, { down: S.f.payDown, rate: S.f.payRate }).total)}${hoaUnknown(l) || l.demo.LotRentMissing ? "+" : ""}`,
    hoaText: (l) => (l.demo.AssociationFee ? `${fmt$(l.demo.AssociationFee)}/mo${hoaOdd(l) ? ` <span class="fact-warn">Looks wrong. Ask the listing agent.</span>` : ""}` : l.demo.HoaMissing ? "Not given" : "None listed"),
    changed: tourChanged, tr: translated, isEs,
    reviewByAddress: (address, prefill) => { S.fromTours = { address, prefill }; S.lookupAddress = address; location.hash = "#/lookup"; toast("Check the address, then tap Write a review."); },
  }));
  toursUI.catch(() => { toursUI = null; });
  return toursUI;
}
const toursFailed = (e) => { console.warn(e); toast("Couldn't open My tours. Check your connection and try again."); };
const openTourNotes = (l) => loadToursUI().then((t) => t.openNotes({ id: l.ListingId, address: l.UnparsedAddress }, { onClose: tourChanged })).catch(toursFailed);
const goLiveTour = (l) => loadToursUI().then((t) => t.goLive({ id: l.ListingId, address: l.UnparsedAddress })).catch(toursFailed);
// Talking while touring is for phones and tablets, and needs a microphone and the speech service (its answer comes a moment after the page).
const canTalk = () => matchMedia("(pointer: coarse)").matches && store.isRemote() && Boolean(window.MediaRecorder) && (!S.features || S.features.voice);
const MIC_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
function liveTourOn(id) {
  try { const t = JSON.parse(localStorage.getItem("toured.live")); return Boolean(t && t.id === id && S.user && t.who === S.user.id && Date.now() - t.at < 4 * 3600e3); } catch { return false; }
}
// On a listing page: quiet links until the home is in My tours, then the notes themselves.
function tourSlotHTML(l) {
  const t = store.getTour(l.ListingId), on = liveTourOn(l.ListingId);
  const talk = canTalk() ? `<button class="tj-addlink tj-live" type="button" data-tour-live>${MIC_ICON} <span>${on ? "Continue your tour" : "Touring now? Talk as you walk"}</span></button>` : "";
  if (!t) return `${talk}<button class="tj-addlink" type="button" data-tour-notes><span aria-hidden="true">✎</span> <span>Toured it? Add private notes</span></button>`;
  return `<section class="tj-mine" aria-label="My tour notes"><div class="tj-top"><b>My tour notes</b>${t.decision ? `<span class="tj-badge tj-${t.decision}">${DECISIONS[t.decision]}</span>` : ""}${t.rating ? `<span class="tj-stars" role="img" aria-label="${t.rating} of 5 stars">${"★".repeat(t.rating)}<i>${"★".repeat(5 - t.rating)}</i></span>` : ""}</div>
    ${t.note ? `<p class="tj-text" translate="no">${esc(t.note)}</p>` : ""}
    ${talk}
    <div class="tj-btns"><button class="linkbtn" type="button" data-tour-notes>${t.note || t.decision || t.rating ? "Edit notes" : "Add notes"}</button><a class="linkbtn" href="#/my-tours">See all my tours</a><span class="muted">Private</span></div></section>`;
}
// After a change: whatever is on screen shows it.
function tourChanged() {
  S.summaries = store.getReviewSummaries(S.listings);
  if (location.hash === "#/my-tours") { renderMyTours(); return; }
  const l = S.byId.get(location.hash.match(/^#\/home\/([\w-]+)/)?.[1]);
  if (l && $("#tourSlot")) $("#tourSlot").innerHTML = tourSlotHTML(l);
}
// Something said on a tour is still waiting on this phone to be written down (js/clips.js).
function saidWaiting() {
  try { if (S.user && localStorage.getItem("toured.clips") === S.user.id) setTimeout(() => loadToursUI().then((t) => t.sendWaiting()).catch(() => {}), 4000); } catch { /* blocked */ }
}
// The account's copy, once per page load (and after signing in).
let toursSynced = false;
function syncTours(again = false) {
  if (!S.user || (toursSynced && !again)) return;
  toursSynced = true;
  saidWaiting();
  const before = JSON.stringify(store.getTours());
  store.syncTours().then(() => { if (JSON.stringify(store.getTours()) !== before || again) tourChanged(); });
}
const tourTabs = (on) => `<nav class="tj-tabs" aria-label="My tours">${[["my-tours", "Notes"], ["my-reviews", "Reviews"]].map(([h, t]) => `<a href="#/${h}"${h === on ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>`;
function renderMyTours() {
  const el = $("#view-myreviews");
  if (!el.querySelector("#toursPage")) el.innerHTML = `${tourTabs("my-tours")}<div id="toursPage"><h1>My tours</h1><p class="muted">Loading…</p></div>`;
  syncTours();
  loadToursUI().then((t) => { const box = el.querySelector("#toursPage"); if (box) t.renderPage(box); }).catch(toursFailed);
}

// The iToured video (a 30-second YouTube Short asking people who toured a home to review it).
const VIDEO_ID = "yFdFtbVP8zY";
const videoHTML = (caption) => `<figure class="video-short">
  <div class="video-frame"><iframe src="https://www.youtube-nocookie.com/embed/${VIDEO_ID}?rel=0" title="iToured: review the homes you tour (30-second video)" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>
  <figcaption>${caption}</figcaption></figure>`;
function renderMyReviews() {
  const el = $("#view-myreviews");
  if (!S.user) {
    el.innerHTML = `${tourTabs("my-reviews")}<h1>My tour reviews</h1><div class="empty"><h2>Sign in to see your reviews</h2><p>Only signed-in users who certify they toured a home can review it.</p><button class="btn" type="button" id="myIn">Sign in</button></div>${videoHTML("Why review a home you toured: 30 seconds.")}`;
    $("#myIn").onclick = () => requireAuth(() => renderMyReviews());
    return;
  }
  const rows = store.getReviewsByUser(S.user.id);
  el.innerHTML = `${tourTabs("my-reviews")}<h1>My tour reviews</h1><p class="muted" style="margin-bottom:18px">Signed in as ${esc(S.user.displayName)}</p>
    ${reviewerCardHTML(reviewerInfo().stats(S.user.id))}
    ${rows.length ? rows.map((r) => { const l = S.byId.get(r.listingId); return `<div class="side-card" style="position:static;margin-bottom:14px"><a href="#/home/${r.listingId}"><b>${esc(l?.UnparsedAddress || r.listingId)}</b></a>${reviewHTML(r)}</div>`; }).join("")
      : `<div class="empty"><h2>No reviews yet</h2><p>Open a home you've toured and choose “I toured this home”.</p><a class="btn" href="#/" style="text-decoration:none;display:inline-block">Find a home</a></div>${videoHTML("Why review a home you toured: 30 seconds.")}`}`;
}

/* ---------------- installable app (PWA) ---------------- */
if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
// Install prompt on phones: only once someone has shown interest (owner's request, Dec 22 2026; from Dec 17 it came up
// 6 seconds into every phone visit): they saved a home or a search, opened two homes, or opened one on a return visit
// (back after 30+ minutes away). It waits until they're on the search page with nothing open, so it never covers a
// home, a form or homes still loading. Shown again 14 days after it's dismissed; never inside the installed app,
// never on desktop. "Get the app" links show it at any time.
// A return visit is counted by time away, not by a new browser tab: iPhone Safari keeps a tab (and its
// sessionStorage) for days, so people coming back in the same tab never counted as returning (owner report).
const install = { event: null, eligible: false, ready: null };
const AWAY_MS = 30 * 60e3;
function noteVisit() {
  try {
    const now = Date.now();
    const first = Number(localStorage.getItem("toured.firstVisit")) || 0;
    const last = Number(localStorage.getItem("toured.lastSeen")) || 0;
    if (!first) localStorage.setItem("toured.firstVisit", String(now));
    localStorage.setItem("toured.lastSeen", String(now));
    const back = first > 0 && now - first > 36e5 && (!last || now - last > AWAY_MS);
    if (back) localStorage.setItem("toured.returned", "1");
    return back || localStorage.getItem("toured.returned") === "1";
  } catch { return false; }
}
const visit = { returning: noteVisit() };
// Coming back to a tab left open in the background (common on iPhones) is a return visit too.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { try { localStorage.setItem("toured.lastSeen", String(Date.now())); } catch { /* private mode */ } return; }
  if (!visit.returning && noteVisit()) { visit.returning = true; setTimeout(maybeOfferInstall, 3000); }
});
const interest = new Set(); // homes opened, or "save"
function engaged(what) { interest.add(what); maybeOfferInstall(); }
/** Offers the app if this visitor has shown interest and is looking at the search page with nothing open. */
function maybeOfferInstall() {
  if (!install.eligible || !install.ready || !(interest.has("save") || interest.has("review") || interest.size >= (visit.returning ? 1 : 2))) return;
  if (adVisit && !interest.has("review")) return; // the ads ask for a review: nothing gets in its way until it's posted
  if (S.partial || $("#view-search").hidden || document.querySelector("dialog[open]") || document.body.classList.contains("asst-open")) return;
  if (!$("#toast").hidden) return void setTimeout(maybeOfferInstall, 800); // after the "Saved" message, not behind it
  install.ready();
}
function inAppBrowser(ua = navigator.userAgent) { return /FBAN|FBAV|FB_IAB|Instagram|musical_ly|BytedanceWebview|TikTok|LinkedInApp|Snapchat|Pinterest|Line\/|Twitter/.test(ua); }
function installInstructions() {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  // Links opened inside Instagram, Facebook, TikTok and the like open in the app's own browser, which has no
  // "Add to Home Screen": send people to their real browser first.
  if (inAppBrowser()) return ios ? "To add iToured to your Home Screen, open itoured.com in Safari (tap ⋯ or the share button, then “Open in Safari”)."
    : "To add iToured to your home screen, open itoured.com in Chrome (tap ⋮, then “Open in browser”).";
  if (ios && /CriOS|EdgiOS|FxiOS/.test(ua)) return "Add iToured to your Home Screen: tap the Share button in the address bar, then “Add to Home Screen”.";
  if (ios) return "Add iToured to your Home Screen: tap the Share button, then “Add to Home Screen”.";
  if (/SamsungBrowser/.test(ua)) return "Add iToured to your home screen: tap the menu (☰), then “Add page to” → “Home screen”.";
  return "Add iToured to your home screen: open the browser menu (⋮), then “Install app” or “Add to Home screen”.";
}
let installSize = null;
function showInstallBar(text, { button = false } = {}) {
  $("#installText").textContent = text;
  $("#installBtn").hidden = !button;
  $("#installHave").hidden = button; // only where the browser can't tell us it's installed (iPhones and others)
  $("#installBar").hidden = false;
  document.body.classList.add("has-install-bar");
  // The Map button, chat button and map card sit above it: its height depends on the phone's width and the language.
  installSize ||= new ResizeObserver(([x]) => {
    const h = x.target.offsetHeight;
    if (h) document.documentElement.style.setProperty("--install-h", `${Math.max(h, ($(".tabbar")?.getBoundingClientRect().top || 0) - x.target.getBoundingClientRect().top)}px`);
    resizePhotoFan();
  });
  installSize.observe($("#installBar"));
  step("installShown");
}
function hideInstallBar(remember) {
  $("#installBar").hidden = true;
  document.body.classList.remove("has-install-bar");
  if (remember) try { localStorage.setItem("toured.install.dismissedAt", String(Date.now())); } catch { /* private mode */ }
}
/** "Get the app" links: one-tap install where the browser supports it, otherwise the steps. */
function offerInstall() {
  if (matchMedia("(display-mode: standalone)").matches || navigator.standalone === true) { toast("You're already using the iToured app."); return; }
  if (install.event) { promptInstall(); return; }
  showInstallBar(installInstructions());
}
async function promptInstall() {
  const e = install.event; if (!e) return;
  hideInstallBar(false); install.event = null;
  e.prompt();
  const { outcome } = await e.userChoice;
  if (outcome !== "accepted") hideInstallBar(true);
}
document.addEventListener("click", (e) => { if (e.target.closest("[data-install]")) { e.preventDefault(); offerInstall(); } });
(() => {
  if (!$("#installBar")) return;
  $("#installX").onclick = () => hideInstallBar(true);
  $("#installBtn").onclick = promptInstall;
  const markInstalled = () => { try { localStorage.setItem("toured.installed", "1"); } catch { /* private mode */ } };
  $("#installHave").onclick = () => { markInstalled(); hideInstallBar(false); toast("Got it. We won't show this again."); };
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  // The installed app and the browser share this site's storage on Android, so opening the app once
  // stops the pop-up in the browser for good. (On iPhones they don't; there, "I already have it" does.)
  if (standalone) markInstalled();
  let installed = false;
  try { installed = localStorage.getItem("toured.installed") === "1"; } catch { /* private mode */ }
  let dismissedAt = 0;
  try { dismissedAt = Number(localStorage.getItem("toured.install.dismissedAt")) || 0; localStorage.removeItem("toured.install.dismissed"); } catch { /* private mode */ }
  const recentlyDismissed = Date.now() - dismissedAt < 14 * 864e5;
  const phone = matchMedia("(max-width: 860px)").matches;
  install.eligible = phone && !standalone && !installed && !recentlyDismissed;
  let shown = false;
  const show = async () => {
    if (shown || !install.eligible) return;
    shown = true;
    if (install.event) { showInstallBar("Get the iToured app: faster, full screen, one tap from your home screen.", { button: true }); return; }
    // Other phone browsers (Safari, Chrome on iPhone, Samsung Internet, Firefox) have no install event:
    // show the steps, unless the app is already installed (Chrome on Android can tell us).
    try { if ((await navigator.getInstalledRelatedApps?.())?.length) return; } catch { /* not supported */ }
    showInstallBar(installInstructions());
  };
  install.ready = show;
  // Chrome/Edge on Android (and desktop): the browser offers a one-tap install when it's allowed.
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); install.event = e; });
  window.addEventListener("appinstalled", () => { markInstalled(); hideInstallBar(false); });
})();
