/**
 * Data layer. Every figure on the page is computed here from the browser payload, and recomputed
 * independently in DuckDB over the curated Parquet by tools/verify_metrics.py.
 *
 * employees.json holds one record per colleague. Site never changes; shift and age band change
 * at most once, so the 94,223 monthly rows are rebuilt exactly from 5,492 records (proved in test_metrics.py).
 */
import type { Filter } from "@onyxdata/dna-kit";

export const REASONS = [
  "Pay", "Hours and Scheduling", "Career Progression", "Personal Circumstances", "Relocation",
  "Work Environment", "Return to Education", "Manager Relationship", "Other",
] as const;
export const AGES = ["18-24", "25-34", "35-44", "45-54", "55 and over"] as const;
export const SOURCES = ["Employee Referral", "Social Media", "Careers Website", "Recruitment Agency", "Job Board"] as const;
export const FAMILIES = ["Store Operations", "Logistics", "Customer Service", "Support Functions", "Commercial", "Technology"] as const;
export const WAVES = ["October 2024", "October 2025", "June 2026"] as const;
export const GENDERS = ["Male", "Female"] as const;
export const SHIFTS = ["Day", "Night"] as const;
export const SITE_TYPES = ["Store", "Distribution Centre", "Contact Centre", "Head Office"] as const;
export const COMPARISON = ["Distribution Centre", "Contact Centre"];
export const PAY = 0;
export const HOURS = 1;
export const CAREER = 2;
/** Site-level survey results are reported only at or above this many responses (challenge rule). */
export const MIN_RESPONSES = 10;
export const CONF_PCT = 95;

export type Site = { id: number; name: string; type: string; region: string; format: string };
export type Month = { ym: string; q: string; p: string; k: number };
type Employees = Record<
  "s" | "n" | "n1" | "nc" | "g" | "src" | "h0" | "h1" | "lm" | "r" | "a0" | "a1" | "ac" | "d" | "c" | "fy" | "ft" | "pay" | "gr",
  number[]
>;
export type Evidence = Record<string, number>;
export type Claim = { id: string; promise: string; violations: number; verdict: string };
export type Bundle = {
  sites: Site[];
  months: Month[];
  employees: Employees;
  reqs: Record<"s" | "src" | "f" | "o" | "a" | "d", number[]>;
  absence: number[][];
  survey: number[][];
  ladder: { ym: string; g1: number; g2: number; g3: number }[];
  promotions: { p: string; n: number; base: number }[];
  paygap: { ym: string; gap: number }[];
  evidence: Evidence;
  contract: Claim[];
};

const FILES = ["sites", "months", "employees", "reqs", "absence", "survey", "ladder", "promotions", "paygap", "evidence", "contract"] as const;

export async function loadBundle(): Promise<Bundle> {
  const parts = await Promise.all(
    FILES.map(async (f) => {
      const r = await fetch(`/data/${f}.json`);
      if (!r.ok) throw new Error(`${f}.json: HTTP ${r.status}`);
      return [f, await r.json()] as const;
    })
  );
  return Object.fromEntries(parts) as unknown as Bundle;
}

// ---------------------------------------------------------------- filters
export type Field = "site_type" | "region" | "store_format" | "site" | "age" | "source" | "shift" | "gender" | "reason";
export const LABELS: Record<Field, string> = {
  site_type: "Site type", region: "Region", store_format: "Format", site: "Site", age: "Age", source: "Hired via",
  shift: "Shift", gender: "Gender", reason: "Reason",
};
const SITE_FIELDS: Field[] = ["site_type", "region", "store_format", "site"];

export const valuesOf = (f: Filter[], field: Field) => f.find((x) => x.field === field)?.values.map(String) ?? [];
const without = (f: Filter[], ignore: Field[]) => f.filter((x) => !ignore.includes(x.field as Field));
export const siteScoped = (f: Filter[]) => f.some((x) => SITE_FIELDS.includes(x.field as Field));
/** Filters a panel's grain cannot carry, so the panel can say so in place instead of going blank. */
export const unsupported = (f: Filter[], supported: Field[]) =>
  f.map((x) => x.field as Field).filter((x) => !supported.includes(x)).map((x) => LABELS[x] ?? x);

function siteMask(b: Bundle, f: Filter[], fallback?: string[]): boolean[] {
  const t = valuesOf(f, "site_type"), r = valuesOf(f, "region"), m = valuesOf(f, "store_format"), n = valuesOf(f, "site");
  const scoped = siteScoped(f);
  return b.sites.map((s) =>
    scoped
      ? (!t.length || t.includes(s.type)) && (!r.length || r.includes(s.region)) &&
        (!m.length || m.includes(s.format)) && (!n.length || n.includes(s.name))
      : !fallback || fallback.includes(s.type)
  );
}
const indexSet = (names: readonly string[], chosen: string[]) => names.map((n) => !chosen.length || chosen.includes(n));

