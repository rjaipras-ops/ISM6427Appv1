// Scheduled, 7:20 and 7:50 am in Florida in winter (8:20 and 8:50 in summer): the daily alert emails (lib/alerts.mjs). The
// second run is for whoever the first had no time for; nobody gets two. Ends at once while the email service isn't set up.
// Logs counts only.
import { alertsReady, runAlerts } from "../lib/alerts.mjs";

export default async () => {
  if (!alertsReady()) return;
  const r = await runAlerts();
  console.log(`[alerts] ${r.people} people, ${r.sent} sent, ${r.failed} failed`);
};

export const config = { schedule: "20,50 12 * * *" };
