"""Metric assertions for the 2026/11 curated model (Gate G4).

Independent path: DuckDB SQL over data/curated/*.parquet, compared against
  (a) a recomputation from the RAW CSVs in the same connection, and
  (b) analysis/integrity.json, which pandas/scipy computed from the raw CSVs.
Three engines or inputs, one answer - or the test fails.

The assertions are grouped so a failure says what broke: lineage, then the grain and the design
effect that follows from it, then each published figure, then the properties the model is built to
make inexpressible.
"""

from __future__ import annotations

import json
from pathlib import Path

import duckdb
import pytest

MONTH = Path(__file__).resolve().parents[1]
CURATED = MONTH / "data" / "curated"
AUDIT = json.loads((MONTH / "analysis" / "integrity.json").read_text(encoding="utf-8"))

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


def raw_dir() -> Path:
    hit = next(MONTH.rglob("fact_health_performance.csv"), None)
    assert hit is not None, "raw archive missing - run `just fetch 2026 11`"
    return hit.parent


@pytest.fixture(scope="module")
def con():
    c = duckdb.connect()
    for pq in sorted(CURATED.glob("*.parquet")):
        c.execute(f"CREATE VIEW {pq.stem} AS SELECT * FROM read_parquet('{pq}')")
    d = raw_dir()
    for name in (
        "dim_country",
        "dim_date",
        "dim_health_system",
        "fact_health_performance",
        "fact_workforce",
    ):
        c.execute(f"CREATE VIEW raw_{name} AS SELECT * FROM read_csv_auto('{d / f'{name}.csv'}')")
    c.execute("""CREATE VIEW raw_perf AS
        SELECT f.*, d.year, d.quarter, d.year_quarter, d.pandemic_phase,
               c.country_name, c.who_region, c.income_group, c.is_eu_member
        FROM raw_fact_health_performance f
        JOIN raw_dim_date d USING(date_id) JOIN raw_dim_country c USING(country_id)""")
    c.execute("""CREATE VIEW raw_wf AS
        SELECT w.*, c.country_name, c.income_group, c.is_eu_member
        FROM raw_fact_workforce w JOIN raw_dim_country c USING(country_id)""")
    return c


def one(con, sql):
    return con.execute(sql).fetchone()[0]


def close(a, b, rel=1e-9):
    assert a == pytest.approx(b, rel=rel), f"{a!r} != {b!r}"


# ------------------------------------------------------------------ lineage
def test_no_rows_dropped(con):
    assert one(con, "SELECT count(*) FROM fct_region_quarter") == 5936
    assert one(con, "SELECT count(*) FROM fct_region_year") == 1484
    assert one(con, "SELECT count(*) FROM dim_country") == 32
    assert one(con, "SELECT count(*) FROM dim_date") == 28
    assert one(con, "SELECT count(*) FROM dim_region") == 212


def test_curated_facts_are_byte_equal_to_raw(con):
    for table, raw in (
        ("fct_region_quarter", "raw_fact_health_performance"),
        ("fct_region_year", "raw_fact_workforce"),
    ):
        assert (
            one(con, f"SELECT count(*) FROM (SELECT * FROM {table} EXCEPT SELECT * FROM {raw})")
            == 0
        )
        assert (
            one(con, f"SELECT count(*) FROM (SELECT * FROM {raw} EXCEPT SELECT * FROM {table})")
            == 0
        )


def test_marts_reconcile_to_the_facts(con):
    # every mart is a mean of the fact, so the unweighted mean of a country's regions must match
    for m in PERF_MEASURES:
        close(
            one(con, f"SELECT avg({m}) FROM mart_country_quarter"),
            one(
                con,
                f"""SELECT avg(v) FROM (SELECT avg({m}) AS v FROM raw_perf
                    GROUP BY country_id, date_id)""",
            ),
        )
    for m in WF_MEASURES:
        close(
            one(con, f"SELECT avg({m}) FROM mart_country_year"),
            one(
                con,
                f"""SELECT avg(v) FROM (SELECT avg({m}) AS v FROM raw_wf
                    GROUP BY country_id, survey_year)""",
            ),
        )


