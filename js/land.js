import { plane, spans } from "./parcel-geometry.js";
import { landEligible, lotUnits } from "./lotsize.js";

// These are record searches, not links to a survey. Many older and rural
// parcels have no recorded subdivision plat.
const records = {
  "Palm Beach": "https://www.mypalmbeachclerk.com/records/official-records",
  "Miami-Dade": "https://www.miamidade.gov/sites/clerk/official-records.page",
  Lee: "https://or.leeclerk.org/LandMarkWeb",
  "St. Lucie": "https://plats.stlucieclerk.gov/plats/",
  Highlands: "https://acclaim.highlandsclerkfl.gov/AcclaimWeb/",
  Broward: "https://officialrecords.broward.org/AcclaimWeb/",
  Okeechobee: "https://pioneer.okeechobeelandmark.com/LandmarkWebLive/Home/Index",
  Martin: "https://plat.martinclerk.com/",
  Charlotte: "https://recording.charlotteclerk.com/Search",
  "Indian River": "https://landmark.indian-river.org/",
  Hendry: "https://www.hendryclerk.org/courts/official-records/",
  Citrus: "https://citrusclerk.org/198/Plat-Maps",
  Marion: "https://www.marioncountyclerk.org/departments/records-recording/records-management/plats-and-right-of-way-documents/",
  Brevard: "https://www.brevardclerk.us/departments/public-records/records-search/",
  Monroe: "https://or.monroe-clerk.com/LandmarkWeb/Home/Index/",
};
const maps = {
  "Palm Beach": "https://maps.pbc.gov/cwgis/?app=pbcpapa",
  "Miami-Dade": "https://wwwx.miamidade.gov/apps/rer/track/zoning_map.aspx",
  Lee: "https://gispropertyinfo.leegov.com/",
  "St. Lucie": "https://www.stlucieco.gov/departments-and-services/planning-and-development-services/gis-division",
  Highlands: "https://www.hcpao.org/gis/",
  Broward: "https://www.broward.org/Planning/Pages/GIS.aspx",
  Okeechobee: "https://www.okeechobeegis.com/",
  Martin: "https://www.martin.fl.us/martin-county-services/view-land-use-and-zoning-maps",
  Charlotte: "https://www.charlottecountyfl.gov/departments/community-development/maps-addressing/",
  "Indian River": "https://www.indianriver.gov/services/planning_development_services/planning_division/zoning_maps.php",
  Hendry: "https://gis.hendryfla.net/",
};
const mapper = "https://www.fws.gov/program/national-wetlands-inventory/wetlands-mapper";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[c]);
const link = (url, label) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;
const fmt = n => n.toLocaleString("en-US");

function diagram(rings, frame, data, t) {
  const [w,h] = frame.project(frame.box.slice(2)), scale = Math.min(230/w,155/h);
  const point = ([x,y]) => [(140+(x-w/2)*scale).toFixed(1),(99-(y-h/2)*scale).toFixed(1)];
  const path = rs => rs.map(r => "M" + r.map(point).join("L") + "Z").join("");
  const outline = path(rings.map(r => r.map(frame.project)));
  const wet = data?.wetlands;
  const sample = data?.zone?.source === "map" && data.sampled && point(frame.project(data.sampled));
  return `<div class="land-sketch"><svg role="img" aria-label="${t("Approximate parcel outline, north up", "Contorno aproximado de la parcela, norte arriba")}" viewBox="0 0 280 200" fill-rule="evenodd">
    <path d="${outline}" fill="#e1eee0"/>
    ${wet?.wet.length ? `<path d="${path(wet.wet)}" fill="#52aeac"/>` : ""}
    ${wet?.water.length ? `<path d="${path(wet.water)}" fill="#6c9dd4"/>` : ""}
    <path d="${outline}" stroke="#115f52" stroke-width="2" fill="none" stroke-linejoin="round"/>
    ${sample ? `<circle cx="${sample[0]}" cy="${sample[1]}" r="5" fill="#173847" stroke="white" stroke-width="2"/>` : ""}
    <text x="260" y="18" font-size="11" font-weight="700" fill="#24463e" text-anchor="middle">N</text>
    <path fill="#24463e" d="M260 22l-5 14 5-3 5 3Z"/>
  </svg></div>`;
}

