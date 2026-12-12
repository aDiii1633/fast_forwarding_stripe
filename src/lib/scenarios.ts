// Scenario sources: a fixed core regression pack + extra adversarial journeys written by the AI.
// The AI never decides pass/fail. Its output is schema-checked; anything invalid is dropped.
import type { Finding } from "./oracle";
import type { ScenarioResult } from "./runner";
import { RULEBOOK, ScenarioSchema, type Scenario } from "./rules";

export const CORE: Scenario[] = [
  { id: "month-happy-path", title: "Month plan, nothing unusual", why: "Baseline: trial ends, renews twice.", horizonDays: 70,
    actions: [{ day: 0, type: "subscribe", plan: "month" }] },
  { id: "price-raise-existing", title: "Month price goes $4.99 to $5.99", why: "Existing subscribers must pay the new price at renewal.", horizonDays: 70,
    actions: [{ day: 0, type: "subscribe", plan: "month" }, { day: 10, type: "raise_month_price" }] },
  { id: "rebuy-while-active", title: "Buys the month plan again while active", why: "Terms say a second purchase extends the plan.", horizonDays: 70,
    actions: [{ day: 0, type: "subscribe", plan: "month" }, { day: 15, type: "rebuy" }] },
  { id: "week-cancel-mid", title: "Week plan, cancels on day 12", why: "Cancel must stop the next renewal.", horizonDays: 40,
    actions: [{ day: 0, type: "subscribe", plan: "week" }, { day: 12, type: "cancel" }] },
  { id: "trial-cancel", title: "Cancels during the free trial", why: "A trial cancel must never charge.", horizonDays: 40,
    actions: [{ day: 0, type: "subscribe", plan: "month" }, { day: 4, type: "cancel" }] },
  { id: "year-plan", title: "Year plan after a 30-day trial", why: "One charge of $29.99 on day 30.", horizonDays: 40,
    actions: [{ day: 0, type: "subscribe", plan: "year" }] },
  { id: "coupon-first-charge", title: "Month plan with 20% coupon", why: "Coupon should hit the first paid charge, not the $0 trial.", horizonDays: 40,
    actions: [{ day: 0, type: "subscribe", plan: "month", coupon: true }] },
  { id: "payg-extra-downloads", title: "Free user buys 17 extra downloads", why: "Metered extras summed into one charge at day 30.", horizonDays: 40,
    actions: [{ day: 0, type: "payg_start" }, { day: 2, type: "extra_downloads", count: 12 }, { day: 20, type: "extra_downloads", count: 5 }] },
];

const MAX_AI = 4;
const model = () => process.env.OPENAI_MODEL || "gpt-4.1-mini";

async function chatJson(system: string, user: string): Promise<unknown> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({
      model: model(),
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
    }),
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}`);
  const body = (await res.json()) as { choices: { message: { content: string } }[] };
  return JSON.parse(body.choices[0].message.content);
}

const SCHEMA_DOC = `Return JSON {"scenarios":[...]}. Each scenario:
{"id":"kebab-case-3-40-chars","title":"<90 chars","why":"<240 chars","horizonDays":14-90,
 "actions":[ up to 8 of:
  {"day":N,"type":"subscribe","plan":"week|month|year","coupon":true|false}  (exactly one, first)
  OR {"day":N,"type":"payg_start"} (instead of subscribe)
  {"day":N,"type":"cancel"} (at most once, no rebuy after it)
  {"day":N,"type":"rebuy"} (not on payg)
  {"day":N,"type":"raise_month_price"} (not on payg)
  {"day":N,"type":"extra_downloads","count":1-500} (payg only) ]}
