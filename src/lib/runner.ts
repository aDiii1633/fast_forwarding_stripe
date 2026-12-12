// Runs each scenario on its own Stripe test clock, then lets the oracle judge the real invoices.
import { after } from "next/server";
import type Stripe from "stripe";
import * as cpa from "./cpa-billing";
import { checkGuard, reportUsage } from "./ff-billing";
import { compare, cutoffDay, expectedCharges, type Actual, type Charge, type Finding } from "./oracle";
import { customerMonths, PAYG, PLANS, sortActions, type Scenario } from "./rules";
import { buildScenarios, explainFindings } from "./scenarios";
import { readStore, updateStore, type Store } from "./store";
import { ensureCatalog, getStripe, US_ADDRESS } from "./stripe";

export type ScenarioResult = {
  scenario: Scenario;
  source: "core" | "ai" | "manual";
  status: "queued" | "running" | "pass" | "fail" | "error";
  day: number;
  expected: Charge[];
  actual: Actual[];
  findings: Finding[];
  explanation?: string;
  error?: string;
  clockId?: string;
  customerId?: string;
};

export type RunRecord = {
  id: string;
  startedAt: number;
  finishedAt?: number;
  status: "running" | "done" | "error";
  fixes: Store["fixes"];
  aiNote: string;
  results: ScenarioResult[];
  billedUnits: number;
  error?: string;
};

const g = globalThis as unknown as { __ffLive?: Map<string, RunRecord> };
const live = (g.__ffLive ??= new Map());
export const liveRuns = () => [...live.values()];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const DAY = 86400;

async function advanceClock(stripe: Stripe, clockId: string, to: number) {
  await stripe.testHelpers.testClocks.advance(clockId, { frozen_time: to });
  for (let i = 0; i < 180; i++) {
    const c = await stripe.testHelpers.testClocks.retrieve(clockId);
    if (c.status === "ready") return;
    if (c.status === "internal_failure") throw new Error("Stripe test clock failed while advancing");
    await sleep(1000);
  }
  throw new Error("Test clock took more than 3 minutes to advance");
}

async function runScenario(r: ScenarioResult, fixes: Store["fixes"]) {
  const stripe = getStripe();
  const catalog = await ensureCatalog();
  const s = r.scenario;
  r.status = "running";
  r.expected = expectedCharges(s);

  const t0 = Math.floor(Date.now() / 1000);
  const clock = await stripe.testHelpers.testClocks.create({ frozen_time: t0, name: `ff_${s.id}`.slice(0, 30) });
  r.clockId = clock.id;
  const customer = await stripe.customers.create({
    test_clock: clock.id,
    name: `ff_sim ${s.id}`,
    email: `ff-sim-${s.id}@example.com`,
    address: US_ADDRESS,
    payment_method: "pm_card_visa",
    invoice_settings: { default_payment_method: "pm_card_visa" },
    metadata: { ff_sim: "1" },
  });
  r.customerId = customer.id;

  const ctx: cpa.CpaCtx = { stripe, catalog, customerId: customer.id, fixes, now: t0, monthRaised: false, subscriptionIds: [] };
  let payg = false;
  // Stripe only lets a clock jump a limited number of billing periods at once; one period per step is safe.
  const maxStep = () => (ctx.plan ? PLANS[ctx.plan].days : PAYG.days);
  const advanceTo = async (day: number) => {
    while (r.day < day) {
      const next = Math.min(day, r.day + maxStep());
      await advanceClock(stripe, clock.id, t0 + next * DAY);
      r.day = next;
    }
    ctx.now = t0 + r.day * DAY;
  };

  for (const [i, a] of sortActions(s.actions).entries()) {
    await advanceTo(a.day);
    if (a.type === "subscribe") await cpa.startPlan(ctx, a.plan, a.coupon);
    else if (a.type === "payg_start") {
      payg = true;
      await cpa.startPayg(ctx);
    }
    else if (a.type === "cancel") await cpa.cancel(ctx);
    else if (a.type === "rebuy") await cpa.rebuy(ctx);
    else if (a.type === "raise_month_price") await cpa.raiseMonthPrice(ctx);
    else if (a.type === "extra_downloads") await cpa.reportExtraDownloads(ctx, a.count, `${clock.id}:${i}`);
  }
  if (payg) await sleep(5000); // meter events are processed asynchronously (FAQ 14/15)
  await advanceTo(s.horizonDays);

  const actual: Actual[] = [];
  for await (const inv of stripe.invoices.list({ customer: customer.id, limit: 100 })) {
    if ((inv.status === "paid" || inv.status === "open") && inv.total > 0) {
      actual.push({ day: Math.round((inv.created - t0) / DAY), cents: inv.total, invoiceId: inv.id! });
    }
  }
  r.actual = actual.filter((a) => a.day <= cutoffDay(s)).sort((x, y) => x.day - y.day);
  r.findings = compare(r.expected, r.actual);
  r.status = r.findings.length ? "fail" : "pass";
}

async function pool<T>(items: T[], size: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (i < items.length) await fn(items[i++]);
  }));
}

/** No argument: full pack (core + AI). With a scenario: judge just that one journey. */
export async function startRun(manual?: Scenario): Promise<RunRecord> {
  if (liveRuns().some((r) => r.status === "running")) throw new Error("A run is already in progress.");
  const store = readStore();
  const { scenarios, aiNote } = manual
    ? { scenarios: [{ scenario: manual, source: "manual" as const }], aiNote: `Single scenario you built: ${manual.title}` }
    : await buildScenarios();
  const units = scenarios.reduce((n, x) => n + customerMonths(x.scenario), 0);
  checkGuard(store, units); // budget guard runs BEFORE any expensive work (FAQ 31)

  const run: RunRecord = {
    id: `run_${Date.now().toString(36)}`,
    startedAt: Date.now(),
    status: "running",
    fixes: { ...store.fixes },
    aiNote,
    billedUnits: 0,
    results: scenarios.map(({ scenario, source }) => ({
      scenario, source, status: "queued", day: 0, expected: expectedCharges(scenario), actual: [], findings: [],
    })),
  };
  live.set(run.id, run);
  // after(): keeps the ~2 min run alive once the response is sent (Vercel would freeze a bare background promise).
  after(() => execute(run));
  return run;
}

async function execute(run: RunRecord) {
  try {
    const stripe = getStripe();
    // Clocks from the previous run were kept as evidence; clean them up now (shared sandbox).
    const old = readStore().lastClockIds;
    await Promise.allSettled(old.map((id) => stripe.testHelpers.testClocks.del(id)));

    await pool(run.results, 4, async (r) => {
      try {
        await runScenario(r, run.fixes);
      } catch (e) {
        r.status = "error";
        r.error = e instanceof Error ? e.message : String(e);
      }
    });

    const failing = run.results.filter((r) => r.status === "fail");
    const notes = await explainFindings(failing);
    for (const r of failing) r.explanation = notes[r.scenario.id];

    run.billedUnits = await reportUsage(
      run.id,
      run.results.filter((r) => r.status !== "error").map((r) => ({ scenarioId: r.scenario.id, units: customerMonths(r.scenario) })),
    );
    run.status = "done";
  } catch (e) {
    run.status = "error";
    run.error = e instanceof Error ? e.message : String(e);
  } finally {
    run.finishedAt = Date.now();
    updateStore((s) => {
      s.runs = [run, ...s.runs.filter((x) => x.id !== run.id)].slice(0, 5);
      s.lastClockIds = run.results.map((r) => r.clockId).filter((x): x is string => !!x);
      s.account.unitsThisMonth += run.billedUnits;
    });
    live.delete(run.id);
  }
}
