// "Does the tester work?" — every run knows which bugs were planted (fix OFF = bug live),
// so we can score FastForward itself: planted bugs caught, and fails nobody planted (false alarms / real bugs).
// Pure + type-only imports so the dashboard, the receipt API and the CI script can all share it.
import type { RunRecord } from "./runner";
import type { Action } from "./rules";

export const BUGS = [
  { key: "priceRaise", label: "Price raise doesn't migrate existing subscribers", trigger: "raise_month_price" },
  { key: "rebuy", label: "Re-buy creates a second subscription", trigger: "rebuy" },
] as const satisfies readonly { key: keyof RunRecord["fixes"]; label: string; trigger: Action["type"] }[];

export type Score = {
  planted: { label: string; caught: boolean; caughtBy: string[] }[];
  falseAlarms: string[];
  errors: string[];
  verdict: "clean" | "bugs_found" | "error";
};

export function scoreRun(run: Pick<RunRecord, "fixes" | "results">): Score {
  const failing = run.results.filter((r) => r.status === "fail");
  const touches = (ids: Action["type"][], r: (typeof failing)[number]) => r.scenario.actions.some((a) => ids.includes(a.type));
  // A bug only counts when it is live AND some scenario in this run exercises it (a one-scenario run can't "miss" the rest).
  const live = BUGS.filter((b) => !run.fixes[b.key] && run.results.some((r) => touches([b.trigger], r)));
  const planted = live.map((b) => {
    const caughtBy = failing.filter((r) => touches([b.trigger], r)).map((r) => r.scenario.id);
    return { label: b.label, caught: caughtBy.length > 0, caughtBy };
  });
  const liveTriggers: Action["type"][] = live.map((b) => b.trigger);
  const falseAlarms = failing.filter((r) => !touches(liveTriggers, r)).map((r) => r.scenario.id);
  const errors = run.results.filter((r) => r.status === "error").map((r) => r.scenario.id);
  return { planted, falseAlarms, errors, verdict: errors.length ? "error" : failing.length ? "bugs_found" : "clean" };
}

/** Audit receipt: every verdict tied to the real Stripe objects it was judged on. */
export function receipt(run: RunRecord) {
  return {
    run: run.id,
    startedAt: new Date(run.startedAt).toISOString(),
    finishedAt: run.finishedAt ? new Date(run.finishedAt).toISOString() : null,
    fixes: run.fixes,
    score: scoreRun(run),
    scenarios: run.results.map((r) => ({
      id: r.scenario.id,
      source: r.source,
      status: r.status,
      testClock: r.clockId,
      customer: r.customerId,
      expected: r.expected.map((c) => ({ day: c.day, cents: c.cents, label: c.label })),
      charged: r.actual.map((a) => ({ day: a.day, cents: a.cents, invoice: a.invoiceId })),
      findings: r.findings,
      error: r.error,
    })),
    judge: "Deterministic oracle (src/lib/oracle.ts). AI wrote some scenarios and explanations; it never sets a verdict.",
  };
}
