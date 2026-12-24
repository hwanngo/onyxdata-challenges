/**
 * Charts for 2026/12. Hand-rolled SVG drawn at the panel's real width, so text never scales with the
 * chart. Colour means reason-for-leaving and nothing else; every other distinction is shape or label.
 */
import { For, Show, createMemo, createSignal, onCleanup, onMount, type JSX } from "solid-js";
import { filters, isActive, spreadLabels, toggle, wilson } from "@onyxdata/dna-kit";
import {
  AGES, CAREER, COMPARISON, HOURS, PAY, REASONS, SOURCES, f1, gbp2, int, monthsOf, pct0, pct1, quarters, rate, shortQ,
  signed0, siteScoped, tally, valuesOf, type AbsenceRow, type Bundle, type Field, type GradeRow, type SourceRow, type Tally,
  type WaveRow, enpsVsTurnover, headcountMonths, leavers,
} from "./data";

/** Draws at the container's measured width; the poster passes explicit sizes through CSS. */
export function Fit(props: { h: number; children: (w: number, h: number) => JSX.Element }) {
  let el!: HTMLDivElement;
  const [w, setW] = createSignal(0);
  onMount(() => {
    const read = () => setW(Math.round(el.clientWidth));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    onCleanup(() => ro.disconnect());
  });
  return <div ref={el} class="fit" style={{ height: `${props.h}px` }}><Show when={w() > 0}>{props.children(w(), props.h)}</Show></div>;
}

/** One tab stop per chart; arrow keys, Home and End move between marks. */
const roving = (ev: KeyboardEvent & { currentTarget: SVGSVGElement }) => {
  const marks = [...ev.currentTarget.querySelectorAll<SVGGElement>(".mark")];
  const i = marks.indexOf(document.activeElement as unknown as SVGGElement);
  if (i < 0) return;
  const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: marks.length - 1 }[ev.key];
  if (to === undefined) return;
  ev.preventDefault();
  marks[Math.max(0, Math.min(marks.length - 1, to))]?.focus();
};
const anyActive = (field: Field) => valuesOf(filters(), field).length > 0;
const dim = (field: Field, v: string) => anyActive(field) && !isActive(field, v);

function Mark(props: {
  label: string; field?: Field; value?: string; first?: boolean; onPick?: () => void; children: JSX.Element;
}) {
  const pick = () => (props.onPick ? props.onPick() : toggle(props.field!, props.value!));
  return (
    <g
      class="mark" classList={{ "is-dim": !!props.field && dim(props.field, props.value!) }}
      role="button" tabindex={props.first ? 0 : -1} aria-label={props.label}
      aria-pressed={props.field ? isActive(props.field, props.value!) : undefined}
      onClick={pick}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } }}
    >
      <title>{props.label}</title>
      {props.children}
    </g>
  );
}
function Svg(props: { w: number; h: number; label: string; children: JSX.Element }) {
  return <svg width={props.w} height={props.h} viewBox={`0 0 ${props.w} ${props.h}`} role="group" aria-label={props.label} onKeyDown={roving}>{props.children}</svg>;
}
const Halo = (p: { x: number; y: number; w: number; h: number }) => (
  <rect class="mark__halo" x={p.x} y={p.y} width={Math.max(0, p.w)} height={Math.max(0, p.h)} rx="4" fill="transparent" />
);

export const REST = REASONS.map((_, i) => i).filter((i) => ![PAY, HOURS, CAREER].includes(i));
export const LAYERS = [
  { key: "career", label: "Career progression", short: "Career", idx: [CAREER], fill: "var(--career)", reason: REASONS[CAREER] },
  { key: "rest", label: "Every other reason", short: "Other", idx: REST, fill: "var(--rest)", reason: undefined },
  { key: "hours", label: "Hours and scheduling", short: "Hours", idx: [HOURS], fill: "var(--hours)", reason: REASONS[HOURS] },
  { key: "pay", label: "Pay", short: "Pay", idx: [PAY], fill: "var(--pay)", reason: REASONS[PAY] },
] as const;

