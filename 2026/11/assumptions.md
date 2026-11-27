# Assumptions - 2026/11 Health System Performance

Every judgement call a reader could reasonably dispute. Anything here that affects a headline
number also appears as a footnote on the dashboard.

## Data provenance

| | |
|---|---|
| Source URL | https://datadna.onyxdata.co.uk/wp-content/uploads/2026/11/DataDNA-Dataset-Challenge-2026-11-Health-System-Performance-1.zip |
| Challenge page | https://datadna.onyxdata.co.uk/challenges/november-2026-datadna-health-system-performance-analytics-challenge/ |
| Retrieved | 2026-11-27 (deadline was 2026-11-24; this is practice work, not a live entry) |
| Onyx's file, or a substitute? | **Onyx's file.** The corrected reissue, which is the only version now served - the withdrawn file's URL (the same name without WordPress's `-1` suffix) returns 404 |
| Expected rows / actual rows | 32 / 28 / 212 / 5,936 / 1,484 documented; **all five exact** |
| sha256 | `57bd37fcf162da62f75e7577fc746510ed2e0b112031f1f5ce12dff3191d50bd` |
| Files | `README.md`, `CHALLENGE_BRIEF.md`, `docs/DATA_DICTIONARY.md`, 5 CSVs (UTF-8 with BOM) |

The archive is **synthetic by declaration**, in all three documents. Country names and reference
attributes (WHO region, income group, OECD and EU membership, population) are real and sourced;
every performance, workforce and spending figure is simulated and centred on published levels so
the scale is familiar. **No figure on the dashboard is evidence about any real health system**, and
the required footer says so on every surface: *"Synthetic data, DataDNA November 2026 challenge."*

## Business semantics

| Decision | Choice | Why |
|---|---|---|
| Which brief is the spec | The archive's `CHALLENGE_BRIEF.md` | It is the detailed version; the challenge page is a faithful summary of it this month (unlike 2026/10). Nothing on the page is rejected |
| What "average" means | **Always a mean, never a sum** | The archive's technical hints say so, and every one of the 18 measures is a rate, a share, a per-person figure or an index. No `sum` measure for any measure exists in `model.malloy` or the curated layer |
| The unit of a country comparison | The **country**, n = 32 | Nine of eighteen measures have a country ICC of 0.89 or more, giving design effects up to 183 and an effective n of 32.3. A ranking computed on 5,936 region-quarters would understate its standard error by up to 13.6x |
| "The EU member countries" | The 10 countries with `is_eu_member = TRUE` | The archive's own list. All 10 carry exactly 8 regions, so the row mean and the mean of country means coincide for this group - luck, not method, and stated as such wherever the group is used |
| "The other high-income countries" | `income_group = 'High income'` and not the United Kingdom - **18 countries, including the 10 EU members** | The brief's guiding question 11 defines it this way in DAX. It overlaps `is_eu_member`, so it is carried as a separate boolean (`in_other_high_income`) rather than folded into `peer_group`, whose "Other high income" bucket is the 8 high-income countries that are neither the UK nor EU members |
| "H2 2022" | 2022 Q3 and 2022 Q4 | The brief says "the second half of 2022" |
| "Recovered" | 2024 wait within 5% of the same country's 2019 wait | My threshold, not the archive's. The five countries it selects are the same five at any cut between 1.04 and 1.08; the sixth (New Zealand, 1.081) is the first outside it |
| Phase labels | The archive's, unchanged | `Recovery` names a **period** (2021 Q4 - 2022 Q4), not an outcome. It is the phase in which ED performance is worst, which reads as a contradiction until the label is read as a date range. The dashboard says this in place |
| `healthcare_model` | Reported, never ranked | The dictionary calls it "a simplified, editorial label"; one value has n = 1 (United States), and it survives no correction against any outcome (permutation p = 0.427 against elective wait at country level) |

## Data handling

| Decision | Choice |
|---|---|
| Raw archive | Read-only, write bits removed by `tools/fetch_dataset.py`. Every transform writes to `data/curated/` |
| BOM | Stripped on read; the primary-key column name is then asserted by name, because 2026/06 lost a gate to a BOM silently renaming one |
| Rows dropped | **Zero.** `build.py` computes the drop count across all five tables and fails if it is not 0 |
| Nulls | None exist. `mart_country_year` is asserted null-free after the perf/workforce join |
| Quantisation | Every derived measure is rounded to 6 decimal places **once**, in `build.py`. The parquet and the browser payload are then asserted to hold the same double for every float in `mart_country` |
| `hospitals_count` | Kept at region grain, flagged `cross_country_comparable = false` in `dim_measure`, and given **no** cross-country measure. Its implied beds-per-hospital divisor runs from 26.9 (Mexico) to 256.4 (Austria) and is documented nowhere |
| p-values and permutation results | Computed **once** in `analysis/integrity.py`, stored in `dim_evidence`, read by lookup everywhere. Never recomputed, because the same test with a different replication count is a different number (2026/04) |
| JSON export | `allow_nan=False` after checking every float is finite, so the build fails loudly rather than shipping a file the browser cannot parse (2026/07) |

