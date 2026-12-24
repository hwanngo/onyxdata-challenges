# Insight ledger - 2026/12 Wealdmere Group

No query, no claim. Every query below was executed against `data/curated/` and its output pasted by
script. Resampled and rank statistics come from `analysis/integrity.py` through `dim_evidence`.
Turnover is always voluntary leaving rows over month-end headcount rows, x 1200: leavers per 100
colleagues a year. Before is January 2024 to March 2025; after is July 2025 to September 2026.

## Thesis

> **The Reset cut leaving over pay and hours. It didn't touch career.**

Situation I1, complication I2, turn I4, resolution I3 and I5 (what to do and where). I6 to I11 answer
the rest of the brief.

```sql
CREATE VIEW h AS SELECT f.*, m.reset_period, m.quarter_label, s.site_name, s.site_type, s.region,
  site_type = 'Store' AS in_reset, site_type IN ('Distribution Centre', 'Contact Centre') AS comparison,
  e.gender, e.contract_type, e.days_employed
FROM fct_employee_month f JOIN dim_month m USING (month_end_date) JOIN dim_site s USING (site_id) JOIN dim_employee e USING (employee_id);
CREATE MACRO per100(leavers, heads) AS round(1200.0 * leavers / heads, 2);
```

## I1 - Store turnover fell by 17 per 100 while comparison sites barely moved

**CLAIM** Stores went from 41.8 to 24.4 leavers per 100 a year. Comparison sites went from 27.3 to 25.9.
The difference between those changes is -15.9.

**QUERY**

```sql
SELECT CASE WHEN in_reset THEN 'Stores' WHEN comparison THEN 'Comparison sites' ELSE 'Head Office' END AS sites,
  count(*) FILTER (is_vol_leaving AND reset_period = 'Pre-Reset') AS leavers_before,
  count(*) FILTER (is_vol_leaving AND reset_period = 'Post-Reset') AS leavers_after,
  per100(count(*) FILTER (is_vol_leaving AND reset_period = 'Pre-Reset'), count(*) FILTER (headcount_flag AND reset_period = 'Pre-Reset')) AS before,
  per100(count(*) FILTER (is_vol_leaving AND reset_period = 'Post-Reset'), count(*) FILTER (headcount_flag AND reset_period = 'Post-Reset')) AS after
FROM h GROUP BY 1 ORDER BY 1 DESC
```

**OUTPUT**

| sites | leavers_before | leavers_after | before | after |
|---|---|---|---|---|
| Stores | 923 | 551 | 41.81 | 24.43 |
| Head Office | 39 | 30 | 13.25 | 10.2 |
| Comparison sites | 257 | 244 | 27.31 | 25.85 |

```sql
SELECT stat, value FROM dim_evidence WHERE stat IN ('did', 'did_lo', 'did_hi', 'ctl_change_lo', 'ctl_change_hi', 'pre_quarters_p')
```

**OUTPUT**

| stat | value |
|---|---|
| did | -15.93 |
| did_lo | -22.25 |
| did_hi | -9.82 |
| ctl_change_lo | -6.12 |
| ctl_change_hi | 3.32 |
| pre_quarters_p | 0.45 |

**CAVEAT** This is a before and after against other sites, not an experiment. Only three comparison sites exist,
so the interval understates uncertainty between sites. The three parts of the Reset began together and
cannot be separated.

**SO WHAT** Keep the Reset.

## I2 - Pay and hours account for 90% of the fall; career is now the top reason

**CLAIM** Pay and hours fell from 22.2 to 6.6 per 100. Career went from 5.8 to 7.4 and from 14% to 30% of store leavers.

**QUERY**

```sql
WITH n AS (SELECT count(*) FILTER (headcount_flag AND reset_period = 'Pre-Reset') a, count(*) FILTER (headcount_flag AND reset_period = 'Post-Reset') b FROM h WHERE in_reset)
SELECT vol_reason AS reason, count(*) FILTER (reset_period = 'Pre-Reset') AS leavers_before, count(*) FILTER (reset_period = 'Post-Reset') AS leavers_after,
  per100(count(*) FILTER (reset_period = 'Pre-Reset'), any_value(a)) AS before, per100(count(*) FILTER (reset_period = 'Post-Reset'), any_value(b)) AS after
FROM h, n WHERE in_reset AND is_vol_leaving GROUP BY 1 ORDER BY before DESC
```

