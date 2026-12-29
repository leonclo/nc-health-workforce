"""Derive densities, changes over time and aggregate trends from the cleaned tables."""

import pandas as pd

from src import config

COUNTY_PROFESSION = ["county_fips", "profession"]
MEASURES = ["provider_count", "providers_per_10k", "population"]
# Each segment of the workforce Sheps reports a share for, and the count of providers with that
# characteristic not on record. A share is of the providers whose characteristic is on record;
# age is on record for everyone.
PROFILE_SEGMENTS = {
    "female": "sex_missing_count",
    "age_65_plus": None,
    "underrepresented_minority": "race_missing_count",
}


def providers_per_10k(provider_count: pd.Series, population: pd.Series) -> pd.Series:
    """Providers per 10,000 residents; missing where population is zero or unknown."""
    denominator = population.astype("Float64").where(population > 0)
    return (provider_count.astype("Float64") / denominator * 10_000).round(4)


def pct_change(new: pd.Series, old: pd.Series) -> pd.Series:
    """Percentage change from old to new; missing where the starting value is zero or unknown."""
    base = old.astype("Float64").where(old > 0)
    return ((new.astype("Float64") - base) / base * 100).round(2)


def add_rural_urban(workforce: pd.DataFrame, rural_urban: pd.DataFrame) -> pd.DataFrame:
    """Attach each county's rural-urban code, failing if any county has none."""
    merged = workforce.merge(
        rural_urban[["county_fips", "rucc_2023", "rural_urban"]],
        on="county_fips",
        how="left",
        validate="many_to_one",
    )
    unmatched = merged.loc[merged["rural_urban"].isna(), "county_fips"].unique()
    if len(unmatched):
        raise ValueError(f"Counties without a rural-urban code: {sorted(unmatched)}")
    return merged


def change_measures(start: pd.DataFrame, end: pd.DataFrame) -> pd.DataFrame:
    """Absolute and percentage change between two frames that share an index."""
    return pd.DataFrame(
        {
            "provider_count_change": end["provider_count"] - start["provider_count"],
            "providers_per_10k_change": (
                end["providers_per_10k"] - start["providers_per_10k"]
            ).round(4),
            "workforce_growth_pct": pct_change(end["provider_count"], start["provider_count"]),
            "population_growth_pct": pct_change(end["population"], start["population"]),
        }
    )


def add_year_over_year(panel: pd.DataFrame) -> pd.DataFrame:
    """Add each row's change from the same county and profession one year earlier.

    The previous year is matched on its calendar year rather than by row position,
    so a change is never calculated across a gap in the series.
    """
    index = [*COUNTY_PROFESSION, "year"]
    current = panel.set_index(index)[MEASURES]
    previous = panel.assign(year=panel["year"] + 1).set_index(index)[MEASURES]
    changes = change_measures(previous.reindex(current.index), current).add_suffix("_yoy")
    return panel.join(changes, on=index)


def build_panel(workforce: pd.DataFrame, rural_urban: pd.DataFrame) -> pd.DataFrame:
    """The primary dataset: one row per county, year and profession."""
    panel = add_rural_urban(workforce, rural_urban)
    panel["providers_per_10k"] = providers_per_10k(panel["provider_count"], panel["population"])
    panel = add_year_over_year(panel)
    columns = [
        "county_fips",
        "county_name",
        "state",
        "year",
        "profession",
        "provider_count",
        "population",
        "providers_per_10k",
        "rucc_2023",
        "rural_urban",
        "data_status",
        "provider_count_change_yoy",
        "providers_per_10k_change_yoy",
        "workforce_growth_pct_yoy",
        "population_growth_pct_yoy",
        "sheps_rate_per_10k",
    ]
    return panel[columns]


def summarize_change(
    panel: pd.DataFrame, periods: list[tuple[int, int]] = config.CHANGE_PERIODS
) -> pd.DataFrame:
    """Change in workforce and population for each county and profession over each period.

    growth_gap_pct_pts is workforce growth minus population growth: negative values
    mark counties where population grew faster than the workforce.
    """
    by_county = panel.set_index(COUNTY_PROFESSION)
    summaries = []
    for start_year, end_year in periods:
        start = by_county[by_county["year"] == start_year]
        end = by_county[by_county["year"] == end_year].reindex(start.index)
        summary = pd.concat(
            [
                end[["county_name", "rural_urban"]],
                start[MEASURES].add_suffix("_start"),
                end[MEASURES].add_suffix("_end"),
                change_measures(start, end),
            ],
            axis=1,
        )
        summary["growth_gap_pct_pts"] = (
            summary["workforce_growth_pct"] - summary["population_growth_pct"]
        ).round(2)
        summaries.append(
            summary.assign(
                period=f"{start_year}-{end_year}", start_year=start_year, end_year=end_year
            )
        )
    columns = [
        "county_fips",
        "county_name",
        "rural_urban",
        "profession",
        "period",
        "start_year",
        "end_year",
        "provider_count_start",
        "provider_count_end",
        "provider_count_change",
        "providers_per_10k_start",
        "providers_per_10k_end",
        "providers_per_10k_change",
        "population_start",
        "population_end",
        "workforce_growth_pct",
        "population_growth_pct",
        "growth_gap_pct_pts",
    ]
    return pd.concat(summaries).reset_index()[columns]