def test_mart_country_is_exactly_32_rows_and_mart_region_212(con):
    assert one(con, "SELECT count(*) FROM mart_country") == 32
    assert one(con, "SELECT count(*) FROM mart_region") == 212
    assert one(con, "SELECT count(*) FROM mart_country_quarter") == 32 * 28
    assert one(con, "SELECT count(*) FROM mart_country_year") == 32 * 7
    assert one(con, "SELECT count(*) FROM mart_country_phase") == 32 * 4


def test_both_join_paths_to_country_agree(con):
    assert (
        one(
            con,
            """SELECT count(*) FROM fct_region_quarter f JOIN dim_region r USING(system_id)
               WHERE f.country_id <> r.country_id""",
        )
        == 0
    )
    assert (
        one(
            con,
            """SELECT count(*) FROM fct_region_year f JOIN dim_region r USING(system_id)
               WHERE f.country_id <> r.country_id""",
        )
        == 0
    )


# ------------------------------------------------------------------ grain and design effect
def test_dim_measure_carries_the_variance_decomposition(con):
    rows = con.execute(
        """SELECT measure, var_country, design_effect, effective_n, se_inflation
           FROM dim_measure WHERE icc_country IS NOT NULL"""
    ).fetchall()
    assert len(rows) == 18
    by_m = {r[0]: r for r in rows}
    for m in PERF_MEASURES + WF_MEASURES:
        close(by_m[m][1], AUDIT["variance_shares"][m]["country"], rel=1e-6)
        close(by_m[m][2], AUDIT["design_effect"][m]["design_effect"], rel=1e-6)
    # nine measures are country constants; pooling rows buys nothing for them
    assert one(con, "SELECT count(*) FROM dim_measure WHERE var_country >= 0.89") == 9
    assert one(con, "SELECT min(effective_n) FROM dim_measure WHERE icc_country IS NOT NULL") < 35
    assert one(con, "SELECT max(se_inflation) FROM dim_measure WHERE icc_country IS NOT NULL") > 13


def test_every_measure_is_declared_as_a_mean(con):
    # the archive's own instruction: "Use Average ... never Sum". hospitals_count is the single
    # exception and is simultaneously flagged non-comparable across countries.
    assert one(con, "SELECT count(*) FROM dim_measure WHERE aggregation <> 'mean'") == 1
    assert (
        one(con, "SELECT measure FROM dim_measure WHERE aggregation <> 'mean'") == "hospitals_count"
    )
    assert (
        one(con, "SELECT measure FROM dim_measure WHERE NOT cross_country_comparable")
        == "hospitals_count"
    )


def test_pooled_and_country_mean_are_different_numbers(con):
    # if these ever agree the weighting has been lost, and I1's caveat is wrong
    pooled = one(
        con, "SELECT avg(icu_occupancy_pct) FROM raw_perf WHERE pandemic_phase = 'Pre-Pandemic'"
    )
    cmean = one(con, "SELECT avg(icu_pre) FROM mart_country")
    # Both literals below were INVENTED in the first draft of this test and both were wrong -
    # caught here, which is what the test is for. The true values, agreeing between DuckDB and
    # pandas to 1.6e-15 relative (they sum in different orders, so the last bits are luck):
    close(pooled, 72.30906708595376, rel=1e-9)
    close(cmean, 71.16471354166666, rel=1e-9)
    assert abs(pooled - cmean) > 1.0