**OUTPUT**

| reason | leavers_before | leavers_after | before | after |
|---|---|---|---|---|
| Pay | 257 | 74 | 11.64 | 3.28 |
| Hours and Scheduling | 234 | 75 | 10.6 | 3.32 |
| Career Progression | 129 | 167 | 5.84 | 7.4 |
| Personal Circumstances | 99 | 70 | 4.48 | 3.1 |
| Relocation | 65 | 44 | 2.94 | 1.95 |
| Work Environment | 51 | 41 | 2.31 | 1.82 |
| Return to Education | 39 | 27 | 1.77 | 1.2 |
| Manager Relationship | 33 | 35 | 1.49 | 1.55 |
| Other | 16 | 18 | 0.72 | 0.8 |

**CAVEAT** Career's share doubled mostly because the other reasons shrank. Its own rate rose only weakly
(p = 0.048 before allowing for nine reasons tested), so the page says "didn't touch", never "increased".

**SO WHAT** What is left in stores needs a different remedy from the one that worked.

## I3 - The 16-hour floor alone does not explain it, and the contact centre looks like the next candidate

**CLAIM** Full-time store colleagues, whom the floor could not affect, left 43% less; part-timers 41% less.
Pay and hours still cause 9.9 leavers per 100 in the contact centre and 4.8 in distribution. The contact centre rates its
rotas 2.7 out of 5; stores rated theirs 2.9 before the Reset (I10).

**QUERY**

```sql
SELECT contract_type, per100(count(*) FILTER (is_vol_leaving AND reset_period = 'Pre-Reset'), count(*) FILTER (headcount_flag AND reset_period = 'Pre-Reset')) AS before,
  per100(count(*) FILTER (is_vol_leaving AND reset_period = 'Post-Reset'), count(*) FILTER (headcount_flag AND reset_period = 'Post-Reset')) AS after,
  round(100 * (1 - after / before), 1) AS fall_pct
FROM h WHERE in_reset GROUP BY 1 ORDER BY 1
```

**OUTPUT**

| contract_type | before | after | fall_pct |
|---|---|---|---|
| Full Time | 38.86 | 22.15 | 43 |
| Part Time | 44.28 | 26.28 | 40.7 |

```sql
SELECT site_type, reset_period, per100(count(*) FILTER (vol_reason IN ('Pay', 'Hours and Scheduling')), count(*) FILTER (headcount_flag)) AS pay_and_hours
FROM h WHERE reset_period <> 'Transition' AND site_type <> 'Head Office' GROUP BY ALL ORDER BY 1, 2 DESC
```

**OUTPUT**

| site_type | reset_period | pay_and_hours |
|---|---|---|
| Contact Centre | Pre-Reset | 11.96 |
| Contact Centre | Post-Reset | 9.93 |
| Distribution Centre | Pre-Reset | 5.87 |
| Distribution Centre | Post-Reset | 4.84 |
| Store | Pre-Reset | 22.24 |
| Store | Post-Reset | 6.61 |

**CAVEAT** The floor may still matter to the people it covered; it is not enough to explain the whole fall. The contact centre
is one site, and stores' result may not repeat there: its leavers cite pay and hours half as often as store leavers did.

**SO WHAT** Trial a rota and pay change in the contact centre. Distribution has little of this problem to remove.

## I4 - The step from entry grade to team leader pays less, and career leavers go early

**CLAIM** The median step fell from £2.42 in March 2025 to £1.93 in April 2025. 57% of store career
leavers after the Reset had served under a year.

**QUERY**

```sql
SELECT strftime(month_end_date, '%Y-%m') AS month, median(hourly_rate) FILTER (grade_id = 1) AS entry, median(hourly_rate) FILTER (grade_id = 3) AS team_leader,
  round(team_leader - entry, 2) AS step
FROM h WHERE in_reset AND headcount_flag AND month_end_date IN ('2024-01-31', '2024-04-30', '2025-03-31', '2025-04-30', '2026-04-30', '2026-09-30') GROUP BY 1 ORDER BY 1
```