Every action day must be <= horizonDays - 2. Keep horizonDays <= 70 to keep runs fast.`;

type Built = { scenarios: { scenario: Scenario; source: "core" | "ai" }[]; aiNote: string };

// ponytail: metered (payg) clocks take ~8 min to advance in Stripe vs ~1 min for the rest,
// so a live demo skips them. Set FF_INCLUDE_PAYG=1 for the full pack.
const isPayg = (s: Scenario) => s.actions.some((a) => a.type === "payg_start");

export async function buildScenarios(): Promise<Built> {
  const b = await buildAll();
  if (process.env.FF_INCLUDE_PAYG === "1") return b;
  return { ...b, scenarios: b.scenarios.filter((x) => !isPayg(x.scenario)) };
}

async function buildAll(): Promise<Built> {
  const core = CORE.map((scenario) => ({ scenario, source: "core" as const }));
  if (!process.env.OPENAI_API_KEY) return { scenarios: core, aiNote: "AI off (no OPENAI_API_KEY): core pack only." };
  try {
    const raw = (await chatJson(
      "You are a senior billing QA engineer. You design adversarial customer journeys that expose subscription billing bugs: edge timing at trial end, renewals on the same day as an action, re-buys, cancels and price changes. Output JSON only.",
      `Pricing rules under test:\n- ${RULEBOOK.join("\n- ")}\n\nAlready covered (do not repeat): ${CORE.map((c) => c.id).join(", ")}.\nWrite ${MAX_AI} NEW tricky scenarios.\n${SCHEMA_DOC}`,
    )) as { scenarios?: unknown[] };
    const seen = new Set(CORE.map((c) => c.id));
    const ai: { scenario: Scenario; source: "ai" }[] = [];
    let rejected = 0;
    for (const item of raw.scenarios ?? []) {
      const parsed = ScenarioSchema.safeParse(item);
      if (!parsed.success || seen.has(parsed.data.id) || parsed.data.horizonDays > 70) {
        rejected++;
        continue;
      }
      seen.add(parsed.data.id);
      ai.push({ scenario: { ...parsed.data, id: `ai-${parsed.data.id}`.slice(0, 40) }, source: "ai" });
      if (ai.length === MAX_AI) break;
    }
    return { scenarios: [...core, ...ai], aiNote: `AI (${model()}) wrote ${ai.length} extra scenarios; ${rejected} rejected by the schema guard.` };
  } catch (e) {
    return { scenarios: core, aiNote: `AI unavailable (${e instanceof Error ? e.message : "error"}): core pack only.` };
  }
}

const usd = (c: number) => `$${(Math.abs(c) / 100).toFixed(2)}`;

export function templateExplanation(findings: Finding[]): string {
  return findings
    .map((f) =>
      f.kind === "wrong_amount"
        ? `Day ${f.day}: charged ${usd(f.actual!)} but the rules say ${usd(f.expected!)}. ${f.deltaCents > 0 ? `You lose ${usd(f.deltaCents)} per subscriber each time.` : `The customer is over-charged ${usd(f.deltaCents)}.`}`
        : f.kind === "missing"
          ? `Day ${f.day}: expected a ${usd(f.expected!)} charge (${f.label}) that never happened.`
          : `Day ${f.day}: a ${usd(f.actual!)} charge the rules never asked for. The customer is billed twice: refunds and chargebacks follow.`,
    )
    .join(" ");
}

/** Plain-English explanation per failing scenario. Never changes a verdict. Falls back to a template. */
export async function explainFindings(failing: ScenarioResult[]): Promise<Record<string, string>> {
  const out: Record<string, string> = Object.fromEntries(failing.map((r) => [r.scenario.id, templateExplanation(r.findings)]));
  if (!failing.length || !process.env.OPENAI_API_KEY) return out;
  try {
    const raw = (await chatJson(
      "You explain billing test failures to a busy SaaS founder. For each scenario write at most 55 words: what went wrong in plain English, the money impact, and the likely code fix. Output JSON {\"explanations\":{\"<id>\":\"text\"}} only.",
      JSON.stringify(failing.map((r) => ({ id: r.scenario.id, title: r.scenario.title, rules: RULEBOOK, findings: r.findings }))),
    )) as { explanations?: Record<string, unknown> };
    for (const [id, text] of Object.entries(raw.explanations ?? {})) {
      if (id in out && typeof text === "string" && text.length < 600) out[id] = text;
    }
  } catch {
    /* template stays */
  }
  return out;
}
