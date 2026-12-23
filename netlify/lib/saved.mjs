// Saved homes for signed-in users, so they follow the account to other devices.
// Stored privately under saved/<userId>; nobody else can read them.
import { getJSON, updateJSON } from "./store.mjs";

export const MAX_SAVED = 500;
const validId = (id) => typeof id === "string" && id.length > 0 && id.length <= 40 && /^[A-Za-z0-9_.-]+$/.test(id);
const clean = (a) => (Array.isArray(a) ? a.filter(validId).slice(0, MAX_SAVED) : []);

export async function getSavedIds(userId) {
  const rec = await getJSON(`saved/${userId}`);
  return Array.isArray(rec?.ids) ? rec.ids : [];
}

/** Adds and removes ids; returns the full list (newest saves last, capped). */
export async function updateSaved(userId, { add, remove } = {}) {
  const drop = new Set(clean(remove));
  const rec = await updateJSON(`saved/${userId}`, (now) => {
    const out = (Array.isArray(now?.ids) ? now.ids : []).filter((id) => !drop.has(id));
    const have = new Set(out);
    for (const id of clean(add)) if (!have.has(id) && !drop.has(id)) { out.push(id); have.add(id); }
    return { ids: out.slice(-MAX_SAVED), updatedAt: new Date().toISOString() };
  });
  return rec.ids;
}

// Saved searches: each is a set of filters written as a URL query (what the address bar shows for a
// search, map area left out). Stored privately under saved-searches/<userId>.
export const MAX_SEARCHES = 20;
const validQs = (q) => typeof q === "string" && q.length > 0 && q.length <= 800 && /^[A-Za-z0-9*\-._%+=&~]+$/.test(q);
const cleanQs = (a) => (Array.isArray(a) ? a.filter(validQs).slice(0, MAX_SEARCHES * 2) : []);

export async function getSavedSearches(userId) {
  const rec = await getJSON(`saved-searches/${userId}`);
  return Array.isArray(rec?.searches) ? rec.searches.filter(validQs) : [];
}

/** Adds and removes searches; returns the full list (newest first, capped). */
export async function updateSavedSearches(userId, { add, remove } = {}) {
  const drop = new Set(cleanQs(remove));
  const added = cleanQs(add).filter((q) => !drop.has(q));
  const rec = await updateJSON(`saved-searches/${userId}`, (now) => {
    const have = Array.isArray(now?.searches) ? now.searches.filter(validQs) : [];
    return { searches: [...new Set([...added, ...have.filter((q) => !drop.has(q))])].slice(0, MAX_SEARCHES), updatedAt: new Date().toISOString() };
  });
  return rec.searches;
}
