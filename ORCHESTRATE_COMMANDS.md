# Plan-Orchestrate Result

**Plan**: `PLAN.md`
**Lang**: `typescript` (chosen: Next.js + TypeScript; project folder was empty so auto-detect had nothing to read)
**ECC mode**: `plugin` (agents are registered as `ecc:<name>` in this session; the `plugins/marketplaces/ecc` folder was not found, but the registered agent names decide the form)
**Steps**: 11
**Scope**: all

## Steps overview

| # | Title | Tags | Chain |
|---|---|---|---|
| 1 | Architecture and Stripe object map | design | `ecc:planner,ecc:architect` |
| 2 | Scaffold app and seed the CPA target sandbox | impl | `ecc:tdd-guide,ecc:typescript-reviewer` |
| 3 | Implement the invoice oracle | impl | `ecc:tdd-guide,ecc:typescript-reviewer` |
| 4 | Implement the test-clock runner and comparator | impl | `ecc:tdd-guide,ecc:typescript-reviewer` |
| 5 | Implement the AI scenario generator and explainer | impl | `ecc:tdd-guide,ecc:typescript-reviewer` |
| 6 | FastForward's own billing, webhooks, budget guard | impl, security | `ecc:tdd-guide,ecc:typescript-reviewer,ecc:security-reviewer` |
| 7 | Implement the dashboard UI | impl | `ecc:tdd-guide,ecc:typescript-reviewer` |
| 8 | End-to-end test of the demo path | test | `ecc:tdd-guide,ecc:e2e-runner` |
| 9 | Security review of keys, webhooks, inputs | security | `ecc:security-reviewer,ecc:typescript-reviewer` |
| 10 | Pitch kit and documentation | docs | `ecc:doc-updater` |
| 11 | Final review and demo rehearsal checklist | review | `ecc:typescript-reviewer,ecc:code-reviewer` |

Order matters: 1 → 2 → (3, 4, 5 can run in any order after 2) → 6 → 7 → 8 → 9 → 10 → 11. Steps 3, 4, 5 touch different modules, so they can be pasted in separate sessions.

---

## Step 1 — Architecture and Stripe object map

**Intent**: Lock modules, types, scenario action vocabulary, Stripe objects and the oracle spec before any code.
**Tags**: design
**Chain rationale**: planner breaks the work and risks down, architect fixes the module boundaries and the oracle contract.

```bash
/ecc:orchestrate custom "ecc:planner,ecc:architect" "[Plan: PLAN.md#step-1] Design FastForward architecture: modules, types (Scenario, Finding, Run), allowed scenario action vocabulary, Stripe object map (meter, prices, schedules) and the oracle spec; write docs/ARCHITECTURE.md; Acceptance: every module has input/output types; oracle spec has 6 worked numeric examples; every Stripe object is named with ff_ prefix; Out of scope: UI design, deployment"
```

## Step 2 — Scaffold app and seed the CPA target sandbox

**Intent**: Working Next.js app, safe env handling, idempotent seed with the planted bug, and a Day-0 test-clock spike.
**Tags**: impl
**Chain rationale**: tdd-guide drives the seed script with checks; typescript-reviewer closes the loop on types and env safety.

```bash
/ecc:orchestrate custom "ecc:tdd-guide,ecc:typescript-reviewer" "[Plan: PLAN.md#step-2] Create Next.js TypeScript app with env handling for sk_test_, pk_test_, whsec_ and an idempotent seed script for the CPA US test pricing (week 1.99 USD 3-day trial, month 4.99 USD 7-day trial, year 29.99 USD 30-day trial, coupon, metered extra downloads over 3 per UTC day) with 2 planted bugs: old subscribers kept on the old month price after a raise; re-buying an active plan makes a second subscription; Acceptance: npm run dev serves a page; seed creates only ff_ objects; spike proves a test clock advances 3 months and logs limits hit; Out of scope: UI beyond a health page"
```

## Step 3 — Implement the invoice oracle

**Intent**: Pure deterministic function that computes expected invoice lines. This is the trust mechanism.
**Tags**: impl
**Chain rationale**: tdd-guide writes tests first (25+ cases incl. FAQ numbers); typescript-reviewer checks purity and rounding.

