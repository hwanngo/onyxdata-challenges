# Retro - 2026/11 Health System Performance

**Shipped:** G1-G8 in one session, at the human's request to run autonomously after G1.
**Thesis:** everyone was hit, and hit almost identically. The gap opened afterwards - and nothing
in this archive says why.

## The lesson of the month

> **Getting a null test wrong produces a confident violation, not a null.**

Both of the archive's declared absences were tested wrongly before they were tested properly, and
**every wrong version reported a violation**:

| Test | Wrong version | What it said |
|---|---|---|
| "no urban or rural gradient in any rate" | `area_type` permuted across all 5,936 region-quarters | 11 of 18 measures in violation, at eta-squared below 0.024 |
| "no seasonal pattern by design" | within-country-year demeaning | 8 of 13 "seasonal" |
| | centred 4-quarter MA over all 28 quarters | 5 of 13 - and they were exactly the five pandemic-responsive measures |
| | no detrend, on a "flat" 2018-2019 window | the 5 slow structural measures, at eta-squared up to 0.40 |

The correct answers are: nothing survives correction on either, with a positive control proving
each test can see an effect that is really there. The differences were, in order: the clustering
(`area_type` is a property of the region, so the test has n = 212, not 5,936), the pandemic step
leaking through a five-quarter moving-average window, and a smooth ramp across four quarters being
a perfect quarter-of-year pattern.

A wrong test of a null does not fail quietly. It fails *loudly and in the interesting direction* -
"the documentation is wrong" is a better story than "the documentation is right" - which is exactly
the direction an analyst wants to believe. Three of the four wrong versions would have made a
better-sounding page than the true answer.

**The guard that worked:** a positive control on the same test. `area_type` is documented to drive
region population and hospital counts, and the same permutation at the same grain returns p < 0.001
for both. A test that cannot find the effect the source says is there has not earned the right to
report the absence the source says is there.

## Kept

- **Test what the source declines to promise, and test what it promises** (2026/02 and 2026/05,
  used together for the first time). This archive promises a great deal - 40 falsifiable statements
  across three documents - and 39 hold exactly. Establishing that converted the month from an audit
  into an analysis within the first hour. The one failure (`hospitals_count` comparable within a
  country and not across them) is narrow, real, and would have produced a nonsense ranking.
- **A unique id is not a grain; a clustered sample's n is the cluster count** (2026/06). Every key
  here is unique and every grain is complete, so the usual check passes - and nine of eighteen
  measures still carry a country ICC above 0.966, giving design effects up to 183. The brief's own
  guiding question 9 asks for a correlation "across all region-years", which is the trap stated as
  a task.
- **A null is a measurement when you can say how wide it is** (2026/06, sharpened by the 2026-07
  audit). Every null on the page carries its MDE, and the recovery null carries a positive control
  at the same n: six level associations survive Bonferroni correction in the same design that finds
  nothing among six recovery predictors. The contrast, not the absence, is the evidence.
- **Read the poster as an image, and read the CVD renders too.** The greyscale simulation caught a
  layout bug the colour poster hid - a live-route `grid-column: 1 / -1` inside a `min-width: 1100px`
  media query, which the 2560px poster also matches, so the evidence panel painted over its
  neighbours. Nothing else would have caught it: `measure.mjs` said FITS, axe was clean, every
  metric reconciled.
- **Run the interaction matrix at the end of G6** (2025/11). It found the month's worst defect
  immediately.

## Changed

- **A design document's claim about what a chart will show is a prediction, and this one was
  false** (2026/04, applied before drawing anything). The signature was going to show a fan that
  widens over time. Measured first: the cross-country SD of the index is 0.035 pre-pandemic, peaks
  at **0.427** in 2021 Q1, and falls to 0.189 by 2024 Q4. Widest at the shock, not at the end. The
  true claim - 5.4x wider than it started and never closing - is better, and I would have drawn the
  wrong chart.
- **Opacity is invisible to the contrast auditor.** The 26 field trajectories were drawn at 0.45
  alpha, which looks right and blends to **1.62:1** against the page where a data mark needs 3:1.
  `audit_contrast.py` measures the token, not the rendered pixel, so this would have shipped as a
  measured pass over an unmeasured failure. Every data mark on the page is now drawn at full token
  contrast, and separation comes from stroke weight, a casing stroke and a direct label. **New
  standing rule: alpha on a data mark is a contrast change the tooling cannot see.**
- **A month must supply every token the kit consumes.** This month defined no `--accent`, so
  dna-kit's components fell back to the kit's generic blue default and the recommendation links
  failed axe colour-contrast on a pale slate page. The kit's defaults exist so a component never
  renders unstyled; they are not a palette.

