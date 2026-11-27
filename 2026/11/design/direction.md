# Design direction - 2026/11 Health System Performance

**Thesis on the poster:** *Everyone was hit. The gap opened afterwards.*

`ui-ux-pro-max` was invoked for this gate (`--design-system --variance 6 --density 8`, then
targeted domain searches). Its verdicts are recorded below, including the parts rejected and why -
most of its design-system output was a landing-page pattern for the wrong product type.

## What `ui-ux-pro-max` returned, and what survived

| Returned | Verdict | Reason |
|---|---|---|
| Pattern: **Enterprise Gateway** (hero video, mega menu, "Contact Sales" CTA, client logos) | **Rejected** | A B2B landing-page pattern. This is a single 16:9 poster and one interactive route; there is no funnel, no CTA and no nav |
| Style: **Data-Dense Dashboard** - minimal padding, grid layout, maximum data visibility, light and dark supported, `requires: contrast-text-4.5, keyboard, visible-focus, reduced-motion` | **Accepted** | Correct product type, and its accessibility requirements are this programme's standing bar |
| Colours: `#1E40AF` navy primary, `#3B82F6` secondary, `#D97706` amber accent, `#F8FAFC` background - "blue data + amber highlights" | **Rejected** | This is the generic analytics palette. It is what any dashboard gets, it carries no relationship to the subject, and amber-on-blue has no meaning in a page about departure from a baseline |
| Type: **Fira Code** display + **Fira Sans** body | **Rejected** | A monospace display is 2025/09's move (a boolean rule set as the headline), and it says "code" where this page says "policy briefing". Fira Sans is also close to 2026/09's Public Sans |
| Density 8/10 → 8-32px spacing scale | **Accepted** | 10 objects on a 2560x1440 canvas needs the dense scale |
| Effects: hover tooltips, row highlighting, smooth filter animation, loading spinners | **Partly accepted** | Tooltips and row highlighting yes. No spinners - the whole payload is 496 KiB of static JSON and renders in one frame; a spinner would be a lie about the load |
| Anti-patterns to avoid: ornate design, no filtering | **Accepted** | Cross-filtering is the heaviest-scored judge criterion anyway |

## Critique against a generic baseline

The G5 rule is to name anything that is what I would produce for *any* dashboard, and change it.
Three things failed that test on the first pass:

1. **A categorical palette for the 32 countries.** My first sketch gave each WHO region a hue. But
   the 32 countries are not six categories - they are 32 instances of one quantity, and the finding
   is about *how far each one is from its own baseline*. A categorical palette would encode a
   grouping that the analysis shows does not matter (WHO region explains 0.09 of the elective-wait
   variance). **Changed to:** one neutral for the field, two named highlights for the two groups
   the finding is about, and nothing else.
2. **"The fan opens over time."** My first version of the signature claimed the spread of the 32
   trajectories widens through the period. **Measured before drawing it, and it is false.** The
   cross-country standard deviation of the index runs 0.035 pre-pandemic, peaks at **0.427** in
   2021 Q1, and falls to **0.189** by 2024 Q4. The band is widest at the shock, not at the end. The
   true claim is that it never closes: 0.189 against 0.035 is **5.4x wider than it started**, and it
   has moved off the baseline. (LEARNINGS 2026/04: a design document's claim about what a chart will
   show is a prediction and needs a number before the chart is built.)
3. **A KPI strip of five big numbers.** Generic, and worse, it would have led with the shock -
   which is the one part of this story that needs no dashboard. **Changed to:** the strip carries
   the *four* figures the thesis turns on, and the shock figure is present only as the baseline the
   others are measured against.

## Colour

Six tokens, each with one job. Measured with `tools/audit_contrast.py` before being written here -
not estimated (LEARNINGS 2026/07). The tool was **fixed this month** so that it can see a light
palette at all; see "Tooling" below.

