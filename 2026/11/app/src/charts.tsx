/**
 * Hand-rolled SVG charts for 2026/11.
 *
 * Every mark is a focusable DOM node with an accessible name, so keyboard traversal and
 * screen-reader labelling are native rather than bolted on.
 *
 * Two rules every chart in this file obeys, both bought with gates in earlier months:
 *
 *  1. **Every chart takes explicit `w` and `h` in user units and renders with a fixed
 *     `viewBox` plus `preserveAspectRatio`.** `width:100%; height:auto` on an SVG inside a fixed
 *     grid cell takes its height from the container's width - it collapses to zero in a flex
 *     column and scales wrongly in a 2,464px poster column. That has cost four gates
 *     (2026/04, 2026/05 twice, 2026/06).
 *  2. **Decoration is out of the pointer path.** Anything that is not a target carries
 *     `pointer-events: none` via the `deco` class, and `fill: none` is never a hit target.
 */
import { For, Show } from "solid-js";
import { spreadLabelsBalanced } from "@onyxdata/dna-kit";
import type {
  AreaTypeRow,
  CancerPoint,
  CorrRow,
  IndexedSeries,
  PhaseLevel,
  Quarter,
  QuarterPoint,
  RecoveryRow,
  RegionSpreadRow,
  ResponseRow,
  SpreadPoint,
} from "./data";
import { BASELINE_INDEX, fmt, PER_100K } from "./data";

const GROUP_STROKE: Record<string, string> = {
  field: "var(--field)",
  returned: "var(--returned)",
  adrift: "var(--adrift)",
};
const GROUP_WIDTH: Record<string, number> = { field: 1, returned: 2, adrift: 3 };
/**
 * FULL opacity on every group, including the 26-line field.
 *
 * The field was drawn at 0.45 and looked right, but `--field` blended at 0.45 over the page is
 * #B3B9C2 - 1.62:1 against the background, where a data mark needs 3:1. audit_contrast.py
 * measures the TOKEN and cannot see the alpha, so this would have shipped as a measured pass
 * over an unmeasured failure. The field lines are data; they are drawn at the contrast the
 * token was chosen for, and separation comes from stroke weight, a casing stroke and a direct
 * label rather than from fading the data.
 */
const GROUP_OPACITY: Record<string, number> = { field: 1, returned: 1, adrift: 1 };

/** Short phase labels for a narrow axis. An earlier version built these with chained
 *  string replaces and turned "Acute Pandemic" into "Acute Acute". A lookup cannot do that. */
const SHORT_PHASE: Record<string, string> = {
  "Pre-Pandemic": "Pre",
  "Acute Pandemic": "Acute",
  Recovery: "Recovery",
  "Post-Pandemic": "Post",
};

function path(points: { x: number; y: number }[]): string {
  return points.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");
}

/** A terminal marker whose SHAPE carries the group, so colour is never the only encoding. */
function Marker(props: { group: string; x: number; y: number }) {
  const s = 4.5;
  return (
    <Show when={props.group !== "field"}>
      {props.group === "returned" ? (
        <rect
          class="deco"
          x={props.x - s}
          y={props.y - s}
          width={s * 2}
          height={s * 2}
          fill={GROUP_STROKE[props.group]}
        />
      ) : (
        <polygon
          class="deco"
          points={`${props.x},${props.y - s * 1.2} ${props.x + s * 1.1},${props.y + s} ${props.x - s * 1.1},${props.y + s}`}
          fill={GROUP_STROKE[props.group]}
        />
      )}
    </Show>
  );
}

