# NC Health Workforce Analysis

[![tests](https://github.com/leonclo/nc-health-workforce/actions/workflows/tests.yml/badge.svg)](https://github.com/leonclo/nc-health-workforce/actions/workflows/tests.yml)

A reproducible Python pipeline that tracks the supply of six health professions across North
Carolina's 100 counties from 2000 to 2025. It produces validated county tables for a Tableau
Public dashboard and an interactive site.

<table>
  <tr>
    <td width="33%" valign="top"><a href="https://public.tableau.com/app/profile/leon.copeland/viz/tableau_17985774101940/HealthworkforcesupplyinNorthCarolinacounties20002025"><img src="docs/images/tableau_dashboard.png" alt="Tableau dashboard with headline figures, a county map, a county ranking, trend lines and a metro and nonmetro comparison"></a></td>
    <td width="33%" valign="top"><a href="https://workforce.leoncopeland.com"><img src="docs/images/web_app.png" alt="Interactive site showing a county map, growth and trend charts and a sidebar of comparisons"></a></td>
    <td width="33%" valign="top"><a href="notebooks/exploratory_analysis.ipynb"><img src="docs/images/trends_metro_nonmetro.png" alt="Providers per 10,000 residents in metro and nonmetro counties, by profession, 2000 to 2025"></a></td>
  </tr>
  <tr>
    <td align="center"><a href="https://public.tableau.com/app/profile/leon.copeland/viz/tableau_17985774101940/HealthworkforcesupplyinNorthCarolinacounties20002025">Tableau dashboard</a></td>
    <td align="center"><a href="https://workforce.leoncopeland.com">Interactive site</a></td>
    <td align="center"><a href="notebooks/exploratory_analysis.ipynb">Notebook</a></td>
  </tr>
</table>

North Carolina's population has grown fast in its metro areas while many rural counties have
shrunk. This project asks how the supply of providers has kept pace, county by county. It
measures supply only: providers per resident says nothing about insurance, appointment
availability or travel time, and many patients cross county lines for care.

## Key findings

Figures are providers per 10,000 residents unless stated, from data retrieved 28–29 December
2026.

1. **Density varies enormously between counties.** In 2025 physician density ranged from zero
   (Gates and Tyrrell) to 150 (Orange). The median county had 12.3, less than half the statewide
   26.8.
2. **Statewide density rose for every profession** between 2000 and 2025: physicians from 19.7 to
   26.8, registered nurses from 89.6 to 112.7, nurse practitioners from 2.0 to 13.4.
3. **The gap between metro and nonmetro counties widened for five of six professions.** Metro
   physician density was 1.7 times the nonmetro figure in 2000 and 2.1 times in 2025. Nurse
   practitioners are the exception, at 1.4 times in both years.
4. **In 44 counties, population outgrew the physician workforce between 2015 and 2025.** Of
   those, 27 are nonmetro. In 35 the number of physicians fell; in 7 it rose but population rose
   faster.
5. **The make-up of each profession has shifted.** The share of physicians who are female rose
   from 21.9% in 2000 to 39.8% in 2025. The share aged 65 or older rose in all six professions,
   for physicians from 7.1% to 13.5%.
6. **Only psychologist density clusters geographically.** Moran's I was 0.17 for psychologists in
   2025 (p = 0.012) and significant in 23 of 26 years. For physicians it was 0.01 (p = 0.27):
   counties with many physicians per resident are not, as a rule, next to each other.

These are descriptive results. They do not show why density differs or changed.

## Data and methods

| Source | Used for |
|---|---|
| [NC Health Professions Data System](https://nchealthworkforce.unc.edu/), Sheps Center, UNC-Chapel Hill | Provider counts, workforce profile and population by county, AHEC region and year |
| [USDA ERS Rural-Urban Continuum Codes, 2023](https://www.ers.usda.gov/data-products/rural-urban-continuum-codes) | Metro and nonmetro classification |
| [US Census Bureau](https://www.census.gov/geographies/mapping-files.html) | County boundaries and FIPS codes, interstates, urban areas |

- **Counts** are active, licensed professionals as of October 31 each year, placed in the county
  of their primary practice location.
- **Density** is providers divided by population, times 10,000. Figures for the state and for
  metro and nonmetro counties pool providers and population; they are not averages of county
  rates.
- **Metro and nonmetro** follow the 2023 USDA codes (45 and 55 counties), applied to every year.
- **Missing values are never filled in.** Physician counts for 2020 and 2021 are not published
  and stay blank, a zero is a reported zero, and the shares withheld for counties with fewer than
  5 providers stay blank.
- **Spatial pattern** is measured with Moran's I on neighboring counties, tested with 999 seeded
  permutations.

Details are in [docs/methodology.md](docs/methodology.md). Every output file and column is
described in [docs/data_dictionary.md](docs/data_dictionary.md).

## Pipeline

```mermaid
flowchart LR
    A[acquire.py<br>download sources] --> B[clean.py<br>FIPS codes, tidy tables]
    B --> C[transform.py<br>density, change, aggregates]
    C --> S[spatial.py<br>neighbors, Moran's I]
    S --> D[pipeline.py<br>export CSV and GeoJSON]
    D --> E[validate.py<br>32 data checks]
```

| Folder | Contents |
|---|---|
| `src/`, `tests/` | The pipeline and its tests |
| `data/processed/`, `data/geography/` | Output tables, county boundaries and map layers |
| `data/raw/` | Downloads (not tracked) and `manifest.json`, which records each file's URL, retrieval time and checksum |
| `notebooks/` | Exploratory analysis |
| `web/` | Interactive site (React, D3) |

## Reproduce

Requires Python 3.12 or later.

```bash
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -e ".[dev,notebook]"

python -m src.pipeline           # download, clean, transform, export, validate
pytest                           # run the tests
```

Sources are downloaded once and reused. `python -m src.pipeline --refresh` downloads them again;
the source data is revised from time to time, so a refreshed run can differ from the committed
outputs.

## Validation

The pipeline re-reads its exported files and runs 32 checks, and exits with an error if any
fail. All 32 pass on the committed data
([validation_report.csv](data/processed/validation_report.csv)). Among them:

- All 15,400 reported county densities match the rate Sheps publishes, to rounding.
- County counts and populations sum exactly to the published statewide and regional totals in
  every published year.
- Every county, year and profession appears exactly once, with a valid FIPS code that matches the
  boundary file.
- Moran's I is recalculated by a second route for every profession and year.

The 104 automated tests also plant an error for each check, such as a duplicated row, and confirm
the check catches it.

## Exploring the results

### Tableau dashboard

The [dashboard on Tableau Public](https://public.tableau.com/app/profile/leon.copeland/viz/tableau_17985774101940/HealthworkforcesupplyinNorthCarolinacounties20002025) has headline figures, a county map, a county ranking,
the metro and nonmetro trend and the spread of counties in each group. Clicking a county filters
the figures and the trend.

[![Tableau dashboard with headline figures, a county map, a county ranking, trend lines and a metro and nonmetro comparison](docs/images/tableau_dashboard.png)](https://public.tableau.com/app/profile/leon.copeland/viz/tableau_17985774101940/HealthworkforcesupplyinNorthCarolinacounties20002025)

### Interactive site

[workforce.leoncopeland.com](https://workforce.leoncopeland.com) is a React and D3 app, built from
`web/`. A county map, a growth chart and a trend chart share one sidebar: year range, profession,
measure, and comparisons between counties, AHEC regions, and metro and nonmetro counties. Seven
findings each set up the view that shows them, and the address bar always holds a link to the
current view.

To run it locally:

```bash
cd web
npm install
npm run dev
```

[![Interactive site showing a county map, growth and trend charts and a sidebar of comparisons](docs/images/web_app.png)](https://workforce.leoncopeland.com)

### Notebook

[notebooks/exploratory_analysis.ipynb](notebooks/exploratory_analysis.ipynb) covers
distributions, trends, rural-urban gaps, outliers, the make-up of each profession and spatial
clustering.

![Providers per 10,000 residents in metro and nonmetro counties, by profession, 2000 to 2025](docs/images/trends_metro_nonmetro.png)

## Limitations

- Density measures supply, not access to care.
- Counts are headcounts at the primary practice location. Part-time work and practice in more
  than one county are not reflected.
- Physician data for 2020 and 2021 is unavailable, and the source does not say whether later
  years are fully comparable with earlier ones.
- About one-third of dentists are placed by mailing or home address, so dentist county figures
  are less precise.
- `Metro` is not the same as urban, and in the smallest counties one provider arriving or
  leaving moves the rate sharply.

## Attribution

Source: North Carolina Health Professions Data System, Program on Health Workforce Research and
Policy, Cecil G. Sheps Center for Health Services Research, University of North Carolina at
Chapel Hill.

This is an independent project. It is not affiliated with or endorsed by the Sheps Center or the
North Carolina health professional licensing boards. The workforce data remains the property of
the respective licensing boards; this repository publishes derived county tables only.
