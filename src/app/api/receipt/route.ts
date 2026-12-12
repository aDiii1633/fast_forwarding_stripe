import { NextResponse } from "next/server";
import { receipt } from "@/lib/score";
import { readStore } from "@/lib/store";

// GET /api/receipt[?run=<id>] → downloadable JSON proof of the latest finished run.
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("run");
  const run = readStore().runs.find((r) => (id ? r.id === id : r.status !== "running"));
  if (!run) return NextResponse.json({ error: "No finished run yet" }, { status: 404 });
  return NextResponse.json(receipt(run), {
    headers: { "content-disposition": `attachment; filename="fastforward-receipt-${run.id}.json"` },
  });
}
