// The findings shown as cards under the charts. Each has a title, the profession it is about, and
// a build(data) function that returns what is needed to show it:
//   text       the finding in words, with every number worked out here from the data
//   focus      the chart that shows it best, "growth" or "trend", which is highlighted
//   picks      comparison keys to switch on (see comparisons.js)
//   compared   optional other professions to draw beside this one
//   headcount  optional: split the profession into headcount, population and their ratio
//   startYear  optional first year of the charts, when it is not the first year of the data
//   highlight  optional group of counties to ring on the map, as { key, color, fips }
import { descending, format, least, median } from "d3";

import { ALL, areaKey, countyKey, METRO_AREAS, SPREAD } from "./comparisons.js";
import { formatDensity } from "./format.js";

// The shorter of the two periods in the pipeline's county change summary.
const RECENT = "2015-2025";
const [RECENT_START, RECENT_END] = RECENT.split("-").map(Number);
const HIGHLIGHT_COLOR = "#ee7fac";

const signed = format("+.1f");
const percent = (value) => `${signed(value)}%`;
const ratio = format(".1f");
const listed = (items) => new Intl.ListFormat("en-GB").format(items);
const plural = (profession) => `${profession.toLowerCase()}s`;
const inYear = (rows, year) => rows.find((row) => row.year === year);
const span = (data) => [data.years[0], data.years.at(-1)];

export const FINDINGS = [
  {
    id: "variation",
    title: "Density varies enormously between counties",
    profession: "Physician",
    build(data) {
      const [, last] = span(data);
      const reported = (profession) =>
        data.byProfession.get(profession).filter((row) => row.year === last && row.density != null);
      const withNone = (profession) => reported(profession).filter((row) => !row.providers).length;
      const physicians = reported("Physician").sort((a, b) => descending(a.density, b.density));
      const [highest, lowest] = [physicians[0], physicians.at(-1)];
      const atLowest = physicians.filter((row) => row.density === lowest.density);
      const statewide = inYear(data.stateTrends.get("Physician"), last).density;
      const typical = median(physicians, (row) => row.density);
      return {
        focus: "trend",
        picks: [ALL, SPREAD, countyKey(highest.fips)],
        text:
          `In ${last}, physicians per 10,000 residents ranged from ${formatDensity(lowest.density)} ` +
          `(${listed(atLowest.map((row) => row.county))}) to ${formatDensity(highest.density)} ` +
          `(${highest.county} County). The median county had ${formatDensity(typical)}, against ` +
          `${formatDensity(statewide)} statewide. ${withNone("Psychologist")} counties had no ` +
          `psychologist and ${withNone("Dentist")} had no dentist with a primary practice there.`,
      };
    },
  },
  {
    id: "growth",
    title: "Statewide density rose for every profession",
    profession: "Physician",
    build(data) {
      const [first, last] = span(data);
      const professions = data.professions.map((name) => {
        const rows = data.stateTrends.get(name);
        return { name, from: inYear(rows, first).density, to: inYear(rows, last).density };
      });
      const rose = professions.filter(({ from, to }) => to > from).length;
      const changes = professions.map(
        ({ name, from, to }) => `${plural(name)} ${formatDensity(from)} to ${formatDensity(to)}`,
      );
      return {
        focus: "growth",
        picks: [],
        compared: data.professions.filter((name) => name !== "Physician"),
        text:
          `Statewide providers per 10,000 residents rose for ${rose} of ${professions.length} ` +
          `professions between ${first} and ${last}: ${listed(changes)}.`,
      };
    },
  },
  {
    id: "uneven",
    title: "Change was uneven",
    profession: "Physician",
    build(data) {
      const changes = data.changes
        .get("Physician")
        .get(RECENT)
        .filter((row) => row.densityChange != null)
        .sort((a, b) => descending(a.densityChange, b.densityChange));
      const label = (row) => `${row.county} (${signed(row.densityChange)})`;
      return {
        focus: "trend",
        startYear: RECENT_START,
        picks: [countyKey(changes[0].fips), countyKey(changes.at(-1).fips)],
        text:
          `Between ${RECENT_START} and ${RECENT_END}, physicians per 10,000 residents rose most in ` +
          `${listed(changes.slice(0, 3).map(label))} and fell most in ` +
          `${listed(changes.slice(-3).reverse().map(label))}.`,
      };
    },
  },
  {
    id: "gap",
    title: "The metro–nonmetro gap widened",
    profession: "Physician",
    build(data) {
      const [first, last] = span(data);
      const density = (profession, area, year) =>
        inYear(data.areaTrends.get(profession).get(area), year).density;
      // Compared as displayed, to one decimal, so a ratio that reads the same counts as steady.
      const gap = (profession, year) =>
        ratio(
          density(profession, METRO_AREAS[0], year) / density(profession, METRO_AREAS[1], year),
        );
      const widened = data.professions.filter((name) => +gap(name, last) > +gap(name, first));
      const others = data.professions
        .filter((name) => !widened.includes(name))
        .map((name) => `for ${plural(name)} it was ${gap(name, first)} and ${gap(name, last)}`);
      return {
        focus: "growth",
        picks: METRO_AREAS.map(areaKey),
        text:
          `The gap between metro and nonmetro counties widened for ${widened.length} of ` +
          `${data.professions.length} professions between ${first} and ${last}. Metro physician ` +
          `density was ${gap("Physician", first)} times the nonmetro figure in ${first} and ` +
          `${gap("Physician", last)} times in ${last}` +
          (others.length ? `; ${listed(others)}.` : "."),
      };
    },
  },
  {
    id: "outgrown",
    title: "Population outgrew the physician workforce in many counties",
    profession: "Physician",
    build(data) {
      const outgrown = data.changes
        .get("Physician")
        .get(RECENT)
        .filter((row) => row.densityChange < 0);
      const count = (test) => outgrown.filter(test).length;
      const slower = outgrown.filter((row) => row.providersChange > 0);
      // The example is the county where physicians rose yet fell furthest behind population.
      const example = least(slower, (row) => row.growthGap);
      return {
        focus: "growth",
        startYear: RECENT_START,
        headcount: true,
        picks: [countyKey(example.fips)],
        highlight: {
          key: "finding",
          color: HIGHLIGHT_COLOR,
          fips: new Set(outgrown.map((row) => row.fips)),
        },
        text:
          `In ${outgrown.length} counties, ringed on the map, physicians per 10,000 residents fell ` +
          `between ${RECENT_START} and ${RECENT_END}: ${count((row) => row.ruralUrban === "Nonmetro")} ` +
          `nonmetro and ${count((row) => row.ruralUrban === "Metro")} metro. In ` +
          `${count((row) => row.providersChange < 0)} the number of physicians fell, in ` +
          `${count((row) => row.providersChange === 0)} it stayed the same, and in ` +
          `${slower.length} it rose but population rose faster, as in ${example.county} County ` +
          `(physicians ${percent(example.workforceGrowth)}, population ` +
          `${percent(example.populationGrowth)}).`,
      };
    },
  },
];
