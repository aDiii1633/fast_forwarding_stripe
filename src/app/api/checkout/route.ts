import { NextResponse } from "next/server";
import { z } from "zod";
import { createCheckout } from "@/lib/ff-billing";

const Body = z.object({ kind: z.enum(["platform", "pack"]) });

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "kind must be platform or pack" }, { status: 400 });
  try {
    const url = await createCheckout(parsed.data.kind, new URL(req.url).origin);
    return NextResponse.json({ url });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Checkout failed" }, { status: 500 });
  }
}