// ===================================================================== (1) THE BAND
export function Band(props: {
  w: number;
  h: number;
  series: IndexedSeries[];
  spread: SpreadPoint[];
  quarters: Quarter[];
  onPick: (id: number) => void;
  selected: number | null;
  labelled?: boolean;
}) {
  const M = { t: 16, r: 214, b: 26, l: 46 };
  const iw = () => props.w - M.l - M.r;
  const ih = () => props.h - M.t - M.b;
  const ids = () => props.quarters.map((q) => q.date_id).sort((a, b) => a - b);
  const x = (id: number) => M.l + ((id - 1) / (ids().length - 1)) * iw();
  const yMax = () => {
    const hi = Math.max(1.05, ...props.series.flatMap((s) => s.points.map((p) => p.ix)));
    return Math.ceil(hi * 10) / 10;
  };
  const yMin = () => {
    const lo = Math.min(1, ...props.series.flatMap((s) => s.points.map((p) => p.ix)));
    return Math.floor(lo * 10) / 10;
  };
  const y = (v: number) => M.t + ih() - ((v - yMin()) / (yMax() - yMin())) * ih();
  const acute = () => props.quarters.filter((q) => q.pandemic_phase === "Acute Pandemic");
  const ticks = () => {
    const out: number[] = [];
    for (let v = Math.ceil(yMin() * 2) / 2; v <= yMax() + 1e-9; v += 0.5) out.push(Number(v.toFixed(1)));
    return out;
  };
  const bandPath = () => {
    const s = props.spread.filter((p) => Number.isFinite(p.q1) && Number.isFinite(p.q3));
    if (s.length < 2) return "";
    const top = s.map((p) => ({ x: x(p.date_id), y: y(p.q3) }));
    const bot = [...s].reverse().map((p) => ({ x: x(p.date_id), y: y(p.q1) }));
    return `${path(top)} L${bot.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" L")} Z`;
  };
  // Direct labels for the highlighted series, de-collided. The MARK stays on its true value;
  // only the text moves (dna-kit charts/labels.ts).
  const labels = () => {
    const picks = props.series.filter((s) => s.group !== "field" && Number.isFinite(s.last));
    const wanted = picks.map((s) => y(s.last));
    // clamped after spreading: balancing can push the top label above the plot area, and the
    // chart then clips its own label (2026/07 lost a poster read to exactly this)
    // clamp to the SVG, not to the plot area: the labels live in the right gutter, where
    // overflowing the plot vertically costs nothing. Clamping to the plot squashed five
    // endpoints that sit within 20px of each other back into one illegible pile.
    const top = 12;
    const bot = props.h - 10;
    const placed = spreadLabelsBalanced(wanted, 15).map((v) => Math.min(bot, Math.max(top, v)));
    return picks.map((s, i) => ({ s, ty: placed[i], my: wanted[i] }));
  };

  return (
    <svg
      viewBox={`0 0 ${props.w} ${props.h}`}
      width={props.w}
      height={props.h}
      preserveAspectRatio="xMidYMid meet"
      class="chart"
      role="group"
      aria-label="Elective wait indexed to each country's own 2019 annual mean, 32 countries, 2018 to 2024"
    >
      <For each={acute()}>
        {(q) => (
          <rect
            class="deco"
            x={x(q.date_id) - iw() / (ids().length - 1) / 2}
            y={M.t}
            width={iw() / (ids().length - 1)}
            height={ih()}
            fill="var(--shock)"
          />
        )}
      </For>
      <Show when={acute().length}>
        <text
          class="deco t-small"
          x={x(acute()[0].date_id) + 4}
          y={M.t + 12}
          fill="var(--ink-muted)"
        >
          ACUTE PANDEMIC
        </text>
      </Show>

      <For each={ticks()}>
        {(t) => (
          <g class="deco">
            <line x1={M.l} x2={M.l + iw()} y1={y(t)} y2={y(t)} stroke="var(--grid)" stroke-width="1" />
            <text class="t-num t-small" x={M.l - 7} y={y(t) + 4} text-anchor="end" fill="var(--ink-muted)">
              {t.toFixed(1)}
            </text>
          </g>
        )}
      </For>

      <path class="deco" d={bandPath()} fill="var(--band)" />

      {/* the spine: each country's own 2019 level */}
      <line
        class="deco"
        x1={M.l}
        x2={M.l + iw()}
        y1={y(1)}
        y2={y(1)}
        stroke="var(--ink)"
        stroke-width="2"
      />
      <text class="deco t-small" x={M.l + 14} y={y(1) - 7} fill="var(--ink)">
        own 2019 level = {BASELINE_INDEX.toFixed(2)}
      </text>

      <For each={props.series}>
        {(s) => (
          <g
            class="band__series"
            tabindex="0"
            role="button"
            aria-label={`${s.country_name}: ${s.last.toFixed(2)} times its own 2019 elective wait at the final quarter`}
            data-country={s.country_name}
            data-group={s.group}
            onClick={() => props.onPick(s.country_id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                props.onPick(s.country_id);
              }
            }}
          >
            {/* A transparent HIT STROKE, wider than the line itself.
                `fill: none` is not a hit target, so a 1px trajectory only receives pointer
                events on its own hairline - and with 32 overlapping lines another path wins
                the point almost everywhere. The interaction matrix found this immediately:
                clicking a named country timed out because a neighbour intercepted the
                pointer. A 12px transparent stroke makes every line clickable along its
                length, and `pointer-events: stroke` keeps the (empty) interior inert. */}
            <path
              d={path(s.points.map((p) => ({ x: x(p.date_id), y: y(p.ix) })))}
              fill="none"
              stroke="transparent"
              stroke-width="12"
              stroke-linejoin="round"
              style={{ "pointer-events": "stroke" }}
            />
            {/* a casing stroke under the highlighted lines, so weight separates them even in
                greyscale and under every CVD simulation */}
            <Show when={s.group !== "field"}>
              <path
                class="deco"
                d={path(s.points.map((p) => ({ x: x(p.date_id), y: y(p.ix) })))}
                fill="none"
                stroke="var(--bg)"
                stroke-width={GROUP_WIDTH[s.group] + 3}
                stroke-linejoin="round"
              />
            </Show>
            <path
              class="deco"
              d={path(s.points.map((p) => ({ x: x(p.date_id), y: y(p.ix) })))}
              fill="none"
              stroke={GROUP_STROKE[s.group]}
              stroke-width={
                props.selected === s.country_id
                  ? GROUP_WIDTH[s.group] + 2
                  : GROUP_WIDTH[s.group]
              }
              opacity={
                props.selected !== null && props.selected !== s.country_id
                  ? 0.22 /* a de-emphasised line is UI state, not a data mark being read */
                  : GROUP_OPACITY[s.group]
              }
              stroke-linejoin="round"
            />
            <Marker
              group={s.group}
              x={x(s.points[s.points.length - 1].date_id)}
              y={y(s.last)}
            />
          </g>
        )}
      </For>

      <Show when={props.labelled !== false}>
        <For each={labels()}>
          {(l) => (
            <g class="deco">
              <line
                x1={x(l.s.points[l.s.points.length - 1].date_id) + 7}
                x2={M.l + iw() + 14}
                y1={l.my}
                y2={l.ty}
                stroke={GROUP_STROKE[l.s.group]}
                stroke-width="1"
              />
              <text
                x={M.l + iw() + 18}
                y={l.ty + 4}
                fill={GROUP_STROKE[l.s.group]}
                class="t-small"
              >
                {l.s.country_name}
                <tspan class="t-num" dx="6">
                  {l.s.last.toFixed(2)}
                </tspan>
              </text>
            </g>
          )}
        </For>
      </Show>

      <For each={props.quarters.filter((q) => q.quarter === 1)}>
        {(q) => (
          <text
            class="deco t-num t-small"
            x={x(q.date_id)}
            y={props.h - 8}
            text-anchor="middle"
            fill="var(--ink-muted)"
          >
            {q.year}
          </text>
        )}
      </For>
      <text class="deco t-small" x={M.l} y={props.h - 8} text-anchor="start" fill="var(--ink-muted)">
        {" "}
      </text>
    </svg>
  );
}

