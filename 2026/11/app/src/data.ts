/**
 * Data layer for 2026/11 Health System Performance - pure functions only, unit-tested in
 * data.test.ts.
 *
 * Grain rules carried from model/build.py and assumptions.md:
 *
 *  - **Every measure is a mean, never a sum.** Each column is a rate, a share, a per-person
 *    figure or an index. There is no sum anywhere in this file.
 *  - **A country comparison runs over `countries` (32 rows).** `countryQuarter` (896 rows) is the
 *    time axis, not a comparison population: nine of eighteen measures have a country ICC of 0.89
 *    or more, so pooling its rows understates a standard error by up to 13.6x.
 *  - **A pooled mean and a mean of country means are different quantities** and are named
 *    separately throughout (`pooled` vs `cmean`). The EU group happens to give the same answer
 *    either way because all ten members carry exactly 8 regions; that is luck, and it is not true
 *    of the high-income group, where the United States carries 12.
 *  - `hospitals_count` is absent from this payload on purpose. It carries an undocumented
 *    per-country beds-per-hospital divisor spanning 9.5x and cannot be compared across countries.
 */

export type Country = {
  country_id: number;
  iso3: string;
  country_name: string;
  who_region: string;
  income_group: string;
  is_oecd_member: boolean;
  is_eu_member: boolean;
  healthcare_model: string;
  population_millions: number;
  peer_group: string;
  is_uk: boolean;
  is_brief_follow_up: boolean;
  in_other_high_income: boolean;
  regions: number;
  beds_per_1000: number;
  icu_occupancy_pct: number;
  ed_4hr_pct: number;
  elective_wait_weeks: number;
  excess_mortality_per_100k: number;
  mortality_per_1000: number;
  readmission_30d_pct: number;
  avg_length_of_stay_days: number;
  cardiovascular_prevalence_pct: number;
  diabetes_prevalence_pct: number;
  cancer_incidence_per_100k: number;
  respiratory_illness_pct: number;
  health_spend_per_capita_usd: number;
  doctors_per_1000: number;
  nurses_per_1000: number;
  vacancy_rate_pct: number;
  burnout_index: number;
  international_recruit_pct: number;
  wait_2019: number;
  wait_2021: number;
  wait_2024: number;
  wait_h2_2022: number;
  burnout_2022: number;
  burnout_2024: number;
  vacancy_2024: number;
  icu_pre: number;
  icu_acute: number;
  ed_pre: number;
  ed_recovery: number;
  resp_pre: number;
  resp_acute: number;
  resp_post: number;
  icu_shock_pp: number;
  shock_ratio_2021: number;
  ratio_h2_2022: number;
  recovery_ratio_2024: number;
  burnout_change: number;
  ed_recovery_drop_pp: number;
  resp_post_to_pre: number;
  recovery_rank: number;
  recovered: boolean;
};

export type CountryQuarter = {
  country_id: number;
  date_id: number;
  icu_occupancy_pct: number;
  ed_4hr_pct: number;
  elective_wait_weeks: number;
  respiratory_illness_pct: number;
  excess_mortality_per_100k: number;
};

export type CountryYear = {
  country_id: number;
  year: number;
  elective_wait_weeks: number;
  health_spend_per_capita_usd: number;
  cancer_incidence_per_100k: number;
  cardiovascular_prevalence_pct: number;
  diabetes_prevalence_pct: number;
  icu_occupancy_pct: number;
  ed_4hr_pct: number;
  respiratory_illness_pct: number;
  doctors_per_1000: number;
  nurses_per_1000: number;
  vacancy_rate_pct: number;
  burnout_index: number;
  international_recruit_pct: number;
};

export type Quarter = {
  date_id: number;
  year_quarter: string;
  year: number;
  quarter: number;
  pandemic_phase: string;
  phase_order: number;
} & Record<string, number | string>;

export type Phase = {
  pandemic_phase: string;
  phase_order: number;
} & Record<string, number | string>;

export type RegionRow = {
  system_id: number;
  country_id: number;
  system_code: string;
  area_type: string;
  population_thousands: number;
  readmission_30d_pct: number;
  burnout_index: number;
  vacancy_rate_pct: number;
  elective_wait_weeks: number;
};

export type MeasureMeta = {
  measure: string;
  label: string;
  unit: string;
  fact: string;
  aggregation: string;
  declared_decimals: number;
  var_country: number | null;
  var_region: number | null;
  var_area_type: number | null;
  var_year: number | null;
  var_phase: number | null;
  icc_country: number | null;
  design_effect: number | null;
  effective_n: number | null;
  se_inflation: number | null;
  region_split_half_r: number | null;
  area_type_eta2: number | null;
  area_type_perm_p: number | null;
  responded_to_pandemic: boolean;
  is_crude_rate: boolean;
  cross_country_comparable: boolean;
};

