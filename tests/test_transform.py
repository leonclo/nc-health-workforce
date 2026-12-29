import pandas as pd
import pytest

from src import transform


def make_panel(rows: list[tuple]) -> pd.DataFrame:
    """Build a minimal panel; rows are (fips, rural_urban, year, profession, count, population)."""
    panel = pd.DataFrame(
        rows,
        columns=[
            "county_fips",
            "rural_urban",
            "year",
            "profession",
            "provider_count",
            "population",
        ],
    )
    panel["county_name"] = "County " + panel["county_fips"]
    panel["provider_count"] = panel["provider_count"].astype("Int64")
    panel["population"] = panel["population"].astype("Int64")
    panel["providers_per_10k"] = transform.providers_per_10k(
        panel["provider_count"], panel["population"]
    )
    return panel


def test_providers_per_10k():
    density = transform.providers_per_10k(
        pd.Series([50, 0], dtype="Int64"), pd.Series([20_000, 5_000], dtype="Int64")
    )
    assert density.tolist() == [25.0, 0.0]


def test_density_is_missing_for_zero_or_unknown_population():
    density = transform.providers_per_10k(
        pd.Series([5, 5, pd.NA], dtype="Int64"), pd.Series([0, pd.NA, 1_000], dtype="Int64")
    )
    assert density.isna().all()


def test_pct_change():
    change = transform.pct_change(pd.Series([150, 50]), pd.Series([100, 100]))
    assert change.tolist() == [50.0, -50.0]


def test_pct_change_is_missing_from_a_zero_or_unknown_base():
    change = transform.pct_change(
        pd.Series([3, 3], dtype="Int64"), pd.Series([0, pd.NA], dtype="Int64")
    )
    assert change.isna().all()


def test_rural_urban_join_rejects_unclassified_county():
    workforce = pd.DataFrame({"county_fips": ["37001", "37003"]})
    rural_urban = pd.DataFrame(
        {"county_fips": ["37001"], "rucc_2023": [3], "rural_urban": ["Metro"]}
    )
    with pytest.raises(ValueError, match="37003"):
        transform.add_rural_urban(workforce, rural_urban)


def test_year_over_year_change():
    panel = make_panel(
        [
            ("37001", "Metro", 2000, "Dentist", 10, 10_000),
            ("37001", "Metro", 2001, "Dentist", 12, 12_000),
        ]
    )
    result = transform.add_year_over_year(panel).set_index("year")
    assert pd.isna(result.loc[2000, "provider_count_change_yoy"])
    assert result.loc[2001, "provider_count_change_yoy"] == 2
    assert result.loc[2001, "providers_per_10k_change_yoy"] == 0
    assert result.loc[2001, "workforce_growth_pct_yoy"] == 20
    assert result.loc[2001, "population_growth_pct_yoy"] == 20


def test_year_over_year_does_not_bridge_a_gap_in_the_series():
    panel = make_panel(
        [
            ("37001", "Metro", 2019, "Physician", 10, 10_000),
            ("37001", "Metro", 2020, "Physician", pd.NA, 10_000),
            ("37001", "Metro", 2021, "Physician", pd.NA, 10_000),
            ("37001", "Metro", 2022, "Physician", 14, 10_000),
            ("37001", "Metro", 2023, "Physician", 15, 10_000),
        ]
    )
    result = transform.add_year_over_year(panel).set_index("year")
    assert result.loc[[2020, 2021, 2022], "provider_count_change_yoy"].isna().all()
    assert result.loc[2023, "provider_count_change_yoy"] == 1


def test_change_summary_compares_workforce_and_population_growth():
    panel = make_panel(
        [
            ("37001", "Metro", 2000, "Dentist", 10, 10_000),
            ("37001", "Metro", 2025, "Dentist", 11, 20_000),
            ("37003", "Nonmetro", 2000, "Dentist", 0, 5_000),
            ("37003", "Nonmetro", 2025, "Dentist", 2, 4_000),
        ]
    )
    summary = transform.summarize_change(panel, periods=[(2000, 2025)]).set_index("county_fips")

    grew = summary.loc["37001"]
    assert grew["period"] == "2000-2025"
    assert grew["provider_count_change"] == 1
    assert grew["providers_per_10k_change"] == pytest.approx(5.5 - 10)
    assert grew["workforce_growth_pct"] == 10
    assert grew["population_growth_pct"] == 100
    assert grew["growth_gap_pct_pts"] == -90

    from_zero = summary.loc["37003"]
    assert from_zero["provider_count_change"] == 2
    assert pd.isna(from_zero["workforce_growth_pct"])
    assert pd.isna(from_zero["growth_gap_pct_pts"])


