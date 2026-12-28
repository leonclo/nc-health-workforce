import { line, max, scaleLinear } from "d3";
import { useState } from "react";

import { STATE } from "../data.js";
import { formatDensity } from "../format.js";

const WIDTH = 520;
const HEIGHT = 300;
const MARGIN = { top: 16, right: 16, bottom: 28, left: 36 };
const STATE_COLOR = "#666666";
const COUNTY_COLOR = "#257de0";

export default function TrendChart({ stateSeries, countySeries, year }) {
  const [hoveredYear, setHoveredYear] = useState(null);

  const series = [{ name: STATE, color: STATE_COLOR, rows: stateSeries }];
  if (countySeries) {
    series.push({
      name: `${countySeries[0].county} County`,
      color: COUNTY_COLOR,
      rows: countySeries,
    });
  }

  const years = stateSeries.map((row) => row.year);
  const x = scaleLinear([years[0], years.at(-1)], [MARGIN.left, WIDTH - MARGIN.right]);
  const top = max(series, ({ rows }) => max(rows, (row) => row.density));
  const y = scaleLinear([0, top], [HEIGHT - MARGIN.bottom, MARGIN.top]).nice(5);

  // Years with no published count break the line instead of being drawn through.
  const path = line()
    .defined((row) => row.density != null)
    .x((row) => x(row.year))
    .y((row) => y(row.density));

  const focusYear = hoveredYear ?? year;
  const valueIn = (rows) => rows.find((row) => row.year === focusYear).density;

  const handleMove = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const svgX = ((event.clientX - box.left) / box.width) * WIDTH;
    const nearest = Math.round(x.invert(svgX));
    setHoveredYear(Math.min(years.at(-1), Math.max(years[0], nearest)));
  };

  return (
    <div className="trend">
      <ul className="legend">
        {series.map(({ name, color, rows }) => (
          <li key={name}>
            <i style={{ background: color }} />
            {name}: <strong>{formatDensity(valueIn(rows))}</strong>
          </li>
        ))}
        <li className="focus-year">{focusYear}</li>
      </ul>

      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="Providers per 10,000 residents over time"
        onMouseMove={handleMove}
        onMouseLeave={() => setHoveredYear(null)}
      >
        {y.ticks(5).map((tick) => (
          <g key={tick} transform={`translate(0, ${y(tick)})`}>
            <line className="grid" x1={MARGIN.left} x2={WIDTH - MARGIN.right} />
            <text className="tick" x={MARGIN.left - 8} dy="0.32em" textAnchor="end">
              {tick}
            </text>
          </g>
        ))}
        {x.ticks(6).map((tick) => (
          <text key={tick} className="tick" x={x(tick)} y={HEIGHT - 8} textAnchor="middle">
            {tick}
          </text>
        ))}

        <line
          className="focus-line"
          x1={x(focusYear)}
          x2={x(focusYear)}
          y1={MARGIN.top}
          y2={HEIGHT - MARGIN.bottom}
        />
        {series.map(({ name, color, rows }) => (
          <g key={name}>
            <path className="series" d={path(rows)} stroke={color} />
            {valueIn(rows) != null && (
              <circle
                className="focus-dot"
                cx={x(focusYear)}
                cy={y(valueIn(rows))}
                r="4"
                fill={color}
              />
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}
