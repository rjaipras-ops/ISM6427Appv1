// Daily limits that hold when several people come at once: the place is taken and saved in one step (updateJSON), so two
// requests can't both have the last one. Visitors are kept as a short fingerprint, for the day only.
import { createHash } from "node:crypto";
import { updateJSON } from "./store.mjs";

/**
 * Takes one place in the day's count saved at `key`: true, or false when `total` or this visitor's `each` is used up.
 * Also false when the count can't be saved: these are the AI services' daily allowances, and the page does without them.
 */
export async function takePlace(key, { total, each = Infinity, visitor = null }) {
  const id = visitor === null ? null : createHash("sha256").update(String(visitor || "unknown")).digest("hex").slice(0, 12);
  let ok = false;
  try {
    await updateJSON(key, (now) => {
      const u = { total: 0, ...now };
      ok = u.total < total && (id === null || (u.by?.[id] || 0) < each);
      if (!ok) return undefined;
      u.total += 1;
      if (id !== null) u.by = { ...u.by, [id]: (u.by?.[id] || 0) + 1 };
      return u;
    });
    return ok;
  } catch { return false; }
}