// ===================================================================== (2) DISPERSION STRIP
export function SpreadStrip(props: {
  w: number;
  h: number;
  spread: SpreadPoint[];
  quarters: Quarter[];
  reference: number;
  note: string;
}) {
  const M = { t: 12, r: 214, b: 16, l: 46 };
  const iw = () => props.w - M.l - M.r;
  const ih = () => props.h - M.t - M.b;
  const n = () => props.quarters.length;
  const x = (id: number) => M.l + ((id - 1) / (n() - 1)) * iw();
  const hi = () => Math.max(props.reference * 1.4, ...props.spread.map((s) => s.sd || 0));
  const y = (v: number) => M.t + ih() - (v / hi()) * ih();
  const bw = () => Math.max(3, iw() / n() - 3);

  return (
    <svg
      viewBox={`0 0 ${props.w} ${props.h}`}
      width={props.w}
      height={props.h}
      preserveAspectRatio="xMidYMid meet"
      class="chart"
      role="group"
      aria-label="Standard deviation of the 32 country indices, by quarter"
    >
      <For each={props.spread}>
        {(s) => (
          <rect
            class="spread__bar"
            tabindex="0"
            role="button"
            aria-label={`${props.quarters.find((q) => q.date_id === s.date_id)?.year_quarter}: spread ${(s.sd || 0).toFixed(3)} across ${s.n} countries`}
            x={x(s.date_id) - bw() / 2}
            y={Number.isFinite(s.sd) ? y(s.sd) : M.t + ih()}
            width={bw()}
            height={Number.isFinite(s.sd) ? Math.max(0, M.t + ih() - y(s.sd)) : 0}
            fill="var(--field)"
          />
        )}
      </For>
      <line
        class="deco"
        x1={M.l}
        x2={M.l + iw()}
        y1={y(props.reference)}
        y2={y(props.reference)}
        stroke="var(--ink)"
        stroke-width="1.5"
        stroke-dasharray="5 4"
      />
      <text class="deco t-small" x={M.l - 7} y={y(props.reference) + 4} text-anchor="end" fill="var(--ink-muted)">
        <tspan class="t-num">{props.reference.toFixed(3)}</tspan>
      </text>
      <text class="deco t-small" x={M.l + iw() + 14} y={M.t + 12} fill="var(--ink)">
        {props.note}
      </text>
      <text class="deco t-small" x={M.l + iw() + 14} y={M.t + 28} fill="var(--ink-muted)">
        2018-19 level dashed
      </text>
    </svg>
  );
}

