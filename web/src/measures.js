// What the map shades and the charts draw. Density is the default, and "Headcount and population"
// splits it into its two parts. The other three are shares of the workforce, which the source
// publishes for the state, each AHEC region and each county with at least five providers.
import { format, max } from "d3";

import { formatCount, formatDensity } from "./format.js";

// A share names two fields of a row: its percentage (pct) and the headcount behind it (count).
// name is what follows a percentage, as in "39.8% female". missing is the field with the number
// of providers who have no such record, and record is what that record is of. Age is on record
// for everyone.
export const MEASURES = [
  { id: "density", label: "Density", short: "Density" },
  { id: "headcount", label: "Headcount and population", short: "Headcount" },
  {
    id: "female",
    label: "Percent female",
    short: "Female",
    name: "female",
    pct: "femalePct",
    count: "femaleCount",
    missing: "sexMissing",
    record: "sex",
  },
  {
    id: "age65",
    label: "Percent 65 or older",
    short: "65 or older",
    name: "65 or older",
    pct: "age65Pct",
    count: "age65Count",
  },
  {
    id: "minority",
    label: "Percent underrepresented minority",
    short: "Minority",
    name: "underrepresented minority",
    pct: "minorityPct",
    count: "minorityCount",
    missing: "raceMissing",
    record: "race",
  },
];
export const DEFAULT_MEASURE = "density";
export const SHARES = MEASURES.filter((measure) => measure.pct);
// The share a measure id stands for, or null when it is density or the headcount split.
export const shareOf = (id) => SHARES.find((measure) => measure.id === id) ?? null;

const oneDecimal = format(",.1f");
export const formatPercent = (value) => `${oneDecimal(value)}%`;
const years = new Intl.ListFormat("en", { type: "conjunction" });
const yearsWith = (series, test) =>
  [...new Set(series.flatMap(({ rows }) => rows.filter(test).map((row) => row.year)))].sort();

// How the map, the trend chart and the county table read a measure off a row and word it:
//   field   the field of a row that holds the value
//   unit    what follows a number on an axis or in a legend
//   label   the measure in words
//   text    a row's value in words, including why it has none
//   detail  the lines of the map's tooltip for a county's row
//   note    the trend chart's footnote, from the lines it draws and the year in focus
export const DENSITY = {
  field: "density",
  unit: "",
  label: "Providers per 10,000 residents",
  text: (row) => formatDensity(row.density),
  detail: (row) => [
    `${formatDensity(row.density)} per 10,000`,
    `${formatCount(row.providers)} providers · ${formatCount(row.population)} residents`,
  ],
  // A year with a figure missing is one the source does not publish.
  note(series) {
    const unpublished = yearsWith(series, (row) => row.density == null);
    return unpublished.length
      ? `Counts for ${years.format(unpublished.map(String))} are not published.`
      : "Providers per 10,000 residents.";
  },
};

// Why a share is missing, by the status the pipeline gives the row.
const WITHHELD = {
  Suppressed: "fewer than 5 providers",
  "No providers": "no providers",
  "Not published": "not published",
};
// The share of providers without a record is mentioned from the first percentage, and above the
// second the footnote says to read the share with caution.
const [MENTION_FROM, CAUTION_FROM] = [1, 10];

export function shareValue(share) {
  const { pct, count, missing, record } = share;
  const onRecord = (row) => row.providers - (missing ? row[missing] : 0);
  const withheld = (row) => WITHHELD[row.profileStatus];
  return {
    field: pct,
    unit: "%",
    label: share.label,
    text: (row) => (row[pct] == null ? withheld(row) : formatPercent(row[pct])),
    detail: (row) =>
      row[pct] == null
        ? [`Share not shown: ${withheld(row)}`]
        : [
            `${formatPercent(row[pct])} ${share.name}`,
            `${formatCount(row[count])} of ${formatCount(onRecord(row))} ` +
              (record ? `with ${record} on record` : "providers"),
          ],
    // Kept to two short sentences, so the footnote takes no more room than the density one.
    note(series, year) {
      // The line with the most providers lacking a record in the year in focus.
      const gaps = series.map(({ rows }) => {
        const row = rows.find((entry) => entry.year === year);
        return row?.providers > 0 ? (row[missing] / row.providers) * 100 : 0;
      });
      const worst = missing ? max(gaps) : 0;
      const lead =
        worst >= MENTION_FROM
          ? `${record[0].toUpperCase()}${record.slice(1)} is missing for ` +
            `${series.length > 1 ? "up to " : ""}${formatPercent(worst)} in ${year}` +
            (worst > CAUTION_FROM ? ": read with caution." : ".")
          : `Share of ${record ? `those with ${record} on record` : "all providers"}.`;
      const unpublished = yearsWith(series, (row) => row.profileStatus === "Not published");
      return (
        lead +
        (unpublished.length ? ` Not published for ${years.format(unpublished.map(String))}.` : "")
      );
    },
  };
}
