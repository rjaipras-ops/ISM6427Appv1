# Last sold, Dec 2026 batch

The Florida DOR number identifies each county, including Dade (23) and Saint Lucie (66).
The daily job checks active listings against current NAL sale fields outside the three existing
record-check counties. Miami-Dade uses NAL and SDF. The two direct county sources remain primary.
Only the original three counties enter the private report, schools, flood, parks and market jobs.
The database keeps state prices apart from the public bulk dates in the same daily snapshot.
The parcel endpoint checks listing visibility and requires a matching parcel number. The page
checks the county before displaying state prices. The current public records are incomplete.

For earlier years, request Florida DOR SDF Finals for all counties. Keep the extracted CSVs
outside the repository and site. The importer accepts SDF followed by the two-digit county number,
F, four-digit roll year, optional revision digits and .csv (for example SDF66F202401.csv).
Set RECORDS_SALES_ARCHIVE to that directory on each run that should use the archive. No historical
files are provisioned on the scheduled runner yet. Use scripts/records/daily.mjs --no-upload for
a private dry run with the feed credentials. Only include records from the same verified parcel.
Check the formats and date ranges before using a new vintage. Never commit raw records or log
individual sales. Never scrape county record cards that prohibit automated access.
