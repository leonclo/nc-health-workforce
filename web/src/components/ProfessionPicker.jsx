// The profession filter as a folding group like the comparison groups. The radio buttons choose
// the profession on the map, tiles and table. The square beside each name draws that profession
// on the charts as well, and the last row splits the chosen one into headcount and population.
import { professionColor } from "../comparisons.js";
import { Group } from "./ComparePanel.jsx";

export default function ProfessionPicker({
  professions,
  value,
  compared,
  headcount,
  onChange,
  onCompare,
  onHeadcount,
}) {
  const others = compared.filter((name) => name !== value);
  const drawn = (name) => others.length > 0 && (name === value || others.includes(name));
  return (
    <Group title="Profession" state={others.length ? `${value} +${others.length}` : value}>
      {professions.map((name) => (
        <div key={name} className="profession-row">
          <label className="pick option">
            <input
              type="radio"
              name="profession"
              checked={name === value}
              onChange={() => onChange(name)}
            />
            {name}
          </label>
          <button
            type="button"
            className="also"
            title="Compare on the charts"
            aria-label={`Compare ${name} on the charts`}
            aria-pressed={drawn(name)}
            disabled={name === value}
            onClick={() => onCompare(name)}
          >
            <i
              style={{ background: drawn(name) ? professionColor(professions, name) : undefined }}
            />
          </button>
        </div>
      ))}
      <button type="button" className="pick" aria-pressed={headcount} onClick={onHeadcount}>
        <i style={{ background: headcount ? "var(--ink)" : undefined }} />
        <span>Headcount and population</span>
      </button>
    </Group>
  );
}