// ================================================================ signature
export function MissingLayers(props: { b: Bundle; own: Tally; ctl: Tally; w: number; h: number; big: boolean; subject: string }) {
  const Q = createMemo(() => quarters(props.b));
  const pre = createMemo(() => rate(props.own, monthsOf(props.b, "Pre-Reset")));
  const data = createMemo(() => Q().map((q) => ({
    ...q, total: rate(props.own, q.months), ctl: rate(props.ctl, q.months),
    parts: LAYERS.map((l) => rate(props.own, q.months, [...l.idx])),
  })));
  const fs = () => (props.big ? 19 : 13);
  const m = () => ({ l: props.big ? 52 : 36, r: props.big ? 190 : 8, t: props.big ? 40 : 34, b: props.big ? 58 : 46 });
  const max = createMemo(() => Math.max(20, ...data().flatMap((d) => [d.total, d.ctl]).filter(Number.isFinite), pre() || 0) * 1.06);
  const step = () => (props.w - m().l - m().r) / Q().length;
  const bw = () => step() * 0.74;
  const x = (i: number) => m().l + i * step() + (step() - bw()) / 2;
  const y = (v: number) => m().t + (1 - (v || 0) / max()) * (props.h - m().t - m().b);
  const firstPost = () => Q().findIndex((q) => q.p === "Post-Reset");
  const firstTrans = () => Q().findIndex((q) => q.p === "Transition");
  const ticks = () => [10, 20, 30, 40, 50, 60, 80, 100].filter((t) => t < max() && (max() < 70 || t % 20 === 0));
  /** The total sits on its column, or above the comparison marker when that marker would cover it. */
  const totalY = (d: { total: number; ctl: number }) => {
    const base = y(d.total) - 7, mark = y(d.ctl), pad = props.big ? 12 : 8;
    return mark < base + pad && mark > base - fs() * 0.75 - (props.big ? 9 : 6) ? mark - pad : base;
  };
  const ctlPath = () => data().map((d, i) => `${i ? "L" : "M"}${x(i) + bw() / 2},${y(d.ctl)}`).join("");
  return (
    <Svg w={props.w} h={props.h} label="Voluntary leavers by quarter and reason">
      <g aria-hidden="true">
        <For each={ticks()}>{(t) => <><line class="grid" x1={m().l} x2={props.w - m().r} y1={y(t)} y2={y(t)} /><text class="t-muted" x={m().l - 8} y={y(t) + fs() * 0.35} text-anchor="end" font-size={`${fs()}`}>{t}</text></>}</For>
        <rect x={m().l + firstTrans() * step()} y={m().t - fs() - 8} width={step()} height={props.h - m().b - m().t + fs() + 8} fill="var(--bg-sunken)" />
        <text x={m().l + (firstTrans() + 0.5) * step()} y={m().t - 10} text-anchor="middle" font-size={`${fs()}`} font-weight="700">{props.big ? "Reset rollout" : "Rollout"}</text>
        <text class="t-muted" x={m().l} y={m().t - 10} font-size={`${fs()}`}>Before</text>
        <text class="t-muted" x={props.w - m().r} y={m().t - 10} text-anchor="end" font-size={`${fs()}`}>After</text>
      </g>
      <For each={data()}>{(d, i) => {
        const tops = () => { let a = 0; return d.parts.map((p) => { const lo = a; a += p || 0; return [lo, a] as const; }); };
        return (
          <g>
            <Show when={i() >= firstTrans() && Number.isFinite(pre())}>
              <rect aria-hidden="true" class="ghost" x={x(i())} y={y(pre())} width={bw()} height={Math.max(0, y(d.total) - y(pre()))} />
            </Show>
            <For each={LAYERS}>{(l, k) => {
              const g = () => ({ x: x(i()), y: y(tops()[k()][1]), w: bw(), h: Math.max(0, y(tops()[k()][0]) - y(tops()[k()][1])) });
              const body = <><rect x={g().x} y={g().y} width={g().w} height={Math.max(0, g().h - 1.5)} fill={l.fill} /><Halo {...g()} />
                <Show when={l.key === "career" && !anyActive("reason") && g().h > fs() * 1.2 && bw() > fs() * 2.2}><text x={g().x + bw() / 2} y={g().y + g().h / 2 + fs() * 0.35} text-anchor="middle" font-size={`${fs()}`} font-weight="700" style={{ fill: "var(--ink-inverse)" }}>{f1(d.parts[k()])}</text></Show>
                <Show when={i() === 0 && l.key !== "career" && g().h > fs() * 1.4 && bw() > 56}><text aria-hidden="true" x={g().x + bw() / 2} y={g().y + g().h / 2 + fs() * 0.35 + (Math.abs(y(d.ctl) - g().y - g().h / 2) < fs() * 1.4 ? Math.sign(g().y + g().h / 2 - y(d.ctl)) * fs() * 0.7 : 0)} text-anchor="middle" font-size={`${fs()}`} font-weight="700" style={{ fill: "var(--ink-inverse)" }}>{l.short}</text></Show></>;
              return l.reason
                ? <Mark first={i() === 0 && k() === 0} field="reason" value={l.reason} label={`${d.q}, ${l.label}: ${f1(d.parts[k()])} per 100 a year`}>{body}</Mark>
                : <g><title>{`${d.q}, ${l.label}: ${f1(d.parts[k()])} per 100 a year`}</title>{body}</g>;
            }}</For>
            <text aria-hidden="true" class="t-muted" x={x(i()) + bw() / 2} y={props.h - m().b + fs() + 7} text-anchor="middle" font-size={`${props.w < 520 ? 11 : fs()}`}>{props.w < 520 ? d.q.slice(5) : shortQ(d.q)}</text>
          </g>
        );
      }}</For>
      <g aria-hidden="true">
        <path d={ctlPath()} fill="none" stroke="var(--bg-raised)" stroke-width={props.big ? 9 : 6} />
        <path d={ctlPath()} fill="none" stroke="var(--ink)" stroke-width={props.big ? 3.5 : 2.5} />
        <For each={data()}>{(d, i) => <circle cx={x(i()) + bw() / 2} cy={y(d.ctl)} r={props.big ? 7 : 4} fill="var(--bg-raised)" stroke="var(--ink)" stroke-width={props.big ? 3.5 : 2.5} />}</For>
        <For each={data()}>{(d, i) => <text class="t-over" x={x(i()) + bw() / 2} y={totalY(d)} text-anchor="middle" font-size={`${fs() + 1}`} font-weight="700">{props.w < 520 ? Math.round(d.total) || "" : f1(d.total)}</text>}</For>
        <text class="t-muted" x={m().l} y={props.h - 6} font-size={`${fs()}`}>Voluntary leavers per 100 colleagues, annualised</text>
        <Show when={props.big}>
          <text x={props.w - m().r + 14} y={y(data()[10].ctl) - 4} font-size={`${fs()}`} font-weight="700">Sites outside</text>
          <text x={props.w - m().r + 14} y={y(data()[10].ctl) + 19} font-size={`${fs()}`} font-weight="700">the Reset</text>
          <text x={props.w - m().r + 14} y={y(pre()) + 6} font-size={`${fs()}`} font-weight="700">Pre-Reset</text>
          <text x={props.w - m().r + 14} y={y(pre()) + 29} font-size={`${fs()}`} font-weight="700">average {f1(pre())}</text>
        </Show>
        <Show when={firstPost() < 0}><text>no data</text></Show>
      </g>
    </Svg>
  );
}

