"""Data quality checks on the processed outputs.

Run `python -m src.validate` to check the files in data/processed and data/geography.
"""

import geopandas as gpd
import numpy as np
import pandas as pd
from shapely.geometry import box

from src import config

KEY = ["county_fips", "year", "profession"]
# Sheps publishes rates rounded to two decimals, so a correct density can differ by 0.005.
RATE_TOLERANCE = 0.005 + 1e-6
# Stored densities are rounded to four decimals.
DENSITY_TOLERANCE = 5e-5 + 1e-9
# Count of nonmetro NC counties stated in the Sheps supply tool (July 2023 OMB delineation).
SHEPS_NONMETRO_COUNTIES = 55
# Generous bounding box for North Carolina in WGS 84: (min lon, min lat, max lon, max lat).
NC_BOUNDS = (-84.5, 33.7, -75.3, 36.7)


def load_outputs() -> dict:
    """Read the exported files back from disk, keeping FIPS codes as text."""

    def read(path):
        return pd.read_csv(path, dtype={"county_fips": "string"}).convert_dtypes()

    return {
        "panel": read(config.PANEL_FILE),
        "changes": read(config.CHANGE_SUMMARY_FILE),
        "trends": read(config.AGGREGATE_TRENDS_FILE),
        "state_totals": read(config.STATE_TOTALS_FILE),
        "regions": read(config.REGION_TRENDS_FILE),
        "counties": gpd.read_file(config.COUNTIES_GEOJSON_FILE),
    }


