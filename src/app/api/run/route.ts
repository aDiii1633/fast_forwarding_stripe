import { NextResponse } from "next/server";
import { ScenarioSchema } from "@/lib/rules";
import { startRun } from "@/lib/runner";

export const maxDuration = 300; // a full run takes ~2 min on test clocks

// Empty body: full pack. Body { scenario }: judge one hand-built journey (same schema guard as AI output).
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { scenario?: unknown };
    let manual;
    if (body.scenario !== undefined) {
      const parsed = ScenarioSchema.safeParse(body.scenario);
      if (!parsed.success) return NextResponse.json({ error: `Scenario is not valid: ${parsed.error.issues[0]?.message ?? "check the steps"}` }, { status: 400 });
      manual = parsed.data;
    }
    const run = await startRun(manual);
    return NextResponse.json({ id: run.id });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not start run" }, { status: 400 });
  }
}