// ================================================================ reasons
export function ReasonShift(props: { b: Bundle; own: Tally; w: number; h: number; big: boolean }) {
  const rows = createMemo(() => REASONS.map((r, i) => ({
    r, i, pre: rate(props.own, monthsOf(props.b, "Pre-Reset"), [i]), post: rate(props.own, monthsOf(props.b, "Post-Reset"), [i]),
  })).sort((a, c) => c.pre - a.pre));
  const fs = () => (props.big ? 18 : 13);
  const l = () => (props.big ? 212 : 152), r = () => (props.big ? 118 : 88), t = () => fs() + 12;
  const max = createMemo(() => Math.max(1, ...rows().flatMap((d) => [d.pre, d.post]).filter(Number.isFinite)));
  const x = (v: number) => l() + ((v || 0) / max()) * (props.w - l() - r() - 10);
  const rh = () => (props.h - t()) / rows().length;
  const fill = (i: number) => (i === PAY ? "var(--pay)" : i === HOURS ? "var(--hours)" : i === CAREER ? "var(--career)" : "var(--rest)");
  return (
    <Svg w={props.w} h={props.h} label="Leaving reasons before and after">
      <g aria-hidden="true" font-size={`${fs()}`}>
        <circle cx={l() + 6} cy={fs() * 0.6} r={fs() * 0.36} fill="var(--bg-raised)" stroke="var(--ink)" stroke-width="2" /><text class="t-muted" x={l() + 18} y={fs()}>before</text>
        <circle cx={l() + fs() * 6} cy={fs() * 0.6} r={fs() * 0.42} fill="var(--ink)" /><text class="t-muted" x={l() + fs() * 6 + 12} y={fs()}>after</text>
      </g>
      <For each={rows()}>{(d, i) => {
        const cy = () => t() + rh() * (i() + 0.5);
        return (
          <Mark first={i() === 0} field="reason" value={d.r} label={`${d.r}: ${f1(d.pre)} per 100 before, ${f1(d.post)} after`}>
            <Halo x={0} y={cy() - rh() / 2 + 1} w={props.w} h={rh() - 2} />
            <text x={l() - 12} y={cy() + fs() * 0.35} text-anchor="end" font-size={`${fs()}`} font-weight={d.i === CAREER ? 700 : 400}>{d.r}</text>
            <line x1={x(d.pre)} x2={x(d.post)} y1={cy()} y2={cy()} stroke={fill(d.i)} stroke-width={props.big ? 9 : 6} />
            <circle cx={x(d.pre)} cy={cy()} r={props.big ? 8 : 5.5} fill="var(--bg-raised)" stroke={fill(d.i)} stroke-width="3" />
            <circle cx={x(d.post)} cy={cy()} r={props.big ? 9.5 : 6.5} fill={fill(d.i)} />
            <text class="t-num" x={props.w - 4} y={cy() + fs() * 0.35} text-anchor="end" font-size={`${fs()}`} font-weight={d.i === CAREER ? 700 : 400}>{f1(d.pre)} → {f1(d.post)}</text>
          </Mark>
        );
      }}</For>
    </Svg>
  );
}

