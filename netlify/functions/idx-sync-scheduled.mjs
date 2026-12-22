// Scheduled every minute. Runs a sync when IDX_SYNC_INTERVAL_MINUTES (default 15) has passed since the last one,
// or continues one that's still in progress. A full re-pull (after new index fields) takes about 70 runs of ~20 s,
// so every minute it finishes in about 70 minutes instead of 6 hours. The same total work either way; a run with
// nothing due only reads the sync state and stops.
import { runSync } from "../lib/sync.mjs";

export default async () => {
  const r = await runSync({ reason: "scheduled" });
  if (r.skipped) console.log("[IDX] not due yet");
};

export const config = { schedule: "* * * * *" };
