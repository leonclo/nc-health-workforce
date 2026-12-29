// The years the page covers, as two thumbs on one track. The charts run from the first to the
// second; the map, table and figures report the second. The two are kept at least a year apart.
import "./YearRange.css";

export default function YearRange({ min, max, start, end, onStart, onEnd }) {
  // Where a thumb's center sits on the track, allowing for the thumb's own width (see the CSS).
  const at = (year) =>
    `calc(var(--thumb) / 2 + ${(year - min) / (max - min)} * (100% - var(--thumb)))`;
  return (
    <div className="year-range" role="group" aria-label="Years">
      <span>
        Years <output>{start}</output>–<output>{end}</output>
      </span>
      <div className="year-track">
        <i style={{ left: at(start), right: `calc(100% - (${at(end)}))` }} />
        <input
          type="range"
          className="year-start"
          aria-label="First year on the charts"
          min={min}
          max={max}
          value={start}
          onChange={(event) => onStart(Math.min(+event.target.value, end - 1))}
        />
        <input
          type="range"
          aria-label="Year shown"
          min={min}
          max={max}
          value={end}
          onChange={(event) => onEnd(Math.max(+event.target.value, start + 1))}
        />
      </div>
    </div>
  );
}