# ------------------------------------------------------------------ I1: the shock was universal
def test_icu_shock_is_universal(con):
    assert one(con, "SELECT count(*) FROM mart_country WHERE icu_shock_pp > 0") == 32
    close(one(con, "SELECT avg(icu_shock_pp) FROM mart_country"), 10.1516, rel=1e-4)
    close(
        one(con, "SELECT avg(icu_shock_pp) FROM mart_country"),
        AUDIT["questions"]["Q1_icu"]["country_delta_mean_pp"],
        rel=1e-6,
    )
    assert (
        one(con, "SELECT country_name FROM mart_country ORDER BY icu_shock_pp LIMIT 1")
        == "Australia"
    )
    assert (
        one(con, "SELECT country_name FROM mart_country ORDER BY icu_shock_pp DESC LIMIT 1")
        == "Egypt"
    )


def test_elective_shock_is_universal_but_not_uniform(con):
    assert one(con, "SELECT count(*) FROM mart_country WHERE shock_ratio_2021 > 1") == 32
    pooled = one(
        con,
        """SELECT (SELECT avg(elective_wait_weeks) FROM raw_perf WHERE year = 2021)
                / (SELECT avg(elective_wait_weeks) FROM raw_perf WHERE year = 2019)""",
    )
    close(pooled, 1.8827, rel=1e-4)
    # the brief's "how many moved by a similar amount" test, which fails: only 10 of 32
    assert (
        one(con, "SELECT count(*) FROM mart_country WHERE abs(shock_ratio_2021 - 1.8827) <= 0.10")
        == 10
    )


# ------------------------------------------------------------------ I2: the Recovery-phase trough
def test_acute_care_fell_furthest_after_the_acute_phase(con):
    rows = dict(
        con.execute(
            """SELECT d.pandemic_phase, avg(m.ed_4hr_pct) FROM mart_country_phase m
               JOIN (SELECT DISTINCT pandemic_phase, phase_order FROM dim_date) d
                 USING(pandemic_phase) GROUP BY 1"""
        ).fetchall()
    )
    # country-mean cut; the pooled cut is asserted separately below
    assert rows["Recovery"] < rows["Post-Pandemic"] < rows["Acute Pandemic"] < rows["Pre-Pandemic"]
    pooled = dict(
        con.execute("SELECT pandemic_phase, avg(ed_4hr_pct) FROM raw_perf GROUP BY 1").fetchall()
    )
    close(pooled["Pre-Pandemic"], 81.0926, rel=1e-4)
    close(pooled["Acute Pandemic"], 77.4256, rel=1e-4)
    close(pooled["Recovery"], 65.0947, rel=1e-4)
    close(pooled["Post-Pandemic"], 70.2763, rel=1e-4)
    assert one(con, "SELECT count(*) FROM mart_country WHERE ed_recovery_drop_pp >= 0") == 0


def test_ed_trough_quarter_and_final_gap(con):
    trough = con.execute(
        """SELECT d.year_quarter, avg(m.ed_4hr_pct) AS ed FROM mart_country_quarter m
           JOIN dim_date d USING(date_id) GROUP BY 1 ORDER BY ed LIMIT 1"""
    ).fetchone()
    assert trough[0] == "2022 Q3"
    q2 = AUDIT["questions"]["Q2_ed"]
    assert q2["trough_quarter"] == "2022 Q3"
    assert q2["final_quarter"]["quarter"] == "2024 Q4"
    assert q2["final_quarter"]["gap_to_pre_pp"] < -8.0
    # both framings of "share recovered" are carried, and they differ
    assert (
        q2["share_of_gap_recovered_post_phase_mean"] < q2["share_of_gap_recovered_by_2024_q4"] < 0.5
    )


# ------------------------------------------------------------------ I3: nobody recovered
def test_no_country_is_back_to_its_2019_elective_wait(con):
    assert one(con, "SELECT count(*) FROM mart_country WHERE recovery_ratio_2024 <= 1.0") == 0
    assert one(con, "SELECT count(*) FROM mart_country WHERE recovered") == 5
    close(one(con, "SELECT avg(recovery_ratio_2024) FROM mart_country"), 1.2881, rel=1e-4)


