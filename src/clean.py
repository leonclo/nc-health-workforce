"""Turn the raw source files into tidy tables keyed on five-digit county FIPS codes."""

import json
import re

import geopandas as gpd
import pandas as pd

from src import config
from src.acquire import sheps_file, sheps_region_file

METRO_MAX_RUCC = 3  # USDA codes 1-3 are metro counties, 4-9 are nonmetro.


def normalize_county_name(name: str) -> str:
    """Reduce a county name to a join key that ignores case, punctuation and 'County'."""
    key = re.sub(r"[.'’]", "", name.casefold())
    key = re.sub(r"\s+county$", "", key.strip())
    return re.sub(r"\s+", " ", key)


def load_counties() -> gpd.GeoDataFrame:
    """NC county boundaries with Census FIPS codes and names, in WGS 84."""
    counties = gpd.read_file(config.COUNTY_BOUNDARIES_FILE)
    counties = counties[counties["STATEFP"] == config.STATE_FIPS]
    counties = counties.rename(columns={"GEOID": "county_fips", "NAME": "county_name"})
    counties = counties[["county_fips", "county_name", "geometry"]].to_crs("EPSG:4326")
    return counties.sort_values("county_fips", ignore_index=True)


def load_rural_urban() -> pd.DataFrame:
    """USDA 2023 Rural-Urban Continuum Code and metro/nonmetro category for each NC county."""
    # The file is Latin-1 encoded and long: one row per county and attribute.
    raw = pd.read_csv(config.RUCC_FILE, dtype=str, encoding="latin-1")
    raw = raw[raw["State"] == config.STATE_ABBR]
    wide = raw.pivot(index="FIPS", columns="Attribute", values="Value").reset_index()
    codes = wide["RUCC_2023"].astype(int)
    return pd.DataFrame(
        {
            "county_fips": wide["FIPS"],
            "rucc_2023": codes,
            "rucc_description": wide["Description"],
            "rural_urban": codes.le(METRO_MAX_RUCC).map({True: "Metro", False: "Nonmetro"}),
        }
    )


def load_county_regions() -> pd.DataFrame:
    """The AHEC region Sheps assigns to each NC county."""
    features = json.loads(config.COUNTY_REGIONS_FILE.read_text(encoding="utf-8"))["features"]
    properties = pd.DataFrame([feature["properties"] for feature in features])
    return pd.DataFrame(
        {
            "county_fips": properties["FIPS_integ"].astype(str),
            "ahec_region": properties["ahec"],
        }
    )


def load_sheps() -> pd.DataFrame:
    """Every county, state and region row downloaded from the Sheps API, as published."""
    files = [path(pid) for path in (sheps_file, sheps_region_file) for pid in config.PROFESSIONS]
    frames = [pd.DataFrame(json.loads(file.read_text())) for file in files]
    raw = pd.concat(frames, ignore_index=True)
    return pd.DataFrame(
        {
            "geography_type": raw["type"],
            "region": raw["region"],
            "year": raw["year"],
            "profession": raw["profession_id"].map(config.PROFESSIONS),
            # Nullable integers keep "not published" (NA) distinct from a reported zero.
            "provider_count": raw["total"].astype("Int64"),
            "population": raw["population"].astype("Int64"),
            "sheps_rate_per_10k": raw["provider_rate"],
        }
    )


def add_county_fips(workforce: pd.DataFrame, counties: pd.DataFrame) -> pd.DataFrame:
    """Replace Sheps county names with Census FIPS codes and canonical names.

    Raises if any Sheps county has no Census match, so a renamed or misspelled
    county can never drop out of the analysis unnoticed.
    """
    crosswalk = counties[["county_fips", "county_name"]].assign(
        name_key=counties["county_name"].map(normalize_county_name)
    )
    keyed = workforce.assign(name_key=workforce["region"].map(normalize_county_name))
    merged = keyed.merge(crosswalk, on="name_key", how="left", validate="many_to_one")
    unmatched = merged.loc[merged["county_fips"].isna(), "region"].unique()
    if len(unmatched):
        raise ValueError(f"Counties without a Census FIPS match: {sorted(unmatched)}")
    return merged.drop(columns=["name_key", "region"])


def fill_population(county_rows: pd.DataFrame) -> pd.DataFrame:
    """Give every county-year its population, including rows with no provider count.

    Population is a property of the county and year, not of the profession, but Sheps
    leaves it blank wherever a provider count is not published. It is taken here from
    the professions that do report that county-year, never estimated.
    """
    reported = county_rows.dropna(subset=["population"])
    by_county_year = reported.groupby(["county_fips", "year"])["population"]
    if (by_county_year.nunique() > 1).any():
        raise ValueError("Population differs between professions for the same county-year.")
    population = by_county_year.first().reset_index()
    filled = county_rows.drop(columns="population").merge(
        population, on=["county_fips", "year"], how="left", validate="many_to_one"
    )
    return filled


def clean_county_workforce(sheps: pd.DataFrame, counties: pd.DataFrame) -> pd.DataFrame:
    """One row per county, year and profession, with FIPS codes and a data status flag."""
    county_rows = sheps[sheps["geography_type"] == "county"].drop(columns="geography_type")
    county_rows = fill_population(add_county_fips(county_rows, counties))
    county_rows["state"] = config.STATE_ABBR
    county_rows["data_status"] = (
        county_rows["provider_count"].isna().map({True: "Not published", False: "Reported"})
    )
    columns = [
        "county_fips",
        "county_name",
        "state",
        "year",
        "profession",
        "provider_count",
        "population",
        "sheps_rate_per_10k",
        "data_status",
    ]
    return county_rows[columns].sort_values(
        ["profession", "county_fips", "year"], ignore_index=True
    )


def clean_state_totals(sheps: pd.DataFrame) -> pd.DataFrame:
    """Statewide totals exactly as Sheps publishes them, kept for reconciliation."""
    state_rows = sheps[sheps["geography_type"] == "state"]
    columns = ["year", "profession", "provider_count", "population", "sheps_rate_per_10k"]
    return state_rows[columns].sort_values(["profession", "year"], ignore_index=True)


def clean_region_totals(sheps: pd.DataFrame) -> pd.DataFrame:
    """Totals for each AHEC region exactly as Sheps publishes them."""
    region_rows = sheps[sheps["geography_type"] == config.REGION_TYPE]
    columns = ["region", "year", "profession", "provider_count", "population", "sheps_rate_per_10k"]
    return region_rows[columns].sort_values(["profession", "region", "year"], ignore_index=True)
