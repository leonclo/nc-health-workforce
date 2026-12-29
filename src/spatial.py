"""Spatial statistics: which counties border each other, and whether density clusters.

Moran's I measures spatial autocorrelation: whether counties with similar values lie next to
each other more than they would if the same values were scattered over the map at random.
Around 0 means no pattern, towards +1 that like sits beside like, and below 0 that neighbors
differ. The local version asks the same of one county at a time.
"""

import geopandas as gpd
import numpy as np
import pandas as pd

from src import config
from src.clean import PROJECTED_CRS

# Counties are neighbors when their borders come within this distance, in metres. The boundary
# file is generalized, so a small allowance keeps touching counties from being missed.
TOUCH_TOLERANCE_M = 100
# The four outcomes of a significant local test, by whether the county and its neighbors are above
# the mean: two kinds of cluster and two kinds of outlier.
CLUSTER_LABELS = {(True, True): "High-high", (False, False): "Low-low"}
OUTLIER_LABELS = {(True, False): "High-low", (False, True): "Low-high"}
NOT_SIGNIFICANT = "Not significant"


def county_neighbors(counties: gpd.GeoDataFrame) -> pd.DataFrame:
    """Every ordered pair of counties that share a border or a corner (queen contiguity)."""
    shapes = counties[["county_fips", "geometry"]].to_crs(PROJECTED_CRS)
    reach = shapes.assign(geometry=shapes.buffer(TOUCH_TOLERANCE_M))
    pairs = reach.sjoin(shapes, predicate="intersects", lsuffix="a", rsuffix="b")
    pairs = pairs[pairs["county_fips_a"] != pairs["county_fips_b"]]
    return (
        pairs.rename(columns={"county_fips_a": "county_fips", "county_fips_b": "neighbor_fips"})[
            ["county_fips", "neighbor_fips"]
        ]
        .sort_values(["county_fips", "neighbor_fips"])
        .reset_index(drop=True)
    )


def spatial_weights(neighbors: pd.DataFrame, order: list[str]) -> np.ndarray:
    """Row-standardized weights for the counties in order: each neighbor of a county gets an
    equal share of 1, so weights @ values is the mean value of each county's neighbors."""
    position = {fips: index for index, fips in enumerate(order)}
    weights = np.zeros((len(order), len(order)))
    for county, neighbor in neighbors.itertuples(index=False):
        weights[position[county], position[neighbor]] = 1
    return weights / weights.sum(axis=1, keepdims=True)


def morans_i(values: np.ndarray, weights: np.ndarray) -> np.ndarray | float:
    """Global Moran's I. values may hold several arrangements, one per row."""
    z = values - values.mean(axis=-1, keepdims=True)
    return (z * (z @ weights.T)).sum(axis=-1) / (z**2).sum(axis=-1)


def pseudo_p(simulated: np.ndarray, observed: np.ndarray | float) -> np.ndarray | float:
    """Share of shuffles at least as extreme as the observed value, in its own direction.

    The observed arrangement counts as one of them, so the smallest possible result is
    1 / (permutations + 1).
    """
    larger = (simulated >= observed).sum(axis=0)
    extreme = np.minimum(larger, len(simulated) - larger)
    return (extreme + 1) / (len(simulated) + 1)


def global_test(
    values: np.ndarray, weights: np.ndarray, rng: np.random.Generator, permutations: int
) -> dict:
    """Moran's I and its permutation test: the same values shuffled over the counties."""
    observed = float(morans_i(values, weights))
    shuffled = rng.permuted(np.tile(values, (permutations, 1)), axis=1)
    return {
        "morans_i": round(observed, 4),
        "expected_i": round(-1 / (len(values) - 1), 4),
        "p_value": round(float(pseudo_p(morans_i(shuffled, weights), observed)), 4),
    }


