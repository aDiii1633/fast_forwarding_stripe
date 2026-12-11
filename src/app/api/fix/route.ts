import { NextResponse } from "next/server";
import { z } from "zod";
import { updateStore } from "@/lib/store";

const Body = z.object({ priceRaise: z.boolean().optional(), rebuy: z.boolean().optional() }).strict();

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Expected { priceRaise?: boolean, rebuy?: boolean }" }, { status: 400 });
  const fixes = updateStore((s) => Object.assign(s.fixes, parsed.data));
  return NextResponse.json({ fixes });
}