export type ContractRow = {
  claim_id: string;
  source: string;
  claim: string;
  verdict: "HOLDS" | "FAILS";
  observed: string;
};

export type EvidenceRow = {
  evidence_key: string;
  kind: string;
  value: number | null;
  n: number | null;
  ci_lo: number | null;
  ci_hi: number | null;
  p_value: number | null;
  note: string;
};

export type Meta = {
  title: string;
  subtitle: string;
  footer: string;
  countries: number;
  regions: number;
  quarters: number;
  region_quarters: number;
  region_years: number;
  scope_start: string;
  scope_end: string;
  contract_claims: number;
  contract_holds: number;
  measures: number;
};

export type Payload = {
  meta: Meta;
  countries: Country[];
  countryQuarter: CountryQuarter[];
  countryYear: CountryYear[];
  quarters: Quarter[];
  phases: Phase[];
  regions: RegionRow[];
  measures: MeasureMeta[];
  contract: ContractRow[];
  evidence: EvidenceRow[];
};

/** The phase order the archive declares, used wherever phases are shown. */
export const PHASES = ["Pre-Pandemic", "Acute Pandemic", "Recovery", "Post-Pandemic"] as const;

/** The five countries the archive brief singles out for follow-up after 2021. */
export const BRIEF_FIVE = ["Sweden", "Norway", "Denmark", "Finland", "Germany"] as const;

/** The measure shown on the signature band. Fixed: the index is defined against it. */
export const BAND_MEASURE = "elective_wait_weeks";

export const P_FLOOR = 0.001;

/**
 * Declared constants, interpolated wherever they appear.
 *
 * A threshold written twice drifts: 2026/07 shipped a legend whose band no longer matched the
 * rule it described. These are the single source for every place the page states one.
 */
/** "Recovered" means within this fraction of the country's own 2019 wait. Matches build.py. */
export const RECOVERED_WITHIN = 0.05;
/** Confidence level on every published interval. */
export const CONF_PCT = 95;
/** The power every MDE on this page is computed at. */
export const POWER_PCT = 80;
/** The denominator of the two per-100,000 measures, formatted once. */
export const PER_100K = (100000).toLocaleString("en-GB");
/** The band's baseline: each country's own 2019 annual mean. */
export const BASELINE_INDEX = 1;

/** The index axis label, so the denominator is stated wherever the band is drawn. */
export const INDEX_AXIS_LABEL = "elective wait ÷ own 2019 annual mean";

