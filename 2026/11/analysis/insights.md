# Insight ledger - 2026/11 Health System Performance

**The gate that decides the Insights score.** No query, no claim.

Every SQL block below runs against the **raw CSVs** in DuckDB and was executed to produce the
Output block beneath it. Every figure also appears in `analysis/integrity.json`, computed
independently in pandas/scipy by `analysis/integrity.py`, and the load-bearing ones are recomputed
a third time in SQL by `model/metric_checks.yml` at G7. Where two engines disagreed, the
disagreement is recorded in the entry rather than silently resolved.

Set-up for every query:

```sql
CREATE VIEW perf AS
  SELECT f.*, d.year, d.quarter, d.year_quarter, d.pandemic_phase,
         c.country_name, c.who_region, c.income_group, c.is_eu_member, c.healthcare_model
  FROM fact_health_performance f JOIN dim_date d USING(date_id) JOIN dim_country c USING(country_id);
CREATE VIEW wf AS
  SELECT w.*, c.country_name, c.income_group, c.is_eu_member
  FROM fact_workforce w JOIN dim_country c USING(country_id);
```

## Thesis

> **Every system was hit, and hit almost identically. The gap opened afterwards - and nothing in
> this file says why.**

## Narrative arc

| | Insight |
|---|---|
| Situation | **I1** The shock was universal and nearly uniform: ICU occupancy rose in 32 of 32 countries, elective waits rose in 32 of 32, and 11 of 13 quarterly measures moved together |
| Complication | **I2** The deepest fall in acute care came *after* the acute phase - ED 4-hour performance bottomed in 2022 Q3, 16.5pp below its pre-pandemic level, having lost only 3.7pp during the pandemic itself |
| Complication | **I3** Nobody cleared the elective backlog. Zero of 32 countries are back to their 2019 wait in 2024, and the ranking that emerges is a *recovery* ranking, not a shock ranking |
| Turn | **I4** The United Kingdom had a milder shock than the EU and the worst recovery of 32. In 2021, 9 of 10 EU members had longer waits than the UK; by 2024, one does |
| Resolution | **I5** Six candidate explanations for who recovered return nothing at n = 32 - while the same design, same n, same method finds six country-level associations that survive correction. The null is a property of the question, not of the sample |

Supporting evidence on the page, not in the arc: **S1** the grain trap in the brief's own
question 9 · **S2** the burnout clock · **S3** recorded cancer as a detection measure · **S4** one
global disease trend, not six regional ones · **S5** the two measures that never responded ·
**D1/D2/D3** the archive's declared absences, tested.

---

## Ledger

### I1 - The shock was universal: ICU occupancy rose in 32 of 32 countries, by 10.15pp on average, and elective waits rose in 32 of 32 by a factor of 1.883

**Query**

```sql
-- the phase shift at both defensible cuts, and the count of countries moving
WITH cm AS (
  SELECT country_name, pandemic_phase, avg(icu_occupancy_pct) AS icu
  FROM perf WHERE pandemic_phase IN ('Pre-Pandemic','Acute Pandemic') GROUP BY 1,2),
     d AS (
  SELECT country_name,
         max(CASE WHEN pandemic_phase='Acute Pandemic' THEN icu END)
       - max(CASE WHEN pandemic_phase='Pre-Pandemic'   THEN icu END) AS delta
  FROM cm GROUP BY 1)
SELECT (SELECT round(avg(icu_occupancy_pct),4) FROM perf WHERE pandemic_phase='Pre-Pandemic')     AS pooled_pre,
       (SELECT round(avg(icu_occupancy_pct),4) FROM perf WHERE pandemic_phase='Acute Pandemic')    AS pooled_acute,
       round(avg(CASE WHEN pandemic_phase='Pre-Pandemic'   THEN icu END),4)                        AS country_mean_pre,
       round(avg(CASE WHEN pandemic_phase='Acute Pandemic' THEN icu END),4)                        AS country_mean_acute,
       (SELECT count(*) FROM d WHERE delta>0) AS rising, (SELECT count(*) FROM d WHERE delta<0) AS falling,
       (SELECT round(min(delta),4) FROM d) AS smallest, (SELECT round(max(delta),4) FROM d) AS largest
FROM cm;

-- elective waits, 2021 against 2019
WITH c AS (
  SELECT country_name, avg(CASE WHEN year=2019 THEN elective_wait_weeks END) AS w19,
                       avg(CASE WHEN year=2021 THEN elective_wait_weeks END) AS w21
  FROM perf GROUP BY 1)
SELECT round((SELECT avg(elective_wait_weeks) FROM perf WHERE year=2021)
           / (SELECT avg(elective_wait_weeks) FROM perf WHERE year=2019),4) AS pooled_ratio,
       round(avg(w21/w19),4) AS country_mean_ratio, round(stddev_samp(w21/w19),4) AS sd,
       count(*) FILTER (WHERE w21>w19) AS rising,
       count(*) FILTER (WHERE abs(w21/w19 - 1.8827) <= 0.10) AS within_10pp_of_pooled
FROM c;
```

