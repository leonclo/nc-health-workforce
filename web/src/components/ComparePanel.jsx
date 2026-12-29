// The clickable comparison rows of the sidebar, in groups that fold away. ComparePanel at the
// bottom stacks the groups. Every group takes the same props: picks, onToggle and the years,
// plus the data it reads.
import { useMemo, useState } from "react";

import {
  areaKey,
  areaLabel,
  countyKey,
  countySeries,
  densityShortcuts,
  growthShortcuts,
  METRO_AREAS,
  pickDisabled,
  ALL,
  regionName,
  regionSeries,
  slotPicks,
  SLOTS,
  SPREAD,
} from "../comparisons.js";
import { formatDensity } from "../format.js";
import { formatPercent } from "../measures.js";
import "./ComparePanel.css";

const density = (value) => (value == null ? "—" : formatDensity(value));
const inYear = (rows, year) => rows.find((row) => row.year === year);
// The figure beside an area's name: its density, or the share of the workforce when one is the
// measure. A dash where there is none.
const figure = (row, share) =>
  share ? (row[share.pct] == null ? "—" : formatPercent(row[share.pct])) : density(row.density);

// One comparison: pressed while its line is on the charts, and marked with that line's color.
function PickButton({ picks, onToggle, pickKey, value, label, disabled }) {
  const pick = picks.find(({ key }) => key === pickKey);
  return (
    <button
      type="button"
      className="pick"
      aria-pressed={Boolean(pick)}
      disabled={disabled}
      onClick={() => onToggle(pickKey)}
    >
      <i style={{ background: pick?.color }} />
      <span>{label}</span>
      <strong>{value}</strong>
    </button>
  );
}

// The width an info text needs beside its icon: its own width in the CSS, with padding and air.
const TIP_ROOM = 260;

// An info icon (the Feather "info" glyph) that shows its text on hover or focus. A click or tap
// focuses it, and because it sits in a group's header, the click is kept from folding the group.
function Info({ text }) {
  // The text is placed against the window, because the sidebar would clip it: to the left of the
  // icon and level with it, or hung from the icon's bottom edge when the icon is low in the window.
  // Where there is no room on the left, as on a phone, it goes under or over the icon instead.
  const place = (event) => {
    const icon = event.currentTarget.getBoundingClientRect();
    const tip = event.currentTarget.lastElementChild;
    const { clientWidth, clientHeight } = document.documentElement;
    const low = icon.top > clientHeight / 2;
    const beside = icon.left > TIP_ROOM;
    const [top, bottom] = beside ? [icon.top, icon.bottom] : [icon.bottom + 6, icon.top - 6];
    tip.style.right = beside ? `${clientWidth - icon.left + 8}px` : "auto";
    tip.style.left = beside ? "auto" : `${icon.left}px`;
    tip.style.top = low ? "auto" : `${top}px`;
    tip.style.bottom = low ? `${clientHeight - bottom}px` : "auto";
  };
  return (
    <button
      type="button"
      className="info"
      aria-label={text}
      onClick={(event) => {
        event.preventDefault();
        event.currentTarget.focus();
      }}
      onMouseEnter={place}
      onFocus={place}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="10" />
        <line x1="12" y1="16" x2="12" y2="12" />
        <line x1="12" y1="8" x2="12.01" y2="8" />
      </svg>
      <span aria-hidden="true">{text}</span>
    </button>
  );
}

// A folding group of rows. Its header stays visible when folded, so it carries the group's state:
// the picks that are switched on inside it, as swatches in their line colors, or a line of text.
export function Group({ title, info, active = [], state, defaultOpen, children }) {
  return (
    <details className="compare-group" open={defaultOpen}>
      <summary>
        {info && <Info text={info} />}
        <span className="group-title">{title}</span>
        <span className="group-state">
          {state}
          {active.map(({ key, color }) => (
            <i key={key} style={{ background: color }} />
          ))}
        </span>
      </summary>
      <div className="picks">{children}</div>
    </details>
  );
}

// Shortcuts to three of the series { key, name, rows }: by density in the year in focus, and by
// growth over the years shown. Each picks the county or region it names.
function Shortcuts({ series, startYear, year, picks, onToggle, share }) {
  const sets = useMemo(
    () => [
      { caption: "Density", items: densityShortcuts(series, year), format: formatDensity },
      {
        caption: `Growth since ${startYear}`,
        items: growthShortcuts(series, startYear, year),
        format: (value) => `${value.toFixed(2)}×`,
      },
    ],
    [series, startYear, year],
  );
  return sets.map(
    ({ caption, items, format }) =>
      items.length > 0 && (
        <div key={caption} className="shortcuts">
          <span>{caption}</span>
          {items.map(({ label, key, name, value, tied }) => (
            <button
              key={label}
              type="button"
              className="shortcut"
              title={`${name}: ${format(value)}${tied > 1 ? `, one of ${tied} tied` : ""}`}
              aria-pressed={picks.some((pick) => pick.key === key)}
              disabled={Boolean(share)}
              onClick={() => onToggle(key)}
            >
              {label}
            </button>
          ))}
        </div>
      ),
  );
}