```bash
/ecc:orchestrate custom "ecc:tdd-guide,ecc:typescript-reviewer" "[Plan: PLAN.md#step-3] Implement a pure TypeScript invoice oracle: price config plus scenario timeline in, expected invoice lines per period out; cover trials, proration on upgrade/downgrade, seat changes, graduated usage, coupons, scheduled price changes; no network, no LLM; Acceptance: 25+ unit tests incl. FAQ examples 90, 30, 20, 110, 50; 90 percent coverage; deterministic output; Out of scope: calling Stripe, tax"
```

## Step 4 — Implement the test-clock runner and comparator

**Intent**: Run scenarios on test clocks, advance month by month, compare real invoices with the oracle, emit Findings.
**Tags**: impl
**Chain rationale**: tdd-guide covers the cleanup-in-finally and the planted-bug finding; typescript-reviewer checks async and error paths.

```bash
/ecc:orchestrate custom "ecc:tdd-guide,ecc:typescript-reviewer" "[Plan: PLAN.md#step-4] Implement the test-clock runner: per scenario create clock, customer, subscription, apply actions, advance month by month, collect invoices, compare to the oracle, emit Findings (invoice id, line, expected, actual, dollar leak); delete clocks in finally; Acceptance: seeded CPA run reports both planted bugs with correct differences; clocks cleaned up on throw; max 3 customers per clock; Out of scope: concurrency above 3 clocks, live mode"
```

## Step 5 — Implement the AI scenario generator and explainer

**Intent**: LLM proposes scenarios as validated JSON and explains findings; it never decides pass or fail. Offline fallback library.
**Tags**: impl
**Chain rationale**: tdd-guide tests the zod rejection and fallback; typescript-reviewer checks schema strictness. Verify AI SDK APIs against installed package docs.

```bash
/ecc:orchestrate custom "ecc:tdd-guide,ecc:typescript-reviewer" "[Plan: PLAN.md#step-5] Implement scenario generation via the AI SDK from the price config returning strict JSON validated by zod against the allowed action vocabulary; add a finding explainer (plain English plus fix suggestion) and an offline fallback scenario library; Acceptance: invalid model output never reaches the runner; fallback gives 12+ scenarios offline; explainer never changes a verdict; Out of scope: fine-tuning, multi-model routing"
```

## Step 6 — FastForward's own billing, webhooks, budget guard

**Intent**: Meter, graduated price, Checkout subscription and prepaid pack with credit grant, idempotent meter events, verified deduped webhooks, backend budget guard.
**Tags**: impl, security
**Chain rationale**: money path, so security-reviewer closes the chain; tdd-guide covers duplicate webhooks, declined card and retried meter events.

```bash
/ecc:orchestrate custom "ecc:tdd-guide,ecc:typescript-reviewer,ecc:security-reviewer" "[Plan: PLAN.md#step-6] Implement our billing: sum meter ff_simulated_customer_months, graduated price, 29 USD platform subscription via Checkout, 100 USD prepaid pack via Checkout creating a credit grant, meter events with identifier run:scenario:month, webhook with raw-body signature check and stored event ids, budget guard before any run; Acceptance: 4242 card unlocks runs via webhook not redirect; duplicate webhook changes state once; 4000000000000002 blocks runs; retried meter event not double counted; Out of scope: tax, refunds, customer portal"
```

## Step 7 — Implement the dashboard UI

**Intent**: Full demo flow from the browser: run, live fast-forward, findings, expected vs actual, our own invoice and credits.
**Tags**: impl
**Chain rationale**: tdd-guide for states and data flow; typescript-reviewer for client/server boundary and secret leakage. Use the installed design skills (taste-skill, ui-ux-pro-max, gsap) in the main session for the visual polish.

```bash
/ecc:orchestrate custom "ecc:tdd-guide,ecc:typescript-reviewer" "[Plan: PLAN.md#step-7] Implement the run dashboard: pricing config view, Run button, live time-fast-forward progress per scenario, results table, Finding detail with expected versus actual invoice side by side, our own upcoming invoice and credit balance; Acceptance: full demo script runs from the UI; Findings show dollar leak; empty, loading, error states exist; no secret in the browser bundle; Out of scope: auth, multi-tenant accounts"
```

## Step 8 — End-to-end test of the demo path

