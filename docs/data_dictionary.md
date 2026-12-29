# Data dictionary

All files are written by `python -m src.pipeline`. County FIPS codes are five-digit text; read
them as strings so they are never treated as numbers. An empty cell always means "no value", never
zero.

## `data/processed/workforce_county_year.csv`

The primary dataset. One row per county, year and profession: 100 counties × 26 years
(2000–2025) × 6 professions = 15,600 rows.

| Column | Type | Description |
|---|---|---|
| `county_fips` | text | Five-digit county FIPS code, e.g. `37183` for Wake. |
| `county_name` | text | County name as spelled by the Census Bureau, without "County". |
| `state` | text | Always `NC`. |
| `year` | integer | Data year. Counts are a snapshot as of October 31 of that year. |
| `profession` | text | Physician, Physician Assistant, Nurse Practitioner, Registered Nurse, Dentist or Psychologist. |
| `provider_count` | integer | Active, licensed professionals whose primary practice location is in the county. Empty where `data_status` is `Not published`. Zero is a real zero. |
| `population` | integer | County population for that year, as supplied with the Sheps data (NC Office of State Budget and Management). The same value repeats on each profession's row. |
| `providers_per_10k` | decimal | `provider_count / population × 10,000`, to four decimals. Empty where the count is. |
| `rucc_2023` | integer | USDA 2023 Rural-Urban Continuum Code, 1 (most urban) to 9 (most rural). The same code is used for every year. |
| `rural_urban` | text | `Metro` for codes 1–3, `Nonmetro` for codes 4–9. |
| `data_status` | text | `Reported`, or `Not published` where Sheps withholds the count (physicians, 2020 and 2021). |
| `provider_count_change_yoy` | integer | Change in `provider_count` from the previous year. |
| `providers_per_10k_change_yoy` | decimal | Change in `providers_per_10k` from the previous year. |
| `workforce_growth_pct_yoy` | decimal | Percentage change in `provider_count` from the previous year. Empty if the previous count was zero. |
| `population_growth_pct_yoy` | decimal | Percentage change in `population` from the previous year. |
| `sheps_rate_per_10k` | decimal | The rate Sheps publishes for the same row, rounded to two decimals. Kept only to show that `providers_per_10k` reconciles with it; use `providers_per_10k` for analysis. |

Year-over-year columns are empty in 2000 (no previous year) and wherever either year's count is
not published, which for physicians means 2020, 2021 and 2022.

## `data/processed/county_change_summary.csv`

One row per county, profession and period: 100 × 6 × 2 = 1,200 rows. The periods are 2000–2025
and 2015–2025.

| Column | Type | Description |
|---|---|---|
| `county_fips`, `county_name`, `rural_urban`, `profession` | | As above. |
| `period` | text | `2000-2025` or `2015-2025`. |
| `start_year`, `end_year` | integer | The two years compared. |
| `provider_count_start`, `provider_count_end` | integer | Provider count in each year. |
| `provider_count_change` | integer | End count minus start count. |
| `providers_per_10k_start`, `providers_per_10k_end` | decimal | Density in each year. |
| `providers_per_10k_change` | decimal | End density minus start density. |
| `population_start`, `population_end` | integer | Population in each year. |
| `workforce_growth_pct` | decimal | Percentage change in provider count. Empty if the start count was zero. |
| `population_growth_pct` | decimal | Percentage change in population. |
| `growth_gap_pct_pts` | decimal | `workforce_growth_pct − population_growth_pct`, in percentage points. Negative means population grew faster than the workforce. |

## `data/processed/aggregate_trends.csv`

Pooled densities for groups of counties. One row per area, year and profession: 3 × 26 × 6 = 468
rows.

| Column | Type | Description |
|---|---|---|
| `area` | text | `North Carolina`, `Metro counties` or `Nonmetro counties`. |
| `year`, `profession` | | As above. |
| `n_counties` | integer | Counties in the group: 100, 45 or 55. |
| `provider_count` | integer | Sum of county counts. Empty unless every county in the group reported. |
| `population` | integer | Sum of county populations, each county counted once. |
| `providers_per_10k` | decimal | `provider_count / population × 10,000` for the group as a whole. This is not the average of the county rates. |