// A row for each named group of counties, showing its figure in the selected year.
function AreaCards({
  title,
  info,
  areas,
  label,
  areaTrends,
  year,
  picks,
  onToggle,
  oneArea,
  share,
  children,
  ...group
}) {
  const keys = areas.map(areaKey);
  const active = picks.filter(({ key }) => keys.includes(key));
  return (
    <Group title={title} info={info} active={active} {...group}>
      {areas.map((area) => (
        <PickButton
          key={area}
          picks={picks}
          onToggle={onToggle}
          pickKey={areaKey(area)}
          value={figure(inYear(areaTrends.get(area), year), share)}
          label={label(area)}
          disabled={pickDisabled(areaKey(area), oneArea, share)}
        />
      ))}
      {children}
    </Group>
  );
}

function MetroCards(props) {
  return (
    <AreaCards
      title="Metro and nonmetro"
      info="USDA Rural-Urban Continuum Codes, 2023. Each figure is total providers over total residents of the group, per 10,000."
      areas={METRO_AREAS}
      label={areaLabel}
      defaultOpen
      {...props}
    />
  );
}

function RegionCards({ regions, ...props }) {
  const { areaTrends } = props;
  const series = useMemo(() => regionSeries(regions, areaTrends), [regions, areaTrends]);
  return (
    <AreaCards
      title="AHEC regions"
      info="The nine NC Area Health Education Center regions, as published by the Sheps Center. Each figure is providers per 10,000 residents. The buttons below pick a region by its density, or by its growth over the years shown."
      areas={regions}
      label={regionName}
      {...props}
    >
      <Shortcuts series={series} {...props} />
    </AreaCards>
  );
}

// Which rows are switched off, while the charts draw one area or a share, is decided by pickDisabled.
function SpreadCard({ spread, year, picks, onToggle, oneArea, share }) {
  const { low, median, high } = inYear(spread, year);
  return (
    <Group
      title="Spread across counties"
      info="The first row adds the median county as a dotted line and shades the middle half of counties. The second draws every county as a faint line: click a line on a chart to compare that county, or right-click it to hide it. Every county counts once, whatever its population. While professions are compared, the second row draws the average county for each profession instead."
      active={picks.filter(({ key }) => key === SPREAD || key === ALL)}
    >
      <PickButton
        picks={picks}
        onToggle={onToggle}
        pickKey={SPREAD}
        value={density(median)}
        label={`Median county (middle half ${density(low)}–${density(high)})`}
        disabled={pickDisabled(SPREAD, oneArea, share)}
      />
      <PickButton
        picks={picks}
        onToggle={onToggle}
        pickKey={ALL}
        label="All counties"
        disabled={pickDisabled(ALL, oneArea, share)}
      />
    </Group>
  );
}

// A search box for adding any county, the slots that counties and regions share (one per line
// color), and shortcuts to three counties. A filled slot lets go of its pick.
function CountySlots(props) {
  const { countyRows, yearRows, areaTrends, year, picks, onToggle, share } = props;
  const [query, setQuery] = useState("");
  const series = useMemo(() => countySeries(countyRows), [countyRows]);
  // The box adds a county as soon as its whole name is typed or chosen from the list.
  const search = (text) => {
    const match = yearRows.find((row) => row.county.toLowerCase() === text.trim().toLowerCase());
    if (!match) return setQuery(text);
    if (!picks.some(({ key }) => key === countyKey(match.fips))) onToggle(countyKey(match.fips));
    setQuery("");
  };
  const slots = slotPicks(picks).map(({ key }) => {
    const [kind, id] = key.split(":");
    if (kind === "area")
      return { key, label: areaLabel(id), row: inYear(areaTrends.get(id), year) };
    const row = yearRows.find(({ fips }) => fips === id);
    return { key, label: row.county, row };
  });
  return (
    <Group
      title="Counties"
      info={`Up to ${SLOTS} counties or AHEC regions can be compared at once. Search here, or select a county on the map or in the table. The buttons below pick a county by its density, or by its growth over the years shown among counties that start with at least 10 providers.`}
      active={picks.filter(({ key }) => key.startsWith("county:"))}
    >
      <input
        type="search"
        className="county-search"
        list="county-names"
        placeholder="Add a county"
        aria-label="Add a county"
        value={query}
        onChange={(event) => search(event.target.value)}
      />
      <datalist id="county-names">
        {yearRows.map((row) => (
          <option key={row.fips} value={row.county} />
        ))}
      </datalist>
      {slots.map(({ key, label, row }) => (
        <PickButton
          key={key}
          picks={picks}
          onToggle={onToggle}
          pickKey={key}
          value={figure(row, share)}
          label={label}
        />
      ))}
      {Array.from({ length: SLOTS - slots.length }, (_, index) => (
        <div key={index} className="pick slot-empty">
          Empty
        </div>
      ))}
      <Shortcuts series={series} {...props} />
    </Group>
  );
}

export default function ComparePanel({ onClear, ...props }) {
  return (
    <div className="compare" role="group" aria-label="Compare with the state">
      <MetroCards {...props} />
      <SpreadCard {...props} />
      <RegionCards {...props} />
      <CountySlots {...props} />
      {props.picks.length > 0 && (
        <button type="button" className="compare-clear" onClick={onClear}>
          Clear comparisons
        </button>
      )}
    </div>
  );
}
