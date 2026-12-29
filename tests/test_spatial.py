import geopandas as gpd
import numpy as np
import pandas as pd
import pytest
from shapely.geometry import LineString, box

from src import spatial
from src.clean import PROJECTED_CRS

KM = 1_000


def grid(size: int) -> gpd.GeoDataFrame:
    """A size x size grid of 10 km square counties, with codes that count along each row."""
    cells = [
        {
            "county_fips": f"{row * size + column:05d}",
            "geometry": box(column, row, column + 1, row + 1),
        }
        for row in range(size)
        for column in range(size)
    ]
    squares = gpd.GeoDataFrame(cells, crs=PROJECTED_CRS)
    return squares.assign(geometry=squares.geometry.scale(10 * KM, 10 * KM, origin=(0, 0)))


def chain_weights(length: int) -> np.ndarray:
    """Weights for counties in a row, each beside the one before and the one after."""
    pairs = [(f"{i}", f"{j}") for i in range(length) for j in (i - 1, i + 1) if 0 <= j < length]
    neighbors = pd.DataFrame(pairs, columns=["county_fips", "neighbor_fips"])
    return spatial.spatial_weights(neighbors, [f"{i}" for i in range(length)])


def grid_weights(size: int) -> np.ndarray:
    counties = grid(size)
    return spatial.spatial_weights(
        spatial.county_neighbors(counties), counties["county_fips"].tolist()
    )


def test_neighbors_share_a_border_or_a_corner():
    neighbors = spatial.county_neighbors(grid(3))
    count = neighbors.groupby("county_fips").size()
    assert count["00004"] == 8  # the middle square touches every other
    assert count["00000"] == 3  # a corner: two sides and one diagonal
    assert count["00001"] == 5  # an edge
    pairs = set(map(tuple, neighbors.to_numpy()))
    assert all((b, a) in pairs for a, b in pairs)


def test_weights_give_each_neighbor_an_equal_share():
    weights = chain_weights(3)
    assert weights.tolist() == [[0, 1, 0], [0.5, 0, 0.5], [0, 1, 0]]


def test_morans_i_of_alternating_values_is_minus_one():
    # Every county's neighbors hold the opposite value.
    assert spatial.morans_i(np.array([1.0, 0, 1, 0, 1, 0]), chain_weights(6)) == pytest.approx(-1)


def test_morans_i_of_two_halves_matches_the_value_worked_by_hand():
    # Deviations are [.5, .5, -.5, -.5] and neighbor means [.5, 0, 0, -.5]:
    # (.25 + 0 + 0 + .25) / (4 x .25) = 0.5.
    assert spatial.morans_i(np.array([1.0, 1, 0, 0]), chain_weights(4)) == pytest.approx(0.5)


def test_pseudo_p_counts_the_observed_arrangement():
    simulated = np.array([0.0, 1, 2, 3])
    assert spatial.pseudo_p(simulated, 3) == pytest.approx(2 / 5)  # one shuffle as high
    assert spatial.pseudo_p(simulated, -1) == pytest.approx(1 / 5)  # none as low


def test_global_test_finds_a_split_map_clustered_and_is_repeatable():
    weights = grid_weights(6)
    values = np.tile([1.0, 1, 1, 0, 0, 0], 6)  # the left half high, the right half low
    result = spatial.global_test(values, weights, np.random.default_rng(1), 999)
    again = spatial.global_test(values, weights, np.random.default_rng(1), 999)
    assert result == again
    assert result["morans_i"] > 0.5
    assert result["p_value"] == pytest.approx(0.001)
    assert result["expected_i"] == pytest.approx(-1 / 35, abs=1e-4)


def test_global_test_finds_no_pattern_in_shuffled_values():
    values = np.random.default_rng(7).permutation(np.tile([1.0, 0], 18))
    result = spatial.global_test(values, grid_weights(6), np.random.default_rng(1), 999)
    assert result["p_value"] > 0.05


def test_local_test_labels_the_inside_of_each_half():
    values = np.tile([1.0, 1, 1, 0, 0, 0], 6)
    local = spatial.local_test(values, grid_weights(6), np.random.default_rng(1), 999, 0.05)
    by_cell = local["cluster"].to_numpy().reshape(6, 6)
    # Squares whose eight neighbors all lie in their own half.
    assert set(by_cell[1:5, 1].ravel()) == {"High-high"}
    assert set(by_cell[1:5, 4].ravel()) == {"Low-low"}
    assert (local["local_p_value"] > 0).all()


def panel_for(counties: gpd.GeoDataFrame, densities: dict) -> pd.DataFrame:
    """One profession; densities maps each year to the counties' values in order."""
    frames = [
        pd.DataFrame(
            {
                "county_fips": counties["county_fips"],
                "county_name": "County " + counties["county_fips"],
                "year": year,
                "profession": "Dentist",
                "providers_per_10k": values,
            }
        )
        for year, values in densities.items()
    ]
    return pd.concat(frames, ignore_index=True)


def test_an_unpublished_year_has_no_statistic():
    counties = grid(4)
    split = np.tile([5.0, 5, 0, 0], 4)
    unpublished = pd.array([pd.NA] * 16, dtype="Float64")
    panel = panel_for(counties, {2020: unpublished, 2021: split})
    summary, clusters = spatial.density_clustering(
        panel, spatial.county_neighbors(counties), permutations=99
    )
    by_year = summary.set_index("year")
    assert pd.isna(by_year.loc[2020, "morans_i"]) and pd.isna(by_year.loc[2020, "p_value"])
    assert by_year.loc[2021, "morans_i"] > 0
    assert clusters.loc[clusters["year"] == 2020, "cluster"].isna().all()
    assert clusters.loc[clusters["year"] == 2021, "cluster"].notna().all()
    assert len(clusters) == len(panel)


def test_county_context_measures_urban_share_and_interstate_length():
    counties = grid(2)
    # One quarter of the first county, and a road straight across the second.
    urban = gpd.GeoDataFrame(geometry=[box(0, 0, 5 * KM, 5 * KM)], crs=PROJECTED_CRS)
    roads = gpd.GeoDataFrame(
        geometry=[LineString([(10 * KM, 5 * KM), (20 * KM, 5 * KM)])], crs=PROJECTED_CRS
    )
    context = spatial.county_context(counties, roads, urban).set_index("county_fips")
    assert context.loc["00000", "urban_area_pct"] == 25.0
    assert context.loc["00001", "interstate_km"] == 10.0
    assert context.loc["00003"].tolist() == [0.0, 0.0]