**OUTPUT**

| month | entry | team_leader | step |
|---|---|---|---|
| 2024-01 | 10.59 | 13.48 | 2.89 |
| 2024-04 | 11.6 | 14.04 | 2.44 |
| 2025-03 | 11.6 | 14.02 | 2.42 |
| 2025-04 | 12.71 | 14.64 | 1.93 |
| 2026-04 | 13.21 | 15.2 | 1.99 |
| 2026-09 | 13.21 | 15.2 | 1.99 |

```sql
SELECT reset_period, count(*) AS career_leavers, round(100.0 * count(*) FILTER (days_employed < 365) / count(*), 1) AS under_a_year_pct
FROM h WHERE in_reset AND vol_reason = 'Career Progression' GROUP BY 1 ORDER BY 1
```

**OUTPUT**

| reset_period | career_leavers | under_a_year_pct |
|---|---|---|
| Post-Reset | 167 | 56.9 |
| Pre-Reset | 129 | 53.5 |
| Transition | 26 | 61.5 |

```sql
SELECT reset_period, count(*) FILTER (grade_id > 1) AS promotions, per100(count(*) FILTER (grade_id > 1), count(*)) AS per_100
FROM h WHERE in_reset AND prior_grade_id = 1 GROUP BY 1 ORDER BY 1
```

**OUTPUT**

| reset_period | promotions | per_100 |
|---|---|---|
| Post-Reset | 20 | 1.16 |
| Pre-Reset | 23 | 1.46 |
| Transition | 3 | 0.87 |

**CAVEAT** The narrowing and the career share are two facts side by side; nothing here shows one causes the other.
Promotions (23, then 20) are too few to call a change.

**SO WHAT** Pilot a paid step inside the first year, and measure it.

## I5 - Stores differ in level, not detectably in response

**CLAIM** Ten of 60 stores rose. About seven would by chance if every store improved by the same share.

**QUERY**

```sql
SELECT stat, value FROM dim_evidence WHERE stat LIKE 'rising%' OR stat LIKE 'store_%'
```

**OUTPUT**

| stat | value |
|---|---|
| store_response_p | 0.1 |
| store_level_post_p | 2.487e-15 |
| rising_observed | 10 |
| rising_expected | 6.74 |
| rising_lo | 2 |
| rising_hi | 12 |
| store_rank_rho | 0.67 |

```sql
SELECT region, count(DISTINCT site_id) AS stores,
  per100(count(*) FILTER (is_vol_leaving AND reset_period = 'Pre-Reset'), count(*) FILTER (headcount_flag AND reset_period = 'Pre-Reset')) AS before,
  per100(count(*) FILTER (is_vol_leaving AND reset_period = 'Post-Reset'), count(*) FILTER (headcount_flag AND reset_period = 'Post-Reset')) AS after
FROM h WHERE in_reset GROUP BY 1 ORDER BY after DESC
```

**OUTPUT**

| region | stores | before | after |
|---|---|---|---|
| West Midlands | 6 | 43.33 | 32.99 |
| East of England | 6 | 45.46 | 31.14 |
| East Midlands | 5 | 41.54 | 30.3 |
| South East | 8 | 39.71 | 27.39 |
| London | 5 | 54.25 | 25.84 |
| Scotland | 5 | 46.57 | 25.04 |
| Yorkshire and The Humber | 6 | 39.01 | 24.77 |
| North West | 7 | 43.59 | 22.37 |
| Northern Ireland | 1 | 41.79 | 19.48 |
| Wales | 3 | 47.71 | 18.02 |
| South West | 5 | 33.95 | 12.96 |
| North East | 3 | 25.75 | 8.71 |

**CAVEAT** The homogeneity test (p = 0.099) cannot prove stores responded equally. A single store has few leavers.

**SO WHAT** Choose stores for support by their current level, not by whether they rose.

