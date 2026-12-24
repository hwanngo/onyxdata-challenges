#!/usr/bin/env python3
"""2026/12 Wealdmere: test the archive's documented promises, then the month's inferential claims (G2/G3).

Reads only the raw CSVs. Writes analysis/integrity.json, which model/build.py turns into
dim_contract (documented claims) and dim_evidence (statistics SQL cannot reproduce).

    uv run python 2026/12/analysis/integrity.py
"""

from __future__ import annotations

import json
import zlib
from pathlib import Path

import duckdb
import numpy as np
from scipy import stats

MONTH = Path(__file__).resolve().parents[1]
RAW = next(MONTH.glob("DataDNA-2026-12-*/*/data"))
OUT = MONTH / "analysis" / "integrity.json"
REPS = 10_000

PERIOD = """CASE WHEN month_end_date <= DATE '2025-03-31' THEN 'Pre-Reset'
                 WHEN month_end_date <= DATE '2025-06-30' THEN 'Transition' ELSE 'Post-Reset' END"""


def connect() -> duckdb.DuckDBPyConnection:
    con = duckdb.connect()
    for f in sorted(RAW.glob("*.csv")):
        con.execute(f"CREATE TABLE {f.stem} AS SELECT * FROM read_csv('{f}', header=true)")
    # DuckDB strips the UTF-8 BOM; assert it, because a renamed key makes joins return nulls silently.
    assert "employee_id" in [r[0] for r in con.execute("DESCRIBE dim_employee").fetchall()]
    con.execute(f"""
        CREATE VIEW h AS
        SELECT f.*, l.site_type, l.site_name, j.grade_id, e.gender, e.contract_type, e.hire_date,
               e.termination_date, e.leaver_type, e.leaver_reason, {PERIOD} AS period,
               coalesce(last_day(e.termination_date) = f.month_end_date, false) AS leaving,
               coalesce(last_day(e.termination_date) = f.month_end_date
                        AND e.leaver_type = 'Voluntary', false) AS vol
        FROM fact_headcount_monthly f
        JOIN dim_employee e USING (employee_id)
        JOIN dim_location l ON l.location_id = f.location_id
        JOIN dim_job j ON j.job_id = f.job_id""")
    return con


