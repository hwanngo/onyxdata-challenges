#!/usr/bin/env python3
"""raw -> curated star schema for 2026/11 Health System Performance  (Gate G4).

Rules kept from the template:
  - The raw folder is READ-ONLY. Never write into it.
  - Log every row dropped and why. This month drops none; the assertions below prove it.
  - Output parquet into data/curated/ and the app's JSON into app/public/data/.

Modelling decisions, all recorded in assumptions.md. Several of them exist so that the model
cannot express an answer this archive does not support:

  1.  **Every measure is a rate, a share, a per-person figure or an index, so every measure is a
      MEAN.** The archive's own technical hints say "Use Average ... never Sum". No `sum` measure
      is declared anywhere in the curated layer or in model.malloy, for any of the 18 measures.
  2.  **A pooled mean and a mean of country means are different named columns.** 5,936 region-
      quarters weight the UK and US at 12 regions against 4 for thirteen countries, so
      `pooled_*` and `country_mean_*` are carried separately and never aliased to each other.
      Both are published; the page labels which one it is showing.
  3.  **A country comparison can only be made at country grain.** `mart_country` has exactly 32
      rows and is the only table that carries the comparison columns. Nothing else can produce a
      country ranking, so a ranking computed on 5,936 rows is not expressible.
  4.  **`hospitals_count` is not comparable across countries** - it carries an undocumented
      per-country beds-per-hospital divisor spanning 9.5x (contract claim C-hosp-across). It is
      kept at region grain with `cross_country_comparable = false` in `dim_measure`, and no
      cross-country measure for it exists.
  5.  **`dim_measure` carries the variance decomposition as data**, so the UI reads "what cut can
      this column support" from the model rather than from a caption. 2025/09's provenance-as-a-
      dimension, applied to the design effect.
  6.  **p-values, permutation results and MDEs are computed once** in `analysis/integrity.py` and
      stored in `dim_evidence`. They are verified by lookup, never re-simulated, because a seeded
      statistic recomputed with a different replication count is a different number (2026/04).
"""

from __future__ import annotations

import importlib.util
import json
import math
from pathlib import Path

import polars as pl

MONTH = Path(__file__).resolve().parents[1]
CURATED = MONTH / "data" / "curated"
PUBLIC = MONTH / "app" / "public" / "data"

PERF_MEASURES = [
    "beds_per_1000",
    "icu_occupancy_pct",
    "ed_4hr_pct",
    "elective_wait_weeks",
    "excess_mortality_per_100k",
    "mortality_per_1000",
    "readmission_30d_pct",
    "avg_length_of_stay_days",
    "cardiovascular_prevalence_pct",
    "diabetes_prevalence_pct",
    "cancer_incidence_per_100k",
    "respiratory_illness_pct",
    "health_spend_per_capita_usd",
]
WF_MEASURES = [
    "doctors_per_1000",
    "nurses_per_1000",
    "vacancy_rate_pct",
    "burnout_index",
    "international_recruit_pct",
]
PHASE_ORDER = {"Pre-Pandemic": 1, "Acute Pandemic": 2, "Recovery": 3, "Post-Pandemic": 4}
NORDIC_PLUS_DE = ["Sweden", "Norway", "Denmark", "Finland", "Germany"]

