import { geoConicConformal, geoPath } from "d3";
import { useMemo, useState } from "react";

import { formatDensity } from "../format.js";
import { MAP_LAYERS } from "../mapLayers.js";
import { DENSITY } from "../measures.js";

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
// [{ key, color, fips, level }] from comparisons.js. value: which field of the rows shades the
// counties and how it is worded, as measures.js describes. layers: the ids of the map layers to
// draw over the counties, and layerShapes: the shapes of each by id. See mapLayers.js.
export default function CountyMap({
  boundaries,
  rows,
  colorScale,
  value = DENSITY,
  layers = [],
  layerShapes,
  outlines = [],
  onSelect,
}) {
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
  const fill = (row) => (row[value.field] == null ? NOT_PUBLISHED : colorScale(row[value.field]));
  const levels = [...new Set(outlines.map((outline) => outline.level))];
  // In a fixed order: urban areas under the interstates.
  const shownLayers = MAP_LAYERS.filter(({ id }) => layers.includes(id)).reverse();

  return (
    <div className="map">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`County map of ${value.label.toLowerCase()}. The table of all counties gives the same figures.`}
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

        {/* Layers lie over the counties and under the rings, and let the pointer through. Urban
            areas are hatched, so the shade of the county underneath still shows: a dark line
            beside a pale one, to stand out on the lightest counties and the darkest. */}
        <pattern
          id="urban-hatch"
          width="3.2"
          height="3.2"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <line x1="0.5" x2="0.5" y2="3.2" stroke="#191919" strokeWidth="0.9" />
          <line x1="1.4" x2="1.4" y2="3.2" stroke="#ffffff" strokeWidth="0.7" />
        </pattern>
        {shownLayers.map(({ id }) => (
          <g key={id} className={`map-layer layer-${id}`}>
            {layerShapes.get(id).features.map((feature, index) => (
              <path key={index} d={path(feature)} />
            ))}
          </g>
        ))}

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
          {value.detail(hovered).map((text) => (
            <span key={text}>{text}</span>
          ))}
        </div>
      )}

      <Legend colorScale={colorScale} value={value} layers={shownLayers} />
    </div>
  );
}

function Legend({ colorScale, value, layers }) {
  const edges = [0, ...colorScale.quantiles()];
  const edge = (index) => formatDensity(edges[index]);
  const label = (index) =>
    index === edges.length - 1
      ? `${edge(index)}${value.unit} or more`
      : `${edge(index)}–${edge(index + 1)}${value.unit}`;

  return (
    <ul className="legend" aria-label={value.label}>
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
      {layers.map(({ id, label }) => (
        <li key={id}>
          <i className={`layer-key layer-key-${id}`} />
          {label}
        </li>
      ))}
    </ul>
  );
}
