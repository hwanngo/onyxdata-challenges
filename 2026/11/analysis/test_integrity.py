"""Pin the load-bearing G2/G3 outputs against the immutable raw archive.

If any of these move, a published claim moved with it - rewrite the ledger, do not loosen the test.

Three of them exist specifically because an earlier version of `integrity.py` got the answer wrong
in a way no value check would catch: the area-type and seasonality nulls were first tested at the
wrong grain and reported confident violations. The tests below pin the *verdicts* and the test
design, not only the numbers.
"""

from __future__ import annotations

import importlib.util
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("integrity_2026_11", HERE / "integrity.py")
integrity = importlib.util.module_from_spec(spec)
assert spec.loader is not None
spec.loader.exec_module(integrity)


@pytest.fixture(scope="module")
def r() -> dict:
    return integrity.analyze(integrity.find_data_dir())


# ------------------------------------------------------------------ contract
def test_only_one_documented_claim_fails(r):
    cs = r["contract_summary"]
    assert cs["claims"] == 40
    assert cs["fails"] == ["C-hosp-across"]


def test_row_counts_and_keys_are_exactly_as_documented(r):
    by_id = {c["id"]: c for c in r["contract"]}
    for name, want in (
        ("dim_country", 32),
        ("dim_date", 28),
        ("dim_health_system", 212),
        ("fact_health_performance", 5936),
        ("fact_workforce", 1484),
    ):
        assert by_id[f"C-rows-{name}"]["observed"] == want
        assert by_id[f"C-pk-{name}"]["holds"]


def test_both_join_paths_to_country_always_agree(r):
    by_id = {c["id"]: c for c in r["contract"]}
    assert by_id["C-path"]["observed"] == {
        "fact_health_performance": 0,
        "fact_workforce": 0,
    }
    assert by_id["C-fk"]["observed"] == dict.fromkeys(
        [
            "fact_health_performance.system_id",
            "fact_health_performance.country_id",
            "fact_health_performance.date_id",
            "fact_workforce.system_id",
            "fact_workforce.country_id",
            "fact_workforce.date_id",
        ],
        0,
    )


def test_hospitals_count_is_within_country_only(r):
    by_id = {c["id"]: c for c in r["contract"]}
    assert by_id["C-hosp-within"]["holds"]
    across = by_id["C-hosp-across"]
    assert not across["holds"]
    # the undocumented per-country divisor, which is what makes the column non-comparable
    assert across["observed"]["beds_per_hospital_min"]["country"] == "Mexico"
    assert across["observed"]["beds_per_hospital_max"]["country"] == "Austria"
    assert 9.0 < across["observed"]["max_over_min"] < 10.0


# ------------------------------------------------------------------ declared nulls
def test_area_type_declared_null_holds_with_a_working_positive_control(r):
    d1 = r["declared_nulls"]["D1_area_type_no_gradient"]
    # nothing survives correction across the 18 measures
    assert d1["measures_surviving_bonferroni"] == []
    assert d1["max_eta2"] < 0.07
    assert d1["min_perm_p"] > d1["bonferroni_alpha"]
    # and the control proves the test can see an effect that is really there
    ctrl = r["declared_nulls"]["D1b_positive_control"]["per_measure"]
    for m in ("population_thousands", "hospitals_count"):
        assert ctrl[m]["perm_p"] < 0.001
        assert ctrl[m]["eta2_region_level_within_country"] > d1["max_eta2"]


def test_area_type_test_is_run_at_region_level_not_row_level(r):
    # the row-level version of this test reported 11 of 18 measures in violation. If n_regions
    # ever reads 5,936 again, the clustering has been lost and the verdict above is worthless.
    per = r["declared_nulls"]["D1_area_type_no_gradient"]["per_measure"]
    assert {v["n_regions"] for v in per.values()} == {212}


