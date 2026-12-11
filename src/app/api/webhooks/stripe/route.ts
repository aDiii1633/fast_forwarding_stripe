import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { handleEvent } from "@/lib/ff-billing";
import { readStore, updateStore } from "@/lib/store";
import { getStripe } from "@/lib/stripe";

// Access changes only happen here, after the signature is verified against the RAW body (FAQ 24).
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "STRIPE_WEBHOOK_SECRET not set" }, { status: 500 });

  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(body, req.headers.get("stripe-signature") ?? "", secret);
  } catch {
    return NextResponse.json({ error: "Bad signature" }, { status: 400 });
  }

  // Stripe can deliver the same event more than once: process each id once (FAQ 17).
  if (readStore().processedEvents.includes(event.id)) return NextResponse.json({ received: true, duplicate: true });
  try {
    const note = await handleEvent(event);
    updateStore((s) => (s.processedEvents = [event.id, ...s.processedEvents].slice(0, 1000)));
    return NextResponse.json({ received: true, note });
  } catch (e) {
    console.error("webhook handler failed", event.type, e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "handler failed" }, { status: 500 }); // Stripe will retry
  }
}