// ================================================================ pay step (evidence, all stores)
export function StepUp(props: { b: Bundle; w: number; h: number; big: boolean }) {
  const d = () => props.b.ladder;
  const fs = () => (props.big ? 18 : 13);
  const m = () => ({ l: 6, r: props.big ? 74 : 56, t: fs() + 14, b: fs() + 14 });
  const lo = createMemo(() => Math.min(...d().map((p) => p.g1)) - 0.3), hi = createMemo(() => Math.max(...d().map((p) => p.g3)) + 0.3);
  const x = (i: number) => m().l + (i / (d().length - 1)) * (props.w - m().l - m().r);
  const y = (v: number) => m().t + (1 - (v - lo()) / (hi() - lo())) * (props.h - m().t - m().b);
  const path = (k: "g1" | "g3") => d().map((p, i) => (i ? `H${x(i)}V${y(p[k])}` : `M${x(0)},${y(p[k])}`)).join("");
  const at = (ym: string) => d().findIndex((p) => p.ym === ym);
  const marks = () => [at("2024-01"), at("2025-03"), at("2025-04"), d().length - 1];
  return (
    <Svg w={props.w} h={props.h} label="Entry and team-leader pay in stores">
      <g aria-hidden="true">
        <path d={path("g3")} fill="none" stroke="var(--ink)" stroke-width={props.big ? 4 : 2.5} />
        <path d={path("g1")} fill="none" stroke="var(--ink)" stroke-width={props.big ? 4 : 2.5} stroke-dasharray="2 0" />
        <For each={marks()}>{(i, k) => <>
          <line x1={x(i)} x2={x(i)} y1={y(d()[i].g3) + 3} y2={y(d()[i].g1) - 3} stroke="var(--career)" stroke-width={props.big ? 5 : 3} />
          <text x={x(i) + (k() === 1 ? -9 : 9)} y={(y(d()[i].g1) + y(d()[i].g3)) / 2 + (k() === 1 ? 0 : fs() * 0.7)} text-anchor={k() === 1 ? "end" : "start"} font-size={`${fs() + 2}`} font-weight="700" style={{ fill: "var(--career)" }}>{gbp2(d()[i].g3 - d()[i].g1)}</text>
        </>}</For>
        <text x={x(d().length - 1) - 4} y={y(d()[d().length - 1].g3) - 11} text-anchor="end" font-size={`${fs()}`} font-weight="700">Team leader {gbp2(d()[d().length - 1].g3)}</text>
        <text x={x(d().length - 1) - 4} y={y(d()[at("2025-05")].g1) + fs() + 9} text-anchor="end" font-size={`${fs()}`} font-weight="700">Entry grade {gbp2(d()[d().length - 1].g1)}</text>
        <For each={[["2024-01", "Jan 24", "start"], ["2025-04", "Apr 25", "middle"], ["2026-09", "Sep 26", "end"]] as const}>{(t) => <text class="t-muted" x={x(at(t[0]))} y={props.h - 3} text-anchor={t[2]} font-size={`${fs()}`}>{t[1]}</text>}</For>
      </g>
    </Svg>
  );
}

// ================================================================ stores: region -> store drill
export type RegionRow = { region: string; stores: { name: string; pre: number; post: number }[]; pre: number; post: number };
export function StoreStrip(props: { rows: RegionRow[]; w: number; h: number; big: boolean; onRegion: (r: string) => void }) {
  const fs = () => (props.big ? 15 : 13);
  const l = () => (props.big ? 172 : 158), r = () => (props.big ? 52 : 44), b = () => fs() + 12;
  const max = createMemo(() => Math.max(10, ...props.rows.flatMap((d) => d.stores.map((s) => s.post)).filter(Number.isFinite)) * 1.03);
  const x = (v: number) => l() + (v / max()) * (props.w - l() - r() - 14);
  const rh = () => (props.h - b()) / props.rows.length;
  return (
    <Svg w={props.w} h={props.h} label="Store turnover by region after the Reset">
      <g aria-hidden="true"><For each={[0, 20, 40, 60].filter((t) => t < max())}>{(t) => <><line class="grid" x1={x(t)} x2={x(t)} y1={0} y2={props.h - b()} /><text class="t-muted" x={x(t)} y={props.h - 3} text-anchor="middle" font-size={`${fs()}`}>{t}</text></>}</For></g>
      <For each={props.rows}>{(d, i) => {
        const cy = () => rh() * (i() + 0.5);
        return (
          <Mark first={i() === 0} onPick={() => props.onRegion(d.region)} label={`${d.region}: ${f1(d.post)} per 100 after, ${f1(d.pre)} before, ${d.stores.length} stores. Open stores`}>
            <Halo x={0} y={cy() - rh() / 2 + 1} w={props.w} h={rh() - 2} />
            <text x={l() - 10} y={cy() + fs() * 0.35} text-anchor="end" font-size={`${fs()}`}>{d.region === "Yorkshire and The Humber" ? "Yorkshire & Humber" : d.region}</text>
            <For each={d.stores}>{(s) => <circle cx={x(s.post)} cy={cy()} r={props.big ? 6.5 : 5} fill="var(--bg-raised)" stroke="var(--ink-muted)" stroke-width="2"><title>{`${s.name}: ${f1(s.post)}`}</title></circle>}</For>
            <rect x={x(d.post) - 2.5} y={cy() - rh() * 0.36} width="5" height={rh() * 0.72} fill="var(--ink)" />
            <text class="t-num" x={props.w - 4} y={cy() + fs() * 0.35} text-anchor="end" font-size={`${fs()}`} font-weight="700">{f1(d.post)}</text>
          </Mark>
        );
      }}</For>
    </Svg>
  );
}
export function StoreDumbbells(props: { rows: RegionRow["stores"]; w: number; h: number; onStore: (s: string) => void }) {
  const l = 148, r = 96, t = 24;
  const max = createMemo(() => Math.max(10, ...props.rows.flatMap((d) => [d.pre, d.post]).filter(Number.isFinite)));
  const x = (v: number) => l + ((v || 0) / max()) * (props.w - l - r - 12);
  const rh = () => Math.min(40, (props.h - t) / Math.max(1, props.rows.length));
  return (
    <Svg w={props.w} h={props.h} label="Stores in this region, before and after">
      <text aria-hidden="true" class="t-muted" x={l} y={14} font-size={`${13}`}>hollow = before, solid = after</text>
      <For each={props.rows}>{(d, i) => {
        const cy = () => t + rh() * (i() + 0.5);
        return (
          <Mark first={i() === 0} onPick={() => props.onStore(d.name)} label={`${d.name}: ${f1(d.pre)} before, ${f1(d.post)} after. Filter to this store`}>
            <Halo x={0} y={cy() - rh() / 2 + 1} w={props.w} h={rh() - 2} />
            <g classList={{ "is-dim": dim("site", d.name) }}>
              <text x={l - 10} y={cy() + 5} text-anchor="end" font-size={`${13}`}>{d.name}</text>
              <line x1={x(d.pre)} x2={x(d.post)} y1={cy()} y2={cy()} stroke="var(--ink-muted)" stroke-width="3" />
              <circle cx={x(d.pre)} cy={cy()} r="5" fill="var(--bg-raised)" stroke="var(--ink)" stroke-width="2.5" />
              <circle cx={x(d.post)} cy={cy()} r="6" fill="var(--ink)" />
              <text class="t-num" x={props.w - 4} y={cy() + 5} text-anchor="end" font-size={`${13}`}>{f1(d.pre)} → {f1(d.post)}</text>
            </g>
          </Mark>
        );
      }}</For>
    </Svg>
  );
}