# The unit each measure is reported in, for the UI's axis and tooltip formatting. Taken from the
# dictionary's own Unit column, not invented.
UNITS = {
    "beds_per_1000": "beds per 1,000",
    "icu_occupancy_pct": "%",
    "ed_4hr_pct": "%",
    "elective_wait_weeks": "weeks",
    "excess_mortality_per_100k": "per 100,000 per quarter",
    "mortality_per_1000": "per 1,000 per year",
    "readmission_30d_pct": "%",
    "avg_length_of_stay_days": "days",
    "cardiovascular_prevalence_pct": "%",
    "diabetes_prevalence_pct": "%",
    "cancer_incidence_per_100k": "per 100,000 per year",
    "respiratory_illness_pct": "%",
    "health_spend_per_capita_usd": "USD per person per year",
    "doctors_per_1000": "per 1,000",
    "nurses_per_1000": "per 1,000",
    "vacancy_rate_pct": "%",
    "burnout_index": "index 0-100",
    "international_recruit_pct": "%",
}
LABELS = {
    "beds_per_1000": "Hospital beds",
    "icu_occupancy_pct": "ICU occupancy",
    "ed_4hr_pct": "ED 4-hour performance",
    "elective_wait_weeks": "Elective wait",
    "excess_mortality_per_100k": "Excess mortality",
    "mortality_per_1000": "All-cause mortality",
    "readmission_30d_pct": "30-day readmission",
    "avg_length_of_stay_days": "Length of stay",
    "cardiovascular_prevalence_pct": "Cardiovascular disease",
    "diabetes_prevalence_pct": "Diabetes (age-adjusted)",
    "cancer_incidence_per_100k": "Recorded cancer",
    "respiratory_illness_pct": "Respiratory illness",
    "health_spend_per_capita_usd": "Health spend",
    "doctors_per_1000": "Doctors",
    "nurses_per_1000": "Nurses and midwives",
    "vacancy_rate_pct": "Clinical vacancy rate",
    "burnout_index": "Staff burnout index",
    "international_recruit_pct": "Doctors trained abroad",
}
# Documented as crude, not age-standardised, and therefore higher where populations are older -
# a caveat the archive states and supplies no column to test (contract D3).
CRUDE_RATE = {
    "mortality_per_1000",
    "cardiovascular_prevalence_pct",
    "cancer_incidence_per_100k",
    "respiratory_illness_pct",
}


def premise(ok: bool, message: str) -> None:
    if not ok:
        raise SystemExit(f"PREMISE FAILED: {message}")


def find_data_dir() -> Path:
    hit = next(MONTH.rglob("fact_health_performance.csv"), None)
    premise(hit is not None, "raw archive missing - run `just fetch 2026 11`")
    return hit.parent  # type: ignore[union-attr]


def load_integrity():
    spec = importlib.util.spec_from_file_location(
        "integrity_2026_11", MONTH / "analysis" / "integrity.py"
    )
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


def finite(v):
    if isinstance(v, float):
        premise(math.isfinite(v), f"non-finite value {v} in export")
        return v
    if isinstance(v, dict):
        return {k: finite(x) for k, x in v.items()}
    if isinstance(v, list):
        return [finite(x) for x in v]
    return v


