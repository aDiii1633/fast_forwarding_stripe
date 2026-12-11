# MAKE IT COUNT — Head Researcher Brief (Hinglish)

> Source: 4 PDFs (Problems to Build, Stripe FAQs, Short Guide, Webinar 30 Nov 2026).
> Jo cheez PDF me nahi hai (dates, team size, judging weights) wo yahan "ASSUMPTION" ya "ORGANIZERS SE PUCHO" likha hai.

---

## 1. Hackathon ek line me

**"Ek AI product banao, jiska customer videsh me ho, aur jo usage ke hisaab se paisa charge kare — Stripe sandbox me test card se end-to-end chalna chahiye."**

3 tracks: Usage-Based · Cross-Border · Micro-Transactions. Ek hi chuno.
Paisa real nahi hai, sab test mode. Account organizers dete hain (selected hone ke baad).

## 2. Judges kya dekhte hain (PDF ke hisaab se, order important)

| # | Criteria | Matlab simple me |
|---|---|---|
| 1 | Originality | Aisa customer + problem jo tumhare city me koi aur pitch nahi kar raha |
| 2 | Depth of Stripe | **2+ Stripe products saath me** (meter + tiered price + invoice). Sirf ek checkout button = low score |
| 3 | Working demo | Test card se end-to-end charge + **webhook se product me kuch visible hona** |
| 4 | Real-world use | Named customer type videsh me + roughly kitna paisa dega |

**Sabse important line (Problems doc, page 2):**
> "What tended to win... a hard trust mechanism (rules the software cannot break) paired with a real business customer. A polished demo on its own did not."

Matlab: sundar UI se nahi jeetoge. **"Software ye rule tod hi nahi sakta"** wala mechanism + **asli business customer** = jeet.

## 3. Hard rules / traps (yahan teams marengi)

| Rule | Kya karna hai |
|---|---|
| **No domestic** | India ke customer se India me payment (UPI, kirana, college fees) = out. Customer videsh ka |
| **Cards only** | Wallets, UPI, Adaptive Pricing, stablecoin = tested setup me nahi. Organizers se pucho tabhi use karo |
| **Link, Radar rules, Shared Payment Tokens, Issuing, Treasury, agent wallets** | India account me nahi. Mat banao |
| **Marketplace / escrow / crowdfunding / paisa doosre ko pass karna** | Restricted. Sirf *apni service* ek customer ko becho |
| **Meter limit enforce nahi karta** (FAQ 31) | Spend cap **tumhara backend** check karega, kaam shuru hone se *pehle* |
| **1 cent card charge nahi hota** (FAQ 30) | Chhote actions meter karo, phir ek aggregated charge ya credits |
| **Usage Stripe ko khud nahi pata** (FAQ 12) | App measure karke meter event bhejti hai |
| **Webhook se hi access do**, redirect se nahi (FAQ 24) | Signature verify + duplicate event skip |
| **Retry double-bill** (FAQ 17) | Har meter event ka stable `identifier` |
| **Shared account** (FAQ 4) | Sab teams ka data mix ho sakta hai → har object ke naam me team prefix (`ff_`) |
| **Keys** (FAQ 3) | `sk_test_`, `whsec_` sirf server env me. Screenshot/video/repo me kabhi nahi |
| **Metronome** | Default Stripe Billing. Metronome chahiye to pehle organizers se confirm |
| **PAN/GST/bank form aaye** | Ruko, organizers se pucho |

**Already bahut dekhe gaye ideas (avoid ya bahut sharp angle chahiye):**
usage billing for AI agents, spend limits, outcome pricing, failed-payment recovery agent, freelancer invoices, guardrails for agent spending, invoice chasers, escrow, voice receptionist + payment link, HTTP 402 APIs, refund agents.

**Webinar ka "fits" example = call audit per minute, dubbing per minute** → ye log sabse pehle uthayenge → crowded.

