import { NextResponse } from "next/server";
import { startRun } from "@/lib/runner";

export async function POST() {
  try {
    const run = await startRun();
    return NextResponse.json({ id: run.id });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not start run" }, { status: 400 });
  }
}