def local_test(
    values: np.ndarray,
    weights: np.ndarray,
    rng: np.random.Generator,
    permutations: int,
    significance: float,
) -> pd.DataFrame:
    """Local Moran's I for each county, with a conditional permutation test.

    Each county keeps its own value while the other counties' values are shuffled around it.
    A county is put in a cluster or marked an outlier only when its result is significant.
    """
    n = len(values)
    z = values - values.mean()
    variance = (z**2).mean()
    lag = weights @ z
    local = z * lag / variance
    # One set of shuffles of the other n - 1 counties serves every county: a county with k
    # neighbors takes the first k of each shuffle as its neighbors' values.
    shuffles = rng.permuted(np.tile(np.arange(n - 1), (permutations, 1)), axis=1)
    p_values = np.empty(n)
    for county, n_neighbors in enumerate((weights > 0).sum(axis=1)):
        others = np.delete(z, county)
        simulated_lag = others[shuffles[:, :n_neighbors]].mean(axis=1)
        p_values[county] = pseudo_p(z[county] * simulated_lag / variance, local[county])
    quadrant = list(zip(z > 0, lag > 0, strict=True))
    labels = [
        (CLUSTER_LABELS | OUTLIER_LABELS)[key] if p <= significance else NOT_SIGNIFICANT
        for key, p in zip(quadrant, p_values, strict=True)
    ]
    return pd.DataFrame(
        {"local_morans_i": local.round(4), "local_p_value": p_values.round(4), "cluster": labels}
    )


def density_clustering(
    panel: pd.DataFrame,
    neighbors: pd.DataFrame,
    permutations: int = config.SPATIAL_PERMUTATIONS,
    seed: int = config.SPATIAL_SEED,
    significance: float = config.SPATIAL_SIGNIFICANCE,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Moran's I of density for every profession and year, and each county's local result.

    Returns (summary, clusters). A year with no published counts has no statistic. The random
    numbers are seeded, so a rerun gives the same p-values.
    """
    rng = np.random.default_rng(seed)
    order = sorted(panel["county_fips"].unique())
    weights = spatial_weights(neighbors, order)
    summaries, clusters = [], []
    for (profession, year), rows in panel.groupby(["profession", "year"], sort=True):
        rows = rows.set_index("county_fips").loc[order].reset_index()
        key = {"profession": profession, "year": year, "n_counties": len(rows)}
        identity = rows[["county_fips", "county_name", "year", "profession"]]
        if rows["providers_per_10k"].isna().any():
            summaries.append(key)
            clusters.append(identity)
            continue
        values = rows["providers_per_10k"].to_numpy(dtype=float)
        local = local_test(values, weights, rng, permutations, significance)
        summaries.append(
            {
                **key,
                **global_test(values, weights, rng, permutations),
                "permutations": permutations,
                "high_cluster_counties": (local["cluster"] == "High-high").sum(),
                "low_cluster_counties": (local["cluster"] == "Low-low").sum(),
            }
        )
        clusters.append(pd.concat([identity, local], axis=1))
    summary = pd.DataFrame(summaries)
    count_columns = ["permutations", "high_cluster_counties", "low_cluster_counties"]
    summary[count_columns] = summary[count_columns].astype("Int64")
    return summary, pd.concat(clusters, ignore_index=True)


def county_context(
    counties: gpd.GeoDataFrame, interstates: gpd.GeoDataFrame, urban_areas: gpd.GeoDataFrame
) -> pd.DataFrame:
    """For each county: the share of its area inside an urban area, and its interstate length."""
    shapes = counties[["county_fips", "geometry"]].to_crs(PROJECTED_CRS).set_index("county_fips")
    urban = urban_areas.to_crs(PROJECTED_CRS).union_all()
    roads = interstates.to_crs(PROJECTED_CRS).union_all()
    return pd.DataFrame(
        {
            "county_fips": shapes.index,
            "urban_area_pct": (shapes.intersection(urban).area / shapes.area * 100).round(1).values,
            "interstate_km": (shapes.intersection(roads).length / 1000).round(1).values,
        }
    )
