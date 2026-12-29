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

## `data/raw/manifest.json`

The raw downloads are not kept in the repository. The manifest records, for each one, its source
URL, retrieval time (UTC), size in bytes and SHA-256 checksum.