def test_the_best_five_are_the_five_the_brief_names(con):
    best = [
        r[0]
        for r in con.execute(
            "SELECT country_name FROM mart_country ORDER BY recovery_ratio_2024 LIMIT 5"
        ).fetchall()
    ]
    assert sorted(best) == ["Denmark", "Finland", "Germany", "Norway", "Sweden"]
    assert one(con, "SELECT count(*) FROM mart_country WHERE is_brief_follow_up") == 5
    assert one(con, "SELECT count(*) FROM mart_country WHERE is_brief_follow_up AND recovered") == 5


def test_the_worst_is_the_united_kingdom(con):
    worst = con.execute(
        "SELECT country_name, recovery_ratio_2024, recovery_rank FROM mart_country "
        "ORDER BY recovery_ratio_2024 DESC LIMIT 1"
    ).fetchone()
    assert worst[0] == "United Kingdom"
    assert worst[2] == 32
    close(worst[1], 1.9872, rel=1e-4)
    assert (
        one(
            con,
            "SELECT recovery_ratio_2024 FROM mart_country ORDER BY recovery_ratio_2024 DESC LIMIT 1 OFFSET 1",
        )
        < 1.70
    )


# ------------------------------------------------------------------ I4: the UK crossover
def test_the_uk_shock_was_milder_than_the_eu(con):
    uk = one(con, "SELECT shock_ratio_2021 FROM mart_country WHERE is_uk")
    close(uk, 1.7761, rel=1e-4)
    q6 = AUDIT["questions"]["Q6_uk_elective"]
    assert q6["2021"]["uk_to_eu_ratio"] < 1.0
    assert q6["2021"]["eu_countries_above_uk"] == 9
    assert q6["2024"]["uk_to_eu_ratio"] > 1.3
    assert q6["2024"]["eu_countries_above_uk"] == 1
    # the crossover year
    crossings = [y for y in ("2020", "2021", "2022", "2023", "2024") if q6[y]["uk_to_eu_ratio"] > 1]
    assert crossings == ["2022", "2023", "2024"]


def test_uk_is_the_vacancy_outlier(con):
    uk = one(con, "SELECT vacancy_rate_pct FROM mart_country WHERE is_uk")
    eu = one(con, "SELECT avg(vacancy_rate_pct) FROM mart_country WHERE is_eu_member")
    close(uk, 12.9452, rel=1e-4)
    close(eu, 7.8175, rel=1e-4)
    close(uk / eu, 1.6559, rel=1e-4)
    assert (
        one(
            con,
            "SELECT count(*) FROM mart_country WHERE is_eu_member AND vacancy_rate_pct > "
            "(SELECT vacancy_rate_pct FROM mart_country WHERE is_uk)",
        )
        == 0
    )


def test_uk_recovered_the_least_burnout_of_the_high_income_group(con):
    uk = one(con, "SELECT burnout_change FROM mart_country WHERE is_uk")
    others = one(con, "SELECT avg(burnout_change) FROM mart_country WHERE in_other_high_income")
    close(uk, -4.25, rel=1e-6)
    close(others, -8.8333, rel=1e-4)
    assert one(con, "SELECT count(*) FROM mart_country WHERE in_other_high_income") == 18
    # every country fell; the UK fell least among the 19 high-income systems
    assert one(con, "SELECT count(*) FROM mart_country WHERE burnout_change >= 0") == 0
    assert (
        one(
            con,
            """SELECT count(*) FROM mart_country
               WHERE (is_uk OR in_other_high_income) AND burnout_change
                   > (SELECT burnout_change FROM mart_country WHERE is_uk)""",
        )
        == 0
    )


