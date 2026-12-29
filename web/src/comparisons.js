// Everything that decides which lines the two trend charts draw.
//
// The lines are one of three things (see chartLines at the bottom):
//   several areas for one profession: the state and every pick
//   several professions for one area, when more than one profession is selected. The area can
//     be the average county, which is what picking every county means in this view
//   headcount, population and their ratio, for one profession in one area
// With a share of the workforce as the measure (see measures.js), the first two draw that share.
//
// A "pick" is one comparison the reader has switched on: { key, color }. The key says what it is:
//   "area:<name>"    a group of counties: metro, nonmetro or an AHEC region
//   "county:<fips>"  a single county
//   "spread"         the median county, drawn with the middle half of counties as a band
//   "all"            every county, as faint lines behind the others
import { ascending, descending, greatest, group, mean, quantile, rollups } from "d3";

import { STATE } from "./data.js";
import { baseOf, smooth } from "./smoothing.js";

export const SPREAD = "spread";
export const ALL = "all";
// A pick of one county or one group of counties, as opposed to the two above.
const isArea = ({ key }) => key.includes(":");
export const METRO_AREAS = ["Metro counties", "Nonmetro counties"];
export const areaKey = (name) => `area:${name}`;
export const countyKey = (fips) => `county:${fips}`;

// Line colors. Each has a contrast of at least 3:1 against the page, and any two can be told
// apart with or without full color vision. No line is blue, because on the map blue already means
// density. Metro and nonmetro have the hues of the notebook and README charts, a shade darker.
const FIXED_COLORS = {
  [areaKey("Metro counties")]: "#02a181",
  [areaKey("Nonmetro counties")]: "#e86721",
  [SPREAD]: "#191919",
  [ALL]: "#8e8e8e",
};
// Handed out in this order to picked counties and regions. A pick keeps its color until it is
// removed, and the number of colors caps how many counties and regions show at once.
const POOL_COLORS = ["#af2f02", "#920d88", "#bd63c5", "#6a4ce2"];
export const SLOTS = POOL_COLORS.length;
// The picks that take one of those slots, oldest first.
export const slotPicks = (picks) => picks.filter(({ color }) => POOL_COLORS.includes(color));

const STATE_COLOR = "#666666";
const HEADCOUNT_COLOR = "#be8100";
// Every county at once is drawn faintly, in gray.
const CLOUD_COLOR = "#666666";
const RATIO_COLOR = "#191919";
// One color per profession, in the order the data lists them, for when professions are the lines.
const PROFESSION_COLORS = ["#e86721", "#02a181", "#6a4ce2", "#bd63c5", "#920d88", "#af2f02"];
export const professionColor = (professions, name) => PROFESSION_COLORS[professions.indexOf(name)];

// Sheps names most regions without the word AHEC ("Eastern") and one with it ("Wake AHEC").
export const regionName = (name) => name.replace(/ AHEC$/, "");
export const areaLabel = (name) => (METRO_AREAS.includes(name) ? name : `${regionName(name)} AHEC`);

// Switch a pick on or off. When every pool color is in use, a new pick replaces the oldest one.
export function togglePick(picks, key) {
  if (picks.some((pick) => pick.key === key)) return picks.filter((pick) => pick.key !== key);
  if (FIXED_COLORS[key]) return [...picks, { key, color: FIXED_COLORS[key] }];
  const pooled = picks.filter((pick) => POOL_COLORS.includes(pick.color));
  const free = POOL_COLORS.find((color) => !pooled.some((pick) => pick.color === color));
  if (free) return [...picks, { key, color: free }];
  const [oldest] = pooled;
  return [...picks.filter((pick) => pick !== oldest), { key, color: oldest.color }];
}

// A pick as text for a link, and back. A pick with a pool color carries the number of its color,
// as in "county:37135.1", so a shared view comes out in the same colors.
export const pickToText = ({ key, color }) =>
  POOL_COLORS.includes(color) ? `${key}.${POOL_COLORS.indexOf(color)}` : key;
