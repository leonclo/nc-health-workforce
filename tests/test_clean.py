import pandas as pd
import pytest

from src import clean

COUNTIES = pd.DataFrame(
    {
        "county_fips": ["37001", "37111", "37129"],
        "county_name": ["Alamance", "McDowell", "New Hanover"],
    }
)


def sheps_rows(**overrides) -> pd.DataFrame:
    """Two professions for one county-year, in the shape load_sheps returns."""
    rows = {
        "geography_type": ["county", "county"],
        "region": ["Alamance", "Alamance"],
        "year": [2020, 2020],
        "profession": ["Physician", "Dentist"],
        "provider_count": pd.array([pd.NA, 0], dtype="Int64"),
        "population": pd.array([pd.NA, 170_000], dtype="Int64"),
        "sheps_rate_per_10k": [None, 0.0],
    }
    return pd.DataFrame({**rows, **overrides})


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("Alamance", "alamance"),
        ("  New   Hanover County ", "new hanover"),
        ("MCDOWELL", "mcdowell"),
        ("St. Mary's County", "st marys"),
    ],
)
def test_normalize_county_name(raw, expected):
    assert clean.normalize_county_name(raw) == expected


def test_add_county_fips_matches_names_regardless_of_formatting():
    workforce = pd.DataFrame({"region": ["new hanover county", "Mcdowell", "Alamance"]})
    result = clean.add_county_fips(workforce, COUNTIES)
    assert result["county_fips"].tolist() == ["37129", "37111", "37001"]
    assert result["county_name"].tolist() == ["New Hanover", "McDowell", "Alamance"]


def test_add_county_fips_rejects_unknown_county():
    workforce = pd.DataFrame({"region": ["Alamance", "Atlantis"]})
    with pytest.raises(ValueError, match="Atlantis"):
        clean.add_county_fips(workforce, COUNTIES)


def test_unpublished_count_stays_missing_and_zero_stays_zero():
    result = clean.clean_county_workforce(sheps_rows(), COUNTIES).set_index("profession")
    assert pd.isna(result.loc["Physician", "provider_count"])
    assert result.loc["Physician", "data_status"] == "Not published"
    assert result.loc["Dentist", "provider_count"] == 0
    assert result.loc["Dentist", "data_status"] == "Reported"


def test_population_is_filled_from_the_same_county_year():
    result = clean.clean_county_workforce(sheps_rows(), COUNTIES)
    assert result["population"].tolist() == [170_000, 170_000]
    assert result["county_fips"].tolist() == ["37001", "37001"]


def test_conflicting_populations_are_rejected():
    conflicting = sheps_rows(population=pd.array([169_000, 170_000], dtype="Int64"))
    with pytest.raises(ValueError, match="Population differs"):
        clean.clean_county_workforce(conflicting, COUNTIES)


def test_state_totals_keep_only_state_rows():
    sheps = sheps_rows(geography_type=["state", "county"], region=["North Carolina", "Alamance"])
    totals = clean.clean_state_totals(sheps)
    assert totals["profession"].tolist() == ["Physician"]
    assert "region" not in totals.columns


def test_region_totals_keep_only_region_rows():
    sheps = sheps_rows(geography_type=["ahec", "county"], region=["Eastern", "Alamance"])
    totals = clean.clean_region_totals(sheps)
    assert totals["region"].tolist() == ["Eastern"]
    assert pd.isna(totals.loc[0, "provider_count"])
