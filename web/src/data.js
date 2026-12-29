import { csv, group, json } from "d3";

import { MAP_LAYERS } from "./mapLayers.js";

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

// The make-up of the workforce in one area, year and profession: each share in percent and the
// headcount behind it, and how many providers have no sex or race on record. The shares and
// headcounts are null where the source withholds them, and profileStatus says why.
const parseProfile = (row) => ({
  // A county goes by its FIPS code, a region or the state by its name.
  place: row.county_fips || row.area,
  year: +row.year,
  profession: row.profession,
  femalePct: number(row.female_pct),
  femaleCount: number(row.female_count),
  age65Pct: number(row.age_65_plus_pct),
  age65Count: number(row.age_65_plus_count),
  minorityPct: number(row.underrepresented_minority_pct),
  minorityCount: number(row.underrepresented_minority_count),
  sexMissing: number(row.sex_missing_count),
  raceMissing: number(row.race_missing_count),
  profileStatus: row.profile_status,
});
const profileKey = (place, year, profession) => `${place}|${year}|${profession}`;

// Whether density clusters on the map, for one profession and year: Moran's I and the p-value of
// its permutation test. Both are null for a year with no published counts.
const parseClustering = (row) => ({
  profession: row.profession,
  year: +row.year,
  moransI: number(row.morans_i),
  pValue: number(row.p_value),
  permutations: number(row.permutations),
});

// A county's local result in that test: part of a "High-high" or "Low-low" cluster, an outlier
// ("High-low", "Low-high") or "Not significant".
const parseCluster = (row) => ({
  fips: row.county_fips,
  county: row.county_name,
  profession: row.profession,
  year: +row.year,
  cluster: row.cluster,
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
  const [countyRows, changes, trendRows, regionRows, profiles, boundaries] = await Promise.all([
    csv("data/workforce_county_year.csv", parseCounty),
    csv("data/county_change_summary.csv", parseChange),
    csv("data/aggregate_trends.csv", parseTrend),
    csv("data/region_trends.csv", parseTrend),
    csv("data/workforce_profile.csv", parseProfile),
    json("data/nc_counties.geojson"),
  ]);
  const layerShapes = await Promise.all(MAP_LAYERS.map(({ file }) => json(`data/${file}`)));
  const [clustering, clusters] = await Promise.all([
    csv("data/spatial_summary.csv", parseClustering),
    csv("data/spatial_clusters.csv", parseCluster),
  ]);
  // Every row of a county, a region or the state carries its profile. The metro and nonmetro
  // groups have none, because the source publishes no shares for them.
  const profileOf = new Map(
    profiles.map(({ place, year, profession, ...profile }) => [
      profileKey(place, year, profession),
      profile,
    ]),
  );
  const withProfile = (row) => ({
    ...row,
    ...profileOf.get(profileKey(row.fips ?? row.area, row.year, row.profession)),
  });
  const [counties, trends, regions] = [countyRows, trendRows, regionRows].map((rows) =>
    rows.map(withProfile),
  );
  const years = [...new Set(counties.map((row) => row.year))].sort();
  return {
    boundaries,
    // Map layer id -> its shapes.
    mapLayers: new Map(MAP_LAYERS.map(({ id }, index) => [id, layerShapes[index]])),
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
    // profession -> yearly rows, and profession -> year -> one row per county.
    clustering: group(clustering, (row) => row.profession),
    clusters: group(
      clusters,
      (row) => row.profession,
      (row) => row.year,
    ),
  };
}