| Token | Light | on `--bg` | Dark | on `--bg` | Job |
|---|---|---|---|---|---|
| `--bg` | `#E6E9EF` | - | `#0D1216` | - | Cool slate paper. Not the cream of 2026/08-10, not the neutral grey of 2026/07 |
| `--bg-raised` | `#F7F8FB` | - | `#161D23` | - | Panel surface |
| `--bg-sunken` | `#D6DCE5` | - | `#080B0E` | - | The evidence strip, which sits *below* the page |
| `--ink` | `#11161C` | **14.94:1** | `#E6ECF2` | **15.82:1** | Text |
| `--ink-muted` | `#4B545E` | **6.33:1** | `#9FACB8` | **8.13:1** | Captions, axis labels |
| `--field` | `#747F8A` | **3.36:1** | `#68747F` | **3.94:1** | The 26 countries that are neither highlighted group. 1px, 45% opacity |
| `--returned` | `#0A6476` | **5.57:1** | `#6FDCEC` | **11.77:1** | The five systems back at their 2019 baseline. Deep cyan |
| `--adrift` | `#7E1B33` | **8.25:1** | `#F0919F` | **8.30:1** | The United Kingdom, furthest from its baseline. Crimson |
| `--band` | `#BFCAD6` | surface | `#26313A` | surface | The interquartile band of the 32 indices. `--ink` on it: 10.94:1 / 11.15:1 |
| `--shock` | `#DADFE8` | surface | `#1A2228` | surface | Acute-phase column shading. `--ink` on it: 13.59:1 / 13.54:1 |

**Semantics.** Cyan means *at the baseline*, crimson means *away from it*. That is direction, not
good/bad, so red and green are not used anywhere on the page - which also keeps the judge rubric's
"instinctive colour semantics" line clean, because nothing on this page is a value judgement about a
country. The one place a sign matters (burnout change, where every country improved) uses position
on a zero line, not hue.

**Meaning is never in colour alone.** Every highlighted series carries three redundant encodings:
stroke weight (1px field / 2px returned / 3px United Kingdom), a terminal marker shape (none /
square / triangle) and a direct label at the right-hand end. Greyscale separation was measured as
well as contrast - the three series land at relative-luminance greys 125 / 91 / 68 in light and
114 / 203 / 171 in dark, so they remain three distinct weights with no hue at all. Verified against
greyscale and all three CVD simulations at G7.

## Type

A pairing used by no previous month in the programme (prior displays: Newsreader, Spectral, Bitter,
Saira Semi Condensed, Barlow Condensed, Bricolage Grotesque).

| Role | Face | Why |
|---|---|---|
| Display | **Archivo** 600/700, slight negative tracking | An institutional grotesque with a wide, flat-sided character - it reads as a policy document rather than a product. Holds up at 96px on the poster and at 20px in a panel heading |
| Body | **Inter Tight** 400/500/600 | Compact at 15-17px, which a ten-object poster needs. Unused in any prior month; tighter than 2026/10's Instrument Sans |
| Figures | **Spline Sans Mono** 400/500, tabular | Every number on this page is comparable to another number, so figures are monospaced and column-aligned throughout. Not used before (prior: DM Mono, IBM Plex Mono, Space Mono, Azeret Mono, JetBrains Mono) |

One type scale, declared in tokens: 96 / 44 / 28 / 20 / 17 / 15 / 13px, with 13px used only for
axis ticks and the footer. Nothing below 13px anywhere, including the poster.

## Layout concept: the line everyone left

The organising element is a **single horizontal rule at index 1.00** - each country's own 2019
elective wait - drawn edge to edge across the signature panel, with the masthead sitting directly on
top of it and the thesis sentence breaking across it. Every other panel is positioned relative to
that rule: the panels above it are about the shock that moved everyone off it, the panels below are
about who got back.

That is the identity. It is not a palette trick or a texture; it is the one geometric fact the
analysis found, used as the page's spine.

## Signature element - *The Band*

**Family: indexed-trajectory band with a dispersion strip.** Unused in this programme (previous
signatures: scatter x2, dot-plot span, paired small multiples, matrix, distribution overlay,
rank-slope, unit/isotype, fit comparison, flat-line histogram, allocation lattice, stacked-P&L
units). It is the only family whose native subject is *how far apart a set of trajectories is, and
when*.

