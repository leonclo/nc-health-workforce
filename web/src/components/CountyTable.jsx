import { descending } from "d3";

import { formatCount, formatDensity } from "../format.js";

// A click anywhere on a row picks its county. The county's name is a button, so the keyboard and
// screen readers can do the same: its click is the row's. share: the share of the workforce the
// map is shading, if any, as measures.js describes it. It gets a column of its own.
export default function CountyTable({ rows, selectedFips, onSelect, share }) {
  const ranked = [...rows].sort((a, b) => descending(a.density, b.density));

  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">Rank</th>
            <th scope="col">County</th>
            <th scope="col">Class</th>
            <th scope="col" className="numeric">
              Providers
            </th>
            <th scope="col" className="numeric">
              Residents
            </th>
            <th scope="col" className="numeric">
              Per 10,000
            </th>
            {share && (
              <th scope="col" className="numeric">
                {share.label}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {ranked.map((row, index) => (
            <tr
              key={row.fips}
              className={selectedFips.includes(row.fips) ? "selected" : undefined}
              onClick={() => onSelect(row.fips)}
            >
              <td>{row.density == null ? "–" : index + 1}</td>
              <th scope="row">
                <button type="button" aria-pressed={selectedFips.includes(row.fips)}>
                  {row.county}
                </button>
              </th>
              <td>{row.ruralUrban}</td>
              <td className="numeric">{formatCount(row.providers)}</td>
              <td className="numeric">{formatCount(row.population)}</td>
              <td className="numeric">{formatDensity(row.density)}</td>
              {share && <td className="numeric">{share.text(row)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
