// Local development server: serves the site and runs the same /api/idx/* functions
// Netlify runs, using .env and the .idx-cache/ folder. No Netlify account needed.
//   npm run dev   → http://localhost:8888
// (`netlify dev` from the Netlify CLI works too.)
import "./load-env.mjs";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import listings from "../netlify/functions/idx-listings.mjs";
import listing from "../netlify/functions/idx-listing.mjs";
import status from "../netlify/functions/idx-sync-status.mjs";
import sync from "../netlify/functions/idx-sync.mjs";
import land from "../netlify/functions/idx-land.mjs";
import parcel from "../netlify/functions/idx-parcel.mjs";
import propertyLookup from "../netlify/functions/property-lookup.mjs";
import scheduled from "../netlify/functions/idx-sync-scheduled.mjs";
import authConfig from "../netlify/functions/auth-config.mjs";
import authMe from "../netlify/functions/auth-me.mjs";
import authGoogle from "../netlify/functions/auth-google.mjs";
import authLogout from "../netlify/functions/auth-logout.mjs";
import authDev from "../netlify/functions/auth-dev.mjs";
import savedFn from "../netlify/functions/saved.mjs";
import journalFn from "../netlify/functions/journal.mjs";
import journalVoice from "../netlify/functions/journal-voice.mjs";
import reviews from "../netlify/functions/reviews.mjs";
import idxSearch from "../netlify/functions/idx-search.mjs";
import propertyHistory from "../netlify/functions/property-history.mjs";
import seoListing from "../netlify/functions/seo-listing.mjs";
import homeFacts from "../netlify/functions/home-facts.mjs";
import alerts from "../netlify/functions/alerts.mjs";
import seoCity from "../netlify/functions/seo-city.mjs";
import seoReviews from "../netlify/functions/seo-reviews.mjs";
import aiSearchFn from "../netlify/functions/ai-search.mjs";
import insightsFn from "../netlify/functions/insights.mjs";
import adminInsightsFn from "../netlify/functions/admin-insights.mjs";
import errorsFn from "../netlify/functions/errors.mjs";
import adminHealthFn from "../netlify/functions/admin-health.mjs";
import reportFn from "../netlify/functions/report.mjs";
import leadFn from "../netlify/functions/lead.mjs";
import adminReportsFn from "../netlify/functions/admin-reports.mjs";
import teamFn from "../netlify/functions/team.mjs";
import sitemap from "../netlify/functions/sitemap.mjs";
import sitemapPart from "../netlify/functions/sitemap-part.mjs";
import reviewAction from "../netlify/functions/review-action.mjs";
import adminReviews from "../netlify/functions/admin-reviews.mjs";
import adminSettings from "../netlify/functions/admin-settings.mjs";
import adminRecords from "../netlify/functions/admin-records.mjs";
import recordsUpload from "../netlify/functions/records-upload.mjs";
import ratesFn from "../netlify/functions/rates.mjs";
import elevationFn from "../netlify/functions/elevation.mjs";
import solarFn from "../netlify/functions/solar.mjs";
import commuteFn from "../netlify/functions/commute.mjs";
import featuresFn from "../netlify/functions/features.mjs";
import adminLeads from "../netlify/functions/admin-leads.mjs";
import adminMarket from "../netlify/functions/admin-market.mjs";
import assistantFn from "../netlify/functions/assistant.mjs";
import schoolsFn from "../netlify/functions/schools.mjs";
import floodFn from "../netlify/functions/flood.mjs";
import placesFn from "../netlify/functions/places.mjs";
import lastSaleFn from "../netlify/functions/lastsale.mjs";
import submissionCreated from "../netlify/functions/submission-created.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const PORT = Number(process.env.PORT || 8888);
const TYPES = { ".html": "text/html; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json" };
const BLOCKED = /^\/(netlify|scripts|node_modules|\.idx-cache|\.env|\.git)(\/|$)/;

