# Brief - 2026/11

- **Title:** November 2026 DataDNA - Health System Performance Analytics
- **Challenge page:** https://datadna.onyxdata.co.uk/challenges/november-2026-datadna-health-system-performance-analytics-challenge/
- **Playground:** https://datadna.onyxdata.co.uk/playground/2026-11-november-2026-datadna-health-system-performance-analytics-challenge/
- **Dataset ZIP:** https://datadna.onyxdata.co.uk/wp-content/uploads/2026/11/DataDNA-Dataset-Challenge-2026-11-Health-System-Performance-1.zip
- **ZIP sha256:** `57bd37fcf162da62f75e7577fc746510ed2e0b112031f1f5ce12dff3191d50bd`
- **Era:** 2
- **Status:** challenge closed (deadline 24 November 2026); this is portfolio/practice work, not a live entry

## Which brief is the brief

Unlike 2026/10, the page and the archive **agree**. Both describe health system performance, both name
the same five analysis areas in the same order, and both carry the same synthetic-data notice. The
page is a faithful summary; the archive is the detailed spec.

- Page: five "What You Will Analyse" bullets, a five-dimension "How Entries Are Judged" block, the
  dataset overview, the deadline and the submission mechanics.
- Archive `CHALLENGE_BRIEF.md`: the same five analysis areas expanded, **14 guiding questions** in five
  groups, technical hints (including DAX), deliverables, and the pandemic-phase definitions.
- Archive `docs/DATA_DICTIONARY.md`: every column with unit and decimals, every relationship with its
  cardinality and whether it should be active, and the full membership of every country group.

**Decision:** the archive brief is the spec; the page's judging block is an additional scored rubric
and is traced separately. Nothing on the page is rejected this month.

### The reissue, which is the one fact to carry forward

The page and both archive documents state that this pack is a **corrected reissue** that replaces the
file first published in November 2026, and that participants should build on the new file only. The
withdrawn file's URL (the same name without WordPress's `-1` suffix) now returns 404, so the `-1`
suffix **is** the corrected archive, not an accidental duplicate upload.

The page also says this, verbatim:

> A participant who reported that no pattern could be found in the withdrawn November file is not
> penalised: that file has been replaced and the finding was correct.

So the publisher has confirmed that the first release contained no findable pattern, and that this
release does. That is useful and it is also a hazard: it means every pattern in this file was put
there deliberately, and the five analysis areas are a list of where. The work that distinguishes an
entry is therefore **not** finding the seeded patterns - the whole field will find them - but
measuring them at the right grain, and reporting the places where the file's own documentation
declares an absence or where the seeding stops.

## Scenario

From `CHALLENGE_BRIEF.md` (verbatim):

> You are a health system performance analyst in an international policy unit, reporting to its board.
> The board wants an evidence-led review of how health systems absorbed the pandemic shock, who
> recovered and who did not, and what the longer-running trends in workforce and disease burden mean
> for planning. Your report will be read by people who make funding and workforce decisions, so every
> finding needs a clear number behind it and a clear statement of how you measured it.

> How did health systems in 32 countries absorb the pandemic shock, and who recovered? The dataset
> follows fictional health system regions across 32 countries from 2018-01-01 to 2024-12-31, reported
> by calendar quarter, with an annual staff survey alongside. Countries carry real reference
> attributes (WHO region, World Bank income group, OECD and EU membership, population); every
> performance, workforce and spending figure is simulated for this scenario.

Difficulty, as stated: **Medium**.

### Mandatory chart footer

> Synthetic data, DataDNA November 2026 challenge.

Required by the page, the README and the brief. It is a scored item under *Visual communication*, and
it goes in the poster footer, not only in a methods note.

### The synthetic-data constraint, which is scored both ways

The page is explicit in both directions:

> Caveats that the data is synthetic or not real-world evidence are correct and are never penalised.
> Findings about named countries should be framed as the scenario; simulated figures presented as
> real-world evidence, or outside statistics presented as findings from this dataset, are not
> credited.

