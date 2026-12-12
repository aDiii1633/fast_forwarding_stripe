import { describe, expect, it } from "vitest";
import type { ScenarioResult } from "./runner";
import { scoreRun } from "./score";

const r = (id: string, status: ScenarioResult["status"], types: string[]) =>
  ({ status, scenario: { id, actions: types.map((type, day) => ({ day, type })) } }) as unknown as ScenarioResult;

describe("scoreRun", () => {
  it("counts planted bugs caught and flags unrelated fails", () => {
    const s = scoreRun({
      fixes: { priceRaise: false, rebuy: false },
      results: [
        r("raise", "fail", ["subscribe", "raise_month_price"]),
        r("rebuy", "pass", ["subscribe", "rebuy"]),
        r("cancel", "fail", ["subscribe", "cancel"]),
      ],
    });
    expect(s.planted.map((p) => [p.caught, p.caughtBy])).toEqual([[true, ["raise"]], [false, []]]);
    expect(s.falseAlarms).toEqual(["cancel"]);
    expect(s.verdict).toBe("bugs_found");
  });

  it("with every fix on, nothing is planted and a green run is clean", () => {
    const s = scoreRun({ fixes: { priceRaise: true, rebuy: true }, results: [r("raise", "pass", ["subscribe", "raise_month_price"])] });
    expect(s.planted).toEqual([]);
    expect(s.verdict).toBe("clean");
  });

  it("errors win over everything", () => {
    expect(scoreRun({ fixes: { priceRaise: true, rebuy: true }, results: [r("x", "error", ["subscribe"])] }).verdict).toBe("error");
  });
});