**Output**

```
pooled_pre  pooled_acute  country_mean_pre  country_mean_acute  rising  falling  smallest  largest
   72.3091       81.8149           71.1647             81.3163      32        0    0.4875  19.8569

pooled_ratio  country_mean_ratio      sd  rising  within_10pp_of_pooled
      1.8827              1.8770  0.4128      32                     10
```

Country-mean rise 10.1516pp, 95% CI [8.4623, 11.8409], paired t = 12.26, p < 1e-12.
Smallest rise Australia +0.49pp; largest Egypt +19.86pp. Respiratory illness +21.00% (CI
[18.42, 23.57]); excess mortality from +0.08 per 100k in the Pre-Pandemic
phase to +22.50 in the Acute Pandemic phase.

**Caveat**
Two cuts, two numbers, both correct: pooled across 5,936 region-quarters the rise is **9.51pp**
(72.31 → 81.82); averaged across the 32 country means it is **10.15pp** (71.16 → 81.32). The
difference is region-count weighting - the UK and US carry 12 regions each, 13 countries carry 4.
The page prints the country-mean version as the headline because the claim is about countries, and
prints the pooled version beside it. The uniformity claim is about *direction*: 32 of 32 rose. It
is not a claim that the rises were equal - they span 0.49 to 19.86pp, and only 10 of 32 countries
sit within ±10pp of the pooled elective ratio, which is the brief's own "moved by a similar amount"
test failing.

**So what**
The shock needs no further analysis and no league table. Every system moved the same way; the
spread is in *how far*, and nothing a board can act on in 2026 lives in a 2020 shock measure. This
is the baseline against which the rest of the page is a divergence.

---

### I2 - Acute care fell furthest *after* the acute phase: ED 4-hour performance lost 3.67pp during the pandemic and 16.00pp during the Recovery phase

**Query**

```sql
SELECT pandemic_phase, round(avg(ed_4hr_pct),4) AS ed,
       round(avg(ed_4hr_pct)
           - (SELECT avg(ed_4hr_pct) FROM perf WHERE pandemic_phase='Pre-Pandemic'),4) AS vs_pre_pp
FROM perf GROUP BY 1 ORDER BY min(date_id);

WITH q AS (SELECT year_quarter, avg(ed_4hr_pct) AS ed FROM perf GROUP BY 1),
     pre AS (SELECT avg(ed_4hr_pct) AS p FROM perf WHERE pandemic_phase='Pre-Pandemic')
SELECT (SELECT year_quarter FROM q ORDER BY ed LIMIT 1) AS trough_q,
       round((SELECT min(ed) FROM q),4) AS trough, round((SELECT p FROM pre),4) AS pre_level,
       round((SELECT ed FROM q WHERE year_quarter='2024 Q4'),4) AS final_2024q4,
       round((SELECT ed FROM q WHERE year_quarter='2024 Q4') - (SELECT p FROM pre),4) AS final_gap_pp,
       round(((SELECT ed FROM q WHERE year_quarter='2024 Q4') - (SELECT min(ed) FROM q))
           / ((SELECT p FROM pre) - (SELECT min(ed) FROM q)),4) AS share_recovered_by_2024q4
FROM pre;
```

**Output**

```
pandemic_phase      ed  vs_pre_pp
  Pre-Pandemic 81.0926     0.0000
Acute Pandemic 77.4256    -3.6670
      Recovery 65.0947   -15.9978
 Post-Pandemic 70.2763   -10.8163

trough_q  trough  pre_level  final_2024q4  final_gap_pp  share_recovered_by_2024q4
 2022 Q3  64.642    81.0926       72.1986       -8.8940                     0.4594
```

