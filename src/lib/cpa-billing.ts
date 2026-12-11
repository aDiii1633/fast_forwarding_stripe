// The SYSTEM UNDER TEST: Copy Paste Anything's billing code for US customers (clone, test mode only).
// Two real-world bugs are planted here on purpose. FastForward should catch them; "fixes" switch them off.
import type Stripe from "stripe";
import type { Catalog } from "./stripe";
import { COUPON, PLANS, type Plan } from "./rules";

export type CpaCtx = {
  stripe: Stripe;
  catalog: Catalog;
  customerId: string;
  fixes: { priceRaise: boolean; rebuy: boolean };
  /** clock time (unix seconds) the action happens at */
  now: number;
  plan?: Plan;
  monthRaised: boolean;
  subscriptionIds: string[];
};

const priceFor = (ctx: CpaCtx, plan: Plan) =>
  plan === "month" ? (ctx.monthRaised ? ctx.catalog.cpa.monthV2 : ctx.catalog.cpa.monthV1) : ctx.catalog.cpa[plan];

export async function startPlan(ctx: CpaCtx, plan: Plan, coupon = false) {
  const sub = await ctx.stripe.subscriptions.create({
    customer: ctx.customerId,
    items: [{ price: priceFor(ctx, plan) }],
    trial_period_days: PLANS[plan].trialDays,
    discounts: coupon ? [{ coupon: COUPON.id }] : undefined,
    metadata: { ff: "cpa", plan },
  });
  ctx.plan = plan;
  ctx.subscriptionIds.push(sub.id);
}

export async function startPayg(ctx: CpaCtx) {
  const sub = await ctx.stripe.subscriptions.create({
    customer: ctx.customerId,
    items: [{ price: ctx.catalog.cpa.payg }],
    metadata: { ff: "cpa", plan: "payg" },
  });
  ctx.subscriptionIds.push(sub.id);
}

export async function reportExtraDownloads(ctx: CpaCtx, count: number, identifier: string) {
  await ctx.stripe.billing.meterEvents.create({
    event_name: ctx.catalog.cpa.meterEvent,
    identifier,
    timestamp: ctx.now,
    payload: { stripe_customer_id: ctx.customerId, value: String(count) },
  });
}

export async function cancel(ctx: CpaCtx) {
  for (const id of ctx.subscriptionIds) {
    await ctx.stripe.subscriptions.update(id, { cancel_at_period_end: true });
  }
}

/** Customer buys the same plan again while it is active. Terms say: it extends the plan. */
export async function rebuy(ctx: CpaCtx) {
  if (!ctx.plan) throw new Error("rebuy without a plan");
  if (!ctx.fixes.rebuy) {
    // BUG (planted): the "buy" button just starts a new subscription. Customer now pays twice.
    return startPlan(ctx, ctx.plan);
  }
  // FIX: charge one period now, then push the existing subscription's next charge back by one period.
  const plan = PLANS[ctx.plan];
  const sub = await ctx.stripe.subscriptions.retrieve(ctx.subscriptionIds[0]);
  const periodEnd = sub.trial_end && sub.status === "trialing" ? sub.trial_end : sub.items.data[0].current_period_end;
  const price = await ctx.stripe.prices.retrieve(priceFor(ctx, ctx.plan));
  await ctx.stripe.invoiceItems.create({
    customer: ctx.customerId,
    amount: price.unit_amount ?? plan.cents,
    currency: "usd",
    description: `Re-buy ${plan.label} (extends plan)`,
  });
  const inv = await ctx.stripe.invoices.create({
    customer: ctx.customerId,
    pending_invoice_items_behavior: "include",
    auto_advance: false,
  });
  await ctx.stripe.invoices.finalizeInvoice(inv.id!);
  await ctx.stripe.invoices.pay(inv.id!);
  await ctx.stripe.subscriptions.update(sub.id, {
    trial_end: periodEnd + plan.days * 86400,
    proration_behavior: "none",
  });
}

/** Company raises the month price. Rule: existing subscribers pay the new price from their next renewal. */
export async function raiseMonthPrice(ctx: CpaCtx) {
  ctx.monthRaised = true; // new sign-ups get the new price either way
  if (!ctx.fixes.priceRaise) return; // BUG (planted): nobody migrates existing subscribers.
  for (const id of ctx.subscriptionIds) {
    const sub = await ctx.stripe.subscriptions.retrieve(id);
    const item = sub.items.data[0];
    if (item.price.id === ctx.catalog.cpa.monthV1) {
      await ctx.stripe.subscriptions.update(id, {
        items: [{ id: item.id, price: ctx.catalog.cpa.monthV2 }],
        proration_behavior: "none",
      });
    }
  }
}