**Intent**: Prove the whole demo path three times in a row on a clean seed, including failure and 3DS cards.
**Tags**: test
**Chain rationale**: tdd-guide shapes the scenarios; e2e-runner executes in a browser and reports flakiness. Test chains are gated by the e2e runner itself.

```bash
/ecc:orchestrate custom "ecc:tdd-guide,ecc:e2e-runner" "[Plan: PLAN.md#step-8] E2E the full demo path: seed, run, failing Finding, apply fix, re-run green, pay with 4242, decline with 4000000000000002, 3D Secure 4000000000003220, duplicate webhook replay; Acceptance: scripted run passes 3 times in a row on a clean seed; screenshots saved; any flaky step listed; Out of scope: load testing"
```

## Step 9 — Security review of keys, webhooks and inputs

**Intent**: Independent audit before the demo, since FAQ 3 makes key leaks a hard rule.
**Tags**: security
**Chain rationale**: security-reviewer first for secrets, signatures and input validation; typescript-reviewer verifies the fixes.

```bash
/ecc:orchestrate custom "ecc:security-reviewer,ecc:typescript-reviewer" "[Plan: PLAN.md#step-9] Audit secret handling, webhook signature verification, zod validation of scenario JSON and the run endpoint, key logging and the read-only key story for customer sandboxes; Acceptance: no key in repo, logs or client bundle; webhook rejects bad signatures; run endpoint validates input; Out of scope: penetration testing"
```

## Step 10 — Pitch kit and documentation

**Intent**: README, demo script, Stripe object map slide, business slide, honest launch roadmap.
**Tags**: docs
**Chain rationale**: doc-updater owns the written deliverables. Build the visual deck in the main session with the slides skill.

```bash
/ecc:orchestrate custom "ecc:doc-updater" "[Plan: PLAN.md#step-10] Write README (setup in under 5 commands), the 3-minute demo script, the one-slide Stripe object map, the business slide (customer type, pricing, ROI example labelled illustrative) and the honest launch roadmap including India restrictions; Acceptance: a new teammate runs the app from the README; deck outline maps to the 4 judging criteria; every number labelled estimate or illustrative; Out of scope: marketing site"
```

## Step 11 — Final review and demo rehearsal checklist

**Intent**: Last gate against the judging criteria, the FAQ traps and a backup plan.
**Tags**: review
**Chain rationale**: typescript-reviewer then code-reviewer give two independent passes; output is a go/no-go checklist.

```bash
/ecc:orchestrate custom "ecc:typescript-reviewer,ecc:code-reviewer" "[Plan: PLAN.md#step-11] Review the codebase against the judging criteria and demo script, remove dead code, check each FAQ trap (retries, webhook dedupe, meter async delay, ff_ prefix) and produce a go/no-go checklist with a backup plan if model or network fails; Acceptance: checklist signed with evidence per item; offline fallback demo path works; no open high-severity issue; Out of scope: new features"
```

---

## Batch execution

Paste one line at a time, in order. Each step's output feeds the next.