## Statistical choices

| Choice | Detail |
|---|---|
| Multiple comparisons | Bonferroni within each declared family, and the family is declared before the p-values are seen: 18 measures for the area-type null, 13 for seasonality, 18 pairs for the country-level driver screen, 13 for the phase-response screen |
| Permutation nulls | 10,000 reps, seed 20261127, permuted **within the block the archive says is exchangeable** - within country for `area_type` (which preserves every country's exact 1/4 mix), within country-era for quarter-of-year |
| Why not row-level permutation | Because it answers a null nobody proposed. Permuting `area_type` across all 5,936 region-quarters reports 11 of 18 measures in violation at eta-squared below 0.024; the region-level test reports none. Recorded in `analysis/profile.md` |
| Seasonality window | Only the quarters whose entire 5-quarter moving-average window lies inside one phase: 2018 Q3 - 2019 Q2 and 2023 Q3 - 2024 Q2. Three earlier versions of this test all produced confident violations by confusing a trend, a step or a curved recovery with a season |
| Intervals | Every country-level mean carries a t interval across the 32 (or the group's) country means. Every correlation carries a Fisher-z interval |
| MDEs | Every null is published with the smallest effect the design could have found at 80% power: |r| >= 0.478 at n = 32, and a per-measure amplitude for the two declared-absence tests |
| Percent change on `excess_mortality_per_100k` | **Not published.** Its Pre-Pandemic phase mean is +0.08 per 100k (and -0.23 across 2018-2019 alone), and the per-country baselines straddle zero, so the relative change is +3,893% with an interval from -14,465% to +22,250%. The absolute change is reported instead |
| `icu_occupancy_pct` ceiling | Observed range 42.8 - 94.2. The r = -0.57 between a country's pre-pandemic occupancy and its acute-phase rise is substantially a bounded-denominator artefact; reported with the bound stated, not as a finding about slack |
| Trend slopes | Both an OLS fit with its interval and the brief's own endpoint estimate `(2024 - 2018) / 6`. They agree to three decimals because the series are near-deterministic (R² >= 0.994) |
| Two WHO regions with n = 1 | Egypt is the entire Eastern Mediterranean Region and India the entire South-East Asia Region. Both are reported **with n on the face of the panel**, never as a peer of a 14-country region |

## Known limitations

1. **No age structure anywhere.** Four measures are documented as crude, not age-standardised, and
   therefore higher where populations are older. The archive has no age column of any kind, so the
   caveat it states cannot be tested or adjusted for. This is the honest answer to the brief's
   question 14 and it limits every cross-country level comparison on mortality, cardiovascular
   disease, cancer and respiratory illness.
2. **Stocks, no flows.** The file carries beds, doctors, nurses and a vacancy *rate*. It carries no
   referrals, removals, theatre throughput, joiners or leavers, so an elective wait cannot be
   decomposed into demand and capacity - which is exactly what would explain who recovered.
3. **Nothing explains the recovery, and the study is not large.** Six candidate predictors return
   nothing at n = 32, where 80% power needs |r| >= 0.478. Vacancy rate is unresolved rather than
   absent (r = +0.327, p = 0.067, interval [-0.02, +0.61]).
4. **212 regional differences with no explanatory variable.** Region explains at least as much
   variance as country for all 18 measures and far more for readmission (0.663 vs 0.170), and those
   differences are persistent (split-half r +0.65 to +0.996). The only region attribute supplied,
   `area_type`, is confirmed irrelevant. So regional variation is real, large and unactionable from
   this archive.
5. **No causal claim is available.** The challenge page's own summary asks for "key drivers" and how
   spending "influences" outcomes; the archive brief asks only for measured patterns and warns
   twice that not every pair of metrics is related. The dashboard follows the archive, and says so
   in its methods note.
6. **One documented claim fails.** `hospitals_count` is consistent with population and beds within
   a country and not across them (contract claim `C-hosp-across`). Logged, excluded, stated.
7. **Not a live entry, and not deployed.** Worked three days after the 24 November deadline;
   `docs/STACK.md` defers hosting, so the artifact is the exported PNG plus the local app.