## `data/processed/sheps_state_totals.csv`

Statewide totals exactly as Sheps publishes them, kept as the reference the county data is
reconciled against. One row per year and profession (156 rows).

| Column | Type | Description |
|---|---|---|
| `year`, `profession` | | As above. |
| `provider_count` | integer | Published statewide count. Empty for physicians in 2020 and 2021. |
| `population` | integer | Published statewide population. Empty where the count is. |
| `sheps_rate_per_10k` | decimal | Published statewide rate per 10,000, to two decimals. |

## `data/processed/region_trends.csv`

Density for the nine North Carolina AHEC regions, from the regional totals Sheps publishes. One
row per region, year and profession: 9 × 26 × 6 = 1,404 rows. The regions cover the whole state:
their counts and populations sum to the statewide totals.

| Column | Type | Description |
|---|---|---|
| `region` | text | AHEC region as Sheps names it, such as `Eastern` or `Wake AHEC`. |
| `year`, `profession` | | As above. |
| `provider_count` | integer | Published regional count. Empty for physicians in 2020 and 2021. |
| `population` | integer | Published regional population. Empty where the count is. |
| `providers_per_10k` | decimal | `provider_count / population × 10,000`. |
| `sheps_rate_per_10k` | decimal | Published regional rate per 10,000, to two decimals. |

## `data/processed/workforce_profile.csv`

The make-up of each profession, as Sheps publishes it. One row per area, year and profession,
where an area is a county, an AHEC region or the state: (100 + 9 + 1) × 26 × 6 = 17,160 rows.
Shares are published only for a group of at least 5 providers, so 2,427 county rows are
suppressed and another 1,014 have no providers at all; `profile_status` tells the two apart.

