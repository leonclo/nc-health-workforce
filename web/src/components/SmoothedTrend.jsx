import { line, max, min, scaleLinear, scaleLog, sum } from "d3";
import { useMemo, useState } from "react";

import { baseOf, smooth, toIndex } from "../smoothing.js";
import SectionLink from "./SectionLink.jsx";
import {
  Axes,
  FAINT,
  followPointer,
  HEIGHT,
  HiddenCounties,
  hideOnRightClick,
  MARGIN,
  nearestLine,
  PICKED_OUT,
  PointerLabel,
  WIDTH,
  Y_RANGE,
} from "./TrendChart.jsx";

const ESTIMATED_COLOR = "#dc3c3d";
// A light line: the whole group behind the segment of it that the chart is about.
const LIGHT = { strokeWidth: 1.25, opacity: 0.55 };
const isLight = (entry) => entry.light;

// With every county drawn, the axis reaches down to the lowest of them but no further than this
// multiple of the first year: a county falling toward zero would stretch a log axis without end.
const FLOOR = 0.1;

// Gridlines for the indexed axis, as multiples of the first year's level: fine steps for a
// narrow range, doublings for a wide one.
const FINE_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8, 10, 15, 20];
const DOUBLINGS = [0.125, 0.25, 0.5, 1, 2, 4, 8, 16, 32, 64, 128, 256];
const MAX_TICKS = 7;

// The steps that fit the axis, or undefined (the scale's own ticks) when fewer than two do.
function indexTicks([low, high]) {
  const fitting = (steps) => steps.filter((step) => step >= low && step <= high);
  const fine = fitting(FINE_STEPS);
  const coversAxis = low >= FINE_STEPS[0] && high <= FINE_STEPS.at(-1);
  const ticks = coversAxis && fine.length <= MAX_TICKS ? fine : fitting(DOUBLINGS);
  return ticks.length >= 2 ? ticks : undefined;
}

// Round to a single-digit multiple of a power of ten: 0.83 rounds down to 0.8, 1.36 up to 2.
const roundToDigit = (value, round) => {
  const unit = 10 ** Math.floor(Math.log10(value));
  return round(value / unit) * unit;
};

// A log axis that hugs the values: on it equal slopes mean equal growth rates, but zero cannot
// be drawn.
function growthScale(values) {
  // With no curve to fit, the axis still needs two ends.
  const positive = values.some((value) => value > 0) ? values.filter((value) => value > 0) : [1, 2];
  const domain = [roundToDigit(min(positive), Math.floor), roundToDigit(max(positive), Math.ceil)];
  return scaleLog(domain, Y_RANGE).clamp(true);
}

