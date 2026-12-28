import { csv, group, json } from "d3";

export const STATE = "North Carolina";

const number = (value) => (value === "" ? null : +value);

// An empty cell means "not published" and stays null; a reported zero stays 0.
const parseCounty = (row) => ({
  fips: row.county_fips,
  county: row.county_name,
  year: +row.year,
  profession: row.profession,
  providers: number(row.provider_count),
  population: +row.population,
  density: number(row.providers_per_10k),
  ruralUrban: row.rural_urban,
});

const parseTrend = (row) => ({
  area: row.area,
  year: +row.year,
  profession: row.profession,
  providers: number(row.provider_count),
  population: +row.population,
  density: number(row.providers_per_10k),
});

export async function loadData() {
  const [counties, trends, boundaries] = await Promise.all([
    csv("data/workforce_county_year.csv", parseCounty),
    csv("data/aggregate_trends.csv", parseTrend),
    json("data/nc_counties.geojson"),
  ]);
  const years = [...new Set(counties.map((row) => row.year))].sort();
  return {
    boundaries,
    years,
    professions: [...new Set(counties.map((row) => row.profession))],
    byProfession: group(counties, (row) => row.profession),
    stateTrends: group(
      trends.filter((row) => row.area === STATE),
      (row) => row.profession,
    ),
  };
}