def run_checks(
    panel: pd.DataFrame,
    changes: pd.DataFrame,
    trends: pd.DataFrame,
    state_totals: pd.DataFrame,
    regions: pd.DataFrame,
    counties: gpd.GeoDataFrame,
) -> pd.DataFrame:
    """Run every check and return one row per check with its number of violations."""
    results = []

    def check(name: str, violations, description: str) -> None:
        results.append(
            {
                "check": name,
                "passed": int(violations) == 0,
                "violations": int(violations),
                "description": description,
            }
        )

    reported = panel[panel["provider_count"].notna()]
    n_years, n_professions = panel["year"].nunique(), panel["profession"].nunique()

    # Geographic identifiers and coverage
    check(
        "county_fips_valid",
        (~panel["county_fips"].str.fullmatch(rf"{config.STATE_FIPS}\d{{3}}")).sum(),
        "Every county FIPS code is five digits and starts with the NC state code.",
    )
    counties_per_slice = panel.groupby(["year", "profession"])["county_fips"].nunique()
    check(
        "county_coverage",
        (counties_per_slice != config.N_COUNTIES).sum(),
        "Every year and profession covers all 100 NC counties.",
    )
    attributes_per_county = panel.groupby("county_fips")[
        ["county_name", "rucc_2023", "rural_urban"]
    ].nunique()
    check(
        "county_attributes_consistent",
        (attributes_per_county != 1).any(axis=1).sum(),
        "Each county FIPS code has one name and one rural-urban classification.",
    )
    panel_names = panel.drop_duplicates("county_fips").set_index("county_fips")["county_name"]
    boundary_names = counties.set_index("county_fips")["county_name"]
    check(
        "counties_match_boundaries",
        len(panel_names.index.symmetric_difference(boundary_names.index))
        + (panel_names != boundary_names.reindex(panel_names.index)).sum(),
        "The data and the boundary file contain the same county codes and names.",
    )
    outside = ~counties.geometry.within(box(*NC_BOUNDS))
    check(
        "boundaries_valid",
        (len(counties) != config.N_COUNTIES)
        + (~counties.is_valid | counties.is_empty | outside).sum()
        + (counties.crs is None or counties.crs.to_epsg() != 4326),
        "The boundary file has 100 valid county shapes inside North Carolina, in WGS 84.",
    )
    check(
        "nonmetro_count_matches_sheps",
        abs(
            (panel.drop_duplicates("county_fips")["rural_urban"] == "Nonmetro").sum()
            - SHEPS_NONMETRO_COUNTIES
        ),
        "The number of nonmetro counties equals the 55 that Sheps reports.",
    )

    # Structure and completeness
    check(
        "unique_keys",
        panel.duplicated(KEY).sum(),
        "No county, year and profession combination appears more than once.",
    )
    check(
        "panel_complete",
        abs(len(panel) - config.N_COUNTIES * n_years * n_professions),
        "The panel has a row for every county, year and profession.",
    )
    required = [*KEY, "county_name", "state", "population", "rucc_2023", "rural_urban"]
    check(
        "no_missing_identifiers",
        panel[required].isna().any(axis=1).sum(),
        "Identifiers, population and rural-urban class are never missing.",
    )
    check(
        "missing_counts_flagged",
        (panel["provider_count"].isna() != (panel["data_status"] == "Not published")).sum(),
        "A provider count is missing only where data_status is 'Not published'.",
    )
    withheld = panel.groupby(["year", "profession"])["provider_count"].apply(
        lambda counts: counts.isna().sum()
    )
    unpublished_state = state_totals.set_index(["year", "profession"])["provider_count"].isna()
    check(
        "missing_counts_match_source",
        ((withheld == config.N_COUNTIES) != unpublished_state.reindex(withheld.index)).sum()
        + (~withheld.isin([0, config.N_COUNTIES])).sum(),
        "Counts are missing only for whole years that Sheps does not publish.",
    )

    # Values
    check(
        "counts_nonnegative",
        (reported["provider_count"] < 0).sum(),
        "No provider count is negative.",
    )
    check(
        "population_positive",
        (panel["population"] <= 0).sum(),
        "Every population denominator is greater than zero.",
    )
    population_per_county_year = panel.groupby(["county_fips", "year"])["population"].nunique()
    check(
        "population_consistent",
        (population_per_county_year != 1).sum(),
        "Each county-year has the same population in every profession.",
    )
    # A zero population is reported by population_positive; here it must only not crash.
    with np.errstate(divide="ignore", invalid="ignore"):
        expected_density = (
            reported["provider_count"].to_numpy(float)
            / reported["population"].to_numpy(float)
            * 1e4
        )
    density_error = np.abs(reported["providers_per_10k"].to_numpy(float) - expected_density)
    check(
        "density_correct",
        (~(density_error <= DENSITY_TOLERANCE)).sum()
        + panel.loc[panel["provider_count"].isna(), "providers_per_10k"].notna().sum(),
        "Density equals providers / population x 10,000 and is missing where the count is.",
    )
    check(
        "growth_undefined_only_from_zero",
        (
            changes["workforce_growth_pct"].isna()
            != (
                (changes["provider_count_start"].fillna(0) == 0)
                | changes["provider_count_end"].isna()
            )
        ).sum(),
        "Workforce growth is missing only where the starting count is zero or unpublished.",
    )

    # Reconciliation against published Sheps figures
    sheps_rate_error = (reported["providers_per_10k"] - reported["sheps_rate_per_10k"]).abs()
    check(
        "density_matches_sheps_county_rates",
        (~(sheps_rate_error <= RATE_TOLERANCE)).sum(),
        "Every county density matches the rate Sheps publishes, to rounding.",
    )
    published = state_totals.dropna(subset=["provider_count"]).set_index(["year", "profession"])
    county_sums = (
        reported.groupby(["year", "profession"])[["provider_count", "population"]]
        .sum()
        .reindex(published.index)
    )
    check(
        "county_sums_match_state_totals",
        (county_sums != published[["provider_count", "population"]]).any(axis=1).sum(),
        "County counts and populations sum to the published statewide totals.",
    )
    statewide = trends[trends["area"] == config.STATE_NAME].set_index(["year", "profession"])
    state_rate_error = (
        statewide["providers_per_10k"].reindex(published.index) - published["sheps_rate_per_10k"]
    ).abs()
    check(
        "pooled_density_matches_state_rates",
        (~(state_rate_error <= RATE_TOLERANCE)).sum(),
        "Pooled statewide density matches the published statewide rate, to rounding.",
    )
    totals = ["provider_count", "population"]
    region_sums = regions.groupby(["year", "profession"])[totals].sum().reindex(published.index)
    check(
        "region_sums_match_state_totals",
        (~region_sums.eq(published[totals]).fillna(False).all(axis=1)).sum(),
        "Regional counts and populations sum to the published statewide totals.",
    )
    county_regions = counties.set_index("county_fips")["ahec_region"]
    sums_by_region = (
        reported.assign(region=reported["county_fips"].map(county_regions))
        .groupby(["region", "year", "profession"])[totals]
        .sum()
    )
    published_regions = regions.dropna(subset=["provider_count"]).set_index(
        ["region", "year", "profession"]
    )[totals]
    check(
        "county_sums_match_region_totals",
        (~sums_by_region.reindex(published_regions.index).eq(published_regions))
        .fillna(True)
        .any(axis=1)
        .sum(),
        "Counties grouped by their AHEC region sum to the published regional totals.",
    )
    region_reported = regions[regions["provider_count"].notna()]
    region_rate_error = (
        region_reported["providers_per_10k"] - region_reported["sheps_rate_per_10k"]
    ).abs()
    check(
        "region_density_matches_sheps_rates",
        (~(region_rate_error <= RATE_TOLERANCE).fillna(False)).sum()
        + regions.loc[regions["provider_count"].isna(), "providers_per_10k"].notna().sum(),
        "Every regional density matches the rate Sheps publishes, to rounding.",
    )
    return pd.DataFrame(results)


if __name__ == "__main__":
    report = run_checks(**load_outputs())
    print(report.to_string(index=False))
    raise SystemExit(0 if report["passed"].all() else 1)