// ================================================================ hiring
export function Hiring(props: { rows: SourceRow[]; w: number; h: number; big: boolean }) {
  const fs = () => (props.big ? 17 : 13);
  const l = () => (props.big ? 172 : 136), acc = () => (props.big ? 92 : 74), t = () => fs() * 2 + 14;
  const span = createMemo(() => {
    const ci = props.rows.filter((d) => d.hires > 0).flatMap((d) => wilson(d.resigned, d.hires));
    return [Math.min(10, ...ci), Math.max(60, ...ci)] as const;
  });
  const x = (v: number) => l() + 4 + ((v - span()[0]) / (span()[1] - span()[0])) * (props.w - l() - acc() - fs() * 3);
  const rh = () => (props.h - t()) / props.rows.length;
  return (
    <Svg w={props.w} h={props.h} label="First-year resignation and offer acceptance by source">
      <g aria-hidden="true" font-size={`${fs()}`}>
        <text class="t-muted" x={l()} y={fs()}>Resign in first year</text>
        <text class="t-muted" x={props.w - 4} y={fs()} text-anchor="end">Offers</text>
        <text class="t-muted" x={props.w - 4} y={fs() * 2 + 2} text-anchor="end">accepted</text>
        <text class="t-muted" x={l()} y={fs() * 2 + 2}>bar = 95% interval</text>{/* prose-number-ok: I6 - Wilson interval level, analysis/insights.md */}
      </g>
      <For each={props.rows}>{(d, i) => {
        const cy = () => t() + rh() * (i() + 0.5);
        const v = () => (100 * d.resigned) / d.hires, a = () => (100 * d.accepted) / d.offers;
        const ci = () => wilson(d.resigned, Math.max(1, d.hires));
        return (
          <Mark first={i() === 0} field="source" value={d.source} label={`${d.source}: ${pct1(v())} of ${d.hires} hires resigned in their first year; ${pct1(a())} of offers accepted`}>
            <Halo x={0} y={cy() - rh() / 2 + 1} w={props.w} h={rh() - 2} />
            <text x={l() - 10} y={cy() - 1} text-anchor="end" font-size={`${fs()}`} font-weight="600">{d.source}</text>
            <text class="t-muted" x={l() - 10} y={cy() + fs() - 1} text-anchor="end" font-size={`${fs() - 2}`}>{int(d.hires)} hires</text>
            <Show when={d.hires > 0}>
              <line x1={x(ci()[0])} x2={x(ci()[1])} y1={cy()} y2={cy()} stroke="var(--rest)" stroke-width={props.big ? 9 : 7} />
              <rect x={x(v()) - 2.5} y={cy() - fs() * 0.7} width="5" height={fs() * 1.4} fill="var(--ink)" />
              <text class="t-num" x={x(ci()[1]) + 9} y={cy() + fs() * 0.35} font-size={`${fs()}`} font-weight="700">{pct0(v())}</text>
            </Show>
            <text class="t-num" x={props.w - 4} y={cy() + fs() * 0.35} text-anchor="end" font-size={`${fs()}`}>{pct0(a())}</text>
          </Mark>
        );
      }}</For>
    </Svg>
  );
}

