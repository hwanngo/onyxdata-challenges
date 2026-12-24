# Retro - 2026/12 Wealdmere Group People Analytics

**Shipped:** G1 to G8 in one run, after the deadline, as practice work.
**Thesis:** the Reset cut leaving over pay and hours. It didn't touch career.

## The lesson of the month

> **Split the comparison group before recommending anything about it.**

The first draft advised against taking the Reset beyond stores, because pay and hours cause only 6.3 leavers per 100
"outside stores". That average joins the contact centre at 9.9 to distribution at 4.8. Writing the ledger query by site
type showed it, and the contact centre also rates its rotas lower than stores did before the Reset. The first
recommendation changed from "don't copy it" to "trial it in the contact centre".

## What the checks caught

- **A shortcut that was nearly true.** The browser stored one shift per colleague. The row-by-row rebuild test failed:
  seven people had changed shift. No headline was affected; the shift filter would have been wrong.
- **A doubled unit.** The kit's `wilson` returns percentages. Multiplying by 100 again drew every interval off the
  canvas. Metric checks passed, since the metrics were right. Only looking at the poster found it.
- **Colour as the only cue.** In greyscale, "hours" and "every other reason" were the same grey while the footer promised
  otherwise. The layers now carry their names.
- **A group compared with itself.** Filtering to distribution compared it with a group containing distribution. That
  figure now reads n/a.

## Would do differently

- Read filtered views before writing notes. Several said "all sites" while a filter was on.
- Pick the two darkest tones for greyscale separation at design time, not at QA.

## Weakest points

- Column totals sit above the comparison marker in three quarters, so a quick reader could attach the number to the line.
- Two store dots can overlap in the region strip.
