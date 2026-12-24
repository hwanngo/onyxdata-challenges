#!/usr/bin/env python3
"""2026/12 Wealdmere: raw CSV -> curated star (Parquet) -> browser payload (JSON). Gate G4.

    uv run python 2026/12/model/build.py

No row is dropped: every raw fact row reaches the curated layer and the counts are asserted.
Decisions the schema enforces, so a query cannot get them wrong:
  - is_vol_leaving sits on the monthly row, so a leaver and the headcount they are divided by
    always share a site, shift, grade and age band (there is no leaver flag in the source).
  - reset_period is on the month; Transition is its own value and never merges into either side.
  - Site is the monthly site, never dim_employee's latest record.
"""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

MONTH = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(MONTH / "analysis"))
from integrity import OUT as INTEGRITY  # noqa: E402
from integrity import connect  # noqa: E402

CURATED = MONTH / "data" / "curated"
PAYLOAD = MONTH / "app" / "public" / "data"
PAY_SNAPSHOT = "2026-04-30"

REASON_GROUP = """CASE leaver_reason WHEN 'Pay' THEN 'Pay' WHEN 'Hours and Scheduling' THEN 'Hours and Scheduling'
    WHEN 'Career Progression' THEN 'Career Progression' ELSE 'Everything else' END"""

TABLES = {
    "dim_site": """SELECT location_id AS site_id, site_code, site_name, site_type, region, store_format,
        planned_headcount, opened_date FROM dim_location ORDER BY site_id""",
    "dim_month": """SELECT month_end_date, any_value("year") AS "year", any_value(quarter_label) AS quarter_label,
        any_value(quarter_of_year) AS quarter_of_year, any_value(year_month) AS year_month,
        any_value(reset_period) AS reset_period,
        (row_number() OVER (ORDER BY month_end_date) - 1)::INT AS month_idx
        FROM dim_date GROUP BY month_end_date ORDER BY month_end_date""",
    "dim_job": "SELECT job_id, job_title, job_family, grade_id, is_manager FROM dim_job ORDER BY job_id",
    "dim_employee": f"""SELECT employee_id, gender, age_band_at_hire, contract_type, employment_type, hire_date,
        termination_date, leaver_type, leaver_reason,
        CASE WHEN leaver_type = 'Voluntary' THEN {REASON_GROUP} END AS reason_group,
        recruitment_source, manager_employee_id,
        (termination_date - hire_date)::INT AS days_employed,
        hire_date BETWEEN DATE '2024-01-01' AND DATE '2025-09-30' AS in_first_year_cohort,
        coalesce(leaver_type = 'Voluntary' AND termination_date - hire_date < 365, false) AS resigned_first_year,
        location_id AS latest_site_id FROM dim_employee ORDER BY employee_id""",
    "fct_employee_month": f"""SELECT f.snapshot_id, f.month_end_date, f.employee_id, f.location_id AS site_id, f.job_id,
        j.grade_id, f.shift, f.age_band, f.tenure_months, f.contracted_hours_per_week, f.fte, f.hourly_rate,
        f.headcount_flag, f.available_working_days,
        coalesce(last_day(e.termination_date) = f.month_end_date, false) AS is_leaving,
        coalesce(last_day(e.termination_date) = f.month_end_date AND e.leaver_type = 'Voluntary', false) AS is_vol_leaving,
        CASE WHEN last_day(e.termination_date) = f.month_end_date AND e.leaver_type = 'Voluntary'
             THEN {REASON_GROUP} END AS vol_reason_group,
        CASE WHEN last_day(e.termination_date) = f.month_end_date AND e.leaver_type = 'Voluntary'
             THEN e.leaver_reason END AS vol_reason,
        lag(j.grade_id) OVER (PARTITION BY f.employee_id ORDER BY f.month_end_date) AS prior_grade_id
        FROM fact_headcount_monthly f JOIN dim_job j USING (job_id) JOIN dim_employee e USING (employee_id)
        ORDER BY f.snapshot_id""",
    "fct_absence": """SELECT absence_id, employee_id, location_id AS site_id, shift, start_date,
        last_day(start_date) AS month_end_date, duration_working_days, working_days_lost, absence_reason,
        is_long_term, is_open FROM fact_absence ORDER BY absence_id""",
    "fct_requisition": """SELECT r.requisition_id, r.location_id AS site_id, r.job_id, j.job_family, r.recruitment_source,
        r.opened_date, r.filled_date, r.days_to_fill, r.status, r.offers, r.offers_accepted, r.hired_employee_id
        FROM fact_recruitment r JOIN dim_job j USING (job_id) ORDER BY requisition_id""",
    "fct_survey": """SELECT response_id, survey_wave, wave_close_date, location_id AS site_id, tenure_band, enps_score,
        q_rota_hours, q_fair_pay, q_career, q_manager, q_wellbeing FROM fact_engagement_survey ORDER BY response_id""",
}
SAME_COUNT = {
    "fct_employee_month": "fact_headcount_monthly",
    "fct_absence": "fact_absence",
    "fct_requisition": "fact_recruitment",
    "fct_survey": "fact_engagement_survey",
    "dim_employee": "dim_employee",
    "dim_site": "dim_location",
}