const routes = [
  [/^\/api\/idx\/(listings(-v[23])?|starter)$/, listings],
  [/^\/api\/idx\/listing\/([\w-]+)$/, listing, (m) => ({ key: m[1] })],
  [/^\/api\/idx\/parcel\/([\w-]+)$/, parcel, (m) => ({ key: m[1] })],
  [/^\/api\/idx\/land\/([\w-]+)$/, land, (m) => ({ key: m[1] })],
  [/^\/api\/idx\/sync-status$/, status],
  [/^\/api\/idx\/search$/, idxSearch],
  [/^\/api\/idx\/sync$/, sync],
  [/^\/api\/property\/lookup$/, propertyLookup],
  [/^\/api\/property\/history$/, propertyHistory],
  [/^\/homes\/.+$/, seoListing],
  [/^(\/es)?\/fl(\/.*)?$/, seoCity],
  [/^\/api\/home\/[^/]+$/, homeFacts],
  [/^\/api\/alerts(\/off)?$/, alerts],
  [/^\/reviews\/.+$/, seoReviews],
  [/^\/sitemap\.xml$/, sitemap],
  [/^\/sitemaps\/\d+\.xml$/, sitemapPart],
  [/^\/api\/search\/ai$/, aiSearchFn],
  [/^\/api\/insights$/, insightsFn],
  [/^\/api\/admin\/insights$/, adminInsightsFn],
  [/^\/api\/errors$/, errorsFn],
  [/^\/api\/admin\/health$/, adminHealthFn],
  [/^\/api\/report$/, reportFn],
  [/^\/api\/lead$/, leadFn],
  [/^\/api\/admin\/reports$/, adminReportsFn],
  [/^\/api\/team\/ask$/, teamFn],
  [/^\/api\/auth\/config$/, authConfig],
  [/^\/api\/auth\/me$/, authMe],
  [/^\/api\/auth\/google$/, authGoogle],
  [/^\/api\/auth\/logout$/, authLogout],
  [/^\/api\/auth\/dev$/, authDev],
  [/^\/api\/saved$/, savedFn],
  [/^\/api\/journal$/, journalFn],
  [/^\/api\/journal\/voice$/, journalVoice],
  [/^\/api\/reviews$/, reviews],
  [/^\/api\/admin\/reviews$/, adminReviews],
  [/^\/api\/admin\/settings$/, adminSettings],
  [/^\/api\/admin\/records$/, adminRecords],
  [/^\/api\/admin\/leads$/, adminLeads],
  [/^\/api\/admin\/market$/, adminMarket],
  [/^\/api\/assistant$/, assistantFn],
  [/^\/api\/schools$/, schoolsFn],
  [/^\/api\/flood$/, floodFn],
  [/^\/api\/places$/, placesFn],
  [/^\/api\/lastsale$/, lastSaleFn],
  [/^\/api\/records\/upload$/, recordsUpload],
  [/^\/api\/rates$/, ratesFn],
  [/^\/api\/elevation$/, elevationFn],
  [/^\/api\/commute$/, commuteFn],
  [/^\/api\/features$/, featuresFn],
  [/^\/api\/solar\/([\w-]+)$/, solarFn, (m) => ({ key: m[1] })],
  [/^\/api\/reviews\/([\w-]+)\/(delete|edit|helpful|report)$/, reviewAction, (m) => ({ id: m[1], action: m[2] })],
];

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    // Netlify Forms stand-in: a form POST to "/" is handed to the submission-created event function.
    if (req.method === "POST" && url.pathname === "/") {
      const raw = await new Promise((r) => { const c = []; req.on("data", (d) => c.push(d)); req.on("end", () => r(Buffer.concat(c).toString())); });
      const data = Object.fromEntries(new URLSearchParams(raw));
      const payload = { form_name: data["form-name"], data, created_at: new Date().toISOString(), id: `dev${Date.now()}` };
      await submissionCreated(new Request(url, { method: "POST", body: JSON.stringify({ payload }) }));
      res.writeHead(200, { "Content-Type": "text/plain" }).end("ok");
      return;
    }
    for (const [re, fn, params] of routes) {
      const m = url.pathname.match(re);
      if (!m) continue;
      const body = req.method === "POST" ? await new Promise((r) => { const c = []; req.on("data", (d) => c.push(d)); req.on("end", () => r(Buffer.concat(c))); }) : undefined;
      const r = await fn(new Request(url, { method: req.method, headers: req.headers, body }), { params: params ? params(m) : {} });
      res.writeHead(r.status, Object.fromEntries(r.headers));
      res.end(Buffer.from(await r.arrayBuffer()));
      return;
    }
    if (BLOCKED.test(url.pathname)) { res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" }).end(await readFile(join(root, "404.html"))); return; }
    let file = normalize(join(root, decodeURIComponent(url.pathname)));
    if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
    if ((await stat(file).catch(() => null))?.isDirectory()) file = join(file, "index.html");
    else if (!extname(file) && await stat(file + ".html").catch(() => null)) file += ".html"; // /about -> about.html, as on Netlify
    const data = await readFile(file);
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch (e) {
    if (e.code === "ENOENT") { res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" }).end(await readFile(join(root, "404.html"))); return; }
    console.error(e);
    res.writeHead(500).end("Server error");
  }
}).listen(PORT, () => {
  console.log(`iToured dev server: http://localhost:${PORT}`);
  console.log(process.env.SPARK_API_BEARER_TOKEN ? "IDX: live mode (Spark token set)" : "IDX: MOCK MODE (no SPARK_API_BEARER_TOKEN)");
});

// Mimic the Netlify schedule locally: check every 5 minutes.
setInterval(() => scheduled().catch((e) => console.error("[IDX]", e.message)), 5 * 60 * 1000).unref();
