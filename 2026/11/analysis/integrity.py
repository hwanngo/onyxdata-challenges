#!/usr/bin/env python3
"""Read-only G2/G3 integrity and hypothesis audit for the November 2026 Health System archive.

Reads the immutable raw CSVs only. Writes `analysis/integrity.json` next to this file so the
profile, the ledger and the design doc can quote one reproducible source. `analysis/
test_integrity.py` pins the load-bearing outputs; G4 re-derives the published ones independently
from curated Parquet, and `model/metric_checks.yml` recomputes them a third time in SQL.

Three jobs, in order:

1.  CONTRACT - every falsifiable statement in README.md, CHALLENGE_BRIEF.md and
    docs/DATA_DICTIONARY.md, transcribed as a test. The archive promises a great deal, so per
    LEARNINGS 2026/05 every promise is checked rather than sampled.
2.  DECLARED NULLS - the two sentences that promise an *absence* (no urban/rural gradient in any
    rate; no seasonal pattern by design). A declared null is a claim, so it gets a permutation
    test, not an assumption (LEARNINGS 2026/02).
3.  STRUCTURE AND HYPOTHESES - the variance decomposition that decides which cuts are legitimate,
    the region-identity test behind it, and the measured answers to the brief's 14 guiding
    questions at both of the two defensible grains.

    uv run python 2026/11/analysis/integrity.py
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

MONTH_DIR = Path(__file__).resolve().parents[1]
OUT = Path(__file__).with_name("integrity.json")

RNG_SEED = 20261127
PERM_REPS = 10_000

# ---------------------------------------------------------------- transcribed from the archive
# docs/DATA_DICTIONARY.md "Overview" table
DOC_ROWS = {
    "dim_country": 32,
    "dim_date": 28,
    "dim_health_system": 212,
    "fact_health_performance": 5936,
    "fact_workforce": 1484,
}
DOC_PK = {
    "dim_country": "country_id",
    "dim_date": "date_id",
    "dim_health_system": "system_id",
    "fact_health_performance": "perf_id",
    "fact_workforce": "workforce_id",
}
# docs/DATA_DICTIONARY.md column tables: declared decimal places for every measure
DOC_DECIMALS = {
    "population_millions": 1,
    "population_thousands": 0,
    "hospitals_count": 0,
    "beds_per_1000": 2,
    "icu_occupancy_pct": 1,
    "ed_4hr_pct": 1,
    "elective_wait_weeks": 1,
    "excess_mortality_per_100k": 1,
    "mortality_per_1000": 2,
    "readmission_30d_pct": 1,
    "avg_length_of_stay_days": 1,
    "cardiovascular_prevalence_pct": 2,
    "diabetes_prevalence_pct": 2,
    "cancer_incidence_per_100k": 1,
    "respiratory_illness_pct": 2,
    "health_spend_per_capita_usd": 0,
    "doctors_per_1000": 2,
    "nurses_per_1000": 2,
    "vacancy_rate_pct": 1,
    "burnout_index": 1,
    "international_recruit_pct": 1,
}
# docs/DATA_DICTIONARY.md "Pandemic phases"
DOC_PHASES = {
    "Pre-Pandemic": ("2018 Q1", "2020 Q1"),
    "Acute Pandemic": ("2020 Q2", "2021 Q3"),
    "Recovery": ("2021 Q4", "2022 Q4"),
    "Post-Pandemic": ("2023 Q1", "2024 Q4"),
}
# docs/DATA_DICTIONARY.md "Country groups" - exact membership, not just counts
DOC_WHO = {
    "African Region": [
        "South Africa",
        "Nigeria",
        "Kenya",
        "Ethiopia",
        "Uganda",
        "Malawi",
        "Rwanda",
    ],
    "Region of the Americas": ["United States", "Canada", "Brazil", "Mexico"],
    "Eastern Mediterranean Region": ["Egypt"],
    "European Region": [
        "United Kingdom",
        "Ireland",
        "France",
        "Germany",
        "Netherlands",
        "Austria",
        "Switzerland",
        "Sweden",
        "Norway",
        "Denmark",
        "Finland",
        "Spain",
        "Italy",
        "Türkiye",
    ],
    "South-East Asia Region": ["India"],
    "Western Pacific Region": ["Australia", "New Zealand", "Japan", "South Korea", "China"],
}
DOC_INCOME = {
    "High income": [
        "United Kingdom",
        "Ireland",
        "France",
        "Germany",
        "Netherlands",
        "Austria",
        "Switzerland",
        "Sweden",
        "Norway",
        "Denmark",
        "Finland",
        "Spain",
        "Italy",
        "United States",
        "Canada",
        "Australia",
        "New Zealand",
        "Japan",
        "South Korea",
    ],
    "Upper middle income": ["Brazil", "Mexico", "Türkiye", "China", "South Africa"],
    "Lower middle income": ["India", "Nigeria", "Kenya", "Egypt"],
    "Low income": ["Ethiopia", "Uganda", "Malawi", "Rwanda"],
}
DOC_MODEL = {
    "Beveridge": [
        "United Kingdom",
        "Ireland",
        "Sweden",
        "Norway",
        "Denmark",
        "Finland",
        "Spain",
        "Italy",
        "New Zealand",
        "Brazil",
        "South Africa",
        "Malawi",
    ],
    "Bismarck": [
        "France",
        "Germany",
        "Netherlands",
        "Austria",
        "Switzerland",
        "Japan",
        "Mexico",
        "Türkiye",
    ],
    "National Health Insurance": ["Canada", "Australia", "South Korea", "China", "Kenya", "Rwanda"],
    "Private Insurance Led": ["United States"],
    "Out-of-Pocket Led": ["India", "Nigeria", "Egypt", "Ethiopia", "Uganda"],
}
DOC_EU = [
    "Ireland",
    "France",
    "Germany",
    "Netherlands",
    "Austria",
    "Sweden",
    "Denmark",
    "Finland",
    "Spain",
    "Italy",
]
DOC_NOT_OECD = [
    "Brazil",
    "China",
    "South Africa",
    "India",
    "Nigeria",
    "Kenya",
    "Egypt",
    "Ethiopia",
    "Uganda",
    "Malawi",
    "Rwanda",
]
DOC_REGIONS_PER_COUNTRY = {
    12: ["United Kingdom", "United States"],
    8: [
        "Ireland",
        "France",
        "Germany",
        "Netherlands",
        "Austria",
        "Switzerland",
        "Sweden",
        "Norway",
        "Denmark",
        "Finland",
        "Spain",
        "Italy",
        "Canada",
        "Australia",
        "New Zealand",
        "Japan",
        "South Korea",
    ],
    4: [
        "Brazil",
        "Mexico",
        "Türkiye",
        "China",
        "South Africa",
        "India",
        "Nigeria",
        "Kenya",
        "Egypt",
        "Ethiopia",
        "Uganda",
        "Malawi",
        "Rwanda",
    ],
}
DOC_AREA_TYPES = ["Metropolitan", "Urban", "Mixed", "Rural"]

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
NORDIC_PLUS_DE = ["Sweden", "Norway", "Denmark", "Finland", "Germany"]


# --------------------------------------------------------------------------------- helpers
def rnd(v, k: int = 6):
    if v is None:
        return None
    v = float(v)
    if not np.isfinite(v):
        return None
    return float(round(v, k))


def find_data_dir(month_dir: Path = MONTH_DIR) -> Path:
    hit = next(month_dir.rglob("fact_health_performance.csv"), None)
    if hit is None:
        raise SystemExit("Raw archive not found. Run `just fetch 2026 11`.")
    return hit.parent


def load(data_dir: Path) -> dict[str, pd.DataFrame]:
    # UTF-8 with BOM - the README says so, and 2026/06 lost a gate to an unstripped BOM
    # renaming a primary key. utf-8-sig strips it; the key names are asserted below.
    return {n: pd.read_csv(data_dir / f"{n}.csv", encoding="utf-8-sig") for n in DOC_ROWS}


def eta2(df: pd.DataFrame, y: str, g: str) -> float:
    grand = df[y].mean()
    gm = df.groupby(g)[y].transform("mean")
    return float(((gm - grand) ** 2).sum() / ((df[y] - grand) ** 2).sum())


def eta2_perm(df: pd.DataFrame, y: str, g: str, reps: int = PERM_REPS, seed: int = RNG_SEED):
    """eta-squared against a shuffled-label null. Returns (observed, null mean, p)."""
    obs = eta2(df, y, g)
    rng = np.random.default_rng(seed)
    vals = df[y].to_numpy()
    codes = pd.factorize(df[g])[0]
    k = codes.max() + 1
    grand = vals.mean()
    sst = ((vals - grand) ** 2).sum()
    null = np.empty(reps)
    for i in range(reps):
        perm = rng.permutation(codes)
        sums = np.bincount(perm, weights=vals, minlength=k)
        cnts = np.bincount(perm, minlength=k)
        means = sums / cnts
        null[i] = (cnts * (means - grand) ** 2).sum() / sst
    return float(obs), float(null.mean()), float((null >= obs).mean())


def pearson(x, y) -> tuple[float, float]:
    r = stats.pearsonr(np.asarray(x, float), np.asarray(y, float))
    return float(r.statistic), float(r.pvalue)


def fisher_ci(r: float, n: int, conf: float = 0.95) -> tuple[float, float]:
    """Fisher z interval for a Pearson r at sample size n."""
    if n < 4 or abs(r) >= 1:
        return (float("nan"), float("nan"))
    z = np.arctanh(r)
    se = 1.0 / np.sqrt(n - 3)
    crit = stats.norm.ppf(0.5 + conf / 2)
    return tuple(float(np.tanh(v)) for v in (z - crit * se, z + crit * se))


def r_mde(n: int, power: float = 0.80, alpha: float = 0.05) -> float:
    """Smallest |r| detectable at n with the given power (two-sided)."""
    if n < 4:
        return float("nan")
    z = stats.norm.ppf(1 - alpha / 2) + stats.norm.ppf(power)
    return float(np.tanh(z / np.sqrt(n - 3)))


def mean_ci(v, conf: float = 0.95) -> dict:
    v = np.asarray(v, float)
    n = len(v)
    m = v.mean()
    if n < 2:
        return {"n": n, "mean": rnd(m), "lo": None, "hi": None, "sd": None}
    se = v.std(ddof=1) / np.sqrt(n)
    h = stats.t.ppf(0.5 + conf / 2, n - 1) * se
    return {"n": n, "mean": rnd(m), "lo": rnd(m - h), "hi": rnd(m + h), "sd": rnd(v.std(ddof=1))}


def diff_ci(a, b, conf: float = 0.95) -> dict:
    """Welch difference of means, a - b, with interval, t and Cohen's d."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    res = stats.ttest_ind(a, b, equal_var=False)
    ci = res.confidence_interval(confidence_level=conf)
    pooled = np.sqrt(
        ((len(a) - 1) * a.var(ddof=1) + (len(b) - 1) * b.var(ddof=1)) / (len(a) + len(b) - 2)
    )
    return {
        "n_a": len(a),
        "n_b": len(b),
        "mean_a": rnd(a.mean()),
        "mean_b": rnd(b.mean()),
        "diff": rnd(a.mean() - b.mean()),
        "lo": rnd(ci.low),
        "hi": rnd(ci.high),
        "t": rnd(res.statistic),
        "p": rnd(res.pvalue, 10),
        "cohen_d": rnd((a.mean() - b.mean()) / pooled) if pooled else None,
    }