## 4. Company ki jagah se sochte hain: Stripe ko kya chahiye?

Stripe ka goal: *India ki teams global revenue banayein, Stripe Billing/Checkout ka deep use ho.*
Sabse khush kaun hoga? Jo project dikhaye ki **Stripe Billing ke andar kaise sab sahi chalta hai** — aur wo bhi aisi cheez jo *Stripe ke customers ka real pain* hai: **billing galat hona.**

## 5. Idea shortlist (maine 60+ problems me se 6 shortlist kiye)

Score 1–5 (5 = best). "Crowd" ulta hai: 5 = kam log banayenge.

| Idea (Problems doc se) | Originality/Crowd | Stripe depth | Demo wow | AI-native | Trust mechanism | Build risk |
|---|---|---|---|---|---|---|
| **Crash tests for billing flows** | **5** | **5** (test clocks+meters+schedules+invoices) | **5** | 4 | **5** (oracle) | Med |
| Contracts that bill themselves | 3 | 5 | 5 | 5 | 4 | Med |
| Invoices customers can question | 4 | 4 | 4 | 4 | 4 | Low |
| Data labelling paid on quality | 3 | 3 | 3 | 4 | 4 | Low |
| Medical coding per chart | 3 | 3 | 3 | 5 | 4 | High (PHI/accuracy) |
| Cold-chain temperature billing | 4 | 3 | 4 | **2** (AI nahi) | 5 | Med |

### DECISION → **FastForward — "Crash-test your billing before your customers do."**

Kyun jeetega:
1. **Originality** — Track 1 me listed hai par "most seen" list me nahi. Ye *dev-tool for Stripe users* hai — Stripe ke judges apne product ka pain khud jaante hain.
2. **Depth** — Test clocks + Subscriptions/Schedules + Meters + graduated price + Credit grants + Checkout + Invoices + Webhooks. 6–8 products, sab ek coherent flow me.
3. **Trust mechanism (asli winning cheez)** — **LLM sirf scenarios likhta hai. Pass/Fail ka faisla deterministic math "oracle" karta hai.** AI hallucinate kare to bhi invoice math galat nahi bol sakta.
4. **Dogfooding wow** — Last demo step: "ab hum apna hi billing crash-test karte hain." Stripe-on-Stripe.
5. **Global** — Billing bug har country ke SaaS ka problem hai (the "problem that travels").

## 6. Product, customer, paisa

**Customer (type, koi fake real company nahi):** Seed–Series B B2B SaaS / API companies — US, UK, EU, Singapore — jo Stripe Billing par **hybrid pricing** (seats + usage + trial) chalate hain, 10–200 log, 1–3 engineers jo billing sambhalte hain.

**Problem:** Billing bugs customer ko pehle dikhte hain, team ko baad me — galat proration, trial jo convert nahi hota, renewal purane price par.

**Billable unit:** **1 simulated customer-month** (ek fake customer ko ek billing month aage chalana).

**Pricing (ASSUMPTION, demo ke liye):**
- $29/month platform fee (Subscription)
- Usage graduated: pehle 100 customer-months @ $0.50, agle 900 @ $0.30, uske baad @ $0.20
- Prepaid pack: $100 credit grant (Checkout payment → webhook → credit grant)

**Value math (illustrative, pitch me "example" bolna):**
- 40 scenarios × 6 months = 240 customer-months ≈ 100×0.50 + 140×0.30 = **$92 per full regression run**
- Ek missed price-migration bug: 1,200 subscribers × $10 under-billed = **$12,000/month = $144,000/year** leak
- Matlab $92 ka test vs $12k/month ka leak. ROI obvious.

## 7. Kaise kaam karta hai