So every country-level statement must be framed as *the scenario's* United Kingdom, Sweden, Egypt, and
no real-world health-policy number may be imported to support a claim. This matters because the
subject is one where real figures are easy to recall and the archive deliberately centres its
simulated values on published ones.

## Stated objective

From the page's own challenge summary (verbatim):

> Your objective is to uncover the key drivers of healthcare system performance, identify countries
> and healthcare models with the strongest and weakest outcomes, evaluate the impact of COVID-19 and
> post-pandemic recovery, and understand how healthcare spending, workforce pressures, and disease
> trends influence patient outcomes. Your analysis should highlight where healthcare systems should
> prioritise investment, workforce planning, service improvements, and resource allocation to support
> evidence-based healthcare policy and better patient outcomes.

Note the gap between this paragraph and the archive brief. The page asks for "key **drivers**" and how
spending and workforce pressure "**influence** patient outcomes" - causal language. The archive brief
asks only for measured patterns and warns, twice, that not every pair of metrics is related. The
archive's framing is the defensible one, and the dashboard will say so in its methods note.

## Explicit requirements

Two lists, both scored, both traced in G7. Area and question numbering below is this repo's; it is
used verbatim in `analysis/insights.md` and the G7 requirements trace.

### Analysis areas (archive brief, 5)

- [ ] **A1 - The pandemic shock in acute care.** ICU occupancy before vs during Acute Pandemic, and
  how the change differs by country. ED 4-hour performance quarter by quarter, and when it fell
  furthest. Recorded respiratory illness through the phases, including whether and when it returned
  to its earlier level.
- [ ] **A2 - The elective backlog and who recovered.** Elective waits 2019 vs 2021, overall and
  country by country, and how many countries moved by a similar amount. Waits in Sweden, Norway,
  Denmark, Finland and Germany after 2021, quarter by quarter. United Kingdom waits against its own
  2019 level and against the EU member countries, year by year.
- [ ] **A3 - Health spending.** United Kingdom health spending per person vs the EU member countries,
  whole-period average and year by year.
- [ ] **A4 - The workforce under strain.** Burnout index year by year and its peak. Vacancy rate
  against burnout for every region and survey year, and the relationship described. United Kingdom
  vacancy rates vs the EU member countries. Burnout change after 2022 in the United Kingdom and in
  the other high-income countries.
- [ ] **A5 - Long-running disease trends.** Trend in recorded cardiovascular disease by WHO region.
  Trend in recorded diabetes by WHO region. Recorded cancer incidence in high-income vs low-income
  countries, and what "recorded" means in that sentence.

### Guiding questions (archive brief, 14)

Pandemic shock
- [ ] **Q1** How much higher was average ICU occupancy in Acute Pandemic than Pre-Pandemic, and which
  countries saw the largest and smallest change?
- [ ] **Q2** In which phase did ED 4-hour performance fall furthest from its Pre-Pandemic level, and by
  how much?
- [ ] **Q3** How large was the rise in recorded respiratory illness during Acute Pandemic, and how
  close to its Pre-Pandemic level was it by Post-Pandemic?

Elective recovery
- [ ] **Q4** Ratio of average elective wait in 2021 to 2019 overall, and how many of the 32 countries
  saw a rise of a similar size?
- [ ] **Q5** How close to their 2019 level were waits in Sweden, Norway, Denmark, Finland and Germany
  by H2 2022?
- [ ] **Q6** How did United Kingdom waits in 2022, 2023 and 2024 compare with its own 2019 level, and
  how did the United Kingdom compare with the EU member countries in 2024?

Spending
- [ ] **Q7** How does average United Kingdom health spending per person compare with the EU member
  average across the whole period?

Workforce
- [ ] **Q8** Did burnout rise in every year up to its peak, which year was the peak, and what was the
  average in that year?
