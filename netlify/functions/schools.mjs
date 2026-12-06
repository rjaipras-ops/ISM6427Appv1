// GET /api/schools            -> school grades for every listing the daily job placed in a school zone,
//                                for the browser's "zoned for an A-rated school" filter.
// GET /api/schools?id=<ListingId> -> that listing's zoned schools (name, level, grade) for its page.
// Public data only (school attendance zones and Florida DOE grades).
import { loadSchools, schoolsForListing, compactGrades } from "../lib/schools.mjs";

export default async (req) => {
  const id = new URL(req.url).searchParams.get("id");
  const data = await loadSchools();
  const cache = { "Cache-Control": "public, max-age=900" };
  if (id) {
    return Response.json({
      date: data.date, gradesYear: data.gradesYear, gradesSource: data.gradesSource, gradesUrl: data.gradesUrl,
      schools: schoolsForListing(data, id.slice(0, 40)),
    }, { headers: cache });
  }
  return Response.json(compactGrades(data), { headers: cache });
};

export const config = { path: "/api/schools" };