// --------------------------------------------------------------------------- small helpers
export function mean(xs: number[]): number {
  if (!xs.length) return NaN;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

export function sd(xs: number[]): number {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  let s = 0;
  for (const x of xs) s += (x - m) * (x - m);
  return Math.sqrt(s / (xs.length - 1));
}

/** Linear-interpolated quantile on a copy, so the caller's array is untouched. */
export function quantile(xs: number[], q: number): number {
  if (!xs.length) return NaN;
  const a = [...xs].sort((x, y) => x - y);
  if (a.length === 1) return a[0];
  const pos = (a.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return lo === hi ? a[lo] : a[lo] + (a[hi] - a[lo]) * (pos - lo);
}

export function median(xs: number[]): number {
  return quantile(xs, 0.5);
}

/** Pearson r. Returns NaN rather than 0 when either series is constant. */
export function pearson(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return NaN;
  const mx = mean(xs.slice(0, n));
  const my = mean(ys.slice(0, n));
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx === 0 || syy === 0) return NaN;
  return sxy / Math.sqrt(sxx * syy);
}

// --------------------------------------------------------------------------- the signature band
export type BandGroup = "field" | "returned" | "adrift";

export type IndexedSeries = {
  country_id: number;
  country_name: string;
  group: BandGroup;
  points: { date_id: number; ix: number }[];
  last: number;
};

/**
 * Each country's quarterly elective wait divided by ITS OWN 2019 annual mean.
 *
 * The denominator is `countries.wait_2019`, the mean of that year's four quarters - not the
 * 2019 Q4 value and not a pooled figure. Stated on the axis.
 */
export function indexedBand(
  countries: Country[],
  cq: CountryQuarter[],
  scope: Set<number> | null
): IndexedSeries[] {
  const base = new Map<number, Country>();
  for (const c of countries) base.set(c.country_id, c);
  const byCountry = new Map<number, { date_id: number; ix: number }[]>();
  for (const r of cq) {
    const c = base.get(r.country_id);
    if (!c || !c.wait_2019) continue;
    if (scope && !scope.has(r.country_id)) continue;
    const arr = byCountry.get(r.country_id) ?? [];
    arr.push({ date_id: r.date_id, ix: r.elective_wait_weeks / c.wait_2019 });
    byCountry.set(r.country_id, arr);
  }
  const out: IndexedSeries[] = [];
  for (const [id, pts] of byCountry) {
    const c = base.get(id)!;
    pts.sort((a, b) => a.date_id - b.date_id);
    out.push({
      country_id: id,
      country_name: c.country_name,
      group: c.is_uk ? "adrift" : c.is_brief_follow_up ? "returned" : "field",
      points: pts,
      last: pts.length ? pts[pts.length - 1].ix : NaN,
    });
  }
  // the field first, so the highlights paint on top without relying on z-index
  const rank: Record<BandGroup, number> = { field: 0, returned: 1, adrift: 2 };
  out.sort((a, b) => rank[a.group] - rank[b.group] || a.country_name.localeCompare(b.country_name));
  return out;
}

export type SpreadPoint = {
  date_id: number;
  n: number;
  sd: number;
  median: number;
  q1: number;
  q3: number;
  lo: number;
  hi: number;
};

/** Cross-country dispersion of the index, by quarter. The dispersion strip draws this. */
export function spreadByQuarter(series: IndexedSeries[]): SpreadPoint[] {
  const byQ = new Map<number, number[]>();
  for (const s of series) {
    for (const p of s.points) {
      const arr = byQ.get(p.date_id) ?? [];
      arr.push(p.ix);
      byQ.set(p.date_id, arr);
    }
  }
  return [...byQ.entries()]
    .map(([date_id, xs]) => ({
      date_id,
      n: xs.length,
      sd: sd(xs),
      median: median(xs),
      q1: quantile(xs, 0.25),
      q3: quantile(xs, 0.75),
      lo: Math.min(...xs),
      hi: Math.max(...xs),
    }))
    .sort((a, b) => a.date_id - b.date_id);
}

/**
 * The strip's reference level: the mean of the quarterly SDs across the years that carry no shock
 * at all. 2020 Q1 sits inside the Pre-Pandemic phase but is already moving, so the reference uses
 * 2018-2019 only - the same window the seasonality test uses, for the same reason.
 */
export function preShockSpread(spread: SpreadPoint[], quarters: Quarter[]): number {
  const years = new Map<number, number>();
  for (const q of quarters) years.set(q.date_id, q.year);
  const xs = spread.filter((s) => (years.get(s.date_id) ?? 0) <= 2019).map((s) => s.sd);
  return mean(xs);
}

// --------------------------------------------------------------------------- panel derivations
export type PhaseLevel = { phase: string; order: number; value: number; vsPre: number };

/** A measure by phase, at country-mean grain, with each phase's gap to Pre-Pandemic. */
export function phaseLevels(phases: Phase[], measure: string): PhaseLevel[] {
  const rows = [...phases].sort((a, b) => a.phase_order - b.phase_order);
  const pre = rows.find((r) => r.pandemic_phase === "Pre-Pandemic");
  const preVal = pre ? (pre[measure] as number) : NaN;
  return rows.map((r) => ({
    phase: r.pandemic_phase,
    order: r.phase_order,
    value: r[measure] as number,
    vsPre: (r[measure] as number) - preVal,
  }));
}

export type QuarterPoint = { date_id: number; label: string; value: number; phase: string };

/** A measure's quarterly series at country-mean grain, honouring the current country scope. */
export function quarterSeries(
  cq: CountryQuarter[],
  quarters: Quarter[],
  measure: keyof CountryQuarter,
  scope: Set<number> | null
): QuarterPoint[] {
  const meta = new Map<number, Quarter>();
  for (const q of quarters) meta.set(q.date_id, q);
  const byQ = new Map<number, number[]>();
  for (const r of cq) {
    if (scope && !scope.has(r.country_id)) continue;
    const arr = byQ.get(r.date_id) ?? [];
    arr.push(r[measure] as number);
    byQ.set(r.date_id, arr);
  }
  return [...byQ.entries()]
    .map(([date_id, xs]) => {
      const q = meta.get(date_id)!;
      return { date_id, label: q.year_quarter, value: mean(xs), phase: q.pandemic_phase };
    })
    .sort((a, b) => a.date_id - b.date_id);
}

export type GroupYear = { year: number; value: number; n: number };

/** A measure by year for one named group, as the mean of that group's country means. */
export function groupByYear(
  cy: CountryYear[],
  members: Set<number>,
  measure: keyof CountryYear
): GroupYear[] {
  const byY = new Map<number, number[]>();
  for (const r of cy) {
    if (!members.has(r.country_id)) continue;
    const arr = byY.get(r.year) ?? [];
    arr.push(r[measure] as number);
    byY.set(r.year, arr);
  }
  return [...byY.entries()]
    .map(([year, xs]) => ({ year, value: mean(xs), n: xs.length }))
    .sort((a, b) => a.year - b.year);
}

/** How many members of `members` sit above `value` in the given year. */
export function countAbove(
  cy: CountryYear[],
  members: Set<number>,
  measure: keyof CountryYear,
  year: number,
  value: number
): number {
  let n = 0;
  for (const r of cy) {
    if (r.year === year && members.has(r.country_id) && (r[measure] as number) > value) n++;
  }
  return n;
}

export type RecoveryRow = {
  country_id: number;
  country_name: string;
  ratio: number;
  rank: number;
  group: BandGroup;
};

export function recoveryRanked(countries: Country[], scope: Set<number> | null): RecoveryRow[] {
  return countries
    .filter((c) => !scope || scope.has(c.country_id))
    .map((c) => ({
      country_id: c.country_id,
      country_name: c.country_name,
      ratio: c.recovery_ratio_2024,
      rank: c.recovery_rank,
      group: (c.is_uk ? "adrift" : c.is_brief_follow_up ? "returned" : "field") as BandGroup,
    }))
    .sort((a, b) => a.ratio - b.ratio);
}

export type ResponseRow = { measure: string; label: string; pct: number; responded: boolean };

/**
 * Relative change from Pre-Pandemic to Acute Pandemic, per measure, at country-mean grain.
 *
 * `excess_mortality_per_100k` is EXCLUDED by name: its Pre-Pandemic phase mean is +0.08 per 100k,
 * so a relative change against it is meaningless and its interval straddles zero. The panel says
 * so rather than omitting it silently.
 */
export const NO_RELATIVE_CHANGE = ["excess_mortality_per_100k"];

export function phaseResponse(phases: Phase[], measures: MeasureMeta[]): ResponseRow[] {
  const pre = phases.find((p) => p.pandemic_phase === "Pre-Pandemic");
  const acute = phases.find((p) => p.pandemic_phase === "Acute Pandemic");
  if (!pre || !acute) return [];
  return measures
    .filter((m) => m.fact === "fct_region_quarter" && !NO_RELATIVE_CHANGE.includes(m.measure))
    .map((m) => {
      const a = acute[m.measure] as number;
      const p = pre[m.measure] as number;
      return {
        measure: m.measure,
        label: m.label,
        pct: ((a - p) / p) * 100,
        responded: m.responded_to_pandemic,
      };
    })
    .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
}

export type CorrRow = {
  key: string;
  label: string;
  r: number;
  lo: number | null;
  hi: number | null;
  p: number | null;
  family: "recovery" | "control";
};

const DRIVER_LABEL: Record<string, string> = {
  health_spend_per_capita_usd: "Spend per person",
  beds_per_1000: "Hospital beds",
  doctors_per_1000: "Doctors",
  nurses_per_1000: "Nurses",
  vacancy_rate_pct: "Vacancy rate",
  burnout_index: "Burnout index",
};
const CONTROL_LABEL: Record<string, string> = {
  beds_per_1000__avg_length_of_stay_days: "Beds ~ stay length",
  health_spend_per_capita_usd__cancer_incidence_per_100k: "Spend ~ cancer",
  health_spend_per_capita_usd__ed_4hr_pct: "Spend ~ ED",
  health_spend_per_capita_usd__elective_wait_weeks: "Spend ~ wait",
  nurses_per_1000__vacancy_rate_pct: "Nurses ~ vacancy",
  vacancy_rate_pct__ed_4hr_pct: "Vacancy ~ ED",
};

/** The null and its positive control, read from dim_evidence. Never recomputed here. */
export function correlationPanel(evidence: EvidenceRow[]): CorrRow[] {
  const out: CorrRow[] = [];
  for (const e of evidence) {
    if (e.evidence_key.startsWith("recovery.r.")) {
      const k = e.evidence_key.slice("recovery.r.".length);
      out.push({
        key: e.evidence_key,
        label: DRIVER_LABEL[k] ?? k,
        r: e.value ?? NaN,
        lo: e.ci_lo,
        hi: e.ci_hi,
        p: e.p_value,
        family: "recovery",
      });
    } else if (e.evidence_key.startsWith("control.r.")) {
      const k = e.evidence_key.slice("control.r.".length);
      out.push({
        key: e.evidence_key,
        label: CONTROL_LABEL[k] ?? k,
        r: e.value ?? NaN,
        lo: e.ci_lo,
        hi: e.ci_hi,
        p: e.p_value,
        family: "control",
      });
    }
  }
  const order = { recovery: 0, control: 1 } as const;
  return out.sort((a, b) => order[a.family] - order[b.family] || Math.abs(b.r) - Math.abs(a.r));
}

export function evidenceValue(evidence: EvidenceRow[], key: string): EvidenceRow | undefined {
  return evidence.find((e) => e.evidence_key === key);
}

export type CancerPoint = { year: number; high: number; low: number };

export function cancerDivergence(cy: CountryYear[], countries: Country[]): CancerPoint[] {
  const hi = new Set(
    countries.filter((c) => c.income_group === "High income").map((c) => c.country_id)
  );
  const lo = new Set(
    countries.filter((c) => c.income_group === "Low income").map((c) => c.country_id)
  );
  const h = groupByYear(cy, hi, "cancer_incidence_per_100k");
  const l = groupByYear(cy, lo, "cancer_incidence_per_100k");
  return h.map((x, i) => ({ year: x.year, high: x.value, low: l[i]?.value ?? NaN }));
}

export type RegionSpreadRow = {
  country_id: number;
  country_name: string;
  n: number;
  lo: number;
  hi: number;
  spread: number;
};

/**
 * Within-country region spread on a measure - the drill target.
 *
 * This is the panel that carries the region finding: the spread is real and persistent, and no
 * attribute in the archive explains it. `area_type` is confirmed irrelevant across all 18
 * measures, so the drill groups regions by nothing and says so.
 */
export function regionSpread(
  regions: RegionRow[],
  countries: Country[],
  measure: keyof RegionRow,
  scope: Set<number> | null
): RegionSpreadRow[] {
  const names = new Map<number, string>();
  for (const c of countries) names.set(c.country_id, c.country_name);
  const byC = new Map<number, number[]>();
  for (const r of regions) {
    if (scope && !scope.has(r.country_id)) continue;
    const arr = byC.get(r.country_id) ?? [];
    arr.push(r[measure] as number);
    byC.set(r.country_id, arr);
  }
  return [...byC.entries()]
    .map(([country_id, xs]) => ({
      country_id,
      country_name: names.get(country_id) ?? String(country_id),
      n: xs.length,
      lo: Math.min(...xs),
      hi: Math.max(...xs),
      spread: Math.max(...xs) - Math.min(...xs),
    }))
    .sort((a, b) => b.spread - a.spread);
}

export type AreaTypeRow = { area_type: string; n: number; value: number };

export function areaTypeContrast(regions: RegionRow[], measure: keyof RegionRow): AreaTypeRow[] {
  const byT = new Map<string, number[]>();
  for (const r of regions) {
    const arr = byT.get(r.area_type) ?? [];
    arr.push(r[measure] as number);
    byT.set(r.area_type, arr);
  }
  const order = ["Metropolitan", "Urban", "Mixed", "Rural"];
  return [...byT.entries()]
    .map(([area_type, xs]) => ({ area_type, n: xs.length, value: mean(xs) }))
    .sort((a, b) => order.indexOf(a.area_type) - order.indexOf(b.area_type));
}

// --------------------------------------------------------------------------- formatting
export const fmt = {
  /** A ratio as "1.99x". */
  x: (v: number, d = 2) => `${v.toFixed(d)}x`,
  pct: (v: number, d = 1) => `${v.toFixed(d)}%`,
  pp: (v: number, d = 2) =>
    `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(d)}pp`,
  usd: (v: number) => `$${Math.round(v).toLocaleString("en-GB")}`,
  weeks: (v: number, d = 1) => `${v.toFixed(d)} wk`,
  num: (v: number, d = 2) => v.toFixed(d),
  signed: (v: number, d = 2) =>
    `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(d)}`,
  /** r values always carry a sign, because the sign is the finding. */
  r: (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(3)}`,
  /**
   * p-values print to a floor rather than to zero. P_FLOOR is interpolated into the string
   * instead of being written twice, so a legend cannot drift from the threshold
   * (LEARNINGS 2026/07).
   */
  p: (v: number | null) =>
    v === null || Number.isNaN(v)
      ? "—"
      : v < P_FLOOR
        ? `p < ${P_FLOOR}`
        : `p = ${v < 0.01 ? v.toExponential(1) : v.toFixed(3)}`,
  count: (v: number) => v.toLocaleString("en-GB"),
};
