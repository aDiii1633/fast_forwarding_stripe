import { z } from "zod";

// The CPA (Copy Paste Anything) US pricing rulebook. This is the company's INTENT.
// The oracle turns these rules into expected charges; Stripe's real invoices are compared against them.
// Prices are test-only assumptions (USD cents). Periods follow CPA's terms: every 7 / 30 / 365 days.
export const PLANS = {
  week: { label: "1 week", days: 7, trialDays: 3, cents: 199 },
  month: { label: "1 month", days: 30, trialDays: 7, cents: 499 },
  year: { label: "1 year", days: 365, trialDays: 30, cents: 2999 },
} as const;
export type Plan = keyof typeof PLANS;

export const MONTH_RAISED_CENTS = 599; // after a price raise, renewals on/after the raise day pay this
export const COUPON = { id: "ff_cpa_first20", percentOff: 20 }; // 20% off the first PAID charge
export const PAYG = { days: 30, centsPerDownload: 5, freePerDay: 3 }; // extra downloads, billed every 30 days in arrears

export const RULEBOOK = [
  `Plans: week $1.99 (3-day trial, renews every 7 days), month $4.99 (7-day trial, every 30 days), year $29.99 (30-day trial, every 365 days).`,
  `Coupon ${COUPON.id}: ${COUPON.percentOff}% off the first paid charge only.`,
  `Price raise: month goes to $5.99. Every month renewal on or after the raise day pays $5.99, including existing subscribers.`,
  `Buying a plan again while it is active extends it by one period: charge the plan price now, push the next renewal back by one period. Never two subscriptions.`,
  `Cancel = stop at period end. No renewal after the cancel day.`,
  `Pay-as-you-go: first 3 downloads per UTC day free; each extra download $0.05, summed and charged every 30 days.`,
];

const Day = z.number().int().min(0).max(88);
const PlanEnum = z.enum(["week", "month", "year"]);

export const ActionSchema = z.discriminatedUnion("type", [
  z.object({ day: Day, type: z.literal("subscribe"), plan: PlanEnum, coupon: z.boolean().optional() }),
  z.object({ day: Day, type: z.literal("payg_start") }),
  z.object({ day: Day, type: z.literal("cancel") }),
  z.object({ day: Day, type: z.literal("rebuy") }),
  z.object({ day: Day, type: z.literal("raise_month_price") }),
  z.object({ day: Day, type: z.literal("extra_downloads"), count: z.number().int().min(1).max(500) }),
]);
export type Action = z.infer<typeof ActionSchema>;

export const ScenarioSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{3,40}$/),
    title: z.string().min(3).max(90),
    why: z.string().max(240),
    horizonDays: z.number().int().min(14).max(90),
    actions: z.array(ActionSchema).min(1).max(8),
  })
  .superRefine((s, ctx) => {
    const acts = sortActions(s.actions);
    const starts = acts.filter((a) => a.type === "subscribe" || a.type === "payg_start");
    if (starts.length !== 1 || acts[0] !== starts[0])
      ctx.addIssue({ code: "custom", message: "exactly one subscribe/payg_start, and it must come first" });
    const payg = starts[0]?.type === "payg_start";
    for (const a of acts) {
      if (a.day > s.horizonDays - 2) ctx.addIssue({ code: "custom", message: `action on day ${a.day} is past the horizon` });
      if (payg && (a.type === "rebuy" || a.type === "raise_month_price"))
        ctx.addIssue({ code: "custom", message: `${a.type} is not valid on pay-as-you-go` });
      if (!payg && a.type === "extra_downloads")
        ctx.addIssue({ code: "custom", message: "extra_downloads only applies to pay-as-you-go" });
    }
    if (acts.filter((a) => a.type === "cancel").length > 1) ctx.addIssue({ code: "custom", message: "cancel at most once" });
    const cancel = acts.find((a) => a.type === "cancel");
    if (cancel && acts.some((a) => a.type === "rebuy" && a.day >= cancel.day))
      ctx.addIssue({ code: "custom", message: "rebuy after cancel is not modelled" });
  });
export type Scenario = z.infer<typeof ScenarioSchema>;

/** Stable sort by day; same-day actions keep their listed order. */
export function sortActions(actions: Action[]): Action[] {
  return actions.map((a, i) => ({ a, i })).sort((x, y) => x.a.day - y.a.day || x.i - y.i).map((x) => x.a);
}

/** Billable unit for FastForward itself: one simulated customer-month (30 days, rounded up). */
export const customerMonths = (s: Scenario) => Math.ceil(s.horizonDays / 30);
