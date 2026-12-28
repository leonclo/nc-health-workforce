import { geoConicConformal, geoPath } from "d3";
import { useMemo, useState } from "react";

import { formatCount, formatDensity } from "../format.js";

const WIDTH = 720;
const HEIGHT = 300;
const NOT_PUBLISHED = "#efefef";

export default function CountyMap({ boundaries, rows, colorScale, selectedFips, onSelect }) {
  const [pointer, setPointer] = useState(null);

  // A conformal conic projection centered on the state keeps county shapes undistorted.
  const path = useMemo(() => {
    const projection = geoConicConformal()
      .parallels([34.33, 36.17])
      .rotate([79, 0])
      .fitSize([WIDTH, HEIGHT], boundaries);
    return geoPath(projection);
  }, [boundaries]);

  const rowByFips = useMemo(() => new Map(rows.map((row) => [row.fips, row])), [rows]);
  // Looked up on every render, so the tooltip follows the year and profession filters.
  const hovered = pointer && rowByFips.get(pointer.fips);
  const fill = (row) => (row.density == null ? NOT_PUBLISHED : colorScale(row.density));
  // The selected county is drawn last so its outline sits above its neighbors.
  const features = [...boundaries.features].sort(
    (a, b) =>
      (a.properties.county_fips === selectedFips) - (b.properties.county_fips === selectedFips),
  );

  return (
    <div className="map">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="County map of provider density"
      >
        {features.map((feature) => {
          const fips = feature.properties.county_fips;
          const row = rowByFips.get(fips);
          return (
            <path
              key={fips}
              d={path(feature)}
              fill={fill(row)}
              className={fips === selectedFips ? "county selected" : "county"}
              onClick={() => onSelect(fips)}
              onMouseMove={(event) => {
                const box = event.currentTarget.ownerSVGElement.getBoundingClientRect();
                setPointer({ fips, x: event.clientX - box.left, y: event.clientY - box.top });
              }}
              onMouseLeave={() => setPointer(null)}
            />
          );
        })}
      </svg>

      {hovered && (
        <div className="tooltip" style={{ left: pointer.x, top: pointer.y }}>
          <strong>
            {hovered.county} County · {hovered.ruralUrban}
          </strong>
          <span>{formatDensity(hovered.density)} per 10,000</span>
          <span>
            {formatCount(hovered.providers)} providers · {formatCount(hovered.population)} residents
          </span>
        </div>
      )}

      <Legend colorScale={colorScale} />
    </div>
  );
}

function Legend({ colorScale }) {
  const edges = [0, ...colorScale.quantiles()];
  const label = (index) =>
    index === edges.length - 1
      ? `${formatDensity(edges[index])} or more`
      : `${formatDensity(edges[index])}–${formatDensity(edges[index + 1])}`;

  return (
    <ul className="legend" aria-label="Providers per 10,000 residents">
      {colorScale.range().map((color, index) => (
        <li key={color}>
          <i style={{ background: color }} />
          {label(index)}
        </li>
      ))}
      <li>
        <i style={{ background: NOT_PUBLISHED }} />
        Not published
      </li>
    </ul>
  );
}