# (id, promise, SQL returning the number of violations)
CLAIMS: list[tuple[str, str, str]] = [
    *[
        (f"rows.{t}", f"{t} has {n:,} rows", f"SELECT abs(count(*) - {n}) FROM {t}")
        for t, n in {
            "dim_date": 1004,
            "dim_location": 64,
            "dim_grade": 8,
            "dim_job": 57,
            "dim_employee": 5492,
            "fact_headcount_monthly": 94223,
            "fact_recruitment": 2921,
            "fact_absence": 7260,
            "fact_engagement_survey": 4948,
        }.items()
    ],
    *[
        (f"key.{t}", f"{t}.{k} is unique", f"SELECT count(*) - count(DISTINCT {k}) FROM {t}")
        for t, k in {
            "dim_date": "date",
            "dim_location": "location_id",
            "dim_employee": "employee_id",
            "fact_headcount_monthly": "snapshot_id",
            "fact_recruitment": "requisition_id",
            "fact_absence": "absence_id",
            "fact_engagement_survey": "response_id",
        }.items()
    ],
    (
        "grain.headcount",
        "One row per colleague per calendar month employed",
        "SELECT count(*) - count(DISTINCT (employee_id, month_end_date)) FROM fact_headcount_monthly",
    ),
    (
        "grain.months",
        "Every employed month has a row and no unemployed month does",
        """SELECT abs((SELECT count(*) FROM fact_headcount_monthly) - (SELECT sum(date_diff('month',
        greatest(hire_date, DATE '2024-01-01'), coalesce(termination_date, DATE '2026-09-30')) + 1)
        FROM dim_employee))""",
    ),
    (
        "grain.leaving_row",
        "Every leaver has a leaving row in the month of termination",
        """SELECT count(*) FROM dim_employee e WHERE termination_date IS NOT NULL AND NOT EXISTS
        (SELECT 1 FROM h WHERE h.employee_id = e.employee_id AND h.leaving)""",
    ),
    (
        "flag.headcount",
        "headcount_flag is TRUE when employed on the last day of the month",
        """SELECT count(*) FROM h WHERE headcount_flag <> (hire_date <= month_end_date AND
        (termination_date IS NULL OR termination_date >= month_end_date))""",
    ),
    (
        "pay.hourly",
        "hourly_rate is base_salary_fte / 1,950",
        "SELECT count(*) FROM fact_headcount_monthly WHERE abs(hourly_rate - base_salary_fte / 1950.0) > 0.00501",
    ),
    (
        "pay.fte",
        "fte is contracted hours / 37.5",
        "SELECT count(*) FROM fact_headcount_monthly WHERE abs(fte - contracted_hours_per_week / 37.5) > 0.00501",
    ),
    (
        "pay.bands",
        "Base salary sits inside the grade band for the pay year",
        """SELECT count(*) FROM h JOIN dim_grade g USING (grade_id) WHERE NOT base_salary_fte BETWEEN
        CASE WHEN month_end_date < DATE '2024-04-01' THEN band_min_2023_24
             WHEN month_end_date < DATE '2025-04-01' THEN band_min_2024_25
             WHEN month_end_date < DATE '2026-04-01' THEN band_min_2025_26 ELSE band_min_2026_27 END AND
        CASE WHEN month_end_date < DATE '2024-04-01' THEN band_max_2023_24
             WHEN month_end_date < DATE '2025-04-01' THEN band_max_2024_25
             WHEN month_end_date < DATE '2026-04-01' THEN band_max_2025_26 ELSE band_max_2026_27 END""",
    ),
    (
        "reset.min16",
        "No part-time store colleague is contracted below 16 hours from April 2025",
        """SELECT count(*) FROM h WHERE site_type = 'Store' AND contract_type = 'Part Time'
        AND month_end_date >= DATE '2025-04-30' AND contracted_hours_per_week < 16""",
    ),
    (
        "shift.night",
        "Night shift exists only at the distribution centres",
        "SELECT count(*) FROM h WHERE shift = 'Night' AND site_type <> 'Distribution Centre'",
    ),
    (
        "site.opened",
        "Nobody is hired at a site before it opened",
        "SELECT count(*) FROM dim_employee JOIN dim_location l USING (location_id) WHERE hire_date < l.opened_date",
    ),
    (
        "absence.lost",
        "working_days_lost is duration x FTE",
        """SELECT count(*) FROM fact_absence a WHERE NOT EXISTS (SELECT 1 FROM h WHERE
        h.employee_id = a.employee_id AND h.month_end_date = last_day(a.start_date)
        AND abs(a.duration_working_days * h.fte - a.working_days_lost) < 0.011)""",
    ),
    (
        "absence.long",
        "is_long_term means 20 working days or more",
        "SELECT count(*) FROM fact_absence WHERE is_long_term <> (duration_working_days >= 20)",
    ),
    (
        "absence.employed",
        "Absence falls inside employment",
        """SELECT count(*) FROM fact_absence JOIN dim_employee USING (employee_id)
        WHERE start_date < hire_date OR coalesce(end_date > termination_date, false)""",
    ),
    (
        "recruit.days",
        "days_to_fill is filled_date minus opened_date",
        "SELECT count(*) FROM fact_recruitment WHERE days_to_fill <> filled_date - opened_date",
    ),
    (
        "recruit.funnel",
        "The recruitment funnel only narrows",
        """SELECT count(*) FROM fact_recruitment WHERE screened > applications OR interviewed > screened
        OR offers > interviewed OR offers_accepted > offers""",
    ),
    (
        "recruit.source",
        "The requisition's channel matches the hired colleague's",
        """SELECT count(*) FROM fact_recruitment r JOIN dim_employee e ON e.employee_id = r.hired_employee_id
        WHERE r.recruitment_source <> 'Internal' AND r.recruitment_source <> e.recruitment_source""",
    ),
    (
        "manager.null",
        "Only the Chief Executive has no line manager",
        """SELECT count(*) FROM dim_employee JOIN dim_job USING (job_id)
        WHERE (manager_employee_id IS NULL) <> (grade_id = 8)""",
    ),
]