Construction:

- **x:** 28 quarters, 2018 Q1 to 2024 Q4. The Acute Pandemic columns carry `--shock` shading, named
  in place, because the phase labels are the archive's scenario labels and `Recovery` is a *period*
  rather than an outcome.
- **y:** each country's elective wait divided by **its own 2019 annual mean**. Linear, 0.9 to 3.3
  (observed range 0.896 to 3.247). The 1.00 rule is the heaviest line in the chart after the data.
- **26 neutral trajectories** at 1px, 45% opacity. They are data, so they clear 3:1; they are not
  individually identifiable and the chart does not pretend they are.
- **5 cyan trajectories** at 2px with square terminal markers and direct labels - Sweden, Norway,
  Denmark, Finland, Germany, which are exactly the five the brief singles out.
- **1 crimson trajectory** at 3px with a triangle terminal marker and a direct label - the United
  Kingdom, which ends at 1.93 against a 1.26 median.
- **The interquartile band** of all 32 indices as a filled region behind the lines, so "the middle
  half of the field" is a drawn object rather than an impression.
- **A dispersion strip** beneath, same x-axis, 72px tall: the standard deviation of the 32 indices
  by quarter, with a reference line at its 2018-2019 level (0.035) and one label: *5.4x wider than
  before the shock, and it has not closed*. This is what turns the picture into a measurement.

**Honesty constraints that are part of the design:**

- All 32 trajectories are drawn, unmodelled. No fit, no smoothing, no sampling.
- The y-axis is linear and includes 1.00, so a doubling looks like a doubling.
- The index denominator is each country's **own** 2019 annual mean, stated on the axis, because the
  claim is about departure from a baseline rather than about levels. Levels differ four-fold and
  that comparison belongs to a different panel.
- The chart's own caption is computed from the rows it draws, not written - including the count of
  countries above 1.00 at the final quarter, which is **30 of 32** on the single-quarter cut and
  **32 of 32** on the 2024 annual-mean cut. Both numbers are true, they answer different questions,
  and the panel says which one it is showing. (The 2026-07 audit's lesson: every CRITICAL was a
  scope word on a correct number.)

## Panel inventory - ten objects, each justified

| # | Object | Answers | Why it earns the space |
|---:|---|---|---|
| 0 | Masthead: title, thesis sentence, 4-figure strip | - | The four figures the thesis turns on: 32/32 countries hit, 0/32 recovered, UK 1.99x its own 2019 wait, 39/40 documented claims hold |
| 1 | **The Band** (signature) | A2, Q4, Q5, Q6, I1, I3 | The thesis in one picture |
| 2 | The dispersion strip | I1, I3 | Turns the band into a number |
| 3 | Acute care after the acute phase | A1, Q2, I2 | The most counter-intuitive finding on the page. Four phase levels and 28 quarters of ED 4-hour performance, with the 2022 Q3 trough marked |
| 4 | The crossover | Q6, I4 | UK against the EU mean, 2018-2024, with the count of EU members worse than the UK printed per year: 9 in 2021, 1 in 2024 |
| 5 | The UK on three measures | Q7, Q10, Q11, I4 | Vacancy rate (x1.66, 0 of 10 EU above), burnout change from the 2022 peak (-4.25 vs -8.83pp), spend gap (-13.65%, flat for 7 years) |
| 6 | Nothing explains it | I5 | Six recovery correlations and six level correlations as one dot plot with intervals and the MDE line. The null and its control in one object |
| 7 | What moved, and what did not | S5 | Eleven measures that responded and two that did not, as a ranked strip. The page's internal control |
| 8 | Recorded, not true | S3, Q13, Q14 | Cancer incidence rising in 19 rich countries and falling in 4 poor ones, with "no age column in this archive" as the caption |
| 9 | Evidence strip | D1, D2, D3, contract | 40 documented claims with 39 holding, the two declared absences with their permutation p and MDE, and the three recommendations |

