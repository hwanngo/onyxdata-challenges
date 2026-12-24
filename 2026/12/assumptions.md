# Assumptions - 2026/12

## Data provenance

| | |
|---|---|
| Source URL | https://datadna.onyxdata.co.uk/wp-content/uploads/2026/11/DataDNA-2026-12-Wealdmere-People-Analytics.zip |
| Retrieved | 2026-12-24 |
| Onyx's file, or a substitute? | Onyx's own file, CC BY 4.0, synthetic |
| Expected / actual rows | All nine tables match the dictionary, including 94,223 headcount rows and 5,492 colleagues |
| sha256 | `49a18c3d81b4da03b6c31dd8385071ca6a6173554c4302bdd89f943afb3a8775` |

## Business semantics

| Term | How I defined it | Why | Alternative reading |
|---|---|---|---|
| Voluntary turnover | Leaving-month rows with a Voluntary leaver, over month-end headcount rows, x 1200 | Leaver and headcount share a site, shift and age; no leaver flag exists | Leavers over average headcount for the period; same direction |
| Before / after | 15 months to March 2025 / 15 months from July 2025 | The brief's own periods | Include April to June 2025 in "after" |
| Comparison sites | Distribution centres and contact centre | The brief names them; head office work is different | Include head office |
| Difference in changes | Store change minus comparison change | Removes a shift shared by all sites | Stores before and after alone |
| Interval | Stores resampled whole, comparison leavers redrawn as Poisson counts, 10,000 times | Store results cluster; three comparison sites cannot be resampled | Treat colleagues as independent; too narrow |
| First-year resignation | Voluntary and under 365 days, among people hired 1 January 2024 to 30 September 2025 | Everyone had a full year to leave | All hires; recent ones look loyal because they are new |
| Pay gap | Median base hourly pay, men minus women over men, 30 April 2026 | The brief asks for one snapshot | Mean gap, or the statutory measure, which needs bonuses |
| Absence rate | FTE days lost over FTE days available; a spell counts in its starting quarter | Dictionary definition | Spread a long spell across months |
| Hiring | External channels only | Internal moves are not hires | Include internal |

## Data handling

| Decision | Rows affected | Rationale |
|---|---|---|
| Rows dropped | 0 | Raw and curated counts are asserted equal |
| Leavers on the last day of a month | 84 | They count in that month's headcount, as the dictionary says |
| Hires without a requisition | 84 | Kept in turnover; absent from offer acceptance |
| Colleagues who changed shift | 7 | Each month keeps the shift worked that month |

## Not claimed

Cause; separate effects for rota, hours and pay; a rise in career leaving; a pay gap in grade 4; different responses
between stores. Reasons in `analysis/insights.md`.