def test_the_uk_spending_gap_is_a_constant(con):
    rows = con.execute(
        """WITH uk AS (SELECT year, avg(health_spend_per_capita_usd) AS s FROM mart_country_year
                       WHERE country_id = (SELECT country_id FROM dim_country WHERE is_uk) GROUP BY 1),
                eu AS (SELECT year, avg(health_spend_per_capita_usd) AS s FROM mart_country_year
                       WHERE country_id IN (SELECT country_id FROM dim_country WHERE is_eu_member)
                       GROUP BY 1)
           SELECT uk.year, uk.s / eu.s FROM uk JOIN eu USING(year) ORDER BY uk.year"""
    ).fetchall()
    ratios = [r[1] for r in rows]
    assert len(ratios) == 7
    assert max(ratios) - min(ratios) < 0.01
    uk = one(con, "SELECT health_spend_per_capita_usd FROM mart_country WHERE is_uk")
    eu = one(con, "SELECT avg(health_spend_per_capita_usd) FROM mart_country WHERE is_eu_member")
    close(uk, 4781.2, rel=1e-5)
    close(eu, 5537.091518, rel=1e-6)


# ------------------------------------------------------------------ I5: the null and its control
def test_nothing_predicts_recovery(con):
    rows = con.execute(
        """SELECT evidence_key, value, p_value FROM dim_evidence
           WHERE evidence_key LIKE 'recovery.r.%'"""
    ).fetchall()
    assert len(rows) == 6
    assert all(p > 0.05 for _, _, p in rows)
    mde = one(con, "SELECT value FROM dim_evidence WHERE evidence_key = 'recovery.mde_r'")
    assert all(abs(v) < mde for _, v, _ in rows)


def test_the_same_design_finds_six_level_associations(con):
    rows = con.execute(
        """SELECT evidence_key, value, p_value FROM dim_evidence
           WHERE evidence_key LIKE 'control.r.%'"""
    ).fetchall()
    assert len(rows) == 6
    assert all(p < 0.00278 for _, _, p in rows)
    # and they reproduce in SQL from the curated country mart
    close(
        one(
            con,
            "SELECT corr(health_spend_per_capita_usd, ed_4hr_pct) FROM mart_country",
        ),
        0.5816,
        rel=1e-3,
    )
    close(
        one(con, "SELECT corr(beds_per_1000, avg_length_of_stay_days) FROM mart_country"),
        0.8984,
        rel=1e-3,
    )


# ------------------------------------------------------------------ supporting
def test_burnout_vacancy_grain_trap(con):
    g = {
        r[0]: (r[1], r[2])
        for r in con.execute(
            "SELECT evidence_key, value, n FROM dim_evidence WHERE evidence_key LIKE 'burnout_vacancy.r.%'"
        ).fetchall()
    }
    close(g["burnout_vacancy.r.region_year"][0], 0.579804, rel=1e-6)
    close(g["burnout_vacancy.r.country_means"][0], 0.164367, rel=1e-6)
    assert g["burnout_vacancy.r.region_year"][1] == 1484
    assert g["burnout_vacancy.r.country_means"][1] == 32
    # reproduced in SQL from the curated marts, two different tables
    close(
        one(con, "SELECT corr(burnout_index, vacancy_rate_pct) FROM fct_region_year"),
        0.579804,
        rel=1e-5,
    )
    close(
        one(con, "SELECT corr(burnout_index, vacancy_rate_pct) FROM mart_country"),
        0.164367,
        rel=1e-5,
    )
    rho = one(
        con,
        "SELECT value FROM dim_evidence WHERE evidence_key = 'burnout_vacancy.spearman.country_means'",
    )
    assert abs(rho) < 0.02


def test_burnout_peaks_in_2022_everywhere(con):
    peaks = con.execute(
        """SELECT year, count(*) FROM (
             SELECT country_id, year, burnout_index,
                    row_number() OVER (PARTITION BY country_id ORDER BY burnout_index DESC) AS rn
             FROM mart_country_year) WHERE rn = 1 GROUP BY 1"""
    ).fetchall()
    assert peaks == [(2022, 32)]
    close(
        one(con, "SELECT avg(burnout_index) FROM fct_region_year WHERE survey_year = 2022"),
        72.2604,
        rel=1e-5,
    )


