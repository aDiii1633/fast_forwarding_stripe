import { NextResponse } from "next/server";
import { z } from "zod";
import { PLANS } from "@/lib/rules";
import { readStore, updateStore } from "@/lib/store";
import { ensureCatalog, getStripe, US_ADDRESS } from "@/lib/stripe";

const Body = z.object({ plan: z.enum(["week", "month", "year"]) });

// CPA clone: a US customer picks a plan on the pricing page and pays on Stripe Checkout.
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "plan must be week, month or year" }, { status: 400 });
  const { plan } = parsed.data;
  try {
    const stripe = getStripe();
    const { cpa } = await ensureCatalog();
    let customer = readStore().cpaUser.customerId;
    if (!customer) {
      customer = (await stripe.customers.create({ name: "ff_ CPA demo user (US)", email: "cpa-demo@example.com", address: US_ADDRESS, metadata: { ff: "cpa_demo" } })).id;
      updateStore((s) => (s.cpaUser.customerId = customer));
    } else {
      await stripe.customers.update(customer, { address: US_ADDRESS }); // backfill for India export rules
    }
    const price = plan === "month" ? cpa.monthV1 : cpa[plan];
    const origin = new URL(req.url).origin;
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer,
      line_items: [{ price, quantity: 1 }],
      subscription_data: { trial_period_days: PLANS[plan].trialDays, metadata: { ff: "cpa", plan } },
      payment_method_collection: "always",
      metadata: { kind: "cpa_plan", plan },
      success_url: `${origin}/cpa?paid=${plan}`,
      cancel_url: `${origin}/cpa`,
    });
    return NextResponse.json({ url: session.url });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Checkout failed" }, { status: 500 });
  }
}