def dump_json(name: str, data) -> None:
    # allow_nan=False: 2026/07 shipped a bare NaN token that made JSON.parse reject the whole
    # file and blank the dashboard. A division that is undefined in the data must be undefined
    # in the model, not coerced.
    (PUBLIC / name).write_text(
        json.dumps(finite(data), separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8"
    )


def write(name: str, frame: pl.DataFrame) -> None:
    frame.write_parquet(CURATED / f"{name}.parquet", compression="zstd", statistics=True)
    print(f"  {name:<24} {frame.height:>6,} rows  x {frame.width:>2} cols")


def q(x, places: int = 6):
    """Quantise once, upstream. Parquet and the browser payload must hold the same double."""
    if x is None:
        return None
    x = float(x)
    premise(math.isfinite(x), "non-finite value reached quantisation")
    return round(x, places)


def main() -> int:
    CURATED.mkdir(parents=True, exist_ok=True)
    PUBLIC.mkdir(parents=True, exist_ok=True)
    src = find_data_dir()
    print(f"raw: {src.relative_to(MONTH)}")

    # utf-8 with BOM, per the README. 2026/06 lost a gate to an unstripped BOM silently renaming
    # a primary key, so the key names are asserted immediately after the read.
    raw = {
        name: pl.read_csv(src / f"{name}.csv", encoding="utf8")
        for name in (
            "dim_country",
            "dim_date",
            "dim_health_system",
            "fact_health_performance",
            "fact_workforce",
        )
    }
    for name, key in (
        ("dim_country", "country_id"),
        ("dim_date", "date_id"),
        ("dim_health_system", "system_id"),
        ("fact_health_performance", "perf_id"),
        ("fact_workforce", "workforce_id"),
    ):
        premise(key in raw[name].columns, f"{name} has no column named {key!r} - BOM not stripped?")

    dc, dd, dhs, fp, fw = (
        raw["dim_country"],
        raw["dim_date"],
        raw["dim_health_system"],
        raw["fact_health_performance"],
        raw["fact_workforce"],
    )
    premise(
        (dc.height, dd.height, dhs.height, fp.height, fw.height) == (32, 28, 212, 5936, 1484),
        "row counts differ from the documented 32/28/212/5,936/1,484",
    )

    # ---------------------------------------------------------------- dim_date
    dim_date = dd.with_columns(
        pl.col("quarter_start_date").str.to_date(),
        pl.col("quarter_end_date").str.to_date(),
        pl.col("pandemic_phase").replace_strict(PHASE_ORDER).alias("phase_order"),
    ).sort("date_id")
    premise(dim_date["phase_order"].null_count() == 0, "an unknown pandemic_phase value appeared")

    # ---------------------------------------------------------------- dim_country
    # peer_group is the comparison set the brief asks for, as one categorical column, so a
    # "UK versus the EU" measure is a group_by rather than a hand-written filter per panel.
    dim_country = (
        dc.with_columns(
            pl.when(pl.col("country_name") == "United Kingdom")
            .then(pl.lit("United Kingdom"))
            .when(pl.col("is_eu_member"))
            .then(pl.lit("EU member"))
            .when(pl.col("income_group") == "High income")
            .then(pl.lit("Other high income"))
            .otherwise(pl.col("income_group"))
            .alias("peer_group"),
            (pl.col("country_name") == "United Kingdom").alias("is_uk"),
            pl.col("country_name").is_in(NORDIC_PLUS_DE).alias("is_brief_follow_up"),
            # The brief asks for two DIFFERENT and overlapping comparison sets, so peer_group (a
            # mutually exclusive partition) cannot serve both. "The other high-income countries"
            # in guiding question 11 is income_group = High income AND not the UK, which is 18
            # countries and includes all ten EU members; peer_group's "Other high income" is the
            # 8 high-income countries that are neither the UK nor EU members. Both are carried.
            (
                (pl.col("income_group") == "High income")
                & (pl.col("country_name") != "United Kingdom")
            ).alias("in_other_high_income"),
        )
        .join(dhs.group_by("country_id").len().rename({"len": "regions"}), on="country_id")
        .sort("country_id")
    )
    premise(dim_country["is_uk"].sum() == 1, "exactly one United Kingdom expected")
    premise(dim_country["is_eu_member"].sum() == 10, "10 EU members expected")
    premise(
        dim_country.filter(pl.col("peer_group") == "Other high income").height == 8,
        "8 high-income countries that are neither the UK nor EU members expected",
    )
    premise(
        dim_country["in_other_high_income"].sum() == 18,
        "18 'other high-income' countries expected for guiding question 11",
    )
    premise(
        dim_country.group_by("peer_group").len()["len"].sum() == 32,
        "peer_group must partition all 32 countries",
    )

    # ---------------------------------------------------------------- dim_region
    dim_region = (
        dhs.join(
            fp.group_by("country_id").agg(pl.col("beds_per_1000").mean().alias("country_beds")),
            on="country_id",
        )
        .with_columns(
            (pl.col("population_thousands") * pl.col("country_beds") / pl.col("hospitals_count"))
            .round(3)
            .alias("implied_beds_per_hospital")
        )
        .drop("country_beds")
        .sort("system_id")
    )

    # ---------------------------------------------------------------- facts, at source grain
    fct_region_quarter = fp.sort("perf_id")
    fct_region_year = fw.sort("workforce_id")
    premise(
        fct_region_quarter.select("system_id", "date_id").n_unique() == 212 * 28,
        "fact_health_performance is not complete at one row per region per quarter",
    )
    premise(
        fct_region_year.select("system_id", "survey_year").n_unique() == 212 * 7,
        "fact_workforce is not complete at one row per region per survey year",
    )
    # the inactive path, asserted rather than trusted
    via_region = fct_region_quarter.join(
        dim_region.select("system_id", pl.col("country_id").alias("cid2")), on="system_id"
    )
    premise(
        (via_region["country_id"] == via_region["cid2"]).all(),
        "a fact row's country disagrees with its region's country",
    )

    # ---------------------------------------------------------------- marts (means, never sums)
    perf_j = fct_region_quarter.join(dim_date, on="date_id").join(
        dim_country.select("country_id", "country_name", "peer_group"), on="country_id"
    )
    wf_j = fct_region_year.join(
        dim_country.select("country_id", "country_name", "peer_group"), on="country_id"
    )

    mart_country_quarter = (
        perf_j.group_by("country_id", "date_id")
        .agg(
            pl.len().alias("regions"),
            *[pl.col(m).mean().round(6).alias(m) for m in PERF_MEASURES],
        )
        .sort("country_id", "date_id")
    )
    premise(mart_country_quarter.height == 32 * 28, "mart_country_quarter must be 32 x 28")

    mart_country_year = (
        perf_j.group_by("country_id", "year")
        .agg(*[pl.col(m).mean().round(6).alias(m) for m in PERF_MEASURES])
        .join(
            wf_j.group_by("country_id", pl.col("survey_year").alias("year")).agg(
                *[pl.col(m).mean().round(6).alias(m) for m in WF_MEASURES]
            ),
            on=["country_id", "year"],
            how="full",
            coalesce=True,
        )
        .sort("country_id", "year")
    )
    premise(mart_country_year.height == 32 * 7, "mart_country_year must be 32 x 7")
    premise(
        mart_country_year.null_count().sum_horizontal().item() == 0,
        "mart_country_year has nulls - the perf and workforce years did not align",
    )

    mart_country_phase = (
        perf_j.group_by("country_id", "pandemic_phase")
        .agg(*[pl.col(m).mean().round(6).alias(m) for m in PERF_MEASURES])
        .join(dim_date.select("pandemic_phase", "phase_order").unique(), on="pandemic_phase")
        .sort("country_id", "phase_order")
    )
    premise(mart_country_phase.height == 32 * 4, "mart_country_phase must be 32 x 4")

    # one value per region, over the whole period - the grain the area-type null is tested at
    mart_region = (
        fct_region_quarter.group_by("system_id")
        .agg(*[pl.col(m).mean().round(6).alias(m) for m in PERF_MEASURES])
        .join(
            fct_region_year.group_by("system_id").agg(
                *[pl.col(m).mean().round(6).alias(m) for m in WF_MEASURES]
            ),
            on="system_id",
        )
        .join(
            dim_region.select(
                "system_id", "country_id", "system_code", "area_type", "population_thousands"
            ),
            on="system_id",
        )
        .sort("system_id")
    )
    premise(mart_region.height == 212, "mart_region must be 212 rows")

    # ---------------------------------------------------------------- mart_country: the 32 rows
    def by_year(frame: pl.DataFrame, m: str, year: int, alias: str) -> pl.DataFrame:
        return (
            frame.filter(pl.col("year") == year)
            .select("country_id", pl.col(m).round(6).alias(alias))
            .sort("country_id")
        )

    def by_phase(m: str, phase: str, alias: str) -> pl.DataFrame:
        return (
            mart_country_phase.filter(pl.col("pandemic_phase") == phase)
            .select("country_id", pl.col(m).round(6).alias(alias))
            .sort("country_id")
        )

    whole = mart_country_quarter.group_by("country_id").agg(
        *[pl.col(m).mean().round(6).alias(m) for m in PERF_MEASURES]
    )
    whole_wf = (
        mart_country_year.group_by("country_id")
        .agg(*[pl.col(m).mean().round(6).alias(m) for m in WF_MEASURES])
        .sort("country_id")
    )
    h2_2022 = (
        mart_country_quarter.join(dim_date.select("date_id", "year_quarter"), on="date_id")
        .filter(pl.col("year_quarter").is_in(["2022 Q3", "2022 Q4"]))
        .group_by("country_id")
        .agg(pl.col("elective_wait_weeks").mean().round(6).alias("wait_h2_2022"))
    )

    mart_country = (
        dim_country.join(whole, on="country_id")
        .join(whole_wf, on="country_id")
        .join(by_year(mart_country_year, "elective_wait_weeks", 2019, "wait_2019"), on="country_id")
        .join(by_year(mart_country_year, "elective_wait_weeks", 2021, "wait_2021"), on="country_id")
        .join(by_year(mart_country_year, "elective_wait_weeks", 2024, "wait_2024"), on="country_id")
        .join(h2_2022, on="country_id")
        .join(by_year(mart_country_year, "burnout_index", 2022, "burnout_2022"), on="country_id")
        .join(by_year(mart_country_year, "burnout_index", 2024, "burnout_2024"), on="country_id")
        .join(by_year(mart_country_year, "vacancy_rate_pct", 2024, "vacancy_2024"), on="country_id")
        .join(by_phase("icu_occupancy_pct", "Pre-Pandemic", "icu_pre"), on="country_id")
        .join(by_phase("icu_occupancy_pct", "Acute Pandemic", "icu_acute"), on="country_id")
        .join(by_phase("ed_4hr_pct", "Pre-Pandemic", "ed_pre"), on="country_id")
        .join(by_phase("ed_4hr_pct", "Recovery", "ed_recovery"), on="country_id")
        .join(by_phase("respiratory_illness_pct", "Pre-Pandemic", "resp_pre"), on="country_id")
        .join(by_phase("respiratory_illness_pct", "Acute Pandemic", "resp_acute"), on="country_id")
        .join(by_phase("respiratory_illness_pct", "Post-Pandemic", "resp_post"), on="country_id")
        .with_columns(
            (pl.col("icu_acute") - pl.col("icu_pre")).round(6).alias("icu_shock_pp"),
            (pl.col("wait_2021") / pl.col("wait_2019")).round(6).alias("shock_ratio_2021"),
            (pl.col("wait_h2_2022") / pl.col("wait_2019")).round(6).alias("ratio_h2_2022"),
            (pl.col("wait_2024") / pl.col("wait_2019")).round(6).alias("recovery_ratio_2024"),
            (pl.col("burnout_2024") - pl.col("burnout_2022")).round(6).alias("burnout_change"),
            (pl.col("ed_recovery") - pl.col("ed_pre")).round(6).alias("ed_recovery_drop_pp"),
            (pl.col("resp_post") / pl.col("resp_pre")).round(6).alias("resp_post_to_pre"),
        )
        .with_columns(
            pl.col("recovery_ratio_2024").rank("min").cast(pl.Int32).alias("recovery_rank"),
            (pl.col("recovery_ratio_2024") <= 1.05).alias("recovered"),
        )
        .sort("country_id")
    )
    premise(mart_country.height == 32, "mart_country must be exactly 32 rows")
    premise(
        mart_country.filter(pl.col("recovery_ratio_2024") <= 1.0).height == 0,
        "a country reached its 2019 elective wait - the ledger says none did",
    )
    uk = mart_country.filter(pl.col("is_uk")).row(0, named=True)
    premise(uk["recovery_rank"] == 32, "the United Kingdom should rank 32nd of 32 on recovery")
    premise(uk["shock_ratio_2021"] < 1.8, "the UK 2021 shock ratio moved")

    # ---------------------------------------------------------------- dim_measure
    integ = load_integrity()
    res = integ.analyze(src)
    var = res["variance_shares"]
    deff = res["design_effect"]
    ident = res["region_identity"]
    d1 = res["declared_nulls"]["D1_area_type_no_gradient"]
    responded = set(res["probes"]["phase_response_by_measure"]["responded"])
    dec = integ.DOC_DECIMALS

    dim_measure = pl.DataFrame(
        [
            {
                "measure": m,
                "label": LABELS[m],
                "unit": UNITS[m],
                "fact": "fct_region_quarter" if m in PERF_MEASURES else "fct_region_year",
                "aggregation": "mean",  # never sum: every measure is a rate, share, index or per-person figure
                "declared_decimals": dec[m],
                "var_country": q(var[m]["country"]),
                "var_region": q(var[m]["region"]),
                "var_area_type": q(var[m]["area_type"]),
                "var_year": q(var[m]["year"]),
                "var_phase": q(var[m]["phase"]) if var[m]["phase"] is not None else None,
                "icc_country": q(deff[m]["icc_country"]),
                "design_effect": q(deff[m]["design_effect"], 2),
                "effective_n": q(deff[m]["effective_n"], 1),
                "se_inflation": q(deff[m]["se_inflation"], 2),
                "region_split_half_r": q(ident[m]["r_split_half"]),
                "area_type_eta2": q(d1["per_measure"][m]["eta2_region_level_within_country"]),
                "area_type_perm_p": q(d1["per_measure"][m]["perm_p"]),
                "responded_to_pandemic": m in responded,
                "is_crude_rate": m in CRUDE_RATE,
                "cross_country_comparable": True,
            }
            for m in PERF_MEASURES + WF_MEASURES
        ]
    )
    # the one column that is not comparable across countries, carried as data rather than prose
    dim_measure = pl.concat(
        [
            dim_measure,
            pl.DataFrame(
                [
                    {
                        "measure": "hospitals_count",
                        "label": "Hospitals",
                        "unit": "hospitals",
                        "fact": "dim_region",
                        "aggregation": "sum",
                        "declared_decimals": 0,
                        "var_country": None,
                        "var_region": None,
                        "var_area_type": None,
                        "var_year": None,
                        "var_phase": None,
                        "icc_country": None,
                        "design_effect": None,
                        "effective_n": None,
                        "se_inflation": None,
                        "region_split_half_r": None,
                        "area_type_eta2": None,
                        "area_type_perm_p": None,
                        "responded_to_pandemic": False,
                        "is_crude_rate": False,
                        "cross_country_comparable": False,
                    }
                ]
            ),
        ],
        how="vertical",
    )
    premise(dim_measure.height == 19, "dim_measure must carry 18 measures plus hospitals_count")
    premise(
        dim_measure.filter(~pl.col("cross_country_comparable"))["measure"].to_list()
        == ["hospitals_count"],
        "hospitals_count is the only column flagged non-comparable across countries",
    )

    # ---------------------------------------------------------------- dim_contract
    dim_contract = pl.DataFrame(
        [
            {
                "claim_id": c["id"],
                "source": c["source"],
                "claim": c["claim"],
                "verdict": "HOLDS" if c["holds"] else "FAILS",
                "observed": json.dumps(c["observed"], separators=(",", ":"))[:600],
            }
            for c in res["contract"]
        ]
    )
    premise(dim_contract.height == 40, "40 documented claims expected")
    premise(
        dim_contract.filter(pl.col("verdict") == "FAILS")["claim_id"].to_list()
        == ["C-hosp-across"],
        "the set of failing contract claims changed",
    )

    # ---------------------------------------------------------------- dim_evidence
    # Seeded and permutation statistics live here and are verified by LOOKUP. Recomputing a
    # permutation p with a different replication count produces a different number (2026/04), so
    # the model holds one value and every surface reads it.
    g9 = res["questions"]["Q9_burnout_vacancy"]["grains"]
    d2 = res["declared_nulls"]["D2_no_seasonality"]
    rec = res["probes"]["recovery_2024_ratio_drivers"]
    ctrl = res["probes"]["country_level_driver_pairs"]
    ev: list[dict] = []

    def add(key: str, kind: str, value, n=None, lo=None, hi=None, p=None, note: str = "") -> None:
        ev.append(
            {
                "evidence_key": key,
                "kind": kind,
                "value": q(value) if value is not None else None,
                "n": n,
                "ci_lo": q(lo) if lo is not None else None,
                "ci_hi": q(hi) if hi is not None else None,
                "p_value": q(p, 12) if p is not None else None,
                "note": note,
            }
        )

    for grain in (
        "region_year",
        "country_year",
        "country_means",
        "within_country",
        "within_country_over_time",
    ):
        gg = g9[grain]
        add(
            f"burnout_vacancy.r.{grain}",
            "pearson_r",
            gg["r"],
            n=gg["n"],
            lo=gg.get("ci", [None, None])[0],
            hi=gg.get("ci", [None, None])[1],
            p=gg["p"],
            note="burnout_index against vacancy_rate_pct",
        )
    add(
        "burnout_vacancy.spearman.country_means",
        "spearman_rho",
        g9["country_means"]["spearman"],
        n=32,
        p=g9["country_means"]["spearman_p"],
        note="rank correlation of the 32 country means",
    )
    add(
        "burnout_vacancy.mde_r.country_means",
        "mde_r",
        g9["country_means"]["mde_r_at_32"],
        n=32,
        note="smallest |r| detectable at 80% power, alpha 0.05, n=32",
    )
    add("area_type.min_perm_p", "perm_p", d1["min_perm_p"], n=212, note=d1["test"])
    add("area_type.max_eta2", "eta2", d1["max_eta2"], n=212, note="largest of the 18 measures")
    add(
        "area_type.bonferroni_alpha",
        "alpha",
        d1["bonferroni_alpha"],
        n=18,
        note="0.05 / 18 measures",
    )
    for m in ("population_thousands", "hospitals_count"):
        c = res["declared_nulls"]["D1b_positive_control"]["per_measure"][m]
        add(
            f"area_type.control.{m}",
            "eta2",
            c["eta2_region_level_within_country"],
            n=212,
            p=c["perm_p"],
            note="positive control: area_type does drive this column",
        )
    add(
        "seasonality.pre_era_survivors",
        "count",
        len(d2["pre_era_measures_surviving_bonferroni"]),
        n=13,
        note=d2["test"],
    )
    mort = d2["per_measure"]["mortality_per_1000"]
    add(
        "seasonality.mortality.amplitude",
        "amplitude",
        mort["max_abs_seasonal_factor"],
        p=mort["perm_p"],
        note="the only Bonferroni survivor, post-pandemic window only",
    )
    add(
        "seasonality.mortality.mde",
        "mde_amplitude",
        mort["mde_amplitude"],
        note="smallest amplitude detectable at 80% power - larger than the observed one",
    )
    for k, v in rec["pairs"].items():
        add(
            f"recovery.r.{k}",
            "pearson_r",
            v["r"],
            n=32,
            lo=v["ci"][0],
            hi=v["ci"][1],
            p=v["p"],
            note="against recovery_ratio_2024, country grain",
        )
    add(
        "recovery.mde_r",
        "mde_r",
        rec["mde_r_at_32"],
        n=32,
        note="smallest |r| detectable at 80% power, n=32",
    )
    for k in ctrl["surviving_bonferroni"]:
        v = ctrl["pairs"][k]
        add(
            f"control.r.{k}",
            "pearson_r",
            v["r"],
            n=32,
            lo=v["ci"][0],
            hi=v["ci"][1],
            p=v["p"],
            note="level association surviving Bonferroni at the same n - the null's control",
        )
    q1 = res["questions"]["Q1_icu"]
    add(
        "icu.country_delta_pp",
        "mean_diff",
        q1["country_delta_mean_pp"],
        n=32,
        lo=q1["country_delta_ci"]["lo"],
        hi=q1["country_delta_ci"]["hi"],
        p=q1["paired_t"]["p"],
        note="Acute minus Pre, mean of 32 country means",
    )
    q4 = res["questions"]["Q4_elective_2021_vs_2019"]
    add(
        "elective.pooled_ratio_2021",
        "ratio",
        q4["pooled_ratio"],
        n=5936,
        note="pooled over region-quarters, the brief's own cut",
    )
    add(
        "elective.country_ratio_2021",
        "ratio",
        q4["country_ratio_mean"],
        n=32,
        lo=q4["country_ratio_ci"]["lo"],
        hi=q4["country_ratio_ci"]["hi"],
        note="mean of 32 country ratios",
    )
    add(
        "recovery.mean_ratio_2024",
        "ratio",
        rec["ratio_mean"],
        n=32,
        lo=rec["ratio_ci"]["lo"],
        hi=rec["ratio_ci"]["hi"],
        note="2024 wait divided by 2019 wait, mean of 32",
    )
    q13 = res["questions"]["Q13_cancer"]
    for grp, key in (("High income", "high_income"), ("Low income", "low_income")):
        s = q13[grp]["slope_country_weighted"]
        add(
            f"cancer.slope.{key}",
            "slope_per_year",
            s["slope"],
            n=q13[grp]["n_countries"],
            lo=s["lo"],
            hi=s["hi"],
            p=s["p"],
            note="recorded cancer incidence per 100,000 per year, mean of country means",
        )
    dim_evidence = pl.DataFrame(ev)
    premise(dim_evidence["evidence_key"].n_unique() == dim_evidence.height, "evidence keys clash")

    # ---------------------------------------------------------------- write
    print("curated:")
    for name, frame in (
        ("dim_country", dim_country),
        ("dim_date", dim_date),
        ("dim_region", dim_region),
        ("dim_measure", dim_measure),
        ("dim_contract", dim_contract),
        ("dim_evidence", dim_evidence),
        ("fct_region_quarter", fct_region_quarter),
        ("fct_region_year", fct_region_year),
        ("mart_country", mart_country),
        ("mart_country_quarter", mart_country_quarter),
        ("mart_country_year", mart_country_year),
        ("mart_country_phase", mart_country_phase),
        ("mart_region", mart_region),
    ):
        write(name, frame)

    dropped = (
        fp.height
        - fct_region_quarter.height
        + fw.height
        - fct_region_year.height
        + dc.height
        - dim_country.height
        + dd.height
        - dim_date.height
        + dhs.height
        - dim_region.height
    )
    premise(dropped == 0, f"{dropped} rows were dropped and the build does not say why")
    print(f"rows dropped: {dropped}")

    # ---------------------------------------------------------------- app payload
    # MEAN OF COUNTRY MEANS, to match every other panel's cut. The pooled figure is carried
    # alongside under `pooled_*` and is 1.5pp higher on ED 4-hour performance, because pooling
    # 5,936 region-quarters weights the UK and US at 12 regions each. An earlier build shipped
    # the pooled values under a panel headed "mean of country means" - the same number wearing
    # the wrong quantifier that the 2026-07 audit found in every CRITICAL.
    phase_rows = (
        mart_country_phase.group_by("pandemic_phase")
        .agg(*[pl.col(m).mean().round(6).alias(m) for m in PERF_MEASURES])
        .join(
            perf_j.group_by("pandemic_phase").agg(
                *[pl.col(m).mean().round(6).alias(f"pooled_{m}") for m in PERF_MEASURES]
            ),
            on="pandemic_phase",
        )
        .join(dim_date.select("pandemic_phase", "phase_order").unique(), on="pandemic_phase")
        .sort("phase_order")
    )
    quarter_rows = (
        perf_j.group_by("date_id")
        .agg(*[pl.col(m).mean().round(6).alias(f"pooled_{m}") for m in PERF_MEASURES])
        .join(
            mart_country_quarter.group_by("date_id").agg(
                *[pl.col(m).mean().round(6).alias(f"cmean_{m}") for m in PERF_MEASURES]
            ),
            on="date_id",
        )
        .join(
            dim_date.select(
                "date_id", "year_quarter", "year", "quarter", "pandemic_phase", "phase_order"
            ),
            on="date_id",
        )
        .sort("date_id")
    )
    year_rows = (
        mart_country_year.group_by("year")
        .agg(
            *[pl.col(m).mean().round(6).alias(m) for m in PERF_MEASURES + WF_MEASURES],
        )
        .sort("year")
    )

    # The parquet layer is complete; the browser payload carries only the columns a panel draws.
    # Trimming is a load-time decision, not a modelling one - `just verify` recomputes against
    # parquet, so a column the page does not ship is still verifiable and still in the model.
    SHOCK_SERIES = [
        "icu_occupancy_pct",
        "ed_4hr_pct",
        "elective_wait_weeks",
        "respiratory_illness_pct",
        "excess_mortality_per_100k",
    ]
    REGION_COLS = [
        "readmission_30d_pct",
        "burnout_index",
        "vacancy_rate_pct",
        "elective_wait_weeks",
    ]
    dump_json("countries.json", mart_country.to_dicts())
    dump_json(
        "country_quarter.json",
        mart_country_quarter.select("country_id", "date_id", *SHOCK_SERIES).to_dicts(),
    )
    dump_json("country_year.json", mart_country_year.to_dicts())
    dump_json("country_phase.json", mart_country_phase.to_dicts())
    dump_json("quarters.json", quarter_rows.to_dicts())
    dump_json("phases.json", phase_rows.to_dicts())
    dump_json("years.json", year_rows.to_dicts())
    dump_json(
        "regions.json",
        mart_region.select(
            "system_id",
            "country_id",
            "system_code",
            "area_type",
            "population_thousands",
            *REGION_COLS,
        ).to_dicts(),
    )
    dump_json("measures.json", dim_measure.to_dicts())
    dump_json("contract.json", dim_contract.to_dicts())
    dump_json("evidence.json", dim_evidence.to_dicts())
    dump_json(
        "meta.json",
        {
            "title": "Health Systems 2018-2024",
            "subtitle": "Everyone was hit. The gap opened afterwards.",
            "footer": "Synthetic data, DataDNA November 2026 challenge.",
            "countries": dim_country.height,
            "regions": dim_region.height,
            "quarters": dim_date.height,
            "region_quarters": fct_region_quarter.height,
            "region_years": fct_region_year.height,
            "scope_start": str(dim_date["quarter_start_date"].min()),
            "scope_end": str(dim_date["quarter_end_date"].max()),
            "contract_claims": dim_contract.height,
            "contract_holds": int((dim_contract["verdict"] == "HOLDS").sum()),
            "measures": int(dim_measure.height - 1),
        },
    )

    total = sum(p.stat().st_size for p in PUBLIC.glob("*.json"))
    print(f"app payload: {len(list(PUBLIC.glob('*.json')))} files, {total / 1024:,.0f} KiB")

    # Parquet and the browser payload must hold the SAME double for every measure (2026/07).
    reread = pl.read_parquet(CURATED / "mart_country.parquet")
    payload = json.loads((PUBLIC / "countries.json").read_text(encoding="utf-8"))
    for row in payload:
        src_row = reread.filter(pl.col("country_id") == row["country_id"]).row(0, named=True)
        for k, v in row.items():
            if isinstance(v, float):
                premise(
                    v == src_row[k],
                    f"payload and parquet disagree on {k} for country {row['country_id']}: "
                    f"{v!r} vs {src_row[k]!r}",
                )
    print("parquet and payload are bit-identical on every float in mart_country")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
