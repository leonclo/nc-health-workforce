"""Paths, source URLs and analysis scope shared by every pipeline step."""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "data" / "raw"
PROCESSED_DIR = ROOT / "data" / "processed"
GEOGRAPHY_DIR = ROOT / "data" / "geography"

STATE_FIPS = "37"
STATE_ABBR = "NC"
STATE_NAME = "North Carolina"
N_COUNTIES = 100

# NC Health Professions Data System profession ids, as listed in the API's specialties.csv.
PROFESSIONS = {
    "023": "Physician",
    "076": "Physician Assistant",
    "016": "Nurse Practitioner",
    "132": "Registered Nurse",
    "004": "Dentist",
    "131": "Psychologist",
}

# Regional grouping that Sheps publishes alongside counties: the nine NC AHEC regions.
REGION_TYPE = "ahec"

# Sheps withholds the make-up (sex, age, race) of any group with fewer providers than this.
PROFILE_MIN_PROVIDERS = 5

# Permutation tests of spatial clustering: how many shuffles, the seed that makes them repeatable,
# and the p-value at or below which a county is put in a cluster.
SPATIAL_PERMUTATIONS = 999
SPATIAL_SEED = 20_250_101
SPATIAL_SIGNIFICANCE = 0.05

# (start_year, end_year) windows for the county change summary.
CHANGE_PERIODS = [(2000, 2025), (2015, 2025)]

SHEPS_API_URL = "https://hpdsdatanode-dept-healthworkforce.apps.cloudapps.unc.edu/api/supply"
# County map behind the Sheps supply tool; its properties name each county's AHEC region.
COUNTY_REGIONS_URL = "https://nchealthworkforce.unc.edu/interactive/supply/data/ncMap.json"
RUCC_URL = "https://www.ers.usda.gov/media/5768/2023-rural-urban-continuum-codes.csv"
COUNTY_BOUNDARIES_URL = "https://www2.census.gov/geo/tiger/GENZ2023/shp/cb_2023_us_county_5m.zip"

# Map layers, from the Census Bureau: primary and secondary roads in NC (the interstates are taken
# from it), the 2020 urban areas, and the 2020 population of every urban area of at least
# URBAN_MIN_POPULATION people. Before 2020 the Bureau called those "urbanized areas".
URBAN_MIN_POPULATION = 50_000
ROADS_URL = "https://www2.census.gov/geo/tiger/TIGER2023/PRISECROADS/tl_2023_37_prisecroads.zip"
URBAN_AREAS_URL = (
    "https://www2.census.gov/geo/tiger/GENZ2020/shp/cb_2020_us_ua20_corrected_500k.zip"
)
URBAN_POPULATION_URL = (
    "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Urban/MapServer/6/query"
    f"?where=POP100%3E%3D{URBAN_MIN_POPULATION}&outFields=GEOID,NAME,POP100"
    "&returnGeometry=false&orderByFields=GEOID&f=json"
)

SHEPS_DIR = RAW_DIR / "sheps"
COUNTY_REGIONS_FILE = SHEPS_DIR / "county_regions.json"
RUCC_FILE = RAW_DIR / "usda" / "rucc_2023.csv"
COUNTY_BOUNDARIES_FILE = RAW_DIR / "census" / "cb_2023_us_county_5m.zip"
ROADS_FILE = RAW_DIR / "census" / "tl_2023_37_prisecroads.zip"
URBAN_AREAS_FILE = RAW_DIR / "census" / "cb_2020_us_ua20_corrected_500k.zip"
URBAN_POPULATION_FILE = RAW_DIR / "census" / "urban_area_population_2020.json"
MANIFEST_FILE = RAW_DIR / "manifest.json"

PANEL_FILE = PROCESSED_DIR / "workforce_county_year.csv"
CHANGE_SUMMARY_FILE = PROCESSED_DIR / "county_change_summary.csv"
AGGREGATE_TRENDS_FILE = PROCESSED_DIR / "aggregate_trends.csv"
STATE_TOTALS_FILE = PROCESSED_DIR / "sheps_state_totals.csv"
REGION_TRENDS_FILE = PROCESSED_DIR / "region_trends.csv"
PROFILE_FILE = PROCESSED_DIR / "workforce_profile.csv"
SPATIAL_SUMMARY_FILE = PROCESSED_DIR / "spatial_summary.csv"
SPATIAL_CLUSTERS_FILE = PROCESSED_DIR / "spatial_clusters.csv"
VALIDATION_REPORT_FILE = PROCESSED_DIR / "validation_report.csv"
COUNTIES_GEOJSON_FILE = GEOGRAPHY_DIR / "nc_counties.geojson"
INTERSTATES_GEOJSON_FILE = GEOGRAPHY_DIR / "nc_interstates.geojson"
URBAN_AREAS_GEOJSON_FILE = GEOGRAPHY_DIR / "nc_urban_areas.geojson"
COUNTY_NEIGHBORS_FILE = GEOGRAPHY_DIR / "county_neighbors.csv"

SHEPS_SOURCE_LINE = (
    "Source: North Carolina Health Professions Data System, Program on Health Workforce "
    "Research and Policy, Cecil G. Sheps Center for Health Services Research, University of "
    "North Carolina at Chapel Hill."
)