// ===================================================================== (3) PHASE BARS + SPARK
export function PhaseBars(props: {
  w: number;
  h: number;
  levels: PhaseLevel[];
  series: QuarterPoint[];
  quarters: Quarter[];
  unit: string;
  onPickPhase: (phase: string) => void;
  activePhase: string | null;
}) {
  const M = { t: 10, r: 132, b: 14, l: 78 };
  const barsH = () => props.h * 0.52;
  const sparkH = () => props.h - barsH() - 34;
  const iw = () => props.w - M.l - M.r;
  const lo = () => Math.min(...props.levels.map((l) => l.value)) * 0.96;
  const hi = () => Math.max(...props.levels.map((l) => l.value)) * 1.01;
  const bw = (v: number) => ((v - lo()) / (hi() - lo())) * iw();
  const rowH = () => barsH() / props.levels.length;
  const worst = () => props.levels.reduce((a, b) => (b.vsPre < a.vsPre ? b : a));

  const sx = (i: number) => M.l + (i / (props.series.length - 1)) * iw();
  const slo = () => Math.min(...props.series.map((p) => p.value));
  const shi = () => Math.max(...props.series.map((p) => p.value));
  const sy = (v: number) =>
    barsH() + 22 + sparkH() - ((v - slo()) / (shi() - slo() || 1)) * sparkH();
  const trough = () => props.series.reduce((a, b) => (b.value < a.value ? b : a));

  return (
    <svg
      viewBox={`0 0 ${props.w} ${props.h}`}
      width={props.w}
      height={props.h}
      preserveAspectRatio="xMidYMid meet"
      class="chart"
      role="group"
      aria-label="Emergency department 4-hour performance by pandemic phase, and quarter by quarter"
    >
      <For each={props.levels}>
        {(l, i) => (
          <g
            class="phase__row"
            tabindex="0"
            role="button"
            aria-label={`${l.phase}: ${l.value.toFixed(1)} percent, ${l.vsPre === 0 ? "the baseline" : `${fmt.pp(l.vsPre)} against pre-pandemic`}${l.phase === worst().phase ? ", the deepest fall" : ""}`}
            aria-pressed={props.activePhase === l.phase}
            onClick={() => props.onPickPhase(l.phase)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                props.onPickPhase(l.phase);
              }
            }}
          >
            <rect
              x={0}
              y={M.t + i() * rowH()}
              width={props.w}
              height={rowH() - 3}
              fill={props.activePhase === l.phase ? "var(--band)" : "transparent"}
            />
            <text
              class="t-small"
              x={M.l - 8}
              y={M.t + i() * rowH() + rowH() / 2 + 3}
              text-anchor="end"
              fill="var(--ink)"
            >
              {SHORT_PHASE[l.phase] ?? l.phase}
            </text>
            <rect
              x={M.l}
              y={M.t + i() * rowH() + 3}
              width={Math.max(1, bw(l.value))}
              height={rowH() - 10}
              fill={l.phase === worst().phase ? "var(--adrift)" : "var(--field)"}
            />
            <text
              class="deco t-num t-small"
              x={M.l + Math.max(1, bw(l.value)) + 6}
              y={M.t + i() * rowH() + rowH() / 2 + 3}
              fill="var(--ink)"
            >
              {l.value.toFixed(1)}
              {props.unit}
              <tspan fill="var(--ink-muted)" dx="6">
                {l.vsPre === 0 ? "baseline" : fmt.pp(l.vsPre, 1)}
              </tspan>
            </text>
          </g>
        )}
      </For>

      <path
        class="deco"
        d={path(props.series.map((p, i) => ({ x: sx(i), y: sy(p.value) })))}
        fill="none"
        stroke="var(--field)"
        stroke-width="1.5"
      />
      <For each={props.series}>
        {(p, i) => (
          <circle
            class="spark__dot"
            tabindex="0"
            role="button"
            aria-label={`${p.label}: ${p.value.toFixed(1)}${props.unit}`}
            cx={sx(i())}
            cy={sy(p.value)}
            r={p.label === trough().label ? 4 : 2.2}
            fill={p.label === trough().label ? "var(--adrift)" : "var(--field)"}
          />
        )}
      </For>
      <text
        class="deco t-small"
        x={Math.max(M.l, Math.min(sx(props.series.indexOf(trough())) - 6, props.w - 168))}
        y={Math.max(barsH() + 34, sy(trough().value) - 9)}
        fill="var(--adrift)"
      >
        trough {trough().label}
        <tspan class="t-num" dx="5">
          {trough().value.toFixed(1)}
          {props.unit}
        </tspan>
      </text>
    </svg>
  );
}

// ===================================================================== (4) THE CROSSOVER
export function Crossover(props: {
  w: number;
  h: number;
  uk: { year: number; value: number }[];
  eu: { year: number; value: number }[];
  worseCounts: { year: number; n: number }[];
  unit: string;
}) {
  const M = { t: 14, r: 56, b: 42, l: 68 };
  const iw = () => props.w - M.l - M.r;
  const ih = () => props.h - M.t - M.b;
  const years = () => props.uk.map((p) => p.year);
  const x = (yr: number) =>
    M.l + ((yr - years()[0]) / (years()[years().length - 1] - years()[0])) * iw();
  const lo = () => 0;
  const hi = () => Math.max(...props.uk.map((p) => p.value), ...props.eu.map((p) => p.value)) * 1.08;
  const y = (v: number) => M.t + ih() - ((v - lo()) / (hi() - lo())) * ih();
  const cross = () => {
    for (let i = 1; i < props.uk.length; i++) {
      if (props.uk[i].value > props.eu[i].value && props.uk[i - 1].value <= props.eu[i - 1].value) {
        return props.uk[i].year;
      }
    }
    return null;
  };

  return (
    <svg
      viewBox={`0 0 ${props.w} ${props.h}`}
      width={props.w}
      height={props.h}
      preserveAspectRatio="xMidYMid meet"
      class="chart"
      role="group"
      aria-label="United Kingdom elective wait against the mean of the ten EU member countries, by year"
    >
      <Show when={cross() !== null}>
        <line
          class="deco"
          x1={x(cross()!)}
          x2={x(cross()!)}
          y1={M.t}
          y2={M.t + ih()}
          stroke="var(--ink-muted)"
          stroke-width="1"
          stroke-dasharray="3 3"
        />
        <text class="deco t-small" x={x(cross()!) + 4} y={M.t + 10} fill="var(--ink)">
          crossover {cross()}
        </text>
      </Show>
      <path
        class="deco"
        d={path(props.eu.map((p) => ({ x: x(p.year), y: y(p.value) })))}
        fill="none"
        stroke="var(--returned)"
        stroke-width="2"
      />
      <path
        class="deco"
        d={path(props.uk.map((p) => ({ x: x(p.year), y: y(p.value) })))}
        fill="none"
        stroke="var(--adrift)"
        stroke-width="3"
      />
      <For each={props.uk}>
        {(p, i) => (
          <circle
            class="spark__dot"
            tabindex="0"
            role="button"
            aria-label={`United Kingdom ${p.year}: ${p.value.toFixed(1)} ${props.unit}, EU mean ${props.eu[i()].value.toFixed(1)}, ${props.worseCounts[i()].n} of 10 EU members worse`}
            cx={x(p.year)}
            cy={y(p.value)}
            r="3"
            fill="var(--adrift)"
          />
        )}
      </For>
      <For each={props.eu}>
        {(p) => (
          <rect
            class="deco"
            x={x(p.year) - 3}
            y={y(p.value) - 3}
            width="6"
            height="6"
            fill="var(--returned)"
          />
        )}
      </For>
      <text
        class="deco t-small"
        x={x(years()[years().length - 1]) + 6}
        y={y(props.uk[props.uk.length - 1].value) + 4}
        fill="var(--adrift)"
      >
        UK
      </text>
      <text
        class="deco t-small"
        x={x(years()[years().length - 1]) + 6}
        y={y(props.eu[props.eu.length - 1].value) + 4}
        fill="var(--returned)"
      >
        EU
      </text>
      <For each={years()}>
        {(yr, i) => (
          <g class="deco">
            <text
              class="t-num t-small"
              x={x(yr)}
              y={props.h - 22}
              text-anchor="middle"
              fill="var(--ink-muted)"
            >
              {String(yr).slice(2)}
            </text>
            <text
              class="t-num t-small"
              x={x(yr)}
              y={props.h - 6}
              text-anchor="middle"
              fill={props.worseCounts[i()].n <= 2 ? "var(--adrift)" : "var(--ink-muted)"}
            >
              {props.worseCounts[i()].n}
            </text>
          </g>
        )}
      </For>
      <text class="deco t-small" x={4} y={props.h - 6} fill="var(--ink-muted)">
        EU worse
      </text>
    </svg>
  );
}

