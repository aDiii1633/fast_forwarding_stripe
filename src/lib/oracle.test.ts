import { describe, expect, it } from "vitest";
import { compare, expectedCharges, type Actual } from "./oracle";
import { ScenarioSchema, type Action, type Scenario } from "./rules";

const sc = (actions: Action[], horizonDays = 70): Scenario => ({ id: "t", title: "test", why: "", horizonDays, actions });
const days = (s: Scenario) => expectedCharges(s).map((c) => [c.day, c.cents]);

describe("expectedCharges: plans and trials", () => {
  it("week: 3-day trial then every 7 days", () => {
    expect(days(sc([{ day: 0, type: "subscribe", plan: "week" }], 40))).toEqual(
      [3, 10, 17, 24, 31, 38].map((d) => [d, 199]),
    );
  });
  it("month: 7-day trial then every 30 days", () => {
    expect(days(sc([{ day: 0, type: "subscribe", plan: "month" }]))).toEqual([[7, 499], [37, 499], [67, 499]]);
  });
  it("year: one charge after the 30-day trial", () => {
    expect(days(sc([{ day: 0, type: "subscribe", plan: "year" }]))).toEqual([[30, 2999]]);
  });
  it("subscribing later shifts everything", () => {
    expect(days(sc([{ day: 5, type: "subscribe", plan: "month" }]))).toEqual([[12, 499], [42, 499]]);
  });
  it("charges on the last 2 days are left out (still finalizing)", () => {
    expect(days(sc([{ day: 0, type: "subscribe", plan: "month" }], 38))).toEqual([[7, 499]]);
  });
});

describe("expectedCharges: price raise", () => {
  it("existing subscriber pays the raised price from the next renewal", () => {
    const s = sc([{ day: 0, type: "subscribe", plan: "month" }, { day: 10, type: "raise_month_price" }]);
    expect(days(s)).toEqual([[7, 499], [37, 599], [67, 599]]);
  });
  it("renewal on the raise day itself pays the new price", () => {
    const s = sc([{ day: 0, type: "subscribe", plan: "month" }, { day: 37, type: "raise_month_price" }]);
    expect(days(s)).toEqual([[7, 499], [37, 599], [67, 599]]);
  });
  it("raise does not touch week or year plans", () => {
    const s = sc([{ day: 0, type: "subscribe", plan: "week" }, { day: 5, type: "raise_month_price" }], 20);
    expect(days(s)).toEqual([[3, 199], [10, 199], [17, 199]]);
  });
});

describe("expectedCharges: cancel", () => {
  it("cancel mid-period stops the next renewal", () => {
    expect(days(sc([{ day: 0, type: "subscribe", plan: "month" }, { day: 20, type: "cancel" }]))).toEqual([[7, 499]]);
  });
  it("cancel during trial means no charge at all", () => {
    expect(days(sc([{ day: 0, type: "subscribe", plan: "month" }, { day: 5, type: "cancel" }]))).toEqual([]);
  });
  it("cancel on a renewal day keeps that renewal", () => {
    expect(days(sc([{ day: 0, type: "subscribe", plan: "month" }, { day: 37, type: "cancel" }]))).toEqual([[7, 499], [37, 499]]);
  });
});

describe("expectedCharges: re-buy extends", () => {
  it("re-buy mid-period charges now and pushes renewal one period back", () => {
    const s = sc([{ day: 0, type: "subscribe", plan: "month" }, { day: 20, type: "rebuy" }]);
    expect(days(s)).toEqual([[7, 499], [20, 499], [67, 499]]);
  });
  it("re-buy during trial charges now and moves the first charge", () => {
    const s = sc([{ day: 0, type: "subscribe", plan: "month" }, { day: 3, type: "rebuy" }]);
    expect(days(s)).toEqual([[3, 499], [37, 499], [67, 499]]);
  });
  it("re-buy after a raise charges the raised price", () => {
    const s = sc([{ day: 0, type: "subscribe", plan: "month" }, { day: 10, type: "raise_month_price" }, { day: 20, type: "rebuy" }]);
    expect(days(s)).toEqual([[7, 499], [20, 599], [67, 599]]);
  });
  it("two re-buys of a week plan", () => {
    const s = sc([{ day: 0, type: "subscribe", plan: "week" }, { day: 1, type: "rebuy" }, { day: 2, type: "rebuy" }], 30);
    expect(days(s)).toEqual([[1, 199], [2, 199], [17, 199], [24, 199]]);
  });
});