- [ ] **Q9** How strong is the relationship between burnout and vacancy rates across all region-years?
- [ ] **Q10** How much higher or lower are United Kingdom vacancy rates than the EU member countries'?
- [ ] **Q11** Where did the other high-income countries and the United Kingdom each stand on burnout in
  2024 compared with 2022?

Disease trends
- [ ] **Q12** By how many percentage points a year did recorded cardiovascular disease and recorded
  diabetes change in each WHO region?
- [ ] **Q13** How did recorded cancer incidence change each year in high-income and in low-income
  countries?
- [ ] **Q14** Why might recorded incidence move differently from true incidence?

Q14 is the only question in sixteen months of this programme that asks for an argument rather than a
number. It is answered from the file's own structure - what the dictionary says each rate is and is
not - not from outside knowledge, which the page says is not credited.

### Deliverables (archive brief)

- [ ] Executive summary: three to five key findings, each with its measured number, plus one headline
  recommendation for the board
- [ ] Detailed analysis covering all five areas, every chart carrying the synthetic-data footer
- [ ] **Method notes: the measure, filter and period behind each headline number**, including how any
  trend slope or EU comparison was calculated
- [ ] Actionable insights framed for the scenario, with caveats where cause cannot be shown

### The page's own judging criteria (5, new this month)

This is the first month whose challenge page publishes a bespoke rubric in addition to the four
standard AI dimensions. Build to it directly; it is more specific than `docs/RUBRIC.md`.

| Criterion | What it says | What satisfies it here |
|---|---|---|
| Analytical accuracy | "findings match the data and each headline number states the measure, filter and period behind it" | Every `data-metric` recomputed in DuckDB; a visible measure/filter/period caption per panel, computed from the rows drawn |
| Coverage and depth | "the analysis areas are explored with the right cuts, including country-level variation, not only overall averages" | Country-level cut on every area, not just the pooled mean; n shown |
| Modelling and method | "a sound star schema, averages rather than sums, correct comparisons between one country and a group, and trend slopes that are measured, not just drawn" | Malloy star model; **means only, never sums**; UK and EU as two explicit measures; every slope a fitted number with its interval |
| Visual communication | "clear, well-labelled charts carrying the synthetic data footer" | Footer on poster and live route; label audit at G6 |
| Insight and judgement | "recommendations framed for the scenario, honest about what the data cannot show, including saying so when a pattern is not there" | The declared-null panel; three numbered recommendations |

And the reviewer's stated weighting, verbatim:

> an entry is judged on whether it finds the patterns described in the dataset context, with the right
> direction, measured with a sound and stated method. The size of an estimate is judged by the method
> behind it; a reasonable method that gives a somewhat different number is not marked down, while a
> wrong direction or a pattern read from the wrong cut is. Entries need not cover every area: depth
> and correct measurement count for more than breadth. Reporting, with the cut used, that a
> relationship is not there is a valid finding.

Three consequences, all of which shape G3 and G5:

1. **Direction and cut are scored above magnitude.** A wrong cut is penalised where a different-but-
   reasonable number is not. So the deliverable is the cut, stated.
2. **Depth beats breadth, explicitly.** 14 questions do not have to become 14 panels. The panel budget
   can go to the four or five that carry a narrative arc, with the rest answered in a dense evidence
   table.
3. **A measured absence is a creditable finding, in writing, on the page.** Three of the last four
   months (2026/04, /06, /07) worried that an absence-heavy page reads as laziness. This month the
   publisher has pre-authorised it - provided the cut is stated.

## Source-integrity posture

Everything the three documents promise structurally is **true**, exactly, on the first pass. This is
the 2025/11 and 2026/05 configuration, and LEARNINGS says the flawlessness is the warning rather than
the reassurance: when a source promises a lot, check every promise, then go looking for what it
declines to promise.

Verified at G1 (full pass at G2):

