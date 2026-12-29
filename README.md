# NC Health Workforce Analysis

[![tests](https://github.com/leonclo/nc-health-workforce/actions/workflows/tests.yml/badge.svg)](https://github.com/leonclo/nc-health-workforce/actions/workflows/tests.yml)

A reproducible Python pipeline that tracks the supply of six health professions across North
Carolina's 100 counties from 2000 to 2025, with cleaned datasets for a Tableau Public dashboard
and a small interactive site.

**Tableau Public dashboard:** _link to be added after publishing_

<!-- Replace with a screenshot of the published dashboard: ![Dashboard](docs/images/tableau_dashboard.png) -->

![Providers per 10,000 residents in metro and nonmetro counties, by profession, 2000 to 2025](docs/images/trends_metro_nonmetro.png)

## Motivation

Where health professionals practice shapes how far people travel for care, and North Carolina's
population has been growing fast in its metro areas while many rural counties shrink. This
project asks how the supply of providers has kept pace, county by county, using the state's
licensure-based workforce data.

It measures supply only. Providers per resident says nothing about insurance, appointment
availability or travel time, and many patients cross county lines for care.

## Research questions

1. How does provider availability vary across NC counties?
2. How has provider density changed over time?
3. Which counties have seen the greatest increases or decreases in density?
4. How does workforce supply differ between rural and urban counties?
5. Where has population growth outpaced workforce growth?

## Key findings

All figures are providers per 10,000 residents unless stated, and come from running the pipeline
on data retrieved 28 December 2026.

**1. Density varies enormously between counties.** In 2025, physician density ranged from zero
(Gates and Tyrrell counties) to 150 (Orange County). The median county had 12.3, less than half
the statewide figure of 26.8, because physicians are concentrated in a few counties with large
medical centers. Twenty-nine counties had no psychologist and five had no dentist with a primary
practice location there.

**2. Statewide density rose for every profession.**

| Profession | 2000 | 2025 | Providers in 2025 |
|---|---|---|---|
| Physician | 19.7 | 26.8 | 29,778 |
| Physician Assistant | 2.3 | 9.0 | 9,978 |
| Nurse Practitioner | 2.0 | 13.4 | 14,880 |
| Registered Nurse | 89.6 | 112.7 | 125,196 |
| Dentist | 4.0 | 5.8 | 6,467 |
| Psychologist | 1.8 | 2.3 | 2,507 |

**3. Change was uneven.** Between 2015 and 2025 physician density rose most in Orange (+36.4),
Washington (+13.5) and Durham (+12.4) counties and fell most in Macon (−7.5), Jones (−4.5) and
Martin (−3.7).

**4. The gap between metro and nonmetro counties widened for five of six professions.** Metro
physician density was 1.7 times the nonmetro figure in 2000 and 2.1 times in 2025. For dentists
the ratio went from 1.5 to 2.0. Nonmetro density was almost flat for dentists (2.9 to 3.2) and
psychologists (0.8 in both years). Nurse practitioners are the exception: the ratio was 1.4 in
both years, with density rising about sixfold in both groups.

**5. In 44 counties, population outgrew the physician workforce between 2015 and 2025.** Of
those, 27 are nonmetro and 17 metro. In 35 the number of physicians fell. In 7 the number rose
but population rose faster, as in Iredell County (physicians +3.7%, population +22.6%).
Statewide, population grew 11.4% over the period: 14.4% in metro counties and 0.9% in nonmetro
counties.

**6. The make-up of each profession has shifted.** The share of physicians who are female rose
from 21.9% in 2000 to 39.8% in 2025, and of dentists from 15.6% to 40.3%. The share aged 65 or
older rose in all six professions, for physicians from 7.1% to 13.5% and for psychologists from
5.5% to 24.3%. The share from an underrepresented minority also rose in all six, most for nurse
practitioners (7.4% to 21.3%). Race is not on record for 26.0% of psychologists, so their
figure is uncertain.

**7. Only psychologist density clusters geographically.** Moran's I, which is near 0 when
neighboring counties are no more alike than chance, was 0.17 for psychologists in 2025 (p = 0.012
from 999 permutations) and significant in 23 of 26 years, with a high cluster of Chatham, Durham,
Orange and Wake counties. For the other five professions it was significant in 2 of 128
profession-years; for physicians it was 0.01 (p = 0.27). Counties with many physicians per
resident are not, as a rule, next to each other.

These are descriptive results. They do not show why density differs or changed.

## Data sources

| Source | Used for |
|---|---|
| [NC Health Professions Data System](https://nchealthworkforce.unc.edu/), Sheps Center, UNC-Chapel Hill | Provider counts and population by county, AHEC region and year |
| [USDA ERS Rural-Urban Continuum Codes, 2023](https://www.ers.usda.gov/data-products/rural-urban-continuum-codes) | Metro and nonmetro classification |
| [US Census Bureau cartographic boundary files, 2023](https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html) | County boundaries, FIPS codes and names |
| [US Census Bureau TIGER/Line roads, 2023](https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html), and 2020 urban areas | Interstates and urban areas of at least 50,000 people |

Counts are active, licensed professionals as of October 31 each year, placed in the county of
their primary practice location. Definitions, profession-specific notes and reuse terms are in
[docs/methodology.md](docs/methodology.md).

## Methods

- **Density** is providers divided by population, times 10,000, using the population supplied
  with the workforce data so that results reproduce the published rates.
- **Group densities** (state, metro, nonmetro) are total providers over total population, not an
  average of county rates.
- **Rural and urban** follow the 2023 USDA codes: 1–3 metro (45 counties), 4–9 nonmetro (55). The
  2023 classification is applied to every year.
- **Missing, zero and suppressed values are kept distinct.** Physician counts for 2020 and 2021
  are not published by the source and are left blank, never interpolated. A zero is a reported
  zero. The source suppresses nothing.
- **Workforce profile.** The shares of each profession that are female, 65 or older and from an
  underrepresented minority are kept as published. They are withheld for any county with fewer
  than 5 providers, and those stay blank.
- **Spatial pattern.** GeoPandas finds which counties border each other. Moran's I of county
  density, with a seeded permutation test, measures whether similar counties lie together, and a
  local version labels clusters.
- **Change** is measured year over year and across 2000–2025 and 2015–2025. Percentage growth
  from a starting count of zero is left undefined.

## Pipeline

```mermaid
flowchart LR
    A[acquire.py<br>download sources] --> B[clean.py<br>FIPS codes, tidy tables]
    B --> C[transform.py<br>density, change, aggregates]
    C --> S[spatial.py<br>neighbors, Moran's I]
    S --> D[pipeline.py<br>export CSV and GeoJSON]
    D --> E[validate.py<br>32 data checks]
```

```
├── src/
│   ├── config.py        paths, source URLs, professions and periods
│   ├── acquire.py       downloads raw files and records their provenance
│   ├── clean.py         standardizes counties and reshapes to tidy tables
│   ├── transform.py     density, change over time, pooled aggregates
│   ├── spatial.py       county neighbors, Moran's I, urban share and interstates
│   ├── validate.py      data quality and reconciliation checks
│   └── pipeline.py      runs every step in order
├── tests/               unit tests and checks on the published data
├── data/
│   ├── raw/             downloads (not tracked) and manifest.json (tracked)
│   ├── processed/       output tables
│   └── geography/       county boundaries, map layers and the neighbor table
├── notebooks/           exploratory analysis
├── docs/                methodology, data dictionary, Tableau walkthrough
└── web/                 interactive site (React, D3)
```

### Outputs

| File | Rows | Contents |
|---|---|---|
| `data/processed/workforce_county_year.csv` | 15,600 | One row per county, year and profession |
| `data/processed/county_change_summary.csv` | 1,200 | Change per county and profession over two periods |
| `data/processed/aggregate_trends.csv` | 468 | Pooled density for the state, metro and nonmetro counties |
| `data/processed/sheps_state_totals.csv` | 156 | Published statewide totals, for reconciliation |
| `data/processed/region_trends.csv` | 1,404 | Density for the nine AHEC regions, from published regional totals |
| `data/processed/workforce_profile.csv` | 17,160 | Share female, 65 or older and underrepresented minority, by county, region and state |
| `data/processed/spatial_summary.csv` | 156 | Moran's I of county density for each profession and year |
| `data/processed/spatial_clusters.csv` | 15,600 | Each county's local result: high cluster, low cluster, outlier or none |
| `data/geography/nc_counties.geojson` | 100 | County boundaries with rural-urban class, AHEC region, urban share and interstate length |
| `data/geography/nc_interstates.geojson` | 22 | Interstate routes inside the state |
| `data/geography/nc_urban_areas.geojson` | 20 | 2020 Census urban areas of at least 50,000 people |
| `data/geography/county_neighbors.csv` | 492 | Pairs of counties that share a border |

Every column is described in [docs/data_dictionary.md](docs/data_dictionary.md).

## Reproduce

Requires Python 3.12 or later.

```bash
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -e ".[dev,notebook]"

python -m src.pipeline           # download, clean, transform, export, validate
pytest                           # run the tests
```

The pipeline downloads each source once and reuses it. `python -m src.pipeline --refresh`
downloads everything again; the source data is revised from time to time, so a refreshed run can
differ from the committed outputs. `data/raw/manifest.json` records the retrieval time and
checksum of the files behind the committed data.

## Validation

The pipeline re-reads its exported files and runs 32 checks. It exits with an error if any fail.
All 32 pass on the committed data:

- **Coverage and keys:** 100 counties in every year and profession, valid five-digit FIPS codes,
  no duplicate county-year-profession rows, and county codes and names that match the boundary
  file.
- **Values:** no negative counts, no zero or missing populations, one population per county-year
  across professions, and density recalculated independently for every row.
- **Missing data:** counts are missing only where the source withholds an entire year.
- **Reconciliation with published figures:** all 15,400 reported county densities match the rate
  Sheps publishes, to rounding. County counts and populations sum exactly to the published
  statewide totals in all 154 published profession-years, and so do the nine regional totals.
  Counties grouped by their AHEC region sum exactly to each published regional total.
  The 55 nonmetro counties match the number Sheps reports.
- **Workforce profile:** every share is between 0 and 100, is missing only for a group of fewer
  than 5 providers or an unpublished year, and is given back by the headcount worked out from it.
- **Spatial statistics:** the neighbor table is symmetric and leaves no county alone, Moran's I
  is recalculated by a second route for every profession and year, and a county is labelled as
  part of a cluster only where its test is significant.

The 104 automated tests also plant an error for each check, such as a duplicated row or a negative
count, and confirm the check catches it. Results of the latest run are in
[data/processed/validation_report.csv](data/processed/validation_report.csv).

## Exploring the results

- **Notebook:** [notebooks/exploratory_analysis.ipynb](notebooks/exploratory_analysis.ipynb)
  covers distributions, trends, rural-urban gaps, outliers, missing data, the make-up of each
  profession and spatial clustering.
- **Tableau:** [docs/tableau_guide.md](docs/tableau_guide.md) is a step-by-step guide to building
  the dashboard, with the calculated fields and values to check them against.
- **Interactive site:** a single-page React and D3 app in `web/`. A county map, a growth chart
  (each line smoothed and indexed to the first year shown) and a trend chart share one sidebar: a
  year range, the profession, the measure (density, headcount and population, or the share of a
  profession that is female, 65 or older or from an underrepresented minority), and comparisons
  with metro and nonmetro counties, AHEC regions, single counties or all 100 at once. Interstates
  and urban areas can be drawn over the map. Seven findings, calculated from the data when the
  page loads, each set up the view that shows them. With all counties drawn, a right-click on a
  county's line hides it. The address bar always holds the current view, so a link to it can be
  copied and reopened. The layout adapts to a phone, and the controls and the county table work
  from the keyboard.

  ```bash
  cd web
  npm install
  npm run dev
  ```

![Interactive site showing a county map, growth and trend charts and a sidebar of comparisons](docs/images/web_app.png)

## Limitations

- Density measures supply, not access to care.
- Counts are headcounts at the primary practice location. Part-time work and practice in more
  than one county are not reflected.
- Physician data for 2020 and 2021 is unavailable, and the source does not say whether later
  years are fully comparable with earlier ones.
- About one-third of dentists are placed by mailing or home address, so dentist county figures
  are less precise.
- `Metro` is not the same as urban. Some small counties on the edge of a metropolitan area are
  classified metro.
- In the smallest counties, one provider arriving or leaving moves the rate sharply.

More detail is in [docs/methodology.md](docs/methodology.md).

## Attribution

Source: North Carolina Health Professions Data System, Program on Health Workforce Research and
Policy, Cecil G. Sheps Center for Health Services Research, University of North Carolina at
Chapel Hill.

This is an independent project. It is not affiliated with or endorsed by the Sheps Center or the
North Carolina health professional licensing boards. The workforce data remains the property of
the respective licensing boards; this repository publishes derived county tables only.
