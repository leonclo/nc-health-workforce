import { area, least, line, max, scaleLinear } from "d3";
import { useState } from "react";

import { formatDensity } from "../format.js";
import SectionLink from "./SectionLink.jsx";

export const WIDTH = 520;
export const HEIGHT = 300;
export const MARGIN = { top: 16, right: 16, bottom: 28, left: 44 };
// Where the y axis runs, from its low end to its high end.
export const Y_RANGE = [HEIGHT - MARGIN.bottom, MARGIN.top];
const BAND_COLOR = "#191919";
// Every county at once, as thin faint lines behind the others, and the one under the pointer.
export const FAINT = { fill: "none", strokeWidth: 1, opacity: 0.2 };
export const PICKED_OUT = { fill: "none", stroke: "#191919", strokeWidth: 1.5 };
// How close the pointer must be to a faint line to pick it out, in the chart's own units.
const REACH = 14;

// Where the pointer is on a chart: the nearest year, and its height in the chart's own units.
function pointerOn(event, x) {
  const box = event.currentTarget.getBoundingClientRect();
  return {
    year: Math.round(x.invert(((event.clientX - box.left) / box.width) * WIDTH)),
    y: ((event.clientY - box.top) / box.height) * HEIGHT,
  };
}

// The props that make a chart follow the pointer: a mouse while it is over the chart, and a
// finger while it is down. A finger's last place is kept after it lifts, so the legend can be read.
export const followPointer = (x, setPointer) => ({
  onPointerDown: (event) => setPointer(pointerOn(event, x)),
  onPointerMove: (event) => setPointer(pointerOn(event, x)),
  onPointerLeave: (event) => event.pointerType === "mouse" && setPointer(null),
});

// Of the faint lines, the one nearest the pointer, if any is within reach. heightOf gives a
// line's height at the pointer's year, or undefined where it has none.
export function nearestLine(lines, pointer, heightOf) {
  if (!pointer) return null;
  const gap = (entry) => Math.abs(heightOf(entry) - pointer.y);
  const near = least(
    lines.filter((entry) => heightOf(entry) != null),
    gap,
  );
  return near && gap(near) <= REACH ? near : null;
}

// A right-click on the faint line picked out hides it. Anywhere else, the browser's own menu opens.
export const hideOnRightClick = (near, hide) => (event) => {
  if (!near) return;
  event.preventDefault();
  hide();
};

// Shown while counties are hidden: how many, and a way to bring them back. It sits in the corner
// of the chart's card, beside the title, so that appearing moves nothing.
export function HiddenCounties({ count, onRestore }) {
  if (!count) return null;
  return (
    <p className="hidden-counties" role="status">
      {count} hidden
      <button type="button" onClick={onRestore}>
        Restore
      </button>
    </p>
  );
}

// The name and value of the line picked out, beside the pointer.
export function PointerLabel({ x, y, children }) {
  const onRight = x > WIDTH / 2;
  const style = {
    fontSize: 12,
    fill: "var(--ink)",
    stroke: "var(--surface)",
    strokeWidth: 3,
    paintOrder: "stroke",
    pointerEvents: "none",
  };
  return (
    <text x={x + (onRight ? -8 : 8)} y={y - 8} textAnchor={onRight ? "end" : "start"} style={style}>
      {children}
    </text>
  );
}

// ticks: gridline values to use in place of the scale's own, labelled exactly as given.
// unit: text appended to every label.
export function Axes({ x, y, ticks, unit = "" }) {
  // Left to itself, a log scale labels only some of its gridlines.
  const scaleLabel = y.base ? y.tickFormat(5, "~g") : y.tickFormat(5);
  const tickLabel = ticks ? String : scaleLabel;
  // The first and last year are always labelled, with whole years between that keep clear of them.
  const [first, last] = x.domain();
  const crowded = (tick) => Math.min(tick - first, last - tick) < (last - first) / 8;
  const between = x
    .ticks(Math.min(6, last - first))
    .filter((tick) => Number.isInteger(tick) && !crowded(tick));
  return (
    <>
      {(ticks ?? y.ticks(5)).map((tick) => (
        <g key={tick} transform={`translate(0, ${y(tick)})`}>
          <line className="grid" x1={MARGIN.left} x2={WIDTH - MARGIN.right} />
          <text className="tick" x={MARGIN.left - 8} dy="0.32em" textAnchor="end">
            {tickLabel(tick) && `${tickLabel(tick)}${unit}`}
          </text>
        </g>
      ))}
      {[first, ...between, last].map((tick) => (
        <text key={tick} className="tick" x={x(tick)} y={HEIGHT - 8} textAnchor="middle">
          {tick}
        </text>
      ))}
    </>
  );
}

