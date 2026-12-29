"""Checks on the published data, and proof that each check catches the error it targets."""

import pandas as pd
import pytest

from src import validate

CHECKS = [
    "county_fips_valid",
    "county_coverage",
    "county_attributes_consistent",
    "counties_match_boundaries",
    "boundaries_valid",
    "map_layers_valid",
    "urban_areas_meet_population_threshold",
    "nonmetro_count_matches_sheps",
    "unique_keys",
    "panel_complete",
    "no_missing_identifiers",
    "missing_counts_flagged",
    "missing_counts_match_source",
    "counts_nonnegative",
    "population_positive",
    "population_consistent",
    "density_correct",
    "growth_undefined_only_from_zero",
    "density_matches_sheps_county_rates",
    "county_sums_match_state_totals",
    "pooled_density_matches_state_rates",
    "region_sums_match_state_totals",
    "county_sums_match_region_totals",
    "region_density_matches_sheps_rates",
    "profile_matches_published_counts",
    "profile_missing_only_where_expected",
    "profile_shares_within_bounds",
    "profile_counts_reproduce_shares",
    "neighbors_symmetric_and_complete",
    "county_context_within_bounds",
    "morans_i_matches_data",
    "spatial_clusters_consistent",
]


@pytest.fixture(scope="module")
def outputs() -> dict:
    return validate.load_outputs()


@pytest.fixture(scope="module")
def report(outputs) -> pd.DataFrame:
    return validate.run_checks(**outputs).set_index("check")


def test_every_check_is_listed(report):
    assert sorted(report.index) == sorted(CHECKS)


@pytest.mark.parametrize("check", CHECKS)
def test_published_data_passes(report, check):
    assert report.loc[check, "passed"], report.loc[check, "description"]


def test_expected_shape_of_published_panel(outputs):
    panel = outputs["panel"]
    assert panel["county_fips"].nunique() == 100
    assert panel["profession"].nunique() == 6
    assert (panel["year"].min(), panel["year"].max()) == (2000, 2025)
    assert len(panel) == 100 * 26 * 6


def set_cell(table, column, value, row=0):
    """Return a corruption that overwrites one cell of one output table."""

    def corrupt(outputs):
        frame = outputs[table]
        frame.loc[frame.index[row], column] = value

    return corrupt


def duplicate_first_row(outputs):
    outputs["panel"] = pd.concat([outputs["panel"], outputs["panel"].head(1)], ignore_index=True)


def drop_one_county(outputs):
    panel = outputs["panel"]
    outputs["panel"] = panel[panel["county_fips"] != "37001"]


def drop_one_boundary(outputs):
    outputs["counties"] = outputs["counties"].iloc[1:]


def empty_interstates(outputs):
    outputs["interstates"] = outputs["interstates"].iloc[:0]


def reclassify_one_county(outputs):
    panel = outputs["panel"]
    panel.loc[panel["county_fips"] == "37001", "rural_urban"] = "Nonmetro"


CORRUPTIONS = {
    "county_fips_valid": set_cell("panel", "county_fips", "3700"),
    "county_coverage": drop_one_county,
    "county_attributes_consistent": set_cell("panel", "county_name", "Alamance County"),
    "counties_match_boundaries": drop_one_boundary,
    "boundaries_valid": drop_one_boundary,
    "map_layers_valid": empty_interstates,
    "urban_areas_meet_population_threshold": set_cell("urban_areas", "population_2020", 49_999),
    "nonmetro_count_matches_sheps": reclassify_one_county,
    "unique_keys": duplicate_first_row,
    "panel_complete": drop_one_county,
    "no_missing_identifiers": set_cell("panel", "population", pd.NA),
    "missing_counts_flagged": set_cell("panel", "provider_count", pd.NA),
    "missing_counts_match_source": set_cell("panel", "provider_count", pd.NA),
    "counts_nonnegative": set_cell("panel", "provider_count", -1),
    "population_positive": set_cell("panel", "population", 0),
    "population_consistent": set_cell("panel", "population", 1),
    "density_correct": set_cell("panel", "providers_per_10k", 999.0),
    "growth_undefined_only_from_zero": set_cell("changes", "workforce_growth_pct", pd.NA),
    "density_matches_sheps_county_rates": set_cell("panel", "sheps_rate_per_10k", 999.0),
    "county_sums_match_state_totals": set_cell("state_totals", "provider_count", 1),
    "pooled_density_matches_state_rates": set_cell("state_totals", "sheps_rate_per_10k", 999.0),
    "region_sums_match_state_totals": set_cell("regions", "provider_count", 1),
    "county_sums_match_region_totals": set_cell("counties", "ahec_region", "Eastern"),
    "region_density_matches_sheps_rates": set_cell("regions", "sheps_rate_per_10k", 999.0),
    "profile_matches_published_counts": set_cell("profile", "provider_count", 1),
    "profile_missing_only_where_expected": set_cell("profile", "female_pct", pd.NA),
    "profile_shares_within_bounds": set_cell("profile", "female_pct", 101.0),
    "profile_counts_reproduce_shares": set_cell("profile", "female_count", 20),
    "neighbors_symmetric_and_complete": set_cell("neighbors", "neighbor_fips", "37199"),
    "county_context_within_bounds": set_cell("counties", "urban_area_pct", 101.0),
    "morans_i_matches_data": set_cell("spatial_summary", "morans_i", 0.9),
    "spatial_clusters_consistent": set_cell("spatial_clusters", "cluster", "Elsewhere"),
}


@pytest.mark.parametrize("check", CHECKS)
def test_check_catches_a_planted_error(outputs, check):
    corrupted = {name: table.copy() for name, table in outputs.items()}
    CORRUPTIONS[check](corrupted)
    report = validate.run_checks(**corrupted).set_index("check")
    assert not report.loc[check, "passed"]