def rng(label: str) -> np.random.Generator:
    """Seeded from the thing being measured, so a value never depends on call order."""
    return np.random.default_rng(zlib.crc32(label.encode()))


def evidence(con: duckdb.DuckDBPyConnection) -> dict[str, float]:
    ev: dict[str, float] = {"reps": REPS}
    sites = con.execute("""
        SELECT location_id, any_value(site_type) AS t,
          count(*) FILTER (headcount_flag AND period = 'Pre-Reset') ha,
          count(*) FILTER (headcount_flag AND period = 'Post-Reset') hb,
          count(*) FILTER (vol AND period = 'Pre-Reset') a, count(*) FILTER (vol AND period = 'Post-Reset') b
        FROM h GROUP BY 1 ORDER BY 1""").df()
    st = sites[sites.t == "Store"]
    ct = sites[sites.t.isin(["Distribution Centre", "Contact Centre"])]

    def change(d) -> float:
        return 1200 * (d.b.sum() / d.hb.sum() - d.a.sum() / d.ha.sum())

    ev["did"] = change(st) - change(ct)
    # Stores are resampled whole (the store is the cluster). Three comparison sites cannot be
    # resampled, so their leaver counts are redrawn as Poisson instead.
    g = rng("did")
    idx = g.integers(0, len(st), (REPS, len(st)))
    a, b, ha, hb = (st[c].to_numpy()[idx].sum(1) for c in ("a", "b", "ha", "hb"))
    d_store = 1200 * (b / hb - a / ha)
    d_ctl = 1200 * (
        g.poisson(ct.b.sum(), REPS) / ct.hb.sum() - g.poisson(ct.a.sum(), REPS) / ct.ha.sum()
    )
    ev["did_lo"], ev["did_hi"] = np.percentile(d_store - d_ctl, [2.5, 97.5])
    ev["ctl_change_lo"], ev["ctl_change_hi"] = np.percentile(d_ctl, [2.5, 97.5])

    # Did stores RESPOND differently, or only start in different places?
    A, B, HA, HB = (st[c].to_numpy() for c in ("a", "b", "ha", "hb"))
    ratio = (B.sum() / HB.sum()) / (A.sum() / HA.sum())
    n, pi = A + B, ratio * HB / (HA + ratio * HB)
    x2 = (((B - n * pi) ** 2) / (n * pi * (1 - pi))).sum()
    ev["store_response_p"] = stats.chi2.sf(x2, len(st) - 1)
    exp = HB * B.sum() / HB.sum()
    ev["store_level_post_p"] = stats.chi2.sf((((B - exp) ** 2) / exp).sum(), len(st) - 1)
    sim = rng("rising").binomial(n, pi, (REPS, len(st)))
    up = (sim / HB > (n - sim) / HA).sum(1)
    ev["rising_observed"] = int((B / HB > A / HA).sum())
    ev["rising_expected"] = up.mean()
    ev["rising_lo"], ev["rising_hi"] = np.percentile(up, [2.5, 97.5])
    ev["store_rank_rho"] = stats.spearmanr(A / HA, B / HB)[0]

    # Is the pre-reset series already falling? Five quarters, stores only.
    q = con.execute("""SELECT date_trunc('quarter', month_end_date) q, count(*) FILTER (vol) k,
        count(*) FILTER (headcount_flag) n FROM h WHERE site_type = 'Store' AND period = 'Pre-Reset'
        GROUP BY 1 ORDER BY 1""").df()
    e = q.n * q.k.sum() / q.n.sum()
    ev["pre_quarters_p"] = stats.chi2.sf(((q.k - e) ** 2 / e).sum(), len(q) - 1)

    # Career-progression leaving: is the RATE up, or only its share?
    k0, n0, k1, n1 = con.execute("""SELECT
        count(*) FILTER (vol AND leaver_reason = 'Career Progression' AND period = 'Pre-Reset'),
        count(*) FILTER (headcount_flag AND period = 'Pre-Reset'),
        count(*) FILTER (vol AND leaver_reason = 'Career Progression' AND period = 'Post-Reset'),
        count(*) FILTER (headcount_flag AND period = 'Post-Reset') FROM h WHERE site_type = 'Store'""").fetchone()
    ev["career_rate_p"] = stats.binomtest(k1, k0 + k1, n1 / (n0 + n1)).pvalue

    # Store eNPS vs voluntary turnover in the following six months, only sites with n >= 10.
    for wave, tag, lo, hi in (
        ("October 2024", "oct24", "2024-11-30", "2025-04-30"),
        ("October 2025", "oct25", "2025-11-30", "2026-04-30"),
    ):
        d = con.execute(f"""WITH s AS (SELECT location_id, count(*) n,
              100.0 * (count(*) FILTER (enps_score >= 9) - count(*) FILTER (enps_score <= 6)) / count(*) e
              FROM fact_engagement_survey WHERE survey_wave = '{wave}' GROUP BY 1),
            t AS (SELECT location_id, 1200.0 * count(*) FILTER (vol) / count(*) FILTER (headcount_flag) v
              FROM h WHERE site_type = 'Store' AND month_end_date BETWEEN DATE '{lo}' AND DATE '{hi}' GROUP BY 1)
            SELECT e, v FROM s JOIN t USING (location_id) WHERE n >= 10 ORDER BY location_id""").df()
        rho, p = stats.spearmanr(d.e, d.v)
        ev[f"enps_{tag}_rho"], ev[f"enps_{tag}_p"], ev[f"enps_{tag}_n"] = rho, p, len(d)

    # Referral vs Job Board, first-year voluntary resignation, full-year hire cohort.
    r = {
        s: (k, m)
        for s, k, m in con.execute("""SELECT recruitment_source,
        count(*) FILTER (leaver_type = 'Voluntary' AND termination_date - hire_date < 365), count(*)
        FROM dim_employee WHERE hire_date BETWEEN DATE '2024-01-01' AND DATE '2025-09-30' GROUP BY 1""").fetchall()
    }
    (k0, n0), (k1, n1) = r["Employee Referral"], r["Job Board"]
    ev["referral_board_p"] = stats.fisher_exact([[k0, n0 - k0], [k1, n1 - k1]])[1]

    # Pay gap if women held men's grade mix (weighted median, April 2026).
    y = con.execute("""SELECT gender, grade_id g, hourly_rate r FROM h WHERE headcount_flag
        AND month_end_date = DATE '2026-04-30' ORDER BY hourly_rate, employee_id""").df()
    m, f = y[y.gender == "Male"], y[y.gender == "Female"]
    w = f.g.map((m.g.value_counts(normalize=True) / f.g.value_counts(normalize=True)).fillna(0))
    f_med = f.r[(w.cumsum() >= w.sum() / 2)].iloc[0]
    ev["gap_at_mens_grade_mix"] = 100 * (m.r.median() - f_med) / m.r.median()
    g4 = y[y.g == 4]
    ev["g4_gap_p"] = stats.mannwhitneyu(
        g4.r[g4.gender == "Male"], g4.r[g4.gender == "Female"]
    ).pvalue
    return {k: float(v) for k, v in ev.items()}


def main() -> None:
    con = connect()
    contract = []
    for cid, promise, sql in CLAIMS:
        bad = int(con.execute(sql).fetchone()[0])
        contract.append(
            {
                "id": cid,
                "promise": promise,
                "violations": bad,
                "verdict": "HOLDS" if bad == 0 else "FAILS",
            }
        )
        print(f"{'ok  ' if bad == 0 else 'FAIL'} {cid:<24} {bad:>6}  {promise}")
    ev = evidence(con)
    for k, v in ev.items():
        print(f"  {k:<26} {v:.6g}")
    OUT.write_text(json.dumps({"contract": contract, "evidence": ev}, indent=1) + "\n")


if __name__ == "__main__":
    main()
