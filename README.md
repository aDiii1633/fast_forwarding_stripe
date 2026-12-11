# FastForward — crash-test your billing before your customers do

FastForward runs simulated customers through a company's real Stripe Billing setup on **Stripe test clocks**, months ahead in minutes. An AI writes tricky customer journeys; a **deterministic oracle** (plain TypeScript, no AI) computes what every invoice *should* be and flags each charge that is wrong. FastForward bills its own customers through Stripe: a platform fee plus a **metered, graduated** price per simulated customer-month, with **prepaid credit packs**.

The system under test is a clone of our own product, **Copy Paste Anything** (desktop downloader, free 3 downloads/day + week/month/year plans), with its US pricing on Stripe. The clone never downloads anything; downloads are simulated.

## Run it (5 commands)

```powershell
npm install
copy env.example .env.local     # then put your sandbox sk_test_ key and OpenAI key in .env.local
npm run seed                    # creates every ff_ product, price, meter and coupon (safe to repeat)
npm run webhooks                # Stripe CLI; copy the whsec_ it prints into .env.local, keep it running
npm run dev                     # second terminal; open http://localhost:3000
```

Test cards: `4242 4242 4242 4242` (works), `4000 0000 0000 0002` (declined), `4000 0000 0000 3220` (3D Secure). Any future date, any CVC.

## 3-minute demo

1. **CPA clone** (`/cpa`): simulate downloads until the free quota (3/UTC day) blocks you, pick the month plan, pay with 4242. The plan unlocks only when the **webhook** arrives, not on redirect.
2. **FastForward** (`/`): *Start plan* ($29/mo + usage) with 4242. The webhook unlocks runs. Try 4000…0002 to show a declined card keeps runs locked.
3. **Run crash test**: 8 core scenarios + up to 4 AI-written ones, each on its own test clock. Watch time fast-forward.
4. Two planted bugs fail: **price raise not applied to existing subscribers** (under-billing) and **re-buy creates a second subscription** (double charge). Open a failing card: rules vs Stripe, day by day, with the real invoice id.
5. Flip both **Fix** switches, run again: green.
6. *Your FastForward bill*: the run's simulated customer-months are on the meter; the upcoming invoice preview and credit balance come straight from Stripe.

## How it works

| Piece | File | Job |
|---|---|---|
| Rulebook | `src/lib/rules.ts` | CPA's pricing intent + zod schema that every scenario (AI or not) must pass |
| Oracle | `src/lib/oracle.ts` | Expected charges and the comparison. Pure, deterministic, 31 unit tests |
| System under test | `src/lib/cpa-billing.ts` | CPA's Stripe billing code, with the two planted bugs behind fix switches |
| Runner | `src/lib/runner.ts` | Test clock per scenario, advance one billing period at a time, read invoices, judge |
| AI | `src/lib/scenarios.ts` | OpenAI writes extra journeys (schema-checked) and explains failures. Never decides pass/fail |
| Our billing | `src/lib/ff-billing.ts` | Checkout, meter events (idempotent ids), credit grants, budget guard, webhook effects |
| Webhook | `src/app/api/webhooks/stripe/route.ts` | Raw-body signature check + duplicate-event guard |

**Trust rule:** the AI proposes, the math decides. If the model returns garbage, the schema drops it; if the model is down, the core pack still runs.

## Stripe products used

Test clocks · Subscriptions with trials · Coupons · Billing meters (2) · Metered price with graduated tiers · Day-interval prices (7/30/365) · Invoices + invoice items · Invoice preview · Credit grants + credit balance summary · Checkout (subscription + payment) · Webhooks.

## Honest limits

- State lives in `data/store.json` (one local process). Swap for a database before real users.
- Everything is test mode. Shared sandbox: all objects are prefixed `ff_`; the last run's test clocks are kept as evidence and deleted at the start of the next run.
- Prices in the CPA clone are test assumptions in USD, not live prices.