// ===================================================================== (5) UK TRIPTYCH
export function PairedBars(props: {
  w: number;
  h: number;
  rows: { label: string; a: number; b: number; aLabel: string; bLabel: string; unit: string; note: string }[];
}) {
  const M = { l: 86, r: 68 };
  const iw = () => props.w - M.l - M.r;
  const blockH = () => props.h / props.rows.length;
  return (
    <svg
      viewBox={`0 0 ${props.w} ${props.h}`}
      width={props.w}
      height={props.h}
      preserveAspectRatio="xMidYMid meet"
      class="chart"
      role="group"
      aria-label="The United Kingdom against a named comparison group on three measures"
    >
      <For each={props.rows}>
        {(r, i) => {
          const top = () => i() * blockH();
          const scale = () => Math.max(Math.abs(r.a), Math.abs(r.b)) * 1.18 || 1;
          const bw = (v: number) => (Math.abs(v) / scale()) * iw();
          return (
            <g>
              <text class="t-small" x={0} y={top() + 14} fill="var(--ink-muted)">
                {r.label}
              </text>
              <g
                tabindex="0"
                role="group"
                aria-label={`${r.label}: ${r.aLabel} ${r.a.toFixed(2)}${r.unit}, ${r.bLabel} ${r.b.toFixed(2)}${r.unit}. ${r.note}`}
              >
                <text class="t-small" x={M.l - 8} y={top() + 34} text-anchor="end" fill="var(--adrift)">
                  {r.aLabel}
                </text>
                <rect
                  x={M.l}
                  y={top() + 24}
                  width={Math.max(1, bw(r.a))}
                  height="13"
                  fill="var(--adrift)"
                />
                <text
                  class="deco t-num t-small"
                  x={M.l + Math.max(1, bw(r.a)) + 5}
                  y={top() + 34}
                  fill="var(--ink)"
                >
                  {r.a.toFixed(2)}
                  {r.unit}
                </text>
                <text class="t-small" x={M.l - 8} y={top() + 52} text-anchor="end" fill="var(--returned)">
                  {r.bLabel}
                </text>
                <rect
                  x={M.l}
                  y={top() + 42}
                  width={Math.max(1, bw(r.b))}
                  height="13"
                  fill="var(--returned)"
                />
                <text
                  class="deco t-num t-small"
                  x={M.l + Math.max(1, bw(r.b)) + 5}
                  y={top() + 52}
                  fill="var(--ink)"
                >
                  {r.b.toFixed(2)}
                  {r.unit}
                </text>
              </g>
              <text class="deco t-small" x={M.l} y={top() + 70} fill="var(--ink-muted)">
                {r.note}
              </text>
            </g>
          );
        }}
      </For>
    </svg>
  );
}

