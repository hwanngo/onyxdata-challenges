"""Metric assertions for the 2026/12 curated model (Gate G4).

Curated Parquet is checked against the RAW CSVs, and the browser payload is checked against curated,
so a wrong number has to be wrong in two code paths before it can pass.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import duckdb
import pytest

MONTH = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(MONTH / "analysis"))
from integrity import OUT, connect  # noqa: E402

PAYLOAD = MONTH / "app" / "public" / "data"
AGES = ["18-24", "25-34", "35-44", "45-54", "55 and over"]


def load(name: str):
    return json.loads((PAYLOAD / f"{name}.json").read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def con():
    c = duckdb.connect()
    for pq in sorted((MONTH / "data" / "curated").glob("*.parquet")):
        c.execute(f"CREATE VIEW {pq.stem} AS SELECT * FROM read_parquet('{pq}')")
    return c


@pytest.fixture(scope="module")
def raw():
    return connect()


def one(c, sql):
    return c.execute(sql).fetchone()[0]


RATE = "1200.0 * count(*) FILTER (is_vol_leaving) / count(*) FILTER (headcount_flag)"
BASE = "fct_employee_month JOIN dim_month USING (month_end_date) JOIN dim_site USING (site_id)"


# ---------------------------------------------------------------- lineage
@pytest.mark.parametrize(
    ("cur", "src"),
    [
        ("fct_employee_month", "fact_headcount_monthly"),
        ("fct_absence", "fact_absence"),
        ("fct_requisition", "fact_recruitment"),
        ("fct_survey", "fact_engagement_survey"),
        ("dim_employee", "dim_employee"),
        ("dim_site", "dim_location"),
    ],
)
def test_no_row_dropped(con, raw, cur, src):
    assert one(con, f"SELECT count(*) FROM {cur}") == one(raw, f"SELECT count(*) FROM {src}")


def test_every_documented_promise_holds():
    assert all(c["verdict"] == "HOLDS" for c in json.loads(OUT.read_text())["contract"])


def test_joins_do_not_fan_out(con):
    assert one(con, f"SELECT count(*) FROM {BASE}") == one(
        con, "SELECT count(*) FROM fct_employee_month"
    )


# ---------------------------------------------------------------- turnover without a leaver flag
def test_each_voluntary_leaver_is_counted_once(con, raw):
    in_window = one(raw, "SELECT count(*) FROM dim_employee WHERE leaver_type = 'Voluntary'")
    n, distinct = con.execute(
        "SELECT count(*), count(DISTINCT employee_id) FROM fct_employee_month WHERE is_vol_leaving"
    ).fetchone()
    assert n == distinct == in_window


def test_store_turnover_from_raw(con, raw):
    sql = """SELECT 1200.0 * count(*) FILTER (last_day(e.termination_date) = f.month_end_date AND e.leaver_type = 'Voluntary')
        / count(*) FILTER (f.headcount_flag) FROM fact_headcount_monthly f JOIN dim_employee e USING (employee_id)
        JOIN dim_location l ON l.location_id = f.location_id
        WHERE l.site_type = 'Store' AND f.month_end_date BETWEEN DATE '{}' AND DATE '{}'"""
    for period, a, b, expected in [
        ("Pre-Reset", "2024-01-31", "2025-03-31", 41.81),
        ("Post-Reset", "2025-07-31", "2026-09-30", 24.43),
    ]:
        cur = one(
            con,
            f"SELECT {RATE} FROM {BASE} WHERE site_type = 'Store' AND reset_period = '{period}'",
        )
        assert cur == pytest.approx(one(raw, sql.format(a, b)))
        assert cur == pytest.approx(expected, abs=0.01)


def test_periods_are_fifteen_three_fifteen(con):
    got = dict(con.execute("SELECT reset_period, count(*) FROM dim_month GROUP BY 1").fetchall())
    assert got == {"Pre-Reset": 15, "Transition": 3, "Post-Reset": 15}


def test_comparison_change_interval_contains_zero(con):
    ev = dict(con.execute("SELECT stat, value FROM dim_evidence").fetchall())
    assert ev["ctl_change_lo"] < 0 < ev["ctl_change_hi"]
    assert ev["did_hi"] < 0


# ---------------------------------------------------------------- claims made in words on the page
def test_career_is_the_top_store_reason_after_and_not_before(con):
    def top(period: str) -> str:
        return one(
            con,
            f"SELECT vol_reason FROM {BASE} WHERE is_vol_leaving AND site_type = 'Store' "
            f"AND reset_period = '{period}' GROUP BY 1 ORDER BY count(*) DESC LIMIT 1",
        )

    assert (top("Pre-Reset"), top("Post-Reset")) == ("Pay", "Career Progression")


def test_job_board_is_biggest_channel_and_worst_retention(con):
    got = con.execute(
        "SELECT recruitment_source, count(*), avg(resigned_first_year::INT) FROM dim_employee WHERE in_first_year_cohort GROUP BY 1"
    ).fetchall()
    assert max(got, key=lambda r: r[1])[0] == max(got, key=lambda r: r[2])[0] == "Job Board"
    assert min(got, key=lambda r: r[2])[0] == "Employee Referral"


def test_first_year_cohort_all_had_a_full_year(con):
    assert one(
        con,
        "SELECT max(hire_date) + INTERVAL 365 DAY <= DATE '2026-09-30' FROM dim_employee WHERE in_first_year_cohort",
    )


def test_career_statement_rose_less_than_rota_and_pay(con):
    a, b = (
        con.execute(
            f"SELECT avg(q_rota_hours), avg(q_fair_pay), avg(q_career) FROM fct_survey JOIN dim_site USING (site_id) WHERE site_type = 'Store' AND survey_wave = '{w}'"
        ).fetchone()
        for w in ("October 2024", "June 2026")
    )
    assert 0 < b[2] - a[2] < min(b[0] - a[0], b[1] - a[1])


def test_full_time_store_colleagues_were_already_above_the_floor(con):
    assert (
        one(
            con,
            "SELECT min(contracted_hours_per_week) FROM fct_employee_month JOIN dim_employee USING (employee_id) JOIN dim_site USING (site_id) WHERE site_type = 'Store' AND contract_type = 'Full Time'",
        )
        > 16
    )


# ---------------------------------------------------------------- payload: the browser rebuilds the fact exactly
def test_employee_records_rebuild_every_monthly_row(con):
    e, sites = load("employees"), load("sites")
    built = set()
    for i in range(len(e["s"])):
        shift = lambda m, i=i: "Night" if e["n1" if m >= e["nc"][i] else "n"][i] else "Day"  # noqa: E731
        age = lambda m, i=i: AGES[e["a1"][i] if m >= e["ac"][i] else e["a0"][i]]  # noqa: E731
        built |= {
            (i, m, sites[e["s"][i]]["id"], shift(m), age(m), "hc")
            for m in range(e["h0"][i], e["h1"][i] + 1)
        }
        if e["lm"][i] >= 0:
            m = e["lm"][i]
            built.add((i, m, sites[e["s"][i]]["id"], shift(m), age(m), "vol"))
    order = "(SELECT employee_id, row_number() OVER (ORDER BY employee_id) - 1 AS i FROM (SELECT DISTINCT employee_id FROM fct_employee_month))"
    sql = f"SELECT i, month_idx, site_id, shift, age_band, '{{}}' FROM fct_employee_month JOIN dim_month USING (month_end_date) JOIN {order} USING (employee_id) WHERE {{}}"
    want = set(con.execute(sql.format("hc", "headcount_flag")).fetchall()) | set(
        con.execute(sql.format("vol", "is_vol_leaving")).fetchall()
    )
    assert built == want


def test_payload_absence_and_survey_totals(con):
    a = load("absence")
    assert sum(r[3] for r in a) == pytest.approx(
        one(con, "SELECT sum(working_days_lost) FROM fct_absence"), abs=5
    )
    assert sum(r[2] for r in load("survey")) == one(con, "SELECT count(*) FROM fct_survey")


def test_payload_carries_no_employee_identifier():
    assert not any("employee" in k or k in {"id", "e"} for k in load("employees"))