// ---------------------------------------------------------------- turnover
export type Tally = { hc: number[]; vol: number[][] };
type Group = "all" | "site" | "age" | "contract";
export type Opts = { group?: Group; ignore?: Field[]; fallback?: string[] };

/** Index of April 2026, the pay-gap snapshot. */
const PAY_MONTH = 27;
/** 0 day, 1 night, as at month m. */
const shiftAt = (e: Employees, i: number, m: number) => (m >= e.nc[i] ? e.n1[i] : e.n[i]);

/** Month-end headcount and voluntary leavers by month (leavers also by reason), per group. */
export function tally(b: Bundle, filters: Filter[], opts: Opts = {}): Tally[] {
  const f = without(filters, opts.ignore ?? []);
  const e = b.employees, M = b.months.length, group = opts.group ?? "all";
  const site = siteMask(b, f, opts.fallback);
  const age = indexSet(AGES, valuesOf(f, "age")), src = indexSet(SOURCES, valuesOf(f, "source"));
  const shift = indexSet(SHIFTS, valuesOf(f, "shift")), gen = indexSet(GENDERS, valuesOf(f, "gender"));
  const reason = indexSet(REASONS, valuesOf(f, "reason"));
  const size = group === "site" ? b.sites.length : group === "age" ? AGES.length : group === "contract" ? 2 : 1;
  const out: Tally[] = Array.from({ length: size }, () => ({
    hc: new Array(M).fill(0),
    vol: Array.from({ length: M }, () => new Array(REASONS.length).fill(0)),
  }));
  for (let i = 0; i < e.s.length; i++) {
    if (!site[e.s[i]] || !src[e.src[i]] || !gen[e.g[i]]) continue;
    const fixed = group === "site" ? e.s[i] : group === "contract" ? e.ft[i] : 0;
    for (let m = e.h0[i]; m <= e.h1[i]; m++) {
      const a = m >= e.ac[i] ? e.a1[i] : e.a0[i];
      if (age[a] && shift[shiftAt(e, i, m)]) out[group === "age" ? a : fixed].hc[m]++;
    }
    const m = e.lm[i];
    if (m >= 0 && reason[e.r[i]]) {
      const a = m >= e.ac[i] ? e.a1[i] : e.a0[i];
      if (age[a] && shift[shiftAt(e, i, m)]) out[group === "age" ? a : fixed].vol[m][e.r[i]]++;
    }
  }
  return out;
}

export const monthsOf = (b: Bundle, period: string) => b.months.flatMap((m, i) => (m.p === period ? [i] : []));
const sum = (xs: number[]) => xs.reduce((a, c) => a + c, 0);
export const headcountMonths = (t: Tally, ms: number[]) => sum(ms.map((m) => t.hc[m]));
export const leavers = (t: Tally, ms: number[], reasons?: number[]) =>
  sum(ms.map((m) => (reasons ? sum(reasons.map((r) => t.vol[m][r])) : sum(t.vol[m]))));
/** Voluntary leavers per 100 colleagues a year = leavers / month-end headcount rows x 12 x 100. */
export const rate = (t: Tally, ms: number[], reasons?: number[]) => {
  const n = headcountMonths(t, ms);
  return n ? (leavers(t, ms, reasons) * 1200) / n : NaN;
};

export type Quarter = { q: string; p: string; months: number[] };
export function quarters(b: Bundle): Quarter[] {
  const out: Quarter[] = [];
  b.months.forEach((m, i) => {
    const last = out[out.length - 1];
    if (last?.q === m.q) last.months.push(i);
    else out.push({ q: m.q, p: m.p, months: [i] });
  });
  return out;
}

// ---------------------------------------------------------------- hiring
export type SourceRow = { source: string; hires: number; resigned: number; offers: number; accepted: number };
export function sourceRows(b: Bundle, filters: Filter[]): SourceRow[] {
  const f = without(filters, ["source", "reason"]);
  const site = siteMask(b, f), gen = indexSet(GENDERS, valuesOf(f, "gender"));
  const shift = indexSet(SHIFTS, valuesOf(f, "shift")), age = indexSet(AGES, valuesOf(f, "age"));
  const rows = SOURCES.map((source) => ({ source, hires: 0, resigned: 0, offers: 0, accepted: 0 }));
  const e = b.employees;
  for (let i = 0; i < e.s.length; i++) {
    if (!e.c[i] || !site[e.s[i]] || !gen[e.g[i]] || !shift[e.n[i]] || !age[e.a0[i]]) continue;
    rows[e.src[i]].hires++;
    rows[e.src[i]].resigned += e.fy[i];
  }
  const r = b.reqs;
  for (let i = 0; i < r.s.length; i++) {
    if (!site[r.s[i]]) continue;
    rows[r.src[i]].offers += r.o[i];
    rows[r.src[i]].accepted += r.a[i];
  }
  return rows;
}