| Promise | Result |
|---|---|
| Row counts 32 / 28 / 212 / 5,936 / 1,484 | all five exact |
| Primary keys unique | all five unique, contiguous 1..n |
| Six active foreign keys | 0 orphans on all six |
| "The country on every fact row always matches the country of its region" | 0 mismatches in 5,936 + 1,484 rows |
| Fact grains complete, not merely unique | 5,936 = 212x28 distinct region-quarters; 1,484 = 212x7 distinct region-years; zero gaps, zero duplicates |
| `fact_workforce.date_id` always Q4 of `survey_year` | 0 exceptions; survey years 2018-2024 |
| Regions per country 12 / 8 / 4 | 2 countries x 12 (United Kingdom, United States), 17 x 8, 13 x 4 = 212 |
| "`area_type` cycles Metropolitan, Urban, Mixed, Rural within each country, so every country has the same mix" | true for all 32; 53 regions of each type |
| Country group memberships as documented | WHO 14/7/5/4/1/1, income 19/5/4/4, model 12/8/6/5/1, EU 10, OECD 21, United Kingdom `is_eu_member = FALSE` |
| Phase boundaries | Pre 9 quarters, Acute 6, Recovery 5, Post 8; `is_acute_pandemic` TRUE on exactly those 6 |
| Nulls | zero, in all five tables |

So nothing here is broken, and that is the finding to work past rather than to report. The G1 probe
that matters is the **variance structure**, because it decides which cuts are legitimate:

| Hypothesis | G1 observation | Why it matters |
|---|---|---|
| **H1 - the file's effective sample size is 32, not 5,936.** Share of each metric's variance explained by country: `cancer_incidence` 0.991, `diabetes` 0.983, `beds` 0.982, `spend_per_capita` 0.981, `nurses` 0.979, `doctors` 0.977, `CVD` 0.974, `international_recruit` 0.972, `length_of_stay` 0.966 - with `mortality` next at 0.887 | Nine of eighteen measures are country constants with region noise around them. A "212 regions" or "5,936 rows" denominator on any of those is the 2026/06 design-effect error wearing a bigger file | Every country-level claim needs 32 as its n, and every statistical test needs the clustering carried. Q9 asks for a correlation "across all region-years" - which is exactly the invitation |
| **H2 - burnout and vacancy correlate in time, not across systems.** Pearson r: region-year (n=1,484) +0.580; country-year (n=224) +0.589; **country means (n=32) +0.164, p=0.369**; within-country demeaned +0.727 | The pooled r the brief asks for is real but answers the wrong question. A board reading "burnout predicts vacancies, r=0.58" would rank systems by burnout - and burnout does not identify which system has a vacancy problem | Strong thesis candidate. It satisfies Q9 as asked *and* states the cut that changes the answer |
| **H3 - burnout is a clock, not a geography.** Variance explained: `survey_year` 0.553 vs `country_id` 0.143. Vacancy is the reverse-ish: year 0.207, country 0.367 | Burnout is close to a single global time series; the "workforce under strain" area is a story about *when*, and only secondarily about *who* | Shapes A4 and the UK-vs-high-income comparison in Q11 |
| **H4 - a declared null to test, not assume.** The dictionary states `area_type` "sets the region's share of the country's population and hospitals only: rates such as beds, staff, waits and outcomes carry no urban or rural gradient." Area-type variance share is <=0.0019 for 17 of 18 measures - but `readmission_30d_pct` is **0.0197**, about 39x the 0.0005 a random 4-way label gives at this n | If it survives a permutation test it is a documented promise that fails, found by the only check that looks for it. If it does not, the declared null is confirmed with a number | Needs a permutation test at G2 before it is called either way (2025/05: re-test a counter-example at adequate n; 2026/02: test what the source declines to promise) |
| **H5 - a second declared null.** "The quarterly series have no seasonal (winter) pattern by design." Quarter-of-year variance share <=0.0012 for 16 of 18, but `excess_mortality` 0.0052 and `ed_4hr_pct` 0.0041 | Both are confounded: phases begin mid-year, so quarter-of-year is partly a phase proxy | 2026/05's rule applies exactly - fit the trend and phase first, then test quarter-of-year on the residuals |
| **H6 - the crude-rate caveat has no column behind it.** Four measures are documented as "crude all-age, not age-standardised, so countries with older populations show higher values". The file has `population_millions` and `population_thousands` and **no age structure at all** | The dictionary's stated explanation for cross-country differences in CVD, mortality, cancer and respiratory rates is not testable inside the file | This is the honest answer to Q14, derived from the file rather than from outside knowledge |
| **H7 - two WHO regions are one country each.** `Eastern Mediterranean Region` = Egypt, `South-East Asia Region` = India (the dictionary says so). Q12 asks for a per-WHO-region slope | Two of six "regional trends" are a single country's trend with 4 regions of noise | Report with n and say so, per 2026/10: pick the axis per question, and show n where a requested comparison cannot support a ranking |

