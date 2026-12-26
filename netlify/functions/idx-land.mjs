// Only enrich a parcel the active listing page already matched. Never accept caller-supplied coordinates.
import { createHash } from "node:crypto";
import { landEligible } from "../../js/lotsize.js";
import { getJSON, setJSON } from "../lib/store.mjs";
import { heldFromPages } from "../lib/visibility.mjs";
import { research } from "../lib/land.mjs";
import { freshParcel } from "../lib/detail.mjs";
import { parcelKey, shapeFits } from "../lib/parcels.mjs";
import { plane } from "../../js/parcel-geometry.js";

const working = new Map();
async function current(key) {
  const [detail, record, held] = await Promise.all([getJSON("listing/" + key), getJSON("parcel/" + key), heldFromPages()]);
  const l = detail?.listing, p = record?.parcel;
  if (!l || held.has(key) || l.ListingId !== key || l.demo?.StandardStatus !== "Active" || l.AddressHidden || l.NoPin ||
      !(Date.now() - Date.parse(detail.fetchedAt) < 3600000) || !freshParcel(record) || record.status !== "matched" || !p?.ParcelId ||
      !plane(p.Shape) || !shapeFits(p.Shape, l.Longitude, l.Latitude)) return null;
  const want = parcelKey(l.ParcelNumber), id = parcelKey(p.ParcelId);
  if (want.length >= 8 && want !== id && !(want.length >= 12 && id.endsWith(want))) return null;
  const home = { ...l, Parcel: p };
  if (!landEligible(home)) return null;
  const signature = createHash("sha256").update(JSON.stringify([1,l.County,l.City,p.ParcelId,p.Shape,l.ModificationTimestamp])).digest("hex");
  return { home, signature };
}

const response = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
export default async function land(req, context = {}) {
  const key = context.params?.key || new URL(req.url).pathname.split("/").pop();
  if (req.method !== "GET" || !/^[a-zA-Z0-9_-]{1,64}$/.test(key)) return response(null,400);
  try {
    const match = await current(key);
    if (!match) return response(null,404);
    const { home, signature } = match;
    const path = "land/" + key;
    const cached = await getJSON(path);
    let result = cached?.signature === signature && Date.now()-cached.at < 7*86400000 ? cached.result : null;
    if (!result) {
      const id = key + "/" + signature;
      if (!working.has(id)) working.set(id, research(home).then(async data => {
        if (!data || (await current(key))?.signature !== signature) return null;
        const result = { ...data, parcelId: home.Parcel.ParcelId, checkedAt: new Date().toISOString() };
        if (!result.retry) await setJSON(path, { at: Date.now(), signature, result }).catch(() => {});
        return result;
      }).finally(() => working.delete(id)));
      result = await working.get(id);
    }
    if (!result || (await heldFromPages()).has(key)) return response(null,404);
    return response(result);
  } catch {
    return response(null,503);
  }
}
export const config = { path: "/api/idx/land/:key" };