/** Plain horizontal bars, used for age bands, exit timing and time to fill. */
export function Bars(props: {
  rows: { label: string; v: number; text: string; field?: Field; aria: string }[]; w: number; h: number; big: boolean; name: string; left?: number;
}) {
  const fs = () => (props.big ? 18 : 13);
  const l = () => props.left ?? (props.big ? 112 : 96);
  const max = createMemo(() => Math.max(1, ...props.rows.map((d) => d.v).filter(Number.isFinite)));
  const rh = () => props.h / props.rows.length;
  return (
    <Svg w={props.w} h={props.h} label={props.name}>
      <For each={props.rows}>{(d, i) => {
        const y = () => rh() * i(), len = () => ((d.v || 0) / max()) * (props.w - l() - fs() * 4);
        const body = <>
          <Halo x={0} y={y() + 1} w={props.w} h={rh() - 2} />
          <text x={l() - 10} y={y() + rh() / 2 + fs() * 0.35} text-anchor="end" font-size={`${fs()}`}>{d.label}</text>
          <rect x={l()} y={y() + rh() * 0.2} width={len()} height={rh() * 0.6} fill="var(--ink-muted)" />
          <text class="t-num" x={l() + len() + 8} y={y() + rh() / 2 + fs() * 0.35} font-size={`${fs()}`} font-weight="700">{d.text}</text>
        </>;
        return d.field ? <Mark first={i() === 0} field={d.field} value={d.label} label={d.aria}>{body}</Mark> : <g><title>{d.aria}</title>{body}</g>;
      }}</For>
    </Svg>
  );
}

// ================================================================ absence
export function AbsenceGrid(props: { rows: AbsenceRow[]; company: number; w: number; h: number; big: boolean; onPick: (r: AbsenceRow) => void }) {
  const fs = () => (props.big ? 17 : 13);
  const l = () => (props.big ? 166 : 132), t = () => fs() + 12;
  const cw = () => (props.w - l()) / 5, rh = () => (props.h - t()) / props.rows.length;
  const MAX = 7.1;
  // Size, not colour, carries magnitude: the square's area is proportional to the rate.
  const tight = () => cw() < 60;
  const side = (v: number) => Math.sqrt((v || 0) / MAX) * (tight() ? Math.min(cw() * 0.7, rh() * 0.5) : Math.min(cw() * 0.5, rh() * 0.86));
  const off = (r: AbsenceRow) => dim("site_type", r.type) || dim("shift", r.shift);
  return (
    <Svg w={props.w} h={props.h} label="Sickness absence by site, shift and quarter">
      <g aria-hidden="true" font-size={`${fs()}`}><For each={["Q1", "Q2", "Q3", "Q4", "All"]}>{(q, k) => <text class="t-muted" x={l() + cw() * (k() + 0.5)} y={fs()} text-anchor="middle">{q}</text>}</For></g>
      <For each={props.rows}>{(d, i) => {
        const cy = () => t() + rh() * (i() + 0.5);
        return (
          <Mark first={i() === 0} onPick={() => props.onPick(d)} label={`${d.label}: ${pct1(d.all)} of available days lost; by quarter ${d.q.map(pct1).join(", ")}`}>
            <Halo x={0} y={cy() - rh() / 2 + 1} w={props.w} h={rh() - 2} />
            <g classList={{ "is-dim": off(d) }}>
              <text x={l() - 8} y={cy() + fs() * 0.35} text-anchor="end" font-size={`${fs()}`}>{d.label}</text>
              <For each={d.q}>{(v, k) => <>
                <rect x={l() + cw() * (k() + (tight() ? 0.5 : 0.27)) - side(v) / 2} y={cy() - side(v) / 2 - (tight() ? 9 : 0)} width={side(v)} height={side(v)} fill="var(--rest)" />
                <text class="t-num" x={l() + cw() * (k() + (tight() ? 0.5 : 0.57))} y={cy() + (tight() ? rh() * 0.25 + 8 : fs() * 0.35)} text-anchor={tight() ? "middle" : "start"} font-size={`${fs()}`}>{f1(v)}</text>
              </>}</For>
              <text class="t-num" x={l() + cw() * 4.5} y={cy() + fs() * 0.35} text-anchor="middle" font-size={`${fs() + 1}`} font-weight="700">{pct1(d.all)}</text>
            </g>
          </Mark>
        );
      }}</For>
    </Svg>
  );
}