export function landHTML(l, data, pending = false, es = false) {
  if (!landEligible(l)) return "";
  const t = (en, sp) => es ? sp : en;
  const p = l.Parcel, c = l.County, rings = p?.Shape, frame = plane(rings);
  const place = [l.City,c && c !== "Other" ? c+" County" : "", "Florida"].filter(Boolean).join(" ");
  const map = Object.prototype.hasOwnProperty.call(maps,c) ? maps[c] : "https://www.google.com/search?q=" + encodeURIComponent(place + " site:gov zoning map");
  const clerk = Object.prototype.hasOwnProperty.call(records,c) ? records[c] : "https://www.flclerks.com/page/findaclerk";
  const dims = data ? data.dimensions : frame && rings.length === 1 ? spans(rings[0].map(frame.project)) : null;
  const lot = l.demo?.LotSizeSquareFeet, county = p?.LotSqFt;
  const row = (label, value, hint="", cls="") => `<div class="land-row"><dt class="${cls}">${label}</dt><dd>${value}</dd>${hint ? `<dd class="land-note">${hint}</dd>` : ""}</div>`;
  const zone = data?.zone, wet = data?.wetlands;
  const waiting = t("Checking records…","Consultando registros…");
  const unknown = t("Unavailable","No disponible");
  const amount = sq => {
    if (sq === 0) return t("None mapped","Sin áreas cartografiadas");
    const pct = 100*sq/data.parcelSqft;
    return esc(sq < 1 ? t("Under 1 sq ft","Menos de 1 pie²") : lotUnits(Math.round(sq),es)) +
      " · " + (pct < 1 ? "&lt;1" : pct > 99 && pct < 99.99 ? "&gt;99" : Math.round(pct)) + "%";
  };
  const subdivision = l.Neighborhood && l.Neighborhood !== l.City && !/^(none|other|n\/a|unplatted)$/i.test(l.Neighborhood) ? l.Neighborhood : "";
  const plat = data?.plat;
  const size = lot || county;
  return `<section class="section land-panel" translate="no">
    <h2>${t("Land &amp; property records","Terreno y registros públicos")}</h2>
    <div class="land-top${frame ? "" : " land-plain"}">
      ${frame ? diagram(rings, frame, data, t) : ""}
      <dl>
        ${row(t(lot ? "Listed lot size" : "County lot size",lot ? "Terreno anunciado" : "Terreno según el condado"), esc(lotUnits(size,es)) || unknown,
          lot && county && Math.abs(lot-county)>Math.max(10,lot*.01) ? t("County record","Registro del condado")+" · "+esc(lotUnits(county,es)) : "")}
        ${row(t("Approx. dimensions","Dimensiones aprox."),dims ? dims.map(fmt).join(" × ") + t(" ft"," pies") :
          data?.pieces > 1 ? t("Multiple parcels or parts","Varias parcelas o partes") : unknown,
          dims ? t("Longest and shortest spans of the enclosing rectangle. Not surveyed lot lines.","Largo y ancho del rectángulo envolvente. No son medidas de agrimensura.") :
          t("Check the county parcel map.","Consulte el mapa de parcelas del condado."))}
        ${row(t("Zoning","Zonificación"),zone ? esc(zone.code) : pending ? waiting : t("Check local map","Consulte el mapa local"),
          zone?.source === "map" ? [esc(zone.description),t("At the marked point. Verify with the local authority.","En el punto marcado. Confirme con la autoridad local.")].filter(Boolean).join(" · ") :
          zone ? t("From the listing. Verify with the local authority.","Según el anuncio. Confirme con la autoridad local.") : "", zone?.source === "map" ? "land-spot" : "")}
      </dl>
    </div>
    <dl class="land-bottom">
      ${row(t("Mapped wetlands","Humedales cartografiados"), wet ? amount(wet.sqft) : pending ? waiting : unknown,
        wet && (wet.sqft || wet.waterSqft) ? t("Mapped parcel","Parcela cartografiada")+" · "+esc(lotUnits(Math.round(data.parcelSqft),es)) : "",wet?.sqft ? "land-wet" : "")}
      ${wet?.waterSqft > 0 ? row(t("Mapped open water","Agua abierta cartografiada"),amount(wet.waterSqft),"","land-water") : ""}
      ${row(t("Recorded plat","Plano registrado"),plat ? t("Book ","Libro ")+esc(plat.book)+t(" · Page "," · Página ")+esc(plat.page) : t("Search county records","Buscar en el condado"),
        subdivision ? t("Subdivision","Urbanización")+" · "+esc(subdivision) : "")}
    </dl>
    ${p?.ParcelId ? `<p class="land-id">${t("Parcel ID","Parcela")} · <b>${esc(p.ParcelId)}</b></p>` : ""}
    <div class="land-links">${link(clerk,t("Find plat","Buscar plano"))}${link(map,t("Zoning map","Mapa de zonificación"))}${link(mapper,t("USFWS wetlands","Humedales del USFWS"))}</div>
    <p class="land-note">${t("County parcel map and U.S. Fish &amp; Wildlife Service inventory. Estimates apply to the mapped parcel only. They do not establish legal boundaries, wetland limits or buildable area.",
      "Mapa del condado e inventario del USFWS. Las estimaciones solo cubren la parcela indicada. No determinan linderos legales, límites de humedales ni superficie edificable.")}</p>
    ${frame && !pending && (!data || data.retry) ? `<button type="button" class="linkbtn land-retry">${t("Retry unavailable records","Reintentar consultas pendientes")}</button>` : ""}
  </section>`;
}


