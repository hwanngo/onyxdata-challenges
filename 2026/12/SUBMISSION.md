# Submission - 2026/12 Wealdmere Group People Analytics

**Status:** practice and portfolio work. The challenge closed on 15 December 2026; this was finished on 24 December
and is not a competition entry. Nothing has been posted or submitted.

## LinkedIn post

```text
The Reset cut leaving over pay and hours. It didn't touch career.

Wealdmere, a fictional UK retailer, gave its stores four-week rotas, a 16-hour minimum and higher pay in April 2025.

Store turnover fell from 41.8 to 24.4 leavers per 100 colleagues a year. Sites outside the change barely moved.
90% of the fall came from two reasons: pay and hours.

What it left behind:
1. Career is now the top reason people leave stores, up from 14% to 30% of leavers.
2. The step from entry grade to team leader shrank from £2.42 an hour to £1.93.
3. 52% of all leavers go within a year. Job boards bring the most hires and lose 54% of them; referrals lose 21%.

My first priority for 2027: keep the Reset, trial it in the contact centre, and build a paid first step up.

This is a before and after against other sites, not proof of cause.

Built with DuckDB, Malloy and SolidJS. Practice work, finished after the deadline.

Synthetic data, DataDNA December 2026 challenge.

@OnyxData @SmartFramesUI @DataCareerJumpstart #dataDNA
```

- [ ] Following Onyx Data on LinkedIn
- [ ] Post with one image: `exports/dashboard.png`
- [x] Tags from the challenge page, and the footer on the image

## Entry form

| Field | Value |
|---|---|
| Tool used | Other: custom web app (SolidJS, DuckDB, Malloy) |
| Power BI report | n/a |
| Screenshot | `exports/dashboard.png` |
| Portfolio title | The Reset cut leaving over pay and hours. It didn't touch career. |

Closed for this month. Consent boxes are left for you to decide.

## Portfolio description

Did Wealdmere's Store Rota and Pay Reset work? Store turnover fell from 41.8 to 24.4 per 100 colleagues a year, 15.9 more
than at sites outside it (95% interval 9.8 to 22.2). Pay and hours explain 90% of the fall. Career did not move and is
now the top reason store colleagues leave.

The report is interactive: click a reason, region, store, age band or hiring channel and it recalculates. Panels say so
when their data cannot be split by a filter.

**Technical depth.** The raw files become a star schema in Parquet with no row dropped. A Malloy semantic layer defines the
measures. Turnover comes from monthly snapshots, since the source has no leaver flag. 33 promises in the data dictionary
were tested and all hold. Each figure on the page is recomputed in DuckDB by a separate code path.

**Limits.** Before and after against other sites is not proof of cause. Pay, rotas and hours changed together. Hiring
channels are not randomly assigned.
