import { geoConicConformal, geoPath } from "d3";
import { useMemo, useState } from "react";

import { formatCount, formatDensity } from "../format.js";

const WIDTH = 720;
const HEIGHT = 250;
const NOT_PUBLISHED = "#efefef";
const RING_WIDTH = 2; // in map units

// Keeps one band of whatever solid shape it is applied to: `level` ring-widths in from the
// shape's outer edge. Borders between the counties that make up the shape are not drawn.
function RingFilter({ level }) {
  return (
    <filter id={`ring-${level}`}>
      <feMorphology
        in="SourceAlpha"
        operator="erode"
        radius={RING_WIDTH * (level + 1)}
        result="inside"
      />
      {level > 0 && (
        <feMorphology
          in="SourceGraphic"
          operator="erode"
          radius={RING_WIDTH * level}
          result="shape"
        />
      )}
      <feComposite in={level > 0 ? "shape" : "SourceGraphic"} in2="inside" operator="out" />
    </filter>
  );
}

// outlines: the picked counties and groups of counties to ring in their chart color, as
// [{ key, color, fips, level }] from comparisons.js.
export default function CountyMap({ boundaries, rows, colorScale, outlines = [], onSelect }) {
  const [pointer, setPointer] = useState(null);
  // The tooltip follows a mouse over a county, or opens where a finger touches one. In the right
  // half of the map it opens to the left of the pointer, so it stays on the page.
  const follow = (fips) => (event) => {
    const box = event.currentTarget.ownerSVGElement.getBoundingClientRect();
    const [x, y] = [event.clientX - box.left, event.clientY - box.top];
    const place = x > box.width / 2 ? { right: box.width - x } : { left: x };
    setPointer({ fips, place: { ...place, top: y } });
  };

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
  const levels = [...new Set(outlines.map((outline) => outline.level))];

  return (
    <div className="map">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="County map of provider density. The table of all counties gives the same figures."
      >
        {boundaries.features.map((feature) => {
          const fips = feature.properties.county_fips;
          const row = rowByFips.get(fips);
          return (
            <path
              key={fips}
              d={path(feature)}
              fill={fill(row)}
              className="county"
              onClick={() => onSelect(fips)}
              onPointerDown={follow(fips)}
              onPointerMove={follow(fips)}
              onPointerLeave={(event) => event.pointerType === "mouse" && setPointer(null)}
            />
          );
        })}

        {levels.map((level) => (
          <RingFilter key={level} level={level} />
        ))}
        {outlines.map(({ key, color, fips, level }) => (
          <g
            key={key}
            filter={`url(#ring-${level})`}
            fill={color}
            stroke={color}
            pointerEvents="none"
          >
            {boundaries.features
              .filter((feature) => fips.has(feature.properties.county_fips))
              .map((feature) => (
                <path key={feature.properties.county_fips} d={path(feature)} />
              ))}
          </g>
        ))}
      </svg>

      {hovered && (
        <div className="tooltip" style={pointer.place}>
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
        Unpublished
      </li>
    </ul>
  );
}