All 32 countries fell (0 of 32 rising, paired p < 1e-12, Cohen's dz = −3.64).

**Caveat**
"How much has it recovered" has two answers and this entry publishes both with their cuts: by the
**2024 Q4 quarter** it has closed **45.94%** of the trough-to-pre-pandemic gap; averaged over the
**whole Post-Pandemic phase** it has closed **34.25%**. An earlier draft of this ledger quoted the
second figure against the first description. The phase labels are the archive's scenario labels, so
"Recovery" names a period, not an outcome - part of why the result reads as a paradox.

**So what**
The emergency-care problem is current, not historical, and it is 8.89pp deep at the last observed
quarter. A review that frames acute care as a 2020-21 event is looking at the wrong two years.
This is one of only two series on the page still moving.

---

### I3 - Nobody cleared the backlog: 0 of 32 countries are back to their 2019 elective wait in 2024, and the five the brief names are the five that came closest

**Query**

```sql
WITH c AS (
  SELECT country_name,
         avg(CASE WHEN year=2019 THEN elective_wait_weeks END) AS w19,
         avg(CASE WHEN year=2024 THEN elective_wait_weeks END) AS w24,
         avg(CASE WHEN year_quarter IN ('2022 Q3','2022 Q4') THEN elective_wait_weeks END) AS h2_2022
  FROM perf GROUP BY 1)
SELECT count(*) AS n, count(*) FILTER (WHERE w24 <= w19) AS back_to_2019,
       count(*) FILTER (WHERE w24/w19 <= 1.05) AS within_5pct, round(avg(w24/w19),4) AS mean_ratio
FROM c;

SELECT country_name, round(w19,3) AS wait_2019, round(h2_2022,3) AS wait_h2_2022,
       round(h2_2022/w19,4) AS h2_2022_ratio, round(w24/w19,4) AS ratio_2024
FROM c ORDER BY ratio_2024 LIMIT 6;
SELECT country_name, round(w24/w19,4) AS ratio_2024 FROM c ORDER BY ratio_2024 DESC LIMIT 3;
```

**Output**

```
 n  back_to_2019  within_5pct  mean_ratio
32             0            5      1.2881

country_name  wait_2019  wait_h2_2022  h2_2022_ratio  ratio_2024
      Sweden      8.859         9.231         1.0420      1.0116
     Germany      8.825         9.500         1.0765      1.0138
     Finland      8.491         8.863         1.0438      1.0144
      Norway      7.750         8.638         1.1145      1.0145
     Denmark      8.784         9.431         1.0736      1.0309
 New Zealand      7.638         8.253         1.0806      1.0809

  country_name  ratio_2024
United Kingdom      1.9872
        France      1.6661
   Netherlands      1.5239
```

Mean 2024/2019 ratio 1.2881, 95% CI across 32 countries [1.2146, 1.3615].

**Caveat**
"Within 5% of 2019" is my threshold, not the archive's; the five countries it selects are the same
five at any cut between 1.04 and 1.08, and the sixth (New Zealand, 1.0809) is the first outside it.
The five are exactly the countries the brief singles out for follow-up, which means this is a
confirmation of a seeded pattern rather than a discovery - its value is as the denominator for I4.
2024 is a complete year (4 quarters), so no partial-period correction applies.

**So what**
The recovery, not the shock, is what separates these systems, and it separates them by a factor of
two: 1.01 against 1.99 on the same measure over the same years. Any target expressed against the
pandemic peak will be met by every system in the file; a target expressed against 2019 has been met
by none.

---

### I4 - The United Kingdom had a *milder* shock than the EU and the worst recovery of 32: 9 of 10 EU members had longer waits than the UK in 2021, and 1 does in 2024

**Query**

```sql
WITH uk AS (SELECT year, avg(elective_wait_weeks) AS w FROM perf
            WHERE country_name='United Kingdom' GROUP BY 1),
     eu AS (SELECT year, avg(w) AS w, count(*) AS n FROM
              (SELECT year, country_name, avg(elective_wait_weeks) AS w
               FROM perf WHERE is_eu_member GROUP BY 1,2) GROUP BY 1)
SELECT uk.year, round(uk.w,3) AS uk, round(eu.w,3) AS eu_country_mean, eu.n AS eu_n,
       round(uk.w/eu.w,4) AS uk_to_eu,
       round(uk.w/(SELECT w FROM uk WHERE year=2019),4) AS uk_to_own_2019,
       (SELECT count(*) FROM (SELECT country_name, avg(elective_wait_weeks) AS w2 FROM perf
          WHERE is_eu_member AND year=uk.year GROUP BY 1) t WHERE t.w2 > uk.w) AS eu_members_worse
FROM uk JOIN eu USING(year) ORDER BY uk.year;

-- the same country, two other measures, and the spending gap
WITH v AS (SELECT country_name, avg(vacancy_rate_pct) AS vac FROM wf GROUP BY 1),
     b AS (SELECT country_name, avg(CASE WHEN survey_year=2022 THEN burnout_index END) AS b22,
                                avg(CASE WHEN survey_year=2024 THEN burnout_index END) AS b24
           FROM wf GROUP BY 1)
SELECT round((SELECT vac FROM v WHERE country_name='United Kingdom'),4) AS uk_vacancy,
       round((SELECT avg(vac) FROM v WHERE country_name IN
         (SELECT country_name FROM dim_country WHERE is_eu_member)),4) AS eu_vacancy,
       (SELECT count(*) FROM v WHERE country_name IN
         (SELECT country_name FROM dim_country WHERE is_eu_member)
          AND vac > (SELECT vac FROM v WHERE country_name='United Kingdom')) AS eu_above_uk,
       round((SELECT b24-b22 FROM b WHERE country_name='United Kingdom'),4) AS uk_burnout_change,
       round((SELECT avg(b24-b22) FROM b WHERE country_name IN
         (SELECT country_name FROM dim_country
          WHERE income_group='High income' AND country_name<>'United Kingdom')),4) AS other_hi_change;

WITH uk AS (SELECT year, avg(health_spend_per_capita_usd) AS s FROM perf
            WHERE country_name='United Kingdom' GROUP BY 1),
     eu AS (SELECT year, avg(s) AS s FROM (SELECT year, country_name,
              avg(health_spend_per_capita_usd) AS s FROM perf WHERE is_eu_member GROUP BY 1,2) GROUP BY 1)
SELECT min(round(uk.s/eu.s,4)) AS min_ratio, max(round(uk.s/eu.s,4)) AS max_ratio,
       round(avg(uk.s)/avg(eu.s),4) AS period_ratio, round(avg(uk.s)-avg(eu.s),2) AS period_gap_usd
FROM uk JOIN eu USING(year);
```

**Output**

```
 year     uk  eu_country_mean  eu_n  uk_to_eu  uk_to_own_2019  eu_members_worse
 2018  7.748            8.907    10    0.8699          0.9939                10
 2019  7.796            8.916    10    0.8744          1.0000                 9
 2020 11.912           13.404    10    0.8887          1.5281                 7
 2021 13.846           19.198    10    0.7212          1.7761                 9
 2022 15.077           14.891    10    1.0125          1.9340                 4
 2023 15.758           12.599    10    1.2508          2.0214                 2
 2024 15.492           11.489    10    1.3484          1.9872                 1

 uk_vacancy  eu_vacancy  eu_above_uk  uk_burnout_change  other_hi_change
    12.9452      7.8175            0            -4.2500          -8.8333

 min_ratio  max_ratio  period_ratio  period_gap_usd
    0.8597     0.8662        0.8635        -755.90
```

UK vacancy ×1.6559 the EU mean, Welch t = 4.86, p = 0.0017, Cohen's d = 2.77, 95% CI on the gap
[2.64, 7.61]pp. UK burnout ends 2024 at 69.85 against 63.34 for the other 18 high-income
countries, +6.51pp. The whole-period spend gap is −$755.90 (−13.65%), and the annual ratio moves
across seven years only from 0.8597 to 0.8662 - a range of 0.65pp.

**Caveat**
Because all ten EU members have exactly 8 regions, the EU mean is identical whether computed as a
row average over region-quarters or as the mean of the ten country means - both give 11.489 in
2024. That is luck, not method, and it does not hold for the "other high-income" comparison, where
the United States carries 12 regions: that figure is the mean of 18 country means and is labelled
as such. These are the scenario's countries, not the real NHS or the real EU - the archive says the
figures are simulated and centred on published levels, and none of the above is evidence about any
real health system. The UK's 2024 elective ratio of 1.9872 is below its own 2023 peak of 2.0214, so
the direction in the last year is improving, slowly.

**So what**
The UK is not a shock story. On the measure the shock is usually told with, it was *better* than
nine of ten EU members in 2021. It is a recovery story, and it is the file's clearest one: a system
that entered with 13.65% less money per person, took a smaller hit, and is the only one of 32 still
near double its own 2019 wait - while carrying 1.66× the EU vacancy rate and recovering less than
half as much burnout as its high-income peers.

---

### I5 - Nothing in the file explains who recovered - and the same design finds six associations that do survive correction, which is what makes the null a measurement

**Query**

```sql
-- the null: six candidate predictors of the 2024/2019 recovery ratio, n = 32
WITH rec AS (SELECT country_name,
       avg(CASE WHEN year=2024 THEN elective_wait_weeks END)
     / avg(CASE WHEN year=2019 THEN elective_wait_weeks END) AS ratio FROM perf GROUP BY 1),
     lvl AS (SELECT country_name, avg(health_spend_per_capita_usd) AS spend,
               avg(beds_per_1000) AS beds FROM perf GROUP BY 1),
     w AS (SELECT country_name, avg(doctors_per_1000) AS docs, avg(nurses_per_1000) AS nurses,
             avg(vacancy_rate_pct) AS vac, avg(burnout_index) AS burn FROM wf GROUP BY 1)
SELECT count(*) AS n, round(corr(ratio,spend),4) AS r_spend, round(corr(ratio,beds),4) AS r_beds,
       round(corr(ratio,docs),4) AS r_doctors, round(corr(ratio,nurses),4) AS r_nurses,
       round(corr(ratio,vac),4) AS r_vacancy, round(corr(ratio,burn),4) AS r_burnout
FROM rec JOIN lvl USING(country_name) JOIN w USING(country_name);

-- the positive control: the same 32 countries, the same method, on levels
WITH lvl AS (SELECT country_name, avg(health_spend_per_capita_usd) AS spend, avg(ed_4hr_pct) AS ed,
               avg(elective_wait_weeks) AS wait, avg(beds_per_1000) AS beds,
               avg(avg_length_of_stay_days) AS los, avg(cancer_incidence_per_100k) AS cancer
             FROM perf GROUP BY 1),
     w AS (SELECT country_name, avg(nurses_per_1000) AS nurses, avg(vacancy_rate_pct) AS vac
           FROM wf GROUP BY 1)
SELECT count(*) AS n, round(corr(spend,ed),4) AS spend_ed, round(corr(spend,wait),4) AS spend_wait,
       round(corr(beds,los),4) AS beds_los, round(corr(spend,cancer),4) AS spend_cancer,
       round(corr(nurses,vac),4) AS nurses_vacancy, round(corr(vac,ed),4) AS vacancy_ed
FROM lvl JOIN w USING(country_name);
```

**Output**

```
 n  r_spend  r_beds  r_doctors  r_nurses  r_vacancy  r_burnout
32  -0.0916 -0.2310    -0.1663   -0.1904     0.3274     0.0609
          p=0.618  p=0.203    p=0.363   p=0.297    p=0.067    p=0.740

 n  spend_ed  spend_wait  beds_los  spend_cancer  nurses_vacancy  vacancy_ed
32    0.5816     -0.5421    0.8984        0.8206         -0.5625     -0.5595
       p=5e-4      p=0.0014    p<1e-11       p=9e-9          p=8e-4      p=9e-4
```

Of 18 pre-declared country-level level pairs, **six survive Bonferroni correction** at
alpha = 0.00278. Of six candidate recovery predictors, **none reaches even nominal significance**.
The design has 80% power for |r| ≥ 0.4779; the widest recovery interval is vacancy's
[−0.024, +0.607].

**Caveat**
This is a null, so it is published with its width: at n = 32 the study cannot rule out a moderate
relationship. Vacancy rate is the one candidate worth naming - r = +0.327, p = 0.067, interval
[−0.02, +0.61] - and the honest statement is that it is unresolved, not absent. The six surviving
level associations are not causal either; `health_spend_per_capita_usd` correlating with recorded
cancer incidence at +0.82 is a detection effect (see S3), not a health outcome. And the comparison
is between a *null on changes* and *associations on levels*, which are not the same kind of
quantity - levels are near-constant per country (ICC up to 0.99) while a ratio of two four-quarter
means is noisier. That asymmetry is stated rather than papered over; it is also why the recovery
interval is as wide as it is.

**So what**
The board's natural next question - "what made the difference?" - has no answer in this archive,
and the shape of the absence is specific enough to be a shopping list. The file carries stocks
(beds, doctors, nurses, vacancy rate) and no flows (referrals, removals, theatre throughput,
joiners, leavers), so a wait cannot be decomposed into demand and capacity. That decomposition is
the one thing that would turn I3's ranking into a cause, and it is a collection requirement rather
than an analysis.

---

## Supporting entries

### S1 - The brief's own question 9 asks for the one correlation that cannot rank anything: burnout and vacancies move together in time (r = +0.73 within country) and are unrelated across systems (r = +0.16, p = 0.369)

**Query**

```sql
WITH ry AS (SELECT burnout_index AS b, vacancy_rate_pct AS v FROM wf),
     cy AS (SELECT country_name, survey_year, avg(burnout_index) AS b,
              avg(vacancy_rate_pct) AS v FROM wf GROUP BY 1,2),
     cm AS (SELECT country_name, avg(burnout_index) AS b, avg(vacancy_rate_pct) AS v FROM wf GROUP BY 1),
     wc AS (SELECT burnout_index - avg(burnout_index) OVER (PARTITION BY country_name) AS b,
                   vacancy_rate_pct - avg(vacancy_rate_pct) OVER (PARTITION BY country_name) AS v
            FROM wf)
SELECT (SELECT count(*) FROM ry) AS n_region_year,  round((SELECT corr(b,v) FROM ry),4) AS r_region_year,
       (SELECT count(*) FROM cy) AS n_country_year, round((SELECT corr(b,v) FROM cy),4) AS r_country_year,
       (SELECT count(*) FROM cm) AS n_country,      round((SELECT corr(b,v) FROM cm),4) AS r_country_means,
       round((SELECT corr(b,v) FROM wc),4) AS r_within_country;
```

**Output**

```
 n_region_year  r_region_year  n_country_year  r_country_year  n_country  r_country_means  r_within_country
          1484         0.5798             224          0.5889         32           0.1644            0.7273
```

p < 1e-130 at region-year; p = 0.3687 at country means, where 80% power needs |r| ≥ 0.478.
Per-country time correlations (7 points each) are positive in **32 of 32** countries, median
r = +0.942. Spearman between the 32 countries' mean burnout and their mean vacancy rate is
**-0.0117** - the two rankings are unrelated.

**Caveat**
The pooled r = +0.58 is correct and is the literal answer to the question as asked. Its p-value is
not: 1,484 region-years are 32 clusters, and `burnout_index` carries a country ICC of 0.143 giving
a design effect of 7.5, so the honest standard error is 2.7× wider than the pooled one. The
within-country figure (+0.73) mixes variation over time with variation between regions inside a
country; restricted to country-level change over time it is **+0.904** (n = 224 country-years,
country means removed), which is stronger still.

**So what**
Both halves are decision-relevant and they point opposite ways. A system watching its own burnout
index is watching a real leading indicator of its own vacancy rate: within a country, over time,
the two move together at r = +0.904. A policy unit ranking 32
systems by burnout to decide where to send money is ranking noise - the rank correlation between
the two is **-0.0117**. Sweden has the highest burnout of the 32 and the 17th-highest vacancy rate;
Rwanda is 29th on burnout and 4th on vacancies; Denmark is 17th on burnout and last of 32 on
vacancies.

---

### S2 - Burnout is a clock, not a geography: it rose every year to a 2022 peak of 72.26 in all 32 countries, and survey year explains 0.553 of its variance against 0.143 for country

**Query**

```sql
WITH y AS (SELECT survey_year, avg(burnout_index) AS b FROM wf GROUP BY 1),
     pk AS (SELECT country_name, survey_year,
              row_number() OVER (PARTITION BY country_name ORDER BY avg(burnout_index) DESC) AS rn
            FROM wf GROUP BY 1,2)
SELECT (SELECT survey_year FROM y ORDER BY b DESC LIMIT 1) AS peak_year,
       round((SELECT max(b) FROM y),4) AS peak_value,
       round((SELECT b FROM y WHERE survey_year=2018),4) AS v2018,
       round((SELECT b FROM y WHERE survey_year=2024),4) AS v2024,
       (SELECT count(*) FROM pk WHERE rn=1 AND survey_year=2022) AS countries_peaking_2022;
```

**Output**

```
 peak_year  peak_value   v2018   v2024  countries_peaking_2022
      2022     72.2604 58.0632 63.6750                      32
```

Year-on-year: +2.01, +5.46, +3.65, +3.08, then −4.66, −3.93. Peak-year mean across the 32 country
means 72.14, CI [71.30, 72.98]. All 32 countries fell between 2022 and 2024; 2024 is still +5.61
above 2018.

**Caveat**
`fact_workforce` is one annual survey per region, fieldwork in Q4, so "2022" is a single
observation per region and the peak year cannot be localised more finely than a year. The index is
a 0-100 construct, so a 14.2-point rise has no natural unit interpretation; only the ordering and
the common timing are interpretable.

**So what**
Burnout is the one measure in the file where the right unit of analysis is the calendar, not the
country. It also sets the honest baseline for I4's UK comparison: because every country peaked in
2022 and every country fell, the UK's −4.25pp is not a failure to turn the corner but the
slowest turn among 19 high-income systems.

---

### S3 - Recorded cancer incidence rises in rich countries and falls in poor ones, widening the gap from 8.6× to 10.1× - which answers the brief's question about what "recorded" means

**Query**

```sql
WITH y AS (SELECT income_group, year, avg(c) AS inc FROM
             (SELECT income_group, year, country_name, avg(cancer_incidence_per_100k) AS c
              FROM perf GROUP BY 1,2,3) GROUP BY 1,2)
SELECT income_group, count(*) AS years,
       round(min(CASE WHEN year=2018 THEN inc END),3) AS y2018,
       round(min(CASE WHEN year=2024 THEN inc END),3) AS y2024,
       round(regr_slope(inc, year),4) AS slope_per_100k_per_year,
       round(regr_r2(inc, year),4) AS r2
FROM y WHERE income_group IN ('High income','Low income') GROUP BY 1;
```

**Output**

```
income_group  years   y2018   y2024  slope_per_100k_per_year      r2
 High income      7 664.356 688.254                   3.9294  0.9991
  Low income      7  77.144  68.450                  -1.4069  0.9788
```

High income +3.60% over the period (19 countries); low income −11.27% (4 countries). Ratio
8.61× in 2018, 10.05× in 2024.

**Caveat**
Four countries is a thin denominator for the low-income group and all four are in the African
Region, so "low income" and "African Region" are nearly the same cut here; the slope's interval is
[−1.645, −1.169]. More importantly the two groups are not comparable as *incidence*: the dictionary
documents `cancer_incidence_per_100k` as a **crude, not age-standardised** rate of **recorded** new
diagnoses, and high-income populations are older. The archive carries no age column at all (D3), so
the age component cannot be separated from the detection component, and neither can be separated
from true incidence. This is a scenario dataset; none of this is evidence about real cancer rates.

**So what**
This is the answer to guiding question 14, derived from the file rather than from outside
knowledge: a rate of *recorded* diagnoses measures the detection system as much as the disease, and
two of the three things driving the divergence - population age and ascertainment - have no column
in this archive. A board that reads the widening ratio as a widening disease gap has read a
registry-coverage statistic as an epidemiological one. The number to act on is not the level but
the absence: no age structure, no screening coverage, no staging.

---

### S4 - The six WHO "regional" disease trends are one global trend: all six CVD slopes sit inside 0.058pp/year of each other, and two of the six regions are a single country

**Query**

```sql
WITH y AS (SELECT who_region, year, avg(cardiovascular_prevalence_pct) AS cvd,
                  avg(diabetes_prevalence_pct) AS dia, count(DISTINCT country_name) AS n
           FROM perf GROUP BY 1,2)
SELECT who_region, max(n) AS countries,
       round(regr_slope(cvd, year),5) AS cvd_pp_per_year, round(regr_r2(cvd, year),4) AS cvd_r2,
       round(regr_slope(dia, year),5) AS diabetes_pp_per_year, round(regr_r2(dia, year),4) AS diabetes_r2
FROM y GROUP BY 1 ORDER BY cvd_pp_per_year;
```

**Output**

```
                  who_region  countries  cvd_pp_per_year  cvd_r2  diabetes_pp_per_year  diabetes_r2
Eastern Mediterranean Region          1          0.13449  0.9972               0.11647       0.9671
              African Region          7          0.14037  0.9993               0.12448       0.9992
      Western Pacific Region          5          0.14598  0.9938               0.12238       0.9970
             European Region         14          0.14915  0.9996               0.11710       0.9991
      Region of the Americas          4          0.15092  0.9993               0.11180       0.9978
      South-East Asia Region          1          0.19208  0.9957               0.12719       0.9987
```

CVD range 0.1345 to 0.1921pp/year; diabetes 0.1118 to 0.1272pp/year. Levels differ by a factor of
four (CVD 2.59% in the African Region to 10.32% in the European Region in 2018).

**Caveat**
Two of the six rows are one country each - Egypt is the entire Eastern Mediterranean Region and
India the entire South-East Asia Region, as the dictionary states - and they are the two extremes
of the CVD slope range, which is what a sample of one does. Dropping them leaves four regions
spanning 0.1404 to 0.1509, a range of 0.0106pp/year. The slopes are endpoint-stable (R² ≥ 0.994),
so the fitted and endpoint estimates agree to three decimals.

**So what**
Guiding question 12 asks for a slope per WHO region and the answer is that the regions do not
differ: there is one disease trend and six starting levels. A regional ranking of trends would be
reporting a sampling artefact of two single-country groups. The planning implication is the
opposite of a targeting exercise - chronic disease burden is rising at the same rate everywhere, so
the variable to plan around is the level each system starts from, not the rate it is moving at.

---

### S5 - Two of thirteen quarterly measures never responded to the pandemic at all, and they are the page's internal control

**Query**

```sql
WITH cm AS (SELECT country_name, pandemic_phase,
              avg(readmission_30d_pct) AS readmit, avg(avg_length_of_stay_days) AS los,
              avg(icu_occupancy_pct) AS icu FROM perf GROUP BY 1,2)
SELECT round(avg(CASE WHEN pandemic_phase='Acute Pandemic' THEN readmit END)
           - avg(CASE WHEN pandemic_phase='Pre-Pandemic' THEN readmit END),4) AS readmit_delta_pp,
       round(avg(CASE WHEN pandemic_phase='Acute Pandemic' THEN los END)
           - avg(CASE WHEN pandemic_phase='Pre-Pandemic' THEN los END),4) AS los_delta_days,
       round(avg(CASE WHEN pandemic_phase='Acute Pandemic' THEN icu END)
           - avg(CASE WHEN pandemic_phase='Pre-Pandemic' THEN icu END),4) AS icu_delta_pp
FROM cm;
```

**Output**

```
 readmit_delta_pp  los_delta_days  icu_delta_pp
          -0.0884          0.0206       10.1516
```

Paired across 32 countries: readmission p = 0.0606 (dz = −0.34), length of stay p = 0.3240
(dz = +0.18). Both fail Bonferroni at alpha = 0.00385, where the other eleven measures pass.

**Caveat**
These are nulls at n = 32 and are reported as such: the readmission interval is [−1.35, +0.03]%
relative change, so a small effect is not excluded. `readmission_30d_pct` is also the measure with
the strongest *region* signal in the file (region explains 0.663 against 0.170 for country), so it
varies - just not with the pandemic.

**So what**
A page that reports a pandemic effect on every measure has not measured anything. These two are the
evidence that the eleven movements elsewhere on the page are discrimination rather than
credulity - and they are a substantive finding in their own right: whatever the pandemic did to
these systems, it did not change how long a patient stayed or how often they came back.

---

## The archive's declared absences, tested

### D1 - "rates carry no urban or rural gradient" - CONFIRMED, with a positive control

18 measures, one value per region (mean over all periods), country mean removed, `area_type`
permuted *within country* over 10,000 reps. **Nothing survives Bonferroni** (alpha 0.00278): the
smallest p is 0.0112 (`respiratory_illness_pct`, eta-squared 0.062 against a 0.017 chance null) and
the largest eta-squared of all is 0.062. The same test on the two columns the archive says
`area_type` *does* drive - `population_thousands` and `hospitals_count` - returns p < 0.001 for
both, so the test can see an effect that is really there.

**The version of this test that permutes across all 5,936 region-quarters instead reports 11 of 18
measures in violation.** The clustering is the entire difference, and that is the same error the
brief's question 9 invites. Full detail in `analysis/profile.md`.

### D2 - "no seasonal (winter) pattern by design" - SUPPORTED

Trend removed with a centred 4-quarter moving average on each country's 28-quarter series, tested
only on the quarters whose whole window lies inside a single phase (2018 Q3 - 2019 Q2 and
2023 Q3 - 2024 Q2), quarter-of-year permuted within country-era blocks. **Nothing is flagged in the
pre-pandemic window.** One measure survives correction overall, `mortality_per_1000` (p = 0.0015),
entirely in the post-pandemic window; its amplitude is 0.042 deaths per 1,000 against an MDE of
0.045, and the per-year factors locate it in **2023 Q4 alone**. A season repeats; this does not.

### D3 - the crude-rate caveat has no column behind it

Four measures are documented as crude all-age rates that run higher where populations are older,
and `diabetes_prevalence_pct` is documented as age-adjusted for exactly that reason. A search of
all 52 columns in the five tables returns **no age column of any kind**. The archive's own stated
explanation for cross-country differences in four of its measures cannot be tested inside it.

---

## Recommendations for the board

1. **Retire the shock dashboard; report the two series still moving.** Respiratory illness is back
   to 0.997× its pre-pandemic level and ICU occupancy to 72.0% in 2024 Q4, against 72.3% before.
   ED 4-hour performance is 8.89pp below its pre-pandemic level with 45.94% of the trough gap
   closed, and elective waits are above 2019 in 32 of 32 countries. Those two are the review.
2. **Treat the United Kingdom as a recovery problem and measure it with the three figures that
   identify it** - elective wait as a ratio to 2019 (1.9872, worst of 32), vacancy rate against the
   EU mean (×1.6559, and 0 of 10 EU members above it), and burnout change from the 2022 peak
   (−4.25pp against −8.83pp for 18 high-income peers). Its spending gap is a 13.65% constant that
   has not moved in seven years, so it is context, not a lever.
3. **Commission the flows, because the stocks explain nothing.** Six candidate predictors of
   recovery return nothing at n = 32 while six level associations survive correction in the same
   design, so the gap is in the variable list, not the sample: referrals and removals (to split a
   wait into demand and capacity), theatre and day-case throughput, workforce joiners and leavers
   rather than a vacancy stock, and one region attribute with explanatory content - the only one
   supplied, `area_type`, is confirmed irrelevant across all 18 measures while region differences
   are large and persistent (split-half r +0.65 to +0.996).

---

*Synthetic data, DataDNA November 2026 challenge. Every country named above is the scenario's
country, not the real one.*
