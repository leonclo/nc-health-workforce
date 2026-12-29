# Methodology

## Sources

| Source | What it provides | Retrieved |
|---|---|---|
| [NC Health Professions Data System](https://nchealthworkforce.unc.edu/) (Sheps Center, UNC-Chapel Hill) | Provider counts and population by county, by AHEC region and for the state, 2000–2025 | 28 and 29 Dec 2026 |
| [USDA ERS Rural-Urban Continuum Codes, 2023](https://www.ers.usda.gov/data-products/rural-urban-continuum-codes) | Metro/nonmetro classification of each county | 28 Dec 2026 |
| [US Census Bureau cartographic boundary files, 2023](https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html) | County boundaries, FIPS codes and names | 28 Dec 2026 |
| [US Census Bureau TIGER/Line roads, 2023](https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html) | Interstate highways in North Carolina | 29 Dec 2026 |
| US Census Bureau 2020 urban areas: cartographic boundary file, and populations from the [TIGERweb](https://tigerweb.geo.census.gov/) map service | Urban areas of at least 50,000 people | 29 Dec 2026 |

Exact URLs, retrieval times and checksums are in `data/raw/manifest.json`.

The workforce data comes from the same public data service that powers the
[Download Data](https://nchealthworkforce.unc.edu/downloaddata/) page on the Sheps site. The
pipeline makes two requests per profession: one for counties and the state, one for regions.
Each county's AHEC region comes from the county map file behind the Sheps supply tool.

### Reuse of the Sheps data

The Sheps site publishes no licence. It states that "the data remain the property of their
respective licensing board" and asks for this citation:

> Source: North Carolina Health Professions Data System, Program on Health Workforce Research and
> Policy, Cecil G. Sheps Center for Health Services Research, University of North Carolina at
> Chapel Hill.

On that basis this repository does not redistribute the raw downloads. It publishes only derived
county tables, with the citation on every chart and page. This is an independent project. It is
not affiliated with or endorsed by the Sheps Center or the North Carolina health professional
licensing boards.

The USDA and Census files are US government works in the public domain.

## Scope

- **Geography:** all 100 North Carolina counties.
- **Years:** 2000–2025, annually.
- **Professions:** physicians, physician assistants, nurse practitioners, registered nurses,
  dentists and psychologists. These were chosen to span primary care, nursing, oral health and
  behavioral health while keeping the analysis small enough to check thoroughly. The source
  offers 22 professions; adding one is a single line in `src/config.py`.

## Definitions

**Provider count.** Per Sheps: "active, licensed health professionals practicing in North
Carolina as of October 31 of each data year. County counts are based on primary practice
location. Some providers may practice in additional locations not shown in primary practice
location counts." Counts are headcounts, not full-time equivalents.

Profession-specific notes from the source:

| Profession | Licensing board | Note |
|---|---|---|
| Physician | NC Medical Board | Excludes residents-in-training and federal employees. 2020 and 2021 are not published. |
| Physician Assistant | NC Medical Board | County is the primary practice location. |
| Nurse Practitioner | NC Board of Nursing | |
| Registered Nurse | NC Board of Nursing | In 2018 and 2019 the Board changed what it reports, adding detail on unemployment and work outside nursing. |
| Dentist | NC State Board of Dental Examiners | About one-third of dentists report no business address and are placed by mailing or home address. |
| Psychologist | NC Psychology Board | |

**Population.** The county population supplied with each Sheps record, which Sheps takes from the
NC Office of State Budget and Management (based on US Census data). Using the source's own
denominator means the densities here reproduce the published rates. An earlier plan to use Census
Bureau population estimates was dropped for that reason: a second population series would
introduce differences from the published rates that have nothing to do with the workforce.

**Provider density.** `provider_count / population × 10,000`.

**Rural and urban.** Counties with a 2023 USDA Rural-Urban Continuum Code of 1–3 are `Metro` and
4–9 are `Nonmetro`. USDA bases that split on the Office of Management and Budget's 2023
delineation of metropolitan areas. Sheps defines the rural/nonmetro layer in its own supply tool
from the 2023 delineation too, and reports 55 nonmetro counties. The pipeline checks that this
classification gives the same 55.

## Processing steps

1. **Acquire** (`src/acquire.py`). Download each source once into `data/raw/` and record its URL,
   retrieval time and checksum.
2. **Clean** (`src/clean.py`).
   - Read NC county boundaries, FIPS codes and names from the Census file.
   - Match Sheps county names to Census names on a normalized key (case, punctuation and the
     word "County" ignored) and attach FIPS codes. An unmatched county stops the pipeline.
   - Reshape to one row per county, year and profession.
   - Give every county-year its population (see "Missing, zero and suppressed values").
   - Read the AHEC region Sheps assigns to each county.
   - Keep the published shares of each profession that are female, 65 or older and from an
     underrepresented minority, for counties, regions and the state.
   - Read the interstates and the urban areas of at least 50,000 people, and clip them to the
     state.
3. **Transform** (`src/transform.py`).
   - Join the rural-urban class to each county. An unclassified county stops the pipeline.
   - Calculate density, year-over-year changes, and changes over 2000–2025 and 2015–2025.
   - Calculate pooled densities for the state and for metro and nonmetro counties.
   - Calculate density for the nine NC AHEC regions from the regional totals Sheps publishes.
     Sheps assigns counties to regions, so these totals are not built here from county rows.
   - Work out the headcount behind each published share (see "Workforce profile").
4. **Spatial statistics** (`src/spatial.py`). Find which counties border each other, test
   whether density clusters, and measure each county's urban share and interstate length (see
   "Spatial pattern").
5. **Export** (`src/pipeline.py`). Write the CSV files and the GeoJSON layers.
6. **Validate** (`src/validate.py`). Re-read the exported files and run 32 checks. A failed check
   stops the pipeline with a non-zero exit code.

Every join declares its expected cardinality (`validate="many_to_one"` or `"one_to_one"`), so an
unexpected duplicate key raises an error instead of silently multiplying rows.

## Missing, zero and suppressed values

These three cases are kept distinct.

- **Not published.** Sheps withholds physician counts for 2020 and 2021 because of "issues with
  the data which make longitudinal comparisons misleading". Those 200 rows keep an empty
  `provider_count` and `data_status = "Not published"`. Nothing is interpolated.
- **Zero.** A reported zero means no active licensee of that profession had a primary practice
  location in the county. It is stored as `0`.
- **Suppressed.** The source does not suppress small counts; counts of one are published. It does
  withhold the make-up of a group of fewer than 5 providers: see Workforce profile below.

Population is the one value filled in. Sheps leaves population blank on rows where the provider
count is not published, although the same county-year population appears on the other
professions' rows. The pipeline copies it from those rows. It first confirms that every profession
reports an identical population for each county-year, so this is a lookup of an observed value,
not an estimate.

## Workforce profile

Sheps publishes three shares with every count: the proportion of providers who are female, who are
65 or older, and who belong to an underrepresented minority (those who identify as Black or
African American, American Indian or Alaska Native, or Hispanic; providers who identify as Asian
are not included). The pipeline keeps them in `workforce_profile.csv` for counties, AHEC regions
and the state.

- **Denominators.** The API does not state what each share is a share of, so I tested it. The
  female share times the providers with sex on record gives a whole number of people in all
  13,499 rows that have a share, and the minority share does the same against providers with race
  on record. The share aged 65 or older gives whole numbers only against all providers. The
  derived headcounts in the file use those denominators, and a check confirms that each headcount
  gives back the published share.
- **Suppression.** No share is published for a group of 1 to 4 providers. Those rows, 2,427
  county-years, are marked `Suppressed` and their shares stay empty. They are not estimated, and
  counties are not pooled to get around the rule: there is no profile for metro and nonmetro
  counties, because a sum over counties would leave out the small ones.
- **Missing race.** Race is not on record for 26% of psychologists statewide in 2025, against
  0.4% to 4.4% for the other five professions. A minority share is of the providers with a
  record, so for psychologists it should be read with caution. Sex is missing for at most 1.2%.
- **Precision.** Shares are published to four decimals, so a derived headcount is exact below
  10,000 providers and within a few providers above that (the statewide rows for physicians,
  nurse practitioners and registered nurses).

These figures describe who holds an active license. They say nothing about why the make-up of a
profession changed.

## Spatial pattern

**Neighbors.** Two counties are neighbors when they share a border or a corner (queen
contiguity), found with GeoPandas in the NAD83 / North Carolina projection (EPSG:32119). The
boundary file is generalized, so borders within 100 metres of each other count as touching. That
gives 246 pairs; every county has at least two neighbors and the median county has five.
Counties in other states are not counted, so border counties have fewer neighbors.

**Moran's I.** For each profession and year, global Moran's I of county density is calculated
with row-standardized weights: each county is compared with the mean of its neighbors. A value
near 0 means neighboring counties are no more alike than chance, values towards 1 that similar
counties lie together, and values below 0 that neighbors differ. Significance comes from a
permutation test: the 100 densities are shuffled over the map 999 times, and the p-value is the
share of maps, the real one included, with an index at least as extreme. The random numbers are
seeded, so a rerun gives the same p-values. Density is used as it is, not transformed; the
result for 2025 is the same in direction on logged and ranked densities.

**Local clusters.** Local Moran's I asks the same of one county at a time, holding its value
fixed and shuffling the others around it 999 times. A county is labelled `High-high` or `Low-low`
when it and its neighbors are on the same side of the mean and the result has p ≤ 0.05. With 100
counties tested at once, about five would be flagged by chance alone, so single labels are weak
evidence and the statewide index is the firmer result.

**Result.** Psychologist density clusters: I = 0.17 in 2025 (p = 0.012), significant in 23 of 26
years, with a high cluster of Chatham, Durham, Orange and Wake counties and a low cluster of
Bertie, Chowan, Halifax, Northampton and Pasquotank. For the other five professions the index
stayed between −0.10 and 0.11 and was significant in 2 of 128 profession-years. For physicians
it was 0.01 in 2025 (p = 0.27).

**Urban areas and interstates.** The map layers are the Census Bureau's 2023 TIGER/Line
interstates and its urban areas of at least 50,000 people as defined after the 2020 Census. The
Sheps supply tool shows the 2010 urbanized areas; the 2020 definition dropped the name
"urbanized area" and changed the criteria, so the two sets of shapes differ. For each county the
pipeline records the share of its area inside one of these urban areas and the length of
interstate inside it. In 2025 the 44 counties with at least 1 km of interstate had a higher
median density than the other 56 in every profession (physicians 15.4 against 10.8 per 10,000;
registered nurses 84.5 against 63.0), and the rank correlation between density and urban share
ran from 0.26 for nurse practitioners to 0.52 for psychologists. Interstates, urban areas,
population and large hospitals are found in the same counties, and nothing here separates them.

## Aggregating correctly

A density for a group of counties is total providers divided by total population. It is not the
average of the county densities, which would give Tyrrell County (3,500 residents) the same
weight as Mecklenburg (1.2 million).

Population repeats on every profession's row, so summing the `population` column across
professions counts each resident six times. `transform.aggregate_density` counts each county-year
once. For 2025, all six professions combined come to 188,806 providers and 11,107,246 residents,
or 170.0 per 10,000. Summing the population column naively would give 28.3.

A group total is left empty unless every county in the group reported, so the statewide physician
figure for 2020 is blank instead of zero or a partial sum.

## Change over time

- Year-over-year change compares each row with the same county and profession in the previous
  calendar year. It is never calculated across a gap, so physician rows for 2022 have no
  year-over-year values.
- Period change compares the first and last year of 2000–2025 and 2015–2025. Neither endpoint
  falls in the physician gap.
- Percentage growth is left empty where the starting count is zero, because growth from zero is
  undefined.
- `growth_gap_pct_pts` is workforce growth minus population growth. A negative gap and a fall
  in density are the same event: population grew faster than the workforce.

## Things that affect comparisons over time

- **Physician gap, 2020–2021.** Sheps describes the withheld years as having issues that make
  longitudinal comparisons misleading. It does not say whether figures from 2022 onward are fully
  comparable with 2019 and earlier, so changes that span the gap should be read with that in mind.
- **Registered nurse reporting change, 2018–2019.** The Board of Nursing changed what it reports
  in those years. A visible bump in the nurse series around 2018 may partly reflect that.
- **Fixed rural-urban classification.** The 2023 classification is applied to every year. A county
  that was nonmetro in 2000 and metro in 2023 is `Metro` throughout. This keeps each group's
  membership constant, so group trends are not moved by counties switching groups, but the groups
  do not describe how counties were classified at the time.
- **Population estimates are revised.** State population estimates are updated after each census.
  The values here are those served by Sheps on the retrieval date.
- **Address rules.** Dentists without a business address are placed by mailing or home address,
  so dentist county counts are less precise than those of professions placed by practice location.

## Limitations

- Density is a measure of supply, not of access. It does not reflect insurance, appointment
  availability, travel time, hours worked, or patients crossing county lines.
- Counts are headcounts at the primary practice location. A provider working part-time, or in
  several counties, counts once in one county.
- `Metro` is not the same as urban. Small counties on the edge of a metropolitan area, such as
  Gates and Camden, are classified metro.
- In small counties one provider moves the rate substantially. Year-to-year rate changes there
  are better read alongside the counts.
- The analysis is descriptive. It does not test why density differs or changes.
- The spatial statistics treat North Carolina as an island: providers and residents just across
  the state line are not counted, which matters most for the counties around Charlotte.
- The workforce profile is missing for any county with fewer than 5 providers in a profession, so
  for the smaller professions it describes the larger counties only.