def test_aggregate_density_pools_counties_instead_of_averaging_their_rates():
    panel = make_panel(
        [
            ("37001", "Metro", 2025, "Dentist", 90, 90_000),
            ("37003", "Metro", 2025, "Dentist", 0, 10_000),
        ]
    )
    result = transform.aggregate_density(panel, ["year", "profession"]).iloc[0]
    assert result["provider_count"] == 90
    assert result["population"] == 100_000
    assert result["providers_per_10k"] == 9  # the unweighted mean of county rates would be 5
    assert result["n_counties"] == 2


def test_aggregate_density_counts_population_once_across_professions():
    panel = make_panel(
        [
            ("37001", "Metro", 2025, "Dentist", 10, 50_000),
            ("37001", "Metro", 2025, "Physician", 40, 50_000),
            ("37003", "Metro", 2025, "Dentist", 5, 50_000),
            ("37003", "Metro", 2025, "Physician", 45, 50_000),
        ]
    )
    result = transform.aggregate_density(panel, ["year"]).iloc[0]
    assert result["provider_count"] == 100
    assert result["population"] == 100_000
    assert result["providers_per_10k"] == 10


def test_aggregate_density_withholds_a_total_when_any_county_is_missing():
    panel = make_panel(
        [
            ("37001", "Metro", 2020, "Physician", 40, 50_000),
            ("37003", "Metro", 2020, "Physician", pd.NA, 50_000),
        ]
    )
    result = transform.aggregate_density(panel, ["year", "profession"]).iloc[0]
    assert pd.isna(result["provider_count"])
    assert pd.isna(result["providers_per_10k"])
    assert result["population"] == 100_000


def test_aggregate_trends_reports_state_and_rural_urban_groups():
    panel = make_panel(
        [
            ("37001", "Metro", 2025, "Dentist", 30, 60_000),
            ("37003", "Nonmetro", 2025, "Dentist", 10, 40_000),
        ]
    )
    trends = transform.aggregate_trends(panel).set_index("area")["providers_per_10k"]
    assert trends.to_dict() == {
        "Metro counties": 5.0,
        "Nonmetro counties": 2.5,
        "North Carolina": 4.0,
    }


def test_region_trends_add_density_and_keep_unpublished_years_missing():
    totals = pd.DataFrame(
        {
            "region": ["Eastern", "Eastern"],
            "year": [2019, 2020],
            "profession": ["Physician", "Physician"],
            "provider_count": pd.array([50, pd.NA], dtype="Int64"),
            "population": pd.array([100_000, pd.NA], dtype="Int64"),
            "sheps_rate_per_10k": [5.0, None],
        }
    )
    trends = transform.region_trends(totals)
    assert trends.loc[0, "providers_per_10k"] == 5.0
    assert pd.isna(trends.loc[1, "providers_per_10k"])


def make_profile(rows: list[tuple]) -> pd.DataFrame:
    """Rows are (count, female share, 65+ share, minority share, sex missing, race missing)."""
    profile = pd.DataFrame(
        rows,
        columns=[
            "provider_count",
            "female_share",
            "age_65_plus_share",
            "underrepresented_minority_share",
            "sex_missing_count",
            "race_missing_count",
        ],
    )
    for column in ["provider_count", "sex_missing_count", "race_missing_count"]:
        profile[column] = profile[column].astype("Int64")
    return profile.assign(
        geography_type="county",
        area="Alamance",
        county_fips="37001",
        year=2025,
        profession="Dentist",
    )


def test_segment_headcounts_use_the_providers_with_the_characteristic_on_record():
    # 200 providers, 8 with no race on record: 12.5% of the other 192 is 24, not 25.
    profile = transform.workforce_profile(make_profile([(200, 0.4, 0.1, 0.125, 0, 8)]))
    row = profile.iloc[0]
    assert (row["female_pct"], row["age_65_plus_pct"]) == (40.0, 10.0)
    assert row["underrepresented_minority_pct"] == 12.5
    assert (row["female_count"], row["age_65_plus_count"]) == (80, 20)
    assert row["underrepresented_minority_count"] == 24
    assert row["profile_status"] == "Reported"


def test_withheld_shares_stay_missing_and_say_why():
    profile = transform.workforce_profile(
        make_profile(
            [
                (4, None, None, None, 0, 0),
                (0, None, None, None, 0, 0),
                (pd.NA, None, None, None, pd.NA, pd.NA),
            ]
        )
    )
    assert profile["profile_status"].tolist() == ["Suppressed", "No providers", "Not published"]
    measures = profile.filter(regex="_pct$|_count$").drop(
        columns=["provider_count", "sex_missing_count", "race_missing_count"]
    )
    assert measures.isna().all().all()
