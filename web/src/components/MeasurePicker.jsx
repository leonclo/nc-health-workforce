// The measure filter as a folding group like the others: what the map shades and the charts draw.
import { MEASURES } from "../measures.js";
import { Group } from "./ComparePanel.jsx";

export default function MeasurePicker({ value, onChange }) {
  return (
    <Group
      title="Measure"
      info="Density is providers per 10,000 residents. Headcount and population draws the two it is made of. The three shares describe who is in the selected profession: the map shades each county by the share, the trend chart draws it in percent, and the growth chart sets that part of the workforce against the whole. Shares are published for the state, the AHEC regions and counties with at least 5 providers."
      state={MEASURES.find(({ id }) => id === value).short}
    >
      {MEASURES.map(({ id, label }) => (
        <label key={id} className="pick option">
          <input type="radio" name="measure" checked={id === value} onChange={() => onChange(id)} />
          {label}
        </label>
      ))}
    </Group>
  );
}
