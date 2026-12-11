// The oracle: pure, deterministic, no network, no AI.
// It answers "what SHOULD this customer have been charged?" from the rulebook alone.
import { COUPON, MONTH_RAISED_CENTS, PAYG, PLANS, sortActions, type Scenario } from "./rules";

export type Charge = { day: number; cents: number; label: string };
export type Actual = { day: number; cents: number; invoiceId: string };
export type Finding = {
  kind: "wrong_amount" | "missing" | "unexpected";
  day: number;
  expected?: number;
  actual?: number;
  invoiceId?: string;
  /** positive = company under-billed (lost revenue); negative = customer over-charged */
  deltaCents: number;
  label: string;
};

/** Charges on or before this day are compared; the last 2 days may still be finalizing in Stripe. */
export const cutoffDay = (s: Scenario) => s.horizonDays - 2;

export function expectedCharges(s: Scenario): Charge[] {
  const acts = sortActions(s.actions);
  const start = acts[0];
  const cutoff = cutoffDay(s);
  const cancelDay = acts.find((a) => a.type === "cancel")?.day ?? Infinity;
  const out: Charge[] = [];

  if (start.type === "payg_start") {
    // Usage billed in arrears at the end of each 30-day period.
    for (let end = start.day + PAYG.days; end <= cutoff; end += PAYG.days) {
      const units = acts
        .filter((a) => a.type === "extra_downloads" && a.day >= end - PAYG.days && a.day < end)
        .reduce((n, a) => n + (a.type === "extra_downloads" ? a.count : 0), 0);
      if (units > 0) out.push({ day: end, cents: units * PAYG.centsPerDownload, label: `${units} extra downloads` });
      if (cancelDay < end) break; // final period billed, then the plan stops
    }
    return out;
  }
  if (start.type !== "subscribe") return out;

  const plan = PLANS[start.plan];
  const raiseDay = acts.find((a) => a.type === "raise_month_price")?.day ?? Infinity;
  const priceAt = (day: number) => (start.plan === "month" && day >= raiseDay ? MONTH_RAISED_CENTS : plan.cents);
  const rebuys = acts.filter((a) => a.type === "rebuy").map((a) => a.day);
  let next = start.day + plan.trialDays;
  let couponLeft = !!start.coupon;

  for (;;) {
    if (rebuys.length && rebuys[0] < next) {
      const r = rebuys.shift()!;
      out.push({ day: r, cents: priceAt(r), label: `Re-buy ${plan.label} (extends plan)` });
      next += plan.days;
      continue;
    }
    // Cancel takes effect at period end: a renewal that falls after the cancel day never happens.
    if (next > cutoff || next > cancelDay) break;
    let cents = priceAt(next);
    let label = out.some((c) => !c.label.startsWith("Re-buy")) ? `${plan.label} renewal` : `${plan.label} first charge (trial ended)`;
    if (couponLeft) {
      cents = Math.round((cents * (100 - COUPON.percentOff)) / 100);
      couponLeft = false;
      label += ` with ${COUPON.percentOff}% coupon`;
    }
    out.push({ day: next, cents, label });
    next += plan.days;
  }
  return out.filter((c) => c.day <= cutoff);
}

/** Pair expected and actual charges. Exact (amount, day±1) matches first, then same-day mismatches. */
export function compare(expected: Charge[], actual: Actual[]): Finding[] {
  const pool = actual.map((a) => ({ ...a, used: false }));
  const near = (x: number, y: number) => Math.abs(x - y) <= 1;
  const leftover: Charge[] = [];
  for (const e of expected) {
    const hit = pool.find((a) => !a.used && a.cents === e.cents && near(a.day, e.day));
    if (hit) hit.used = true;
    else leftover.push(e);
  }
  const findings: Finding[] = [];
  for (const e of leftover) {
    const hit = pool.find((a) => !a.used && near(a.day, e.day));
    if (hit) {
      hit.used = true;
      findings.push({
        kind: "wrong_amount", day: e.day, expected: e.cents, actual: hit.cents,
        invoiceId: hit.invoiceId, deltaCents: e.cents - hit.cents, label: e.label,
      });
    } else {
      findings.push({ kind: "missing", day: e.day, expected: e.cents, deltaCents: e.cents, label: e.label });
    }
  }
  for (const a of pool.filter((p) => !p.used)) {
    findings.push({
      kind: "unexpected", day: a.day, actual: a.cents, invoiceId: a.invoiceId,
      deltaCents: -a.cents, label: "Charge the rules never asked for",
    });
  }
  return findings.sort((x, y) => x.day - y.day);
}