## I6 - Job boards bring the most hires and keep the fewest

**CLAIM** 54% of job board hires resigned within a year, against 21% of referrals.

**QUERY**

```sql
SELECT recruitment_source AS source, count(*) AS hires, count(*) FILTER (resigned_first_year) AS resigned, round(100.0 * resigned / hires, 1) AS resigned_pct
FROM dim_employee WHERE in_first_year_cohort GROUP BY 1 ORDER BY resigned_pct
```

**OUTPUT**

| source | hires | resigned | resigned_pct |
|---|---|---|---|
| Employee Referral | 271 | 56 | 20.7 |
| Social Media | 269 | 100 | 37.2 |
| Careers Website | 353 | 142 | 40.2 |
| Recruitment Agency | 330 | 167 | 50.6 |
| Job Board | 697 | 374 | 53.7 |

```sql
SELECT recruitment_source AS source, sum(offers) AS made, sum(offers_accepted) AS accepted, round(100.0 * accepted / made, 1) AS accepted_pct
FROM fct_requisition WHERE recruitment_source <> 'Internal' GROUP BY 1 ORDER BY accepted_pct DESC
```

**OUTPUT**

| source | made | accepted | accepted_pct |
|---|---|---|---|
| Employee Referral | 422 | 388 | 91.9 |
| Recruitment Agency | 586 | 475 | 81.1 |
| Social Media | 455 | 366 | 80.4 |
| Careers Website | 614 | 488 | 79.5 |
| Job Board | 1224 | 962 | 78.6 |

**CAVEAT** Only people hired by 30 September 2025 are counted, so everyone had a full year. Channels are not randomly
assigned; referred people may differ in ways not recorded. Intervals on the chart are 95% Wilson.

**SO WHAT** Test a referral bonus before moving budget.

## I7 - Half of leavers go within a year, and under-25s leave fastest

**CLAIM** 52.4% of voluntary leavers had served under 365 days. Under-25s leave at 54.4 per 100.

**QUERY**

```sql
SELECT count(*) AS leavers, count(*) FILTER (days_employed < 365) AS under_a_year, round(100.0 * under_a_year / leavers, 1) AS pct FROM dim_employee WHERE leaver_type = 'Voluntary'
```

**OUTPUT**

| leavers | under_a_year | pct |
|---|---|---|
| 2224 | 1165 | 52.4 |

```sql
SELECT age_band, per100(count(*) FILTER (is_vol_leaving), count(*) FILTER (headcount_flag)) AS all_colleagues,
  per100(count(*) FILTER (is_vol_leaving AND tenure_months < 12), count(*) FILTER (headcount_flag AND tenure_months < 12)) AS first_year_only
FROM h GROUP BY 1 ORDER BY 1
```

**OUTPUT**

| age_band | all_colleagues | first_year_only |
|---|---|---|
| 18-24 | 54.41 | 86.51 |
| 25-34 | 29.03 | 63.6 |
| 35-44 | 20.95 | 44.36 |
| 45-54 | 19.42 | 38.76 |
| 55 and over | 21.34 | 45.66 |

**CAVEAT** Young colleagues are also newer. The second column holds that fixed and the difference remains.

**SO WHAT** The first year is where the plan should spend.

## I8 - Distribution nights lose twice the days of distribution days

**CLAIM** 5.8% of available days on nights against 2.8% on days; 7.0% in the fourth quarter.

**QUERY**

```sql
WITH a AS (SELECT site_type, shift, quarter(start_date) q, sum(working_days_lost) lost FROM fct_absence JOIN dim_site USING (site_id) GROUP BY ALL),
     b AS (SELECT site_type, shift, quarter(month_end_date) q, sum(available_working_days) avail FROM fct_employee_month JOIN dim_site USING (site_id) GROUP BY ALL)
SELECT site_type, shift, round(100 * sum(lost) / sum(avail), 2) AS all_year, round(100 * sum(lost) FILTER (q = 1) / sum(avail) FILTER (q = 1), 2) AS q1,
  round(100 * sum(lost) FILTER (q = 2) / sum(avail) FILTER (q = 2), 2) AS q2, round(100 * sum(lost) FILTER (q = 3) / sum(avail) FILTER (q = 3), 2) AS q3,
  round(100 * sum(lost) FILTER (q = 4) / sum(avail) FILTER (q = 4), 2) AS q4
FROM a JOIN b USING (site_type, shift, q) GROUP BY 1, 2 ORDER BY all_year DESC
```