Three further checks queued for G2, each a documented claim not yet tested: `hospitals_count`
"consistent with its population and the country's beds per 1,000"; `population_thousands` summing to
`population_millions` per country; and the declared decimal precision of all 18 measures.

Nothing is contradicted yet. Unlike 2026/10, this archive has so far earned trust - which per
LEARNINGS 2026/05 is what converts the month from an audit into an analysis.

## Submission mechanics

- Required tag union: `@OnyxData`, `@SmartFramesUI`, `@DataCareerJumpstart` (Step 2) + `@packt` (FAQ)
- `@onyxdata.co.uk` in the scraped list is a scraper artefact (email domain), not a tag
- Hashtag: `#dataDNA`
- One LinkedIn post with a **single** dashboard image
- Screenshot: PNG, JPG or WebP, maximum 10 MB - shown to the AI reviewer and the judges
- One entry only; resubmissions prohibited
- Optional Power BI `.pbix` up to 50 MB, or a report link
- Prize pool: 2 Packt eBooks and The Data Analytics Interview Software (worth $500)
- Mandatory chart footer: "Synthetic data, DataDNA November 2026 challenge."

## Timeline

| | Date |
|---|---|
| Challenge begins | 1 November 2026 |
| Submission deadline | 24 November 2026 |
| Review and winner selection | 25-30 November 2026 |
| Winners announced | 30 November 2026 |

Dataset reissued during the month; the withdrawn file is no longer served. Work started 27 November
2026, three days after the deadline - practice work, as 2026/10 was.

## Benchmark

`/portfolio/` lists a large field for this challenge - at least 30 published entries at G1, more than
any month this programme has benchmarked. **No AI scores are publicly visible** (every `data-score`
attribute reads 0, consistent with all sixteen prior months); the card counters are likes and views.
Benchmarking is therefore qualitative, against published titles and descriptions.

Titles read at G1, which is itself the finding:

| Entry | Author | Signal |
|---|---|---|
| "The acute shock passed; the elective backlog and burnout did not. Health systems 2018-2024" | Nayan Dholakia | The field's strongest published description, and the most-viewed entry benchmarked |
| "The ICU shock has passed. The emergency-care shock has not." | Miguel Angel Hernandez Aranda | Same arc, different pair of measures |
| "Recovery Isn't Uniform: Pandemic Shock, Elective Backlogs and Workforce Strain in 32 Health Systems" | VON RIO ANTE | Same arc, stated as non-uniformity |
| "The Recovery Gap: Health System Performance 2018-2024" | Esmeralda Osei | Same arc, named as a gap |
| "Health Systems Under Pressure: A Global Healthcare Performance Analysis (2018-2024)" | Aiken Faeldo | Generic framing |
| "Health Systems Board Review" (Tableau) | Hoang Dong Nghi Nguyen | Board framing, generic title |
| "Healthlytics: Global Health System Performance Dashboard" | LUCKY ANDRE BERMUDEZ | Product-name framing |
| "Global Health Systems Dashboard with Plotly Dash" | Eszter Kovacs | Non-Power-BI stack, as here |
| "Healthcare Systems Performance & Intelligence Dashboard" | Olatokunbo Awoyade | Generic framing |
| "Xiedar Global Health Performance Dashboard." | CHRISTIAN ROBLES | Generic framing |

