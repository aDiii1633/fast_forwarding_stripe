// CI gate: `npm run crash` runs the billing crash test against a running FastForward server
// and exits 1 if any scenario is red, so a pull request that breaks billing can't merge.
// Usage: npm run crash [-- --fixes=on|off]   (FF_URL defaults to http://localhost:3000)
import { mkdirSync, writeFileSync } from "node:fs";
import type { RunRecord } from "../src/lib/runner";
import { receipt, scoreRun } from "../src/lib/score";

const base = process.env.FF_URL ?? "http://localhost:3000";
const fixesArg = process.argv.find((a) => a.startsWith("--fixes="))?.split("=")[1];

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(base + path, { ...init, headers: { "content-type": "application/json" } });
  const body = await res.json();
  if (!res.ok) throw new Error(`${path}: ${body.error ?? res.status}`);
  return body as T;
}

async function main() {
  if (fixesArg === "on" || fixesArg === "off") {
    const v = fixesArg === "on";
    await call("/api/fix", { method: "POST", body: JSON.stringify({ priceRaise: v, rebuy: v }) });
    console.log(`Fixes switched ${fixesArg.toUpperCase()}`);
  }
  const { id } = await call<{ id: string }>("/api/run", { method: "POST" });
  console.log(`▶▶ FastForward run ${id} started on Stripe test clocks…`);
  const t0 = Date.now();
  let run: RunRecord | undefined;
  for (;;) {
    await new Promise((r) => setTimeout(r, 4000));
    const { runs } = await call<{ runs: RunRecord[] }>("/api/state");
    run = runs.find((r) => r.id === id);
    if (!run) throw new Error("run disappeared");
    const done = run.results.filter((r) => !["queued", "running"].includes(r.status)).length;
    process.stdout.write(`\r  ${Math.round((Date.now() - t0) / 1000)}s · ${done}/${run.results.length} scenarios judged   `);
    if (run.status !== "running") break;
  }
  console.log("\n");
  for (const r of run.results) {
    const icon = { pass: "✅", fail: "❌", error: "⚠️ ", queued: "…", running: "…" }[r.status];
    console.log(`${icon} ${r.scenario.id.padEnd(44)} ${r.findings.length ? `${r.findings.length} finding(s)` : r.error ?? ""}`);
  }
  const s = scoreRun(run);
  console.log(`\nTester check: ${s.planted.filter((p) => p.caught).length}/${s.planted.length} planted bugs caught · ${s.falseAlarms.length} unplanned fail(s)`);
  mkdirSync("data", { recursive: true });
  const file = `data/receipt-${run.id}.json`;
  writeFileSync(file, JSON.stringify(receipt(run), null, 2));
  console.log(`Receipt: ${file}`);
  if (s.verdict !== "clean") {
    console.log(`\n✗ Billing crash test FAILED (${s.verdict}). Blocking this change.`);
    process.exit(1);
  }
  console.log("\n✓ Billing is clean. Safe to ship.");
}

main().catch((e) => {
  console.error(`✗ ${e instanceof Error ? e.message : e}`);
  process.exit(2);
});