def ols_slope(x, y) -> dict:
    """Least-squares slope with a 95% interval and R^2."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    res = stats.linregress(x, y)
    n = len(x)
    crit = stats.t.ppf(0.975, n - 2) if n > 2 else float("nan")
    return {
        "n": n,
        "slope": rnd(res.slope),
        "lo": rnd(res.slope - crit * res.stderr),
        "hi": rnd(res.slope + crit * res.stderr),
        "p": rnd(res.pvalue, 10),
        "r2": rnd(res.rvalue**2),
        "intercept": rnd(res.intercept),
    }


def anova_mde_amplitude(
    sigma: float, n_total: int, k: int = 4, power: float = 0.80, alpha: float = 0.05
) -> float:
    """Smallest detectable group effect for a one-way k-group ANOVA.

    The effect is parameterised as one group displaced by +A and the rest by -A/(k-1), so A is
    the largest group deviation - the same quantity the seasonal-factor and area-type tables
    report. Returns A in the measure's own units.
    """
    if n_total <= k:
        return float("nan")
    per = n_total / k
    df1, df2 = k - 1, n_total - k
    crit = stats.f.ppf(1 - alpha, df1, df2)
    # lambda = sum_j n_j * alpha_j^2 / sigma^2 = per * A^2 * (1 + 1/(k-1)) / sigma^2
    shape = per * (1 + 1 / (k - 1))
    lo, hi = 1e-9, max(sigma * 50, 1.0)
    for _ in range(200):
        mid = (lo + hi) / 2
        lam = shape * mid**2 / sigma**2
        if 1 - stats.ncf.cdf(crit, df1, df2, lam) < power:
            lo = mid
        else:
            hi = mid
    return float((lo + hi) / 2)


def block_perm_eta2(
    df: pd.DataFrame, y: str, g: str, block: str, reps: int = PERM_REPS, seed: int = RNG_SEED
) -> tuple[float, float, float]:
    """eta-squared of y by g, against a null that permutes g WITHIN each block.

    The block is the unit the archive says is exchangeable: a country (for area_type, where every
    country carries the same 1/4 mix) or a country-year (for quarter-of-year, where the four
    quarters of one year are the exchangeable set). Permuting globally instead would test a null
    nobody proposed and would ignore the clustering this month's thesis is about.
    """
    obs = eta2(df, y, g)
    vals = df[y].to_numpy(float)
    codes = pd.factorize(df[g])[0]
    blk = pd.factorize(df[block])[0]
    blocks = [np.flatnonzero(blk == b) for b in np.unique(blk)]
    grand = vals.mean()
    sst = ((vals - grand) ** 2).sum()
    k = codes.max() + 1
    rng = np.random.default_rng(seed)
    null = np.empty(reps)
    for i in range(reps):
        perm = codes.copy()
        for b in blocks:
            perm[b] = rng.permutation(codes[b])
        sums = np.bincount(perm, weights=vals, minlength=k)
        cnts = np.bincount(perm, minlength=k)
        null[i] = (cnts * (sums / cnts - grand) ** 2).sum() / sst
    return float(obs), float(null.mean()), float((null >= obs).mean())


def decimals_ok(series: pd.Series, places: int) -> int:
    """Count values carrying more decimal places than declared (1e-9 tolerance)."""
    v = series.dropna().to_numpy(float)
    scaled = v * (10**places)
    return int((np.abs(scaled - np.round(scaled)) > 1e-6).sum())


# --------------------------------------------------------------------------------- the audit
def analyze(data_dir: Path) -> dict:
    t = load(data_dir)
    dc, dd, dhs, fp, fw = (
        t["dim_country"],
        t["dim_date"],
        t["dim_health_system"],
        t["fact_health_performance"],
        t["fact_workforce"],
    )
    out: dict = {"seed": RNG_SEED, "perm_reps": PERM_REPS}

    # ============================================================ 1. CONTRACT
    contract: list[dict] = []

    def claim(cid: str, source: str, text: str, ok: bool, observed) -> None:
        contract.append(
            {"id": cid, "source": source, "claim": text, "holds": bool(ok), "observed": observed}
        )

    for name, want in DOC_ROWS.items():
        claim(
            f"C-rows-{name}",
            "DICTIONARY overview",
            f"{name} has {want:,} rows",
            len(t[name]) == want,
            len(t[name]),
        )
    for name, pk in DOC_PK.items():
        df = t[name]
        uniq = df[pk].is_unique and df[pk].notna().all()
        contig = sorted(df[pk].tolist()) == list(range(1, len(df) + 1))
        claim(
            f"C-pk-{name}",
            "DICTIONARY overview",
            f"{name}.{pk} is the primary key",
            uniq,
            {"unique": bool(uniq), "contiguous_1_to_n": bool(contig)},
        )

    # declared column sets, exactly - no missing and no undocumented extras
    doc_cols = {
        "dim_country": [
            "country_id",
            "iso3",
            "country_name",
            "who_region",
            "income_group",
            "is_oecd_member",
            "is_eu_member",
            "healthcare_model",
            "population_millions",
        ],
        "dim_date": [
            "date_id",
            "quarter_start_date",
            "quarter_end_date",
            "year",
            "quarter",
            "year_quarter",
            "uk_fiscal_year",
            "pandemic_phase",
            "is_acute_pandemic",
        ],
        "dim_health_system": [
            "system_id",
            "country_id",
            "system_code",
            "system_name",
            "area_type",
            "population_thousands",
            "hospitals_count",
        ],
        "fact_health_performance": [
            "perf_id",
            "system_id",
            "country_id",
            "date_id",
            *PERF_MEASURES,
        ],
        "fact_workforce": [
            "workforce_id",
            "system_id",
            "country_id",
            "date_id",
            "survey_year",
            *WF_MEASURES,
        ],
    }
    for name, cols in doc_cols.items():
        got = list(t[name].columns)
        claim(
            f"C-cols-{name}",
            "DICTIONARY column tables",
            f"{name} columns are exactly as documented",
            got == cols,
            {"missing": sorted(set(cols) - set(got)), "undocumented": sorted(set(got) - set(cols))},
        )

    nulls = {n: int(t[n].isna().sum().sum()) for n in DOC_ROWS}
    claim(
        "C-nulls",
        "DICTIONARY (no column marked nullable)",
        "no nulls in any table",
        sum(nulls.values()) == 0,
        nulls,
    )
    dups = {n: int(t[n].duplicated().sum()) for n in DOC_ROWS}
    claim(
        "C-dups",
        "implied by the stated grains",
        "no exact duplicate rows",
        sum(dups.values()) == 0,
        dups,
    )

    # six active foreign keys
    fks = {}
    for fname, f in (("fact_health_performance", fp), ("fact_workforce", fw)):
        for col, dim, key in (
            ("system_id", dhs, "system_id"),
            ("country_id", dc, "country_id"),
            ("date_id", dd, "date_id"),
        ):
            fks[f"{fname}.{col}"] = int((~f[col].isin(dim[key])).sum())
    claim(
        "C-fk",
        "DICTIONARY relationships",
        "six active many-to-one relationships, no orphans",
        sum(fks.values()) == 0,
        fks,
    )

    # the inactive path: "The country on every fact row always matches the country of its region"
    sys_country = dhs.set_index("system_id")["country_id"]
    mismatch = {
        "fact_health_performance": int(
            (fp["country_id"] != fp["system_id"].map(sys_country)).sum()
        ),
        "fact_workforce": int((fw["country_id"] != fw["system_id"].map(sys_country)).sum()),
    }
    claim(
        "C-path",
        "DICTIONARY relationships / BRIEF 'How the Tables Relate'",
        "both paths to dim_country always give the same country",
        sum(mismatch.values()) == 0,
        mismatch,
    )

    # grains complete, not merely unique (LEARNINGS 2026/06: a unique id is not a grain)
    perf_pairs = fp.groupby(["system_id", "date_id"]).size()
    wf_pairs = fw.groupby(["system_id", "survey_year"]).size()
    claim(
        "C-grain-perf",
        "DICTIONARY grain",
        "one row per region per quarter, 212 x 28 complete",
        len(perf_pairs) == 212 * 28 and perf_pairs.max() == 1,
        {
            "distinct_pairs": len(perf_pairs),
            "expected": 212 * 28,
            "max_rows_per_pair": int(perf_pairs.max()),
        },
    )
    claim(
        "C-grain-wf",
        "DICTIONARY grain",
        "one row per region per survey year, 212 x 7 complete",
        len(wf_pairs) == 212 * 7 and wf_pairs.max() == 1,
        {
            "distinct_pairs": len(wf_pairs),
            "expected": 212 * 7,
            "max_rows_per_pair": int(wf_pairs.max()),
        },
    )

    q4 = dd[dd["quarter"] == 4].set_index("date_id")["year"]
    bad_q4 = int((fw["date_id"].map(q4) != fw["survey_year"]).sum())
    claim(
        "C-wf-q4",
        "DICTIONARY / BRIEF",
        "fact_workforce.date_id is always Q4 of survey_year",
        bad_q4 == 0,
        {"exceptions": bad_q4, "survey_years": sorted(fw["survey_year"].unique().tolist())},
    )

    # dim_date internal consistency
    qs = pd.to_datetime(dd["quarter_start_date"])
    qe = pd.to_datetime(dd["quarter_end_date"])
    date_checks = {
        "year_mismatch": int((qs.dt.year != dd["year"]).sum()),
        "quarter_mismatch": int((qs.dt.quarter != dd["quarter"]).sum()),
        "label_mismatch": int(
            (dd["year"].astype(str) + " Q" + dd["quarter"].astype(str) != dd["year_quarter"]).sum()
        ),
        "end_before_start": int((qe < qs).sum()),
        "end_not_quarter_end": int((qe != qs + pd.offsets.QuarterEnd(0)).sum()),
        "gaps_or_overlaps": int((qs.sort_values().diff().dropna().dt.days < 89).sum()),
        "label_sorts_chronologically": bool(
            dd.sort_values("year_quarter")["date_id"].tolist() == sorted(dd["date_id"].tolist())
        ),
        "scope_start": str(qs.min().date()),
        "scope_end": str(qe.max().date()),
    }
    claim(
        "C-date",
        "DICTIONARY dim_date / 'sorts correctly as text'",
        "dim_date is internally consistent and covers 2018-01-01 to 2024-12-31",
        # bool is a subclass of int, so the type guard has to exclude it explicitly - this
        # check reported a false failure until it did (the fail-by-passing shape, inverted)
        all(v == 0 for v in date_checks.values() if isinstance(v, int) and not isinstance(v, bool))
        and date_checks["label_sorts_chronologically"]
        and date_checks["scope_start"] == "2018-01-01"
        and date_checks["scope_end"] == "2024-12-31",
        date_checks,
    )

    # uk_fiscal_year: April to March
    fy = dd.apply(
        lambda r: (
            f"{r['year'] - 1}/{str(r['year'])[2:]}"
            if r["quarter"] == 1
            else f"{r['year']}/{str(r['year'] + 1)[2:]}"
        ),
        axis=1,
    )
    claim(
        "C-fy",
        "DICTIONARY dim_date",
        "uk_fiscal_year is the April-to-March year",
        int((fy != dd["uk_fiscal_year"]).sum()) == 0,
        int((fy != dd["uk_fiscal_year"]).sum()),
    )

    # phases
    ph = dd.groupby("pandemic_phase")["year_quarter"].agg(["min", "max", "count"])
    phase_obs = {k: [v["min"], v["max"], int(v["count"])] for k, v in ph.to_dict("index").items()}
    claim(
        "C-phase",
        "DICTIONARY pandemic phases",
        "phase boundaries exactly as documented",
        all(
            phase_obs.get(k, [None, None])[0] == a and phase_obs.get(k, [None, None])[1] == b
            for k, (a, b) in DOC_PHASES.items()
        ),
        phase_obs,
    )
    acute = set(dd.loc[dd["is_acute_pandemic"], "year_quarter"])
    want_acute = set(dd.loc[dd["pandemic_phase"] == "Acute Pandemic", "year_quarter"])
    claim(
        "C-acute",
        "DICTIONARY dim_date",
        "is_acute_pandemic is TRUE for exactly 2020 Q2 - 2021 Q3",
        acute == want_acute and len(acute) == 6,
        {"n": len(acute), "quarters": sorted(acute)},
    )

    # country groups: exact membership, not counts
    for label, mapping in (("who", DOC_WHO), ("income", DOC_INCOME), ("model", DOC_MODEL)):
        col = {"who": "who_region", "income": "income_group", "model": "healthcare_model"}[label]
        got = {k: sorted(v) for k, v in dc.groupby(col)["country_name"].apply(list).items()}
        want = {k: sorted(v) for k, v in mapping.items()}
        claim(
            f"C-group-{label}",
            "DICTIONARY country groups",
            f"{col} membership exactly as documented",
            got == want,
            {
                "differs": {
                    k: {"doc": want.get(k), "data": got.get(k)}
                    for k in set(want) | set(got)
                    if want.get(k) != got.get(k)
                }
            },
        )
    eu_got = sorted(dc.loc[dc["is_eu_member"], "country_name"].tolist())
    claim(
        "C-group-eu",
        "DICTIONARY EU and OECD membership",
        "10 EU members exactly as documented, United Kingdom not among them",
        eu_got == sorted(DOC_EU)
        and not bool(dc.loc[dc["country_name"] == "United Kingdom", "is_eu_member"].iloc[0]),
        {
            "eu_members": eu_got,
            "uk_is_eu": bool(
                dc.loc[dc["country_name"] == "United Kingdom", "is_eu_member"].iloc[0]
            ),
        },
    )
    not_oecd = sorted(dc.loc[~dc["is_oecd_member"], "country_name"].tolist())
    claim(
        "C-group-oecd",
        "DICTIONARY EU and OECD membership",
        "21 OECD members, 11 non-members as documented",
        int(dc["is_oecd_member"].sum()) == 21 and not_oecd == sorted(DOC_NOT_OECD),
        {"oecd_members": int(dc["is_oecd_member"].sum()), "not_oecd": not_oecd},
    )

    # regions per country, and the area-type cycle
    rpc = (
        dhs.groupby("country_id")
        .size()
        .rename("n")
        .to_frame()
        .join(dc.set_index("country_id")["country_name"])
    )
    got_rpc = {k: sorted(v) for k, v in rpc.groupby("n")["country_name"].apply(list).items()}
    claim(
        "C-rpc",
        "DICTIONARY 'Regions per country'",
        "12/8/4 regions per country as documented",
        got_rpc == {k: sorted(v) for k, v in DOC_REGIONS_PER_COUNTRY.items()},
        {int(k): len(v) for k, v in got_rpc.items()},
    )
    mix = dhs.groupby(["country_id", "area_type"]).size().unstack(fill_value=0)
    claim(
        "C-areamix",
        "DICTIONARY 'area_type cycles ... so every country has the same mix'",
        "every country has an equal count of all four area types",
        sorted(mix.columns.tolist()) == sorted(DOC_AREA_TYPES)
        and bool((mix.nunique(axis=1) == 1).all()),
        {
            "countries_with_unequal_mix": int((mix.nunique(axis=1) != 1).sum()),
            "per_type_totals": dhs["area_type"].value_counts().to_dict(),
        },
    )
    codes_ok = int(
        (
            dhs["system_code"]
            != dhs["country_id"].map(dc.set_index("country_id")["iso3"])
            + "-R"
            + dhs.groupby("country_id").cumcount().add(1).astype(str).str.zfill(2)
        ).sum()
    )
    claim(
        "C-code",
        "DICTIONARY 'codes such as GBR-R03'",
        "system_code is iso3 + -R + two-digit ordinal",
        codes_ok == 0,
        codes_ok,
    )

    # population_thousands splits the country's population
    pop = dhs.groupby("country_id")["population_thousands"].sum().div(1000).rename("sum_m")
    popj = dc.set_index("country_id")[["country_name", "population_millions"]].join(pop)
    popj["abs_pct_dev"] = (popj["sum_m"] / popj["population_millions"] - 1).abs() * 100
    claim(
        "C-pop",
        "DICTIONARY 'population_thousands ... fictional split of the country's real population'",
        "region populations sum to the country population within 1%",
        bool((popj["abs_pct_dev"] < 1).all()),
        {
            "max_abs_pct_dev": rnd(popj["abs_pct_dev"].max(), 4),
            "worst": popj.loc[popj["abs_pct_dev"].idxmax(), "country_name"],
            "countries_over_1pct": int((popj["abs_pct_dev"] >= 1).sum()),
        },
    )

    # hospitals_count "consistent with its population and the country's beds per 1,000".
    # Split into the two halves the sentence actually contains: WITHIN a country the relation is
    # exact, and ACROSS countries it needs a divisor the archive never documents.
    cbeds = fp.groupby("country_id")["beds_per_1000"].mean().rename("beds")
    hosp = dhs.join(cbeds, on="country_id").join(
        dc.set_index("country_id")["country_name"], on="country_id"
    )
    hosp["implied_beds"] = hosp["population_thousands"] * hosp["beds"]
    hosp["beds_per_hospital"] = hosp["implied_beds"] / hosp["hospitals_count"]
    hr, hp = pearson(hosp["implied_beds"], hosp["hospitals_count"])
    within_cv = hosp.groupby("country_id")["beds_per_hospital"].apply(
        lambda s: s.std(ddof=0) / s.mean()
    )
    bph_c = hosp.groupby("country_name")["beds_per_hospital"].mean()
    claim(
        "C-hosp-within",
        "DICTIONARY 'hospitals_count ... consistent with its population and the country's beds per 1,000'",
        "within a country, hospitals_count is exactly proportional to population x beds per 1,000 (CV < 0.06 per country)",
        bool((within_cv < 0.06).all()),
        {
            "max_within_country_cv": rnd(within_cv.max(), 6),
            "countries_over_cv_0_06": int((within_cv >= 0.06).sum()),
            "note": "residual variation is integer rounding of hospitals_count",
        },
    )
    claim(
        "C-hosp-across",
        "DICTIONARY (same sentence), read as a cross-country statement",
        "the implied beds-per-hospital is the same constant in every country",
        bool(bph_c.max() / bph_c.min() < 1.10),
        {
            "r_pooled": rnd(hr, 6),
            "p_pooled": rnd(hp, 12),
            "beds_per_hospital_min": {"country": bph_c.idxmin(), "value": rnd(bph_c.min(), 3)},
            "beds_per_hospital_max": {"country": bph_c.idxmax(), "value": rnd(bph_c.max(), 3)},
            "max_over_min": rnd(bph_c.max() / bph_c.min(), 3),
            "median": rnd(bph_c.median(), 3),
            "per_country": {k: rnd(v, 3) for k, v in bph_c.sort_values().items()},
            "consequence": (
                "hospitals_count is comparable within a country and not across them: any "
                "hospitals-per-million or beds-per-hospital ranking inherits an "
                "undocumented per-country divisor spanning this range"
            ),
        },
    )

    # declared decimal places, and declared ranges
    dec = {}
    for name, df in t.items():
        for col in df.columns:
            if col in DOC_DECIMALS:
                dec[f"{name}.{col}"] = decimals_ok(df[col], DOC_DECIMALS[col])
    claim(
        "C-decimals",
        "DICTIONARY 'Decimals' column",
        "every measure carries its declared precision",
        sum(dec.values()) == 0,
        {k: v for k, v in dec.items() if v} or "all exact",
    )

    pct_cols = [
        "icu_occupancy_pct",
        "ed_4hr_pct",
        "readmission_30d_pct",
        "cardiovascular_prevalence_pct",
        "diabetes_prevalence_pct",
        "respiratory_illness_pct",
    ]
    rng_bad = {c: int(((fp[c] < 0) | (fp[c] > 100)).sum()) for c in pct_cols}
    rng_bad |= {
        c: int(((fw[c] < 0) | (fw[c] > 100)).sum())
        for c in ["vacancy_rate_pct", "international_recruit_pct"]
    }
    rng_bad["burnout_index"] = int(((fw["burnout_index"] < 0) | (fw["burnout_index"] > 100)).sum())
    rng_bad["nonneg_measures"] = int(
        sum(
            (fp[c] < 0).sum()
            for c in [
                "beds_per_1000",
                "elective_wait_weeks",
                "mortality_per_1000",
                "avg_length_of_stay_days",
                "cancer_incidence_per_100k",
                "health_spend_per_capita_usd",
            ]
        )
    )
    claim(
        "C-ranges",
        "DICTIONARY units (percent 0-100, index 0-100, rates non-negative)",
        "every measure sits inside its declared domain",
        sum(rng_bad.values()) == 0,
        rng_bad,
    )
    claim(
        "C-excess-negative",
        "DICTIONARY 'can be negative'",
        "excess_mortality_per_100k takes negative values, as documented",
        int((fp["excess_mortality_per_100k"] < 0).sum()) > 0,
        {
            "negative_rows": int((fp["excess_mortality_per_100k"] < 0).sum()),
            "min": rnd(fp["excess_mortality_per_100k"].min(), 3),
            "max": rnd(fp["excess_mortality_per_100k"].max(), 3),
        },
    )

    out["contract"] = contract
    out["contract_summary"] = {
        "claims": len(contract),
        "holds": int(sum(c["holds"] for c in contract)),
        "fails": [c["id"] for c in contract if not c["holds"]],
    }

    # ============================================================ joined frames
    P = (
        fp.merge(dd, on="date_id")
        .merge(
            dhs[["system_id", "area_type", "population_thousands", "hospitals_count"]],
            on="system_id",
        )
        .merge(dc, on="country_id")
    )
    W = fw.merge(dc, on="country_id").merge(
        dhs[["system_id", "area_type", "population_thousands"]], on="system_id"
    )
    out["frames"] = {
        "perf_rows": len(P),
        "wf_rows": len(W),
        "countries": int(dc.shape[0]),
        "regions": int(dhs.shape[0]),
        "quarters": int(dd.shape[0]),
    }

    # ============================================================ 2. DECLARED NULLS
    declared: dict = {}

    # D1: "area_type ... sets the region's share of the country's population and hospitals only:
    #      rates such as beds, staff, waits and outcomes carry no urban or rural gradient"
    #
    # area_type is a property of the REGION, not of the row. A row-level permutation breaks the
    # region clustering and therefore tests a null nobody proposed: 28 quarters of one region are
    # not 28 independent draws. The first version of this test did exactly that and declared 11 of
    # 18 measures in violation at eta-squared <= 0.024, which is the error this month's thesis is
    # about. The test below aggregates to one value per region, removes the country mean, and
    # permutes area_type WITHIN each country - which preserves every country's exact 1/4 mix and is
    # the archive's own exchangeability claim stated as a null.
    d1 = {}
    for frame, measures in ((P, PERF_MEASURES), (W, WF_MEASURES)):
        reg = frame.groupby(["system_id", "country_id", "area_type"])[measures].mean().reset_index()
        reg_dm = reg.copy()
        for m in measures:
            reg_dm[m] = reg[m] - reg.groupby("country_id")[m].transform("mean")
        reg_dm["blk"] = reg_dm["country_id"].astype(str)
        for m in measures:
            obs, null, p = block_perm_eta2(reg_dm, m, "area_type", "blk")
            means = reg.groupby("area_type")[m].mean()
            dm_means = reg_dm.groupby("area_type")[m].mean()
            sigma = float(reg_dm[m].std(ddof=1))
            mde = anova_mde_amplitude(sigma, len(reg_dm), 4, alpha=0.05 / 18)
            d1[m] = {
                "eta2_region_level_within_country": rnd(obs),
                "null_mean": rnd(null),
                "perm_p": rnd(p, 6),
                "n_regions": len(reg),
                "spread_across_area_types": rnd(means.max() - means.min(), 6),
                "group_means": {kk: rnd(vv, 6) for kk, vv in means.items()},
                "max_abs_country_demeaned_group_mean": rnd(dm_means.abs().max(), 6),
                "residual_sd_across_regions": rnd(sigma, 6),
                "mde_amplitude_at_212_regions": rnd(mde, 6),
                "observed_over_mde": rnd(dm_means.abs().max() / mde, 4) if mde else None,
            }
    declared["D1_area_type_no_gradient"] = {
        "claim": (
            "rates carry no urban or rural gradient (DICTIONARY dim_health_system.area_type)"
        ),
        "test": (
            "one value per region (mean over all periods), country mean removed, area_type "
            "permuted within country over 10,000 reps - the grain the label lives at"
        ),
        "per_measure": d1,
        "max_eta2": rnd(max(v["eta2_region_level_within_country"] for v in d1.values())),
        "min_perm_p": rnd(min(v["perm_p"] for v in d1.values()), 6),
        "bonferroni_alpha": rnd(0.05 / len(d1), 8),
        "measures_with_p_below_0_05": sorted(k for k, v in d1.items() if v["perm_p"] < 0.05),
        "measures_surviving_bonferroni": sorted(
            k for k, v in d1.items() if v["perm_p"] < 0.05 / len(d1)
        ),
        "largest_detectable_gradient_missed": {
            k: {
                "mde": v["mde_amplitude_at_212_regions"],
                "observed": v["max_abs_country_demeaned_group_mean"],
            }
            for k, v in d1.items()
        },
        "verdict_note": (
            "the row-level version of this test - permuting area_type across all "
            "5,936 region-quarters instead of across 212 regions within country - "
            "reported 11 of 18 measures in violation at eta-squared below 0.024. "
            "The difference is entirely the clustering, and it is the same error "
            "this month's thesis is about."
        ),
    }

    # D1b: region population and hospitals DO depend on area_type - the positive control, without
    # which "nothing is here" cannot be told apart from "I did not look properly" (2026/04).
    ctrl = {}
    for m in ["population_thousands", "hospitals_count"]:
        dem = dhs.assign(**{m: dhs[m] - dhs.groupby("country_id")[m].transform("mean")})
        obs = eta2(dem, m, "area_type")
        null = np.empty(PERM_REPS)
        rng = np.random.default_rng(RNG_SEED)
        vals = dem[m].to_numpy(float)
        codes = pd.factorize(dem["area_type"])[0]
        cidx = dem["country_id"].to_numpy()
        blocks = [np.flatnonzero(cidx == c) for c in np.unique(cidx)]
        grand = vals.mean()
        sst = ((vals - grand) ** 2).sum()
        k = codes.max() + 1
        for i in range(PERM_REPS):
            perm = codes.copy()
            for b in blocks:
                perm[b] = rng.permutation(codes[b])
            sums = np.bincount(perm, weights=vals, minlength=k)
            cnts = np.bincount(perm, minlength=k)
            null[i] = (cnts * (sums / cnts - grand) ** 2).sum() / sst
        # the documented population share, as a ratio to the country's Rural region
        shares = (
            dhs.groupby(["country_id", "area_type"])["population_thousands"]
            .mean()
            .unstack()
            .pipe(lambda d: d.div(d["Rural"], axis=0))
            .mean()
        )
        ctrl[m] = {
            "eta2_region_level_within_country": rnd(obs),
            "null_mean": rnd(float(null.mean())),
            "perm_p": rnd(float((null >= obs).mean()), 6),
            "mean_ratio_to_rural": {kk: rnd(vv, 4) for kk, vv in shares.items()},
        }
    declared["D1b_positive_control"] = {
        "claim": "area_type DOES set the region's share of population and hospitals",
        "test": "identical test and null to D1, on the two columns the archive says area_type drives",
        "per_measure": ctrl,
    }

    # D2: "The quarterly series have no seasonal (winter) pattern by design"
    #
    # quarter-of-year is a property of the DATE, so the exchangeable set is a run of four
    # consecutive quarters inside one country. The trap is that a seasonality test cannot tell a
    # season from a TREND inside the year: any monotone movement puts Q1 < Q2 < Q3 < Q4 into a
    # within-year residual. Three versions of this test were written before one of them was
    # trustworthy, and the two that were wrong both produced confident violations:
    #
    #   v1  within-country-year demeaning, row level      -> flagged 8 of 13 (trend, uncontrolled)
    #   v2  centred 4-quarter MA over all 28 quarters     -> flagged 5 of 13, and they were exactly
    #                                                        the five pandemic-responsive measures:
    #                                                        a 5-quarter window cannot absorb the
    #                                                        2020 Q2 step and bleeds it into the
    #                                                        2019 Q4 and 2023 Q1 residuals
    #   v3  no detrend, "flat" 2018-2019 window           -> flagged the 5 slow structural measures
    #                                                        at eta-squared up to 0.40, because a
    #                                                        smooth ramp across four quarters IS a
    #                                                        perfect quarter-of-year pattern
    #
    # The version below removes local trend of any smooth shape with the centred MA, and then
    # tests only the quarters whose entire five-quarter window lies inside a single phase, so no
    # step and no recovery curvature can reach the residual. Those are date_id 3-6 (2018 Q3 to
    # 2019 Q2) and 23-26 (2023 Q3 to 2024 Q2). Each run of four is one complete set of
    # quarter-of-year labels, so permuting within country-era is the exact null.
    INTERIOR_PRE = [3, 4, 5, 6]
    INTERIOR_POST = [23, 24, 25, 26]

    def centred_ma(s: pd.Series) -> pd.Series:
        # (0.5 x_{t-2} + x_{t-1} + x_t + x_{t+1} + 0.5 x_{t+2}) / 4
        return s.rolling(4, center=True).mean().rolling(2).mean().shift(-1)

    cs_all = (
        P.groupby(["country_id", "date_id", "year", "quarter"])[PERF_MEASURES]
        .mean()
        .reset_index()
        .sort_values(["country_id", "date_id"])
    )
    cs_all["era"] = np.where(
        cs_all["date_id"].isin(INTERIOR_PRE),
        "pre",
        np.where(cs_all["date_id"].isin(INTERIOR_POST), "post", "excluded"),
    )
    d2: dict = {}
    for m in PERF_MEASURES:
        cs_all["detr"] = cs_all[m] - cs_all.groupby("country_id")[m].transform(centred_ma)
        sub = cs_all[cs_all["era"] != "excluded"].dropna(subset=["detr"]).copy()
        sub["blk"] = sub["country_id"].astype(str) + "|" + sub["era"]
        # every block must carry all four quarter labels, or the null is not the one described
        assert bool((sub.groupby("blk")["quarter"].nunique() == 4).all())
        obs, null, p = block_perm_eta2(sub, "detr", "quarter", "blk")
        seas = sub.groupby("quarter")["detr"].mean()
        sigma = float(sub["detr"].std(ddof=1))
        mde = anova_mde_amplitude(sigma, len(sub), 4, alpha=0.05 / len(PERF_MEASURES))
        per_era = {}
        for era, ids in (("pre", INTERIOR_PRE), ("post", INTERIOR_POST)):
            e = sub[sub["era"] == era].copy()
            e["blk"] = e["country_id"].astype(str)
            e_obs, e_null, e_p = block_perm_eta2(e, "detr", "quarter", "blk")
            per_era[era] = {
                "quarters": [str(x) for x in dd.loc[dd["date_id"].isin(ids), "year_quarter"]],
                "eta2": rnd(e_obs),
                "null_mean": rnd(e_null),
                "perm_p": rnd(e_p, 6),
                "factors": {
                    int(k): rnd(v, 6) for k, v in e.groupby("quarter")["detr"].mean().items()
                },
            }
        # a season repeats. The same factors computed year by year inside the window show
        # whether the pattern is annual or is one bump in one year.
        by_year = {}
        for yy, e in sub.groupby("year"):
            by_year[int(yy)] = {
                int(k): rnd(v, 6) for k, v in e.groupby("quarter")["detr"].mean().items()
            }
        d2[m] = {
            "eta2": rnd(obs),
            "null_mean": rnd(null),
            "perm_p": rnd(p, 6),
            "n_country_quarters": len(sub),
            "seasonal_factors": {int(k): rnd(v, 6) for k, v in seas.items()},
            "max_abs_seasonal_factor": rnd(seas.abs().max(), 6),
            "measure_sd": rnd(P[m].std(), 6),
            "max_seasonal_factor_as_pct_of_sd": rnd(seas.abs().max() / P[m].std() * 100, 3),
            "detrended_residual_sd": rnd(sigma, 6),
            "mde_amplitude": rnd(mde, 6),
            "mde_as_pct_of_sd": rnd(mde / P[m].std() * 100, 3),
            "observed_over_mde": rnd(seas.abs().max() / mde, 4) if mde else None,
            "per_era": per_era,
            "factors_by_year": by_year,
        }
    alpha2 = 0.05 / len(PERF_MEASURES)
    flagged = sorted(k for k, v in d2.items() if v["perm_p"] < alpha2)
    declared["D2_no_seasonality"] = {
        "claim": (
            "the quarterly series have no seasonal (winter) pattern by design "
            "(DICTIONARY fact_health_performance.date_id)"
        ),
        "test": (
            "centred 4-quarter moving average over each country's full 28-quarter series, tested "
            "only on the quarters whose whole window lies inside one phase (2018 Q3 - 2019 Q2 and "
            "2023 Q3 - 2024 Q2), quarter-of-year permuted within country-era blocks of four over "
            "10,000 reps"
        ),
        "interior_windows": {"pre": INTERIOR_PRE, "post": INTERIOR_POST},
        "per_measure": d2,
        "max_eta2": rnd(max(v["eta2"] for v in d2.values())),
        "min_perm_p": rnd(min(v["perm_p"] for v in d2.values()), 6),
        "bonferroni_alpha": rnd(alpha2, 8),
        "measures_with_p_below_0_05": sorted(k for k, v in d2.items() if v["perm_p"] < 0.05),
        "measures_surviving_bonferroni": flagged,
        "pre_era_measures_surviving_bonferroni": sorted(
            k for k, v in d2.items() if v["per_era"]["pre"]["perm_p"] < alpha2
        ),
        "post_era_measures_surviving_bonferroni": sorted(
            k for k, v in d2.items() if v["per_era"]["post"]["perm_p"] < alpha2
        ),
        "verdict_note": (
            "the claim holds outright in the pre-pandemic window: nothing is flagged there, at "
            "amplitudes well above each measure's MDE. Whatever is flagged is confined to the "
            "post-pandemic window, sits on the two mortality measures whose annual level the "
            "archive says is anchored to an external published series, and - per "
            "factors_by_year - does not repeat between the two years in that window, which is "
            "what a season would have to do."
        ),
    }

    # D3: the crude-rate caveat names population age, and the file has no age column
    age_like = sorted(
        c
        for df in t.values()
        for c in df.columns
        if any(w in c.lower() for w in ("age", "elderly", "65", "median_age", "cohort"))
    )
    declared["D3_no_age_structure"] = {
        "claim": (
            "four measures are documented as crude all-age rates that are higher where "
            "populations are older; the archive carries no age column, so the stated "
            "explanation is not testable inside the file"
        ),
        "columns_matching_age_like_names": age_like,
        "population_columns": [
            "dim_country.population_millions",
            "dim_health_system.population_thousands",
        ],
        "crude_rate_measures": [
            "mortality_per_1000",
            "cardiovascular_prevalence_pct",
            "cancer_incidence_per_100k",
            "respiratory_illness_pct",
        ],
        "age_adjusted_measures": ["diabetes_prevalence_pct"],
    }
    out["declared_nulls"] = declared

    # ============================================================ 3. STRUCTURE
    var = {}
    for m in PERF_MEASURES:
        var[m] = {
            "country": rnd(eta2(P, m, "country_id")),
            "region": rnd(eta2(P, m, "system_id")),
            "area_type": rnd(eta2(P, m, "area_type")),
            "year": rnd(eta2(P, m, "year")),
            "phase": rnd(eta2(P, m, "pandemic_phase")),
            "quarter_of_year": rnd(eta2(P, m, "quarter")),
            "who_region": rnd(eta2(P, m, "who_region")),
            "income_group": rnd(eta2(P, m, "income_group")),
            "healthcare_model": rnd(eta2(P, m, "healthcare_model")),
        }
    for m in WF_MEASURES:
        var[m] = {
            "country": rnd(eta2(W, m, "country_id")),
            "region": rnd(eta2(W, m, "system_id")),
            "area_type": rnd(eta2(W, m, "area_type")),
            "year": rnd(eta2(W, m, "survey_year")),
            "phase": None,
            "quarter_of_year": None,
            "who_region": rnd(eta2(W, m, "who_region")),
            "income_group": rnd(eta2(W, m, "income_group")),
            "healthcare_model": rnd(eta2(W, m, "healthcare_model")),
        }
    out["variance_shares"] = var

    # H1: the design effect. Region is nested in country with an equal-ish cluster size.
    # For a country-level claim, the effective n is driven by ICC, not by row count.
    deff = {}
    for m, frame in [(x, P) for x in PERF_MEASURES] + [(x, W) for x in WF_MEASURES]:
        icc = var[m]["country"]
        rows = len(frame)
        m_bar = rows / 32
        d = 1 + (m_bar - 1) * icc
        deff[m] = {
            "icc_country": rnd(icc),
            "rows": rows,
            "mean_cluster_size": rnd(m_bar, 2),
            "design_effect": rnd(d, 2),
            "effective_n": rnd(rows / d, 1),
            "se_inflation": rnd(np.sqrt(d), 2),
        }
    out["design_effect"] = deff

    # H1b: do regions have an identity, or are they noise around their country?
    # If a region carries a fixed offset, its deviation from the country mean in the first half of
    # the period predicts its deviation in the second half. If it is quarter-level noise, it does not.
    ident = {}
    half = P["date_id"] <= 14
    for m in PERF_MEASURES:
        dev = P[m] - P.groupby(["country_id", "date_id"])[m].transform("mean")
        a = dev[half].groupby(P.loc[half, "system_id"]).mean()
        b = dev[~half].groupby(P.loc[~half, "system_id"]).mean()
        r, p = pearson(a.loc[b.index], b)
        lo, hi = fisher_ci(r, len(b))
        ident[m] = {
            "r_split_half": rnd(r),
            "p": rnd(p, 10),
            "ci_lo": rnd(lo),
            "ci_hi": rnd(hi),
            "n_regions": len(b),
            "mde_r_at_212": rnd(r_mde(212)),
        }
    for m in WF_MEASURES:
        dev = W[m] - W.groupby(["country_id", "survey_year"])[m].transform("mean")
        hw = W["survey_year"] <= 2020
        a = dev[hw].groupby(W.loc[hw, "system_id"]).mean()
        b = dev[~hw].groupby(W.loc[~hw, "system_id"]).mean()
        r, p = pearson(a.loc[b.index], b)
        lo, hi = fisher_ci(r, len(b))
        ident[m] = {
            "r_split_half": rnd(r),
            "p": rnd(p, 10),
            "ci_lo": rnd(lo),
            "ci_hi": rnd(hi),
            "n_regions": len(b),
            "mde_r_at_212": rnd(r_mde(212)),
        }
    out["region_identity"] = ident

    # ============================================================ the brief's 14 questions
    q: dict = {}
    eu_names = set(DOC_EU)
    hi_names = set(DOC_INCOME["High income"])
    lo_names = set(DOC_INCOME["Low income"])

    def cmeans(frame: pd.DataFrame, m: str, mask=None, by="country_name") -> pd.Series:
        f = frame if mask is None else frame[mask]
        return f.groupby(by)[m].mean()

    # --- Q1 ICU occupancy, Acute vs Pre
    pre = P["pandemic_phase"] == "Pre-Pandemic"
    acu = P["pandemic_phase"] == "Acute Pandemic"
    icu_pre_c, icu_acu_c = cmeans(P, "icu_occupancy_pct", pre), cmeans(P, "icu_occupancy_pct", acu)
    icu_delta = (icu_acu_c - icu_pre_c).sort_values()
    q["Q1_icu"] = {
        "pooled_pre": rnd(P.loc[pre, "icu_occupancy_pct"].mean(), 4),
        "pooled_acute": rnd(P.loc[acu, "icu_occupancy_pct"].mean(), 4),
        "pooled_delta_pp": rnd(
            P.loc[acu, "icu_occupancy_pct"].mean() - P.loc[pre, "icu_occupancy_pct"].mean(), 4
        ),
        "country_mean_of_means_pre": rnd(icu_pre_c.mean(), 4),
        "country_mean_of_means_acute": rnd(icu_acu_c.mean(), 4),
        "country_delta_mean_pp": rnd(icu_delta.mean(), 4),
        "country_delta_ci": mean_ci(icu_delta.to_numpy()),
        "countries_rising": int((icu_delta > 0).sum()),
        "countries_falling": int((icu_delta < 0).sum()),
        "largest_rise": {"country": icu_delta.index[-1], "pp": rnd(icu_delta.iloc[-1], 4)},
        "smallest_rise": {"country": icu_delta.index[0], "pp": rnd(icu_delta.iloc[0], 4)},
        "delta_by_country": {k: rnd(v, 4) for k, v in icu_delta.items()},
        "delta_spread_pp": rnd(icu_delta.max() - icu_delta.min(), 4),
        "paired_t": {
            k: rnd(v, 10)
            for k, v in zip(
                ("t", "p"), stats.ttest_rel(icu_acu_c.loc[icu_pre_c.index], icu_pre_c), strict=True
            )
        },
    }

    # --- Q2 ED 4-hour performance by phase and by quarter
    ed_phase = P.groupby("pandemic_phase")["ed_4hr_pct"].mean()
    ed_pre = ed_phase["Pre-Pandemic"]
    ed_q = P.groupby("year_quarter")["ed_4hr_pct"].mean()
    ed_q_country = (
        P.groupby(["year_quarter", "country_name"])["ed_4hr_pct"]
        .mean()
        .groupby("year_quarter")
        .mean()
    )
    q["Q2_ed"] = {
        "by_phase": {k: rnd(v, 4) for k, v in ed_phase.items()},
        "drop_from_pre_pp": {k: rnd(v - ed_pre, 4) for k, v in ed_phase.items()},
        "worst_phase": str((ed_phase - ed_pre).idxmin()),
        "worst_phase_drop_pp": rnd((ed_phase - ed_pre).min(), 4),
        "by_quarter": {k: rnd(v, 4) for k, v in ed_q.items()},
        "by_quarter_country_weighted": {k: rnd(v, 4) for k, v in ed_q_country.items()},
        "trough_quarter": str(ed_q.idxmin()),
        "trough_value": rnd(ed_q.min(), 4),
        "pre_mean": rnd(ed_pre, 4),
        "trough_drop_from_pre_pp": rnd(ed_q.min() - ed_pre, 4),
        "post_mean": rnd(ed_phase["Post-Pandemic"], 4),
        # TWO different quantities, and an earlier draft conflated them. Both are published, each
        # naming its own cut, because "recovered 34%" and "recovered 46%" are both true of this
        # series and answer different questions (LEARNINGS 2026-07: the quantifier, not the number).
        "share_of_gap_recovered_post_phase_mean": rnd(
            (ed_phase["Post-Pandemic"] - ed_q.min()) / (ed_pre - ed_q.min()), 4
        ),
        "share_of_gap_recovered_by_2024_q4": rnd(
            (ed_q.iloc[-1] - ed_q.min()) / (ed_pre - ed_q.min()), 4
        ),
        "final_quarter": {
            "quarter": str(ed_q.index[-1]),
            "value": rnd(ed_q.iloc[-1], 4),
            "gap_to_pre_pp": rnd(ed_q.iloc[-1] - ed_pre, 4),
        },
    }

    # --- Q3 respiratory illness through the phases
    r_phase = P.groupby("pandemic_phase")["respiratory_illness_pct"].mean()
    r_q = P.groupby("year_quarter")["respiratory_illness_pct"].mean()
    pre_level = r_phase["Pre-Pandemic"]
    back = [k for k, v in r_q.items() if k >= "2021 Q4" and v <= pre_level * 1.05]
    q["Q3_resp"] = {
        "by_phase": {k: rnd(v, 4) for k, v in r_phase.items()},
        "acute_vs_pre_pp": rnd(r_phase["Acute Pandemic"] - pre_level, 4),
        "acute_vs_pre_ratio": rnd(r_phase["Acute Pandemic"] / pre_level, 4),
        "post_vs_pre_pp": rnd(r_phase["Post-Pandemic"] - pre_level, 4),
        "post_vs_pre_ratio": rnd(r_phase["Post-Pandemic"] / pre_level, 4),
        "by_quarter": {k: rnd(v, 4) for k, v in r_q.items()},
        "peak_quarter": str(r_q.idxmax()),
        "peak_value": rnd(r_q.max(), 4),
        "first_quarter_within_5pct_of_pre_after_acute": back[0] if back else None,
        "countries_rising_in_acute": int(
            (
                (
                    cmeans(P, "respiratory_illness_pct", acu)
                    - cmeans(P, "respiratory_illness_pct", pre)
                )
                > 0
            ).sum()
        ),
    }

    # --- Q4 elective wait 2021 vs 2019
    y19 = P["year"] == 2019
    y21 = P["year"] == 2021
    w19_c, w21_c = cmeans(P, "elective_wait_weeks", y19), cmeans(P, "elective_wait_weeks", y21)
    ratio_c = (w21_c / w19_c).sort_values()
    pooled_ratio = (
        P.loc[y21, "elective_wait_weeks"].mean() / P.loc[y19, "elective_wait_weeks"].mean()
    )
    band = (ratio_c >= pooled_ratio - 0.10) & (ratio_c <= pooled_ratio + 0.10)
    q["Q4_elective_2021_vs_2019"] = {
        "pooled_2019": rnd(P.loc[y19, "elective_wait_weeks"].mean(), 4),
        "pooled_2021": rnd(P.loc[y21, "elective_wait_weeks"].mean(), 4),
        "pooled_ratio": rnd(pooled_ratio, 4),
        "pooled_rise_pct": rnd((pooled_ratio - 1) * 100, 3),
        "country_ratio_mean": rnd(ratio_c.mean(), 4),
        "country_ratio_ci": mean_ci(ratio_c.to_numpy()),
        "country_ratio_min": {"country": ratio_c.index[0], "ratio": rnd(ratio_c.iloc[0], 4)},
        "country_ratio_max": {"country": ratio_c.index[-1], "ratio": rnd(ratio_c.iloc[-1], 4)},
        "country_ratio_sd": rnd(ratio_c.std(ddof=1), 4),
        "countries_rising": int((ratio_c > 1).sum()),
        "countries_falling": int((ratio_c < 1).sum()),
        "countries_within_10pp_of_pooled": int(band.sum()),
        "ratio_by_country": {k: rnd(v, 4) for k, v in ratio_c.items()},
        "iqr": [rnd(ratio_c.quantile(0.25), 4), rnd(ratio_c.quantile(0.75), 4)],
    }

    # --- Q5 Nordics + Germany after 2021
    h2_2022 = P["year_quarter"].isin(["2022 Q3", "2022 Q4"])
    q5 = {}
    for c in NORDIC_PLUS_DE:
        m = P["country_name"] == c
        base = P.loc[m & y19, "elective_wait_weeks"].mean()
        h2 = P.loc[m & h2_2022, "elective_wait_weeks"].mean()
        series = (
            P.loc[m & (P["date_id"] >= 16)].groupby("year_quarter")["elective_wait_weeks"].mean()
        )
        q5[c] = {
            "wait_2019": rnd(base, 4),
            "wait_h2_2022": rnd(h2, 4),
            "ratio_to_2019": rnd(h2 / base, 4),
            "gap_weeks": rnd(h2 - base, 4),
            "quarters_after_2021": {k: rnd(v, 4) for k, v in series.items()},
            "peak_quarter": str(
                P.loc[m].groupby("year_quarter")["elective_wait_weeks"].mean().idxmax()
            ),
        }
    others = sorted(set(dc["country_name"]) - set(NORDIC_PLUS_DE))
    oth_ratio = pd.Series(
        {
            c: P.loc[(P["country_name"] == c) & h2_2022, "elective_wait_weeks"].mean()
            / P.loc[(P["country_name"] == c) & y19, "elective_wait_weeks"].mean()
            for c in others
        }
    )
    q5["_group_mean_ratio"] = rnd(np.mean([v["ratio_to_2019"] for v in q5.values()]), 4)
    q5["_other_27_mean_ratio"] = rnd(oth_ratio.mean(), 4)
    q5["_five_vs_other_27"] = diff_ci(
        [v["ratio_to_2019"] for k, v in q5.items() if not k.startswith("_")], oth_ratio.to_numpy()
    )
    q["Q5_nordics_germany"] = q5

    # --- Q6 UK waits vs its own 2019 and vs the EU
    uk = P["country_name"] == "United Kingdom"
    eu = P["country_name"].isin(eu_names)
    uk19 = P.loc[uk & y19, "elective_wait_weeks"].mean()
    q6 = {"uk_2019": rnd(uk19, 4)}
    for yy in (2020, 2021, 2022, 2023, 2024):
        v = P.loc[uk & (P["year"] == yy), "elective_wait_weeks"].mean()
        eu_cm = cmeans(P, "elective_wait_weeks", eu & (P["year"] == yy))
        q6[str(yy)] = {
            "uk": rnd(v, 4),
            "ratio_to_uk_2019": rnd(v / uk19, 4),
            "gap_weeks": rnd(v - uk19, 4),
            "eu_row_mean": rnd(P.loc[eu & (P["year"] == yy), "elective_wait_weeks"].mean(), 4),
            "eu_country_mean_of_means": rnd(eu_cm.mean(), 4),
            "eu_country_ci": mean_ci(eu_cm.to_numpy()),
            "uk_minus_eu_weeks": rnd(v - eu_cm.mean(), 4),
            "uk_to_eu_ratio": rnd(v / eu_cm.mean(), 4),
            "eu_countries_above_uk": int((eu_cm > v).sum()),
        }
    q["Q6_uk_elective"] = q6

    # --- Q7 UK vs EU spending
    uk_sp = P.loc[uk, "health_spend_per_capita_usd"]
    eu_sp_c = cmeans(P, "health_spend_per_capita_usd", eu)
    q7 = {
        "uk_mean": rnd(uk_sp.mean(), 2),
        "eu_row_mean": rnd(P.loc[eu, "health_spend_per_capita_usd"].mean(), 2),
        "eu_country_mean_of_means": rnd(eu_sp_c.mean(), 2),
        "eu_country_ci": mean_ci(eu_sp_c.to_numpy()),
        "uk_minus_eu_usd": rnd(uk_sp.mean() - eu_sp_c.mean(), 2),
        "uk_to_eu_ratio": rnd(uk_sp.mean() / eu_sp_c.mean(), 4),
        "eu_countries_above_uk": int((eu_sp_c > uk_sp.mean()).sum()),
        "eu_members_ranked": {
            k: rnd(v, 2) for k, v in eu_sp_c.sort_values(ascending=False).items()
        },
        "uk_rank_among_11": int((eu_sp_c > uk_sp.mean()).sum() + 1),
        "by_year": {},
    }
    for yy in range(2018, 2025):
        ukv = P.loc[uk & (P["year"] == yy), "health_spend_per_capita_usd"].mean()
        euv = cmeans(P, "health_spend_per_capita_usd", eu & (P["year"] == yy)).mean()
        q7["by_year"][str(yy)] = {
            "uk": rnd(ukv, 2),
            "eu": rnd(euv, 2),
            "diff": rnd(ukv - euv, 2),
            "ratio": rnd(ukv / euv, 4),
        }
    q["Q7_spending"] = q7

    # --- Q8 burnout by year, peak, monotonicity
    b_year = W.groupby("survey_year")["burnout_index"].mean()
    b_year_c = (
        W.groupby(["survey_year", "country_name"])["burnout_index"]
        .mean()
        .groupby("survey_year")
        .mean()
    )
    peak = int(b_year.idxmax())
    rose = all(
        b_year.iloc[i] > b_year.iloc[i - 1] for i in range(1, list(b_year.index).index(peak) + 1)
    )
    q["Q8_burnout_year"] = {
        "by_year": {str(k): rnd(v, 4) for k, v in b_year.items()},
        "by_year_country_weighted": {str(k): rnd(v, 4) for k, v in b_year_c.items()},
        "peak_year": peak,
        "peak_value": rnd(b_year.max(), 4),
        "rose_every_year_to_peak": bool(rose),
        "year_on_year_pp": {str(k): rnd(v, 4) for k, v in b_year.diff().dropna().items()},
        "peak_year_ci_across_countries": mean_ci(
            W.loc[W["survey_year"] == peak]
            .groupby("country_name")["burnout_index"]
            .mean()
            .to_numpy()
        ),
        "countries_peaking_in_peak_year": int(
            (
                W.groupby(["country_name", "survey_year"])["burnout_index"]
                .mean()
                .groupby("country_name")
                .idxmax()
                .apply(lambda t: t[1])
                == peak
            ).sum()
        ),
        "2018_value": rnd(b_year.loc[2018], 4),
        "2024_value": rnd(b_year.loc[2024], 4),
        "fall_from_peak_to_2024_pp": rnd(b_year.loc[2024] - b_year.max(), 4),
    }

    # --- Q9 burnout vs vacancy, at every defensible grain  <-- the thesis
    g = {}
    r, p = pearson(W["burnout_index"], W["vacancy_rate_pct"])
    lo, hi = fisher_ci(r, len(W))
    g["region_year"] = {
        "n": len(W),
        "r": rnd(r),
        "p": rnd(p, 300),
        "ci": [rnd(lo), rnd(hi)],
        "r2": rnd(r**2),
    }
    cy = W.groupby(["country_name", "survey_year"])[["burnout_index", "vacancy_rate_pct"]].mean()
    r, p = pearson(cy["burnout_index"], cy["vacancy_rate_pct"])
    lo, hi = fisher_ci(r, len(cy))
    g["country_year"] = {
        "n": len(cy),
        "r": rnd(r),
        "p": rnd(p, 300),
        "ci": [rnd(lo), rnd(hi)],
        "r2": rnd(r**2),
    }
    cm = W.groupby("country_name")[["burnout_index", "vacancy_rate_pct"]].mean()
    r, p = pearson(cm["burnout_index"], cm["vacancy_rate_pct"])
    lo, hi = fisher_ci(r, len(cm))
    g["country_means"] = {
        "n": len(cm),
        "r": rnd(r),
        "p": rnd(p, 10),
        "ci": [rnd(lo), rnd(hi)],
        "r2": rnd(r**2),
        "mde_r_at_32": rnd(r_mde(32)),
        "spearman": rnd(stats.spearmanr(cm["burnout_index"], cm["vacancy_rate_pct"]).statistic),
        "spearman_p": rnd(stats.spearmanr(cm["burnout_index"], cm["vacancy_rate_pct"]).pvalue, 10),
    }
    ym = W.groupby("survey_year")[["burnout_index", "vacancy_rate_pct"]].mean()
    r, p = pearson(ym["burnout_index"], ym["vacancy_rate_pct"])
    g["year_means"] = {
        "n": len(ym),
        "r": rnd(r),
        "p": rnd(p, 10),
        "r2": rnd(r**2),
        "mde_r_at_7": rnd(r_mde(7)),
    }
    # within-country (country fixed effect removed) and within country-year (pure region noise)
    bw = W["burnout_index"] - W.groupby("country_name")["burnout_index"].transform("mean")
    vw = W["vacancy_rate_pct"] - W.groupby("country_name")["vacancy_rate_pct"].transform("mean")
    r, p = pearson(bw, vw)
    g["within_country"] = {"n": len(W), "r": rnd(r), "p": rnd(p, 300), "r2": rnd(r**2)}
    bq = W["burnout_index"] - W.groupby(["country_name", "survey_year"])["burnout_index"].transform(
        "mean"
    )
    vq = W["vacancy_rate_pct"] - W.groupby(["country_name", "survey_year"])[
        "vacancy_rate_pct"
    ].transform("mean")
    r, p = pearson(bq, vq)
    g["within_country_year"] = {"n": len(W), "r": rnd(r), "p": rnd(p, 300), "r2": rnd(r**2)}
    # within-country over time only: country-demeaned country-year means
    cyr = cy.reset_index()
    cyr["b_d"] = cyr["burnout_index"] - cyr.groupby("country_name")["burnout_index"].transform(
        "mean"
    )
    cyr["v_d"] = cyr["vacancy_rate_pct"] - cyr.groupby("country_name")[
        "vacancy_rate_pct"
    ].transform("mean")
    r, p = pearson(cyr["b_d"], cyr["v_d"])
    g["within_country_over_time"] = {"n": len(cyr), "r": rnd(r), "p": rnd(p, 300), "r2": rnd(r**2)}
    # per-country time correlation, 7 points each
    per_country = {}
    for c, sub in cy.reset_index().groupby("country_name"):
        rr, pp = pearson(sub["burnout_index"], sub["vacancy_rate_pct"])
        per_country[c] = {"r": rnd(rr), "p": rnd(pp, 8), "n": len(sub)}
    pos = sum(1 for v in per_country.values() if v["r"] > 0)
    # the two rankings side by side, because "uncorrelated" is easier to disbelieve than to read
    ranks = cm.assign(
        rank_burnout=cm["burnout_index"].rank(ascending=False).astype(int),
        rank_vacancy=cm["vacancy_rate_pct"].rank(ascending=False).astype(int),
    ).sort_values("rank_burnout")
    q["Q9_burnout_vacancy"] = {
        "grains": g,
        "country_ranks": {
            k: {
                "burnout": rnd(v["burnout_index"], 4),
                "vacancy": rnd(v["vacancy_rate_pct"], 4),
                "rank_burnout": int(v["rank_burnout"]),
                "rank_vacancy": int(v["rank_vacancy"]),
            }
            for k, v in ranks.to_dict("index").items()
        },
        "largest_rank_disagreements": [
            {
                "country": k,
                "rank_burnout": int(v["rank_burnout"]),
                "rank_vacancy": int(v["rank_vacancy"]),
            }
            for k, v in ranks.assign(gap=(ranks["rank_burnout"] - ranks["rank_vacancy"]).abs())
            .sort_values("gap", ascending=False)
            .head(5)
            .to_dict("index")
            .items()
        ],
        "per_country_time_r": per_country,
        "countries_with_positive_time_r": pos,
        "countries_total": len(per_country),
        "per_country_r_median": rnd(float(np.median([v["r"] for v in per_country.values()]))),
        "mde_r_at_7": rnd(r_mde(7)),
        "note": (
            "the pooled region-year r the brief asks for is the sum of a strong within-"
            "country time relationship and a country-level relationship that is absent"
        ),
    }

    # --- Q10 UK vacancy vs EU
    ukw = W["country_name"] == "United Kingdom"
    euw = W["country_name"].isin(eu_names)
    uk_vac_c = W.loc[ukw, "vacancy_rate_pct"]
    eu_vac_c = W[euw].groupby("country_name")["vacancy_rate_pct"].mean()
    q["Q10_uk_vacancy"] = {
        "uk_mean": rnd(uk_vac_c.mean(), 4),
        "eu_row_mean": rnd(W.loc[euw, "vacancy_rate_pct"].mean(), 4),
        "eu_country_mean_of_means": rnd(eu_vac_c.mean(), 4),
        "eu_country_ci": mean_ci(eu_vac_c.to_numpy()),
        "uk_minus_eu_pp": rnd(uk_vac_c.mean() - eu_vac_c.mean(), 4),
        "uk_to_eu_ratio": rnd(uk_vac_c.mean() / eu_vac_c.mean(), 4),
        "eu_countries_above_uk": int((eu_vac_c > uk_vac_c.mean()).sum()),
        "eu_ranked": {k: rnd(v, 4) for k, v in eu_vac_c.sort_values(ascending=False).items()},
        "uk_vs_eu_countries_t": diff_ci(
            W[ukw].groupby("survey_year")["vacancy_rate_pct"].mean().to_numpy(), eu_vac_c.to_numpy()
        ),
        "by_year": {
            str(yy): {
                "uk": rnd(W.loc[ukw & (W["survey_year"] == yy), "vacancy_rate_pct"].mean(), 4),
                "eu": rnd(
                    W[euw & (W["survey_year"] == yy)]
                    .groupby("country_name")["vacancy_rate_pct"]
                    .mean()
                    .mean(),
                    4,
                ),
            }
            for yy in range(2018, 2025)
        },
    }

    # --- Q11 burnout 2024 vs 2022, UK and the other high-income countries
    def bmean(mask, yy):
        return W.loc[mask & (W["survey_year"] == yy), "burnout_index"].mean()

    other_hi = W["country_name"].isin(hi_names - {"United Kingdom"})
    ohi_2022 = (
        W[other_hi & (W["survey_year"] == 2022)].groupby("country_name")["burnout_index"].mean()
    )
    ohi_2024 = (
        W[other_hi & (W["survey_year"] == 2024)].groupby("country_name")["burnout_index"].mean()
    )
    q["Q11_burnout_2024_vs_2022"] = {
        "uk_2022": rnd(bmean(ukw, 2022), 4),
        "uk_2024": rnd(bmean(ukw, 2024), 4),
        "uk_change_pp": rnd(bmean(ukw, 2024) - bmean(ukw, 2022), 4),
        "other_high_income_2022": rnd(ohi_2022.mean(), 4),
        "other_high_income_2024": rnd(ohi_2024.mean(), 4),
        "other_high_income_change_pp": rnd(ohi_2024.mean() - ohi_2022.mean(), 4),
        "other_high_income_change_ci": mean_ci((ohi_2024 - ohi_2022).to_numpy()),
        "countries_falling": int(((ohi_2024 - ohi_2022) < 0).sum()),
        "countries_rising": int(((ohi_2024 - ohi_2022) > 0).sum()),
        "uk_minus_other_hi_2024_pp": rnd(bmean(ukw, 2024) - ohi_2024.mean(), 4),
        "all_32_change_pp": rnd(
            W[W["survey_year"] == 2024].groupby("country_name")["burnout_index"].mean().mean()
            - W[W["survey_year"] == 2022].groupby("country_name")["burnout_index"].mean().mean(),
            4,
        ),
        "countries_falling_all32": int(
            (
                (
                    W[W["survey_year"] == 2024].groupby("country_name")["burnout_index"].mean()
                    - W[W["survey_year"] == 2022].groupby("country_name")["burnout_index"].mean()
                )
                < 0
            ).sum()
        ),
    }

    # --- Q12 CVD and diabetes slope per year by WHO region
    q12 = {}
    for m in ("cardiovascular_prevalence_pct", "diabetes_prevalence_pct"):
        per_region = {}
        for reg, sub in P.groupby("who_region"):
            yearly = sub.groupby("year")[m].mean()
            fit = ols_slope(yearly.index.to_numpy(), yearly.to_numpy())
            endpoint = (yearly.loc[2024] - yearly.loc[2018]) / 6
            # country-level slopes inside the region, so the region number has an n and a spread
            cs = []
            for _c, s2 in sub.groupby("country_name"):
                yy = s2.groupby("year")[m].mean()
                cs.append(stats.linregress(yy.index.to_numpy(), yy.to_numpy()).slope)
            per_region[reg] = {
                "slope_pp_per_year": fit["slope"],
                "ci": [fit["lo"], fit["hi"]],
                "r2": fit["r2"],
                "p": fit["p"],
                "endpoint_slope": rnd(endpoint, 6),
                "n_countries": len(cs),
                "country_slope_mean": rnd(float(np.mean(cs)), 6),
                "country_slope_min": rnd(float(np.min(cs)), 6),
                "country_slope_max": rnd(float(np.max(cs)), 6),
                "country_slope_ci": mean_ci(cs)
                if len(cs) > 1
                else {"n": len(cs), "mean": rnd(float(np.mean(cs)))},
                "level_2018": rnd(sub[sub["year"] == 2018][m].mean(), 4),
                "level_2024": rnd(sub[sub["year"] == 2024][m].mean(), 4),
            }
        q12[m] = per_region
    q["Q12_disease_slopes"] = q12

    # --- Q13 cancer incidence, high vs low income
    q13 = {}
    for grp, names in (("High income", hi_names), ("Low income", lo_names)):
        sub = P[P["country_name"].isin(names)]
        yearly = sub.groupby("year")["cancer_incidence_per_100k"].mean()
        yearly_c = (
            sub.groupby(["year", "country_name"])["cancer_incidence_per_100k"]
            .mean()
            .groupby("year")
            .mean()
        )
        fit = ols_slope(yearly.index.to_numpy(), yearly.to_numpy())
        fit_c = ols_slope(yearly_c.index.to_numpy(), yearly_c.to_numpy())
        q13[grp] = {
            "n_countries": len(names),
            "by_year_row_mean": {str(k): rnd(v, 4) for k, v in yearly.items()},
            "by_year_country_mean": {str(k): rnd(v, 4) for k, v in yearly_c.items()},
            "slope_row": fit,
            "slope_country_weighted": fit_c,
            "level_2018": rnd(yearly_c.loc[2018], 4),
            "level_2024": rnd(yearly_c.loc[2024], 4),
            "pct_change_2018_2024": rnd((yearly_c.loc[2024] / yearly_c.loc[2018] - 1) * 100, 4),
            "relative_slope_pct_per_year": rnd(fit_c["slope"] / yearly_c.loc[2018] * 100, 4),
        }
    q13["ratio_high_to_low_2018"] = rnd(
        q13["High income"]["level_2018"] / q13["Low income"]["level_2018"], 4
    )
    q13["ratio_high_to_low_2024"] = rnd(
        q13["High income"]["level_2024"] / q13["Low income"]["level_2024"], 4
    )
    q13["absolute_slope_ratio"] = rnd(
        q13["High income"]["slope_country_weighted"]["slope"]
        / q13["Low income"]["slope_country_weighted"]["slope"],
        4,
    )
    q["Q13_cancer"] = q13
    out["questions"] = q

    # ============================================================ non-obvious probes
    nb: dict = {}

    # the page asks for "key drivers" and "how spending influences outcomes" - test it
    cm_all = (
        P.groupby("country_name")[PERF_MEASURES]
        .mean()
        .join(W.groupby("country_name")[WF_MEASURES].mean())
    )
    pairs = [
        ("health_spend_per_capita_usd", "mortality_per_1000"),
        ("health_spend_per_capita_usd", "excess_mortality_per_100k"),
        ("health_spend_per_capita_usd", "elective_wait_weeks"),
        ("health_spend_per_capita_usd", "ed_4hr_pct"),
        ("health_spend_per_capita_usd", "readmission_30d_pct"),
        ("beds_per_1000", "icu_occupancy_pct"),
        ("beds_per_1000", "elective_wait_weeks"),
        ("beds_per_1000", "avg_length_of_stay_days"),
        ("doctors_per_1000", "elective_wait_weeks"),
        ("nurses_per_1000", "vacancy_rate_pct"),
        ("vacancy_rate_pct", "ed_4hr_pct"),
        ("vacancy_rate_pct", "elective_wait_weeks"),
        ("burnout_index", "ed_4hr_pct"),
        ("burnout_index", "readmission_30d_pct"),
        ("international_recruit_pct", "vacancy_rate_pct"),
        ("health_spend_per_capita_usd", "cancer_incidence_per_100k"),
        ("health_spend_per_capita_usd", "diabetes_prevalence_pct"),
        ("population_millions", "icu_occupancy_pct"),
    ]
    cm_all = cm_all.join(dc.set_index("country_name")["population_millions"])
    drivers = {}
    for a, b in pairs:
        r, p = pearson(cm_all[a], cm_all[b])
        lo, hi = fisher_ci(r, len(cm_all))
        sr = stats.spearmanr(cm_all[a], cm_all[b])
        drivers[f"{a}__{b}"] = {
            "n": len(cm_all),
            "r": rnd(r),
            "p": rnd(p, 10),
            "ci": [rnd(lo), rnd(hi)],
            "spearman": rnd(sr.statistic),
            "spearman_p": rnd(sr.pvalue, 10),
        }
    nb["country_level_driver_pairs"] = {
        "pairs": drivers,
        "n_countries": len(cm_all),
        "mde_r_at_32": rnd(r_mde(32)),
        "bonferroni_alpha": rnd(0.05 / len(pairs), 8),
        "surviving_bonferroni": sorted(k for k, v in drivers.items() if v["p"] < 0.05 / len(pairs)),
        "nominally_significant": sorted(k for k, v in drivers.items() if v["p"] < 0.05),
    }

    # Simpson check: does the spend-mortality sign flip inside income groups?
    simpson = {}
    r, p = pearson(cm_all["health_spend_per_capita_usd"], cm_all["mortality_per_1000"])
    simpson["all_32"] = {"r": rnd(r), "p": rnd(p, 10), "n": len(cm_all)}
    inc = dc.set_index("country_name")["income_group"]
    for grp, sub in cm_all.join(inc).groupby("income_group"):
        if len(sub) >= 4:
            r, p = pearson(sub["health_spend_per_capita_usd"], sub["mortality_per_1000"])
            simpson[grp] = {"r": rnd(r), "p": rnd(p, 10), "n": len(sub)}
    nb["simpson_spend_mortality"] = simpson

    # concentration: how far apart the countries are on the measures a board would rank
    conc = {}
    for m in ["health_spend_per_capita_usd", "cancer_incidence_per_100k", "doctors_per_1000"]:
        v = cm_all[m].sort_values(ascending=False)
        share = (v / v.sum()).cumsum()
        conc[m] = {
            "top5_share_of_total_rate": rnd(share.iloc[4], 4),
            "top5": v.index[:5].tolist(),
            "max_over_min": rnd(v.max() / v.min(), 3),
            "max": {"country": v.index[0], "value": rnd(v.iloc[0], 2)},
            "min": {"country": v.index[-1], "value": rnd(v.iloc[-1], 2)},
        }
    nb["spread_across_countries"] = conc

    # does the ICU shock scale with how much slack a system had?
    icu_shock = icu_acu_c - icu_pre_c
    for base in ("beds_per_1000", "icu_occupancy_pct"):
        b = cmeans(P, base, pre)
        r, p = pearson(b.loc[icu_shock.index], icu_shock)
        lo, hi = fisher_ci(r, 32)
        nb[f"icu_shock_vs_pre_{base}"] = {
            "r": rnd(r),
            "p": rnd(p, 10),
            "ci": [rnd(lo), rnd(hi)],
            "n": 32,
        }

    # is the elective rise explained by the ICU shock? (the brief's implied mechanism)
    el_rise = w21_c / w19_c
    r, p = pearson(icu_shock.loc[el_rise.index], el_rise)
    lo, hi = fisher_ci(r, 32)
    nb["elective_rise_vs_icu_shock"] = {
        "r": rnd(r),
        "p": rnd(p, 10),
        "ci": [rnd(lo), rnd(hi)],
        "n": 32,
        "mde_r_at_32": rnd(r_mde(32)),
    }
    r, p = pearson(
        cmeans(P, "respiratory_illness_pct", acu).loc[el_rise.index]
        - cmeans(P, "respiratory_illness_pct", pre).loc[el_rise.index],
        el_rise,
    )
    nb["elective_rise_vs_resp_shock"] = {"r": rnd(r), "p": rnd(p, 10), "n": 32}

    # recovery: does anything predict who cleared the backlog?
    rec24 = cmeans(P, "elective_wait_weeks", P["year"] == 2024) / w19_c
    rec = {}
    for a in [
        "health_spend_per_capita_usd",
        "beds_per_1000",
        "doctors_per_1000",
        "nurses_per_1000",
        "vacancy_rate_pct",
        "burnout_index",
    ]:
        src = cm_all[a]
        r, p = pearson(src.loc[rec24.index], rec24)
        lo, hi = fisher_ci(r, 32)
        rec[a] = {"r": rnd(r), "p": rnd(p, 10), "ci": [rnd(lo), rnd(hi)]}
    nb["recovery_2024_ratio_drivers"] = {
        "pairs": rec,
        "n": 32,
        "mde_r_at_32": rnd(r_mde(32)),
        "ratio_mean": rnd(rec24.mean(), 4),
        "ratio_ci": mean_ci(rec24.to_numpy()),
        "ratio_by_country": {k: rnd(v, 4) for k, v in rec24.sort_values().items()},
        "countries_back_at_or_below_2019": int((rec24 <= 1.0).sum()),
        "countries_within_5pct_of_2019": int((rec24 <= 1.05).sum()),
    }

    # group-level cuts the brief invites, each with its n and a permutation p
    grp_tests = {}
    for m in [
        "elective_wait_weeks",
        "ed_4hr_pct",
        "icu_occupancy_pct",
        "health_spend_per_capita_usd",
        "mortality_per_1000",
        "excess_mortality_per_100k",
    ]:
        for gcol in ["income_group", "healthcare_model", "who_region"]:
            cmg = P.groupby(["country_name", gcol])[m].mean().reset_index()
            obs, null, p = eta2_perm(cmg, m, gcol, reps=2000, seed=RNG_SEED)
            groups = [v[m].to_numpy() for _, v in cmg.groupby(gcol)]
            kw = stats.kruskal(*groups)
            grp_tests[f"{m}__{gcol}"] = {
                "eta2_country_level": rnd(obs),
                "null_mean": rnd(null),
                "perm_p": rnd(p, 6),
                "kw_p": rnd(kw.pvalue, 10),
                "n_countries": len(cmg),
                "group_sizes": cmg[gcol].value_counts().to_dict(),
                "group_means": {k: rnd(v, 4) for k, v in cmg.groupby(gcol)[m].mean().items()},
            }
    nb["country_level_group_tests"] = {
        "tests": grp_tests,
        "bonferroni_alpha": rnd(0.05 / len(grp_tests), 8),
        "surviving_bonferroni": sorted(
            k for k, v in grp_tests.items() if v["perm_p"] < 0.05 / len(grp_tests)
        ),
    }

    # excess mortality: the one measure that is mostly time, not country
    em_q = P.groupby("year_quarter")["excess_mortality_per_100k"].mean()
    nb["excess_mortality"] = {
        "by_quarter": {k: rnd(v, 4) for k, v in em_q.items()},
        "by_phase": {
            k: rnd(v, 4)
            for k, v in P.groupby("pandemic_phase")["excess_mortality_per_100k"].mean().items()
        },
        "peak_quarter": str(em_q.idxmax()),
        "peak_value": rnd(em_q.max(), 4),
        "quarters_negative": int((em_q < 0).sum()),
        "post_mean": rnd(
            P.loc[P["pandemic_phase"] == "Post-Pandemic", "excess_mortality_per_100k"].mean(), 4
        ),
        "pre_mean": rnd(P.loc[pre, "excess_mortality_per_100k"].mean(), 4),
        "country_variance_share": rnd(eta2(P, "excess_mortality_per_100k", "country_id")),
        "phase_variance_share": rnd(eta2(P, "excess_mortality_per_100k", "pandemic_phase")),
    }

    # which measures moved at all? phase effect ranked, at country level
    moved = {}
    for m in PERF_MEASURES:
        cmp_ = P.groupby(["country_name", "pandemic_phase"])[m].mean().unstack()
        d = cmp_["Acute Pandemic"] - cmp_["Pre-Pandemic"]
        rel = d / cmp_["Pre-Pandemic"] * 100
        tt = stats.ttest_rel(cmp_["Acute Pandemic"], cmp_["Pre-Pandemic"])
        moved[m] = {
            "mean_abs_change": rnd(d.mean(), 4),
            "mean_pct_change": rnd(rel.mean(), 4),
            "ci_pct": mean_ci(rel.to_numpy()),
            "paired_t": rnd(tt.statistic, 4),
            "paired_p": rnd(tt.pvalue, 12),
            "countries_rising": int((d > 0).sum()),
            "cohen_dz": rnd(d.mean() / d.std(ddof=1), 4),
        }
    nb["phase_response_by_measure"] = {
        "ranked_by_abs_pct": sorted(moved, key=lambda k: -abs(moved[k]["mean_pct_change"])),
        "per_measure": moved,
        "bonferroni_alpha": rnd(0.05 / len(moved), 8),
        "responded": sorted(k for k, v in moved.items() if v["paired_p"] < 0.05 / len(moved)),
        "did_not_respond": sorted(
            k for k, v in moved.items() if v["paired_p"] >= 0.05 / len(moved)
        ),
    }
    out["probes"] = nb
    return out


def main() -> int:
    data_dir = find_data_dir()
    res = analyze(data_dir)
    OUT.write_text(json.dumps(res, indent=2, sort_keys=False) + "\n", encoding="utf-8")

    cs = res["contract_summary"]
    print(f"contract: {cs['holds']}/{cs['claims']} documented claims hold")
    if cs["fails"]:
        print("  FAILS:", ", ".join(cs["fails"]))
    d1 = res["declared_nulls"]["D1_area_type_no_gradient"]
    d2 = res["declared_nulls"]["D2_no_seasonality"]
    print(
        f"D1 area_type gradient: max eta2 {d1['max_eta2']}, min perm p {d1['min_perm_p']}; "
        f"surviving Bonferroni: {d1['measures_surviving_bonferroni'] or 'none'}"
    )
    print(
        f"D2 seasonality: max eta2 {d2['max_eta2']}, min perm p {d2['min_perm_p']}; "
        f"surviving Bonferroni: {d2['measures_surviving_bonferroni'] or 'none'}"
    )
    ctrl = res["declared_nulls"]["D1b_positive_control"]["per_measure"]
    print(
        "D1b control: "
        + ", ".join(
            f"{k} eta2={v['eta2_region_level_within_country']} p={v['perm_p']}"
            for k, v in ctrl.items()
        )
    )
    g = res["questions"]["Q9_burnout_vacancy"]["grains"]
    print(
        f"Q9 burnout~vacancy: region-year r={g['region_year']['r']}  "
        f"country-year r={g['country_year']['r']}  country-means r={g['country_means']['r']} "
        f"(p={g['country_means']['p']})  within-country r={g['within_country']['r']}"
    )
    print(f"wrote {OUT.relative_to(MONTH_DIR.parents[1])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