**What the strongest entry did.** The most-viewed description is a model of the published rubric: "A
10-page board-level Power BI report on how 32 scenario health systems absorbed the pandemic... Every
headline number shows its measure, filter and period in a method appendix. Built as a Power BI Project
(TMDL + PBIR) with a star schema, averages not sums, separate UK and EU measures, measured trend
slopes, country tooltips, drill-through and a light/dark toggle. Synthetic data, DataDNA November 2026
challenge." That is the page's five criteria answered one by one, in order, with the footer attached -
plus a method appendix, which no entry in any month this programme has benchmarked has shipped. It
quotes its ICU movement (72.3% to 81.8%), a 2021 elective wait roughly 88% longer, and UK waits near
double their 2019 level. Treat those three as **the field's figures to reproduce independently**, not
as inputs: this month's numbers come from this month's build.

**What the field missed, and it is structural.** At least four of the ten best-described entries ship
the same thesis, and it is the brief's own sentence: the acute shock passed, the backlog and burnout
did not. That is not a discovery; it is the restatement the sanity check in PLAYBOOK G3 exists to
catch ("would a domain expert say obviously?"). The seeded patterns are findable by design and the
publisher has listed where they are. Nothing in any published description suggests the field looked at
the file's grain: 212 regions are exchangeable replicates of 32 countries, which makes every pooled
denominator wrong by a known factor, and the brief's Q9 asks for exactly that pooled correlation.

**Where this month beats the field.** (1) Insight: the right n on every comparison, and the two
declared nulls tested rather than inherited - the page credits a stated absence and the field has not
claimed one. (2) Technical: a method note that is generated from the model rather than written, so
every headline number's measure, filter and period is a property of the data; the strongest entry
wrote its appendix by hand. (3) Accessibility, as every month, which no description mentions beyond
one light/dark toggle. Match the strongest entry's method appendix and board framing; beat it on grain
and on evidence.

## Lessons applied from `.workbench/docs/LEARNINGS.md`

1. **A unique id is not a grain, and a clustered sample has the cluster count as its n** (2026/06,
   restated in 2026/10). Every key here is unique and every grain is complete, so the usual check
   passes - and 212 regions still carry no information independent of their 32 countries for nine of
   the eighteen measures (H1). The design effect for perfect clustering is the cluster size, so a
   country-level claim computed on 5,936 rows overstates its precision by about sqrt(m). The build
   will make a bare pooled rate inexpressible: every country comparison carries n = 32 and an
   interval. This is the single lesson that decides the month, because Q9 asks for the pooled
   correlation by name.
2. **Test what the source declines to promise, and treat a declared null as a claim to verify rather
   than inherit** (2026/02, 2026/05). Two sentences in the dictionary declare absences - no urban or
   rural gradient in any rate, and no seasonal pattern by design. One of them already has a candidate
   violation (`readmission_30d_pct`, H4) and the other has two confounded ones (H5). A declared null
   that holds, stated with its permutation p, is a creditable finding under this month's published
   rubric; a declared null that fails is the month's defect. Neither is available without the test.
3. **A null is a measurement when you can say how wide it is** (2026/06, sharpened by the 2026-07
   audit: a null read as equivalence needs its MDE and its interval published). Three of the last four
   months produced absence-heavy pages and worried about it; this month the publisher pre-authorises a
   stated absence, so the risk is no longer that the page reads as lazy but that an absence gets
   published without its interval. Every null on this page carries its MDE, its interval and its cut.
4. **Compute the caption from the rows the panel draws** (the 2026-07 audit's own lesson: checking
   numbers does not check quantifiers, and every CRITICAL was a scope word on a correct number). This
   month's rubric demands that each headline number state its measure, filter and period - which is a
   caption full of quantifiers. They will be generated from the model, not typed.