export function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, c) => a - c), h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}

export function fillRows(b: Bundle, filters: Filter[]) {
  const site = siteMask(b, filters), src = indexSet(SOURCES, valuesOf(filters, "source"));
  const r = b.reqs;
  return FAMILIES.map((family, k) => {
    const d = r.d.filter((x, i) => x >= 0 && r.f[i] === k && site[r.s[i]] && src[r.src[i]]);
    return { family, n: d.length, median: median(d) };
  });
}

export const EXIT_BANDS = [
  { label: "First 3 months", lo: 0, hi: 91 }, { label: "3 to 6 months", lo: 91, hi: 182 },
  { label: "6 to 12 months", lo: 182, hi: 365 }, { label: "1 to 2 years", lo: 365, hi: 730 },
  { label: "Over 2 years", lo: 730, hi: Infinity },
];
/** How long voluntary leavers had been with the company, in days served. */
export function exitBands(b: Bundle, filters: Filter[]) {
  const site = siteMask(b, filters), e = b.employees;
  const src = indexSet(SOURCES, valuesOf(filters, "source")), gen = indexSet(GENDERS, valuesOf(filters, "gender"));
  const shift = indexSet(SHIFTS, valuesOf(filters, "shift")), age = indexSet(AGES, valuesOf(filters, "age"));
  const reason = indexSet(REASONS, valuesOf(filters, "reason"));
  const n = EXIT_BANDS.map(() => 0);
  for (let i = 0; i < e.s.length; i++) {
    if (e.lm[i] < 0 || !site[e.s[i]] || !src[e.src[i]] || !gen[e.g[i]] || !shift[shiftAt(e, i, e.lm[i])] || !reason[e.r[i]]) continue;
    if (!age[e.lm[i] >= e.ac[i] ? e.a1[i] : e.a0[i]]) continue;
    n[EXIT_BANDS.findIndex((x) => e.d[i] >= x.lo && e.d[i] < x.hi)]++;
  }
  const total = sum(n);
  return { total, bands: EXIT_BANDS.map((x, i) => ({ ...x, n: n[i], share: total ? (100 * n[i]) / total : NaN })), firstYear: total ? (100 * (n[0] + n[1] + n[2])) / total : NaN };
}

// ---------------------------------------------------------------- absence
export type AbsenceRow = { type: string; shift: string; label: string; q: number[]; all: number };
const ABS_ROWS: [string, number, string][] = [
  ["Distribution Centre", 1, "Distribution, night"], ["Contact Centre", 0, "Contact centre"],
  ["Distribution Centre", 0, "Distribution, day"], ["Store", 0, "Stores"], ["Head Office", 0, "Head office"],
];
export function absenceRows(b: Bundle, filters: Filter[]): { rows: AbsenceRow[]; company: number } {
  // The panel's own dimensions stay visible (dimmed by the caller); region, format and site narrow it.
  const site = siteMask(b, without(filters, ["site_type"]));
  const own = siteMask(b, filters), shift = indexSet(SHIFTS, valuesOf(filters, "shift"));
  const pct = (cells: number[][]) => {
    const av = sum(cells.map((c) => c[4]));
    return av ? (100 * sum(cells.map((c) => c[3]))) / av : NaN;
  };
  const live = b.absence.filter((c) => site[c[0]]);
  return {
    rows: ABS_ROWS.map(([type, n, label]) => {
      const mine = live.filter((c) => b.sites[c[0]].type === type && c[1] === n);
      return { type, shift: SHIFTS[n], label, q: [1, 2, 3, 4].map((k) => pct(mine.filter((c) => c[2] === k))), all: pct(mine) };
    }),
    company: pct(b.absence.filter((c) => own[c[0]] && shift[c[1]])),
  };
}

