// FastForward's OWN billing: $29/month platform fee + metered simulated customer-months (graduated tiers)
// + $100 prepaid packs turned into credit grants. Access is granted only from verified webhooks.
import type Stripe from "stripe";
import { readStore, updateStore, type Store } from "./store";
import { ensureCatalog, getStripe, US_ADDRESS } from "./stripe";

export class GuardError extends Error {}

export function checkGuard(store: Store, units: number) {
  const a = store.account;
  if (a.status === "past_due") throw new GuardError("Your last FastForward payment failed. Update the card, then run again.");
  if (a.status !== "active") throw new GuardError("Start the FastForward plan first (test card 4242 4242 4242 4242).");
  if (a.unitsThisMonth + units > a.capUnits)
    throw new GuardError(`This run needs ${units} customer-months. Monthly cap is ${a.capUnits}, already used ${a.unitsThisMonth}.`);
}

async function ensureCustomer(): Promise<string> {
  const existing = readStore().account.customerId;
  // Older customers were created without an address; backfill it so India export rules let renewals charge.
  if (existing) return (await getStripe().customers.update(existing, { address: US_ADDRESS })).id;
  const c = await getStripe().customers.create({ name: "ff_ CPA team (FastForward customer)", email: "billing@example.com", address: US_ADDRESS, metadata: { ff: "workspace" } });
  updateStore((s) => (s.account.customerId = c.id));
  return c.id;
}

export async function createCheckout(kind: "platform" | "pack", origin: string): Promise<string> {
  const stripe = getStripe();
  const { ff } = await ensureCatalog();
  const customer = await ensureCustomer();
  const session =
    kind === "platform"
      ? await stripe.checkout.sessions.create({
          mode: "subscription",
          customer,
          line_items: [{ price: ff.platform, quantity: 1 }, { price: ff.usage }],
          success_url: `${origin}/?paid=platform`,
          cancel_url: `${origin}/?cancelled=1`,
          metadata: { kind: "ff_platform" },
        })
      : await stripe.checkout.sessions.create({
          mode: "payment",
          customer,
          line_items: [{ price: ff.pack, quantity: 1 }],
          success_url: `${origin}/?paid=pack`,
          cancel_url: `${origin}/?cancelled=1`,
          metadata: { kind: "ff_pack" },
        });
  return session.url!;
}

/** One meter event per scenario; the identifier makes retries safe (FAQ 17). */
export async function reportUsage(runId: string, items: { scenarioId: string; units: number }[]): Promise<number> {
  const customer = readStore().account.customerId;
  if (!customer || !items.length) return 0;
  const stripe = getStripe();
  const { ff } = await ensureCatalog();
  let total = 0;
  for (const it of items) {
    await stripe.billing.meterEvents.create({
      event_name: ff.meterEvent,
      identifier: `${runId}:${it.scenarioId}`,
      payload: { stripe_customer_id: customer, value: String(it.units) },
    });
    total += it.units;
  }
  return total;
}

export type BillingView = {
  status: Store["account"]["status"];
  unitsThisMonth: number;
  capUnits: number;
  creditCents?: number;
  upcoming?: { totalCents: number; lines: { description: string; cents: number }[] };
};

export async function billingView(): Promise<BillingView> {
  const { account } = readStore();
  const view: BillingView = { status: account.status, unitsThisMonth: account.unitsThisMonth, capUnits: account.capUnits };
  if (!account.customerId || !account.subscriptionId) return view;
  const stripe = getStripe();
  const [preview, credit] = await Promise.allSettled([
    stripe.invoices.createPreview({ customer: account.customerId, subscription: account.subscriptionId }),
    stripe.billing.creditBalanceSummaries.retrieve({
      customer: account.customerId,
      filter: { type: "applicability_scope", applicability_scope: { price_type: "metered" } },
    }),
  ]);
  if (preview.status === "fulfilled") {
    view.upcoming = {
      totalCents: preview.value.total,
      lines: preview.value.lines.data.map((l) => ({ description: l.description ?? "Line", cents: l.amount })),
    };
  }
  if (credit.status === "fulfilled") {
    view.creditCents = credit.value.balances.reduce((n, b) => n + (b.available_balance.monetary?.value ?? 0), 0);
  }
  return view;
}

const idOf = (x: string | { id: string } | null | undefined) => (typeof x === "string" ? x : x?.id);

/**
 * Grants what a completed Checkout Session paid for. Called by the webhook, and by sync below.
 * Each session is applied once (so a pack never becomes two credit grants).
 */
export async function applyCheckoutSession(s: Stripe.Checkout.Session): Promise<string> {
  if (s.status !== "complete" || (s.payment_status !== "paid" && s.payment_status !== "no_payment_required")) return "not paid";
  const key = `cs:${s.id}`;
  if (readStore().processedEvents.includes(key)) return "already applied";
  const kind = s.metadata?.kind;
  let note = "ignored checkout";
  if (kind === "ff_platform") {
    updateStore((st) => {
      st.account.customerId = idOf(s.customer);
      st.account.subscriptionId = idOf(s.subscription);
      st.account.status = "active";
    });
    note = "ff plan active";
  } else if (kind === "ff_pack") {
    await getStripe().billing.creditGrants.create({
      customer: idOf(s.customer)!,
      name: "ff_ $100 prepaid pack",
      category: "paid",
      amount: { type: "monetary", monetary: { currency: "usd", value: 10000 } },
      applicability_config: { scope: { price_type: "metered" } },
    });
    updateStore((st) => (st.account.packs += 1));
    note = "credit grant created";
  } else if (kind === "cpa_plan") {
    const plan = s.metadata?.plan as Store["cpaUser"]["plan"];
    updateStore((st) => (st.cpaUser = { ...st.cpaUser, plan, customerId: idOf(s.customer) }));
    note = `cpa plan ${plan}`;
  }
  updateStore((st) => (st.processedEvents = [key, ...st.processedEvents].slice(0, 1000)));
  return note;
}

/**
 * Safety net when a webhook was missed (listener not running): the SERVER asks Stripe for the
 * customer's recent Checkout Sessions and applies the paid ones. Never trusts the browser redirect.
 */
export async function syncCheckouts(): Promise<string[]> {
  const { account, cpaUser } = readStore();
  const stripe = getStripe();
  const notes: string[] = [];
  for (const customer of [account.customerId, cpaUser.customerId]) {
    if (!customer) continue;
    const list = await stripe.checkout.sessions.list({ customer, limit: 10 });
    for (const s of [...list.data].reverse()) notes.push(await applyCheckoutSession(s));
  }
  return notes;
}

/** Webhook side effects. Returns a short note for logs. Unknown customers (test-clock sims) are ignored. */
export async function handleEvent(event: Stripe.Event): Promise<string> {
  const { account, cpaUser } = readStore();

  if (event.type === "checkout.session.completed") return applyCheckoutSession(event.data.object);

  if (event.type === "invoice.paid" || event.type === "invoice.payment_failed") {
    if (idOf(event.data.object.customer) !== account.customerId) return "ignored invoice";
    updateStore((st) => (st.account.status = event.type === "invoice.paid" ? "active" : "past_due"));
    return event.type;
  }

  if (event.type === "customer.subscription.deleted") {
    const sub = event.data.object;
    if (sub.id === account.subscriptionId) updateStore((st) => (st.account.status = "canceled"));
    else if (idOf(sub.customer) === cpaUser.customerId) updateStore((st) => (st.cpaUser.plan = "free"));
    return "subscription deleted";
  }
  return "ignored";
}