describe("expectedCharges: coupon", () => {
  it("20% off only the first paid charge, never the trial", () => {
    expect(days(sc([{ day: 0, type: "subscribe", plan: "month", coupon: true }]))).toEqual([[7, 399], [37, 499], [67, 499]]);
  });
  it("coupon rounds to the nearest cent", () => {
    expect(days(sc([{ day: 0, type: "subscribe", plan: "week", coupon: true }], 12))).toEqual([[3, 159], [10, 199]]);
  });
});

describe("expectedCharges: pay-as-you-go", () => {
  it("sums extra downloads per 30-day period, billed at period end", () => {
    const s = sc([
      { day: 0, type: "payg_start" },
      { day: 2, type: "extra_downloads", count: 10 },
      { day: 29, type: "extra_downloads", count: 2 },
      { day: 40, type: "extra_downloads", count: 4 },
    ]);
    expect(days(s)).toEqual([[30, 60], [60, 20]]);
  });
  it("no usage means no charge", () => {
    expect(days(sc([{ day: 0, type: "payg_start" }]))).toEqual([]);
  });
  it("cancel bills the final period then stops", () => {
    const s = sc([
      { day: 0, type: "payg_start" },
      { day: 10, type: "extra_downloads", count: 3 },
      { day: 35, type: "extra_downloads", count: 7 },
      { day: 36, type: "cancel" },
    ], 90);
    expect(days(s)).toEqual([[30, 15], [60, 35]]);
  });
});

describe("compare", () => {
  const exp = [{ day: 7, cents: 499, label: "a" }, { day: 37, cents: 599, label: "b" }];
  const act = (rows: [number, number][]): Actual[] => rows.map(([day, cents], i) => ({ day, cents, invoiceId: `in_${i}` }));

  it("exact match gives no findings", () => {
    expect(compare(exp, act([[7, 499], [37, 599]]))).toEqual([]);
  });
  it("tolerates one day of drift", () => {
    expect(compare(exp, act([[8, 499], [36, 599]]))).toEqual([]);
  });
  it("same day, wrong amount = under-billing with a positive delta", () => {
    const f = compare(exp, act([[7, 499], [37, 499]]));
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ kind: "wrong_amount", day: 37, expected: 599, actual: 499, deltaCents: 100 });
  });
  it("missing charge", () => {
    expect(compare(exp, act([[7, 499]]))[0]).toMatchObject({ kind: "missing", day: 37, deltaCents: 599 });
  });
  it("double subscription shows up as unexpected charges (over-charge)", () => {
    const f = compare(exp, act([[7, 499], [37, 599], [30, 499]]));
    expect(f).toEqual([expect.objectContaining({ kind: "unexpected", day: 30, deltaCents: -499 })]);
  });
  it("is deterministic", () => {
    const a = act([[7, 400], [50, 1]]);
    expect(compare(exp, a)).toEqual(compare(exp, a));
  });
});

describe("ScenarioSchema guards what the AI may send", () => {
  const ok = { id: "ok-1", title: "Valid", why: "", horizonDays: 40, actions: [{ day: 0, type: "subscribe", plan: "week" }] };
  it("accepts a valid scenario", () => expect(ScenarioSchema.safeParse(ok).success).toBe(true));
  it("rejects unknown actions", () =>
    expect(ScenarioSchema.safeParse({ ...ok, actions: [{ day: 0, type: "refund_everyone" }] }).success).toBe(false));
  it("rejects a scenario that does not start with a plan", () =>
    expect(ScenarioSchema.safeParse({ ...ok, actions: [{ day: 0, type: "cancel" }] }).success).toBe(false));
  it("rejects actions past the horizon", () =>
    expect(ScenarioSchema.safeParse({ ...ok, actions: [...ok.actions, { day: 39, type: "cancel" }] }).success).toBe(false));
  it("rejects re-buy on pay-as-you-go", () =>
    expect(ScenarioSchema.safeParse({ ...ok, actions: [{ day: 0, type: "payg_start" }, { day: 3, type: "rebuy" }] }).success).toBe(false));
});
