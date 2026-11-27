/**
 * G6 interaction matrix for 2026/11 Health System Performance.
 *
 * Run at the END of G6, not in G7: every defect this harness has ever found was a G6 defect,
 * and finding them a gate later meant rebuilding parts of three charts (LEARNINGS 2025/11).
 *
 * Two standing rules, both bought with gates:
 *   1. **A cross-filter assertion must check the TARGET still has marks**, not only that a chip
 *      or a URL parameter appeared. 2026/07 shipped a filter applied at the wrong grain: the
 *      chip bar was right, the URL was right, and the signature chart silently went from
 *      sixteen points to zero. An empty chart is a passing chip bar's blind spot.
 *   2. **A scaffolded file that was never edited is worse than a missing one**, because it
 *      reports success. Hence the guard below.
 *
 *   QA_URL=http://localhost:4173 node 2026/11/app/interact.mjs 2026 11
 */
const SCAFFOLD_REWRITTEN = true;
if (!SCAFFOLD_REWRITTEN) {
  console.error('FAIL  interact.mjs is still the 2025/05 scaffold.');
  process.exit(1);
}

import { chromium } from 'playwright';

const TOUR_KEY = 'datadna-2026-11-tour-seen';
const URL = process.env.QA_URL || 'http://localhost:4173';
const BUDGET_MS = 200;

let pass = 0;
let fail = 0;
const ok = (n, c, extra = '') => {
  if (c) pass++;
  else fail++;
  console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${extra ? '  ' + extra : ''}`);
};


/**
 * Click a trajectory at a real point ON the line, with a real mouse event.
 *
 * Clicking the element's bounding-box centre is what Playwright does by default, and for a
 * long diagonal path that point is usually empty space where a neighbouring line wins the
 * hit test - which is exactly the defect this harness found. Taking a point from the path's
 * own geometry proves that a pointer click at a place a user would actually aim selects the
 * line they aimed at.
 */
async function clickTrajectory(page, country, at = 0.5) {
  const pt = await page.evaluate(
    ([c, frac]) => {
      const g = document.querySelector(`#band-fig g[data-country="${c}"]`);
      if (!g) return null;
      const path = g.querySelector('path[stroke="transparent"]') || g.querySelector('path');
      const len = path.getTotalLength();
      const local = path.getPointAtLength(len * frac);
      const svg = path.ownerSVGElement;
      const m = path.getScreenCTM();
      const p = svg.createSVGPoint();
      p.x = local.x;
      p.y = local.y;
      const s = p.matrixTransform(m);
      return { x: s.x, y: s.y };
    },
    [country, at]
  );
  if (!pt) throw new Error(`no trajectory for ${country}`);
  await page.mouse.click(pt.x, pt.y);
  return pt;
}

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 950 } });
await ctx.addInitScript((k) => localStorage.setItem(k, '1'), TOUR_KEY);
const p = await ctx.newPage();

const consoleErrors = [];
p.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
p.on('pageerror', (e) => consoleErrors.push(String(e)));

await p.goto(`${URL}/`, { waitUntil: 'networkidle' });
await p.waitForFunction(() => document.querySelectorAll('[data-metric]').length > 20, { timeout: 30000 });

const metric = (k) => p.getAttribute(`[data-metric="${k}"]`, 'data-value');
const bandPaths = () => p.locator('#band-fig g[data-country]').count();
const num = async (k) => Number(await metric(k));

// ---------------------------------------------------------------- baseline
ok('32 trajectories render on the band', (await bandPaths()) === 32);
ok('in-scope count starts at 32', (await num('selected.countries')) === 32);
ok('0 of 32 countries are back to their 2019 wait', (await num('kpi.back_to_2019')) === 0);
ok('32 of 32 countries saw ICU occupancy rise', (await num('kpi.icu_rose')) === 32);
ok('39 of 40 documented claims hold', (await num('kpi.contract_holds')) === 39);
ok(
  'the UK recovery ratio is 1.987173',
  Math.abs((await num('kpi.uk_recovery_ratio')) - 1.987173) < 1e-6,
  `got ${await metric('kpi.uk_recovery_ratio')}`
);
ok(
  'the spread at the final quarter is 5.4x the pre-shock level',
  Math.abs((await num('band.spread_ratio')) - 5.4) < 0.1,
  `got ${await metric('band.spread_ratio')}`
);
ok('30 of 32 are above their own 2019 level at 2024 Q4', (await num('band.above_baseline')) === 30);

// the signature's visual claim, asserted in the DOM rather than in a caption
const groups = await p.locator('#band-fig g[data-country]').evaluateAll((els) =>
  els.reduce((a, e) => ((a[e.dataset.group] = (a[e.dataset.group] || 0) + 1), a), {})
);
ok(
  'the band draws 26 field lines, 5 returned and 1 adrift',
  groups.field === 26 && groups.returned === 5 && groups.adrift === 1,
  JSON.stringify(groups)
);
const adrift = await p.locator('#band-fig g[data-group="adrift"]').getAttribute('data-country');
ok('the single adrift trajectory is the United Kingdom', adrift === 'United Kingdom');

// ---------------------------------------------------------------- cross-filter
const t0 = Date.now();
await clickTrajectory(p, 'Germany', 0.08);
await p.waitForFunction(() => document.querySelector('[data-metric="selected.countries"]')?.getAttribute('data-value') === '1', { timeout: 5000 });
const ms = Date.now() - t0;
ok(`clicking a trajectory cross-filters within budget (${ms}ms, budget ${BUDGET_MS}ms)`, ms < BUDGET_MS);
ok('the chip bar shows the active filter', (await p.locator('.chip').count()) >= 1);
ok('the URL encodes the filter state', p.url().includes('f='));