// ================================================================ pay gap
export function GradeMirror(props: { rows: GradeRow[]; w: number; h: number; big: boolean }) {
  const fs = () => (props.big ? 16 : 13);
  const t = () => fs() + 10, gapW = () => (props.big ? 96 : 84), mid = () => (props.w - gapW()) / 2;
  const half = () => mid() - 22 - fs() * 2.8;
  const max = createMemo(() => Math.max(1, ...props.rows.flatMap((r) => [r.menShare, r.womenShare])));
  const rh = () => (props.h - t()) / props.rows.length;
  const side = (g: "Male" | "Female", first: boolean) => {
    const women = g === "Female", s = women ? -1 : 1;
    const v = (r: GradeRow) => (women ? r.womenShare : r.menShare);
    return (
      <Mark first={first} field="gender" value={g} label={`${women ? "Women" : "Men"} by grade: ${props.rows.map((r) => `G${r.grade} ${pct1(v(r))}`).join(", ")}`}>
        <Halo x={women ? 0 : mid() + 18} y={0} w={mid() - 18} h={props.h} />
        <text x={mid() + s * 22} y={fs()} text-anchor={women ? "end" : "start"} font-size={`${fs()}`} font-weight="700">{women ? "Women" : "Men"}</text>
        <For each={props.rows}>{(r, i) => {
          const len = () => (v(r) / max()) * half(), y = () => t() + rh() * i();
          return <>
            <rect x={women ? mid() - 22 - len() : mid() + 22} y={y() + rh() * 0.16} width={len()} height={rh() * 0.68} fill={women ? "var(--ink)" : "var(--bg-raised)"} stroke="var(--ink)" stroke-width="2" />
            <text class="t-num" x={mid() + s * (22 + len() + 7)} y={y() + rh() / 2 + fs() * 0.35} text-anchor={women ? "end" : "start"} font-size={`${fs()}`}>{pct0(v(r))}</text>
          </>;
        }}</For>
      </Mark>
    );
  };
  return (
    <Svg w={props.w} h={props.h} label="Where women and men sit by grade">
      {side("Female", true)}
      {side("Male", false)}
      <g aria-hidden="true" font-size={`${fs()}`}>
        <text class="t-muted" x={props.w - 4} y={fs()} text-anchor="end">Gap in grade</text>
        <For each={props.rows}>{(r, i) => <>
          <text x={mid()} y={t() + rh() * (i() + 0.5) + fs() * 0.35} text-anchor="middle" font-weight="700">G{r.grade}</text>
          <text class="t-num" x={props.w - 4} y={t() + rh() * (i() + 0.5) + fs() * 0.35} text-anchor="end">{Number.isFinite(r.gap) ? pct1(r.gap).replace("-", "\u2212") : "too few"}</text>
        </>}</For>
      </g>
    </Svg>
  );
}
export function GapLine(props: { b: Bundle; w: number; h: number; big: boolean }) {
  const d = () => props.b.paygap, fs = () => (props.big ? 16 : 13);
  const x = (i: number) => 4 + (i / (d().length - 1)) * (props.w - 8);
  const y = (v: number) => fs() + 10 + (1 - v / 7.5) * (props.h - fs() * 2 - 18);
  const at = (ym: string) => d().findIndex((p) => p.ym === ym);
  const path = () => d().map((p, i) => (i ? `H${x(i)}V${y(p.gap)}` : `M${x(0)},${y(p.gap)}`)).join("");
  return (
    <Svg w={props.w} h={props.h} label="Company median gender pay gap by month">
      <g aria-hidden="true" font-size={`${fs()}`}>
        <line class="axis" x1="4" x2={props.w - 4} y1={y(0)} y2={y(0)} />
        <path d={path()} fill="none" stroke="var(--ink)" stroke-width={props.big ? 4 : 2.5} />
        <For each={["2025-03", "2025-04", "2026-04"]}>{(m, k) => <text x={x(at(m)) + (k() ? 6 : -4)} y={y(d()[at(m)].gap) - 7} text-anchor={k() ? "start" : "end"} font-weight="700">{pct1(d()[at(m)].gap)}</text>}</For>
        <text class="t-muted" x={4} y={props.h - 2}>Jan 24</text><text class="t-muted" x={x(at("2025-04"))} y={props.h - 2} text-anchor="middle">Reset, Apr 25</text><text class="t-muted" x={props.w - 4} y={props.h - 2} text-anchor="end">Sep 26</text>
      </g>
    </Svg>
  );
}