// ===================================================================== (6) NULL + CONTROL
export function CorrelationDots(props: {
  w: number;
  h: number;
  rows: CorrRow[];
  mde: number;
}) {
  const M = { t: 16, r: 58, b: 22, l: 150 };
  const iw = () => props.w - M.l - M.r;
  const ih = () => props.h - M.t - M.b;
  const x = (r: number) => M.l + ((r + 1) / 2) * iw();
  const rowH = () => ih() / props.rows.length;
  const firstControl = () => props.rows.findIndex((r) => r.family === "control");

  return (
    <svg
      viewBox={`0 0 ${props.w} ${props.h}`}
      width={props.w}
      height={props.h}
      preserveAspectRatio="xMidYMid meet"
      class="chart"
      role="group"
      aria-label="Correlations against elective recovery, and level correlations at the same sample size as a control"
    >
      <For each={[-1, -0.5, 0, 0.5, 1]}>
        {(t) => (
          <g class="deco">
            <line
              x1={x(t)}
              x2={x(t)}
              y1={M.t}
              y2={M.t + ih()}
              stroke={t === 0 ? "var(--ink-muted)" : "var(--grid)"}
              stroke-width="1"
            />
            <text class="t-num t-small" x={x(t)} y={props.h - 6} text-anchor="middle" fill="var(--ink-muted)">
              {t}
            </text>
          </g>
        )}
      </For>
      <For each={[-props.mde, props.mde]}>
        {(t) => (
          <line
            class="deco"
            x1={x(t)}
            x2={x(t)}
            y1={M.t}
            y2={M.t + ih()}
            stroke="var(--ink)"
            stroke-width="1"
            stroke-dasharray="2 3"
          />
        )}
      </For>
      <Show when={firstControl() > 0}>
        <line
          class="deco"
          x1={4}
          x2={props.w - 4}
          y1={M.t + firstControl() * rowH() - rowH() / 2 + 2}
          y2={M.t + firstControl() * rowH() - rowH() / 2 + 2}
          stroke="var(--ink-muted)"
          stroke-width="1"
        />
      </Show>
      <For each={props.rows}>
        {(r, i) => {
          const cy = () => M.t + i() * rowH() + rowH() / 2;
          return (
            <g
              tabindex="0"
              role="button"
              data-corr={r.key}
              aria-label={`${r.label}: r ${fmt.r(r.r)}${r.lo !== null ? `, 95 percent interval ${r.lo.toFixed(2)} to ${r.hi!.toFixed(2)}` : ""}, ${fmt.p(r.p)}. ${r.family === "recovery" ? "Against recovery" : "Level control"}`}
            >
              <rect x={0} y={cy() - rowH() / 2} width={props.w} height={rowH()} fill="transparent" />
              <text class="t-small" x={M.l - 8} y={cy() + 4} text-anchor="end" fill="var(--ink)">
                {r.label}
              </text>
              <Show when={r.lo !== null}>
                <line
                  class="deco"
                  x1={x(r.lo!)}
                  x2={x(r.hi!)}
                  y1={cy()}
                  y2={cy()}
                  stroke={r.family === "recovery" ? "var(--field)" : "var(--returned)"}
                  stroke-width="2"
                />
                <line class="deco" x1={x(r.lo!)} x2={x(r.lo!)} y1={cy() - 4} y2={cy() + 4} stroke={r.family === "recovery" ? "var(--field)" : "var(--returned)"} stroke-width="2" />
                <line class="deco" x1={x(r.hi!)} x2={x(r.hi!)} y1={cy() - 4} y2={cy() + 4} stroke={r.family === "recovery" ? "var(--field)" : "var(--returned)"} stroke-width="2" />
              </Show>
              <circle
                cx={x(r.r)}
                cy={cy()}
                r="4.5"
                fill={r.family === "recovery" ? "var(--ink)" : "var(--returned)"}
              />
              <text class="deco t-num t-small" x={props.w - 6} y={cy() + 4} text-anchor="end" fill="var(--ink-muted)">
                {fmt.r(r.r)}
              </text>
            </g>
          );
        }}
      </For>
      <text class="deco t-small" x={x(props.mde) + 4} y={M.t + 10} fill="var(--ink)">
        MDE {props.mde.toFixed(2)}
      </text>
    </svg>
  );
}

// ===================================================================== (7) WHAT MOVED
export function ResponseStrip(props: { w: number; h: number; rows: ResponseRow[] }) {
  const M = { t: 6, r: 62, b: 6, l: 152 };
  const iw = () => props.w - M.l - M.r;
  const ih = () => props.h - M.t - M.b;
  const rowH = () => ih() / props.rows.length;
  const scale = () => Math.max(...props.rows.map((r) => Math.abs(r.pct))) * 1.05;
  const zero = () => M.l + iw() * 0.28;
  const bw = (v: number) => (Math.abs(v) / scale()) * (v >= 0 ? iw() * 0.72 : iw() * 0.28);

  return (
    <svg
      viewBox={`0 0 ${props.w} ${props.h}`}
      width={props.w}
      height={props.h}
      preserveAspectRatio="xMidYMid meet"
      class="chart"
      role="group"
      aria-label="Relative change from the pre-pandemic to the acute pandemic phase, per measure"
    >
      <line class="deco" x1={zero()} x2={zero()} y1={M.t} y2={M.t + ih()} stroke="var(--ink-muted)" stroke-width="1" />
      <For each={props.rows}>
        {(r, i) => {
          const cy = () => M.t + i() * rowH() + rowH() / 2;
          return (
            <g
              tabindex="0"
              role="button"
              data-response={r.measure}
              aria-label={`${r.label}: ${r.pct >= 0 ? "up" : "down"} ${Math.abs(r.pct).toFixed(1)} percent, ${r.responded ? "a response that survives correction" : "no response at the corrected threshold"}`}
            >
              <rect x={0} y={cy() - rowH() / 2} width={props.w} height={rowH()} fill="transparent" />
              <text class="t-small" x={M.l - 8} y={cy() + 3.5} text-anchor="end" fill={r.responded ? "var(--ink)" : "var(--ink-muted)"}>
                {r.label}
              </text>
              <rect
                x={r.pct >= 0 ? zero() : zero() - bw(r.pct)}
                y={cy() - rowH() * 0.3}
                width={Math.max(1.5, bw(r.pct))}
                height={rowH() * 0.6}
                fill={r.responded ? "var(--field)" : "var(--ink-muted)"}
              />
              <text class="deco t-num t-small" x={props.w - 6} y={cy() + 3.5} text-anchor="end" fill={r.responded ? "var(--ink)" : "var(--ink-muted)"}>
                {r.pct >= 0 ? "+" : "−"}
                {Math.abs(r.pct).toFixed(1)}%
              </text>
              <Show when={!r.responded}>
                <text class="deco t-small" x={zero() + 6} y={cy() + 3.5} fill="var(--ink-muted)">
                  no response
                </text>
              </Show>
            </g>
          );
        }}
      </For>
    </svg>
  );
}

