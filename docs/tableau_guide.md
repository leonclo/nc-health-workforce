# Tableau Public walkthrough

This guide builds a one-page dashboard from the processed data: a county map, a trend chart, a
rural-urban comparison, a ranked county list and four headline numbers, all driven by profession
and year filters.

It assumes you have never used Tableau. Menu names are from Tableau Desktop Public Edition; if a
label differs slightly in your version, look for the nearest match.

**Contents**

1. [Import the data](#1-import-the-data)
2. [Set data types and geographic roles](#2-set-data-types-and-geographic-roles)
3. [Create the calculated fields](#3-create-the-calculated-fields)
4. [Check your numbers](#4-check-your-numbers)
5. [County map](#5-county-map)
6. [Trend line chart](#6-trend-line-chart)
7. [Rural versus urban comparison](#7-rural-versus-urban-comparison)
8. [Ranked county bar chart](#8-ranked-county-bar-chart)
9. [KPI indicators](#9-kpi-indicators)
10. [Filters](#10-filters)
11. [Assemble the dashboard](#11-assemble-the-dashboard)
12. [Interactions and tooltips](#12-interactions-and-tooltips)
13. [Publish to Tableau Public](#13-publish-to-tableau-public)
14. [Optional: population versus workforce growth](#14-optional-population-versus-workforce-growth)

A few terms used throughout:

- **Data pane**: the list of fields on the left of a worksheet.
- **Shelf**: a drop target at the top of a worksheet, such as **Columns**, **Rows** and
  **Filters**.
- **Marks card**: the box left of the chart with **Color**, **Size**, **Label**, **Detail** and
  **Tooltip** buttons.
- **Pill**: a field once it has been dropped on a shelf. Blue pills are discrete, green pills are
  continuous.

## 1. Import the data

1. Open Tableau. On the start page, under **Connect > To a File**, choose **Text file**.
2. Select `data/processed/workforce_county_year.csv`.
3. Tableau opens the **Data Source** page with a preview of the rows. The table name
   `workforce_county_year.csv` should already be on the canvas. You should see 16 columns.

This one file is all the dashboard needs. Tableau saves a copy of the data inside the workbook
when you publish, so you do not need to keep the connection live.

## 2. Set data types and geographic roles

Tableau guesses each column's type. Three guesses need correcting. On the Data Source page, each
column in the preview has a small icon above its name (`#` for number, `Abc` for text, a globe
for geography). Click the icon to change it.

| Field | Set to | Why |
|---|---|---|
| `County Fips` | **String** | It is an identifier, not a quantity. |
| `County Name` | **Geographic Role > County** | Lets Tableau draw county shapes. |
| `State` | **Geographic Role > State/Province** | Tells Tableau which state the county names belong to. |

Tableau shows field names with spaces and capitals (`county_fips` becomes `County Fips`). This
guide uses the names as Tableau shows them.

Now click **Sheet 1** at the bottom to open a worksheet, and make two more changes in the Data
pane:

1. Drag `Year` from the lower part of the Data pane (measures) to the upper part (dimensions), or
   right-click it and choose **Convert to Dimension**. Year is a label to group by, not a number
   to add up.
2. Do the same for `Rucc 2023`.

`Provider Count` and `Population` should remain measures.

**Why not use the GeoJSON?** Tableau has North Carolina's county shapes built in, so the map
needs no extra file. `data/geography/nc_counties.geojson` is there if you want to use the exact
boundaries from this project: add it with **Connect > Spatial file**, relate it to the CSV on
`County Fips`, and use its `Geometry` field in place of `County Name` in section 5.

## 3. Create the calculated fields

The file has one row per county, year and profession, and each row repeats that county's
population. Two things follow:

- A rate for several counties must be total providers divided by total population. Averaging the
  `Providers Per 10k` column is wrong, because it gives a county of 3,500 people the same weight
  as one of 1.2 million.
- If more than one profession is selected, adding up `Population` counts every resident once per
  profession.

The calculated fields below handle both. To create one, choose **Analysis > Create Calculated
Field**, type the name in the top box and the formula in the main box, check that the status line
reads "The calculation is valid", and click **OK**. Typing `[` offers a list of field names to
pick from.

**County-Year Population** counts each county's population once per year, however many
professions are selected.

```
{ FIXED [County Fips], [Year] : MIN([Population]) }
```

**Missing Counts** counts rows with no published provider count (physicians in 2020 and 2021).

```
SUM(IIF(ISNULL([Provider Count]), 1, 0))
```

**Providers** is the provider total. It is blank if any count in the selection is unpublished, so
a partial total is never shown as a complete one.

```
IF [Missing Counts] = 0 THEN SUM([Provider Count]) END
```

**Density per 10k** is the measure used in almost every chart.

```
IF [Missing Counts] = 0
THEN SUM([Provider Count]) / SUM([County-Year Population]) * 10000
END
```

**Counties With None** counts counties with a reported count of zero.

```
COUNTD(IF [Provider Count] = 0 THEN [County Fips] END)
```

**Metro Population** and **Nonmetro Population** are the denominators for the rural-urban ratio.

```
{ FIXED [County Fips], [Year] : MIN(IF [Rural Urban] = "Metro" THEN [Population] END) }
```

```
{ FIXED [County Fips], [Year] : MIN(IF [Rural Urban] = "Nonmetro" THEN [Population] END) }
```

**Metro to Nonmetro Ratio** is metro density divided by nonmetro density.

```
IF [Missing Counts] = 0 THEN
    (SUM(IF [Rural Urban] = "Metro" THEN [Provider Count] END) / SUM([Metro Population]))
    /
    (SUM(IF [Rural Urban] = "Nonmetro" THEN [Provider Count] END) / SUM([Nonmetro Population]))
END
```

Set number formats once so every chart inherits them. In the Data pane, right-click a field and
choose **Default Properties > Number Format**:

| Field | Format |
|---|---|
| `Density per 10k` | Number (Custom), 1 decimal place |
| `Providers` | Number (Custom), 0 decimal places, thousands separator on |
| `Metro to Nonmetro Ratio` | Number (Custom), 2 decimal places |

### What the density means for different selections

| Selection | What `Density per 10k` shows |
|---|---|
| One profession, one year, one county | That county's density. |
| One profession, one year, several counties | The pooled density of those counties together. |
| Several professions, one year | Combined providers of those professions per 10,000 residents. |
| Several years at once | A pooled rate across those years. This is rarely what you want, so every chart below either filters to one year or puts `Year` on an axis. |
| Any selection that includes physicians in 2020 or 2021 | Blank. |

## 4. Check your numbers

Before building charts, confirm the calculated fields reproduce the pipeline's figures.

1. On a blank worksheet, drag `Year` to **Filters**, select only **2025**, and click **OK**.
2. Drag `Profession` to **Rows**.
3. Double-click `Providers`, then `Density per 10k`, then `Counties With None`, then
   `Metro to Nonmetro Ratio`. Tableau builds a text table.
4. To see more decimals than the default, right-click a number and choose **Format**.

You should see these values for 2025:

| Profession | Providers | Density per 10k | Counties With None | Metro to Nonmetro Ratio |
|---|---|---|---|---|
| Dentist | 6,467 | 5.82 | 5 | 2.00 |
| Nurse Practitioner | 14,880 | 13.40 | 0 | 1.39 |
| Physician | 29,778 | 26.81 | 2 | 2.11 |
| Physician Assistant | 9,978 | 8.98 | 0 | 1.85 |
| Psychologist | 2,507 | 2.26 | 29 | 3.22 |
| Registered Nurse | 125,196 | 112.72 | 0 | 1.47 |

Three more checks:

- Remove `Profession` from Rows so all six professions are combined. `Providers` should be
  **188,806** and `Density per 10k` should be **169.98**. If you see **28.33**, population is
  being counted six times: recheck the `County-Year Population` formula.
- Put `Profession` back on Rows, drag `Rural Urban` to **Columns**, and look at Physician: Metro
  should be **29.98** and Nonmetro **14.23**.
- Change the year filter to **2020**. The Physician row should be blank for every measure.

If these match, every chart built from these fields is aggregating correctly. The same statewide
and metro/nonmetro figures are in `data/processed/aggregate_trends.csv` if you want to check
other years.

Rename the sheet tab to `Check` (double-click the tab). You can hide it later.

## 5. County map

1. Create a new worksheet (the first icon to the right of the sheet tabs) and name it `Map`.
2. Double-click `County Name` in the Data pane. Tableau draws a map with one dot per county.
3. Drag `State` to **Detail** on the Marks card.
4. On the Marks card, change the dropdown from **Automatic** to **Map**. The dots become filled
   county shapes.
5. Drag `Density per 10k` to **Color**.
6. Drag `Profession` to **Filters**, select **Physician**, and click **OK**.
7. Drag `Year` to **Filters**, select **2025**, and click **OK**.

If a grey note such as "100 unknown" appears at the lower right, Tableau has not matched the
county names. Click it, choose **Edit Locations**, set **Country/Region** to **United States**
and **State/Province** to **From field: State**.

Format the colors: click **Color > Edit Colors**, choose the **Blue** palette, tick **Stepped
Color** and set **5 steps**. A single hue from light to dark reads as "more", which is what
density is. Because a few counties are far above the rest (Orange is 150 for physicians), most
of the state will sit in the lightest steps. To spread the colors, click **Advanced** in the same
dialog, tick **End** and enter a cap such as `40`; counties above the cap take the darkest color.
If you cap the scale, say so in the map title.

To reduce clutter, choose **Map > Background Layers** and untick everything except **Base** and
**Coastline**, or set **Washout** to 100% for a plain background.

Set the title: double-click the title and enter

```
<Profession> per 10,000 residents by county, <Year>
```

Use **Insert** in the title editor to add the `Profession` and `Year` fields so the title follows
the filters.

## 6. Trend line chart

1. Create a worksheet named `Trend`.
2. Drag `Year` to **Columns**. Right-click the pill and choose **Continuous**, so years form an
   axis instead of separate headers.
3. Drag `Density per 10k` to **Rows**.
4. Drag `Rural Urban` to **Color**.
5. Drag `Profession` to **Filters** and select **Physician**.

Do not add a `Year` filter to this sheet: it shows all years.

Make the unpublished physician years appear as a gap instead of a line drawn through zero or
straight across:

1. Right-click the `Density per 10k` pill on Rows and choose **Format**.
2. In the Format pane, open the **Pane** tab.
3. Under **Special Values**, set **Marks** to **Hide (Break Lines)**.
4. If a small "nulls" indicator shows at the lower right of the chart, right-click it and choose
   **Hide Indicator**.

Set consistent colors: click **Color > Edit Colors**, select **Metro**, click the color swatch and
enter `#00b894`; select **Nonmetro** and enter `#f47230`. Use these two colors for metro and
nonmetro in every sheet so the dashboard needs only one legend.

Right-click the vertical axis, choose **Edit Axis**, and confirm **Include zero** is ticked. Set
the axis title to `Providers per 10,000 residents`.

## 7. Rural versus urban comparison

This chart shows every county as a dot, grouped into metro and nonmetro, so the reader sees both
the gap between the groups and the overlap between them.

1. Create a worksheet named `Rural vs Urban`.
2. Drag `Rural Urban` to **Columns**.
3. Drag `Density per 10k` to **Rows**.
4. Drag `County Name` to **Detail**. The single bar splits into one mark per county.
5. On the Marks card, change the mark type to **Circle**.
6. Drag `Rural Urban` to **Color**. It picks up the colors set in section 6.
7. Click **Color** and set **Opacity** to about 70%, so overlapping dots stay visible.
8. Add `Profession` (Physician) and `Year` (2025) to **Filters**.
9. Open the **Analytics** tab next to the Data pane. Drag **Median with Quartiles**, or
   **Reference Line**, onto the chart and drop it on **Cell**. For a reference line, set **Value**
   to `Density per 10k` and **Median**, and **Label** to **Value**.

The reference line is the median county in each group. It is not the group's pooled density: the
pooled figures are the ones in the trend chart and the KPI row. Label the line "Median county" in
the chart title or a caption so the two are not confused.

## 8. Ranked county bar chart

1. Create a worksheet named `Ranking`.
2. Drag `County Name` to **Rows**.
3. Drag `Density per 10k` to **Columns**.
4. Click the **Sort descending** button in the toolbar, or hover over the axis title and click
   the sort icon that appears.
5. Drag `Rural Urban` to **Color**.
6. Add `Profession` (Physician) and `Year` (2025) to **Filters**.
7. Click **Label** on the Marks card and tick **Show mark labels**.

The chart lists all 100 counties and scrolls inside the dashboard. Showing all of them, instead
of a top 10, keeps the lowest-density counties visible and avoids a filter-ordering trap: Tableau
computes "Top N" filters before ordinary filters, so a top-10 list would ignore the profession and
year selections unless those filters were added to context.

## 9. KPI indicators

Each headline number is its own small worksheet.

1. Create a worksheet named `KPI Providers`.
2. Drag `Providers` to **Text** on the Marks card.
3. Click **Text**, then the **...** button, and edit the text so the number is large with a small
   label under it:

   ```
   <AGG(Providers)>
   providers
   ```

   Select the first line and set it to about 28 pt bold; set the second line to 10 pt grey.
4. Add `Profession` (Physician) and `Year` (2025) to **Filters**.
5. In the toolbar, change **Standard** to **Entire View**.
6. Right-click the title and choose **Hide Title**.

Repeat for three more sheets. The quickest way is to right-click the `KPI Providers` tab, choose
**Duplicate**, and replace the field on **Text**.

| Sheet name | Field on Text | Label |
|---|---|---|
| `KPI Density` | `Density per 10k` | `per 10,000 residents` |
| `KPI None` | `Counties With None` | `counties with none` |
| `KPI Ratio` | `Metro to Nonmetro Ratio` | `metro ÷ nonmetro density` |

These update with every filter, which is what makes them dynamic. `KPI Ratio` is blank when the
selection contains only metro or only nonmetro counties, which is correct: there is nothing to
compare.

## 10. Filters

Each sheet already has its own `Profession` filter, and most have a `Year` filter. Make them
shared so one control drives the whole dashboard.

**Profession** applies to every sheet:

1. On the `Map` sheet, right-click the `Profession` pill on **Filters** and choose **Show
   Filter**. A filter card appears on the right.
2. Click the small arrow on the card and choose **Single Value (List)**. A single profession at
   a time keeps the map's color scale and the "counties with none" count meaningful.
3. Click the arrow again and choose **Customize**, then untick **Show "All" Value**.
4. Right-click the `Profession` pill again and choose **Apply to Worksheets > All Using This
   Data Source**.

**Year** applies to every sheet except the trend chart:

1. On the `Map` sheet, right-click the `Year` pill on **Filters** and choose **Show Filter**.
2. On the card, choose **Single Value (Slider)** and untick **Show "All" Value** as above.
3. Right-click the `Year` pill and choose **Apply to Worksheets > Selected Worksheets**. Tick
   every sheet except `Trend` and `Check`.

**County** is added on the dashboard in section 12, by clicking the map. If you also want a
county dropdown, drag `County Name` to **Filters** on the `Trend` sheet, select all, choose
**Show Filter**, and set the card to **Multiple Values (Dropdown)**.

## 11. Assemble the dashboard

1. Click the **New Dashboard** icon (second icon to the right of the sheet tabs).
2. In the left pane under **Size**, choose **Fixed size** and **Custom**, 1200 × 900. A fixed
   size looks the same for everyone who opens the published version.
3. Drag the sheets from the left pane onto the canvas in this arrangement:

   ```
   +-------------------------------------------------------------+
   | Title                                 [Profession] [Year]   |
   +--------------+--------------+--------------+----------------+
   | KPI Providers| KPI Density  | KPI None     | KPI Ratio      |
   +--------------+--------------+--------------+----------------+
   |                                   |                         |
   | Map                               | Ranking                 |
   |                                   |                         |
   +-----------------------------------+-------------------------+
   | Trend                             | Rural vs Urban          |
   +-----------------------------------+-------------------------+
   | Source line and independence note                           |
   +-------------------------------------------------------------+
   ```

   A grey highlight shows where a sheet will land as you drag. Drag a **Horizontal** container
   from **Objects** first and drop the four KPI sheets into it to keep them in one row.
4. Tick **Show dashboard title** at the lower left and enter a title, for example
   `Health workforce supply in North Carolina counties, 2000–2025`.
5. Tableau adds the filter cards and color legends at the right. Drag the `Profession` and `Year`
   cards to the top row. Keep one `Rural Urban` color legend and remove the duplicates (click a
   legend, then the **x**).
6. Drag a **Text** object to the bottom and paste both sentences:

   ```
   Source: North Carolina Health Professions Data System, Program on Health Workforce Research
   and Policy, Cecil G. Sheps Center for Health Services Research, University of North Carolina
   at Chapel Hill. County classification: USDA Rural-Urban Continuum Codes, 2023.

   This is an independent project. It is not affiliated with or endorsed by the Sheps Center or
   the North Carolina health professional licensing boards. Provider density describes supply,
   not access to care.
   ```

## 12. Interactions and tooltips

### Click a county to filter the other charts

1. On the dashboard, click the `Map` sheet to select it.
2. Click the funnel icon (**Use as Filter**) on the sheet's border.
3. Choose **Dashboard > Actions**. Select the filter action Tableau just created and click
   **Edit**.
4. Under **Target Sheets**, tick `Trend`, `KPI Providers`, `KPI Density` and `KPI None`. Untick
   `Ranking`, `Rural vs Urban` and `KPI Ratio`, which need all counties to make sense.
5. Under **Clearing the selection will**, choose **Show all values**.
6. Click **OK**.

Clicking a county now shows that county's trend and headline numbers. Clicking empty space on the
map returns to the statewide view. Hold Ctrl to select several counties; the KPIs then show the
pooled figures for the group.

### Highlight metro or nonmetro across charts

1. Choose **Dashboard > Actions > Add Action > Highlight**.
2. Set **Run action on** to **Hover**, leave all sheets ticked as source and target, and under
   **Target Highlighting** choose **Selected Fields** and tick `Rural Urban`.

Hovering over a metro county in one chart now emphasizes metro counties in the others.

### Tooltips

A tooltip can only show fields that are on the sheet. On the `Map` sheet, drag `Rural Urban`,
`Providers` and `County-Year Population` to **Tooltip** on the Marks card. Then click **Tooltip**
and replace the text with:

```
<County Name> County (<Rural Urban>)
<Profession>, <Year>

<AGG(Density per 10k)> per 10,000 residents
<AGG(Providers)> providers · <SUM(County-Year Population)> residents
```

Use the **Insert** menu in the tooltip editor to add each field so the names match exactly.
Reuse the same layout on `Ranking` and `Rural vs Urban`. On `Trend`, the first line should be
`<Rural Urban> counties, <Year>`.

Untick **Include command buttons** in the tooltip editor for a cleaner tooltip.

## 13. Publish to Tableau Public

Everything you publish to Tableau Public, including the underlying data, is visible to anyone.
This dashboard contains only the derived county tables described in `docs/methodology.md`.

1. Create a free account at [public.tableau.com](https://public.tableau.com) if you do not have
   one.
2. Hide the working sheets: on the dashboard tab, right-click it and choose **Hide All Sheets**.
   This also hides `Check`.
3. Choose **Server > Tableau Public > Save to Tableau Public**. In some versions the same command
   is **File > Save to Tableau Public As**.
4. Sign in, name the workbook (for example `NC Health Workforce`), and click **Save**. Tableau
   packages the data into the workbook and uploads it. Your browser then opens the published
   page.
5. On the published page, click the edit (pencil) icon to add a description. Include the Sheps
   source line and a link to the GitHub repository.
6. Copy the page URL and take a screenshot of the dashboard.
7. Add both to the placeholders in the repository's `README.md`.

To update the dashboard after re-running the pipeline, open the workbook, choose **Data >
workforce_county_year > Refresh**, and save to Tableau Public again under the same name.

## 14. Optional: population versus workforce growth

`data/processed/county_change_summary.csv` holds each county's change over 2000–2025 and
2015–2025. It answers "where has population growth outpaced workforce growth?" directly.

1. Choose **Data > New Data Source > Text file** and select `county_change_summary.csv`.
2. Create a worksheet named `Growth`. Make sure `county_change_summary` is selected at the top of
   the Data pane.
3. Drag `Population Growth Pct` to **Columns** and `Workforce Growth Pct` to **Rows**.
4. Drag `County Name` to **Detail** and `Rural Urban` to **Color**.
5. Add `Profession` and `Period` to **Filters** and show both as **Single Value (List)**. With
   one profession and one period selected, each mark is a single county.

Counties below the diagonal (workforce growth lower than population growth) are those where
density fell. To rank them instead, put `County Name` on Rows and `Growth Gap Pct Pts` on Columns
and sort ascending.

This sheet uses a second data source, so the dashboard's `Profession` filter does not control it.
Keep its own `Profession` and `Period` filter cards next to it.
