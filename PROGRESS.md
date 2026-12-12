# FastForward — Ab tak ka kaam (Progress Report)

**Date:** 2026-12-12 · **Branch:** `main` · **Repo status:** clean (sab commit ho chuka hai)

## 1. Project kya hai (ek line mein)

**FastForward** ek tool hai jo kisi company ki Stripe billing ko *crash-test* karta hai. Simulated customers Stripe **test clocks** par mahinon aage tak minutes mein chalte hain. AI tricky customer journeys likhta hai, aur ek **deterministic oracle** (plain TypeScript, bina AI ke) batata hai ki har invoice *kitna hona chahiye*. Jo charge galat hota hai, wo flag ho jaata hai.

FastForward khud bhi Stripe se bill karta hai: platform fee + metered graduated price (per simulated customer-month) + prepaid credit packs.

**System under test:** hamare apne product **Copy Paste Anything (CPA)** ka clone: free 3 downloads/day, plus week/month/year plans (US pricing, test mode).

## 2. Git history (3 commits)

| Commit | Kya hua |
|---|---|
| `982e623` | FastForward ka pura base: test clocks, oracle, runner, AI scenarios, apni billing, dashboard, CPA clone |
| `115e382` | Webhook listener ke events fix kiye + server-side Stripe sync add kiya (miss hue webhooks ke liye) |
| `d84394a` | Demo customers ko US address diya, taaki India export rules se renewals fail na ho |

## 3. Kya-kya ban chuka hai

### Core engine (`src/lib/`)
- **`rules.ts`** — CPA ka pricing intent + zod schema; har scenario (AI ka ho ya na ho) isse pass hona zaroori.
- **`oracle.ts`** (+ `oracle.test.ts`) — Expected charges nikalta hai aur actual se compare karta hai. Pure aur deterministic, **31 unit tests**.
- **`cpa-billing.ts`** — CPA ka Stripe billing code, jisme **2 jaan-boojh kar daale gaye bugs** hain (fix switches ke peeche):
  1. Price raise existing subscribers par apply nahi hota (under-billing)
  2. Dobara buy karne par doosri subscription ban jaati hai (double charge)
- **`runner.ts`** — Har scenario ke liye alag test clock, ek billing period ek baar mein aage badhana, invoices padhna, judge karna.
- **`scenarios.ts`** — OpenAI extra journeys likhta hai (schema-checked) aur failures explain karta hai. **AI kabhi pass/fail decide nahi karta.**
- **`ff-billing.ts`** — FastForward ki apni billing: Checkout, idempotent meter events, credit grants, budget guard, webhook effects.
- **`stripe.ts`, `store.ts`** — Stripe client aur local JSON store (`data/store.json`).

### API routes (`src/app/api/`)
`state`, `run`, `fix`, `checkout`, `sync`, `webhooks/stripe`, `cpa/checkout`, `cpa/download`

- Webhook: raw-body signature check + duplicate-event guard.
- `sync`: webhook miss ho jaye to server Stripe se state khud sync kar leta hai.

### UI
- **`/`** — FastForward dashboard (plan lena, crash test run karna, failing cards dekhna, Fix switches, apna bill/credit balance).
- **`/cpa`** — CPA clone (downloads simulate karo, free quota khatam hone par plan kharido). Logo: `public/cpa-logo.svg`.

### Tooling aur docs
- `scripts/seed.ts` — saare `ff_` products, prices, meters, coupons banata hai (baar-baar chalane par safe).
- `README.md` (setup + demo), `HACKATHON_BRIEF.md`, `PLAN.md` (11-step plan), `ORCHESTRATE_COMMANDS.md`, `env.example`.

## 4. Stripe products jo use hue
Test clocks · Subscriptions with trials · Coupons · Billing meters (2) · Metered price (graduated tiers) · Day-interval prices (7/30/365) · Invoices + invoice items · Invoice preview · Credit grants + balance summary · Checkout (subscription + payment) · Webhooks.

## 5. Demo flow (3 minute)
1. `/cpa` par downloads simulate karo → free quota block → month plan 4242 card se → **webhook aane par hi** plan unlock.
2. `/` par *Start plan* ($29/mo + usage) 4242 se; declined card `4000 0000 0000 0002` se runs locked rehte hain.
3. **Run crash test**: 8 core + max 4 AI scenarios, har ek apni test clock par.
4. Dono planted bugs fail dikhte hain; failing card kholo → rules vs Stripe, din-ba-din, asli invoice id ke saath.
5. Dono **Fix** switches ON → dobara run → sab green.
6. *Your FastForward bill*: meter, upcoming invoice, credit balance seedha Stripe se.

**Test cards:** `4242…4242` (success), `4000 0000 0000 0002` (declined), `4000 0000 0000 3220` (3D Secure).

## 6. Pichhle session mein jo problems solve hui
- Webhook listener ke events galat the → fix (`115e382`).
- Webhook miss hone par plan unlock nahi hota tha → `/api/sync` se server-side sync.
- India export rules ki wajah se renewals fail ho rahe the → demo customers ko US address.

## 7. Plan ke hisaab se status

| Step | Kaam | Status |
|---|---|---|
| 1 | Architecture + Stripe object map | Kaafi had tak (README/brief mein) |
| 2 | Scaffold + CPA seed | Done |
| 3 | Oracle (25+ tests) | Done (31 tests) |
| 4 | Runner + comparator | Done |
| 5 | AI generator + explainer + fallback | Done |
| 6 | Apni billing, webhooks, budget guard | Done |
| 7 | Dashboard UI | Done |
| 8 | End-to-end browser test (3 baar clean run) | **Baaki / verify karna hai** |
| 9 | Security review (keys, webhook, inputs) | **Baaki** |
| 10 | Pitch kit (deck, business slide, roadmap) | **Baaki** (README ready hai) |
| 11 | Final review + rehearsal checklist | **Baaki** |

## 8. Ab aage kya karna hai
1. Pura demo path ek baar browser mein end-to-end chalana (4242, declined, 3DS, duplicate webhook replay).
2. Security pass: koi key repo/logs/client bundle mein na ho.
3. Pitch deck: 4 judging criteria se map karna, saare numbers "estimate/illustrative" label ke saath.
4. Final rehearsal.

## 9. Honest limits
- State `data/store.json` mein (single local process); real users se pehle DB lagana hoga.
- Sab kuch **test mode** mein; shared sandbox, saare objects `ff_` prefix ke saath.
- CPA clone ke prices test assumptions hain (USD), live prices nahi.
