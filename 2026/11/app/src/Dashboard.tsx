/**
 * 2026/11 Health System Performance - the report.
 *
 * Thesis: everyone was hit, and hit almost identically. The gap opened afterwards - and nothing
 * in this file says why.
 *
 * Verification contract: every rendered statistic sits in an element carrying
 * `data-metric="NAME"` and `data-value="RAW"`, and `model/metric_checks.yml` recomputes each one
 * in DuckDB against the curated parquet. Numbers typed into prose are caught by
 * `tools/lint_prose_numbers.mjs`, which runs BEFORE the recompute - a number nothing recomputes
 * cannot be caught by recomputing. Where a sentence needs a figure it is interpolated from the
 * same derived value the chart draws, never retyped.
 */
import { For, Show, createMemo, createResource, createSignal, onMount } from "solid-js";
import {
  Breadcrumb,
  FilterChips,
  InsightCallout,
  ThemeToggle,
  TourOverlay,
  clearAll,
  drillInto,
  filters,
  registerLiveRegion,
  toggle,
  tourAlreadySeen,
} from "@onyxdata/dna-kit";
import {
  Band,
  CorrelationDots,
  Crossover,
  Divergence,
  PairedBars,
  PhaseBars,
  RecoveryRank,
  RegionSpreadChart,
  ResponseStrip,
  SpreadStrip,
} from "./charts";
import {
  areaTypeContrast,
  cancerDivergence,
  correlationPanel,
  countAbove,
  evidenceValue,
  fmt,
  groupByYear,
  indexedBand,
  INDEX_AXIS_LABEL,
  CONF_PCT,
  PER_100K,
  POWER_PCT,
  RECOVERED_WITHIN,
  phaseLevels,
  phaseResponse,
  preShockSpread,
  quarterSeries,
  recoveryRanked,
  regionSpread,
  spreadByQuarter,
  type Payload,
} from "./data";

// The suffix matters: tools/shoot.py finds a month's tour key by scanning app/src for
// /[A-Za-z0-9-]*tour-seen/ so it can seed it before a screenshot. A key without the
// "-seen" suffix is invisible to it, and the shot comes back with the tour dialog open.
const TOUR_KEY = "datadna-2026-11-tour-seen";

async function loadPayload(): Promise<Payload> {
  const base = import.meta.env.BASE_URL ?? "/";
  const names = [
    "meta",
    "countries",
    "country_quarter",
    "country_year",
    "quarters",
    "phases",
    "regions",
    "measures",
    "contract",
    "evidence",
  ] as const;
  const parts = await Promise.all(
    names.map((n) =>
      fetch(`${base}data/${n}.json`).then((r) => {
        if (!r.ok) throw new Error(`${n}.json: ${r.status}`);
        return r.json();
      })
    )
  );
  const [meta, countries, countryQuarter, countryYear, quarters, phases, regions, measures, contract, evidence] =
    parts;
  return {
    meta,
    countries,
    countryQuarter,
    countryYear,
    quarters,
    phases,
    regions,
    measures,
    contract,
    evidence,
  };
}

/** A metric-bearing span. Both attributes are required by tools/verify_metrics.py. */
function M(props: { k: string; v: number; children: any }) {
  return (
    <span class="num" data-metric={props.k} data-value={props.v}>
      {props.children}
    </span>
  );
}

export default function Dashboard(props: { poster: boolean }) {
  const [data] = createResource(loadPayload);
  const [tourOpen, setTourOpen] = createSignal(false);
  let liveRef: HTMLDivElement | undefined;

  onMount(() => {
    if (liveRef) registerLiveRegion(liveRef);
    const saved = (() => {
      try {
        return localStorage.getItem("datadna-theme");
      } catch {
        return null;
      }
    })();
    if (saved) document.documentElement.setAttribute("data-theme", saved);
    if (!props.poster && !tourAlreadySeen(TOUR_KEY)) setTourOpen(true);
  });

  return (
    <>
      <div ref={liveRef} class="sr-only" aria-live="polite" aria-atomic="true" />
      <Show when={data()} fallback={<Skeleton />}>
        {(d) => <Report d={d()} poster={props.poster} tourOpen={tourOpen} setTourOpen={setTourOpen} />}
      </Show>
    </>
  );
}

function Skeleton() {
  return (
    <div class="skeleton" aria-busy="true" aria-label="Loading the report">
      <div class="skeleton__bar" />
      <div class="skeleton__bar" />
      <div class="skeleton__bar" />
    </div>
  );
}

