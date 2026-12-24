/**
 * G6/G7 interaction matrix for 2026/12. Expected values are derived from the JSON bundle the page loads,
 * by a separate implementation, never copied from the screen. QA_URL defaults to `vite preview` on :4173.
 */
import { chromium } from "playwright";

const URL0 = (process.env.QA_URL || "http://localhost:4173").replace(/\/$/, "");
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
await ctx.addInitScript(() => localStorage.setItem("wealdmere-2026-12-tour-seen", "1"));
const p = await ctx.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(String(e)));
let failed = 0;
const ok = (name, cond, got = "") => { if (!cond) failed++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : `  got ${got}`}`); };
const val = async (id) => Number(await p.locator(`[data-metric="${id}"]`).first().getAttribute("data-value", { timeout: 3000 }));
const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
const ready = () => p.waitForSelector('[data-metric="kpi.pre"]');
const settle = () => p.waitForTimeout(120);

await p.goto(URL0, { waitUntil: "networkidle" });
await ready();
const get = (n) => p.evaluate((x) => fetch(`/data/${x}.json`).then((r) => r.json()), n);
const [sites, months, e, contract] = await Promise.all(["sites", "months", "employees", "contract"].map(get));

/** Independent recomputation: turnover per 100 a year over whatever colleagues and sites are kept. */
const turnover = (period, keepSite, keep = () => true, reason = null) => {
  let hc = 0, lv = 0;
  for (let i = 0; i < e.s.length; i++) {
    if (!keepSite(sites[e.s[i]]) || !keep(i)) continue;
    for (let m = e.h0[i]; m <= e.h1[i]; m++) if (months[m].p === period) hc++;
    if (e.lm[i] >= 0 && months[e.lm[i]].p === period && (reason === null || e.r[i] === reason)) lv++;
  }
  return (1200 * lv) / hc;
};
const store = (s) => s.type === "Store";
const marks = (label) => p.locator(`svg[aria-label="${label}"] .mark`);
const HERO = "Voluntary leavers by quarter and reason";

ok("baseline: store turnover before", near(await val("kpi.pre"), turnover("Pre-Reset", store)), await val("kpi.pre"));
ok("baseline: store turnover after", near(await val("kpi.post"), turnover("Post-Reset", store)));
ok("signature: 11 quarters x 3 clickable reasons", (await marks(HERO).count()) === 33, await marks(HERO).count());
ok("region strip: 12 regions", (await marks("Store turnover by region after the Reset").count()) === 12);

const t0 = Date.now();
await marks("Leaving reasons before and after").filter({ hasText: "Career Progression" }).first().click();
await p.waitForSelector(".chip");
const ms = Date.now() - t0;
ok(`reason filter applies in ${ms}ms (budget 200ms)`, ms < 200);
ok("reason: turnover counts only career leavers", near(await val("kpi.post"), turnover("Post-Reset", store, undefined, 2)));
ok("reason: career share is not filtered to 100%", (await val("kpi.career_post")) < 50);
ok("reason: the hero still draws its marks", (await marks(HERO).count()) === 33);
ok("reason: the survey panel says it cannot be split", (await p.locator("#survey-t ~ .scope").count()) === 1);
await p.getByRole("button", { name: /Clear/ }).first().click();
await settle();
ok("clear all restores the baseline", near(await val("kpi.pre"), turnover("Pre-Reset", store)) && (await p.locator(".chip").count()) === 0);

await marks("Store turnover by region after the Reset").first().click();
await settle();
const region = (await p.locator(".chip").first().innerText()).replace(/^Region:\s*/, "").replace(/\s*×$/, "").trim();
const inRegion = (s) => s.region === region;
ok(`drill to ${region}: turnover matches`, near(await val("kpi.post"), turnover("Post-Reset", inRegion)));
const n = sites.filter((s) => inRegion(s) && store(s)).length;
const storeMarks = p.locator("#fig-stores .mark, [id='fig-stores'] .mark");
const shown = (await storeMarks.count()) || (await p.locator('section[aria-labelledby="stores-t"] .mark').count());
ok(`drill lists all ${n} stores in the region`, shown === n, shown);
await p.locator('section[aria-labelledby="stores-t"] .mark').first().click();
await settle();
const name = (await p.locator("dl.kpis dt").first().innerText()).replace(": turnover", "");
ok(`drill to one store (${name})`, sites.some((s) => s.name === name) && near(await val("kpi.post"), turnover("Post-Reset", (s) => s.name === name)));
const deep = p.url();
await p.goto(deep, { waitUntil: "networkidle" });
await ready();
ok("deep link restores the store view", near(await val("kpi.post"), turnover("Post-Reset", (s) => s.name === name)));
ok("no NaN in a single-store view", !/NaN|undefined|Infinity/.test(await p.locator("body").innerText()));

await p.goto(URL0, { waitUntil: "networkidle" });
await ready();
await p.getByRole("button", { name: "Distribution Centre", exact: true }).click();
await settle();
ok("distribution centres: turnover matches", near(await val("kpi.post"), turnover("Post-Reset", (s) => s.type === "Distribution Centre")));
const absence = await get("absence");
const dc = absence.filter((r) => sites[r[0]].type === "Distribution Centre");
ok("distribution centres: absence average is theirs, not the company's", near(await val("absence.company"), (100 * dc.reduce((a, r) => a + r[3], 0)) / dc.reduce((a, r) => a + r[4], 0)));
ok("distribution centres: no self-comparison", Number.isNaN(await val("kpi.did")));
await p.selectOption('select[aria-label="Filter by hiring channel"]', "Job Board");
await settle();
ok("site type and channel combine", near(await val("kpi.post"), turnover("Post-Reset", (s) => s.type === "Distribution Centre", (i) => e.src[i] === 4)));
await p.selectOption('select[aria-label="Filter by store format"]', "Compact");
await settle();
ok("impossible selection offers a way out", (await p.getByText("No colleagues match these filters").count()) === 1 && !/NaN/.test(await p.locator("body").innerText()));
await p.getByRole("button", { name: "Clear filters" }).click();
await settle();

await marks(HERO).first().focus();
await p.keyboard.press("ArrowRight");
ok("arrow key moves along the marks", await p.evaluate((l) => document.activeElement === document.querySelectorAll(`svg[aria-label="${l}"] .mark`)[1], HERO));
await p.keyboard.press("Enter");
await settle();
ok("Enter filters from the keyboard", (await p.locator(".chip").count()) >= 1);
const opener = p.getByRole("button", { name: "Method and checks" });
await opener.click();
ok("method lists every promise", (await p.locator('[role="dialog"] tbody tr').count()) === contract.length);
await p.keyboard.press("Escape");
ok("Escape closes it and focus returns", (await p.locator('[role="dialog"]').count()) === 0 && (await opener.evaluate((b) => b === document.activeElement)));
await p.getByRole("button", { name: /theme/i }).click();
ok("theme toggle applies", ["dark", "light"].includes(await p.locator("html").getAttribute("data-theme")));
ok("no uncaught page errors", errors.length === 0, errors.join("; "));
await browser.close();
console.log(failed ? `\n${failed} FAILED` : "\nAll interaction checks pass.");
process.exit(failed ? 1 : 0);