// lines: what to draw, as { name, color, rows, dashed, measure, light } from comparisons.js, where
// measure names the field of the rows to plot (density when absent). The chart runs from startYear
// to year and every line is indexed to startYear: an open circle marks that start, a closed one
// the end. A light line is a thin, lighter curve with no marks, and stands behind another in the
// same color; lightLabel names all of them at once in the legend.
// background: every county at once, drawn faintly behind the lines, as { name, label, color,
// measure, counties } groups. The one under the pointer is picked out and named: a click passes
// it to onPick and a right-click to onHide. hiddenCount says how many are hidden, and onRestore
// brings them back.
export default function SmoothedTrend({
  lines,
  lightLabel,
  background = [],
  onPick,
  onHide,
  hiddenCount,
  onRestore,
  startYear,
  year,
}) {
  const [pointer, setPointer] = useState(null);

  // Smoothing every county is the slow part, so it is redone only when what is drawn changes,
  // not each time the pointer moves.
  const { curves, unindexable, faint } = useMemo(() => {
    // Each line is fitted to all of its years, so the ends of the stretch shown draw on both sides.
    const fitted = (entries) =>
      entries.map(({ rows, measure, ...rest }) => ({ ...rest, points: smooth(rows, measure) }));
    // A line at zero in the first year has no base to index against, so it is left out.
    const indexable = ({ points }) => baseOf(points, startYear) > 0;
    const shown = (points) =>
      points.filter((point) => point.year >= startYear && point.year <= year);
    const toShow = (entry) => ({ ...entry, points: shown(toIndex(entry.points, startYear)) });
    const smoothed = fitted(lines);
    const counties = fitted(
      background.flatMap((cloud) =>
        cloud.counties.map((rows) => ({
          cloud,
          measure: cloud.measure,
          rows,
          fips: rows[0].fips,
          county: rows[0].county,
        })),
      ),
    );
    return {
      curves: smoothed.filter(indexable).map(toShow),
      unindexable: smoothed.filter((entry) => !indexable(entry)),
      faint: counties.filter(indexable).map(toShow),
    };
  }, [lines, background, startYear, year]);
  const allPoints = curves.flatMap(({ points }) => points);
  const marked = curves.filter((entry) => !isLight(entry));
  const left = sum(background, (cloud) => cloud.counties.length) - faint.length;

  const x = scaleLinear([startYear, year], [MARGIN.left, WIDTH - MARGIN.right]);
  const drawable = (value) => value > 0;
  // The fitted curve can overshoot the published values at either end, so both set the axis, as
  // does every county curve down to the floor. Estimated points have no value; the scale ignores those.
  const y = growthScale([
    ...allPoints.flatMap((point) => [point.value, point.smoothed]),
    ...faint.flatMap(({ points }) => points.map((point) => Math.max(point.smoothed, FLOOR))),
  ]);
  const curve = line()
    .x((point) => x(point.year))
    .y((point) => y(point.smoothed));

  // A county curve that falls below the floor runs off the plot's edge.
  const yFree = y.copy().clamp(false);
  const faintCurve = line()
    .defined((point) => !point.estimated && drawable(point.smoothed))
    .x((point) => x(point.year))
    .y((point) => yFree(point.smoothed));
  const atPointer = (points) => points.find((point) => point.year === pointer?.year);
  // A curve has no height to point at where it is estimated or has run off the plot.
  const heightOf = ({ points }) => {
    const point = atPointer(points);
    const onPlot = point && !point.estimated && point.smoothed >= y.domain()[0];
    return onPlot ? y(point.smoothed) : undefined;
  };
  const near = nearestLine(faint, pointer, heightOf);
  // The chart in words, for screen readers: where each curve ends.
  const readout = marked
    .map(({ name, points }) => `${name} ${points.at(-1).smoothed.toFixed(2)}×`)
    .join(", ");
  // The estimated stretch runs from the last published year before a gap to the first after it.
  const aroundGap = (points) =>
    points.filter(
      (point, i) => point.estimated || points[i - 1]?.estimated || points[i + 1]?.estimated,
    );

  return (
    <div className="smoothed">
      {background.length > 0 && <HiddenCounties count={hiddenCount} onRestore={onRestore} />}
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`Growth from ${startYear} to ${year}, as a multiple of ${startYear}: ${readout}`}
        {...followPointer(x, setPointer)}
        onClick={() => near && onPick(near.fips)}
        onContextMenu={hideOnRightClick(near, () => onHide(near.fips))}
        style={{ cursor: near ? "pointer" : undefined }}
      >
        <Axes x={x} y={y} ticks={indexTicks(y.domain())} unit="×" />
        <clipPath id="growth-plot">
          <rect
            x={MARGIN.left}
            y={MARGIN.top}
            width={WIDTH - MARGIN.left - MARGIN.right}
            height={HEIGHT - MARGIN.top - MARGIN.bottom}
          />
        </clipPath>
        <g clipPath="url(#growth-plot)">
          {faint.map(({ cloud, fips, points }) => (
            <path
              key={`${cloud.name} ${fips}`}
              d={faintCurve(points)}
              {...FAINT}
              stroke={cloud.color}
            />
          ))}
          {near && <path d={faintCurve(near.points)} {...PICKED_OUT} />}
        </g>
        {curves.filter(isLight).map(({ name, color, points }) => (
          <g key={name} opacity={LIGHT.opacity}>
            <path
              className="series"
              d={curve.defined((point) => !point.estimated && drawable(point.smoothed))(points)}
              stroke={color}
              strokeWidth={LIGHT.strokeWidth}
            />
            <path
              className="series estimated"
              d={curve.defined((point) => drawable(point.smoothed))(aroundGap(points))}
              stroke={ESTIMATED_COLOR}
              strokeWidth={LIGHT.strokeWidth}
            />
          </g>
        ))}
        {marked.map(({ name, color, points, dashed }) => (
          <g key={name}>
            {points
              .filter((point) => !point.estimated && drawable(point.value))
              .map((point) => (
                <circle
                  key={point.year}
                  cx={x(point.year)}
                  cy={y(point.value)}
                  r="2.5"
                  fill={color}
                  opacity="0.35"
                />
              ))}
            <path
              className="series"
              d={curve.defined((point) => !point.estimated && drawable(point.smoothed))(points)}
              stroke={color}
              strokeDasharray={dashed ? "2 4" : undefined}
            />
            <path
              className="series estimated"
              d={curve.defined((point) => drawable(point.smoothed))(aroundGap(points))}
              stroke={ESTIMATED_COLOR}
            />
            {drawable(points[0].smoothed) && (
              <circle
                cx={x(startYear)}
                cy={y(points[0].smoothed)}
                r="3.5"
                stroke={color}
                strokeWidth="2"
                style={{ fill: "var(--surface)" }}
              />
            )}
            {drawable(points.at(-1).smoothed) && (
              <circle
                className="focus-dot"
                cx={x(year)}
                cy={y(points.at(-1).smoothed)}
                r="4"
                fill={color}
              />
            )}
          </g>
        ))}
        {near && (
          <PointerLabel x={x(pointer.year)} y={heightOf(near)}>
            {near.county}
            {near.cloud.label && ` ${near.cloud.label}`}:{" "}
            {atPointer(near.points).smoothed.toFixed(2)}×
          </PointerLabel>
        )}
      </svg>

      <ul className="legend">
        {marked.map(({ name, color }) => (
          <li key={name}>
            <i style={{ background: color }} />
            {name}
          </li>
        ))}
        {curves.some(isLight) && (
          <li>
            <i className="light-line" />
            {lightLabel}
          </li>
        )}
        {background.map(({ name, color }) => (
          <li key={name}>
            <i style={{ background: color, opacity: 0.4 }} />
            {name}
          </li>
        ))}
        {allPoints.some((point) => point.estimated) && (
          <li>
            <i style={{ background: ESTIMATED_COLOR }} />
            Unpublished
          </li>
        )}
      </ul>

      <p className="hint card-trend">
        Indexed to {startYear} = 1
        {unindexable
          .filter((entry) => !isLight(entry))
          .map(({ name, points }) =>
            // With nothing published in any year, the fit has no value at all.
            Number.isNaN(baseOf(points, startYear))
              ? ` (${name}: nothing published)`
              : ` (${name} is zero in ${startYear} and cannot be indexed)`,
          )}
        . Dots are the published values.
        {left > 0 && ` ${left} counties at zero in ${startYear} are not drawn.`}{" "}
        <SectionLink to="methodology-growth">Methodology</SectionLink>
      </p>
    </div>
  );
}
