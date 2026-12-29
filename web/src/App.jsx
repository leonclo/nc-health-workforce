import { scaleQuantile } from "d3";
import { useEffect, useMemo, useState } from "react";

import ComparePanel from "./components/ComparePanel.jsx";
import CopyLink from "./components/CopyLink.jsx";
import CountyMap from "./components/CountyMap.jsx";
import CountyTable from "./components/CountyTable.jsx";
import Findings from "./components/Findings.jsx";
import MapLayerPicker from "./components/MapLayerPicker.jsx";
import MeasurePicker from "./components/MeasurePicker.jsx";
import ProfessionPicker from "./components/ProfessionPicker.jsx";
import SectionLink from "./components/SectionLink.jsx";
import SmoothedTrend from "./components/SmoothedTrend.jsx";
import TrendChart from "./components/TrendChart.jsx";
import YearRange from "./components/YearRange.jsx";
import {
  ALL,
  chartLines,
  countyKey,
  countySpread,
  drawsOneArea,
  fitPicks,
  forOneArea,
  pickedFips,
  pickDisabled,
  pickedOutlines,
  toggleOnlyPick,
  togglePick,
} from "./comparisons.js";
import { loadData } from "./data.js";
import { FINDINGS } from "./findings.js";
import { formatCount, formatDensity } from "./format.js";
import { queryToView, viewToQuery } from "./link.js";
import {
  DEFAULT_MEASURE,
  DENSITY,
  formatPercent,
  SHARES,
  shareOf,
  shareValue,
} from "./measures.js";

// One hue, light to dark: darker means more providers per resident, or a larger share.
const DENSITY_COLORS = ["#cce3fd", "#84b9f3", "#338ced", "#1b64be", "#0e3d7e"];

export default function App() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    loadData()
      .then(setData)
      .catch(() => setFailed(true));
  }, []);

  if (failed) return <p className="status">The data could not be loaded.</p>;
  if (!data) return <p className="status">Loading…</p>;
  return <Dashboard data={data} />;
}