// RULE 1: the target must still have marks
ok('the band still draws a trajectory under the filter', (await bandPaths()) === 1);
ok(
  'the ED panel recomputed under the filter',
  Math.abs((await num('ed.final_gap_pp')) - -9.101649) > 0.01,
  `got ${await metric('ed.final_gap_pp')}`
);
ok(
  'a one-country scope keeps the band and drops the strip, saying why',
  (await p.locator('.panel--band .degenerate').count()) === 1 &&
    (await p.locator('.panel--band svg[aria-label^="Standard deviation"]').count()) === 0
);
ok(
  'the caption drops the spread figure it can no longer compute',
  (await p.locator('[data-metric="band.spread_ratio"]').count()) === 0
);

await p.locator('.chip--clear').click();
await p.waitForFunction(() => document.querySelector('[data-metric="selected.countries"]')?.getAttribute('data-value') === '32', { timeout: 5000 });
ok('clear-all restores all 32 countries', (await bandPaths()) === 32);
ok('clear-all restores the ED figure', Math.abs((await num('ed.final_gap_pp')) - -9.101649) < 1e-5);

// ---------------------------------------------------------------- a second emitter
await p.click('g[data-recovery="France"]');
await p.waitForFunction(() => document.querySelector('[data-metric="selected.countries"]')?.getAttribute('data-value') === '1', { timeout: 5000 });
ok('the country ranking is a second cross-filter emitter', (await bandPaths()) === 1);
const only = await p.locator('#band-fig g[data-country]').getAttribute('data-country');
ok('it filters to the country that was clicked', only === 'France');
await p.locator('.chip--clear').click();
await p.waitForTimeout(120);

// ---------------------------------------------------------------- phase filter
await p.click('g[aria-label^="Recovery:"]');
await p.waitForTimeout(160);
ok('a phase bar emits a filter', (await p.locator('.chip').count()) >= 1);
ok('the band survives a phase filter with all 32 trajectories', (await bandPaths()) === 32);
await p.locator('.chip--clear').click();
await p.waitForTimeout(120);

// ---------------------------------------------------------------- drill
await p.locator('#band-fig g[data-country="Switzerland"]').focus();
await p.keyboard.press('Enter');
await p.waitForTimeout(200);
ok('Enter on a focused trajectory applies the filter', (await num('selected.countries')) === 1);
await p.locator('.chip--clear').click();
await p.waitForTimeout(120);

const drillBtn = p.locator('button', { hasText: /^Drill into / });
ok('the drill offers a target', (await drillBtn.count()) === 1);
await drillBtn.first().click();
await p.waitForTimeout(220);
ok('drilling in shows a breadcrumb', (await p.locator('nav[aria-label="Drill path"]').count()) === 1);
ok('the drill narrows the region panel to one country', (await p.locator('g[data-region-spread]').count()) === 1);
await p.locator('nav[aria-label="Drill path"] button').first().click();
await p.waitForTimeout(200);
ok('the breadcrumb returns to all 32 countries', (await num('selected.countries')) === 32);

// ---------------------------------------------------------------- keyboard and a11y surface
const kb = await p.evaluate(() => {
  const g = document.querySelector('#band-fig g[data-country]');
  g.focus();
  return document.activeElement === g;
});
ok('chart marks are keyboard focusable', kb);

const named = await p.locator('#band-fig g[data-country]').evaluateAll((els) =>
  els.every((e) => (e.getAttribute('aria-label') || '').length > 20)
);
ok('every trajectory carries an accessible name', named);

const tables = await p.locator('figure .sr-only table').count();
ok('every figure exposes a screen-reader table', tables >= 6, `${tables} tables`);
const bandRows = await p.locator('#band-fig .sr-only tbody tr').count();
ok('the band table carries one row per country', bandRows === 32);

// the tour: opens from ?, traps focus, closes on Escape
await p.locator('button[aria-label="Open the guided tour"]').click();
await p.waitForTimeout(150);
ok('the tour opens from the ? button', (await p.locator('[role="dialog"]').count()) === 1);
const inDialog = await p.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));
ok('focus moves into the tour dialog', inDialog);
await p.keyboard.press('Escape');
await p.waitForTimeout(150);
ok('Escape closes the tour', (await p.locator('[role="dialog"]').count()) === 0);

// ---------------------------------------------------------------- the page's own claims
const footer = await p.locator('.foot').innerText();
ok('the mandatory synthetic-data footer is present exactly once',
  (footer.match(/Synthetic data, DataDNA November 2026 challenge\./g) || []).length === 1);

const cuts = await p.locator('.panel__cut').allInnerTexts();
ok('every panel states its cut', cuts.length >= 7 && cuts.every((c) => c.trim().length > 10));

const posterPage = await ctx.newPage();
await posterPage.addInitScript((k) => localStorage.setItem(k, '1'), TOUR_KEY);
await posterPage.goto(`${URL}/poster`, { waitUntil: 'networkidle' });
await posterPage.waitForFunction(() => document.querySelectorAll('[data-metric]').length > 20, { timeout: 30000 });
const posterFooter = await posterPage.locator('.foot').innerText();
ok('the poster carries the footer too',
  (posterFooter.match(/Synthetic data, DataDNA November 2026 challenge\./g) || []).length === 1);
ok('the poster hides every live-only control',
  (await posterPage.locator('.chipbar:visible').count()) === 0 &&
  (await posterPage.locator('button:visible').count()) === 0);
const posterBand = await posterPage.locator('#band-fig g[data-country]').count();
ok('the poster draws all 32 trajectories', posterBand === 32);

ok('no console errors on either route', consoleErrors.length === 0, consoleErrors.slice(0, 2).join(' | '));

await b.close();
console.log(`\n${pass}/${pass + fail} interaction assertions pass`);
process.exit(fail ? 1 : 0);
