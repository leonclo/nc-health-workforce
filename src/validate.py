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
# Shares are published to four decimals, which is two decimals of a percentage.
SHARE_TOLERANCE = 0.005 + 1e-6
# Moran's I is stored to four decimals.
MORAN_TOLERANCE = 5e-5 + 1e-9
CLUSTER_LABELS = ["High-high", "Low-low", "High-low", "Low-high", "Not significant"]
# Generous bounding box for North Carolina in WGS 84: (min lon, min lat, max lon, max lat).
NC_BOUNDS = (-84.5, 33.7, -75.3, 36.7)


def load_outputs() -> dict:
    """Read the exported files back from disk, keeping FIPS codes as text."""

    def read(path):
        codes = {"county_fips": "string", "neighbor_fips": "string"}
        return pd.read_csv(path, dtype=codes).convert_dtypes()

    return {
        "panel": read(config.PANEL_FILE),
        "changes": read(config.CHANGE_SUMMARY_FILE),
        "trends": read(config.AGGREGATE_TRENDS_FILE),
        "state_totals": read(config.STATE_TOTALS_FILE),
        "regions": read(config.REGION_TRENDS_FILE),
        "profile": read(config.PROFILE_FILE),
        "spatial_summary": read(config.SPATIAL_SUMMARY_FILE),
        "spatial_clusters": read(config.SPATIAL_CLUSTERS_FILE),
        "neighbors": read(config.COUNTY_NEIGHBORS_FILE),
        "counties": gpd.read_file(config.COUNTIES_GEOJSON_FILE),
        "interstates": gpd.read_file(config.INTERSTATES_GEOJSON_FILE),
        "urban_areas": gpd.read_file(config.URBAN_AREAS_GEOJSON_FILE),
    }


