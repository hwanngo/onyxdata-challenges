import { For, Show, createMemo, createResource, createSignal, onMount, type JSX } from "solid-js";
import {
  Breadcrumb, ChartFigure, FilterChips, ThemeToggle, TourOverlay, clearAll, drillInto, filters, isActive, registerLiveRegion,
  toggle, tourAlreadySeen, type TourStep,
} from "@onyxdata/dna-kit";
import {
  AbsenceGrid, Bars, EnpsScatter, Fit, GapLine, GradeMirror, Hiring, LAYERS, MissingLayers, ReasonShift, REST, StepUp, StoreDumbbells,
  StoreStrip, WaveLines, ageRows, controlTally, ownTally, regionRows,
} from "./charts";
import {
  CAREER, COMPARISON, CONF_PCT, HOURS, LABELS, MIN_RESPONSES, PAY, SITE_TYPES, SOURCES, absenceRows, careerEarly, exitBands, f1, fillRows, gbp2,
  int, leavers, loadBundle, minus, monthsOf, payGap, pct0, pct1, rate, signed0, signed1, siteScoped, sourceRows, storesOnly, tally, unsupported, valuesOf,
  waves, type Bundle, type Field,
} from "./data";

const TOUR_KEY = "wealdmere-2026-12-tour-seen";
const TOUR: TourStep[] = [
  { h: "Start with the missing layers", p: "Each column is one quarter of people choosing to leave, stacked by the reason they gave. The dashed outline is the height before the Reset, so the gap is what went away." },
  { h: "Click a reason to follow it", p: "Click a layer, a reason or a legend button. Every turnover chart then counts only the people who left for that reason. Click again to undo." },
  { h: "Drill from region to store", p: "Click a region to open its stores, then a store to filter the whole report to it. The path above the chart takes you back." },
  { h: "Panels tell you what they can't split", p: "The survey is anonymous, so it cannot be cut by age or gender. When a filter does not apply to a panel, the panel says so." },
  { h: "Check the method", p: "Method and checks lists how each number was measured and every promise in the data dictionary that we tested. The page address holds your filters, so you can share a view." },
];
const TURNOVER: Field[] = ["site_type", "region", "store_format", "site", "age", "source", "shift", "gender", "reason"];
const SITES: Field[] = ["site_type", "region", "store_format", "site"];

/** A rendered figure. verify_metrics.py recomputes every one of these from Parquet. */
const M = (p: { id: string; v: number; t: string }) => <span class="num" data-metric={p.id} data-value={p.v}>{p.t}</span>;

function Scope(props: { supported: Field[]; fixed?: string }) {
  const off = () => (props.fixed ? filters().map((f) => LABELS[f.field as Field]) : unsupported(filters(), props.supported));
  return <Show when={off().length}><p class="scope live-only">{props.fixed ?? `Not split by ${off().join(", ").toLowerCase()}: this data does not carry it.`}</p></Show>;
}
function Panel(props: { id: string; title: string; children: JSX.Element; class?: string }) {
  return <section class={`panel ${props.class ?? ""}`} aria-labelledby={`${props.id}-t`}><h2 id={`${props.id}-t`} class="panel__title">{props.title}</h2>{props.children}</section>;
}