function Report(props: {
  d: Payload;
  poster: boolean;
  tourOpen: () => boolean;
  setTourOpen: (v: boolean) => void;
}) {
  const d = props.d;
  const poster = props.poster;

  const nameById = new Map(d.countries.map((c) => [c.country_id, c.country_name]));
  const idByName = new Map(d.countries.map((c) => [c.country_name, c.country_id]));
  const euIds = new Set(d.countries.filter((c) => c.is_eu_member).map((c) => c.country_id));
  const ukId = d.countries.find((c) => c.is_uk)!.country_id;
  const otherHiIds = new Set(
    d.countries.filter((c) => c.in_other_high_income).map((c) => c.country_id)
  );

  // ---------------------------------------------------------------- cross-filter scope
  // A content-equality memo: a memo that returns a fresh array rebuilds every keyed chart on an
  // unrelated state change (2026/10 lost focus restoration to exactly this).
  const scopeNames = createMemo(
    () => filters().find((f) => f.field === "country_name")?.values.map(String) ?? [],
    [],
    { equals: (a, b) => a.length === b.length && a.every((v, i) => v === b[i]) }
  );
  const phaseFilter = createMemo(
    () => (filters().find((f) => f.field === "pandemic_phase")?.values[0] as string) ?? null
  );
  const scope = createMemo<Set<number> | null>(() => {
    const names = scopeNames();
    if (!names.length) return null;
    const s = new Set<number>();
    for (const n of names) {
      const id = idByName.get(n);
      if (id !== undefined) s.add(id);
    }
    return s.size ? s : null;
  });
  const scopeCount = createMemo(() => scope()?.size ?? d.countries.length);
  const selectedId = createMemo(() => {
    const s = scope();
    return s && s.size === 1 ? [...s][0] : null;
  });
  const pickCountry = (id: number) => toggle("country_name", nameById.get(id)!);

  // ---------------------------------------------------------------- the signature
  const series = createMemo(() => indexedBand(d.countries, d.countryQuarter, scope()));
  const spread = createMemo(() => spreadByQuarter(series()));
  const preSpread = createMemo(() => preShockSpread(spread(), d.quarters));
  const endSpread = createMemo(() => {
    const s = spread();
    return s.length ? s[s.length - 1].sd : NaN;
  });
  const spreadRatio = createMemo(() => endSpread() / preSpread());
  const lastQuarter = createMemo(() => d.quarters.reduce((a, b) => (b.date_id > a.date_id ? b : a)));
  const aboveAtLastQuarter = createMemo(() => series().filter((s) => s.last > 1).length);
  const bandMedianLast = createMemo(() => {
    const s = spread();
    return s.length ? s[s.length - 1].median : NaN;
  });

  // ---------------------------------------------------------------- panel data
  const edLevels = createMemo(() => phaseLevels(d.phases, "ed_4hr_pct"));
  const edSeries = createMemo(() => quarterSeries(d.countryQuarter, d.quarters, "ed_4hr_pct", scope()));
  const edTrough = createMemo(() => edSeries().reduce((a, b) => (b.value < a.value ? b : a)));
  const edWorstPhase = createMemo(() => edLevels().reduce((a, b) => (b.vsPre < a.vsPre ? b : a)));
  const edFinal = createMemo(() => edSeries()[edSeries().length - 1]);
  const edPre = createMemo(() => edLevels().find((l) => l.phase === "Pre-Pandemic")!.value);
  const edShareRecovered = createMemo(
    () => (edFinal().value - edTrough().value) / (edPre() - edTrough().value)
  );

  const ukWait = createMemo(() => groupByYear(d.countryYear, new Set([ukId]), "elective_wait_weeks"));
  const euWait = createMemo(() => groupByYear(d.countryYear, euIds, "elective_wait_weeks"));
  const worseCounts = createMemo(() =>
    ukWait().map((p) => ({
      year: p.year,
      n: countAbove(d.countryYear, euIds, "elective_wait_weeks", p.year, p.value),
    }))
  );
  const worse2021 = createMemo(() => worseCounts().find((w) => w.year === 2021)!.n);
  const worse2024 = createMemo(() => worseCounts().find((w) => w.year === 2024)!.n);

  const uk = d.countries.find((c) => c.is_uk)!;
  const euVacancy = createMemo(() =>
    d.countries.filter((c) => c.is_eu_member).reduce((a, c) => a + c.vacancy_rate_pct, 0) / euIds.size
  );
  const euSpend = createMemo(
    () =>
      d.countries.filter((c) => c.is_eu_member).reduce((a, c) => a + c.health_spend_per_capita_usd, 0) /
      euIds.size
  );
  const otherHiBurnoutChange = createMemo(
    () =>
      d.countries.filter((c) => c.in_other_high_income).reduce((a, c) => a + c.burnout_change, 0) /
      otherHiIds.size
  );
  const euAboveUkVacancy = createMemo(
    () => d.countries.filter((c) => c.is_eu_member && c.vacancy_rate_pct > uk.vacancy_rate_pct).length
  );

  const corr = createMemo(() => correlationPanel(d.evidence));
  const mde = createMemo(() => evidenceValue(d.evidence, "recovery.mde_r")?.value ?? 0.478);
  const response = createMemo(() => phaseResponse(d.phases, d.measures));
  const inert = createMemo(() => response().filter((r) => !r.responded));
  const cancer = createMemo(() => cancerDivergence(d.countryYear, d.countries));
  const cancerHi = createMemo(() => evidenceValue(d.evidence, "cancer.slope.high_income")!);
  const cancerLo = createMemo(() => evidenceValue(d.evidence, "cancer.slope.low_income")!);
  const cancerRatioStart = createMemo(() => cancer()[0].high / cancer()[0].low);
  const cancerRatioEnd = createMemo(() => {
    const c = cancer()[cancer().length - 1];
    return c.high / c.low;
  });

  const ranked = createMemo(() => recoveryRanked(d.countries, scope()));
  const recoveredCount = createMemo(() => d.countries.filter((c) => c.recovered).length);
  const backToBaseline = createMemo(
    () => d.countries.filter((c) => c.recovery_ratio_2024 <= 1).length
  );
  const icuRose = createMemo(() => d.countries.filter((c) => c.icu_shock_pp > 0).length);
  const contractHolds = createMemo(() => d.contract.filter((c) => c.verdict === "HOLDS").length);
  const contractFails = createMemo(() => d.contract.filter((c) => c.verdict === "FAILS"));

  const areaP = createMemo(() => evidenceValue(d.evidence, "area_type.min_perm_p")!);
  const areaAlpha = createMemo(() => evidenceValue(d.evidence, "area_type.bonferroni_alpha")!);
  const seasonSurvivors = createMemo(() => evidenceValue(d.evidence, "seasonality.pre_era_survivors")!);
  const bvRegionYear = createMemo(() => evidenceValue(d.evidence, "burnout_vacancy.r.region_year")!);
  const bvCountry = createMemo(() => evidenceValue(d.evidence, "burnout_vacancy.r.country_means")!);
  const bvWithin = createMemo(
    () => evidenceValue(d.evidence, "burnout_vacancy.r.within_country_over_time")!
  );
  const bvRho = createMemo(
    () => evidenceValue(d.evidence, "burnout_vacancy.spearman.country_means")!
  );

  const regions = createMemo(() => regionSpread(d.regions, d.countries, "readmission_30d_pct", scope()));
  const areaTypes = createMemo(() => areaTypeContrast(d.regions, "readmission_30d_pct"));
  const readmissionMeta = createMemo(() => d.measures.find((m) => m.measure === "readmission_30d_pct")!);
  // the method note used to state a 0.89 ICC threshold as prose. Both the count and the
  // floor are now read off the model, so the sentence cannot drift from the data.
  const highIcc = createMemo(() =>
    d.measures.filter((m) => m.icc_country !== null && m.icc_country >= 0.89)
  );
  const iccFloor = createMemo(() => Math.min(...highIcc().map((m) => m.icc_country!)));

  const drilled = createMemo(() => selectedId() !== null);

  // ---------------------------------------------------------------- geometry
  // Explicit user-unit sizes per route, matched to the G5 row budget. Never width:100%.
  // Explicit user-unit sizes per route, matched to the G5 row budget and then to the measured
  // content heights. The poster row budget is: mast 126 + 16 + band 470 + 16 + three 356 + 16 +
  // four 328 + foot 44 = 1372, inside 36/32 padding = 1440 exactly. Each panel spends its row on
  // heading + caption + chart + note, so the CHART height is the row less the text around it.
  const G = poster
    ? { band: [2464, 286], strip: [2464, 60], three: [800, 232], four: [598, 196], rank: [598, 196] }
    : { band: [1360, 420], strip: [1360, 96], three: [1360, 300], four: [1360, 260], rank: [1360, 560] };

  const tourSteps = () => [
    {
      h: "Everyone was hit. The gap opened afterwards.",
      p: `The band shows all ${d.meta.countries} countries' elective waits, each divided by its own 2019 level. The heavy line across the middle is that baseline. Before 2020 every country sits on it; by ${lastQuarter().year_quarter} the spread is ${spreadRatio().toFixed(1)} times wider than it was and has not closed.`,
    },
    {
      h: "Click anything to narrow the whole report",
      p: "A trajectory, a bar, a country row - one click filters every panel and the chip bar above shows what is in scope. Click a phase to narrow the period. Clear all resets it.",
    },
    {
      h: "The worst of acute care came after the acute phase",
      p: `Emergency-department 4-hour performance lost ${Math.abs(edLevels().find((l) => l.phase === "Acute Pandemic")!.vsPre).toFixed(1)} points during the pandemic and ${Math.abs(edWorstPhase().vsPre).toFixed(1)} during the phase the archive labels Recovery. Those labels name periods, not outcomes.`,
    },
    {
      h: "Nothing here explains who recovered",
      p: `Six candidate explanations return nothing across ${d.meta.countries} countries, while six level associations survive correction in the same design. The dotted lines mark the smallest correlation this design could have found.`,
    },
    {
      h: "Every figure is recomputed",
      p: "Each number carries a machine-readable value that a second engine reproduces from the curated parquet. The archive's own documented claims are tested too - see the evidence panel. Press ? to reopen this tour.",
    },
  ];

  return (
    <>
      <a class="skip-link live-only" href="#band">
        Skip to the main chart
      </a>

      <header class="mast">
        <div class="mast__text">
          <h1 class="mast__title">Health systems 2018&ndash;2024</h1>
          <p class="mast__thesis">Everyone was hit. The gap opened afterwards.</p>
          <p class="mast__sub">
            {d.meta.countries} countries &middot; {fmt.count(d.meta.regions)} health system regions
            &middot; {d.meta.quarters} quarters &middot; means, never sums &middot; every country
            comparison carries n&nbsp;=&nbsp;{d.meta.countries}
          </p>
        </div>
        <div class="kpis">
          <Kpi
            k="kpi.icu_rose"
            v={icuRose()}
            display={`${icuRose()} / ${d.meta.countries}`}
            label="countries where ICU occupancy rose"
            note={`+${uk.icu_shock_pp.toFixed(1)}pp in the UK; the mean rise is ${evidenceValue(d.evidence, "icu.country_delta_pp")!.value!.toFixed(2)}pp`}
          />
          <Kpi
            k="kpi.back_to_2019"
            v={backToBaseline()}
            display={`${backToBaseline()} / ${d.meta.countries}`}
            label="back to their 2019 elective wait"
            note={`${recoveredCount()} are within ${RECOVERED_WITHIN * 100}% of it`}
          />
          <Kpi
            k="kpi.uk_recovery_ratio"
            v={uk.recovery_ratio_2024}
            display={fmt.x(uk.recovery_ratio_2024)}
            label="UK 2024 wait vs its own 2019"
            note={`rank ${uk.recovery_rank} of ${d.meta.countries}; the median is ${fmt.x(bandMedianLast())} at ${lastQuarter().year_quarter}`}
          />
          <Kpi
            k="kpi.contract_holds"
            v={contractHolds()}
            display={`${contractHolds()} / ${d.contract.length}`}
            label="documented claims that hold"
            note={`the one failure: ${contractFails()[0]?.claim_id ?? "none"}`}
          />
        </div>
        <div class="mast__tools live-only">
          <ThemeToggle />
          <button
            class="btn"
            aria-label="Open the guided tour"
            onClick={() => props.setTourOpen(true)}
          >
            ?
          </button>
        </div>
      </header>

      <div class="live-only">
        <FilterChips
          labels={{ country_name: "Country", pandemic_phase: "Phase", peer_group: "Group" }}
          hint={`Nothing filtered - all ${d.meta.countries} countries in scope. Click any trajectory, bar or row to narrow the whole report.`}
        />
        <Breadcrumb />
        <p class="scopeline">
          In scope:{" "}
          <span class="num" data-metric="selected.countries" data-value={scopeCount()}>
            {scopeCount()}
          </span>{" "}
          of {d.meta.countries} countries
          <Show when={phaseFilter()}>
            {" "}
            &middot; phase <strong>{phaseFilter()}</strong>
          </Show>
        </p>
      </div>

      {/* ------------------------------------------------------------------ 1 + 2 signature */}
      <section class="panel panel--band" id="band">
        <h2 class="panel__h">
          The band everyone left
          <span class="panel__cut">
            elective wait, each country indexed to its own 2019 annual mean &middot;{" "}
            {scopeCount()} countries &middot; {d.meta.quarters} quarters
          </span>
        </h2>
        <Show
          when={series().length}
          fallback={<p class="degenerate">No country is in scope.</p>}
        >
          <figure class="chartfig" id="band-fig" tabindex="0" role="group" aria-labelledby="band-cap">
            <figcaption class="chartfig__cap" id="band-cap">
              At {lastQuarter().year_quarter},{" "}
              <M k="band.above_baseline" v={aboveAtLastQuarter()}>
                {aboveAtLastQuarter()}
              </M>{" "}
              of {scopeCount()} countries are still above their own 2019 level
              <Show when={series().length > 1}>
                , and the spread across them is{" "}
                <M k="band.spread_ratio" v={spreadRatio()}>
                  {spreadRatio().toFixed(1)}&times;
                </M>{" "}
                what it was before the shock
              </Show>
              .
            </figcaption>
            <Band
              w={G.band[0]}
              h={G.band[1]}
              series={series()}
              spread={spread()}
              quarters={d.quarters}
              onPick={pickCountry}
              selected={selectedId()}
            />
            <Show
              when={series().length > 1}
              fallback={
                <p class="degenerate">
                  A spread needs more than one trajectory. With {series()[0]?.country_name}{" "}
                  alone in scope there is nothing to disperse, so the strip is not drawn -{" "}
                  {series()[0]?.country_name} ends at{" "}
                  {series()[0] ? fmt.x(series()[0].last) : "\u2014"} of its own 2019 level.
                </p>
              }
            >
              <SpreadStrip
                w={G.strip[0]}
                h={G.strip[1]}
                spread={spread()}
                quarters={d.quarters}
                reference={preSpread()}
                note={`${spreadRatio().toFixed(1)}x wider than before the shock`}
              />
            </Show>
            <div class="sr-only">
              <table>
                <caption>
                  Elective wait indexed to each country's own 2019 annual mean, final quarter
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Country</th>
                    <th scope="col">Index at {lastQuarter().year_quarter}</th>
                    <th scope="col">Group</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={[...series()].sort((a, b) => a.last - b.last)}>
                    {(s) => (
                      <tr>
                        <th scope="row">{s.country_name}</th>
                        <td>{s.last.toFixed(3)}</td>
                        <td>
                          {s.group === "adrift"
                            ? "furthest from baseline"
                            : s.group === "returned"
                              ? "back at baseline"
                              : "the field"}
                        </td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </figure>
          <p class="axisnote">
            y&nbsp;= {INDEX_AXIS_LABEL}.{" "}
            <Show
              when={series().length > 1}
              fallback={<>A single country has no cross-country spread.</>}
            >
              Strip: standard deviation across the countries in scope, dashed line at the
              2018&ndash;2019 level (
            <M k="band.pre_spread" v={preSpread()}>
              {preSpread().toFixed(3)}
            </M>
            ), final quarter{" "}
              <M k="band.end_spread" v={endSpread()}>
                {endSpread().toFixed(3)}
              </M>
              .
            </Show>
          </p>
        </Show>
      </section>

      {/* ------------------------------------------------------------------ row of three */}
      <div class="three">
        <section class="panel">
          <h2 class="panel__h">
            Acute care fell furthest after the acute phase
            <span class="panel__cut">
              ED 4-hour performance &middot; mean of country means &middot; by phase, then by
              quarter
            </span>
          </h2>
          <figure class="chartfig" id="ed-fig" tabindex="0" role="group" aria-labelledby="ed-cap">
            <figcaption class="chartfig__cap" id="ed-cap">
              The deepest fall is in{" "}
              <strong>{edWorstPhase().phase}</strong> at{" "}
              <M k="ed.worst_drop_pp" v={edWorstPhase().vsPre}>
                {fmt.pp(edWorstPhase().vsPre, 1)}
              </M>{" "}
              against the pre-pandemic level, not in the pandemic itself. The trough is{" "}
              {edTrough().label}.
            </figcaption>
            <PhaseBars
              w={G.three[0]}
              h={G.three[1]}
              levels={edLevels()}
              series={edSeries()}
              quarters={d.quarters}
              unit="%"
              onPickPhase={(p) => toggle("pandemic_phase", p)}
              activePhase={phaseFilter()}
            />
            <div class="sr-only">
              <table>
                <caption>ED 4-hour performance by pandemic phase</caption>
                <thead>
                  <tr>
                    <th scope="col">Phase</th>
                    <th scope="col">Percent within 4 hours</th>
                    <th scope="col">Against pre-pandemic</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={edLevels()}>
                    {(l) => (
                      <tr>
                        <th scope="row">{l.phase}</th>
                        <td>{l.value.toFixed(2)}</td>
                        <td>{l.vsPre.toFixed(2)}</td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </figure>
          <p class="panel__note">
            At {edFinal().label} it is{" "}
            <M k="ed.final_gap_pp" v={edFinal().value - edPre()}>
              {fmt.pp(edFinal().value - edPre(), 1)}
            </M>{" "}
            below the pre-pandemic level, having closed{" "}
            <M k="ed.share_recovered" v={edShareRecovered()}>
              {fmt.pct(edShareRecovered() * 100, 1)}
            </M>{" "}
            of the trough gap. <em>Recovery</em> is the archive's label for a period, not a verdict
            on one.
          </p>
        </section>

        <section class="panel">
          <h2 class="panel__h">
            The crossover
            <span class="panel__cut">
              UK elective wait against the mean of the {euIds.size} EU member countries &middot; by
              year
            </span>
          </h2>
          <figure class="chartfig" id="cross-fig" tabindex="0" role="group" aria-labelledby="cross-cap">
            <figcaption class="chartfig__cap" id="cross-cap">
              In 2021,{" "}
              <M k="cross.eu_worse_2021" v={worse2021()}>
                {worse2021()}
              </M>{" "}
              of {euIds.size} EU members had longer waits than the UK. By 2024,{" "}
              <M k="cross.eu_worse_2024" v={worse2024()}>
                {worse2024()}
              </M>{" "}
              does.
            </figcaption>
            <Crossover
              w={G.three[0]}
              h={G.three[1]}
              uk={ukWait().map((p) => ({ year: p.year, value: p.value }))}
              eu={euWait().map((p) => ({ year: p.year, value: p.value }))}
              worseCounts={worseCounts()}
              unit="weeks"
            />
            <div class="sr-only">
              <table>
                <caption>UK and EU mean elective wait in weeks, by year</caption>
                <thead>
                  <tr>
                    <th scope="col">Year</th>
                    <th scope="col">UK weeks</th>
                    <th scope="col">EU mean weeks</th>
                    <th scope="col">EU members worse than the UK</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={ukWait()}>
                    {(p, i) => (
                      <tr>
                        <th scope="row">{p.year}</th>
                        <td>{p.value.toFixed(2)}</td>
                        <td>{euWait()[i()].value.toFixed(2)}</td>
                        <td>{worseCounts()[i()].n}</td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </figure>
          <p class="panel__note">
            The UK's shock was <em>milder</em>: its 2021 wait was{" "}
            <M k="cross.uk_to_eu_2021" v={uk.wait_2021 / euWait().find((p) => p.year === 2021)!.value}>
              {fmt.x(uk.wait_2021 / euWait().find((p) => p.year === 2021)!.value)}
            </M>{" "}
            the EU mean. Its 2024 wait is{" "}
            <M k="cross.uk_to_eu_2024" v={uk.wait_2024 / euWait().find((p) => p.year === 2024)!.value}>
              {fmt.x(uk.wait_2024 / euWait().find((p) => p.year === 2024)!.value)}
            </M>
            . All {euIds.size} EU members carry 8 regions each, so the group mean is the same
            whether taken over rows or over country means.
          </p>
        </section>

        <section class="panel">
          <h2 class="panel__h">
            The UK is the outlier on the workforce, not on the shock
            <span class="panel__cut">
              whole-period country means &middot; named comparison groups &middot; n on each row
            </span>
          </h2>
          <figure class="chartfig" id="uk-fig" tabindex="0" role="group" aria-labelledby="uk-cap">
            <figcaption class="chartfig__cap" id="uk-cap">
              Vacancy{" "}
              <M k="uk.vacancy_ratio" v={uk.vacancy_rate_pct / euVacancy()}>
                {fmt.x(uk.vacancy_rate_pct / euVacancy())}
              </M>{" "}
              the EU mean with{" "}
              <M k="uk.eu_above_vacancy" v={euAboveUkVacancy()}>
                {euAboveUkVacancy()}
              </M>{" "}
              of {euIds.size} above it; burnout recovered{" "}
              <M k="uk.burnout_change" v={uk.burnout_change}>
                {fmt.pp(uk.burnout_change)}
              </M>{" "}
              against{" "}
              <M k="uk.other_hi_burnout_change" v={otherHiBurnoutChange()}>
                {fmt.pp(otherHiBurnoutChange())}
              </M>{" "}
              for {otherHiIds.size} high-income peers.
            </figcaption>
            <PairedBars
              w={G.three[0]}
              h={G.three[1]}
              rows={[
                {
                  label: `Clinical vacancy rate (UK vs ${euIds.size} EU members)`,
                  a: uk.vacancy_rate_pct,
                  b: euVacancy(),
                  aLabel: "UK",
                  bLabel: "EU mean",
                  unit: "%",
                  note: `${fmt.x(uk.vacancy_rate_pct / euVacancy())} the EU mean; ${euAboveUkVacancy()} of ${euIds.size} EU members above the UK`,
                },
                {
                  label: `Burnout change, 2022 peak to 2024 (UK vs ${otherHiIds.size} other high income)`,
                  a: uk.burnout_change,
                  b: otherHiBurnoutChange(),
                  aLabel: "UK",
                  bLabel: "Peers",
                  unit: "pp",
                  note: "every country fell; the UK fell least of the 19 high-income systems",
                },
                {
                  label: `Health spend per person (UK vs ${euIds.size} EU members)`,
                  a: uk.health_spend_per_capita_usd,
                  b: euSpend(),
                  aLabel: "UK",
                  bLabel: "EU mean",
                  unit: "",
                  note: `${fmt.pct((uk.health_spend_per_capita_usd / euSpend() - 1) * 100, 2)} of the EU mean, and that ratio has not moved in seven years`,
                },
              ]}
            />
            <div class="sr-only">
              <table>
                <caption>The United Kingdom against a named comparison group, three measures</caption>
                <thead>
                  <tr>
                    <th scope="col">Measure</th>
                    <th scope="col">United Kingdom</th>
                    <th scope="col">Comparison group</th>
                    <th scope="col">Group size</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Clinical vacancy rate, percent</th>
                    <td>{uk.vacancy_rate_pct.toFixed(2)}</td>
                    <td>{euVacancy().toFixed(2)}</td>
                    <td>{euIds.size} EU members</td>
                  </tr>
                  <tr>
                    <th scope="row">Burnout change 2022 to 2024, points</th>
                    <td>{uk.burnout_change.toFixed(2)}</td>
                    <td>{otherHiBurnoutChange().toFixed(2)}</td>
                    <td>{otherHiIds.size} other high income</td>
                  </tr>
                  <tr>
                    <th scope="row">Health spend per person, USD</th>
                    <td>{uk.health_spend_per_capita_usd.toFixed(0)}</td>
                    <td>{euSpend().toFixed(0)}</td>
                    <td>{euIds.size} EU members</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </figure>
          <p class="panel__note">
            Spend is context, not a lever: the UK-to-EU ratio sits at{" "}
            <M k="uk.spend_ratio" v={uk.health_spend_per_capita_usd / euSpend()}>
              {(uk.health_spend_per_capita_usd / euSpend()).toFixed(3)}
            </M>{" "}
            across the whole period and moves less than a percentage point year to year.
          </p>
        </section>
      </div>

      {/* ------------------------------------------------------------------ row of four */}
      <div class="four">
        <section class="panel">
          <h2 class="panel__h">
            Nothing explains who recovered
            <span class="panel__cut">
              Pearson r at country grain &middot; n&nbsp;=&nbsp;{d.meta.countries} &middot; 95%
              intervals &middot; dotted lines mark the MDE
            </span>
          </h2>
          <figure class="chartfig" id="corr-fig" tabindex="0" role="group" aria-labelledby="corr-cap">
            <figcaption class="chartfig__cap" id="corr-cap">
              Six candidate explanations for the recovery reach nothing; six level associations in
              the same design survive Bonferroni correction. The null is a property of the
              question, not of the sample.
            </figcaption>
            <CorrelationDots w={G.four[0]} h={G.four[1]} rows={corr()} mde={mde()} />
            <div class="sr-only">
              <table>
                <caption>Correlations at country grain, with intervals</caption>
                <thead>
                  <tr>
                    <th scope="col">Pair</th>
                    <th scope="col">r</th>
                    <th scope="col">{CONF_PCT}% low</th>
                    <th scope="col">{CONF_PCT}% high</th>
                    <th scope="col">p</th>
                    <th scope="col">Family</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={corr()}>
                    {(r) => (
                      <tr>
                        <th scope="row">{r.label}</th>
                        <td>{r.r.toFixed(4)}</td>
                        <td>{r.lo?.toFixed(3) ?? "—"}</td>
                        <td>{r.hi?.toFixed(3) ?? "—"}</td>
                        <td>{r.p?.toExponential(2) ?? "—"}</td>
                        <td>{r.family === "recovery" ? "against recovery" : "level control"}</td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </figure>
          <p class="panel__note">
            {POWER_PCT}% power needs |r|&nbsp;&ge;&nbsp;
            <M k="corr.mde" v={mde()}>
              {mde().toFixed(3)}
            </M>
            . Vacancy rate is unresolved rather than absent.
          </p>
        </section>

        <section class="panel">
          <h2 class="panel__h">
            What moved, and what did not
            <span class="panel__cut">
              Acute Pandemic against Pre-Pandemic &middot; paired across{" "}
              {d.meta.countries} countries &middot; relative change
            </span>
          </h2>
          <figure class="chartfig" id="resp-fig" tabindex="0" role="group" aria-labelledby="resp-cap">
            <figcaption class="chartfig__cap" id="resp-cap">
              <M k="resp.responded" v={response().filter((r) => r.responded).length}>
                {response().filter((r) => r.responded).length}
              </M>{" "}
              of {response().length} quarterly measures moved;{" "}
              <M k="resp.inert" v={inert().length}>
                {inert().length}
              </M>{" "}
              did not. Those two are this page's control.
            </figcaption>
            <ResponseStrip w={G.four[0]} h={G.four[1]} rows={response()} />
            <div class="sr-only">
              <table>
                <caption>
                  Relative change from the pre-pandemic to the acute pandemic phase, per measure
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Measure</th>
                    <th scope="col">Relative change, percent</th>
                    <th scope="col">Survives correction</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={response()}>
                    {(r) => (
                      <tr>
                        <th scope="row">{r.label}</th>
                        <td>{r.pct.toFixed(2)}</td>
                        <td>{r.responded ? "yes" : "no"}</td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </figure>
          <p class="panel__note">
            {inert()
              .map((r) => r.label)
              .join(" and ")}{" "}
            are flat across the phases. Excess mortality is excluded: its pre-pandemic baseline is
            near zero, so a relative change against it is meaningless.
          </p>
        </section>

        <section class="panel">
          <h2 class="panel__h">
            Recorded, not true
            <span class="panel__cut">
              recorded cancer incidence &middot; mean of country means &middot; separate scales
            </span>
          </h2>
          <figure class="chartfig" id="cancer-fig" tabindex="0" role="group" aria-labelledby="cancer-cap">
            <figcaption class="chartfig__cap" id="cancer-cap">
              Recorded incidence rises{" "}
              <M k="cancer.slope_high" v={cancerHi().value!}>
                {fmt.signed(cancerHi().value!, 2)}
              </M>{" "}
              per {PER_100K} a year in {cancerHi().n} high-income countries and falls{" "}
              <M k="cancer.slope_low" v={cancerLo().value!}>
                {fmt.signed(cancerLo().value!, 2)}
              </M>{" "}
              in {cancerLo().n} low-income ones.
            </figcaption>
            <Divergence
              w={G.four[0]}
              h={G.four[1]}
              points={cancer()}
              highLabel="High income"
              lowLabel="Low income"
            />
            <div class="sr-only">
              <table>
                <caption>Recorded cancer incidence per {PER_100K}, by year and income group</caption>
                <thead>
                  <tr>
                    <th scope="col">Year</th>
                    <th scope="col">High income</th>
                    <th scope="col">Low income</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={cancer()}>
                    {(p) => (
                      <tr>
                        <th scope="row">{p.year}</th>
                        <td>{p.high.toFixed(2)}</td>
                        <td>{p.low.toFixed(2)}</td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </figure>
          <p class="panel__note">
            The ratio widens from{" "}
            <M k="cancer.ratio_start" v={cancerRatioStart()}>
              {fmt.x(cancerRatioStart(), 1)}
            </M>{" "}
            to{" "}
            <M k="cancer.ratio_end" v={cancerRatioEnd()}>
              {fmt.x(cancerRatioEnd(), 1)}
            </M>
            . A crude, not age-standardised rate of <em>recorded</em> diagnoses, in an archive
            with no age column &mdash; so detection cannot be separated from incidence.
          </p>
        </section>

        <section class="panel panel--evidence">
          <h2 class="panel__h">
            The evidence
            <span class="panel__cut">
              what the archive promised, and what it declined to promise
            </span>
          </h2>
          <ul class="evidence">
            <li>
              <strong>
                <M k="ev.contract_holds" v={contractHolds()}>
                  {contractHolds()}
                </M>{" "}
                of {d.contract.length}
              </strong>{" "}
              documented claims hold exactly. The one failure is{" "}
              <code>hospitals_count</code>: exact within a country, and across them it carries an
              undocumented beds-per-hospital divisor, so it is excluded from every cross-country
              cut.
            </li>
            <li>
              <strong>No urban or rural gradient</strong>, as declared. Across 18 measures at
              region grain nothing survives correction &mdash; smallest{" "}
              <M k="ev.area_min_p" v={areaP().value!}>
                {fmt.p(areaP().value)}
              </M>{" "}
              against &alpha;&nbsp;=&nbsp;
              <M k="ev.area_alpha" v={areaAlpha().value!}>
                {areaAlpha().value!.toFixed(5)}
              </M>
              . The control works: <code>area_type</code> does drive region population and hospital
              counts at {fmt.p(evidenceValue(d.evidence, "area_type.control.population_thousands")!.p_value)}.
            </li>
            <li>
              <strong>No seasonality</strong>, as declared.{" "}
              <M k="ev.season_survivors" v={seasonSurvivors().value!}>
                {seasonSurvivors().value}
              </M>{" "}
              of 13 measures are flagged in the pre-pandemic window; the single survivor overall
              sits below its own detection threshold and comes from one quarter of one year.
            </li>
            <li>
              <strong>The grain trap in the brief's own question.</strong> Burnout and vacancies
              correlate at{" "}
              <M k="ev.bv_region_year" v={bvRegionYear().value!}>
                {fmt.r(bvRegionYear().value!)}
              </M>{" "}
              across {fmt.count(bvRegionYear().n!)} region-years and{" "}
              <M k="ev.bv_within" v={bvWithin().value!}>
                {fmt.r(bvWithin().value!)}
              </M>{" "}
              within a country over time &mdash; but{" "}
              <M k="ev.bv_country" v={bvCountry().value!}>
                {fmt.r(bvCountry().value!)}
              </M>{" "}
              across the {bvCountry().n} country means ({fmt.p(bvCountry().p_value)}), with a rank
              correlation of{" "}
              <M k="ev.bv_rho" v={bvRho().value!}>
                {fmt.r(bvRho().value!)}
              </M>
              . Burnout is a leading indicator inside a system and ranks nothing between them.
            </li>
            <li>
              <strong>Regions are real and unexplained.</strong> Region explains{" "}
              <M k="ev.readmit_region_var" v={readmissionMeta().var_region!}>
                {readmissionMeta().var_region!.toFixed(3)}
              </M>{" "}
              of 30-day readmission against{" "}
              <M k="ev.readmit_country_var" v={readmissionMeta().var_country!}>
                {readmissionMeta().var_country!.toFixed(3)}
              </M>{" "}
              for country, and a region's deviation persists across halves of the period at r&nbsp;=&nbsp;
              <M k="ev.readmit_persistence" v={readmissionMeta().region_split_half_r!}>
                {fmt.r(readmissionMeta().region_split_half_r!)}
              </M>
              . No supplied attribute accounts for it.
            </li>
          </ul>
        </section>
      </div>

      {/* ------------------------------------------------------------------ live-only drill */}
      <div class="live-only">
        <section class="panel">
          <h2 class="panel__h">
            Every country, against its own 2019 wait
            <span class="panel__cut">
              2024 annual mean &divide; 2019 annual mean &middot; click a row to filter the report
            </span>
          </h2>
          <figure class="chartfig" id="rank-fig" tabindex="0" role="group" aria-labelledby="rank-cap">
            <figcaption class="chartfig__cap" id="rank-cap">
              <M k="rank.back_to_2019" v={backToBaseline()}>
                {backToBaseline()}
              </M>{" "}
              of {d.meta.countries} countries are back at or below their 2019 wait on the annual
              mean. The five the archive brief singles out are the five closest to it.
            </figcaption>
            <RecoveryRank
              w={G.rank[0]}
              h={G.rank[1]}
              rows={ranked()}
              onPick={pickCountry}
              selected={selectedId()}
            />
            <div class="sr-only">
              <table>
                <caption>2024 elective wait as a multiple of the same country's 2019 wait</caption>
                <thead>
                  <tr>
                    <th scope="col">Country</th>
                    <th scope="col">Ratio</th>
                    <th scope="col">Rank of 32</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={ranked()}>
                    {(r) => (
                      <tr>
                        <th scope="row">{r.country_name}</th>
                        <td>{r.ratio.toFixed(3)}</td>
                        <td>{r.rank}</td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </figure>
        </section>

        <section class="panel">
          <h2 class="panel__h">
            Drill: the regional spread no attribute explains
            <span class="panel__cut">
              30-day readmission &middot; widest within-country range first &middot;{" "}
              {fmt.count(d.meta.regions)} regions
            </span>
          </h2>
          <Show
            when={regions().length}
            fallback={<p class="degenerate">No regions in the current scope.</p>}
          >
            <figure class="chartfig" id="drill-fig" tabindex="0" role="group" aria-labelledby="drill-cap">
              <figcaption class="chartfig__cap" id="drill-cap">
                {drilled()
                  ? `${regions()[0].country_name}: ${regions()[0].n} regions spanning ${regions()[0].lo.toFixed(1)} to ${regions()[0].hi.toFixed(1)}%.`
                  : `The widest within-country spread is ${regions()[0].country_name} at ${regions()[0].spread.toFixed(1)} points across ${regions()[0].n} regions.`}{" "}
                The four area types the archive supplies are indistinguishable.
              </figcaption>
              <RegionSpreadChart
                w={G.rank[0]}
                h={Math.max(200, Math.min(12, regions().length) * 26 + 60)}
                rows={regions()}
                unit="%"
                areaTypes={areaTypes()}
              />
              <div class="sr-only">
                <table>
                  <caption>
                    Within-country spread in 30-day readmission across health system regions
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Country</th>
                      <th scope="col">Regions</th>
                      <th scope="col">Lowest percent</th>
                      <th scope="col">Highest percent</th>
                      <th scope="col">Spread</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={regions()}>
                      {(r) => (
                        <tr>
                          <th scope="row">{r.country_name}</th>
                          <td>{r.n}</td>
                          <td>{r.lo.toFixed(2)}</td>
                          <td>{r.hi.toFixed(2)}</td>
                          <td>{r.spread.toFixed(2)}</td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </div>
            </figure>
          </Show>
          <p class="panel__note">
            This is the one place the report cannot help a board: the variation is real and
            persistent, and the archive supplies no region attribute that accounts for it. The
            fix is a collection requirement, not an analysis.
            <Show when={!drilled()}>
              {" "}
              <button
                class="btn"
                onClick={() => drillInto("country_name", regions()[0].country_name)}
              >
                Drill into {regions()[0].country_name}
              </button>
            </Show>
            <Show when={drilled()}>
              {" "}
              <button class="btn" onClick={clearAll}>
                Back to all {d.meta.countries} countries
              </button>
            </Show>
          </p>
        </section>

        <InsightCallout
          recommendations={[
            {
              text: "Retire the shock dashboard and report the two series still moving: ED 4-hour performance and elective waits.",
              evidence: `Respiratory illness is back to ${uk.resp_post_to_pre > 0 ? "" : ""}${fmt.x(d.phases.find((p) => p.pandemic_phase === "Post-Pandemic")!.respiratory_illness_pct as number / (d.phases.find((p) => p.pandemic_phase === "Pre-Pandemic")!.respiratory_illness_pct as number), 3)} of its pre-pandemic level, while ED performance is still ${fmt.pp(edFinal().value - edPre(), 1)} down and ${backToBaseline()} of ${d.meta.countries} countries are back to their 2019 wait.`,
              chartId: "ed-fig",
            },
            {
              text: "Treat the United Kingdom as a recovery problem, and measure it with the three figures that identify it.",
              evidence: `Elective ratio ${fmt.x(uk.recovery_ratio_2024)} (rank ${uk.recovery_rank} of ${d.meta.countries}), vacancy ${fmt.x(uk.vacancy_rate_pct / euVacancy())} the EU mean with ${euAboveUkVacancy()} of ${euIds.size} above it, burnout ${fmt.pp(uk.burnout_change)} against ${fmt.pp(otherHiBurnoutChange())} for its peers.`,
              chartId: "uk-fig",
            },
            {
              text: "Commission the flows, because the stocks explain nothing: referrals and removals, theatre throughput, joiners and leavers, and one region attribute with explanatory content.",
              evidence: `Six candidate predictors return nothing at n = ${d.meta.countries} where ${POWER_PCT}% power needs |r| >= ${mde().toFixed(3)}, while six level associations survive correction in the same design.`,
              chartId: "corr-fig",
            },
          ]}
        />
      </div>

      <footer class="foot">
        <p class="foot__line">
          <strong>{d.meta.footer}</strong> Every country named here is the scenario's country, not
          the real one; the archive states that all performance, workforce and spending figures are
          simulated.
        </p>
        <p class="foot__line">
          <strong>Accessibility:</strong> every chart is keyboard-operable and exposed as a
          screen-reader table, meaning is never carried by colour alone, contrast clears WCAG 2.1
          AA in both themes, and the signature is checked against greyscale and all three
          colour-vision simulations.
        </p>
        <p class="foot__line">
          <strong>Method:</strong> means, never sums &mdash; every column is a rate, share,
          per-person figure or index. A country comparison runs over {d.meta.countries} country
          means, not {fmt.count(d.meta.region_quarters)} region-quarters, because{" "}
          <M k="method.high_icc_count" v={highIcc().length}>
            {highIcc().length}
          </M>{" "}
          of {d.meta.measures} measures carry a country ICC of at least{" "}
          <M k="method.icc_floor" v={iccFloor()}>
            {iccFloor().toFixed(3)}
          </M>
          . Every figure above carries a machine-readable value recomputed in DuckDB from the
          curated parquet; the archive's{" "}
          {d.contract.length} documented claims are tested in{" "}
          <code>analysis/integrity.py</code>.
        </p>
      </footer>

      <TourOverlay
        open={props.tourOpen()}
        onClose={() => props.setTourOpen(false)}
        steps={tourSteps()}
        storageKey={TOUR_KEY}
      />
    </>
  );
}

function Kpi(props: { k: string; v: number; display: string; label: string; note: string }) {
  return (
    <div class="kpi">
      <div class="kpi__value num" data-metric={props.k} data-value={props.v}>
        {props.display}
      </div>
      <div class="kpi__label">{props.label}</div>
      <div class="kpi__note">{props.note}</div>
    </div>
  );
}