// isKnown says whether a key names something in the data. Unknown and repeated keys are dropped,
// and a color that is missing or already taken is replaced by the next free one.
export function picksFromText(texts, isKnown) {
  return texts.reduce((picks, text) => {
    const [key, slot] = text.split(/\.(?=\d$)/);
    if (!isKnown(key) || picks.some((pick) => pick.key === key)) return picks;
    const color = !FIXED_COLORS[key] && POOL_COLORS[slot];
    const free = color && !picks.some((pick) => pick.color === color);
    return free ? [...picks, { key, color }] : togglePick(picks, key);
  }, []);
}

// With a second profession or the headcount split on, the charts draw one area at a time.
export const drawsOneArea = (profession, compared, headcount) =>
  headcount || compared.some((name) => name !== profession);
// In that case the spread has no place. A share of the workforce is published for the state, the
// regions and the counties only, so it has no spread, no every county at once, and no metro or
// nonmetro group.
const NO_SHARE = [SPREAD, ALL, ...METRO_AREAS.map(areaKey)];
export const pickDisabled = (key, oneArea, share) =>
  (oneArea && key === SPREAD) || (Boolean(share) && NO_SHARE.includes(key));
// Every county at once means two things there. Beside the headcount split it is drawn behind the
// one area, so it is switched on and off by itself. Between professions it stands in for the area,
// as the average county, so it and an area replace each other like two areas do.
export function toggleOnlyPick(picks, key, headcount) {
  if (key === ALL && headcount) return togglePick(picks, key);
  const kept = picks.filter((pick) => headcount && pick.key === ALL);
  return picks.some((pick) => pick.key === key) ? kept : [...kept, ...togglePick([], key)];
}
// The picks such a view keeps of those switched on before it: the latest that can be its area.
export const forOneArea = (picks, headcount) =>
  headcount
    ? [...picks.filter(({ key }) => key === ALL), ...picks.filter(isArea).slice(-1)]
    : picks.filter((pick) => isArea(pick) || pick.key === ALL).slice(-1);
// The picks a view can draw, of those switched on before it.
export function fitPicks(picks, { oneArea, headcount, share }) {
  const allowed = picks.filter(({ key }) => !pickDisabled(key, oneArea, share));
  return oneArea ? forOneArea(allowed, headcount) : allowed;
}

export const pickedFips = (picks) =>
  picks.filter(({ key }) => key.startsWith("county:")).map(({ key }) => key.slice(7));

// The counties each pick covers, for ringing on the map: [{ key, color, fips, level }].
// Picks that share a county get different levels, so their rings nest instead of overlapping:
// level 0 runs along the edge, each further level sits one ring-width further in. Larger groups
// take the outer levels, so a single county is always the innermost ring. extra holds further
// groups to ring that are not picks, as { key, color, fips }.
export function pickedOutlines(picks, boundaries, extra = []) {
  const counties = boundaries.features.map(({ properties }) => properties);
  const keysOf = (county) => [
    countyKey(county.county_fips),
    areaKey(county.ahec_region),
    areaKey(`${county.rural_urban} counties`),
  ];
  const picked = picks
    .map(({ key, color }) => {
      const members = counties.filter((county) => keysOf(county).includes(key));
      return { key, color, fips: new Set(members.map((county) => county.county_fips)) };
    })
    .filter(({ fips }) => fips.size > 0);
  const outlines = [...picked, ...extra.map((group) => ({ ...group }))].sort(
    (a, b) => b.fips.size - a.fips.size,
  );
  outlines.forEach((outline, index) => {
    const overlapping = outlines
      .slice(0, index)
      .filter((other) => [...outline.fips].some((fips) => other.fips.has(fips)));
    const taken = overlapping.map((other) => other.level);
    outline.level = 0;
    while (taken.includes(outline.level)) outline.level += 1;
  });
  return outlines;
}

// For each year: the median county and the 25th and 75th percentiles of the county densities.
// Unweighted, so every county counts once whatever its population. Null where not published.
export function countySpread(countyRows) {
  return rollups(
    countyRows,
    (rows) => rows.map((row) => row.density),
    (row) => row.year,
  )
    .map(([year, densities]) => ({
      year,
      low: quantile(densities, 0.25) ?? null,
      median: quantile(densities, 0.5) ?? null,
      high: quantile(densities, 0.75) ?? null,
    }))
    .sort((a, b) => ascending(a.year, b.year));
}