def test_seasonality_declared_null_holds_in_the_uncontaminated_window(r):
    d2 = r["declared_nulls"]["D2_no_seasonality"]
    assert d2["pre_era_measures_surviving_bonferroni"] == []
    # the single survivor overall is one measure, in the post window only, and its amplitude is
    # below the smallest effect the test is powered to find
    assert d2["measures_surviving_bonferroni"] == ["mortality_per_1000"]
    mort = d2["per_measure"]["mortality_per_1000"]
    assert mort["max_abs_seasonal_factor"] < mort["mde_amplitude"]
    # a season repeats; this does not - the Q4 factor comes from 2023 alone
    assert set(mort["factors_by_year"]) == {2018, 2019, 2023, 2024}


def test_the_crude_rate_caveat_has_no_column_behind_it(r):
    d3 = r["declared_nulls"]["D3_no_age_structure"]
    assert d3["columns_matching_age_like_names"] == []


# ------------------------------------------------------------------ structure
def test_country_explains_almost_everything_for_nine_measures(r):
    v = r["variance_shares"]
    high = sorted(k for k, s in v.items() if s["country"] >= 0.89)
    assert high == [
        "avg_length_of_stay_days",
        "beds_per_1000",
        "cancer_incidence_per_100k",
        "cardiovascular_prevalence_pct",
        "diabetes_prevalence_pct",
        "doctors_per_1000",
        "health_spend_per_capita_usd",
        "international_recruit_pct",
        "nurses_per_1000",
    ]
    # mortality_per_1000 is the tenth, just under the line, and is named as such wherever the
    # count of nine is published
    assert 0.88 < v["mortality_per_1000"]["country"] < 0.89
    # burnout is the mirror image: a clock, not a geography
    assert v["burnout_index"]["year"] > 0.5 > v["burnout_index"]["country"]


def test_regions_carry_a_persistent_identity_that_area_type_does_not_explain(r):
    ident = r["region_identity"]
    assert min(x["r_split_half"] for x in ident.values()) > 0.6
    assert all(x["ci_lo"] > x["mde_r_at_212"] for x in ident.values())
    # region explains at least as much as country for every measure, and far more for two
    v = r["variance_shares"]
    assert all(v[m]["region"] >= v[m]["country"] for m in ident)
    assert v["readmission_30d_pct"]["region"] > 3 * v["readmission_30d_pct"]["country"]


def test_pooling_rows_overstates_precision_by_a_known_factor(r):
    d = r["design_effect"]
    assert d["cancer_incidence_per_100k"]["effective_n"] < 35
    assert d["cancer_incidence_per_100k"]["se_inflation"] > 13
    assert d["burnout_index"]["se_inflation"] < 3


# ------------------------------------------------------------------ the questions
def test_the_shock_was_universal(r):
    q1 = r["questions"]["Q1_icu"]
    assert (q1["pooled_pre"], q1["pooled_acute"]) == (72.3091, 81.8149)
    assert q1["countries_rising"] == 32 and q1["countries_falling"] == 0
    q4 = r["questions"]["Q4_elective_2021_vs_2019"]
    assert q4["countries_rising"] == 32
    assert 1.88 < q4["pooled_ratio"] < 1.89


def test_acute_care_fell_furthest_after_the_acute_phase(r):
    q2 = r["questions"]["Q2_ed"]
    assert q2["worst_phase"] == "Recovery"
    assert q2["trough_quarter"] == "2022 Q3"
    assert q2["drop_from_pre_pp"]["Acute Pandemic"] > q2["drop_from_pre_pp"]["Post-Pandemic"]
    assert q2["drop_from_pre_pp"]["Recovery"] < q2["drop_from_pre_pp"]["Acute Pandemic"]
    # both framings of "how much has it recovered" are published, each with its cut named
    assert (
        q2["share_of_gap_recovered_post_phase_mean"] < q2["share_of_gap_recovered_by_2024_q4"] < 0.5
    )
    assert q2["final_quarter"]["gap_to_pre_pp"] < -8.0


def test_nobody_cleared_the_backlog_and_the_uk_is_last(r):
    rec = r["probes"]["recovery_2024_ratio_drivers"]
    assert rec["countries_back_at_or_below_2019"] == 0
    ranked = list(rec["ratio_by_country"])
    assert ranked[:5] == ["Sweden", "Germany", "Finland", "Norway", "Denmark"]
    assert ranked[-1] == "United Kingdom"
    assert rec["ratio_by_country"]["United Kingdom"] > 1.9


