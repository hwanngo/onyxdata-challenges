# Design direction - 2026/12 Wealdmere Group

Written before the UI. `ui-ux-pro-max` was queried first (design system, chart, typography). Its
"Data-Dense Dashboard" structure and its accessibility rules are used; its palette (navy, blue, amber
on slate) and Fira pairing are not, because they are what any HR dashboard would get.

## Subject and concept: the payslip

The month is about pay, hours and what is left once both are dealt with. UK payslips are printed on pale
lilac carbonless stock with aubergine ink, so that is the page. Nothing else in the programme is lilac.

| Token | Light | Job |
|---|---|---|
| `--bg` / `--bg-raised` | `#ECE7F1` / `#FBFAFD` | payslip stock / panel |
| `--ink` / `--ink-muted` | `#23152E` / `#5C4D67` | text, comparison line |
| `--career` | `#C03A0B` | the one accent: career, and nothing but the thesis |
| `--pay` | `#0E5A6B` | leaving over pay |
| `--hours` | `#2F7F8E` | leaving over hours; same family as pay, because the Reset aimed at both |
| `--rest` | `#7A6E85` | every other reason |

No red/green: no month-on-month "good/bad" judgement is encoded in colour. Measured ratios are in
`exports/qa/contrast.txt`, not typed here.

**Type:** Familjen Grotesk (display), Figtree (body and tabular figures). Unused before.

## Signature: the missing layers

Quarterly columns of store leavers per 100 colleagues, stacked by reason. Career sits on the baseline, where
change is easiest to judge, and pay and hours sit on top, so when they go the column visibly loses its top.
A dashed outline keeps the pre-Reset height in place, so the absence is drawn. The comparison sites run
across as a line. One picture carries timing, size, control and cause-of-leaving.

Checked against the data before drawing: career is 5.8 per 100 before and 7.4 after, so the base layer is
level-to-rising and never falls with the others.

## Poster budget (2560 x 1440)

| Row | px | Across |
|---|---|---|
| Masthead + five KPIs | 200 | 2 |
| Signature, reasons, pay step | 560 | 3 |
| Stores, hiring, age, absence, pay gap | 410 | 5 |
| Decisions + footer | rest | 5 |

Survey and time-to-fill charts are live-route only; the budget does not grow for them.

## Critique against a generic baseline

- First idea was a two-line before/after chart. Every published entry has it. Replaced by the stack.
- First idea for stores was a ranked "winners and losers" bar. Killed: the change ranking is mostly noise
  (insight I5), so the chart shows level, not change.
- Site-type colours were dropped. Colour now means reason for leaving, everywhere, and nothing else.