function Dashboard({ data }) {
  // Each finding's text and selections, worked out once from the data.
  const findingViews = useMemo(
    () => new Map(FINDINGS.map((finding) => [finding.id, finding.build(data)])),
    [data],
  );
  // The view a finding sets up, in the terms of the state below.
  const findingSetup = (id) => {
    const view = findingViews.get(id);
    return {
      profession: FINDINGS.find((finding) => finding.id === id).profession,
      compared: view.compared ?? [],
      measure: view.measure ?? DEFAULT_MEASURE,
      startYear: view.startYear ?? data.years[0],
      year: data.years.at(-1),
      picks: view.picks.reduce(togglePick, []),
      hidden: [],
    };
  };
  // The page opens on the view its address describes: the default one, unless it is a shared link.
  const [opening] = useState(() => {
    const view = queryToView(window.location.search, data);
    return view.findingId ? { ...view, ...findingSetup(view.findingId) } : view;
  });

  // The profession on the map, tiles and table. Others can be drawn beside it on the charts.
  const [profession, setProfession] = useState(opening.profession);
  const [compared, setCompared] = useState(opening.compared);
  // What the map shades and the charts draw: density, its split into headcount and population,
  // or a share of the workforce. See measures.js.
  const [measure, setMeasure] = useState(opening.measure);
  const headcount = measure === "headcount";
  const share = shareOf(measure);
  // How the map, the trend chart and the table read and word the measure.
  const value = useMemo(() => (share ? shareValue(share) : DENSITY), [share]);
  // The charts run from startYear to year. Everything else reports year.
  const [startYear, setStartYear] = useState(opening.startYear);
  const [year, setYear] = useState(opening.year);
  // Every comparison switched on: counties, metro/nonmetro, regions, county spread. See comparisons.js.
  const [picks, setPicks] = useState(opening.picks);
  // Counties taken out of the faint all-counties lines, by FIPS code.
  const [hidden, setHidden] = useState(opening.hidden);
  // The layers drawn over the county map, by id. See mapLayers.js.
  const [layers, setLayers] = useState(opening.layers);
  const toggleLayer = (id) =>
    setLayers((current) =>
      current.includes(id) ? current.filter((other) => other !== id) : [...current, id],
    );
  // The finding being shown, if any. See findings.js.
  const [findingId, setFindingId] = useState(opening.findingId);

  // The address bar follows the view, so a reload or a copied address gives the same page. The
  // short wait keeps a dragged slider from rewriting the address at every step.
  const query = viewToQuery(
    { profession, compared, measure, startYear, year, picks, hidden, layers, findingId },
    data,
  );
  useEffect(() => {
    const address = `${window.location.pathname}${query}`;
    const timer = setTimeout(() => window.history.replaceState(null, "", address), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const rows = data.byProfession.get(profession);
  const stateSeries = data.stateTrends.get(profession);

  // Classes are quintiles of the nonzero densities across every year of the profession, so a
  // color means the same in any year. Counties with none fall in the lowest class. A share of the
  // workforce is classed the same way.
  const colorScale = useMemo(
    () =>
      scaleQuantile(
        rows.map((row) => row[value.field]).filter((density) => density > 0),
        DENSITY_COLORS,
      ),
    [rows, value],
  );
  const yearRows = useMemo(() => rows.filter((row) => row.year === year), [rows, year]);
  const areaTrends = data.areaTrends.get(profession);
  const spread = useMemo(() => countySpread(rows), [rows]);
  // With a second profession or the headcount split on, the charts draw one area at a time.
  const oneArea = drawsOneArea(profession, compared, headcount);
  const chart = useMemo(
    () => chartLines({ data, profession, compared, headcount, share, picks, spread, hidden }),
    [data, profession, compared, headcount, share, picks, spread, hidden],
  );
  const selectedFips = pickedFips(picks);
  const findingView = findingViews.get(findingId);
  // The chart card a finding points at gets a highlight.
  const cardClass = (chartName) =>
    `card card-inner${findingView?.focus === chartName ? " card-focus" : ""}`;
  const outlines = useMemo(
    () => pickedOutlines(picks, data.boundaries, findingView?.highlights),
    [picks, data.boundaries, findingView],
  );

  const state = stateSeries.find((row) => row.year === year);
  const published = state.providers != null;
  const countiesWithNone = yearRows.filter((row) => row.providers === 0).length;
  // A year with no published count shows a dash. The label stays the same, so the tiles keep
  // their size as the year changes.
  const unpublished = (
    <abbr title="Not published" aria-label="Not published">
      —
    </abbr>
  );
  const tile = (value) => (published ? value : unpublished);
  // A finding sets up the selections that show it. Changing any of them by hand lets go of the
  // finding, so its map rings and chart highlight go too.
  const showFinding = (id) => {
    setFindingId(id);
    if (!id) return;
    const setup = findingSetup(id);
    setProfession(setup.profession);
    setCompared(setup.compared);
    setMeasure(setup.measure);
    setStartYear(setup.startYear);
    setYear(setup.year);
    setPicks(setup.picks);
    setHidden(setup.hidden);
  };
  const changePicks = (change) => {
    setFindingId(null);
    setPicks(change);
  };
  const changeYears = (setYears) => (value) => {
    setFindingId(null);
    setYears(value);
  };
  // Whenever a change leaves the charts drawing one area, only the latest pick is kept. Every
  // county at once is let go on the way into the view between professions, where it would turn
  // into the average county unasked.
  const enterOneArea = (current, split) =>
    forOneArea(oneArea || split ? current : current.filter(({ key }) => key !== ALL), split);
  const chooseProfession = (name) => {
    if (drawsOneArea(name, compared, headcount)) {
      changePicks((current) => enterOneArea(current, headcount));
    }
    setFindingId(null);
    setProfession(name);
  };
  const toggleCompared = (name) => {
    if (!compared.includes(name)) changePicks((current) => enterOneArea(current, false));
    setFindingId(null);
    if (headcount) setMeasure(DEFAULT_MEASURE);
    setCompared((current) =>
      current.includes(name) ? current.filter((other) => other !== name) : [...current, name],
    );
  };
  // The headcount split is of one profession, and a share lets go of the picks it cannot draw.
  const chooseMeasure = (id) => {
    if (id === "headcount") {
      changePicks((current) => enterOneArea(current, true));
      setCompared([]);
    } else if (shareOf(id)) {
      changePicks((current) => fitPicks(current, { oneArea, share: shareOf(id) }));
    }
    setFindingId(null);
    setMeasure(id);
  };
  const togglePickKey = (key) => {
    if (pickDisabled(key, oneArea, share)) return;
    changePicks((current) =>
      oneArea ? toggleOnlyPick(current, key, headcount) : togglePick(current, key),
    );
  };
  const toggleCounty = (fips) => togglePickKey(countyKey(fips));
  const hideCounty = (fips) => {
    setFindingId(null);
    setHidden((current) => [...current, fips]);
  };
  const clearComparisons = () => {
    changePicks([]);
    setHidden([]);
  };
  // What both charts need to pick a county's faint line, hide it and bring the hidden ones back.
  const countyLines = {
    onPick: toggleCounty,
    onHide: hideCounty,
    hiddenCount: hidden.length,
    onRestore: () => setHidden([]),
  };
  // Shared by every group of the sidebar.
  const compareProps = {
    picks,
    onToggle: togglePickKey,
    startYear,
    year,
    countyRows: rows,
    yearRows,
    areaTrends,
    regions: data.regions,
    spread,
    oneArea,
    share,
  };
  // The profile of the profession statewide, in the year in focus and where the charts start.
  const stateStart = stateSeries.find((row) => row.year === startYear);
  const profileTiles = SHARES.map(({ id, pct, name }) => ({
    id,
    value: state[pct] == null ? unpublished : formatPercent(state[pct]),
    label:
      `${name}, ` +
      (stateStart[pct] == null
        ? `${startYear} not published`
        : `from ${formatPercent(stateStart[pct])} in ${startYear}`),
  }));

  return (
    <main>
      <header>
        <div className="header-rows">
          <div>
            <h1>
              NC healthcare workforce density, {data.years[0]}–{data.years.at(-1)}
            </h1>
            <p>Active, licensed health professionals by county of primary practice</p>
            <p className="header-p-bottom">
              {"Data: "}
              <SectionLink to="sources">Sheps Center</SectionLink>, UNC-Chapel Hill
            </p>
          </div>
          <div className="tiles">
            <Tile value={tile(formatCount(state.providers))} label={`${profession}s statewide`} />
            <Tile value={tile(formatDensity(state.density))} label="per 10,000 residents" />
            <Tile value={tile(countiesWithNone)} label="counties with none" />
          </div>
        </div>
      </header>

      <div className="content">
        <div>
          <section className="controls" aria-label="Filters">
            <YearRange
              min={data.years[0]}
              max={data.years.at(-1)}
              start={startYear}
              end={year}
              onStart={changeYears(setStartYear)}
              onEnd={changeYears(setYear)}
            />
            <ProfessionPicker
              professions={data.professions}
              value={profession}
              compared={compared}
              onChange={chooseProfession}
              onCompare={toggleCompared}
            />
            <MeasurePicker value={measure} onChange={chooseMeasure} />
            <ComparePanel {...compareProps} onClear={clearComparisons} />
            <MapLayerPicker value={layers} onToggle={toggleLayer} />
            <CopyLink query={query} />
          </section>
        </div>
        <div className="content-left">
          <section className="card card-map">
            <div className="card-desc">
              <h2>
                {/* Two pieces of text, as before the measure switch, so the density title is set the same. */}
                {share ? (
                  `${profession}s: ${share.label.toLowerCase()}`
                ) : (
                  <>{profession}s per 10,000 residents</>
                )}
              </h2>
              <span>{year}</span>
            </div>
            <CountyMap
              boundaries={data.boundaries}
              rows={yearRows}
              colorScale={colorScale}
              value={value}
              layers={layers}
              layerShapes={data.mapLayers}
              outlines={outlines}
              onSelect={toggleCounty}
            />
            <p className="hint">Select a county to compare its trend with the state.</p>
          </section>

          <div className="charts">
            <section className={cardClass("growth")}>
              <h2>Growth since {startYear}</h2>
              <p className="hint">{chart.growth.hint}</p>
              <SmoothedTrend {...chart.growth} {...countyLines} startYear={startYear} year={year} />
            </section>
            <section className={cardClass("trend")}>
              <h2>
                Trend, {startYear}–{year}
              </h2>
              <p className="hint">{chart.trend.hint}</p>
              <TrendChart
                {...chart.trend}
                band={chart.band}
                value={value}
                {...countyLines}
                startYear={startYear}
                year={year}
              />
            </section>
          </div>

          <section className="profile">
            <h2>
              {profession}s statewide, {year}
            </h2>
            <div className="profile-tiles">
              {profileTiles.map((entry) => (
                <Tile key={entry.id} value={entry.value} label={entry.label} />
              ))}
            </div>
          </section>

          <Findings
            findings={FINDINGS}
            views={findingViews}
            activeId={findingId}
            onSelect={showFinding}
          />

          <section className="card">
            <h2>All counties, {year}</h2>
            <CountyTable
              rows={yearRows}
              selectedFips={selectedFips}
              onSelect={toggleCounty}
              share={share && value}
            />
          </section>
          <section id="methodology">
            <h2>Methodology</h2>

            <h3>County map</h3>
            <p className="finding-text">
              Each county is shaded by its providers per 10,000 residents in the selected year. The
              five classes are quintiles of the county values above zero, taken across every year of
              the selected profession, so a shade means the same density whichever year is shown.
              Counties with no provider fall in the lightest class, and a year with no published
              count is shown as not published. A ring marks each comparison that is switched on, in
              the color of its line on the charts. The two map layers are context only: interstate
              highways, and the urban areas of at least 50,000 people as defined after the 2020
              Census, hatched. The Sheps Center&apos;s own map shows the 2010 urbanized areas, so
              the shapes differ a little.
            </p>

            <div id="methodology-growth">
              <h3>Growth chart</h3>
              <p className="finding-text">
                The trend chart shows how many providers each area has, but it hides how fast each
                is changing: one county with 150 physicians per 10,000 residents flattens every
                other line, and year-to-year noise in small counties obscures direction. This chart
                answers the second question. Each line is divided by its own smoothed value in the
                first year shown, so it starts at 1 and its height reads as growth since then, on a
                log axis where equal distances are equal proportional changes. The curve at each
                year is a straight-line fit to the surrounding years, read off at that year, with
                Gaussian weights of σ = 1.5 years: a year 1.5 years away counts about 61% as much as
                the year itself, a year 3 away about 14%, and anything beyond about 4.5 years almost
                nothing.
              </p>
              <p className="finding-text">
                I chose a local linear fit over a centered moving average or a plain Gaussian
                average because both of those are biased at the ends of a trending series. At 2025
                they can only average backwards over lower years, and at 2000 only forwards over
                higher ones, so they understate recent growth and inflate the base every value is
                divided by. Fitting a line corrects for that slope, and the Gaussian weights avoid
                the jumps a moving average makes as years enter and leave its window. Only published
                years enter the fit. Years with no published count are not filled in first: the
                curve is read off there and drawn as a dashed estimate. The published values are
                drawn as dots so the smoothing can be checked against them, and a line that is zero
                in that first year cannot be indexed and is left out.
              </p>
            </div>

            <div id="methodology-trend">
              <h3>Trend chart</h3>
              <p className="finding-text">
                This chart draws the published values as they are, in providers per 10,000 residents
                on a linear axis from zero. Lines break at years with no published count. The
                density of a group of counties (the state, metro and nonmetro counties, an AHEC
                region) is its total providers divided by its total population, not the average of
                its counties&apos; rates. Metro and nonmetro use the 2023 classification for every
                year, so each group holds the same counties throughout.
              </p>
              <p className="finding-text">
                The median county and the middle half of counties are the 50th, 25th and 75th
                percentiles of the 100 county densities in each year. Every county counts once
                whatever its population, which is why the median county sits well below the
                statewide figure: in every profession, half of the state&apos;s providers practice
                in seven counties or fewer. When professions are compared with all counties
                selected, each profession is drawn as the average county, the mean of those 100
                densities in each year. It also counts every county once, so it is not the statewide
                figure either.
              </p>
            </div>

            <h3>Findings</h3>
            <p className="finding-text">
              Every number in a finding is calculated from the same data as the charts when the page
              loads, and so are the counties each finding names. Changes over time compare 2015 with
              2025. A fall in density and population growing faster than the workforce are the same
              event, which the fifth finding shows by drawing one county&apos;s provider count, its
              population and the ratio of the two, each indexed to 2015.
            </p>
            <p className="finding-text">
              The seventh finding rests on Moran&apos;s I, a measure of whether counties with
              similar density lie next to each other. Counties are neighbors when they share a
              border or a corner, and each county is compared with the average of its neighbors. The
              p-value comes from shuffling the 100 densities over the map 999 times and counting how
              often a shuffled map scores as high as the real one. The county-by-county version
              tests one county at a time against its own neighbors; with 100 counties tested, about
              five would be flagged by chance, so the statewide figure is the firmer result. Both
              are calculated by the pipeline, not in the page.
            </p>
            <p className="finding-text">
              The findings are descriptive. Density measures supply, not access: it does not reflect
              insurance, appointment availability, travel time, hours worked or patients crossing
              county lines. In a small county one provider moves the rate substantially, so
              single-county changes should be read with that in mind.
            </p>

            <h3>Workforce profile</h3>
            <p className="finding-text">
              The three shares under Measure are published by the source: the percentage of a
              profession that is female, that is 65 or older, and that belongs to an
              underrepresented minority, which the source defines as providers who identify as Black
              or African American, American Indian or Alaska Native, or Hispanic. The female and
              minority shares are of the providers whose sex or race is on record, and the footnote
              of the trend chart says how many are not; for psychologists that is about a quarter,
              so their minority share is uncertain. Shares are published for the state, the AHEC
              regions and any county with at least 5 providers in the profession. A county below
              that is shown as not published, never estimated, and there is no share for the metro
              and nonmetro groups or for the spread across counties, because adding up counties
              would leave out the small ones.
            </p>
            <p className="finding-text">
              On the growth chart a share becomes two curves per line: the headcount of that part of
              the workforce, and thinner behind it the whole profession, both divided by their own
              level in the first year shown. Where the two part, the share is changing. The
              headcount is the published share times the providers on record, which gives back a
              whole number of people; for a group of more than 10,000 the published share is too
              coarse for that, and the headcount is right to within a few providers. These figures
              describe who holds an active license. They do not show why the make-up changed.
            </p>

            <h3>Sources</h3>
            <p className="finding-text">
              Provider counts and population come from the North Carolina Health Professions Data
              System at the Sheps Center, UNC-Chapel Hill. Counts are active, licensed professionals
              as of October 31 of each year, placed in the county of their primary practice
              location. Population is the figure Sheps supplies with each count, so the densities
              here reproduce its published rates. Physician counts for 2020 and 2021 are not
              published; they are shown as missing and never filled in, and a reported zero is a
              real zero.
            </p>
            <p className="finding-text">
              Metro and nonmetro follow the USDA Rural-Urban Continuum Codes, 2023 (codes 1 to 3 are
              metro, 4 to 9 nonmetro). AHEC regions are as Sheps assigns them, and county
              boundaries, interstates and urban areas are from the US Census Bureau. The pipeline
              that prepares the data checks, among other things, that county counts add up to the
              regional totals Sheps publishes and that those add up to the state totals. The full
              citation is at the foot of the page.
            </p>
          </section>
          <footer id="sources">
            <p>
              Source: North Carolina Health Professions Data System, Program on Health Workforce
              Research and Policy, Cecil G. Sheps Center for Health Services Research, University of
              North Carolina at Chapel Hill. County classification: USDA Rural-Urban Continuum
              Codes, 2023. Boundaries, interstates and urban areas: US Census Bureau.
            </p>
            <p>
              This is an independent project. It is not affiliated with or endorsed by the Sheps
              Center or the North Carolina health professional licensing boards.
            </p>
          </footer>
        </div>
      </div>
    </main>
  );
}

function Tile({ value, label }) {
  return (
    <div className="tile">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}
