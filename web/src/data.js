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

// A row of either trend file: an area is the state, a metro/nonmetro group or an AHEC region.
const parseTrend = (row) => ({
  area: row.area ?? row.region,
  year: +row.year,
  profession: row.profession,
  providers: number(row.provider_count),
  population: number(row.population),
  density: number(row.providers_per_10k),
});

// A county's change in one profession over one period, such as "2015-2025".
const parseChange = (row) => ({
  fips: row.county_fips,
  county: row.county_name,
  ruralUrban: row.rural_urban,
  profession: row.profession,
  period: row.period,
  providersChange: number(row.provider_count_change),
  densityChange: number(row.providers_per_10k_change),
  workforceGrowth: number(row.workforce_growth_pct),
  populationGrowth: number(row.population_growth_pct),
  growthGap: number(row.growth_gap_pct_pts),
});

export async function loadData() {
  const [counties, changes, trends, regions, boundaries] = await Promise.all([
    csv("data/workforce_county_year.csv", parseCounty),
    csv("data/county_change_summary.csv", parseChange),
    csv("data/aggregate_trends.csv", parseTrend),
    csv("data/region_trends.csv", parseTrend),
    json("data/nc_counties.geojson"),
  ]);
  const years = [...new Set(counties.map((row) => row.year))].sort();
  return {
    boundaries,
    years,
    professions: [...new Set(counties.map((row) => row.profession))],
    byProfession: group(counties, (row) => row.profession),
    // profession -> period -> one row per county
    changes: group(
      changes,
      (row) => row.profession,
      (row) => row.period,
    ),
    regions: [...new Set(regions.map((row) => row.area))],
    // profession -> area name -> yearly rows, for the state, metro/nonmetro groups and regions.
    areaTrends: group(
      [...trends, ...regions],
      (row) => row.profession,
      (row) => row.area,
    ),
    stateTrends: group(
      trends.filter((row) => row.area === STATE),
      (row) => row.profession,
    ),
  };
}
