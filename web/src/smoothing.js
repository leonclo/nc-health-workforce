// The smoothed curve of the growth chart, also used to rank areas by how fast they grew.
import { sum } from "d3";

// Width of the smoothing, as the standard deviation in years of the Gaussian weights. Much
// below 1, the two unpublished physician years would have almost no weight to be fitted from.
const SIGMA = 1.5;
const weight = (distance) => Math.exp(-0.5 * (distance / SIGMA) ** 2);

// A local linear fit: for each year, a straight line through the published years, weighted by
// how close they are, read off at that year. Unpublished years take no part in the fit. The
// curve is only evaluated there, and those points are marked estimated with no value.
// measure names the field of each row to smooth.
export function smooth(rows, measure = "density") {
  const published = rows.filter((row) => row[measure] != null);
  return rows.map((row) => {
    const weights = published.map((other) => weight(other.year - row.year));
    const mean = (get) => sum(published, (other, i) => get(other) * weights[i]) / sum(weights);
    const year = mean((other) => other.year);
    const level = mean((other) => other[measure]);
    const spread = mean((other) => (other.year - year) ** 2);
    const slope =
      spread && mean((other) => (other.year - year) * (other[measure] - level)) / spread;
    return {
      year: row.year,
      value: row[measure],
      estimated: row[measure] == null,
      smoothed: Math.max(0, level + slope * (row.year - year)),
    };
  });
}

export const baseOf = (points, baseYear) =>
  points.find((point) => point.year === baseYear).smoothed;

// Rescale a series so its smoothed value in the base year is 1.
export function toIndex(points, baseYear) {
  const base = baseOf(points, baseYear);
  return points.map((point) => ({
    ...point,
    value: point.value == null ? null : point.value / base,
    smoothed: point.smoothed / base,
  }));
}
