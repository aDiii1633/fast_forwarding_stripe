import { NextResponse } from "next/server";
import { syncCheckouts } from "@/lib/ff-billing";

// Missed-webhook safety net: server-side check of recent Checkout Sessions with Stripe.
export async function POST() {
  try {
    return NextResponse.json({ notes: await syncCheckouts() });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Sync failed" }, { status: 500 });
  }
}
