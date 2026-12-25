// GET /api/schools            -> school grades for every listing the daily job placed in a school zone,
//                                for the browser's "zoned for an A-rated school" filter.
// GET /api/schools?id=<ListingId> -> that listing's zoned schools (name, level, grade) for its page.
// Public data only (school attendance zones and Florida DOE grades).
import { loadSchools, schoolsForListing, compactGrades } from "../lib/schools.mjs";

/** One listing's zoned schools. */
export async function schoolsFor(id) {
  const d = await loadSchools();
  return { date: d.date, gradesYear: d.gradesYear, gradesSource: d.gradesSource, gradesUrl: d.gradesUrl, schools: schoolsForListing(d, id) };
}

export default async (req) => {
  const id = new URL(req.url).searchParams.get("id");
  const cache = { "Cache-Control": "public, max-age=900" };
  if (id) return Response.json(await schoolsFor(id.slice(0, 40)), { headers: cache });
  return Response.json(compactGrades(await loadSchools()), { headers: cache });
};

// (Per visitor, per 3 minutes: tests/rate-limits.test.mjs.)
export const config = { path: "/api/schools", rateLimit: { windowLimit: 60, windowSize: 180, aggregateBy: ["ip", "domain"] } };