def run_checks(
    panel: pd.DataFrame,
    changes: pd.DataFrame,
    trends: pd.DataFrame,
    state_totals: pd.DataFrame,
    regions: pd.DataFrame,
    profile: pd.DataFrame,
    spatial_summary: pd.DataFrame,
    spatial_clusters: pd.DataFrame,
    neighbors: pd.DataFrame,
    counties: gpd.GeoDataFrame,
    interstates: gpd.GeoDataFrame,
    urban_areas: gpd.GeoDataFrame,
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
    # A layer may reach a little past the simplified county outlines, but not past the state's box.
    layer_faults = 0
    for layer in (interstates, urban_areas):
        layer_faults += len(layer) == 0
        layer_faults += (~layer.is_valid | layer.is_empty | ~layer.within(box(*NC_BOUNDS))).sum()
        layer_faults += layer.crs is None or layer.crs.to_epsg() != 4326
    check(
        "map_layers_valid",
        layer_faults,
        "The interstate and urban area layers have valid shapes inside North Carolina, in WGS 84.",
    )
    check(
        "urban_areas_meet_population_threshold",
        (~(urban_areas["population_2020"] >= config.URBAN_MIN_POPULATION)).sum()
        + urban_areas["urban_area_id"].duplicated().sum(),
        "Every urban area in the layer appears once and has at least 50,000 people.",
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

    # Make-up of the workforce
    profile_key = ["geography_type", "area", "year", "profession"]
    published_counts = pd.concat(
        [
            panel.assign(geography_type="county", area=panel["county_name"]),
            regions.assign(geography_type="region", area=regions["region"]),
            state_totals.assign(geography_type="state", area=config.STATE_NAME),
        ]
    ).set_index(profile_key)["provider_count"]
    profile_rows = profile.drop_duplicates(profile_key).set_index(profile_key)
    profile_counts = profile_rows["provider_count"].reindex(published_counts.index)
    same_count = profile_counts.eq(published_counts).fillna(False) | (
        profile_counts.isna() & published_counts.isna()
    )
    check(
        "profile_matches_published_counts",
        (~same_count).sum() + abs(len(profile) - len(published_counts)),
        "The profile has exactly one row for every county, region and state count published.",
    )
    count = profile["provider_count"]
    expected_status = pd.Series("Reported", index=profile.index)
    expected_status[(count < config.PROFILE_MIN_PROVIDERS).fillna(False)] = "Suppressed"
    expected_status[(count == 0).fillna(False)] = "No providers"
    expected_status[count.isna()] = "Not published"
    segments = {
        "female": count - profile["sex_missing_count"],
        "age_65_plus": count,
        "underrepresented_minority": count - profile["race_missing_count"],
    }
    is_reported = profile["profile_status"] == "Reported"
    has_share = pd.concat([profile[f"{segment}_pct"].notna() for segment in segments], axis=1)
    has_count = pd.concat([profile[f"{segment}_count"].notna() for segment in segments], axis=1)
    check(
        "profile_missing_only_where_expected",
        (profile["profile_status"] != expected_status).sum()
        + has_share.ne(is_reported, axis=0).any(axis=1).sum()
        + has_count.ne(is_reported, axis=0).any(axis=1).sum(),
        "Shares are missing only for groups under 5 providers or years not published.",
    )
    out_of_bounds = 0
    not_reproduced = 0
    for segment, on_record in segments.items():
        pct, headcount = profile[f"{segment}_pct"], profile[f"{segment}_count"]
        out_of_bounds += (~pct.between(0, 100) & pct.notna()).sum()
        out_of_bounds += ((headcount < 0) | (headcount > on_record)).fillna(False).sum()
        recalculated = headcount.astype("Float64") / on_record.where(on_record > 0) * 100
        not_reproduced += (~((recalculated - pct).abs() <= SHARE_TOLERANCE))[is_reported].sum()
    check(
        "profile_shares_within_bounds",
        out_of_bounds,
        "Every share is between 0 and 100, and no segment exceeds the providers on record.",
    )
    check(
        "profile_counts_reproduce_shares",
        not_reproduced,
        "Each segment's headcount gives back the published share, to rounding.",
    )

    # Spatial statistics
    pairs = set(zip(neighbors["county_fips"], neighbors["neighbor_fips"], strict=True))
    known = set(panel["county_fips"])
    check(
        "neighbors_symmetric_and_complete",
        sum((b, a) not in pairs or a == b or a not in known for a, b in pairs)
        + len(known - set(neighbors["county_fips"]))
        + neighbors.duplicated().sum(),
        "Every county has a neighbor, and every pair of neighbors is listed both ways.",
    )
    context = counties[["urban_area_pct", "interstate_km"]]
    check(
        "county_context_within_bounds",
        (~context["urban_area_pct"].between(0, 100)).sum()
        + (~(context["interstate_km"] >= 0)).sum(),
        "Each county's urban share is 0 to 100 percent and its interstate length is not negative.",
    )
    # Moran's I again, by a different route: each county's deviation from the mean, times the
    # mean deviation of its neighbors, joined through the neighbor table.
    slice_key = ["year", "profession"]
    density = panel[[*slice_key, "county_fips", "providers_per_10k"]].copy()
    density["z"] = density["providers_per_10k"].astype("Float64") - density.groupby(slice_key)[
        "providers_per_10k"
    ].transform("mean")
    beside = neighbors.merge(
        density.rename(columns={"county_fips": "neighbor_fips", "z": "neighbor_z"})[
            [*slice_key, "neighbor_fips", "neighbor_z"]
        ],
        on="neighbor_fips",
    )
    lag = beside.groupby([*slice_key, "county_fips"])["neighbor_z"].mean().rename("lag")
    density = density.join(lag, on=[*slice_key, "county_fips"])
    slices = density.assign(cross=density["z"] * density["lag"], square=density["z"] ** 2)
    sums = slices.groupby(slice_key)[["cross", "square"]].sum(min_count=1)
    complete = density.groupby(slice_key)["providers_per_10k"].apply(lambda s: s.notna().all())
    expected_i = (sums["cross"] / sums["square"]).where(complete)
    stored = spatial_summary.drop_duplicates(slice_key).set_index(slice_key)
    stored_i = stored["morans_i"].reindex(expected_i.index)
    p_value = stored["p_value"].reindex(expected_i.index)
    matches = ((stored_i - expected_i).abs() <= MORAN_TOLERANCE).fillna(False) | (
        stored_i.isna() & expected_i.isna()
    )
    check(
        "morans_i_matches_data",
        (~matches).sum()
        + abs(len(spatial_summary) - len(expected_i))
        + (p_value.isna() != expected_i.isna()).sum()
        + (~p_value.dropna().between(0, 1, inclusive="right")).sum(),
        "Moran's I can be recalculated from the densities and the neighbor table.",
    )
    cluster_rows = spatial_clusters.drop_duplicates(KEY).set_index(KEY)
    label = cluster_rows["cluster"].reindex(panel.set_index(KEY).index)
    local_p = cluster_rows["local_p_value"].reindex(label.index)
    has_density = panel.set_index(KEY)["providers_per_10k"].notna()
    tested = expected_i.notna().reindex(pd.MultiIndex.from_frame(panel[slice_key])).to_numpy()
    flagged = (local_p <= config.SPATIAL_SIGNIFICANCE).fillna(False).to_numpy()
    counted = (
        spatial_clusters[spatial_clusters["cluster"].isin(["High-high", "Low-low"])]
        .groupby([*slice_key, "cluster"])
        .size()
        .unstack(fill_value=0)
        .reindex(stored.index, fill_value=0)
        .reindex(columns=["High-high", "Low-low"], fill_value=0)
    )
    stated = stored[["high_cluster_counties", "low_cluster_counties"]].fillna(0).to_numpy()
    check(
        "spatial_clusters_consistent",
        abs(len(spatial_clusters) - len(panel))
        + (label.notna().to_numpy() != tested).sum()
        + (~label.dropna().isin(CLUSTER_LABELS)).sum()
        + ((label != "Not significant").fillna(False).to_numpy() != (flagged & tested)).sum()
        + (counted.to_numpy() != stated).sum()
        + (tested & ~has_density.to_numpy()).sum(),
        "Each county has a local result wherever Moran's I exists, labelled only if significant.",
    )
    return pd.DataFrame(results)


if __name__ == "__main__":
    report = run_checks(**load_outputs())
    print(report.to_string(index=False))
    raise SystemExit(0 if report["passed"].all() else 1)
