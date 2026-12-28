import { scaleQuantile } from "d3";
import { useEffect, useMemo, useState } from "react";

import CountyMap from "./components/CountyMap.jsx";
import CountyTable from "./components/CountyTable.jsx";
import TrendChart from "./components/TrendChart.jsx";
import { loadData } from "./data.js";
import { formatCount, formatDensity } from "./format.js";

// One hue, light to dark: darker means more providers per resident.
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
  const [profession, setProfession] = useState("Physician");
  const [year, setYear] = useState(data.years.at(-1));
  const [selectedFips, setSelectedFips] = useState(null);

  const rows = data.byProfession.get(profession);
  const stateSeries = data.stateTrends.get(profession);

  // Classes are quintiles of the nonzero densities across every year of the profession, so a
  // color means the same in any year. Counties with none fall in the lowest class.
  const colorScale = useMemo(
    () =>
      scaleQuantile(
        rows.map((row) => row.density).filter((density) => density > 0),
        DENSITY_COLORS,
      ),
    [rows],
  );
  const yearRows = useMemo(() => rows.filter((row) => row.year === year), [rows, year]);
  const countySeries = useMemo(
    () => (selectedFips ? rows.filter((row) => row.fips === selectedFips) : null),
    [rows, selectedFips],
  );

  const state = stateSeries.find((row) => row.year === year);
  const published = state.providers != null;
  const countiesWithNone = yearRows.filter((row) => row.providers === 0).length;
  const tile = (value) => (published ? value : "—");
  const unpublishedNote = published ? "" : " (not published)";
  const toggleCounty = (fips) => setSelectedFips(fips === selectedFips ? null : fips);

  return (
    <main>
      <header>
        <h1>Health workforce supply in North Carolina counties</h1>
        <p>
          Active, licensed health professionals per 10,000 residents, by county of primary practice,{" "}
          {data.years[0]}–{data.years.at(-1)}. Density describes supply. It does not measure access
          to care.
        </p>
      </header>

      <section className="controls" aria-label="Filters">
        <label>
          Profession
          <select value={profession} onChange={(event) => setProfession(event.target.value)}>
            {data.professions.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label className="year">
          <span>
            Year <output>{year}</output>
          </span>
          <input
            type="range"
            min={data.years[0]}
            max={data.years.at(-1)}
            value={year}
            onChange={(event) => setYear(+event.target.value)}
          />
        </label>
      </section>

      <section className="tiles" aria-label={`Statewide figures for ${year}`}>
        <Tile
          value={tile(formatCount(state.providers))}
          label={`${profession}s statewide${unpublishedNote}`}
        />
        <Tile value={tile(formatDensity(state.density))} label="per 10,000 residents" />
        <Tile value={tile(countiesWithNone)} label="counties with none" />
      </section>

      <div className="charts">
        <section className="card">
          <h2>
            {profession}s per 10,000 residents, {year}
          </h2>
          <p className="hint">Select a county to compare its trend with the state.</p>
          <CountyMap
            boundaries={data.boundaries}
            rows={yearRows}
            colorScale={colorScale}
            selectedFips={selectedFips}
            onSelect={toggleCounty}
          />
        </section>

        <section className="card">
          <h2>
            Trend, {data.years[0]}–{data.years.at(-1)}
          </h2>
          <p className="hint">
            {profession === "Physician"
              ? "Physician counts for 2020 and 2021 are not published."
              : "Providers per 10,000 residents."}
          </p>
          <TrendChart stateSeries={stateSeries} countySeries={countySeries} year={year} />
        </section>
      </div>

      <section className="card">
        <h2>All counties, {year}</h2>
        <CountyTable rows={yearRows} selectedFips={selectedFips} onSelect={toggleCounty} />
      </section>

      <footer>
        <p>
          Source: North Carolina Health Professions Data System, Program on Health Workforce
          Research and Policy, Cecil G. Sheps Center for Health Services Research, University of
          North Carolina at Chapel Hill. County classification: USDA Rural-Urban Continuum Codes,
          2023. Boundaries: US Census Bureau.
        </p>
        <p>
          This is an independent project. It is not affiliated with or endorsed by the Sheps Center
          or the North Carolina health professional licensing boards.
        </p>
      </footer>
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