**OUTPUT**

| site_type | shift | all_year | q1 | q2 | q3 | q4 |
|---|---|---|---|---|---|---|
| Distribution Centre | Night | 5.8 | 7.03 | 5.16 | 4.43 | 7.03 |
| Contact Centre | Day | 3.85 | 4.37 | 3.67 | 3.29 | 4.2 |
| Distribution Centre | Day | 2.78 | 3.39 | 2.31 | 2.48 | 3.05 |
| Store | Day | 2.34 | 2.9 | 2.19 | 2 | 2.3 |
| Head Office | Day | 1.17 | 1.73 | 0.8 | 0.96 | 1.22 |

```sql
SELECT count(*) FILTER (is_long_term) AS long_spells, round(100 * sum(working_days_lost) FILTER (is_long_term) / sum(working_days_lost), 1) AS pct_of_days FROM fct_absence
```

**OUTPUT**

| long_spells | pct_of_days |
|---|---|
| 699 | 41.4 |

**CAVEAT** A spell counts in the quarter it starts, so a long one weighs on that quarter. Long spells are 41% of days lost.

**SO WHAT** Have cover in place before October.

## I9 - The pay gap is about grade mix, and it moves with pay rounds

**CLAIM** The median gap was 6.3% in April 2026. Within the three largest grades it is close to zero. At men's grade mix the
women's gap would be -0.1%. It fell from 7.2% to 5.2% in the Reset month and returned to 6.3% a year later.

**QUERY**

```sql
SELECT coalesce(grade_id::VARCHAR, 'all') AS grade, count(*) FILTER (gender = 'Female') AS women, count(*) FILTER (gender = 'Male') AS men,
  round(100 * (median(hourly_rate) FILTER (gender = 'Male') - median(hourly_rate) FILTER (gender = 'Female')) / median(hourly_rate) FILTER (gender = 'Male'), 2) AS gap_pct
FROM h WHERE headcount_flag AND month_end_date = DATE '2026-04-30' GROUP BY ROLLUP (grade_id) ORDER BY 1
```

**OUTPUT**

| grade | women | men | gap_pct |
|---|---|---|---|
| 1 | 897 | 491 | 0.08 |
| 2 | 302 | 506 | -0.07 |
| 3 | 143 | 149 | -0.2 |
| 4 | 76 | 53 | 3.83 |
| 5 | 58 | 82 | 1.29 |
| 6 | 8 | 21 | -0.11 |
| 7 | 2 | 4 | 1.79 |
| 8 | 1 | 0 |  |
| all | 1487 | 1306 | 6.27 |

```sql
SELECT strftime(month_end_date, '%Y-%m') AS month, round(100 * (median(hourly_rate) FILTER (gender = 'Male') - median(hourly_rate) FILTER (gender = 'Female')) / median(hourly_rate) FILTER (gender = 'Male'), 2) AS gap_pct
FROM h WHERE headcount_flag AND month_end_date IN ('2025-03-31', '2025-04-30', '2026-03-31', '2026-04-30') GROUP BY 1 ORDER BY 1
```

**OUTPUT**

| month | gap_pct |
|---|---|
| 2025-03 | 7.15 |
| 2025-04 | 5.19 |
| 2026-03 | 5.11 |
| 2026-04 | 6.27 |

```sql
SELECT stat, value FROM dim_evidence WHERE stat LIKE 'g%gap%' OR stat = 'gap_at_mens_grade_mix'
```

**OUTPUT**

| stat | value |
|---|---|
| gap_at_mens_grade_mix | -0.07 |
| g4_gap_p | 0.1 |

**CAVEAT** Base pay only, so not the statutory calculation. Grade 4 shows 3.8% but is not distinguishable from zero
(p = 0.098). A median can jump when it sits between two grades' pay points.