```
[Customer ki pricing config]  (products/prices/schedules — CPA (Copy Paste Anything) US test pricing)
        │
        ▼
 LLM (Claude) → 12–40 adversarial scenarios (strict JSON, zod-validated, sirf allowed actions)
   upgrade mid-cycle · downgrade · trial→cancel · card decline then retry · 3DS ·
   coupon+proration · price change at renewal · seat reduce · usage spike
        │
        ▼
 Runner → har scenario ke liye Test Clock + Customer + Subscription → time advance (month by month)
        │                                         │
        ▼                                         ▼
 Real invoices (Stripe)                  ORACLE (pure TypeScript, no LLM)
        └──────────── compare ────────────►  expected vs actual, line by line
                                              │
                          mismatch ► Finding {invoice id, line, expected, actual, $ leak}
                                              │
                                  LLM sirf *explain + fix suggest* karta hai (verdict nahi)
        │
        ▼
 Har simulated customer-month → meter event (identifier = run:scenario:month) → FastForward ka apna invoice
 Spend/credit guard: run shuru hone se PEHLE backend check karta hai
```

**Stripe object map (judges ko ye slide dikhao):**

| Stripe cheez | FastForward me kaam |
|---|---|
| Test clocks | Customer ka future simulate karna |
| Subscriptions / Subscription Schedules | Target pricing + hamara apna plan |
| Billing meter (sum) | `simulated_customer_months` |
| Graduated tiered price | 0.50 → 0.30 → 0.20 |
| Credit grants | Prepaid $100 pack burndown |
| Checkout (subscription + payment) | Onboarding + pack khareedna |
| Invoices + preview invoice | Customer ko upcoming bill dikhana |
| Webhooks | `checkout.session.completed`, `invoice.paid`, `invoice.payment_failed` → access on/off |
| Credit notes (stretch) | Galat finding confirm hone par credit |

## 8. Demo script (3 min) — ye pehle likh lo, build iske hisaab se

1. **Hook (15s):** "Ek missed price migration = $144k/saal. Kisi ko pata tak nahi chalta."
2. **Setup (20s):** Copy Paste Anything (US plans): week/month/year + trials + coupon + extra downloads. Month price $4.99 → $5.99 hone wala hai.
3. **Run (45s):** "Run crash test" → AI 12 scenarios banata hai → clocks fast-forward hote hain (animation) → results.
4. **Finding (30s):** 11 pass, **1 FAIL**: "Renewal par purana $49 charge hua, $59 hona chahiye. Under-billed $10 × 1,200 = $12k/month." Expected vs actual invoice side-by-side.
5. **Fix → re-run (20s):** green.
6. **Trust mechanism (20s):** "AI ne scenario banaya, **math ne faisla kiya**. AI jhooth bole to bhi invoice galat pass nahi hoga."
7. **Dogfood (30s):** Hamara apna invoice: meter usage → upcoming invoice → test card 4242 → webhook → runs unlock. Phir card `4000 0000 0000 0002` → decline → run block (backend guard).
8. **Close (15s):** customer, price, roadmap.

## 9. Pitch structure (judges ke 4 criteria ke saath map)

1. Problem + $ number → Real-world use
2. Live demo → Working demo
3. "LLM proposes, math judges" → Trust mechanism + Originality
4. Stripe depth slide (object map) → Depth
5. Business: customer, ₹/$ pricing, ROI → Real-world use
6. Roadmap + honest limits → credibility

**Honest launch story (India restrictions):** Demo test-mode me. Launch ke liye: customer read-only restricted key se *apne sandbox* me chalaye; GitHub Action "har pricing change par billing regression test"; live-mode account activation ke baad hamara apna Stripe Billing global SaaS se paisa lega (marketplace/Connect ki zaroorat nahi).

## 10. Team hats (tum jo bhi ho, ye 3 topi alag rakho)

| Hat | Kaam | Kab |
|---|---|---|
| **Head Researcher** | Stripe docs verify, customer story, ROI numbers, pitch | Day-0 aur last 6h |
| **Senior Head Developer** | Oracle, runner, billing, webhooks, tests | Core build |
| **Showman / Product** | UI, demo flow, deck, video | Parallel, last 8h me full |