// The average county: the mean of the county densities in each year, every county counting once.
// Null in a year with nothing published.
function averageCounty(countyRows) {
  return rollups(
    countyRows,
    (rows) => mean(rows, (row) => row.density) ?? null,
    (row) => row.year,
  )
    .map(([year, density]) => ({ year, density }))
    .sort((a, b) => ascending(a.year, b.year));
}

// Each county of a profession as a series { key, name, rows }, and each region likewise.
export const countySeries = (countyRows) =>
  [...group(countyRows, (row) => row.fips)].map(([fips, rows]) => ({
    key: countyKey(fips),
    name: rows[0].county,
    rows,
  }));
export const regionSeries = (regions, areaTrends) =>
  regions.map((area) => ({
    key: areaKey(area),
    name: regionName(area),
    rows: areaTrends.get(area),
  }));

// Growth is ranked only for a series with at least this many providers when the stretch starts.
// Below it, one provider arriving or leaving is a large multiple.
const MIN_PROVIDERS = 10;

// How many times over a series grew between two years, read off its smoothed curve, so it is
// where the series' line ends on the growth chart. Null for a series too small to rank.
function growthOver(rows, startYear, year) {
  // Where the first year is unpublished, the last published count before it stands in.
  const start = greatest(
    rows.filter((row) => row.year <= startYear && row.providers != null),
    (row) => row.year,
  );
  if (!(start?.providers >= MIN_PROVIDERS)) return null;
  const points = smooth(rows);
  const base = baseOf(points, startYear);
  return base > 0 ? baseOf(points, year) / base : null;
}

// The first, middle-ranked and last of the series by a value, as shortcuts for picking one.
function threeOf(series, valueOf, labels) {
  const ranked = series
    .map((entry) => ({ key: entry.key, name: entry.name, value: valueOf(entry.rows) }))
    .filter((entry) => entry.value != null)
    .sort((a, b) => descending(a.value, b.value) || ascending(a.name, b.name));
  if (!ranked.length) return [];
  const last = ranked.filter((entry) => entry.value === ranked.at(-1).value);
  // tied: how many series share the last value, of which the first by name is offered.
  const chosen = [
    ranked[0],
    ranked[Math.floor(ranked.length / 2)],
    { ...last[0], tied: last.length },
  ];
  return chosen.map((entry, index) => ({ ...entry, label: labels[index] }));
}

// By density in one year, and by growth from one year to another.
export const densityShortcuts = (series, year) =>
  threeOf(series, (rows) => rows.find((row) => row.year === year).density, [
    "Highest",
    "Middle",
    "Lowest",
  ]);
export const growthShortcuts = (series, startYear, year) =>
  threeOf(series, (rows) => growthOver(rows, startYear, year), ["Fastest", "Middle", "Slowest"]);

// The lines to draw for the picks, each { name, color, rows: [{ year, density }], dashed }.
function pickedSeries(picks, { areaTrends, countyRows, spread }) {
  const drawn = picks.filter((pick) => isArea(pick) || pick.key === SPREAD);
  return drawn.map(({ key, color }) => {
    const [kind, id] = key.split(":");
    if (kind === "area") return { name: areaLabel(id), color, rows: areaTrends.get(id) };
    if (kind === "county") {
      const rows = countyRows.filter((row) => row.fips === id);
      return { name: `${rows[0].county} County`, color, rows };
    }
    const rows = spread.map(({ year, median }) => ({ year, density: median }));
    return { name: "Median county", color, rows, dashed: true };
  });
}

// One profession's yearly rows for the state, or for the county or group of counties in a pick.
function areaRows(data, profession, pick) {
  if (!pick) return data.stateTrends.get(profession);
  const [kind, id] = pick.key.split(":");
  if (kind === "area") return data.areaTrends.get(profession).get(id);
  return data.byProfession.get(profession).filter((row) => row.fips === id);
}

const capitalized = (text) => text[0].toUpperCase() + text.slice(1);

// The charts for a share of the workforce, from the lines the density view would draw. The trend
// chart draws the share itself. On the growth chart each line becomes two: the headcount of the
// segment, and thinner and lighter behind it the whole group, so the gap that opens between the
// two is the share changing. noun says who is counted, and lead is put before both subtitles.
function shareCharts(lines, share, noun, lead = "") {
  const whole = lines.map((entry) => ({
    ...entry,
    name: `${entry.name}, all`,
    measure: "providers",
    light: true,
  }));
  const segment = lines.map((entry) => ({ ...entry, measure: share.count }));
  return {
    growth: {
      lines: [...whole, ...segment],
      background: [],
      hint: capitalized(`${lead}${share.name} and all ${noun}`),
      lightLabel: `All ${noun}`,
    },
    trend: {
      lines,
      background: [],
      hint: capitalized(`${lead || `${noun}: `}${share.label.toLowerCase()}`),
    },
    band: null,
  };
}