## Trap

- **`fill: none` is not a hit target - and neither is a 1px stroke in a 32-line bundle.** The band
  is the page's primary cross-filter emitter and clicking a named country was effectively
  impossible: a neighbour won the point almost everywhere. Both QA harnesses found it
  independently (`interact.mjs` timed out, `perf.mjs` reported NOT MEASURED) and neither inspection
  nor a screenshot would have. Every trajectory now carries a 12px transparent hit stroke and every
  interactive row a full-width transparent hit rect. **`fill="transparent"` is a hit target;
  `fill="none"` is not.**
- **The same number under two different cuts, inside one panel.** The ED panel drew *pooled* phase
  levels (81.09) under a heading reading "mean of country means" (79.58), because `phases.json` was
  built from the region-quarter fact while the sparkline beside it came from the country mart. The
  figure was right and the quantifier was wrong - the 2026-07 audit's lesson, committed by someone
  who had just read it.
- **A chained string replace turned "Acute Pandemic" into "Acute Acute."**
  `.replace("-Pandemic", "").replace("Pandemic", "Acute")` on a label that does not contain
  `-Pandemic`. A lookup table cannot do that.
- **Malloy reserved words, running total:** `rows`, `second`, `month`, `date`, `yes`, `days`,
  `share`, `rule`, **`quarters`**.
- **Pinned literals in a test are numbers too.** Four literals I typed into `test_metrics.py` and
  `interact.mjs` were invented rather than computed, and all four were wrong. The tests caught
  them, which is what they are for - but "no invented numbers" applies to the assertions as much as
  to the page.
- **`spreadLabelsBalanced` takes two arguments, not four**, and clamping its output to the plot
  area squashes a cluster back into one pile. The band's five returned endpoints sit within 20px of
  each other; the labels live in the gutter, so the clamp belongs to the SVG, not the plot.

## Tooling

**Fixed: `tools/audit_contrast.py` never audited a light palette.** It named every top-level rule
beginning `:root` "base", so `:root` and `:root[data-theme="dark"]` merged and the dark block
overwrote the light one - while printing a per-palette heading implying it had checked both. HANDOFF
recorded this after 2026/10 shipped a light token at 2.5:1 that the tool passed. The selector is now
the palette's identity. Re-run across all sixteen shipped months: each reports more palettes than
before and all sixteen still pass, so the fix does not break the months it was not aimed at. This is
the second time this tool has failed by passing on a theme it could not see.

**Not fixed, deliberately: `tools/qa/perf.mjs` gives up after 16 click candidates.** A page that
opens with a dense overlapping chart has its first 32 candidates obscured, so the tool reports NOT
MEASURED on a page whose cross-filter works in 1ms. Raising the cap to 48 does fix it - and makes
the *failure* path take five minutes, because each attempt carries a 1.2s click timeout and a 2.5s
metric-change timeout. A tool that takes five minutes to say it measured nothing is worse than one
that says it in thirty seconds. The month supplies `QA_CLICK_SEL` instead, which the tool already
prints on success, and the trade-off is written into the tool at the point of the decision.

## Promoted to dna-kit

None. `tools/audit_contrast.py` is a shared-tool fix rather than a kit promotion, and nothing in
this month's app was hand-rolled twice. The two candidates for next month:

1. **A hit-target helper.** Three charts this month needed a transparent hit stroke or rect, and the
   rule behind them (`fill="transparent"` is a target, `fill="none"` is not) is already recorded in
   `tokens.css` as pointer-events discipline. A `<HitArea>` for a path and a row would make the
   discipline the default rather than something to remember.
2. **A declared-constants block.** `RECOVERED_WITHIN`, `CONF_PCT`, `POWER_PCT`, `P_FLOOR`,
   `PER_100K` are this month's names for things every month declares, and nine of the ten prose-lint
   hits were cleared by interpolating one of them. The kit should own the ones that are not
   month-specific.

## Verification

42/42 rendered metrics reconcile on the live route and 42/42 on the poster, at 1e-6, against DuckDB
over the curated Parquet. 29 model tests, 23 integrity tests, 27 vitest data-layer tests, 29/29
Malloy views, 41/41 interaction assertions. axe 0 violations on four surfaces **and** with the tour
dialog open in both themes, focus-trapped and Esc-closing. All contrast pairs AA across three
palettes. Poster FITS at 0px slack with nothing clipping. No horizontal overflow at 375 / 768 /
1024 / 1440. Cold load 1.7-2.2s against a 3s budget; interaction-to-paint max 1ms against 200ms.
Protanopia, deuteranopia, tritanopia and greyscale rendered and read.

Self-score 30/34.