## 11. Risks + Day-0 spikes (pehle 2 ghante me ye kill ya confirm karo)

| Risk | Kya pata hai | Spike |
|---|---|---|
| Test clock limits | Docs ke hisaab se **3 customers per clock** (web search se; official restrictions section verify karo). Advance karne ki limit confirm nahi | 1 clock banao, 1 monthly sub, 3 mahine advance karke dekho |
| Shared account quota | FAQ 4: data mix ho sakta hai | Har run ke baad apne clocks delete; prefix `ff_`; organizers se quota pucho |
| Credit grants India account me? | Problems doc bolta hai "credits" supported | 1 grant banao |
| Meter events async | FAQ 14/15: invoice me delay | Demo me "usage summary" tab dikhao + wait animation |
| Stripe API version | Naye docs me `create_preview` hai, purana `upcoming` | `stripe` package ka version pin karo, docs se verify |
| LLM fail/slow | — | Pre-baked scenario library fallback (demo kabhi nahi tootna chahiye) |
| Hackathon ki duration | PDF me nahi | **Organizers se pucho.** Plan 24–36h ke liye hai; 12h ho to Steps 7 & 9 chhote karo |

## 12. Organizers se ye 5 sawal pucho

1. Test clocks ki per-account limit kya hai, aur shared account me hum kitne clocks bana sakte hain?
2. Credit grants + billing meters hamare assigned environment me enabled hain?
3. Demo/submission format kya hai (live, video, repo, deck)? Kitne minute?
4. Team size aur total build time?
5. Hum "customer ke sandbox me test chalana" ko live demo me *apne CPA test pricing* se dikhaye — ye theek hai?

---

## 13. UPDATE (11 Dec) - our own product: Copy Paste Anything (CPA)

What copypasteanything.in shows today (read from the site, 11 Dec 2026):
- Desktop app (Windows, Linux; Mac soon). Tap Ctrl twice and it saves the video, audio or photo you are viewing.
- Free: 3 video/audio downloads per UTC day (images unlimited). Failed or cancelled downloads do not count.
- Paid: 1 week Rs 99 (3 days free), 1 month Rs 249 (7 days free), 1 year Rs 1,499 (30 days free). Auto-renew switch. Coupon codes.
- Terms already say: charged in INR in India and USD elsewhere; buying again while a plan is active extends it; renewal price changes are announced first.
- Today it is sold in rupees through Razorpay, so the US customer is the new, cross-border part. That is the honest "launch to the US on Stripe" story.

How CPA fits FastForward:
- CPA is NOT the product we pitch. FastForward is. CPA is the real, first-hand test subject (webinar question 4: "What have you seen firsthand?").
- Its billing is full of the edge cases FastForward tests: trial to paid, 7/30/365-day renewals, daily quota reset at UTC midnight, coupon + trial, cancel at period end, re-buy while active, price change at renewal.
- Planted bugs for the demo: (1) subscribers stay on the old month price after a raise; (2) re-buying an active plan creates a second subscription (FAQ 22 warns about exactly this) instead of extending it.

RISK to decide before pitching (not a blocker for building):
- The Problems doc says to read Stripe's restricted list first. Stripe's policy bars products that infringe or "facilitate infringement" of third-party IP. A downloader for YouTube/Instagram/TikTok can be read that way. We could not find a rule naming downloaders, so it is a grey area, not a confirmed ban.
- So: in the pitch, describe CPA neutrally ("a desktop utility with a free daily quota and week/month/year plans"). Do not demo downloading copyrighted videos. The demo is about billing, not downloading. Ask the organizers if unsure.

Test-only USD prices (ASSUMPTIONS, edit freely): week 1.99, month 4.99, year 29.99, extra download 0.05 above the free 3 per UTC day (metered, billed monthly in one charge because cards have a minimum).