def aggregate_density(panel: pd.DataFrame, by: list[str]) -> pd.DataFrame:
    """Pooled density for groups of counties: total providers over total population.

    Each county-year's population is counted once per group, even when the group spans
    several professions and the population value therefore repeats across rows. A group's
    provider count is missing unless every county in it reported, so a partial total is
    never presented as a complete one.
    """
    counts = panel.groupby(by).agg(
        provider_count=("provider_count", "sum"),
        rows_reported=("provider_count", "count"),
        rows=("provider_count", "size"),
        n_counties=("county_fips", "nunique"),
    )
    counts["provider_count"] = counts["provider_count"].where(
        counts["rows_reported"] == counts["rows"]
    )
    population = panel.drop_duplicates([*by, "county_fips", "year"]).groupby(by)["population"].sum()
    result = counts[["n_counties", "provider_count"]].join(population).reset_index()
    result["providers_per_10k"] = providers_per_10k(result["provider_count"], result["population"])
    return result


def aggregate_trends(panel: pd.DataFrame) -> pd.DataFrame:
    """Yearly pooled density by profession for the state and for metro and nonmetro counties."""
    state = aggregate_density(panel, ["year", "profession"]).assign(area=config.STATE_NAME)
    groups = aggregate_density(panel, ["year", "profession", "rural_urban"])
    groups["area"] = groups.pop("rural_urban") + " counties"
    trends = pd.concat([state, groups], ignore_index=True)
    columns = [
        "area",
        "year",
        "profession",
        "n_counties",
        "provider_count",
        "population",
        "providers_per_10k",
    ]
    return trends[columns].sort_values(["profession", "area", "year"], ignore_index=True)


def region_trends(region_totals: pd.DataFrame) -> pd.DataFrame:
    """Yearly density by profession for each AHEC region.

    Sheps assigns counties to regions and publishes the regional totals, so these are its
    totals with density added, not sums built here from the county rows.
    """
    density = providers_per_10k(region_totals["provider_count"], region_totals["population"])
    position = region_totals.columns.get_loc("sheps_rate_per_10k")
    trends = region_totals.copy()
    trends.insert(position, "providers_per_10k", density)
    return trends


def profile_status(provider_count: pd.Series, min_providers: int) -> pd.Series:
    """Why a group's make-up is or is not published, from its provider count."""
    status = pd.Series("Reported", index=provider_count.index)
    status[(provider_count < min_providers).fillna(False)] = "Suppressed"
    status[(provider_count == 0).fillna(False)] = "No providers"
    status[provider_count.isna()] = "Not published"
    return status


def workforce_profile(
    profile: pd.DataFrame, min_providers: int = config.PROFILE_MIN_PROVIDERS
) -> pd.DataFrame:
    """Shares as percentages, with the headcount of each segment worked out from its share.

    Sheps publishes each share to four decimals, so a segment's headcount is exact for a group
    of fewer than 10,000 providers and within a few providers above that. Nothing is filled in:
    where Sheps withholds a share, the percentage and the headcount stay missing.
    """
    result = profile[
        ["geography_type", "area", "county_fips", "year", "profession", "provider_count"]
    ].copy()
    counts = {}
    for segment, missing in PROFILE_SEGMENTS.items():
        share = profile[f"{segment}_share"].astype("Float64")
        on_record = profile["provider_count"] - (profile[missing] if missing else 0)
        result[f"{segment}_pct"] = (share * 100).round(2)
        counts[f"{segment}_count"] = (on_record.astype("Float64") * share).round().astype("Int64")
    result[["sex_missing_count", "race_missing_count"]] = profile[
        ["sex_missing_count", "race_missing_count"]
    ]
    result = result.assign(**counts)
    result["profile_status"] = profile_status(profile["provider_count"], min_providers)
    return result