// ---------------------------------------------------------------- pay gap
export type GradeRow = { grade: number; men: number; women: number; menShare: number; womenShare: number; gap: number };
export function payGap(b: Bundle, filters: Filter[]) {
  const f = without(filters, ["gender", "reason"]);
  const site = siteMask(b, f), src = indexSet(SOURCES, valuesOf(f, "source"));
  const shift = indexSet(SHIFTS, valuesOf(f, "shift")), age = indexSet(AGES, valuesOf(f, "age"));
  const e = b.employees, SNAP = b.months.findIndex((m) => m.ym === "2026-04");
  const pay: [number[][], number[][]] = [[], []];
  for (let g = 0; g <= 8; g++) { pay[0].push([]); pay[1].push([]); }
  for (let i = 0; i < e.s.length; i++) {
    if (!e.pay[i] || !site[e.s[i]] || !src[e.src[i]] || !shift[shiftAt(e, i, PAY_MONTH)]) continue;
    if (!age[SNAP >= e.ac[i] ? e.a1[i] : e.a0[i]]) continue;
    pay[e.g[i]][e.gr[i]].push(e.pay[i] / 100);
  }
  const gapOf = (m: number[], w: number[]) => (m.length && w.length ? (100 * (median(m) - median(w))) / median(m) : NaN);
  const men = pay[0].flat(), women = pay[1].flat();
  const rows: GradeRow[] = [1, 2, 3, 4, 5, 6, 7].map((g) => ({
    grade: g, men: pay[0][g].length, women: pay[1][g].length,
    menShare: men.length ? (100 * pay[0][g].length) / men.length : 0,
    womenShare: women.length ? (100 * pay[1][g].length) / women.length : 0,
    // Medians for fewer than ten of either sex are not reported.
    gap: Math.min(pay[0][g].length, pay[1][g].length) >= MIN_RESPONSES ? gapOf(pay[0][g], pay[1][g]) : NaN,
  }));
  return { rows, gap: gapOf(men, women), men: men.length, women: women.length };
}

// ---------------------------------------------------------------- survey
export type WaveRow = { wave: string; n: number; enps: number; rota: number; pay: number; career: number };
const score = (n: number, up: number, down: number) => (n ? (100 * (up - down)) / n : NaN);
export function waves(b: Bundle, filters: Filter[], types?: string[]): WaveRow[] {
  const site = siteMask(b, types ? [] : filters, types ?? ["Store"]);
  return WAVES.map((wave, w) => {
    const rs = b.survey.filter((r) => r[1] === w && site[r[0]]);
    const t = (k: number) => sum(rs.map((r) => r[k]));
    const n = t(2);
    return { wave, n, enps: score(n, t(3), t(4)), rota: t(5) / n, pay: t(6) / n, career: t(7) / n };
  });
}
/** Store eNPS in October 2025 against voluntary turnover in the six months after it. */
export function enpsVsTurnover(b: Bundle) {
  const from = b.months.findIndex((m) => m.ym === "2025-11");
  const ms = [0, 1, 2, 3, 4, 5].map((k) => from + k);
  const bySite = tally(b, [], { group: "site" });
  return b.survey
    .filter((r) => r[1] === 1 && r[2] >= MIN_RESPONSES && b.sites[r[0]].type === "Store")
    .map((r) => ({ site: b.sites[r[0]], n: r[2], enps: score(r[2], r[3], r[4]), after: rate(bySite[r[0]], ms) }));
}

// ---------------------------------------------------------------- formatting
export const f1 = (n: number) => (Number.isFinite(n) ? n.toFixed(1) : "n/a");
export const pct1 = (n: number) => (Number.isFinite(n) ? `${n.toFixed(1)}%` : "n/a");
export const pct0 = (n: number) => (Number.isFinite(n) ? `${n.toFixed(0)}%` : "n/a");
export const signed1 = (n: number) => (Number.isFinite(n) ? `${n < 0 ? "\u2212" : "+"}${Math.abs(n).toFixed(1)}` : "n/a");
export const signed0 = (n: number) => (Number.isFinite(n) ? `${n < 0 ? "\u2212" : "+"}${Math.abs(n).toFixed(0)}` : "n/a");
export const gbp2 = (n: number) => `£${n.toFixed(2)}`;
export const int = (n: number) => n.toLocaleString("en-GB");
export const shortQ = (q: string) => `${q.slice(5)} ${q.slice(2, 4)}`;

/** Store colleagues who left over career progression after the Reset, and how many had served under a year. */
export function careerEarly(b: Bundle) {
  const e = b.employees, post = new Set(monthsOf(b, "Post-Reset"));
  let n = 0, early = 0;
  for (let i = 0; i < e.s.length; i++) {
    if (e.r[i] !== CAREER || !post.has(e.lm[i]) || b.sites[e.s[i]].type !== "Store") continue;
    n++;
    if (e.d[i] < 365) early++;
  }
  return { n, share: n ? (100 * early) / n : NaN };
}

/** True when every selected site took part in the Reset, so comparing it with the other sites is fair. */
export const storesOnly = (b: Bundle, f: Filter[]) => siteMask(b, f, ["Store"]).every((on, i) => !on || b.sites[i].type === "Store");
export const minus = (s: string) => s.replace("-", "\u2212");
