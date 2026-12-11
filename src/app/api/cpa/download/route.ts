import { NextResponse } from "next/server";
import { PAYG } from "@/lib/rules";
import { updateStore, utcDay } from "@/lib/store";

// CPA clone: a SIMULATED download. Nothing is fetched from any site; it only counts against the free quota.
export async function POST() {
  const result = updateStore((s) => {
    const u = s.cpaUser;
    if (u.day !== utcDay()) Object.assign(u, { day: utcDay(), downloadsToday: 0 }); // quota resets at UTC midnight
    if (u.plan === "free" && u.downloadsToday >= PAYG.freePerDay) return { ok: false as const, user: { ...u } };
    u.downloadsToday += 1;
    return { ok: true as const, user: { ...u } };
  });
  const { plan, downloadsToday, day } = result.user;
  return NextResponse.json(
    { ok: result.ok, plan, downloadsToday, day, freePerDay: PAYG.freePerDay },
    { status: result.ok ? 200 : 429 },
  );
}
