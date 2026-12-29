// Copy the pipeline's outputs into public/data so the site always serves the current files.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const target = join(repo, "web", "public", "data");
const files = [
  "data/processed/workforce_county_year.csv",
  "data/processed/aggregate_trends.csv",
  "data/processed/county_change_summary.csv",
  "data/processed/region_trends.csv",
  "data/processed/workforce_profile.csv",
  "data/processed/spatial_summary.csv",
  "data/processed/spatial_clusters.csv",
  "data/geography/nc_counties.geojson",
  "data/geography/nc_interstates.geojson",
  "data/geography/nc_urban_areas.geojson",
];

mkdirSync(target, { recursive: true });
for (const file of files) {
  copyFileSync(join(repo, file), join(target, file.split("/").pop()));
}
console.log(`Copied ${files.length} data files to web/public/data`);
