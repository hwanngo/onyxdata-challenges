# Submission - 2026/11 Health System Performance Analytics

**Status:** this is post-deadline portfolio and practice work. The challenge closed on
24 November 2026. It was completed on 27 November and will not be presented as a live
competition entry.

**Dataset:** the **corrected reissue** (`...-Health-System-Performance-1.zip`), which is the only
version now served - the withdrawn file 404s. The archive and the page both say to build on the
corrected file only.

## LinkedIn post

```text
Everyone was hit. The gap opened afterwards.

32 health systems, 2018-2024. The shock was almost unanimous: ICU occupancy rose in 32 of 32
countries (+10.15pp on the mean of country means), recorded respiratory illness rose 21.0%, and
elective waits in 2021 ran 1.88x their 2019 level in every single country.

Then three things that are not in the brief's own summary.

1. The deepest fall in acute care came AFTER the acute phase. Emergency-department 4-hour
performance lost 3.8 points during the pandemic and 16.3 during the phase the archive labels
Recovery, bottoming in 2022 Q3. At the last observed quarter it is still 9.1 points down, with
45.6% of the trough gap closed. "Recovery" names a period, not an outcome.

2. Nobody cleared the backlog, and the ranking that emerges is a recovery ranking, not a shock
ranking. Zero of 32 countries are back to their 2019 elective wait in 2024. Sweden, Germany,
Finland, Norway and Denmark are within 1-3% of it. The United Kingdom is at 1.99x - last of 32.

3. The UK's shock was MILDER than the EU's. In 2021, 9 of 10 EU members had longer waits than the
UK. By 2024, one does. On the workforce it is the outlier on a level, not a change: a 12.95%
vacancy rate against an EU mean of 7.82%, with 0 of 10 EU members above it, and burnout down only
4.25 points from the 2022 peak against 8.83 for 18 high-income peers. Its spending gap is a
constant: 13.65% below the EU mean, a ratio that moves by less than a percentage point across
seven years.

And the honest part: nothing in this archive explains who recovered. Six candidate predictors -
spend, beds, doctors, nurses, vacancy rate, burnout - return nothing across 32 countries, where
80% power needs |r| >= 0.478. The same design, same n, same method finds six level associations
that survive Bonferroni correction. The null is a property of the question, not of the sample.
The file carries stocks and no flows, so a wait cannot be split into demand and capacity.

Two things the archive declares absent, tested rather than inherited: there is no urban/rural
gradient in any of 18 measures (nothing survives correction at region grain, while the same test
confirms area type does drive region population and hospital counts), and there is no seasonality
(nothing flagged in the pre-pandemic window). Testing the first one at row level instead of region
level reports 11 of 18 measures "in violation" - the clustering is the entire difference, and it
is the same trap the brief's question 9 sets by asking for a correlation across 1,484 region-years.

Recommendations: report the two series still moving, not the shock; treat the UK as a recovery
problem and measure it with the three figures that identify it; and commission the flows -
referrals, removals, theatre throughput, joiners and leavers - because the stocks explain nothing.

Built with Python, Polars, SciPy, DuckDB, Parquet, Malloy, SolidJS, UnoCSS and Playwright. 40 of
the archive's own documented claims were transcribed as tests and 39 hold. Every figure on the
dashboard is recomputed from curated data by a second engine.

Synthetic data, DataDNA November 2026 challenge.

@OnyxData @SmartFramesUI @DataCareerJumpstart @packt #dataDNA
```

## Submission checklist

- [x] Follow Onyx Data on LinkedIn (Step 1)
- [x] Tag union: `@OnyxData`, `@SmartFramesUI`, `@DataCareerJumpstart` (Step 2) + `@packt` (FAQ)
- [x] Hashtag `#dataDNA`
- [x] A single image: `exports/dashboard.png`, 2560x1440 PNG
- [x] The mandatory footer, on the poster and the live route: *Synthetic data, DataDNA November
      2026 challenge.*
- [x] Country findings framed as the scenario's countries, never as real-world evidence
- [ ] Entry form - **not submitted**, the challenge closed on 24 November 2026

## Entry-form values

| Field | Value |
|---|---|
| Tool used | Other - Python, DuckDB, Malloy, SolidJS, hand-rolled SVG |
| Portfolio title | Everyone was hit. The gap opened afterwards. Health systems 2018-2024 |
| Submission screenshot | `exports/dashboard.png` (2560x1440 PNG, under 10 MB) |
| Power BI report | n/a - no Power BI in this stack |
| Rating of the dataset | 5 - the best-documented archive this programme has worked. 39 of 40 documented claims hold exactly, and the two declared absences are both real |
| What would you like to see next | More files like this one: a dictionary that states what a column is *not*, and a brief that says "measuring each pattern, and saying clearly when you find none, is the challenge" |

## Portfolio description

