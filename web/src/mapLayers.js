// Context that can be drawn over the county map. Each is a file of shapes the pipeline prepares
// from Census Bureau data; `file` is its name under data/.
export const MAP_LAYERS = [
  { id: "interstates", label: "Interstates", file: "nc_interstates.geojson" },
  { id: "urban", label: "Urban areas", file: "nc_urban_areas.geojson" },
];