export default function Dashboard(props: { poster: boolean }) {
  const [bundle] = createResource(loadBundle);
  onMount(() => {
    if (props.poster) return void document.documentElement.setAttribute("data-theme", "light");
    let saved: string | null = null;
    try { saved = localStorage.getItem("datadna-theme"); } catch { /* private mode */ }
    document.documentElement.setAttribute("data-theme", saved ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  });
  return (
    <Show when={!bundle.error} fallback={<p class="loading" role="alert">The data did not load. Refresh the page to try again.</p>}>
      <Show when={bundle()} fallback={<p class="loading" role="status">Loading the people review…</p>}>
        {(b) => <Report b={b()} poster={props.poster} />}
      </Show>
    </Show>
  );
}

function Report(props: { b: Bundle; poster: boolean }) {
  const b = props.b, ev = b.evidence, big = props.poster;
  const [tour, setTour] = createSignal(false);
  const [method, setMethod] = createSignal(false);
  const PRE = monthsOf(b, "Pre-Reset"), POST = monthsOf(b, "Post-Reset");

  // ---------------------------------------------------------- fixed facts (never filtered; used in the decisions)
  const targetedAt = (type: string) => rate(tally(b, [], { fallback: [type] })[0], POST, [PAY, HOURS]);
  /** Mean agreement with the rota statement; survey rows are [site, wave, n, promoters, detractors, rota, pay, career] sums. */
  const rota = (type: string, wave: number) => {
    const r = b.survey.filter((x) => x[1] === wave && b.sites[x[0]].type === type);
    return r.reduce((a, x) => a + x[5], 0) / r.reduce((a, x) => a + x[2], 0);
  };
  const contract = tally(b, [], { fallback: ["Store"], group: "contract" });
  const fallOf = (t: (typeof contract)[0]) => 100 * (1 - rate(t, POST) / rate(t, PRE));
  const early = careerEarly(b);
  const promo = (p: string) => { const r = b.promotions.find((x) => x.p === p)!; return { n: r.n, rate: (1200 * r.n) / r.base }; };
  const stepAt = (ym: string) => { const r = b.ladder.find((x) => x.ym === ym)!; return r.g3 - r.g1; };
  const src0 = sourceRows(b, []);
  const board = src0.find((r) => r.source === "Job Board")!, referral = src0.find((r) => r.source === "Employee Referral")!;
  const gapAt = (ym: string) => b.paygap.find((x) => x.ym === ym)!.gap;
  const abs0 = absenceRows(b, []), night = abs0.rows[0], dayDc = abs0.rows[2];

  // ---------------------------------------------------------- selection
  const own = createMemo(() => ownTally(b)), ctl = createMemo(() => controlTally(b));
  const ownAll = createMemo(() => ownTally(b, ["reason"]));
  const subject = createMemo(() => {
    const f = filters();
    const s = valuesOf(f, "site"), r = valuesOf(f, "region"), t = valuesOf(f, "site_type"), m = valuesOf(f, "store_format");
    return s.length ? s.join(", ") : r.length ? `${r.join(", ")} sites` : t.length ? t.map((x) => (x === "Head Office" ? x : `${x}s`)).join(", ") : m.length ? `${m.join(", ")} stores` : "Stores";
  });
  const pre = createMemo(() => rate(own(), PRE)), post = createMemo(() => rate(own(), POST));
  const fair = createMemo(() => storesOnly(b, filters()));
  const any = () => filters().length > 0;
  const did = createMemo(() => !fair() ? NaN : post() - pre() - (rate(ctl(), POST) - rate(ctl(), PRE)));
  const targeted = createMemo(() => (100 * (rate(ownAll(), PRE, [PAY, HOURS]) - rate(ownAll(), POST, [PAY, HOURS]))) / (rate(ownAll(), PRE) - rate(ownAll(), POST)));
  const careerShare = (ms: number[]) => (100 * leavers(ownAll(), ms, [CAREER])) / leavers(ownAll(), ms);
  const exits = createMemo(() => exitBands(b, filters()));
  const regions = createMemo(() => regionRows(b));
  const ages = createMemo(() => ageRows(b));
  const sources = createMemo(() => sourceRows(b, filters()));
  const fills = createMemo(() => fillRows(b, filters()));
  const absence = createMemo(() => { const a = absenceRows(b, filters()); return { ...a, rows: a.rows.filter((r) => Number.isFinite(r.all)) }; });
  const gap = createMemo(() => payGap(b, filters()));
  const own3 = createMemo(() => waves(b, filters())), others3 = waves(b, [], COMPARISON);
  const openRegion = createMemo(() => { const r = valuesOf(filters(), "region"); return r.length === 1 ? regions().find((x) => x.region === r[0]) : undefined; });
  const drill = (field: Field, v: string) => (isActive(field, v) ? toggle(field, v) : drillInto(field, v));
  const pickAbsence = (r: { type: string; shift: string }) => { toggle("site_type", r.type); if (r.type === "Distribution Centre" && !isActive("shift", r.shift)) toggle("shift", r.shift); };

  onMount(() => { if (!props.poster && !tourAlreadySeen(TOUR_KEY)) setTour(true); });

  const hero = (
    <Panel id="layers" class="p-hero" title="Pay and hours came off the top. Career stayed at the base.">
      <ul class="legend">
        <For each={[...LAYERS].reverse()}>{(l) => <li><Show when={l.reason && !big} fallback={<span class="legend__k"><i class="sw" style={{ background: l.fill }} />{l.label}</span>}>
          <button type="button" class="legend__k" aria-pressed={isActive("reason", l.reason!)} onClick={() => toggle("reason", l.reason!)}><i class="sw" style={{ background: l.fill }} />{l.label}</button></Show></li>}</For>
        <Show when={!big}><li><span class="legend__k"><i class="sw sw--line" />Sites outside the Reset</span></li>
        <li><span class="legend__k"><i class="sw sw--ghost" />Pre-Reset average</span></li></Show>
      </ul>
      <ChartFigure id="fig-layers" caption={`${subject()}: voluntary leavers per 100 colleagues a year, by quarter and reason`} columns={["Period", ...LAYERS.map((l) => l.label), "Total", "Outside the Reset"]}
        rows={[["Before the Reset", PRE], ["After the Reset", POST]].map(([n, ms]) => [n as string, ...LAYERS.map((l) => f1(rate(own(), ms as number[], [...l.idx]))), f1(rate(own(), ms as number[])), f1(rate(ctl(), ms as number[]))])}>
        <Fit h={big ? 444 : 400}>{(w, h) => <MissingLayers b={b} own={own()} ctl={ctl()} w={w} h={h} big={big} subject={subject()} />}</Fit>
      </ChartFigure>
    </Panel>
  );
  const reasons = (
    <Panel id="reasons" class="p-reasons" title="Only the two reasons the Reset aimed at collapsed">
      <ChartFigure id="fig-reasons" caption={`${subject()}: leavers per 100 a year by reason, before and after`} columns={["Reason", "Before", "After"]}
        rows={[["Pay", [PAY]], ["Hours and Scheduling", [HOURS]], ["Career Progression", [CAREER]], ["Every other reason", REST]].map(([n, r]) => [n as string, f1(rate(ownAll(), PRE, r as number[])), f1(rate(ownAll(), POST, r as number[]))])}>
        <Fit h={big ? 364 : 350}>{(w, h) => <ReasonShift b={b} own={ownAll()} w={w} h={h} big={big} />}</Fit>
      </ChartFigure>
      <p class="note"><Show when={any()}>All stores: </Show>The {"16-hour"} floor is not the whole story: full-time store colleagues, whom it could not touch, left <M id="ft.fall" v={fallOf(contract[1])} t={pct0(fallOf(contract[1]))} /> less, part-timers <M id="pt.fall" v={fallOf(contract[0])} t={pct0(fallOf(contract[0]))} />.</p>
    </Panel>
  );
  const step = (
    <Panel id="step" class="p-step" title="The step up to team leader pays less than it did">
      <ChartFigure id="fig-step" caption="Stores: median hourly base pay, entry grade and team leader" columns={["Month", "Entry grade", "Team leader"]} rows={b.ladder.map((r) => [r.ym, gbp2(r.g1), gbp2(r.g3)])}>
        <Fit h={big ? 378 : 300}>{(w, h) => <StepUp b={b} w={w} h={h} big={big} />}</Fit>
      </ChartFigure>
      <p class="note">Moves out of the entry grade: <M id="promo.pre" v={promo("Pre-Reset").rate} t={f1(promo("Pre-Reset").rate)} /> then <M id="promo.post" v={promo("Post-Reset").rate} t={f1(promo("Post-Reset").rate)} /> per 100 a year, on only <M id="promo.n_pre" v={promo("Pre-Reset").n} t={int(promo("Pre-Reset").n)} /> and <M id="promo.n_post" v={promo("Post-Reset").n} t={int(promo("Post-Reset").n)} /> promotions.</p>
      <Scope supported={[]} fixed="Covers all stores; filters do not change it." />
    </Panel>
  );
  const stores = (
    <Panel id="stores" class="p-stores" title="Where a store starts matters more than how far it fell">
      <div class="live-only"><Breadcrumb /></div>
      <ChartFigure id="fig-stores" caption="Store voluntary turnover after the Reset, per 100 a year, by region" columns={["Region", "Before", "After", "Stores"]} rows={regions().map((r) => [r.region, f1(r.pre), f1(r.post), r.stores.length])}>
        <Fit h={big ? 284 : 380}>{(w, h) => <Show when={!big && openRegion()} fallback={<StoreStrip rows={regions()} w={w} h={h} big={big} onRegion={(r) => drill("region", r)} />}>
          {(r) => <StoreDumbbells rows={r().stores} w={w} h={h} onStore={(s) => drill("site", s)} />}</Show>}</Fit>
      </ChartFigure>
      <p class="note">{!big && openRegion() ? "Each line is a store. All stores: " : "Dots are stores, bars are regions. "}<M id="rise.observed" v={ev.rising_observed} t={int(ev.rising_observed)} /> of 60 stores rose; chance alone would give about <M id="rise.expected" v={ev.rising_expected} t={ev.rising_expected.toFixed(0)} /> if every store improved by the same share.</p>
      <Show when={valuesOf(filters(), "site_type").length}><p class="scope live-only">Stores only; the site type filter does not apply here.</p></Show>
    </Panel>
  );
  const hiring = (
    <Panel id="hiring" class="p-hiring" title="The biggest hiring channel keeps the fewest people">
      <ChartFigure id="fig-hiring" caption="First-year resignation and offer acceptance by hiring channel" columns={["Channel", "Hires", "Resigned in first year", "Offers accepted"]} rows={sources().map((r) => [r.source, r.hires, pct1((100 * r.resigned) / r.hires), pct1((100 * r.accepted) / r.offers)])}>
        <Fit h={big ? 284 : 300}>{(w, h) => <Hiring rows={sources()} w={w} h={h} big={big} />}</Fit>
      </ChartFigure>
      <p class="note">Hires from January 2024 to September 2025, so all had a full year to leave. Offers cover all 33 months.</p>
      <Scope supported={["site_type", "region", "store_format", "site", "age", "source", "shift", "gender"]} />
    </Panel>
  );
  const age = (
    <Panel id="age" class="p-age" title="Under-25s leave fastest">
      <ChartFigure id="fig-age" caption="Voluntary leavers per 100 a year by age band, all sites, 33 months" columns={["Age", "Leavers per 100"]} rows={ages().map((r) => [r.label, f1(r.v)])}>
        <Fit h={big ? 284 : 260}>{(w, h) => <Bars name="Voluntary turnover by age band" w={w} h={h} big={big} rows={ages().map((r) => ({ label: r.label, v: r.v, text: f1(r.v), field: "age" as Field, aria: `${r.label}: ${f1(r.v)} per 100 a year` }))} />}</Fit>
      </ChartFigure>
      <p class="note">Per 100 a year, {any() ? "your selection" : "all sites"}, 33 months.</p>
      <Scope supported={TURNOVER} />
    </Panel>
  );
  const absent = (
    <Panel id="absence" class="p-absence" title="Night shift loses twice the days, and winter adds more">
      <ChartFigure id="fig-absence" caption="Working days lost to sickness as a share of available days" columns={["Group", "Q1", "Q2", "Q3", "Q4", "All"]} rows={absence().rows.map((r) => [r.label, ...r.q.map(pct1), pct1(r.all)])}>
        <Fit h={big ? 284 : 280}>{(w, h) => <AbsenceGrid rows={absence().rows} company={absence().company} w={w} h={h} big={big} onPick={pickAbsence} />}</Fit>
      </ChartFigure>
      <p class="note">Percent of available days lost. {any() ? "Selection" : "Company"} average <M id="absence.company" v={absence().company} t={pct1(absence().company)} />.</p>
      <Scope supported={[...SITES, "shift"]} />
    </Panel>
  );
  const pay = (
    <Panel id="pay" class="p-pay" title="The pay gap is about who works in which grade">
      <ChartFigure id="fig-pay" caption="Share of all women and all men in each grade, and the median pay gap within it, April 2026" columns={["Grade", "Women", "Men", "Gap within grade"]} rows={gap().rows.map((r) => [`G${r.grade}`, pct1(r.womenShare), pct1(r.menShare), Number.isFinite(r.gap) ? pct1(r.gap) : "too few"])}>
        <Fit h={big ? 186 : 250}>{(w, h) => <GradeMirror rows={gap().rows} w={w} h={h} big={big} />}</Fit>
      </ChartFigure>
      <ChartFigure id="fig-gap" caption="Company median gender pay gap by month" columns={["Month", "Gap"]} rows={b.paygap.map((r) => [r.ym, pct1(r.gap)])}>
        <Fit h={big ? 96 : 120}>{(w, h) => <GapLine b={b} w={w} h={h} big={big} />}</Fit>
      </ChartFigure>
      <p class="note">Median base pay, April 2026: gap <M id="gap.now" v={gap().gap} t={minus(pct1(gap().gap))} />. <Show when={!any()} fallback="The line shows the whole company.">With men's grade mix, women's gap would be near zero (<M id="gap.mix" v={ev.gap_at_mens_grade_mix} t={pct1(ev.gap_at_mens_grade_mix).replace("-", "\u2212")} />).</Show></p>
      <Scope supported={["site_type", "region", "store_format", "site", "age", "source", "shift", "gender"]} />
    </Panel>
  );
  const Rec = (p: { n: number; h: string; children: JSX.Element }) => <li class="rec"><h3><span class="rec__n">{p.n}</span>{p.h}</h3><p>{p.children}</p></li>;
  const recs = (
    <section class="p-recs" aria-labelledby="recs-t">
      <h2 id="recs-t" class="recs__t">What the 2027 people plan should prioritise</h2>
      <ol class="recs">
        <Rec n={1} h="Keep the Reset. Trial it in the contact centre.">Pay and hours cost it <M id="rec.cc_targeted" v={targetedAt("Contact Centre")} t={f1(targetedAt("Contact Centre"))} /> leavers per 100 a year. It rates rotas <M id="rec.cc_rota" v={rota("Contact Centre", 2)} t={f1(rota("Contact Centre", 2))} /> out of 5; stores gave <M id="rec.store_rota" v={rota("Store", 0)} t={f1(rota("Store", 0))} /> before the Reset.</Rec>
        <Rec n={2} h="Build a first step up, inside year one"><M id="rec.career_early" v={early.share} t={pct0(early.share)} /> of store career leavers go within a year. Pilot a paid senior-colleague step between entry grade and team leader.</Rec>
        <Rec n={3} h="Move hiring from job boards to referrals">Job boards bring <M id="rec.board_hires" v={board.hires} t={int(board.hires)} /> hires and lose <M id="rec.board_fy" v={(100 * board.resigned) / board.hires} t={pct0((100 * board.resigned) / board.hires)} /> in a year. Referrals bring <M id="rec.ref_hires" v={referral.hires} t={int(referral.hires)} /> and lose <M id="rec.ref_fy" v={(100 * referral.resigned) / referral.hires} t={pct0((100 * referral.resigned) / referral.hires)} />. Test a referral bonus first.</Rec>
        <Rec n={4} h="Plan night cover before October">Distribution nights lose <M id="rec.night" v={night.all} t={pct1(night.all)} /> of days against <M id="rec.day" v={dayDc.all} t={pct1(dayDc.all)} /> on days, and <M id="rec.night_q4" v={night.q[3]} t={pct1(night.q[3])} /> in Q4.</Rec>
        <Rec n={5} h="Check the pay gap at every pay round">The Reset month cut it from <M id="rec.gap_before" v={gapAt("2025-03")} t={pct1(gapAt("2025-03"))} /> to <M id="rec.gap_after" v={gapAt("2025-04")} t={pct1(gapAt("2025-04"))} />. The next round took it back to <M id="rec.gap_next" v={gapAt("2026-04")} t={pct1(gapAt("2026-04"))} />.</Rec>
      </ol>
    </section>
  );
  const Kpi = (p: { l: string; children: JSX.Element; note: JSX.Element }) => <div class="kpi"><dt>{p.l}</dt><dd class="kpi__v">{p.children}</dd><dd class="kpi__n">{p.note}</dd></div>;
  const mast = (
    <header class="mast">
      <div>
        <p class="eyebrow">Wealdmere Group people review, January 2024 to September 2026</p>
        <h1>The Reset cut leaving over pay and hours. <em>It didn't touch career.</em></h1>
        <p class="sub">Stores got four-week rotas, a 16-hour minimum and higher pay in April 2025. We compare the 15 months before with the 15 months from July 2025. That is strong evidence, not proof of cause.</p>
      </div>
      <dl class="kpis">
        <Kpi l={`${subject()}: turnover`} note="leavers per 100 a year"><M id="kpi.pre" v={pre()} t={f1(pre())} /> → <M id="kpi.post" v={post()} t={f1(post())} /></Kpi>
        <Kpi l="Against other sites" note={<Show when={!filters().length} fallback={fair() ? "points, against sites outside the Reset" : "only stores had the Reset"}>{CONF_PCT}% interval <M id="kpi.did_lo" v={ev.did_lo} t={signed1(ev.did_lo)} /> to <M id="kpi.did_hi" v={ev.did_hi} t={signed1(ev.did_hi)} /></Show>}><M id="kpi.did" v={did()} t={signed1(did())} /></Kpi>
        <Kpi l="Fall from pay and hours" note="share of the whole fall"><M id="kpi.targeted" v={targeted()} t={targeted() >= 0 && targeted() <= 100 ? pct0(targeted()) : "n/a"} /></Kpi>
        <Kpi l="Leavers citing career" note={any() ? "share of voluntary leavers" : "now the top reason in stores"}><M id="kpi.career_pre" v={careerShare(PRE)} t={pct0(careerShare(PRE))} /> → <M id="kpi.career_post" v={careerShare(POST)} t={pct0(careerShare(POST))} /></Kpi>
        <Kpi l="Gone within a year" note={any() ? "of voluntary leavers" : "of voluntary leavers, all sites"}><M id="kpi.first_year" v={exits().firstYear} t={pct1(exits().firstYear)} /></Kpi>
      </dl>
    </header>
  );
  const foot = <footer class="foot"><strong>Synthetic data, DataDNA December 2026 challenge.</strong> Turnover: voluntary leaving rows over month-end headcount, times 12; Transition quarter left out. Pay gap: base pay only, not the statutory measure. Accessible: colour is never the only cue; the live version works by keyboard and screen reader.</footer>;

  if (props.poster) return <main class="poster-sheet">{mast}{hero}{reasons}{step}{stores}{hiring}{age}{absent}{pay}{recs}{foot}</main>;
  return (
    <>
      <a class="skip-link" href="#main">Skip to the report</a>
      <div class="sr-only" aria-live="polite" ref={(el) => registerLiveRegion(el)} />
      {mast}
      <div class="toolbar" role="region" aria-label="Filters">
        <div class="toolbar__row">
          <For each={SITE_TYPES}>{(t) => <button type="button" class="btn" aria-pressed={isActive("site_type", t)} onClick={() => toggle("site_type", t)}>{t}</button>}</For>
          <select class="select" aria-label="Filter by region" onChange={(e) => { if (e.currentTarget.value) toggle("region", e.currentTarget.value); e.currentTarget.value = ""; }}>
            <option value="">Region</option><For each={[...new Set(b.sites.map((s) => s.region))].sort()}>{(r) => <option>{r}</option>}</For></select>
          <select class="select" aria-label="Filter by store format" onChange={(e) => { if (e.currentTarget.value) toggle("store_format", e.currentTarget.value); e.currentTarget.value = ""; }}>
            <option value="">Store format</option><For each={["Large Format", "Standard", "Compact"]}>{(r) => <option>{r}</option>}</For></select>
          <select class="select" aria-label="Filter by hiring channel" onChange={(e) => { if (e.currentTarget.value) toggle("source", e.currentTarget.value); e.currentTarget.value = ""; }}>
            <option value="">Hired via</option><For each={SOURCES}>{(r) => <option>{r}</option>}</For></select>
          <span class="toolbar__gap" />
          <button type="button" class="btn" onClick={() => setMethod(true)}>Method and checks</button>
          <button type="button" class="btn" aria-label="Open the guided tour" onClick={() => setTour(true)}>?</button>
          <ThemeToggle />
        </div>
        <FilterChips labels={LABELS} hint="Nothing filtered. Click any mark, or pick a site type, to filter the report." />
        <Show when={filters().length}><p class="scope">Headings describe the whole company. Numbers and charts show your selection.</p></Show>
      </div>
      <main id="main" tabindex="-1">
        <Show when={Number.isFinite(pre()) || Number.isFinite(post()) || !siteScoped(filters())} fallback={<p class="empty">No colleagues match these filters. <button type="button" class="btn" onClick={clearAll}>Clear filters</button></p>}>
          <div class="grid-top">{hero}{reasons}{step}</div>
          <div class="grid-mid">
            {stores}{hiring}{age}{absent}{pay}
            <Panel id="exit" title="Half of leavers never reach a first anniversary">
              <ChartFigure id="fig-exit" caption="Voluntary leavers by time served" columns={["Time served", "Share of leavers"]} rows={exits().bands.map((r) => [r.label, pct1(r.share)])}>
                <Fit h={240}>{(w, h) => <Bars name="Time served by voluntary leavers" left={126} w={w} h={h} big={false} rows={exits().bands.map((r) => ({ label: r.label, v: r.share, text: pct0(r.share), aria: `${r.label}: ${pct1(r.share)}` }))} />}</Fit>
              </ChartFigure><p class="note">Share of all voluntary leavers in 33 months.</p><Scope supported={TURNOVER} />
            </Panel>
            <Panel id="survey" title="Store sentiment jumped once, then held">
              <ChartFigure id="fig-waves" caption="eNPS by survey wave" columns={["Wave", subject(), "Outside the Reset"]} rows={own3().map((r, i) => [r.wave, signed0(r.enps), signed0(others3[i].enps)])}>
                <Fit h={210}>{(w, h) => <WaveLines stores={own3()} others={others3} subject={subject().length > 14 ? "Selection" : subject()} w={w} h={h} />}</Fit>
              </ChartFigure>
              <p class="note">eNPS went from <M id="enps.first" v={own3()[0].enps} t={signed1(own3()[0].enps)} /> to <M id="enps.last" v={own3()[2].enps} t={signed1(own3()[2].enps)} />. Agreement with "I can see a future here" went from <M id="career.first" v={own3()[0].career} t={own3()[0].career.toFixed(2)} /> to <M id="career.last" v={own3()[2].career} t={own3()[2].career.toFixed(2)} /> out of 5<Show when={!any()}>, a smaller rise than rota or pay</Show>.</p>
              <Scope supported={SITES} />
            </Panel>
            <Panel id="lead" title="Low store eNPS comes before high turnover">
              <ChartFigure id="fig-lead" caption="Store eNPS in October 2025 against voluntary turnover from November to April" columns={["Measure", "Value"]} rows={[["Spearman correlation", ev.enps_oct25_rho.toFixed(2)], ["Stores", ev.enps_oct25_n]]}>
                <Fit h={280}>{(w, h) => <EnpsScatter b={b} w={w} h={h} />}</Fit>
              </ChartFigure>
              <p class="note">Leavers per 100 in the next six months. Rank correlation <M id="enps.rho" v={ev.enps_oct25_rho} t={ev.enps_oct25_rho.toFixed(2).replace("-", "\u2212")} /> across <M id="enps.n" v={ev.enps_oct25_n} t={int(ev.enps_oct25_n)} /> stores with {MIN_RESPONSES} or more responses.</p>
              <Scope supported={[]} fixed="Covers all stores; click a dot to filter the rest of the report." />
            </Panel>
            <Panel id="fill" title="Technology roles take longest to fill">
              <ChartFigure id="fig-fill" caption="Median days to fill by job family, external hires" columns={["Job family", "Requisitions", "Median days"]} rows={fills().map((r) => [r.family, r.n, f1(r.median)])}>
                <Fit h={240}>{(w, h) => <Bars name="Median days to fill" left={134} w={w} h={h} big={false} rows={fills().filter((r) => r.n > 0).map((r) => ({ label: r.family, v: r.median, text: Number.isFinite(r.median) ? `${r.median}` : "none", aria: `${r.family}: median ${f1(r.median)} days from ${r.n} filled requisitions` }))} />}</Fit>
              </ChartFigure>
              <p class="note">Median days, filled external requisitions. <Show when={fills()[5].n > 0}>Technology rests on <M id="fill.tech_n" v={fills()[5].n} t={int(fills()[5].n)} />.</Show></p>
              <Scope supported={[...SITES, "source"]} />
            </Panel>
          </div>
        </Show>
        {recs}
      </main>
      {foot}
      <TourOverlay open={tour()} onClose={() => setTour(false)} steps={TOUR} storageKey={TOUR_KEY} />
      <Show when={method()}><Method b={b} onClose={() => setMethod(false)} /></Show>
    </>
  );
}

function Method(props: { b: Bundle; onClose: () => void }) {
  let ref!: HTMLDivElement;
  const prev = document.activeElement as HTMLElement | null;
  const close = () => { props.onClose(); prev?.focus(); };
  onMount(() => ref.querySelector("button")?.focus());
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape") close();
    if (e.key !== "Tab") return;
    const f = [...ref.querySelectorAll<HTMLElement>("button, [tabindex='0']")], i = f.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length]?.focus();
  };
  const ev = props.b.evidence;
  return (
    <div class="tour-backdrop" onClick={(e) => e.target === e.currentTarget && close()} onKeyDown={key}>
      <div class="drawer" role="dialog" aria-modal="true" aria-labelledby="method-h" ref={ref}>
        <div class="drawer__head"><h2 id="method-h">Method and checks</h2><button type="button" class="btn" onClick={close}>Close</button></div>
        <div class="drawer__body" tabindex="0" role="region" aria-label="Method details">
          <h3>How each number is measured</h3>
          <dl class="defs">
            <dt>Voluntary turnover</dt><dd>Snapshot rows in a colleague's leaving month where the leaver type is Voluntary, divided by month-end headcount rows, times 12, times 100. Site, shift and age come from that month's row.</dd>
            <dt>Before and after</dt><dd>January 2024 to March 2025 against July 2025 to September 2026. April to June 2025 is left out.</dd>
            <dt>Sites outside the Reset</dt><dd>Both distribution centres and the contact centre. Head office is excluded, as the brief asks.</dd>
            <dt>Interval</dt><dd>Stores resampled whole, comparison leavers redrawn as Poisson counts, <M id="method.reps" v={ev.reps} t={int(ev.reps)} /> times. With only three comparison sites it understates the uncertainty between sites.</dd>
            <dt>Career rate</dt><dd>Career's share of leavers doubled mostly because other reasons shrank. Its own rate rose only weakly (p = <M id="method.career_p" v={ev.career_rate_p} t={ev.career_rate_p.toFixed(3)} />, before allowing for nine reasons tested).</dd>
            <dt>Did stores respond differently?</dt><dd>Not detectably (p = <M id="method.store_p" v={ev.store_response_p} t={ev.store_response_p.toFixed(2)} />). They do sit at very different levels, and keep their order (rank correlation <M id="method.rank_rho" v={ev.store_rank_rho} t={ev.store_rank_rho.toFixed(2)} />).</dd>
            <dt>Pay gap</dt><dd>Median base hourly pay of men minus women, over men, at 30 April 2026. Base pay only, so this is not the statutory calculation. Grades with fewer than {MIN_RESPONSES} women or men show no gap.</dd>
            <dt>Absence</dt><dd>FTE working days lost over FTE days available. A spell counts in the quarter it starts.</dd>
            <dt>Survey</dt><dd>Percent scoring 9 or 10 minus percent scoring 0 to 6. Single sites appear only with {MIN_RESPONSES} or more responses.</dd>
          </dl>
          <h3>What the data cannot show</h3>
          <p>Pay, rotas and the hours floor arrived together, so their effects cannot be separated. Hiring channels are not randomly assigned: referred people may differ in ways not recorded.</p>
          <h3>Dictionary promises tested</h3>
          <table class="table"><thead><tr><th scope="col">Promise</th><th scope="col">Result</th></tr></thead>
            <tbody><For each={props.b.contract}>{(c) => <tr><td>{c.promise}</td><td>{c.verdict === "HOLDS" ? "Holds" : `${c.violations} breaks`}</td></tr>}</For></tbody></table>
        </div>
      </div>
    </div>
  );
}