| Column | Type | Description |
|---|---|---|
| `geography_type` | text | `county`, `region` or `state`. |
| `area` | text | County name, AHEC region as Sheps names it, or `North Carolina`. |
| `county_fips` | text | Five-digit FIPS code. Empty for regions and the state. |
| `year`, `profession` | | As above. |
| `provider_count` | integer | The same count as in the tables above. |
| `female_pct` | decimal | Percentage female, of providers with sex on record. |
| `age_65_plus_pct` | decimal | Percentage aged 65 or older, of all providers. |
| `underrepresented_minority_pct` | decimal | Percentage who identify as Black or African American, American Indian or Alaska Native, or Hispanic (Sheps' definition), of providers with race on record. |
| `sex_missing_count` | integer | Providers with no sex on record. |
| `race_missing_count` | integer | Providers with no race on record. |
| `female_count` | integer | `(provider_count − sex_missing_count) × female share`, rounded. |
| `age_65_plus_count` | integer | `provider_count × share 65 or older`, rounded. |
| `underrepresented_minority_count` | integer | `(provider_count − race_missing_count) × minority share`, rounded. |
| `profile_status` | text | `Reported`; `Suppressed` (1 to 4 providers, shares withheld); `No providers`; or `Not published` (physicians in 2020 and 2021). The percentages and the three derived counts are empty unless it is `Reported`. |

Sheps publishes each share to four decimal places. A derived count is therefore exact for a group
of fewer than 10,000 providers, and within a few providers for the statewide rows above that.

## `data/processed/spatial_summary.csv`

Whether density clusters geographically. One row per profession and year: 6 × 26 = 156 rows.
Moran's I is calculated on county density with counties as neighbors when they share a border or
a corner, and tested by shuffling the densities over the map (see the methodology).

| Column | Type | Description |
|---|---|---|
| `profession`, `year` | | As above. |
| `n_counties` | integer | Counties in the test, always 100. |
| `morans_i` | decimal | Moran's I, to four decimals. Near 0: no pattern. Towards 1: similar counties are neighbors. Empty for physicians in 2020 and 2021. |
| `expected_i` | decimal | The value expected with no spatial pattern, `−1 / (n − 1)`. |
| `p_value` | decimal | Share of shuffled maps with an index at least as extreme as the real one, counting the real map as one of them. |
| `permutations` | integer | Number of shuffles, 999. |
| `high_cluster_counties` | integer | Counties labelled `High-high` in `spatial_clusters.csv`. |
| `low_cluster_counties` | integer | Counties labelled `Low-low`. |

## `data/processed/spatial_clusters.csv`

Each county's local result in the same test. One row per county, year and profession: 15,600
rows.

| Column | Type | Description |
|---|---|---|
| `county_fips`, `county_name`, `year`, `profession` | | As above. |
| `local_morans_i` | decimal | Local Moran's I: the county's deviation from the mean density times the mean deviation of its neighbors, scaled by the variance. |
| `local_p_value` | decimal | From 999 shuffles of the other 99 counties around this one. |
| `cluster` | text | `High-high` or `Low-low` (a county and its neighbors are both above, or both below, the mean); `High-low` or `Low-high` (the county differs from its neighbors); `Not significant` when `local_p_value` is above 0.05. Empty where density is not published. |

## `data/processed/validation_report.csv`

One row per data quality check from the latest pipeline run.

| Column | Type | Description |
|---|---|---|
| `check` | text | Check name, matching `src/validate.py`. |
| `passed` | boolean | Whether the check found no violations. |
| `violations` | integer | Number of rows or groups that failed. |
| `description` | text | What the check asserts. |

## `data/geography/nc_counties.geojson`

Boundaries of the 100 NC counties, from the Census Bureau's 2023 cartographic boundary file at
1:5,000,000, in WGS 84 (EPSG:4326).

| Property | Type | Description |
|---|---|---|
| `county_fips` | text | Join key to the CSV files. |
| `county_name` | text | County name. |
| `rucc_2023` | integer | USDA 2023 Rural-Urban Continuum Code. |
| `rucc_description` | text | USDA's description of the code. |
| `rural_urban` | text | `Metro` or `Nonmetro`. |
| `ahec_region` | text | The county's AHEC region, as assigned by Sheps. Matches `region` in `region_trends.csv`. |
| `urban_area_pct` | decimal | Percentage of the county's area inside a 2020 Census urban area of at least 50,000 people. |
| `interstate_km` | decimal | Kilometres of interstate highway inside the county. |

## `data/geography/nc_interstates.geojson`

Interstate highways inside North Carolina, one feature per route (22), from the Census Bureau's
2023 TIGER/Line primary and secondary roads file. Clipped to the state and simplified to within
250 metres for display, in WGS 84.

| Property | Type | Description |
|---|---|---|
| `route` | text | Route name, such as `I-40` or `I-85 Bus`. |

## `data/geography/nc_urban_areas.geojson`

The parts inside North Carolina of the 20 urban areas of at least 50,000 people defined after
the 2020 Census. Clipped to the state and simplified to within 250 metres for display, in
WGS 84. An urban area with less than 1 km² inside the state line is left out.

| Property | Type | Description |
|---|---|---|
| `urban_area_id` | text | Census urban area code. |
| `urban_area_name` | text | Name, such as `Charlotte, NC--SC`. |
| `population_2020` | integer | 2020 Census population of the whole urban area, including any part in another state. |

## `data/geography/county_neighbors.csv`

The neighbor table behind the spatial statistics: 492 rows, one per ordered pair of counties that
share a border or a corner, so every pair appears twice.

| Column | Type | Description |
|---|---|---|
| `county_fips` | text | A county. |
| `neighbor_fips` | text | A county that borders it. |

## `data/raw/manifest.json`

The raw downloads are not kept in the repository. The manifest records, for each one, its source
URL, retrieval time (UTC), size in bytes and SHA-256 checksum.