def test_the_uk_shock_was_milder_than_the_eu_and_its_recovery_worse(r):
    q6 = r["questions"]["Q6_uk_elective"]
    assert q6["2021"]["uk_to_eu_ratio"] < 1.0 and q6["2021"]["eu_countries_above_uk"] == 9
    assert q6["2024"]["uk_to_eu_ratio"] > 1.3 and q6["2024"]["eu_countries_above_uk"] == 1


def test_the_uk_spending_gap_is_a_constant(r):
    by_year = r["questions"]["Q7_spending"]["by_year"]
    ratios = [v["ratio"] for v in by_year.values()]
    assert max(ratios) - min(ratios) < 0.01
    assert 0.86 < sum(ratios) / len(ratios) < 0.87


def test_burnout_peaks_in_2022_in_every_country(r):
    q8 = r["questions"]["Q8_burnout_year"]
    assert q8["peak_year"] == 2022
    assert q8["rose_every_year_to_peak"]
    assert q8["countries_peaking_in_peak_year"] == 32


def test_burnout_predicts_vacancies_in_time_but_not_across_systems(r):
    g = r["questions"]["Q9_burnout_vacancy"]["grains"]
    assert 0.57 < g["region_year"]["r"] < 0.59
    assert g["country_means"]["p"] > 0.3
    assert abs(g["country_means"]["r"]) < g["country_means"]["mde_r_at_32"]
    assert g["within_country"]["r"] > g["region_year"]["r"]
    assert g["within_country_over_time"]["r"] > 0.9
    # the rank correlation is what the page prints, so pin it and the three named examples
    assert abs(g["country_means"]["spearman"]) < 0.02
    ranks = r["questions"]["Q9_burnout_vacancy"]["country_ranks"]
    assert (ranks["Sweden"]["rank_burnout"], ranks["Sweden"]["rank_vacancy"]) == (1, 17)
    assert (ranks["Rwanda"]["rank_burnout"], ranks["Rwanda"]["rank_vacancy"]) == (29, 4)
    assert (ranks["Denmark"]["rank_burnout"], ranks["Denmark"]["rank_vacancy"]) == (17, 32)


def test_recorded_cancer_diverges_between_rich_and_poor(r):
    q13 = r["questions"]["Q13_cancer"]
    assert q13["High income"]["slope_country_weighted"]["slope"] > 0
    assert q13["Low income"]["slope_country_weighted"]["slope"] < 0
    assert q13["ratio_high_to_low_2018"] < q13["ratio_high_to_low_2024"]


def test_disease_slopes_are_one_global_trend_not_six_regional_ones(r):
    for m in ("cardiovascular_prevalence_pct", "diabetes_prevalence_pct"):
        slopes = [v["slope_pp_per_year"] for v in r["questions"]["Q12_disease_slopes"][m].values()]
        assert max(slopes) - min(slopes) < 0.06
        assert min(slopes) > 0


def test_nothing_in_the_file_predicts_recovery_but_the_design_can_find_effects(r):
    # the null
    rec = r["probes"]["recovery_2024_ratio_drivers"]["pairs"]
    assert all(v["p"] > 0.05 for v in rec.values())
    # the positive control, at the same n and with the same method
    dp = r["probes"]["country_level_driver_pairs"]
    assert len(dp["surviving_bonferroni"]) >= 5
    assert "health_spend_per_capita_usd__ed_4hr_pct" in dp["surviving_bonferroni"]


def test_two_measures_never_responded_to_the_pandemic(r):
    assert r["probes"]["phase_response_by_measure"]["did_not_respond"] == [
        "avg_length_of_stay_days",
        "readmission_30d_pct",
    ]


def test_excess_mortality_percent_change_is_unpublishable(r):
    # the pre-pandemic baseline is essentially zero, so a percent change on it is meaningless and
    # its interval spans both signs. The page reports the absolute change instead.
    em = r["probes"]["phase_response_by_measure"]["per_measure"]["excess_mortality_per_100k"]
    assert em["ci_pct"]["lo"] < 0 < em["ci_pct"]["hi"]
    assert abs(r["probes"]["excess_mortality"]["pre_mean"]) < 1.0
