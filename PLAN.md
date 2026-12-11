# FastForward — Implementation Plan

Product: crash-test a SaaS company's Stripe billing with simulated customers on test clocks. LLM writes scenarios; a deterministic oracle decides pass/fail. FastForward bills its own usage through Stripe Billing.

Stack: Next.js (App Router) + TypeScript, `stripe` node SDK (pinned), zod, Vercel AI SDK (model through AI Gateway string), local JSON store, Stripe CLI webhook forwarding. Target: local demo first, deploy as a stretch.

Global rules for every step: all Stripe object names use prefix `ff_` (shared sandbox). Secrets only in `.env.local`, never logged. Cards only. No marketplace, no escrow, no Connect payouts.

## Step 1 — Architecture and Stripe object map

Define the module layout, data types (Scenario, Finding, Run), the allowed scenario action vocabulary, and the exact Stripe objects (meter, prices, products, schedules). Write the oracle specification: inputs, rounding, proration rules. Output `docs/ARCHITECTURE.md`.

Acceptance: file lists every module and its input/output types; oracle spec has 6 worked examples with numbers; Stripe object map names every product, price and meter.
Out of scope: UI design, deployment.

## Step 2 — Scaffold app and seed the CPA target sandbox

Create the Next.js TypeScript app, env handling for `sk_test_`, `pk_test_`, `whsec_`, and a seed script that creates the test pricing of our own product Copy Paste Anything for US customers (week $1.99 with 3-day trial, month $4.99 with 7-day trial, year $29.99 with 30-day trial, one coupon, and metered extra downloads beyond 3 per UTC day) plus two deliberately planted bugs (existing subscribers not moved to a raised month price; buying an active plan again creates a second subscription instead of extending it).

Acceptance: `npm run dev` serves a page; `npm run seed` is idempotent and creates only `ff_`-prefixed objects; a Day-0 spike script proves one test clock advances a monthly subscription 3 months and logs the limits hit.
Out of scope: any UI beyond a health page.

## Step 3 — Implement the invoice oracle

Implement a pure TypeScript function that takes a price configuration plus a scenario event timeline and returns the expected invoice lines per billing period, covering trials, proration on upgrade and downgrade, seat changes, graduated usage, coupons and scheduled price changes. No network, no LLM.

Acceptance: at least 25 unit tests including the FAQ examples (90, 30, 20, 110, 50); 90 percent or more coverage on the module; same input always gives the same output.
Out of scope: calling Stripe, tax.

## Step 4 — Implement the test-clock runner and comparator

Implement the runner: for each scenario create a test clock, customer and subscription, apply the scenario actions, advance time month by month, collect finalized invoices, compare against the oracle, emit Findings with invoice id, line, expected, actual and dollar leak. Always delete clocks in a finally block.

Acceptance: running the seeded CPA config reports both planted bugs as Findings with the correct dollar difference; clocks are cleaned up even when a scenario throws; at most 3 customers per clock.
Out of scope: concurrency above 3 clocks, live mode.

## Step 5 — Implement the AI scenario generator and explainer

Implement scenario generation through the AI SDK from the price config, returning strict JSON validated by zod against the allowed action vocabulary, rejecting anything outside it. Add the explainer that turns a Finding into plain English plus a fix suggestion. Add a pre-baked fallback scenario library used when the model call fails or returns invalid output.

Acceptance: invalid model output never reaches the runner; fallback produces at least 12 scenarios offline; the explainer never changes a pass or fail verdict.
Out of scope: fine-tuning, multi-model routing.

## Step 6 — Implement FastForward's own billing, webhooks and budget guard

Implement our billing: sum meter `ff_simulated_customer_months`, graduated price, $29 platform subscription through Checkout, $100 prepaid pack through Checkout that creates a credit grant, meter events with identifier `run:scenario:month`, and the webhook handler with signature verification on the raw body and stored event ids for dedupe. Add the budget guard that refuses to start a run without active subscription or sufficient credit.

Acceptance: test card 4242 flow unlocks runs via webhook, not redirect; duplicate webhook delivery changes state once; card 4000000000000002 blocks new runs; a retried meter event does not double count.
Out of scope: tax, refunds, customer portal.

## Step 7 — Implement the dashboard UI

Implement the run dashboard: pricing config view, Run button, live time-fast-forward progress per scenario, results table, Finding detail with expected versus actual invoice side by side, our own upcoming invoice and credit balance. Use the installed design skills for a distinctive, polished look.

Acceptance: whole demo script runs from the UI without the terminal; Findings show dollar leak; empty, loading and error states exist; no secret appears in the browser bundle.
Out of scope: auth, multi-tenant accounts.

## Step 8 — End-to-end test of the demo path

Test the full demo path in a browser: seed, run, see the failing Finding, apply fix, re-run green, pay with 4242, decline with 4000000000000002, 3D Secure card 4000000000003220, duplicate webhook replay.

Acceptance: one scripted e2e run passes three times in a row on a clean seed; screenshots saved; failures list any flaky step.
Out of scope: load testing.

## Step 9 — Security review of keys, webhooks and inputs

Audit secret handling, webhook signature verification, input validation on the scenario JSON and run endpoint, logging of keys, and the read-only key story for customer sandboxes.

Acceptance: no key in repo, logs or client bundle; webhook rejects bad signatures; run endpoint validates input with zod.
Out of scope: penetration testing.

## Step 10 — Pitch kit and documentation

Write the README with setup in under 5 commands, the 3-minute demo script, the one-slide Stripe object map, the business slide (customer type, pricing, ROI example labelled illustrative), and the honest launch roadmap including India restrictions.

Acceptance: a new teammate runs the app from the README; deck outline maps to the four judging criteria; every number in the deck is labelled estimate or illustrative.
Out of scope: marketing site.

## Step 11 — Final review and demo rehearsal checklist

Review the whole codebase against the judging criteria and the demo script, remove dead code, check every FAQ trap (retries, webhook dedupe, meter async delay, shared account prefix), and produce a go or no-go checklist with a backup plan if the model or network fails.

Acceptance: checklist signed off with evidence per item; backup demo path works offline with the fallback scenarios; no open high-severity issues.
Out of scope: new features.
