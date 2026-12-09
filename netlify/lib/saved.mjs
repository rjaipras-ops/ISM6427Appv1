// Saved homes for signed-in users, so they follow the account to other devices.
// Stored privately under saved/<userId>; nobody else can read them.
import { getJSON, setJSON } from "./store.mjs";

export const MAX_SAVED = 500;
const validId = (id) => typeof id === "string" && id.length > 0 && id.length <= 40 && /^[A-Za-z0-9_.-]+$/.test(id);
const clean = (a) => (Array.isArray(a) ? a.filter(validId).slice(0, MAX_SAVED) : []);

export async function getSavedIds(userId) {
  const rec = await getJSON(`saved/${userId}`);
  return Array.isArray(rec?.ids) ? rec.ids : [];
}

/** Adds and removes ids; returns the full list (newest saves last, capped). */
export async function updateSaved(userId, { add, remove } = {}) {
  const ids = await getSavedIds(userId);
  const drop = new Set(clean(remove));
  const out = ids.filter((id) => !drop.has(id));
  const have = new Set(out);
  for (const id of clean(add)) if (!have.has(id) && !drop.has(id)) { out.push(id); have.add(id); }
  const capped = out.slice(-MAX_SAVED);
  await setJSON(`saved/${userId}`, { ids: capped, updatedAt: new Date().toISOString() });
  return capped;
}