```bash
/ecc:orchestrate custom "ecc:planner,ecc:architect" "[Plan: PLAN.md#step-1] Design FastForward architecture: modules, types (Scenario, Finding, Run), allowed scenario action vocabulary, Stripe object map (meter, prices, schedules) and the oracle spec; write docs/ARCHITECTURE.md; Acceptance: every module has input/output types; oracle spec has 6 worked numeric examples; every Stripe object is named with ff_ prefix; Out of scope: UI design, deployment"
/ecc:orchestrate custom "ecc:tdd-guide,ecc:typescript-reviewer" "[Plan: PLAN.md#step-2] Create Next.js TypeScript app with env handling for sk_test_, pk_test_, whsec_ and an idempotent seed script for the CPA US test pricing (week 1.99 USD 3-day trial, month 4.99 USD 7-day trial, year 29.99 USD 30-day trial, coupon, metered extra downloads over 3 per UTC day) with 2 planted bugs: old subscribers kept on the old month price after a raise; re-buying an active plan makes a second subscription; Acceptance: npm run dev serves a page; seed creates only ff_ objects; spike proves a test clock advances 3 months and logs limits hit; Out of scope: UI beyond a health page"
/ecc:orchestrate custom "ecc:tdd-guide,ecc:typescript-reviewer" "[Plan: PLAN.md#step-3] Implement a pure TypeScript invoice oracle: price config plus scenario timeline in, expected invoice lines per period out; cover trials, proration on upgrade/downgrade, seat changes, graduated usage, coupons, scheduled price changes; no network, no LLM; Acceptance: 25+ unit tests incl. FAQ examples 90, 30, 20, 110, 50; 90 percent coverage; deterministic output; Out of scope: calling Stripe, tax"
/ecc:orchestrate custom "ecc:tdd-guide,ecc:typescript-reviewer" "[Plan: PLAN.md#step-4] Implement the test-clock runner: per scenario create clock, customer, subscription, apply actions, advance month by month, collect invoices, compare to the oracle, emit Findings (invoice id, line, expected, actual, dollar leak); delete clocks in finally; Acceptance: seeded CPA run reports both planted bugs with correct differences; clocks cleaned up on throw; max 3 customers per clock; Out of scope: concurrency above 3 clocks, live mode"
/ecc:orchestrate custom "ecc:tdd-guide,ecc:typescript-reviewer" "[Plan: PLAN.md#step-5] Implement scenario generation via the AI SDK from the price config returning strict JSON validated by zod against the allowed action vocabulary; add a finding explainer (plain English plus fix suggestion) and an offline fallback scenario library; Acceptance: invalid model output never reaches the runner; fallback gives 12+ scenarios offline; explainer never changes a verdict; Out of scope: fine-tuning, multi-model routing"
/ecc:orchestrate custom "ecc:tdd-guide,ecc:typescript-reviewer,ecc:security-reviewer" "[Plan: PLAN.md#step-6] Implement our billing: sum meter ff_simulated_customer_months, graduated price, 29 USD platform subscription via Checkout, 100 USD prepaid pack via Checkout creating a credit grant, meter events with identifier run:scenario:month, webhook with raw-body signature check and stored event ids, budget guard before any run; Acceptance: 4242 card unlocks runs via webhook not redirect; duplicate webhook changes state once; 4000000000000002 blocks runs; retried meter event not double counted; Out of scope: tax, refunds, customer portal"
/ecc:orchestrate custom "ecc:tdd-guide,ecc:typescript-reviewer" "[Plan: PLAN.md#step-7] Implement the run dashboard: pricing config view, Run button, live time-fast-forward progress per scenario, results table, Finding detail with expected versus actual invoice side by side, our own upcoming invoice and credit balance; Acceptance: full demo script runs from the UI; Findings show dollar leak; empty, loading, error states exist; no secret in the browser bundle; Out of scope: auth, multi-tenant accounts"
/ecc:orchestrate custom "ecc:tdd-guide,ecc:e2e-runner" "[Plan: PLAN.md#step-8] E2E the full demo path: seed, run, failing Finding, apply fix, re-run green, pay with 4242, decline with 4000000000000002, 3D Secure 4000000000003220, duplicate webhook replay; Acceptance: scripted run passes 3 times in a row on a clean seed; screenshots saved; any flaky step listed; Out of scope: load testing"
/ecc:orchestrate custom "ecc:security-reviewer,ecc:typescript-reviewer" "[Plan: PLAN.md#step-9] Audit secret handling, webhook signature verification, zod validation of scenario JSON and the run endpoint, key logging and the read-only key story for customer sandboxes; Acceptance: no key in repo, logs or client bundle; webhook rejects bad signatures; run endpoint validates input; Out of scope: penetration testing"
/ecc:orchestrate custom "ecc:doc-updater" "[Plan: PLAN.md#step-10] Write README (setup in under 5 commands), the 3-minute demo script, the one-slide Stripe object map, the business slide (customer type, pricing, ROI example labelled illustrative) and the honest launch roadmap including India restrictions; Acceptance: a new teammate runs the app from the README; deck outline maps to the 4 judging criteria; every number labelled estimate or illustrative; Out of scope: marketing site"
/ecc:orchestrate custom "ecc:typescript-reviewer,ecc:code-reviewer" "[Plan: PLAN.md#step-11] Review the codebase against the judging criteria and demo script, remove dead code, check each FAQ trap (retries, webhook dedupe, meter async delay, ff_ prefix) and produce a go/no-go checklist with a backup plan if model or network fails; Acceptance: checklist signed with evidence per item; offline fallback demo path works; no open high-severity issue; Out of scope: new features"
```
