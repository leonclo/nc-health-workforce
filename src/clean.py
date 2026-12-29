"""Turn the raw source files into tidy tables keyed on five-digit county FIPS codes."""

import json
import re

import geopandas as gpd
import pandas as pd
import shapely

from src import config
from src.acquire import sheps_file, sheps_region_file

METRO_MAX_RUCC = 3  # USDA codes 1-3 are metro counties, 4-9 are nonmetro.
# NAD83 / North Carolina, in metres: lengths, areas and distances are measured in this projection.
PROJECTED_CRS = "EPSG:32119"
# An urban area counts as inside the state only if at least this much of it is, in square metres.
MIN_URBAN_PART_M2 = 1_000_000
# How far a line or outline may move when it is simplified for the map layers, in metres.
DISPLAY_TOLERANCE_M = 250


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


def clip_to_state(layer: gpd.GeoDataFrame, counties: gpd.GeoDataFrame) -> gpd.GeoDataFrame:
    """The part of each feature that lies inside North Carolina, in the projected CRS."""
    state = counties.to_crs(PROJECTED_CRS).union_all()
    # Where a shape only touches the state line, clipping leaves stray points and lines: dropped.
    clipped = gpd.clip(layer.to_crs(PROJECTED_CRS), state, keep_geom_type=True)
    return clipped.sort_index().reset_index(drop=True)


def load_interstates(counties: gpd.GeoDataFrame) -> gpd.GeoDataFrame:
    """Interstate highways inside NC, one row per route, from the Census TIGER roads file."""
    roads = gpd.read_file(config.ROADS_FILE)
    interstates = roads[roads["RTTYP"] == "I"]
    # TIGER spells the routes "I- 40" and, once, "I- -285".
    route = interstates["FULLNAME"].str.replace(r"^I-[\s-]*", "I-", regex=True)
    routes = interstates.assign(route=route).dissolve("route").reset_index()
    routes["geometry"] = routes.geometry.line_merge()
    return clip_to_state(routes[["route", "geometry"]], counties)


def load_urban_areas(counties: gpd.GeoDataFrame) -> gpd.GeoDataFrame:
    """The parts inside NC of the 2020 Census urban areas of 50,000 people or more.

    population_2020 is that of the whole urban area, including any part in another state.
    """
    listed = json.loads(config.URBAN_POPULATION_FILE.read_text(encoding="utf-8"))["features"]
    population = pd.DataFrame([feature["attributes"] for feature in listed])
    population = population[population["POP100"] >= config.URBAN_MIN_POPULATION]
    areas = gpd.read_file(config.URBAN_AREAS_FILE).merge(
        population, left_on="GEOID20", right_on="GEOID", validate="one_to_one"
    )
    areas = areas.rename(columns={"GEOID20": "urban_area_id", "NAME20": "urban_area_name"})
    areas["population_2020"] = areas["POP100"].astype(int)
    columns = ["urban_area_id", "urban_area_name", "population_2020", "geometry"]
    inside = clip_to_state(areas[columns], counties).dissolve("urban_area_id", as_index=False)
    # An urban area of a neighbouring state can overlap the simplified state line by a sliver.
    return inside[inside.area >= MIN_URBAN_PART_M2].reset_index(drop=True)[columns]


def for_display(layer: gpd.GeoDataFrame) -> gpd.GeoDataFrame:
    """A layer simplified for drawing on the county map, in WGS 84.

    Outlines run clockwise, as in the county file: the site's map library (D3) reads a
    counterclockwise outline as everything outside the shape.
    """
    simplified = layer.copy()
    shapes = simplified.geometry.simplify(DISPLAY_TOLERANCE_M)
    simplified["geometry"] = shapely.orient_polygons(shapes.values, exterior_cw=True)
    return simplified.to_crs("EPSG:4326")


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
            # The make-up of each group as published: shares between 0 and 1, and how many
            # providers have no sex or race on record.
            "female_share": raw["percent_female"],
            "age_65_plus_share": raw["percent_age"],
            "underrepresented_minority_share": raw["percent_underrepresented"],
            "sex_missing_count": raw["sex_na"].astype("Int64"),
            "race_missing_count": raw["race_na"].astype("Int64"),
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


def clean_workforce_profile(sheps: pd.DataFrame, counties: pd.DataFrame) -> pd.DataFrame:
    """The published make-up of the workforce: one row per area, year and profession.

    An area is a county, an AHEC region or the state. Counties get their Census FIPS code and
    canonical name; the other areas keep the name Sheps gives them.
    """
    geography = sheps["geography_type"].replace({config.REGION_TYPE: "region"})
    rows = sheps.assign(geography_type=geography)
    is_county = rows["geography_type"] == "county"
    county_rows = add_county_fips(rows[is_county], counties).rename(columns={"county_name": "area"})
    other_rows = rows[~is_county].rename(columns={"region": "area"}).assign(county_fips=pd.NA)
    columns = [
        "geography_type",
        "area",
        "county_fips",
        "year",
        "profession",
        "provider_count",
        "female_share",
        "age_65_plus_share",
        "underrepresented_minority_share",
        "sex_missing_count",
        "race_missing_count",
    ]
    profile = pd.concat([county_rows[columns], other_rows[columns]])
    return profile.sort_values(["profession", "geography_type", "area", "year"], ignore_index=True)