> An evidence-led board review of how 32 scenario health systems absorbed the pandemic and who
> recovered, built from the corrected November 2026 archive.
>
> The shock was almost unanimous - ICU occupancy rose in 32 of 32 countries and elective waits rose
> in 32 of 32 - so the report spends its space on what happened next. Three findings drive it. The
> deepest fall in emergency-department 4-hour performance came *after* the acute phase, bottoming
> in 2022 Q3 and still 9.1 points below its pre-pandemic level at the last observed quarter. No
> country is back to its 2019 elective wait; the five the brief singles out are within 1-3% of it
> and the United Kingdom is at 1.99x, last of 32. And the UK's shock was *milder* than the EU's -
> 9 of 10 EU members had longer waits than it in 2021, one does in 2024 - so it is a recovery
> problem, not a shock problem, with a 1.66x vacancy gap and a 13.65% spending gap that has not
> moved in seven years.
>
> The report is equally explicit about what the archive cannot show. Six candidate explanations for
> who recovered return nothing across 32 countries, while six level associations survive Bonferroni
> correction in the same design at the same sample size - so the null is a property of the question
> rather than of the data, and the page publishes the minimum detectable effect beside it. The
> archive's two declared absences (no urban/rural gradient, no seasonality) are tested rather than
> inherited, each with a positive control. Recorded cancer incidence rises in rich countries and
> falls in poor ones, and the dashboard says why that is a statement about detection: the column is
> documented as a crude, not age-standardised rate of *recorded* diagnoses, in an archive with no
> age column at all.
>
> Signature chart: **The Band** - 32 elective-wait trajectories, each indexed to its own 2019
> annual mean, with the interquartile band behind them and a dispersion strip beneath showing that
> the spread across countries is 5.4x what it was before the shock and has not closed.
>
> Cross-filtering from every visual, a multi-level drill with a breadcrumb, URL-encoded filter
> state, a five-step guided tour, and WCAG 2.1 AA in both light and dark themes with every chart
> exposed as a screen-reader table.
>
> Synthetic data, DataDNA November 2026 challenge. Every country named is the scenario's country,
> not the real one.

### Technical depth

The challenge page asks for "DAX usage". There is no DAX here, and the substitute is a real
semantic layer rather than a spreadsheet of measures:

- **A Malloy model** (`model/model.malloy`): 8 sources, 29 views, all 29 compiling and running
  against the curated Parquet. Period-over-period, share-of-parent, rank-within-group and the
  brief's own `CALCULATE`-style comparison measures (UK against the EU members, the UK against the
  other high-income countries) are declared as measures, not as per-panel filters.
- **A star schema** built by `model/build.py`: three conformed dimensions, two facts at their
  source grain, five marts and three evidence tables. Zero rows dropped, asserted.
- **The model forbids this archive's wrong answers.** Every measure is declared a mean, because
  every column is a rate, a share, a per-person figure or an index - the archive says so and so
  does the model. A pooled figure and a mean of country means are separately named and never
  aliased. A country ranking is only expressible on the 32-row country mart. `hospitals_count`
  carries no cross-country measure at all, because its implied beds-per-hospital divisor spans
  9.5x and is documented nowhere.
- **Provenance as a dimension.** `dim_measure` carries each measure's variance decomposition,
  intra-class correlation, design effect and effective sample size, so the page reads what a cut
  can support from the model rather than from a caption.
- **Three independent engines agree on every published number.** pandas/SciPy computes it from the
  raw CSVs, Polars builds the curated Parquet, DuckDB recomputes every rendered figure from that
  Parquet, and the browser aggregates the JSON payload in TypeScript. 40 rendered metrics reconcile
  on the live route and 40 on the poster, at 1e-6 relative tolerance.
- **The archive's own documentation is a test suite.** Its 40 falsifiable statements are
  transcribed in `analysis/integrity.py`; 39 hold exactly and the one failure is logged, excluded
  and stated on the page.

## Artifact inventory

| Path | What |
|---|---|
| `exports/dashboard.png` | The submission image, 2560x1440 |
| `exports/qa/` | Metric reconciliation, interaction matrix, axe, contrast, overflow, performance, poster fit |
| `exports/a11y/` | Colour-vision and greyscale simulations of the poster |
| `brief.md` | The scraped brief, the page's own judging criteria, submission mechanics, benchmark |
| `analysis/profile.md` | Profile, the 40-claim contract, both declared nulls, the variance structure |
| `analysis/integrity.py`, `integrity.json` | The audit, and its one reproducible output |
| `analysis/insights.md` | The ledger: claim, SQL, output, caveat, so-what |
| `assumptions.md` | Every judgement call, with the seven limitations |
| `model/` | `build.py`, `model.malloy`, `metric_checks.yml`, 29 pytest assertions |
| `design/direction.md`, `design/wireframe.md` | Palette and type with measured ratios; the poster budget |
| `app/` | The SolidJS report, live and poster routes, 27 vitest tests, 41 interaction assertions |

## One-paragraph version

Thirty-two health systems were hit almost identically by the pandemic - ICU occupancy rose in all
32, elective waits rose in all 32 - and then diverged. The deepest fall in emergency care came
after the acute phase, no country is back to its 2019 elective wait, and the United Kingdom, whose
shock was milder than the EU's, is last of 32 on recovery while carrying 1.66x the EU vacancy rate
and a 13.65% spending gap that has not moved in seven years. Nothing in the archive explains who
recovered: six candidate predictors return nothing at n = 32 where the design needs |r| >= 0.478,
while six level associations survive correction in the same design - so the gap is in the variable
list, not the sample size.