**SO WHAT** Check the gap before each pay round is signed off, and look at who moves up from grade 1.

## I10 - Store eNPS jumped once, then held, and low scores come before high turnover

**CLAIM** Store eNPS went from -11.3 to +7.2 to +7.9. In October 2025 its rank correlation with the next six months'
turnover was -0.53 across 55 stores.

**QUERY**

```sql
SELECT site_type, survey_wave, count(*) AS n, round(100.0 * (count(*) FILTER (enps_score >= 9) - count(*) FILTER (enps_score <= 6)) / count(*), 1) AS enps,
  round(avg(q_rota_hours), 2) AS rota, round(avg(q_fair_pay), 2) AS pay, round(avg(q_career), 2) AS career
FROM fct_survey JOIN dim_site USING (site_id) GROUP BY 1, 2, wave_close_date ORDER BY 1 DESC, wave_close_date
```

**OUTPUT**

| site_type | survey_wave | n | enps | rota | pay | career |
|---|---|---|---|---|---|---|
| Store | October 2024 | 995 | -11.3 | 2.91 | 2.89 | 3.11 |
| Store | October 2025 | 1036 | 7.2 | 3.84 | 3.74 | 3.44 |
| Store | June 2026 | 1101 | 7.9 | 3.89 | 3.68 | 3.47 |
| Head Office | October 2024 | 191 | 33 | 3.86 | 3.6 | 3.79 |
| Head Office | October 2025 | 181 | 32.6 | 3.76 | 3.69 | 3.78 |
| Head Office | June 2026 | 183 | 15.3 | 3.84 | 3.78 | 3.81 |
| Distribution Centre | October 2024 | 269 | 15.6 | 3.64 | 3.47 | 3.7 |
| Distribution Centre | October 2025 | 300 | 12.7 | 3.6 | 3.39 | 3.62 |
| Distribution Centre | June 2026 | 280 | 5.4 | 3.55 | 3.51 | 3.57 |
| Contact Centre | October 2024 | 149 | -39.6 | 2.62 | 2.42 | 2.52 |
| Contact Centre | October 2025 | 136 | -48.5 | 2.67 | 2.65 | 2.61 |
| Contact Centre | June 2026 | 127 | -39.4 | 2.68 | 2.54 | 2.52 |

```sql
SELECT stat, value FROM dim_evidence WHERE stat LIKE 'enps%'
```

**OUTPUT**

| stat | value |
|---|---|
| enps_oct24_rho | -0.29 |
| enps_oct24_p | 0.04 |
| enps_oct24_n | 52 |
| enps_oct25_rho | -0.53 |
| enps_oct25_p | 3.702e-05 |
| enps_oct25_n | 55 |

**CAVEAT** Store level, stores with ten or more responses only. It does not say unhappy individuals leave: the survey is
anonymous. The June 2026 wave has only three following months and is not tested.

**SO WHAT** Use store eNPS as an early signal for where to look.

## I11 - Technology roles take longest to fill

**CLAIM** Median 86 days for Technology against 19 for Store Operations.

**QUERY**

```sql
SELECT job_family, count(days_to_fill) AS filled, median(days_to_fill) AS median_days FROM fct_requisition WHERE recruitment_source <> 'Internal' GROUP BY 1 ORDER BY 3
```

**OUTPUT**

| job_family | filled | median_days |
|---|---|---|
| Store Operations | 1929 | 19 |
| Logistics | 402 | 25 |
| Customer Service | 249 | 27 |
| Support Functions | 42 | 29.5 |
| Commercial | 36 | 41.5 |
| Technology | 21 | 86 |

**CAVEAT** Technology rests on 21 filled requisitions.

**SO WHAT** Open Technology requisitions about a quarter ahead of need.

## Tested and not claimed

- That career leaving *rose* because of the Reset (I2: weak, uncorrected).
- That some stores responded worse than others (I5: not detectable).
- That the pay step caused career leavers (I4: no test available).
- That the Reset's three parts had separate effects (they began in the same month).
- That grade 4 has a real pay gap (I9).
