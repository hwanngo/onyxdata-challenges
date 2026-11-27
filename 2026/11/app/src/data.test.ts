/**
 * Unit tests for the 2026/11 data layer.
 *
 * These run against the REAL payload in app/public/data, so they test the same numbers the page
 * renders - and they test the PROPERTIES the model is built to guarantee, not just values:
 * means never sums, a country comparison at country grain, a pooled figure never aliased to a
 * country mean, and a degenerate scope producing a stated absence rather than an empty chart.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  areaTypeContrast,
  cancerDivergence,
  correlationPanel,
  countAbove,
  evidenceValue,
  fmt,
  groupByYear,
  indexedBand,
  mean,
  median,
  P_FLOOR,
  pearson,
  phaseLevels,
  phaseResponse,
  preShockSpread,
  quantile,
  quarterSeries,
  recoveryRanked,
  regionSpread,
  sd,
  spreadByQuarter,
  type Country,
  type CountryQuarter,
  type CountryYear,
  type ContractRow,
  type EvidenceRow,
  type MeasureMeta,
  type Meta,
  type Phase,
  type Quarter,
  type RegionRow,
} from "./data";

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data");
const read = <T,>(n: string): T => JSON.parse(readFileSync(resolve(DATA, `${n}.json`), "utf8")) as T;

const meta = read<Meta>("meta");
const countries = read<Country[]>("countries");
const countryQuarter = read<CountryQuarter[]>("country_quarter");
const countryYear = read<CountryYear[]>("country_year");
const quarters = read<Quarter[]>("quarters");
const phases = read<Phase[]>("phases");
const regions = read<RegionRow[]>("regions");
const measures = read<MeasureMeta[]>("measures");
const contract = read<ContractRow[]>("contract");
const evidence = read<EvidenceRow[]>("evidence");

const uk = countries.find((c) => c.is_uk)!;
const euIds = new Set(countries.filter((c) => c.is_eu_member).map((c) => c.country_id));

describe("helpers", () => {
  it("mean, sd, median and quantile behave on known input", () => {
    expect(mean([1, 2, 3, 4])).toBe(2.5);
    expect(sd([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138, 3);
    expect(median([3, 1, 2])).toBe(2);
    expect(quantile([1, 2, 3, 4], 0.25)).toBeCloseTo(1.75, 10);
  });

  it("quantile does not reorder the caller's array", () => {
    const xs = [3, 1, 2];
    quantile(xs, 0.5);
    expect(xs).toEqual([3, 1, 2]);
  });

  it("sd needs two points and pearson needs three", () => {
    expect(sd([1])).toBeNaN();
    expect(pearson([1, 2], [1, 2])).toBeNaN();
  });

  it("pearson returns NaN rather than 0 on a constant series", () => {
    // a degenerate fixture that passes while measuring nothing is the 2026/02 trap; this
    // asserts the degenerate case is reported rather than silently scored as "no relationship"
    expect(pearson([1, 1, 1, 1], [1, 2, 3, 4])).toBeNaN();
    expect(pearson([1, 2, 3, 4], [1, 2, 3, 4])).toBeCloseTo(1, 12);
    expect(pearson([1, 2, 3, 4], [4, 3, 2, 1])).toBeCloseTo(-1, 12);
  });

  it("formats a p-value to a floor interpolated from the constant, not a literal", () => {
    expect(fmt.p(0)).toBe(`p < ${P_FLOOR}`);
    expect(fmt.p(0.37)).toBe("p = 0.370");
    expect(fmt.p(null)).toBe("—");
    expect(fmt.r(-0.1644)).toBe("−0.164");
    expect(fmt.pp(-4.25)).toBe("−4.25pp");
  });
});

describe("the payload is the shape the model promises", () => {
  it("carries every table at its documented size", () => {
    expect(countries).toHaveLength(32);
    expect(quarters).toHaveLength(28);
    expect(phases).toHaveLength(4);
    expect(regions).toHaveLength(212);
    expect(countryQuarter).toHaveLength(32 * 28);
    expect(countryYear).toHaveLength(32 * 7);
    expect(meta.countries).toBe(32);
    expect(meta.regions).toBe(212);
  });

  it("declares every measure as a mean except the one column that is not comparable", () => {
    const notMean = measures.filter((m) => m.aggregation !== "mean");
    expect(notMean.map((m) => m.measure)).toEqual(["hospitals_count"]);
    expect(measures.filter((m) => !m.cross_country_comparable).map((m) => m.measure)).toEqual([
      "hospitals_count",
    ]);
  });

  it("carries the variance decomposition that justifies the country grain", () => {
    const withIcc = measures.filter((m) => m.icc_country !== null);
    expect(withIcc).toHaveLength(18);
    expect(withIcc.filter((m) => (m.var_country ?? 0) >= 0.89)).toHaveLength(9);
    expect(Math.max(...withIcc.map((m) => m.se_inflation ?? 0))).toBeGreaterThan(13);
  });

  it("has 39 of 40 documented claims holding", () => {
    expect(contract).toHaveLength(40);
    expect(contract.filter((c) => c.verdict === "HOLDS")).toHaveLength(39);
    expect(contract.filter((c) => c.verdict === "FAILS").map((c) => c.claim_id)).toEqual([
      "C-hosp-across",
    ]);
  });

  it("contains no non-finite number anywhere", () => {
    const walk = (v: unknown): void => {
      if (typeof v === "number") expect(Number.isFinite(v)).toBe(true);
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    walk([countries, countryQuarter, countryYear, quarters, phases, regions, measures, evidence]);
  });
});

describe("the signature band", () => {
  const series = indexedBand(countries, countryQuarter, null);

  it("draws one trajectory per country, each with 28 points", () => {
    expect(series).toHaveLength(32);
    for (const s of series) expect(s.points).toHaveLength(28);
  });

  it("indexes each country against its OWN 2019 annual mean", () => {
    // the mean of a country's four 2019 quarterly indices must be 1, by construction
    const y2019 = new Set(quarters.filter((q) => q.year === 2019).map((q) => q.date_id));
    for (const s of series) {
      const own = s.points.filter((p) => y2019.has(p.date_id)).map((p) => p.ix);
      expect(own).toHaveLength(4);
      // 6 places, not 10: build.py quantises both the quarterly value and `wait_2019` to six
      // decimals ONCE, upstream, so the identity holds to about 1e-7 rather than to the last
      // bit. Quantising once and asserting the residual is the point; rounding here instead
      // would move the rounding to where the number is used (2025/11).
      expect(mean(own)).toBeCloseTo(1, 6);
    }
  });

  it("paints the field first so the highlights are on top without a z-index", () => {
    const groups = series.map((s) => s.group);
    expect(groups.indexOf("field")).toBe(0);
    expect(groups.lastIndexOf("adrift")).toBe(groups.length - 1);
    expect(groups.filter((g) => g === "returned")).toHaveLength(5);
    expect(groups.filter((g) => g === "adrift")).toHaveLength(1);
  });

  it("puts the United Kingdom furthest from the baseline at the final quarter", () => {
    const last = [...series].sort((a, b) => b.last - a.last);
    expect(last[0].country_name).toBe("United Kingdom");
    expect(last[0].last).toBeGreaterThan(1.9);
  });

  it("reports the spread as widest at the shock and still open at the end", () => {
    const spread = spreadByQuarter(series);
    expect(spread).toHaveLength(28);
    for (const s of spread) expect(s.n).toBe(32);
    const pre = preShockSpread(spread, quarters);
    const peak = Math.max(...spread.map((s) => s.sd));
    const end = spread[spread.length - 1].sd;
    // the design doc's first claim was that the fan widens to the end. It does not.
    expect(peak).toBeGreaterThan(end);
    expect(end / pre).toBeGreaterThan(5);
    expect(pre).toBeLessThan(0.05);
  });

  it("collapses honestly when one country is in scope", () => {
    const one = indexedBand(countries, countryQuarter, new Set([uk.country_id]));
    expect(one).toHaveLength(1);
    const spread = spreadByQuarter(one);
    // a spread needs more than one trajectory, and sd() says so rather than returning 0
    expect(spread.every((s) => Number.isNaN(s.sd))).toBe(true);
    expect(spread.every((s) => s.n === 1)).toBe(true);
  });
});

describe("the panels", () => {
  it("finds the deepest ED fall in the Recovery phase, not the Acute phase", () => {
    const levels = phaseLevels(phases, "ed_4hr_pct");
    expect(levels.map((l) => l.phase)).toEqual([
      "Pre-Pandemic",
      "Acute Pandemic",
      "Recovery",
      "Post-Pandemic",
    ]);
    const worst = levels.reduce((a, b) => (b.vsPre < a.vsPre ? b : a));
    expect(worst.phase).toBe("Recovery");
    expect(worst.vsPre).toBeLessThan(levels[1].vsPre);
  });

  it("puts the ED trough at 2022 Q3 and leaves it short of the baseline", () => {
    const series = quarterSeries(countryQuarter, quarters, "ed_4hr_pct", null);
    expect(series).toHaveLength(28);
    const trough = series.reduce((a, b) => (b.value < a.value ? b : a));
    expect(trough.label).toBe("2022 Q3");
    const pre = phaseLevels(phases, "ed_4hr_pct")[0].value;
    expect(series[series.length - 1].value).toBeLessThan(pre);
  });

  it("counts the EU members worse than the UK, falling from 9 to 1", () => {
    const ukWait = groupByYear(countryYear, new Set([uk.country_id]), "elective_wait_weeks");
    expect(ukWait).toHaveLength(7);
    const n2021 = countAbove(
      countryYear,
      euIds,
      "elective_wait_weeks",
      2021,
      ukWait.find((p) => p.year === 2021)!.value
    );
    const n2024 = countAbove(
      countryYear,
      euIds,
      "elective_wait_weeks",
      2024,
      ukWait.find((p) => p.year === 2024)!.value
    );
    expect(n2021).toBe(9);
    expect(n2024).toBe(1);
  });

  it("takes a group figure as the mean of country means, with n on the row", () => {
    const eu = groupByYear(countryYear, euIds, "health_spend_per_capita_usd");
    for (const row of eu) expect(row.n).toBe(10);
    // and the pooled region-quarter figure is NOT the same quantity for a group with
    // unequal region counts: the high-income group carries the UK and US at 12 regions each
    const hiIds = new Set(
      countries.filter((c) => c.income_group === "High income").map((c) => c.country_id)
    );
    const hi = groupByYear(countryYear, hiIds, "health_spend_per_capita_usd");
    for (const row of hi) expect(row.n).toBe(19);
  });

  it("ranks the recovery with the brief's five at the top and the UK last", () => {
    const ranked = recoveryRanked(countries, null);
    expect(ranked).toHaveLength(32);
    expect(ranked.slice(0, 5).map((r) => r.country_name).sort()).toEqual([
      "Denmark",
      "Finland",
      "Germany",
      "Norway",
      "Sweden",
    ]);
    expect(ranked[ranked.length - 1].country_name).toBe("United Kingdom");
    expect(ranked.filter((r) => r.ratio <= 1)).toHaveLength(0);
  });

  it("excludes excess mortality from the relative-change panel by name", () => {
    const rows = phaseResponse(phases, measures);
    expect(rows.map((r) => r.measure)).not.toContain("excess_mortality_per_100k");
    expect(rows).toHaveLength(12);
    expect(rows.filter((r) => !r.responded).map((r) => r.measure).sort()).toEqual([
      "avg_length_of_stay_days",
      "readmission_30d_pct",
    ]);
    // sorted by absolute size, so the lead row is the biggest mover
    expect(Math.abs(rows[0].pct)).toBeGreaterThanOrEqual(Math.abs(rows[1].pct));
  });

  it("reads the null and its control from evidence rather than recomputing them", () => {
    const rows = correlationPanel(evidence);
    const rec = rows.filter((r) => r.family === "recovery");
    const ctl = rows.filter((r) => r.family === "control");
    expect(rec).toHaveLength(6);
    expect(ctl).toHaveLength(6);
    const mde = evidenceValue(evidence, "recovery.mde_r")!.value!;
    for (const r of rec) {
      expect(r.p!).toBeGreaterThan(0.05);
      expect(Math.abs(r.r)).toBeLessThan(mde);
    }
    for (const c of ctl) expect(c.p!).toBeLessThan(0.00278);
  });

  it("shows recorded cancer incidence diverging in sign", () => {
    const pts = cancerDivergence(countryYear, countries);
    expect(pts).toHaveLength(7);
    expect(pts[6].high).toBeGreaterThan(pts[0].high);
    expect(pts[6].low).toBeLessThan(pts[0].low);
    expect(pts[6].high / pts[6].low).toBeGreaterThan(pts[0].high / pts[0].low);
  });
});

describe("the region drill", () => {
  it("ranks within-country spread and keeps the region count on each row", () => {
    const rows = regionSpread(regions, countries, "readmission_30d_pct", null);
    expect(rows).toHaveLength(32);
    for (const r of rows) expect([4, 8, 12]).toContain(r.n);
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1].spread).toBeGreaterThanOrEqual(rows[i].spread);
  });

  it("narrows to one country under a filter", () => {
    const rows = regionSpread(regions, countries, "readmission_30d_pct", new Set([uk.country_id]));
    expect(rows).toHaveLength(1);
    expect(rows[0].country_name).toBe("United Kingdom");
    expect(rows[0].n).toBe(12);
  });

  it("finds the four area types indistinguishable, as the archive declares", () => {
    const at = areaTypeContrast(regions, "readmission_30d_pct");
    expect(at.map((a) => a.area_type)).toEqual(["Metropolitan", "Urban", "Mixed", "Rural"]);
    for (const a of at) expect(a.n).toBe(53);
    const span = Math.max(...at.map((a) => a.value)) - Math.min(...at.map((a) => a.value));
    const meta = measures.find((m) => m.measure === "readmission_30d_pct")!;
    // the declared null survives correction, and the spread is small against the measure itself
    expect(meta.area_type_perm_p!).toBeGreaterThan(
      evidenceValue(evidence, "area_type.bonferroni_alpha")!.value!
    );
    expect(span).toBeLessThan(1);
    // ...while the region effect is large, so "no gradient" is not "regions are identical"
    expect(meta.var_region!).toBeGreaterThan(3 * meta.var_country!);
    expect(meta.region_split_half_r!).toBeGreaterThan(0.9);
  });
});