// ===================================================================== (8) CANCER DIVERGENCE
export function Divergence(props: {
  w: number;
  h: number;
  points: CancerPoint[];
  highLabel: string;
  lowLabel: string;
}) {
  const M = { t: 14, r: 16, b: 22, l: 44 };
  const iw = () => props.w - M.l - M.r;
  const ih = () => props.h - M.t - M.b;
  const years = () => props.points.map((p) => p.year);
  const x = (yr: number) =>
    M.l + ((yr - years()[0]) / (years()[years().length - 1] - years()[0])) * iw();
  // two panels stacked, each with its own scale: the levels differ ten-fold, so one shared
  // linear axis would flatten the low-income series into the baseline, and a log axis would
  // make two different trends look like one
  const topH = () => ih() * 0.52;
  const botH = () => ih() * 0.36;
  const hiLo = () => Math.min(...props.points.map((p) => p.high));
  const hiHi = () => Math.max(...props.points.map((p) => p.high));
  const loLo = () => Math.min(...props.points.map((p) => p.low));
  const loHi = () => Math.max(...props.points.map((p) => p.low));
  const yH = (v: number) => M.t + topH() - ((v - hiLo()) / (hiHi() - hiLo() || 1)) * topH();
  const yL = (v: number) =>
    M.t + ih() - ((v - loLo()) / (loHi() - loLo() || 1)) * botH();

  return (
    <svg
      viewBox={`0 0 ${props.w} ${props.h}`}
      width={props.w}
      height={props.h}
      preserveAspectRatio="xMidYMid meet"
      class="chart"
      role="group"
      aria-label="Recorded cancer incidence by year, high-income and low-income countries, on separate scales"
    >
      <path
        class="deco"
        d={path(props.points.map((p) => ({ x: x(p.year), y: yH(p.high) })))}
        fill="none"
        stroke="var(--adrift)"
        stroke-width="2.5"
      />
      <path
        class="deco"
        d={path(props.points.map((p) => ({ x: x(p.year), y: yL(p.low) })))}
        fill="none"
        stroke="var(--returned)"
        stroke-width="2.5"
      />
      <For each={props.points}>
        {(p) => (
          <g
            tabindex="0"
            role="button"
            aria-label={`${p.year}: ${props.highLabel} ${p.high.toFixed(1)} per ${PER_100K}, ${props.lowLabel} ${p.low.toFixed(1)} per ${PER_100K}`}
          >
            <circle cx={x(p.year)} cy={yH(p.high)} r="2.6" fill="var(--adrift)" />
            <circle cx={x(p.year)} cy={yL(p.low)} r="2.6" fill="var(--returned)" />
          </g>
        )}
      </For>
      <text class="deco t-small" x={M.l + 6} y={yH(props.points[0].high) - 9} fill="var(--adrift)">
        {props.highLabel}
      </text>
      <text class="deco t-small" x={M.l + 6} y={yL(props.points[0].low) + 16} fill="var(--returned)">
        {props.lowLabel}
      </text>
      <text class="deco t-num t-small" x={M.l - 6} y={yH(hiHi()) + 4} text-anchor="end" fill="var(--ink-muted)">
        {Math.round(hiHi())}
      </text>
      <text class="deco t-num t-small" x={M.l - 6} y={yH(hiLo()) + 4} text-anchor="end" fill="var(--ink-muted)">
        {Math.round(hiLo())}
      </text>
      <text class="deco t-num t-small" x={M.l - 6} y={yL(loHi()) + 4} text-anchor="end" fill="var(--ink-muted)">
        {Math.round(loHi())}
      </text>
      <text class="deco t-num t-small" x={M.l - 6} y={yL(loLo()) + 4} text-anchor="end" fill="var(--ink-muted)">
        {Math.round(loLo())}
      </text>
      <For each={years().filter((_, i) => i % 2 === 0)}>
        {(yr) => (
          <text class="deco t-num t-small" x={x(yr)} y={props.h - 6} text-anchor="middle" fill="var(--ink-muted)">
            {String(yr).slice(2)}
          </text>
        )}
      </For>
      <text class="deco t-small" x={M.l} y={M.t + topH() + 14} fill="var(--ink-muted)">
        separate scales - the levels differ ten-fold
      </text>
    </svg>
  );
}