// Only read public layers when the panel is near the viewport. Renders of the
// same parcel share a request. Never paint an old response into the next home.
const loaded = new WeakMap();
let observer;
export function mountLand(root, l, ready, es, current) {
  observer?.disconnect();
  if (!root || !root.isConnected || !landEligible(l)) {
    if (root) root.replaceChildren();
    return;
  }
  const parcel = l.Parcel, id = l.ListingId;
  const fetchable = ready && parcel?.ParcelId && plane(parcel.Shape);
  const valid = () => root.isConnected && current() && landEligible(l) && l.Parcel === parcel;
  const paint = (data, pending) => {
    if (!valid()) return;
    root.innerHTML = landHTML(l, data, pending, es);
    root.querySelector(".land-retry")?.addEventListener("click", () => {
      loaded.delete(parcel);
      paint(null,true);
      run();
    });
  };
  const run = async () => {
    if (!valid()) return;
    let entry = loaded.get(parcel);
    if (!entry || Date.now() - entry.at > 10*60e3) {
      const promise = fetch("/api/idx/land/" + encodeURIComponent(id), { cache: "no-store", signal: AbortSignal.timeout?.(18500) })
        .then(r => r.ok ? r.json() : null).catch(() => null);
      entry = { at: Date.now(), promise };
      loaded.set(parcel,entry);
    }
    const data = await entry.promise;
    paint(data?.parcelId === parcel.ParcelId ? data : null,false);
  };
  paint(null, !!fetchable);
  if (!fetchable) return;
  if (!("IntersectionObserver" in window)) { run(); return; }
  observer = new IntersectionObserver(([item], self) => {
    if (item.isIntersecting) { self.disconnect(); run(); }
  }, { rootMargin:"500px" });
  observer.observe(root);
}
