import Stripe from "stripe";
import { COUPON, MONTH_RAISED_CENTS, PAYG, PLANS } from "./rules";

let client: Stripe | undefined;
export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !/^(sk|rk)_test_/.test(key)) {
    throw new Error("STRIPE_SECRET_KEY missing or not a test key. Copy .env.example to .env.local and fill it in.");
  }
  return (client ??= new Stripe(key, { appInfo: { name: "FastForward" } }));
}

// The sandbox is an Indian Stripe account: India export rules reject card charges to overseas
// customers unless the customer has a name AND address. All our customers are US, so give them one.
export const US_ADDRESS = { line1: "510 Townsend St", city: "San Francisco", state: "CA", postal_code: "94103", country: "US" };

export type Catalog = {
  cpa: { week: string; monthV1: string; monthV2: string; year: string; payg: string; meterEvent: string };
  ff: { platform: string; usage: string; pack: string; meterEvent: string };
};

// Every object we create is prefixed ff_ because the hackathon sandbox may be shared (FAQ 4).
const CPA_METER = "ff_cpa_extra_downloads";
const FF_METER = "ff_sim_customer_months";

async function ensureMeter(stripe: Stripe, eventName: string, displayName: string): Promise<string> {
  for await (const m of stripe.billing.meters.list({ limit: 100 })) {
    if (m.event_name === eventName) return m.id;
  }
  const m = await stripe.billing.meters.create({
    display_name: displayName,
    event_name: eventName,
    default_aggregation: { formula: "sum" },
    customer_mapping: { type: "by_id", event_payload_key: "stripe_customer_id" },
    value_settings: { event_payload_key: "value" },
  });
  return m.id;
}

async function ensureProduct(stripe: Stripe, id: string, name: string): Promise<string> {
  try {
    return (await stripe.products.retrieve(id)).id;
  } catch {
    return (await stripe.products.create({ id, name })).id;
  }
}

async function ensurePrice(stripe: Stripe, lookupKey: string, params: Stripe.PriceCreateParams): Promise<string> {
  const found = await stripe.prices.list({ lookup_keys: [lookupKey], limit: 1 });
  if (found.data[0]) return found.data[0].id;
  return (await stripe.prices.create({ ...params, lookup_key: lookupKey })).id;
}

async function build(): Promise<Catalog> {
  const stripe = getStripe();
  const cpaProduct = await ensureProduct(stripe, "ff_cpa_us", "ff_ Copy Paste Anything (US plans)");
  const ffProduct = await ensureProduct(stripe, "ff_fastforward", "ff_ FastForward");
  const [cpaMeter, ffMeter] = await Promise.all([
    ensureMeter(stripe, CPA_METER, "ff_ CPA extra downloads"),
    ensureMeter(stripe, FF_METER, "ff_ FastForward simulated customer-months"),
  ]);
  const recurringDays = (days: number) => ({ interval: "day" as const, interval_count: days });
  const usd = { currency: "usd", product: cpaProduct };

  const [week, monthV1, monthV2, year, payg, platform, usage, pack] = await Promise.all([
    ensurePrice(stripe, "ff_cpa_week", { ...usd, unit_amount: PLANS.week.cents, recurring: recurringDays(PLANS.week.days), nickname: "Week" }),
    ensurePrice(stripe, "ff_cpa_month_v1", { ...usd, unit_amount: PLANS.month.cents, recurring: recurringDays(PLANS.month.days), nickname: "Month (old price)" }),
    ensurePrice(stripe, "ff_cpa_month_v2", { ...usd, unit_amount: MONTH_RAISED_CENTS, recurring: recurringDays(PLANS.month.days), nickname: "Month (raised price)" }),
    ensurePrice(stripe, "ff_cpa_year", { ...usd, unit_amount: PLANS.year.cents, recurring: recurringDays(PLANS.year.days), nickname: "Year" }),
    ensurePrice(stripe, "ff_cpa_payg", {
      ...usd, unit_amount: PAYG.centsPerDownload, nickname: "Extra download",
      recurring: { ...recurringDays(PAYG.days), usage_type: "metered", meter: cpaMeter },
    }),
    ensurePrice(stripe, "ff_platform", { currency: "usd", product: ffProduct, unit_amount: 2900, recurring: { interval: "month" }, nickname: "Platform fee" }),
    ensurePrice(stripe, "ff_usage", {
      currency: "usd", product: ffProduct, nickname: "Simulated customer-months",
      billing_scheme: "tiered", tiers_mode: "graduated",
      tiers: [
        { up_to: 100, unit_amount: 50 },
        { up_to: 1000, unit_amount: 30 },
        { up_to: "inf", unit_amount: 20 },
      ],
      recurring: { interval: "month", usage_type: "metered", meter: ffMeter },
    }),
    ensurePrice(stripe, "ff_pack_100", { currency: "usd", product: ffProduct, unit_amount: 10000, nickname: "$100 prepaid pack" }),
  ]);

  try {
    await stripe.coupons.retrieve(COUPON.id);
  } catch {
    await stripe.coupons.create({ id: COUPON.id, percent_off: COUPON.percentOff, duration: "once", name: "ff_ First payment 20% off" });
  }

  return {
    cpa: { week, monthV1, monthV2, year, payg, meterEvent: CPA_METER },
    ff: { platform, usage, pack, meterEvent: FF_METER },
  };
}

let catalog: Promise<Catalog> | undefined;
/** Idempotent: finds or creates every product, price, meter and coupon once per process. */
export function ensureCatalog(): Promise<Catalog> {
  catalog ??= build().catch((e) => {
    catalog = undefined;
    throw e;
  });
  return catalog;
}