REASONS = [
    "Pay",
    "Hours and Scheduling",
    "Career Progression",
    "Personal Circumstances",
    "Relocation",
    "Work Environment",
    "Return to Education",
    "Manager Relationship",
    "Other",
]
AGES = ["18-24", "25-34", "35-44", "45-54", "55 and over"]
SOURCES = [
    "Employee Referral",
    "Social Media",
    "Careers Website",
    "Recruitment Agency",
    "Job Board",
]
FAMILIES = [
    "Store Operations",
    "Logistics",
    "Customer Service",
    "Support Functions",
    "Commercial",
    "Technology",
]
WAVES = ["October 2024", "October 2025", "June 2026"]


def dump(name: str, obj: object) -> None:
    # allow_nan=False: a bare NaN is not JSON and would blank the whole page.
    text = json.dumps(obj, separators=(",", ":"), allow_nan=False, default=str)
    (PAYLOAD / f"{name}.json").write_text(text + "\n", encoding="utf-8")


def main() -> None:
    CURATED.mkdir(parents=True, exist_ok=True)
    shutil.rmtree(PAYLOAD, ignore_errors=True)
    PAYLOAD.mkdir(parents=True)
    con = connect()
    con.execute("CREATE SCHEMA cur")
    for name, sql in TABLES.items():
        con.execute(f"CREATE TABLE cur.{name} AS {sql}")
    for cur, raw in SAME_COUNT.items():
        a, b = (
            con.execute(f"SELECT count(*) FROM {t}").fetchone()[0]
            for t in (f"cur.{cur}", f"main.{raw}")
        )
        assert a == b, f"{cur}: {a} rows from {b}"

    integ = json.loads(INTEGRITY.read_text())
    con.execute(
        "CREATE TABLE cur.dim_contract (claim_id VARCHAR, promise VARCHAR, violations INT, verdict VARCHAR)"
    )
    con.executemany(
        "INSERT INTO cur.dim_contract VALUES (?, ?, ?, ?)",
        [(c["id"], c["promise"], c["violations"], c["verdict"]) for c in integ["contract"]],
    )
    con.execute("CREATE TABLE cur.dim_evidence (stat VARCHAR, value DOUBLE)")
    con.executemany("INSERT INTO cur.dim_evidence VALUES (?, ?)", list(integ["evidence"].items()))
    for name in [*TABLES, "dim_contract", "dim_evidence"]:
        con.execute(f"COPY cur.{name} TO '{CURATED / f'{name}.parquet'}' (FORMAT parquet)")

    # ------------------------------------------------------------------ browser payload
    def rows(sql: str) -> list[tuple]:
        return con.execute(sql).fetchall()

    sites = rows(
        "SELECT site_id, site_name, site_type, region, store_format FROM cur.dim_site ORDER BY 1"
    )
    s_ix = {r[0]: i for i, r in enumerate(sites)}
    dump(
        "sites",
        [dict(zip(("id", "name", "type", "region", "format"), r, strict=True)) for r in sites],
    )
    dump(
        "months",
        [
            {"ym": a, "q": b, "p": c, "k": d}
            for a, b, c, d in rows(
                "SELECT year_month, quarter_label, reset_period, quarter_of_year FROM cur.dim_month ORDER BY month_idx"
            )
        ],
    )

    # A colleague's 33 monthly rows compress losslessly: site never changes, shift changes for 7 people, age band changes at
    # most once, grade at most twice. test_metrics.py proves the reconstruction row for row.
    emp = rows("""
        SELECT e.employee_id, any_value(f.site_id), arg_min(f.shift, m.month_idx), arg_max(f.shift, m.month_idx), any_value(e.gender), any_value(e.recruitment_source),
          min(m.month_idx) FILTER (f.headcount_flag), max(m.month_idx) FILTER (f.headcount_flag),
          max(m.month_idx) FILTER (f.is_vol_leaving), any_value(f.vol_reason),
          arg_min(f.age_band, m.month_idx), arg_max(f.age_band, m.month_idx),
          any_value(e.days_employed), any_value(e.in_first_year_cohort), any_value(e.resigned_first_year),
          any_value(e.contract_type), any_value(e.leaver_type)
        FROM cur.fct_employee_month f JOIN cur.dim_month m USING (month_end_date) JOIN cur.dim_employee e USING (employee_id)
        GROUP BY 1 ORDER BY 1""")
    change = dict(
        rows("""SELECT employee_id, min(month_idx) FROM (SELECT employee_id, month_idx, age_band,
        lag(age_band) OVER (PARTITION BY employee_id ORDER BY month_idx) pb FROM cur.fct_employee_month
        JOIN cur.dim_month USING (month_end_date)) WHERE pb <> age_band GROUP BY 1""")
    )
    moved = dict(
        rows("""SELECT employee_id, min(month_idx) FROM (SELECT employee_id, month_idx, shift,
        lag(shift) OVER (PARTITION BY employee_id ORDER BY month_idx) ps FROM cur.fct_employee_month
        JOIN cur.dim_month USING (month_end_date)) WHERE ps <> shift GROUP BY 1""")
    )
    pay = dict(
        rows(f"""SELECT employee_id, round(hourly_rate * 100)::INT FROM cur.fct_employee_month
        WHERE headcount_flag AND month_end_date = DATE '{PAY_SNAPSHOT}'""")
    )
    grade = dict(
        rows(f"""SELECT employee_id, grade_id FROM cur.fct_employee_month
        WHERE headcount_flag AND month_end_date = DATE '{PAY_SNAPSHOT}'""")
    )
    cols: dict[str, list] = {
        k: []
        for k in (
            "s",
            "n",
            "n1",
            "nc",
            "g",
            "src",
            "h0",
            "h1",
            "lm",
            "r",
            "a0",
            "a1",
            "ac",
            "d",
            "c",
            "fy",
            "ft",
            "pay",
            "gr",
        )
    }
    for (
        eid,
        site,
        shift,
        shift1,
        gender,
        src,
        h0,
        h1,
        lm,
        reason,
        a0,
        a1,
        days,
        cohort,
        fy,
        ct,
        lt,
    ) in emp:
        for k, v in {
            "s": s_ix[site],
            "n": int(shift == "Night"),
            "n1": int(shift1 == "Night"),
            "nc": moved.get(eid, 99),
            "g": int(gender == "Female"),
            "src": SOURCES.index(src),
            "h0": 99 if h0 is None else h0,
            "h1": -1 if h1 is None else h1,
            "lm": -1 if lm is None else lm,
            "r": -1 if reason is None else REASONS.index(reason),
            "a0": AGES.index(a0),
            "a1": AGES.index(a1),
            "ac": change.get(eid, 99),
            "d": days if lt == "Voluntary" else -1,
            "c": int(cohort),
            "fy": int(fy),
            "ft": int(ct == "Full Time"),
            "pay": pay.get(eid, 0),
            "gr": grade.get(eid, 0),
        }.items():
            cols[k].append(v)
    dump("employees", cols)
    dump(
        "reqs",
        {
            k: list(v)
            for k, v in zip(
                ("s", "src", "f", "o", "a", "d"),
                zip(
                    *[
                        (
                            s_ix[s],
                            SOURCES.index(src),
                            FAMILIES.index(f),
                            o,
                            a,
                            -1 if d is None else d,
                        )
                        for s, src, f, o, a, d in rows(
                            """SELECT site_id, recruitment_source, job_family, offers, offers_accepted, days_to_fill
               FROM cur.fct_requisition WHERE recruitment_source <> 'Internal' ORDER BY requisition_id"""
                        )
                    ],
                    strict=True,
                ),
                strict=True,
            )
        },
    )
    dump(
        "absence",
        [
            [s_ix[s], int(n == "Night"), k, round(lost, 2), round(av, 2)]
            for s, n, k, lost, av in rows("""
        WITH a AS (SELECT site_id, shift, quarter(month_end_date) k, sum(working_days_lost) lost FROM cur.fct_absence GROUP BY ALL),
             b AS (SELECT site_id, shift, quarter(month_end_date) k, sum(available_working_days) av FROM cur.fct_employee_month GROUP BY ALL)
        SELECT site_id, shift, k, coalesce(lost, 0), av FROM b LEFT JOIN a USING (site_id, shift, k) ORDER BY ALL""")
        ],
    )
    dump(
        "survey",
        [
            [s_ix[s], WAVES.index(w), *r]
            for s, w, *r in rows("""SELECT site_id, survey_wave, count(*),
        count(*) FILTER (enps_score >= 9), count(*) FILTER (enps_score <= 6), sum(q_rota_hours)::INT, sum(q_fair_pay)::INT,
        sum(q_career)::INT FROM cur.fct_survey GROUP BY ALL ORDER BY 1, any_value(wave_close_date)""")
        ],
    )
    dump(
        "ladder",
        [
            dict(zip(("ym", "g1", "g2", "g3"), r, strict=True))
            for r in rows("""SELECT year_month,
        median(hourly_rate) FILTER (grade_id = 1), median(hourly_rate) FILTER (grade_id = 2), median(hourly_rate) FILTER (grade_id = 3)
        FROM cur.fct_employee_month JOIN cur.dim_month USING (month_end_date) JOIN cur.dim_site USING (site_id)
        WHERE headcount_flag AND site_type = 'Store' GROUP BY 1 ORDER BY 1""")
        ],
    )
    dump(
        "promotions",
        [
            dict(zip(("p", "n", "base"), r, strict=True))
            for r in rows("""SELECT reset_period,
        count(*) FILTER (grade_id > 1), count(*) FROM cur.fct_employee_month JOIN cur.dim_month USING (month_end_date)
        JOIN cur.dim_site USING (site_id) WHERE site_type = 'Store' AND prior_grade_id = 1
        GROUP BY 1 ORDER BY min(month_idx)""")
        ],
    )
    dump(
        "paygap",
        [
            dict(zip(("ym", "gap"), r, strict=True))
            for r in rows("""SELECT year_month,
        100 * (median(hourly_rate) FILTER (gender = 'Male') - median(hourly_rate) FILTER (gender = 'Female'))
        / median(hourly_rate) FILTER (gender = 'Male') FROM cur.fct_employee_month JOIN cur.dim_month USING (month_end_date)
        JOIN cur.dim_employee USING (employee_id) WHERE headcount_flag GROUP BY 1 ORDER BY 1""")
        ],
    )
    dump("evidence", integ["evidence"])
    dump("contract", integ["contract"])
    for f in sorted(PAYLOAD.glob("*.json")):
        print(f"  {f.name:<18} {f.stat().st_size / 1024:8.1f} KB")


if __name__ == "__main__":
    main()