// ===================================================================== drill: region spread
export function RegionSpreadChart(props: {
  w: number;
  h: number;
  rows: RegionSpreadRow[];
  unit: string;
  areaTypes: AreaTypeRow[];
}) {
  const M = { t: 14, r: 58, b: 30, l: 150 };
  const iw = () => props.w - M.l - M.r;
  const rows = () => props.rows.slice(0, 12);
  const rowH = () => (props.h - M.t - M.b) / Math.max(1, rows().length);
  const lo = () => Math.min(...rows().map((r) => r.lo));
  const hi = () => Math.max(...rows().map((r) => r.hi));
  const x = (v: number) => M.l + ((v - lo()) / (hi() - lo() || 1)) * iw();

  return (
    <svg
      viewBox={`0 0 ${props.w} ${props.h}`}
      width={props.w}
      height={props.h}
      preserveAspectRatio="xMidYMid meet"
      class="chart"
      role="group"
      aria-label="Within-country spread across health system regions, widest first"
    >
      <For each={rows()}>
        {(r, i) => {
          const cy = () => M.t + i() * rowH() + rowH() / 2;
          return (
            <g
              tabindex="0"
              role="button"
              data-region-spread={r.country_name}
              aria-label={`${r.country_name}: ${r.n} regions spanning ${r.lo.toFixed(1)} to ${r.hi.toFixed(1)} ${props.unit}, a spread of ${r.spread.toFixed(1)}`}
            >
              <rect x={0} y={cy() - rowH() / 2} width={props.w} height={rowH()} fill="transparent" />
              <text class="t-small" x={M.l - 8} y={cy() + 4} text-anchor="end" fill="var(--ink)">
                {r.country_name}
              </text>
              <line
                class="deco"
                x1={x(r.lo)}
                x2={x(r.hi)}
                y1={cy()}
                y2={cy()}
                stroke="var(--field)"
                stroke-width="2.5"
              />
              <circle cx={x(r.lo)} cy={cy()} r="3" fill="var(--returned)" />
              <circle cx={x(r.hi)} cy={cy()} r="3" fill="var(--adrift)" />
              <text class="deco t-num t-small" x={props.w - 6} y={cy() + 4} text-anchor="end" fill="var(--ink-muted)">
                {r.spread.toFixed(1)}
              </text>
            </g>
          );
        }}
      </For>
      <text class="deco t-small" x={M.l} y={props.h - 8} fill="var(--ink-muted)">
        area_type means:{" "}
        <For each={props.areaTypes}>
          {(a, i) => (
            <tspan>
              {i() ? " · " : ""}
              {a.area_type} <tspan class="t-num">{a.value.toFixed(2)}</tspan>
            </tspan>
          )}
        </For>
      </text>
    </svg>
  );
}

// ===================================================================== recovery ranking (live)
export function RecoveryRank(props: {
  w: number;
  h: number;
  rows: RecoveryRow[];
  onPick: (id: number) => void;
  selected: number | null;
}) {
  const M = { t: 10, r: 56, b: 10, l: 150 };
  const iw = () => props.w - M.l - M.r;
  const rowH = () => (props.h - M.t - M.b) / Math.max(1, props.rows.length);
  const hi = () => Math.max(1.05, ...props.rows.map((r) => r.ratio));
  const x = (v: number) => M.l + ((v - 0.9) / (hi() - 0.9)) * iw();

  return (
    <svg
      viewBox={`0 0 ${props.w} ${props.h}`}
      width={props.w}
      height={props.h}
      preserveAspectRatio="xMidYMid meet"
      class="chart"
      role="group"
      aria-label="Every country's 2024 elective wait as a multiple of its own 2019 wait"
    >
      <line class="deco" x1={x(1)} x2={x(1)} y1={M.t} y2={props.h - M.b} stroke="var(--ink)" stroke-width="2" />
      <For each={props.rows}>
        {(r, i) => {
          const cy = () => M.t + i() * rowH() + rowH() / 2;
          return (
            <g
              tabindex="0"
              role="button"
              aria-pressed={props.selected === r.country_id}
              data-recovery={r.country_name}
              aria-label={`${r.country_name}: ${r.ratio.toFixed(3)} times its own 2019 wait, rank ${r.rank} of 32`}
              onClick={() => props.onPick(r.country_id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  props.onPick(r.country_id);
                }
              }}
            >
              {/* A full-row transparent hit rect, as the first child.
                  `fill="transparent"` IS a hit target in SVG (unlike `fill="none"`), so this
                  makes the whole row clickable rather than just its bar. Without it the row's
                  bounding-box centre lands on empty space, a sibling wins the point, and a
                  pointer click aimed at the row does nothing - which is both a usability
                  defect and why tools/qa/perf.mjs could not land a single click here. */}
              <rect
                x={0}
                y={cy() - rowH() / 2}
                width={props.w}
                height={rowH()}
                fill="transparent"
              />
              <text class="t-small" x={M.l - 8} y={cy() + 3} text-anchor="end" fill="var(--ink)">
                {r.country_name}
              </text>
              <rect
                x={Math.min(x(1), x(r.ratio))}
                y={cy() - rowH() * 0.32}
                width={Math.max(1.5, Math.abs(x(r.ratio) - x(1)))}
                height={rowH() * 0.64}
                fill={GROUP_STROKE[r.group]}
              />
              <text class="deco t-num t-small" x={props.w - 6} y={cy() + 3} text-anchor="end" fill="var(--ink-muted)">
                {r.ratio.toFixed(2)}
              </text>
            </g>
          );
        }}
      </For>
    </svg>
  );
}
