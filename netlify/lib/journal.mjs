// The tour journal ("My tours") for signed-in users: private notes on the homes they toured, so they follow the
// account to other devices. Stored under journal/<userId>; only that user's own session can read it, and nothing
// here is ever shown to anyone else, counted or sent to an AI. Rules: js/journal.js.
import { getJSON, setJSON } from "./store.mjs";
import { mergeTours } from "../../js/journal.js";

export async function getTours(userId) {
  const rec = await getJSON(`journal/${userId}`);
  return Array.isArray(rec?.tours) ? rec.tours : [];
}

/** Adds the changed entries this device sends (the newest version of each home wins); returns the full list. */
export async function saveTours(userId, changed) {
  const have = await getTours(userId);
  if (!Array.isArray(changed) || !changed.length) return have;
  const tours = mergeTours(have, changed.slice(0, 600));
  await setJSON(`journal/${userId}`, { tours, updatedAt: new Date().toISOString() });
  return tours;
}
