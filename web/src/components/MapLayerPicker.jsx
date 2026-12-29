// The map layers as a folding group like the others: each row draws one layer over the county map.
import { MAP_LAYERS } from "../mapLayers.js";
import { Group } from "./ComparePanel.jsx";

export default function MapLayerPicker({ value, onToggle }) {
  return (
    <Group
      title="Map layers"
      info="Interstate highways, and the urban areas of 50,000 people or more as the 2020 Census drew them. Both come from the US Census Bureau and are drawn over the map for context. They change nothing on the charts."
      state={value.length ? `${value.length} on` : ""}
    >
      {MAP_LAYERS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          className="pick"
          aria-pressed={value.includes(id)}
          onClick={() => onToggle(id)}
        >
          <i style={{ background: value.includes(id) ? "var(--ink)" : undefined }} />
          <span>{label}</span>
        </button>
      ))}
    </Group>
  );
}