// What the two charts draw, each as { lines, background, hint }, plus the trend chart's band.
// lines are { name, color, rows, dashed, measure, light }, where measure names the field of the
// rows to plot when it is not density, and light marks a line drawn thinner and lighter than the
// rest, which lightLabel then names in the legend. background is every county at once, to draw
// faintly behind the lines: a list of { name, label, color, measure, counties }, with the rows of
// each county. hint is the chart's subtitle. hidden: the counties, by FIPS code, left out of that
// background. share: the share of the workforce to draw in place of density, if any.
export function chartLines(view) {
  const { data, profession, compared, headcount, share, spread, hidden } = view;
  const oneArea = drawsOneArea(profession, compared, headcount);
  const picks = fitPicks(view.picks, { oneArea, headcount, share });
  const picked = (wanted) => picks.some(({ key }) => key === wanted);
  const counties = [...group(data.byProfession.get(profession), (row) => row.fips)]
    .filter(([fips]) => !hidden.includes(fips))
    .map(([, rows]) => rows);
  const everyCounty = [{ name: "All counties", color: CLOUD_COLOR, counties }];

  if (!oneArea) {
    const lines = [
      { name: STATE, color: STATE_COLOR, rows: data.stateTrends.get(profession) },
      ...pickedSeries(picks, {
        areaTrends: data.areaTrends.get(profession),
        countyRows: data.byProfession.get(profession),
        spread,
      }),
    ];
    if (share) return shareCharts(lines, share, `${profession.toLowerCase()}s`);
    const chart = {
      lines,
      background: picked(ALL) ? everyCounty : [],
      hint: `${profession}s per 10,000 residents`,
    };
    return { growth: chart, trend: chart, band: picked(SPREAD) ? spread : null };
  }

  const pick = picks.filter(isArea).at(-1);
  const rows = areaRows(data, profession, pick);
  const areaName = () => (rows[0].county ? `${rows[0].county} County` : areaLabel(rows[0].area));
  const area = pick ? areaName() : STATE;
  const trendHint = `${area}: per 10,000 residents`;

  if (headcount) {
    // Density is headcount over population, so on the growth chart's log axis the gap between
    // the first two lines is the third. Only the third has the trend chart's unit.
    const ratio = { name: `${profession}s per 10,000 residents`, color: RATIO_COLOR, rows };
    const growth = [
      { name: `${profession}s`, color: HEADCOUNT_COLOR, rows, measure: "providers" },
      { name: "Population", color: STATE_COLOR, rows, measure: "population" },
      ratio,
    ];
    // Behind them, every county's headcount and every county's population as two fans.
    const fans = [
      {
        name: `${profession}s, all counties`,
        label: `${profession.toLowerCase()}s`,
        color: HEADCOUNT_COLOR,
        measure: "providers",
        counties,
      },
      {
        name: "Population, all counties",
        label: "population",
        color: CLOUD_COLOR,
        measure: "population",
        counties,
      },
    ];
    return {
      growth: {
        lines: growth,
        background: picked(ALL) ? fans : [],
        hint: `${area}: headcount and population`,
      },
      trend: { lines: [ratio], background: picked(ALL) ? everyCounty : [], hint: trendHint },
      band: null,
    };
  }

  // Between professions, every county at once is drawn as one line each: the average county.
  const averaged = picked(ALL);
  const lines = data.professions
    .filter((name) => name === profession || compared.includes(name))
    .map((name) => ({
      name,
      color: professionColor(data.professions, name),
      rows: averaged ? averageCounty(data.byProfession.get(name)) : areaRows(data, name, pick),
    }));
  if (share) return shareCharts(lines, share, "providers", `${area}: `);
  const hint = averaged ? "Average county: per 10,000 residents" : trendHint;
  const chart = { lines, background: [], hint };
  return { growth: chart, trend: chart, band: null };
}