def test_recorded_cancer_diverges(con):
    rows = dict(
        con.execute(
            """SELECT c.income_group, (avg(CASE WHEN y.year=2024 THEN y.cancer_incidence_per_100k END)
                                     - avg(CASE WHEN y.year=2018 THEN y.cancer_incidence_per_100k END)) / 6
               FROM mart_country_year y JOIN dim_country c USING(country_id)
               WHERE c.income_group IN ('High income','Low income') GROUP BY 1"""
        ).fetchall()
    )
    assert rows["High income"] > 0 > rows["Low income"]
    close(rows["High income"], 3.983133, rel=1e-4)
    close(rows["Low income"], -1.448950, rel=1e-4)
    # the fitted slopes in dim_evidence are the published ones and have the same signs
    hi = one(con, "SELECT value FROM dim_evidence WHERE evidence_key = 'cancer.slope.high_income'")
    lo = one(con, "SELECT value FROM dim_evidence WHERE evidence_key = 'cancer.slope.low_income'")
    assert hi > 0 > lo


def test_two_measures_never_responded(con):
    # the phase test applies only to the 13 quarterly measures; the 5 annual workforce measures
    # have no phase cut at all, so `responded_to_pandemic` is false for them by absence, not by
    # evidence. Restricting to the quarterly fact is what makes the claim "two of thirteen".
    assert sorted(
        r[0]
        for r in con.execute(
            """SELECT measure FROM dim_measure
               WHERE NOT responded_to_pandemic AND fact = 'fct_region_quarter'"""
        ).fetchall()
    ) == ["avg_length_of_stay_days", "readmission_30d_pct"]
    assert (
        one(
            con,
            """SELECT count(*) FROM dim_measure
               WHERE responded_to_pandemic AND fact = 'fct_region_quarter'""",
        )
        == 11
    )


def test_area_type_explains_nothing_but_the_control_works(con):
    worst = one(
        con, "SELECT min(area_type_perm_p) FROM dim_measure WHERE area_type_perm_p IS NOT NULL"
    )
    alpha = one(
        con, "SELECT value FROM dim_evidence WHERE evidence_key = 'area_type.bonferroni_alpha'"
    )
    assert worst > alpha
    for m in ("population_thousands", "hospitals_count"):
        p = one(
            con, f"SELECT p_value FROM dim_evidence WHERE evidence_key = 'area_type.control.{m}'"
        )
        assert p < 0.001
    # region identity is real for every measure, so "area_type explains nothing" is not
    # "regions are identical"
    assert (
        one(
            con,
            "SELECT min(region_split_half_r) FROM dim_measure WHERE region_split_half_r IS NOT NULL",
        )
        > 0.6
    )


def test_contract_is_carried_as_data(con):
    assert one(con, "SELECT count(*) FROM dim_contract") == 40
    assert one(con, "SELECT count(*) FROM dim_contract WHERE verdict = 'HOLDS'") == 39
    assert one(con, "SELECT claim_id FROM dim_contract WHERE verdict = 'FAILS'") == "C-hosp-across"


def test_hospitals_count_is_not_comparable_across_countries(con):
    spread = one(
        con,
        """SELECT max(b) / min(b) FROM (SELECT country_id, avg(implied_beds_per_hospital) AS b
           FROM dim_region GROUP BY 1)""",
    )
    assert spread > 9.0
    # within a country it is exact
    worst_cv = one(
        con,
        """SELECT max(sd / mean) FROM (SELECT country_id,
             stddev_pop(implied_beds_per_hospital) AS sd, avg(implied_beds_per_hospital) AS mean
           FROM dim_region GROUP BY 1)""",
    )
    assert worst_cv < 0.06


def test_no_non_finite_value_reached_the_payload(con):
    public = MONTH / "app" / "public" / "data"
    for f in sorted(public.glob("*.json")):
        text = f.read_text(encoding="utf-8")
        assert "NaN" not in text, f"{f.name} contains a bare NaN token"
        assert "Infinity" not in text, f"{f.name} contains an Infinity token"
        json.loads(text)