// lines: what to draw, as { name, color, rows, dashed }. band: yearly { year, low, high } drawn as
// a shaded range behind the lines. Both come from comparisons.js. The chart runs from startYear
// to year: an open circle marks where each line starts and a closed one the year in focus.
// background: every county at once, drawn faintly behind the lines, as { name, color, counties }
// groups. The one under the pointer is picked out and named: a click passes it to onPick and a
// right-click to onHide. hiddenCount says how many are hidden, and onRestore brings them back.
export default function TrendChart({
  lines,
  band,
  background = [],
  onPick,
  onHide,
  hiddenCount,
  onRestore,
  startYear,
  year,
}) {
  const [pointer, setPointer] = useState(null);

  const shown = (rows) => rows.filter((row) => row.year >= startYear && row.year <= year);
  const series = lines.map((entry) => ({ ...entry, rows: shown(entry.rows) }));
  const shownBand = band && shown(band);

  // A year with a figure missing is one the source does not publish.
  const missing = series.flatMap(({ rows }) => rows.filter((row) => row.density == null));
  const unpublished = [...new Set(missing.map((row) => row.year))].sort();
  const yearList = new Intl.ListFormat("en", { type: "conjunction" });
  const x = scaleLinear([startYear, year], [MARGIN.left, WIDTH - MARGIN.right]);
  const densities = series.flatMap(({ rows }) => rows.map((row) => row.density));
  if (shownBand) densities.push(...shownBand.map((row) => row.high));
  const faint = background.flatMap((cloud) =>
    cloud.counties.map((rows) => ({ cloud, rows: shown(rows) })),
  );
  densities.push(...faint.flatMap(({ rows }) => rows.map((row) => row.density)));
  // A linear axis from zero. With nothing published in the years shown, it still needs a top.
  const y = scaleLinear([0, max(densities) || 1], Y_RANGE).nice(5);
  const drawable = (density) => density != null;

  // Years that cannot be drawn break the line instead of being drawn through.
  const path = line()
    .defined((row) => drawable(row.density))
    .x((row) => x(row.year))
    .y((row) => y(row.density));

  // Unpublished years leave a gap in the band, as they do in the lines.
  const bandPath = area()
    .defined((row) => row.low != null)
    .x((row) => x(row.year))
    .y0((row) => y(row.low))
    .y1((row) => y(row.high));

  const focusYear = Math.min(year, Math.max(startYear, pointer?.year ?? year));
  const focusBand = shownBand?.find((row) => row.year === focusYear);
  const valueIn = (rows, at = focusYear) => rows.find((row) => row.year === at).density;

  // The chart in words, for screen readers: each line's value in the year in focus.
  const readout = series
    .map(({ name, rows }) => `${name} ${formatDensity(valueIn(rows))}`)
    .join(", ");

  const heightOf = ({ rows }) => (drawable(valueIn(rows)) ? y(valueIn(rows)) : undefined);
  const near = nearestLine(faint, pointer, heightOf);

  return (
    <div className="trend">
      {background.length > 0 && <HiddenCounties count={hiddenCount} onRestore={onRestore} />}
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`Providers per 10,000 residents in ${focusYear}: ${readout}`}
        {...followPointer(x, setPointer)}
        onClick={() => near && onPick(near.rows[0].fips)}
        onContextMenu={hideOnRightClick(near, () => onHide(near.rows[0].fips))}
        style={{ cursor: near ? "pointer" : undefined }}
      >
        <Axes x={x} y={y} />
        {faint.map(({ cloud, rows }) => (
          <path
            key={`${cloud.name} ${rows[0].fips}`}
            d={path(rows)}
            {...FAINT}
            stroke={cloud.color}
          />
        ))}
        {near && <path d={path(near.rows)} {...PICKED_OUT} />}
        {shownBand && <path d={bandPath(shownBand)} fill={BAND_COLOR} opacity="0.1" />}

        <line
          className="focus-line"
          x1={x(focusYear)}
          x2={x(focusYear)}
          y1={MARGIN.top}
          y2={HEIGHT - MARGIN.bottom}
        />
        {series.map(({ name, color, rows, dashed }) => (
          <g key={name}>
            <path
              className="series"
              d={path(rows)}
              stroke={color}
              strokeDasharray={dashed ? "2 4" : undefined}
            />
            {drawable(valueIn(rows, startYear)) && (
              <circle
                cx={x(startYear)}
                cy={y(valueIn(rows, startYear))}
                r="3.5"
                stroke={color}
                strokeWidth="2"
                style={{ fill: "var(--surface)" }}
              />
            )}
            {drawable(valueIn(rows)) && (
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
        {near && (
          <PointerLabel x={x(focusYear)} y={heightOf(near)}>
            {near.rows[0].county}: {formatDensity(valueIn(near.rows))}
          </PointerLabel>
        )}
      </svg>
      <ul className="legend">
        {series.map(({ name, color, rows }) => (
          <li key={name}>
            <i style={{ background: color }} />
            {name}: <strong>{formatDensity(valueIn(rows))}</strong>
          </li>
        ))}
        {focusBand && (
          <li>
            <i style={{ background: BAND_COLOR, opacity: 0.15 }} />
            Middle half of counties:{" "}
            <strong>
              {focusBand.low == null
                ? "not published"
                : `${formatDensity(focusBand.low)}–${formatDensity(focusBand.high)}`}
            </strong>
          </li>
        )}
        {background.map(({ name, color }) => (
          <li key={name}>
            <i style={{ background: color, opacity: 0.4 }} />
            {name}
          </li>
        ))}
        <li className="focus-year">{focusYear}</li>
      </ul>
      <p className="hint card-trend">
        {unpublished.length
          ? `Counts for ${yearList.format(unpublished.map(String))} are not published.`
          : "Providers per 10,000 residents."}{" "}
        <SectionLink to="methodology-trend">Methodology</SectionLink>
      </p>
    </div>
  );
}
