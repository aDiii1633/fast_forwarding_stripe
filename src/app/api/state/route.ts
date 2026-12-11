import { NextResponse } from "next/server";
import { billingView, type BillingView } from "@/lib/ff-billing";
import { RULEBOOK } from "@/lib/rules";
import { liveRuns } from "@/lib/runner";
import { readStore } from "@/lib/store";

export async function GET(req: Request) {
  const s = readStore();
  let billing: BillingView | undefined;
  let billingError: string | undefined;
  if (new URL(req.url).searchParams.has("billing")) {
    try {
      billing = await billingView();
    } catch (e) {
      billingError = e instanceof Error ? e.message : "billing unavailable";
    }
  }
  const live = liveRuns();
  return NextResponse.json({
    fixes: s.fixes,
    account: { status: s.account.status, unitsThisMonth: s.account.unitsThisMonth, capUnits: s.account.capUnits, packs: s.account.packs },
    cpaUser: { plan: s.cpaUser.plan, day: s.cpaUser.day, downloadsToday: s.cpaUser.downloadsToday },
    runs: [...live, ...s.runs.filter((r) => !live.some((l) => l.id === r.id))],
    rulebook: RULEBOOK,
    configured: {
      stripe: /^(sk|rk)_test_/.test(process.env.STRIPE_SECRET_KEY ?? ""),
      webhook: !!process.env.STRIPE_WEBHOOK_SECRET,
      ai: !!process.env.OPENAI_API_KEY,
    },
    billing,
    billingError,
  });
}