// ================================================================ survey (live route)
export function EnpsScatter(props: { b: Bundle; w: number; h: number }) {
  const d = createMemo(() => enpsVsTurnover(props.b));
  const m = { l: 40, r: 12, t: 12, b: 44 };
  const xs = createMemo(() => d().map((p) => p.enps)), top = createMemo(() => Math.max(...d().map((p) => p.after)) * 1.05);
  const x = (v: number) => m.l + ((v - Math.min(...xs()) + 4) / (Math.max(...xs()) - Math.min(...xs()) + 8)) * (props.w - m.l - m.r);
  const y = (v: number) => m.t + (1 - v / top()) * (props.h - m.t - m.b);
  return (
    <Svg w={props.w} h={props.h} label="Store eNPS against later turnover">
      <g aria-hidden="true" font-size={`${13}`}>
        <For each={[0, 20, 40, 60, 80].filter((t) => t < top())}>{(t) => <><line class="grid" x1={m.l} x2={props.w - m.r} y1={y(t)} y2={y(t)} /><text class="t-muted" x={m.l - 8} y={y(t) + 4} text-anchor="end">{t}</text></>}</For>
        <For each={[-50, -25, 0, 25, 50].filter((t) => t >= Math.min(...xs()) && t <= Math.max(...xs()))}>{(t) => <text class="t-muted" x={x(t)} y={props.h - m.b + 18} text-anchor="middle">{signed0(t)}</text>}</For>
        <text class="t-muted" x={props.w - m.r} y={props.h - 6} text-anchor="end">Store eNPS, October 2025</text>
      </g>
      <For each={d()}>{(p, i) => (
        <Mark first={i() === 0} field="site" value={p.site.name} label={`${p.site.name}: eNPS ${signed0(p.enps)} from ${p.n} responses, then ${f1(p.after)} leavers per 100`}>
          <circle cx={x(p.enps)} cy={y(p.after)} r="12" fill="transparent" /><Halo x={x(p.enps) - 9} y={y(p.after) - 9} w={18} h={18} />
          <circle cx={x(p.enps)} cy={y(p.after)} r="5.5" fill="var(--bg-raised)" stroke="var(--ink)" stroke-width="2" />
        </Mark>
      )}</For>
    </Svg>
  );
}
export function WaveLines(props: { stores: WaveRow[]; others: WaveRow[]; w: number; h: number; subject: string }) {
  const m = { l: 40, r: 128, t: 16, b: 28 };
  const all = () => [...props.stores, ...props.others].map((r) => r.enps).filter(Number.isFinite);
  const lo = () => Math.min(-20, ...all()) - 5, hi = () => Math.max(20, ...all()) + 5;
  const x = (i: number) => m.l + 8 + (i / 2) * (props.w - m.l - m.r - 16), y = (v: number) => m.t + (1 - (v - lo()) / (hi() - lo())) * (props.h - m.t - m.b);
  const line = (rs: WaveRow[]) => rs.map((r, i) => `${i ? "L" : "M"}${x(i)},${y(r.enps || 0)}`).join("");
  const ends = () => spreadLabels([y(props.stores[2].enps || 0), y(props.others[2].enps || 0)], 18);
  return (
    <Svg w={props.w} h={props.h} label="eNPS by survey wave">
      <g aria-hidden="true" font-size={`${13}`}>
        <line class="axis" x1={m.l} x2={props.w - m.r} y1={y(0)} y2={y(0)} /><text class="t-muted" x={m.l - 8} y={y(0) + 4} text-anchor="end">0</text>
        <path d={line(props.others)} fill="none" stroke="var(--rest)" stroke-width="3" /><path d={line(props.stores)} fill="none" stroke="var(--ink)" stroke-width="3.5" />
        <For each={props.stores}>{(r, i) => <><circle cx={x(i())} cy={y(r.enps || 0)} r="5" fill="var(--ink)" /><text x={x(i())} y={y(r.enps || 0) + (i() ? -11 : 20)} text-anchor="middle" font-weight="700">{signed0(r.enps)}</text><text class="t-muted" x={x(i())} y={props.h - 6} text-anchor={i() === 0 ? "start" : "middle"}>{r.wave.replace("October 20", "Oct ").replace("June 20", "Jun ")}</text></>}</For>
        <text x={props.w - m.r + 6} y={ends()[0] + 4} font-weight="700">{props.subject}</text><text class="t-muted" x={props.w - m.r + 6} y={ends()[1] + 4}>Outside the Reset</text>
      </g>
    </Svg>
  );
}

// ---------------------------------------------------------------- rows used by more than one route
export function regionRows(b: Bundle): RegionRow[] {
  const pre = monthsOf(b, "Pre-Reset"), post = monthsOf(b, "Post-Reset");
  const f = filters().filter((x) => !["region", "site", "site_type"].includes(x.field));
  const t = tally(b, f, { group: "site" });
  const by = new Map<string, number[]>();
  b.sites.forEach((s, i) => { if (s.type === "Store") by.set(s.region, [...(by.get(s.region) ?? []), i]); });
  const pooled = (ix: number[], ms: number[]) => {
    const n = ix.reduce((a, i) => a + headcountMonths(t[i], ms), 0);
    return n ? (1200 * ix.reduce((a, i) => a + leavers(t[i], ms), 0)) / n : NaN;
  };
  return [...by].map(([region, ix]) => ({
    region, pre: pooled(ix, pre), post: pooled(ix, post),
    stores: ix.map((i) => ({ name: b.sites[i].name, pre: rate(t[i], pre), post: rate(t[i], post) }))
      .filter((s) => Number.isFinite(s.post)).sort((a, c) => c.post - a.post),
  })).filter((r) => r.stores.length).sort((a, c) => c.post - a.post);
}
export function ageRows(b: Bundle) {
  const all = b.months.map((_, i) => i);
  return tally(b, filters(), { group: "age", ignore: ["age"] }).map((t, i) => ({ label: AGES[i] as string, v: rate(t, all), t }));
}
export const controlTally = (b: Bundle) => tally(b, filters().filter((f) => !["site_type", "region", "store_format", "site"].includes(f.field)), { fallback: COMPARISON })[0];
export const ownTally = (b: Bundle, ignore: Field[] = []) => tally(b, filters(), { fallback: ["Store"], ignore })[0];
export { siteScoped, SOURCES };