## Poster budget - 2560x1440, measured before any component is written

LEARNINGS 2026/07: count how many panels go **across**, not just how many rows go down; a 16:9
canvas has horizontal budget in abundance and vertical budget it cannot spare.

| Row | Height | Contents |
|---|---:|---|
| padding top | 36 | |
| Masthead | 138 | title + thesis + 4 figures across |
| gap | 18 | |
| **The Band** | 380 | full width, explicit aspect ratio 2464x380 |
| Dispersion strip | 72 | full width, shares the Band's x-scale |
| gap | 18 | |
| Row 3 - **three across** | 396 | ③ acute care · ④ the crossover · ⑤ the UK on three measures |
| gap | 18 | |
| Row 4 - **four across** | 288 | ⑥ nothing explains it · ⑦ what moved · ⑧ recorded not true · ⑨ evidence |
| footer | 44 | synthetic-data note · accessibility note · method note |
| padding bottom | 32 | |
| **total** | **1440** | |

Every chart on the poster route gets an **explicit aspect ratio matched to its row**, written at the
moment the component is written, not after `measure.mjs` complains. `width:100%; height:auto` on an
SVG inside a fixed grid cell has cost this programme four gates (2026/04, 2026/05 twice, 2026/06).

## Interaction (the 14-point judge criterion)

| Requirement | How |
|---|---|
| Cross-filter from every visual | Click a country anywhere - a trajectory, a dot, a table row - and every panel narrows to it. Click a phase column to narrow the period. Click a peer group in ⑤ to compare sets |
| Visible filter state, one-click clear | Chip bar under the masthead, with the count of countries in scope and a Clear all button |
| Multi-layer drill | Country -> its 212-region spread on the measure in view -> that region's quarterly series, with a breadcrumb and a back affordance. The drill is where the region-identity finding lives: regional variation is large, persistent, and unexplained by any supplied attribute |
| Response time | Every panel reads a derived signal over a 896-row array; interaction-to-paint budget 200ms, expected < 5ms |
| Tour | Five steps, opening on the Band and ending on the evidence strip, dismissible with Esc and re-openable from a `?` button. Focus-trapped and axe-audited with the dialog open, in both themes |
| Degenerate states | One country selected collapses the band to one line and the dispersion strip to nothing - the strip then states that a spread needs more than one country rather than drawing an empty axis. Where a filter genuinely cannot narrow a panel (the region drill under a phase filter, since the workforce survey is annual), the panel says so in place rather than rendering nothing (LEARNINGS 2026/07) |

## Accessibility plan

- Every chart is a `<figure>` with a visually-hidden `<table>` carrying the same numbers, wrapped in
  a div (a bare `.sr-only` table forces page width *and* height - 2025/05 and 2026/02 both lost time
  to it).
- Arrow-key traversal along a trajectory, Enter to drill, Esc to clear. Every mark is a focusable
  DOM node with an accessible name.
- `aria-live` announcement on filter change, naming the new scope and the count.
- `prefers-reduced-motion` respected; no transition exceeds 180ms anyway.
- Text to 200% without loss of function; no horizontal overflow at 375 / 768 / 1440.
- Contrast measured, not estimated - the table above is `tools/audit_contrast.py` output.
- One-line accessibility note in the poster footer, because the reviewer can only score what it
  sees.

## Tooling fixed this month

`tools/audit_contrast.py` named every top-level rule beginning `:root` "base", so `:root` and
`:root[data-theme="dark"]` merged and the dark block overwrote the light one. The tool printed a
per-palette heading implying it had checked both and had measured **one**. HANDOFF recorded this
after 2026/10 shipped a light `--revenue` at 2.5:1 that the tool passed. The selector is now the
palette's identity. Re-run across all sixteen shipped months: each now reports 2-4 palettes instead
of 1-3, and all sixteen still pass - so the fix does not break the months it was not aimed at
(LEARNINGS 2026-07: three cross-cutting fixes have broken months they were not aimed at).
