"""Run the whole pipeline: download, clean, transform, export and validate.

Usage: python -m src.pipeline [--refresh]
"""

import argparse

from src import clean, config, spatial, transform, validate
from src.acquire import acquire


def export(tables: dict, layers: dict) -> None:
    """Write the processed tables as CSV and the map layers as GeoJSON."""
    config.PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    config.GEOGRAPHY_DIR.mkdir(parents=True, exist_ok=True)
    for path, table in tables.items():
        table.to_csv(path, index=False, lineterminator="\n")
    for path, layer in layers.items():
        path.unlink(missing_ok=True)
        layer.to_file(path, driver="GeoJSON", COORDINATE_PRECISION=5)


def run(refresh: bool = False) -> None:
    acquire(refresh=refresh)

    counties = clean.load_counties()
    rural_urban = clean.load_rural_urban()
    sheps = clean.load_sheps()
    workforce = clean.clean_county_workforce(sheps, counties)

    panel = transform.build_panel(workforce, rural_urban)
    interstates = clean.load_interstates(counties)
    urban_areas = clean.load_urban_areas(counties)
    neighbors = spatial.county_neighbors(counties)
    spatial_summary, spatial_clusters = spatial.density_clustering(panel, neighbors)
    tables = {
        config.PANEL_FILE: panel,
        config.CHANGE_SUMMARY_FILE: transform.summarize_change(panel),
        config.AGGREGATE_TRENDS_FILE: transform.aggregate_trends(panel),
        config.STATE_TOTALS_FILE: clean.clean_state_totals(sheps),
        config.REGION_TRENDS_FILE: transform.region_trends(clean.clean_region_totals(sheps)),
        config.PROFILE_FILE: transform.workforce_profile(
            clean.clean_workforce_profile(sheps, counties)
        ),
        config.SPATIAL_SUMMARY_FILE: spatial_summary,
        config.SPATIAL_CLUSTERS_FILE: spatial_clusters,
        config.COUNTY_NEIGHBORS_FILE: neighbors,
    }
    # County attributes travel with the boundaries: rural-urban class, AHEC region, and how
    # much of the county is urban and crossed by an interstate.
    context = spatial.county_context(counties, interstates, urban_areas)
    for attributes in (rural_urban, clean.load_county_regions(), context):
        counties = counties.merge(attributes, on="county_fips", validate="one_to_one")
    layers = {
        config.COUNTIES_GEOJSON_FILE: counties,
        config.INTERSTATES_GEOJSON_FILE: clean.for_display(interstates),
        config.URBAN_AREAS_GEOJSON_FILE: clean.for_display(urban_areas),
    }
    export(tables, layers)

    # Validate the files as written, so the checks cover exactly what gets published.
    report = validate.run_checks(**validate.load_outputs())
    report.to_csv(config.VALIDATION_REPORT_FILE, index=False, lineterminator="\n")
    print(report[["check", "passed", "violations"]].to_string(index=False))
    if not report["passed"].all():
        raise SystemExit("Validation failed: see the checks marked False above.")
    print(f"\n{len(panel):,} rows written to {config.PANEL_FILE.relative_to(config.ROOT)}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--refresh", action="store_true", help="download the sources again")
    run(refresh=parser.parse_args().refresh)
