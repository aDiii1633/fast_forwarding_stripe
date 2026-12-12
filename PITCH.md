# Pinstripe — pitch script (English)

**Tagline:** *Hours of billing headaches, fixed in minutes.*

---

## Part 1: what everything is (read this first)

### The problem
Billing teams spend hours chasing billing mistakes by hand. They pull Stripe exports into spreadsheets, open invoices one by one, and reply to angry customers.

Most of these mistakes are silent. Nobody notices until a renewal 30 or 365 days later. Two examples:
- **The price went up, but old customers still pay the old price.** That is lost money.
- **A customer bought the same plan again and got charged twice.** That means refunds, angry tickets and churn.

### What Pinstripe does today (Version 1, built and working)
1. **Fake customers, real Stripe.**
   - We create pretend customers inside Stripe's test mode.
   - Each one gets a Stripe *test clock*, a time machine. 70 days of billing happen in about 2 minutes.
2. **A rulebook decides what is correct.**
   - A math engine, the **Billing Truth Engine**, writes down what every customer *should* pay and on which day.
   - It then compares that with what Stripe *actually* charged.
   - It is plain math, not AI, so it gives the same answer every time.
3. **AI thinks of tricky customers.**
   - AI invents unusual customer journeys that a human might not test.
   - AI never decides pass or fail. **AI proposes, math decides.**
4. **Proof for every red flag.**
   - Every mismatch links to the real Stripe invoice.
   - One click downloads a proof receipt.
5. **We test our own tester.**
   - We plant 2 known bugs on purpose. Pinstripe catches both (2/2), with 0 false alarms.
6. **Safety gate for developers.**
   - `npm run crash` blocks a code release if billing is broken.
7. **Pinstripe bills its own customers with Stripe.**
   - $29/month plus usage on a Stripe meter.
   - A $100 prepaid credit pack.
   - A budget cap, checked before any test starts.

### What Pinstripe does next (Version 2, the vision, not built yet)
**"Connect a year of your real billing. We show you every problem that already happened, and we stop it from happening again."**

1. **Connect.**
   - The company connects its Stripe account with a **read-only** key. We can look, never change.
   - They pick any time window: last month, last year, or a custom range.
2. **Replay.**
   - The Truth Engine replays every subscription, invoice and payment in that window against the company's own pricing rules.
3. **Find.** Every problem gets a clear list:
   - customers still on an old price after a price change
   - duplicate subscriptions and double charges
   - failed payments that were never retried or followed up
   - coupons applied too many times
   - renewals charged on the wrong day
   - payments that failed silently for one country or one region (this is exactly the bug we found in our own account)
4. **Show the money.**
   - "You lost $X in this window, and here is each invoice."
   - Every number points to a real invoice, not an estimate.
5. **Fix with one click.**
   - For each problem, Pinstripe prepares a fix workflow: migrate the price, merge duplicate subscriptions, refund the double charge, or retry the payment.
   - **A human approves every fix before it runs.** Nothing touches money without a yes.
6. **Never again.**
   - Each problem found becomes a new automatic test.
   - That test runs before every future code change, so the same mistake cannot come back.

**Honest framing for judges:** Version 1 is live in the demo. Version 2 reuses the same Truth Engine, so the hard part already exists. What is new in V2 is reading past data instead of simulated data, plus the approved fix actions.

### Why we stand out (everyone else built a simulator)
| Others | Pinstripe |
|---|---|
| Run a time machine and leave a human to check the result | Gives a verdict: pass or fail, how much money, which invoice |
| Only look forward | V2 also looks **backward** at a year of real billing and finds money already lost |
| Trust their own tester | **Test the tester:** planted bugs, 2/2 caught, 0 false alarms |
| Show a report | Prepare the **fix**, with human approval, and add a test so it never returns |
| AI decides | AI only proposes. The verdict comes from math and is the same every time |

### Name
**Pinstripe**: the thin stripes on a banker's suit. It suggests money, trust and Stripe, without using Stripe's trademark.

---

## Part 2: the stage script (about 5 minutes)

### 0:00 — Cold open (15 sec)
*(Silence. Point at the screen. One big number.)*

> "Last month, one of my customers paid me **zero dollars** for a renewal, and Stripe never told me. I found out because of what we built this weekend."

### 0:15 — The problem (40 sec)
> "Every subscription company has billing mistakes they can't see.
> You raise a price, and half your old customers never move to it.
> A customer buys again, and you charge them twice.
> These bugs hide for 30 days, sometimes a whole year.
> Finance teams lose **hours every week** in spreadsheets trying to find them.
> We think that should take **minutes**."

### 0:55 — Meet Pinstripe (20 sec)
> "This is Pinstripe. **Hours of billing headaches, fixed in minutes.**
> It does three things: it **finds** billing mistakes, **proves** them with real Stripe invoices, and helps you **fix** them."

### 1:15 — Live demo (2 min)
1. **Open the CPA clone.** Hit the free limit, buy the Week plan with the test card. The plan unlocks from a signed Stripe webhook.
   > "This is my real product, running on Stripe."
2. **Back on the dashboard.** Leave both fixes OFF and press **Run crash test**.
   > "Every customer gets their own Stripe time machine. We're living through 70 days right now."
3. **Results arrive.**
   - Point at the red cards and the chart: the expected line next to the charged line, with the gap in red.
     > "The rules say $5.99. Stripe charged $4.99. Here's the actual invoice."
   - Click the invoice link.
4. **Tester check: 2/2.**
   > "Who tests the tester? We planted two bugs on purpose. Pinstripe caught both, with zero false alarms."
5. **Fix both, run again: all green.**
   > "That's the real code change, not a magic switch."

### 3:15 — The twist: Version 2 (50 sec) ⭐
> "But here's what nobody else in this room is doing.
> Everyone built a simulator. A simulator only looks **forward**.
> Your money was already lost **last year**.
> Pinstripe Version 2 connects to a year of your real Stripe billing, read-only, and replays it through the same Truth Engine.
> It finds every price that never moved, every double charge, every payment that failed silently.
> It shows you the exact dollars lost, prepares the fix, and waits for your approval.
> Then it turns each mistake into a test, so it can **never happen again**."

### 4:05 — Business (25 sec)
> "Pinstripe bills its own customers on Stripe: $29 a month plus usage on a Stripe meter, prepaid credit packs, and a budget cap.
> Our first customer is my own company."

### 4:30 — Close (20 sec)
> "Billing mistakes cost hours to find and real money to ignore.
> With Pinstripe, it's minutes.
> **Pinstripe. Hours of billing headaches, fixed in minutes.**"

---

## Part 3: making it "crazy" on stage

- **Cold open with a real bug.** The India export-rule bug really happened: US renewals failed silently. Open with it. A real story beats any slide.
- **Live bet.** "Judges, pick any fix and turn it off. I bet Pinstripe catches it." Hand them the toggle.
- **Big money counter.** On the V2 slide, show a dollar counter ticking up: "money leaked while you were reading this slide". Label it **illustrative**.
- **Before/after split.**
  - Left: a messy spreadsheet and "6 hours".
  - Right: the Pinstripe dashboard and "2 minutes".
- **End on the tagline.** Say it slowly, and don't add anything after it.

## Lines that must stay honest
- The "$ per year at 20,000 subscribers" number is **illustrative**. Always say so.
- Version 2 is a **roadmap**. Say "next", never "we already do".
- "Fix with one click" always means **after a human approves**.
