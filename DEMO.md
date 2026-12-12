# FastForward — Live demo script (Hinglish)

Kul time: lagbhag 5–6 minute. Run khud 2–3 minute leta hai, us dauraan baat karte raho.

## Demo se 10 minute pehle (setup)

Teen terminal kholo:

1. `stripe login` (ek baar), phir `npm run webhooks` → khula chhodo.
2. `npm run dev` → `http://localhost:3000` (agar "already running" bole to theek hai, wahi use karo).
3. Ek khaali terminal, CI demo ke liye.

Check karo:
- Dashboard pe teeno pill green: Stripe test key, Webhook secret, OpenAI.
- Bill card pe **Active** likha ho.
- Dono **Fix switch OFF** hon.
- Browser me ek tab Stripe Dashboard (sandbox → Billing → Test clocks) khula rakho.
- Backup: ek achhe run ki screen recording phone/laptop me ho.

## Step 1 — Problem (30 sec), sirf bolna hai

> "Har SaaS company ki billing me chhupe bugs hote hain. Price badhaya, par purane
> customers ko naya price laga hi nahi. Customer ne plan dobara kharida, to do baar
> paisa kat gaya. Ye bugs 30–60 din baad dikhte hain, jab customer gussa ho chuka hota hai.
> Industry estimates kehte hain companies apna 3–7% revenue aise hi kho deti hain."

## Step 2 — Customer dikhao: CPA clone (45 sec)

1. Upar **"Open CPA clone →"** dabao.
2. Bolo: "Ye mera asli product Copy Paste Anything hai, US customers ke liye, Stripe pe chalta hai."
3. **Download** 3 baar dabao → 4th pe block (free limit 3/din).
4. Plan card pe **Week** kharido → card `4242 4242 4242 4242`, koi bhi future date, koi bhi CVC.
5. Wapas aaoge → plan khud **week** ho jaayega.
   Bolo: "Ye webhook ne kiya. Browser pe bharosa nahi karte, Stripe ka signed message hi plan kholta hai."

**Feature covered:** Checkout, Subscriptions with trial, Webhooks (signature check + dedupe).

## Step 3 — Crash test, bugs ON (2.5 min)

1. Dashboard pe wapas aao. Rulebook dikhao: "Ye hai sahi billing ke niyam, code me likhe hue."
2. Dono Fix **OFF** dikhao: "Abhi code me 2 asli bugs hain."
3. **▶▶ Run crash test** dabao.
4. Jab tak chalta hai, bolo:
   - "Har scenario ko Stripe ki apni **test clock** milti hai. 70 din ka time 2 minute me."
   - "Kuch scenarios humne likhe, kuch **AI ne likhe** — ✦ AI-written tag dekho."
   - "Par pass/fail AI decide nahi karta. **AI proposes, math decides.** Oracle gantit se batata hai kitna katna chahiye tha."
   - Stripe Dashboard tab me Test clocks dikhao: asli clocks chal rahi hain.
5. Result aate hi:
   - Red cards dikhao. Ek red card dabao → table: "Rules say $5.99, Stripe charged $4.99."
   - Invoice ID link dabao → asli Stripe invoice khulta hai. "Ye fake nahi, asli Stripe invoice hai."
   - Laal box me AI ki simple English explanation padho.
   - Upar numbers: Under-billed, Over-charged, "per year at 20,000 subs (illustrative)".

## Step 4 — Tester check (30 sec) ⭐ sabse alag cheez

Neeche **Tester check: 2/2** panel dikhao.

> "Sabse important baat: tester ko kaun test karega? Humne jaan-boojh ke 2 bugs daale,
> aur FastForward ne dono pakde. Aur 0 false alarms — har red card ek asli bug se juda hai.
> Jo tester khud test nahi hua, wo sirf andaaza hai."

Bonus: agar AI scenario bhi red hai → "AI ne ek naya rasta dhoondha jo hum ne socha bhi nahi tha."

## Step 5 — Fix karo aur saabit karo (2 min)

1. Dono toggle ke neeche **"View the patch"** kholo → laal = purana code, hara = naya code.
   "Ye koi magic switch nahi, ye asli code ka fark hai."
2. Dono Fix **ON** karo, **Run crash test** dobara.
3. Is dauraan Step 6 karo (CI). Result: sab **green**, Tester check "0 bugs · all fixes on".

## Step 6 — CI gate (30 sec), teesre terminal me

```
npm run crash -- --fixes=off
```

(Ya run chal raha ho to bas pichhle output ka screenshot dikhao.)

> "Ye command developer ke har pull request pe chalegi. Billing toot gayi to exit code 1,
> aur code merge hi nahi hoga. Saath me ek proof receipt banti hai."

Dashboard pe **"Download proof receipt (JSON)"** dabao → har verdict ke saath asli Stripe
invoice ID, test clock ID. "Auditor ko ye do, sab saboot ek file me."

## Step 7 — FastForward khud paisa kaise kamaata hai (45 sec)

Bill card dikhao:
- **$29/month** platform fee (Subscription).
- Har simulated customer-month ka paisa → **Stripe Billing Meter**, graduated tiers (50¢ → 30¢ → 20¢).
- **$100 prepaid pack** → **Credit Grant** (balance yahan dikh raha hai).
- "Upcoming invoice" = Stripe ka **invoice preview**.
- Run se pehle budget guard: cap 300 customer-months. "Paisa kharch hone se pehle hi rok dete hain."

## Step 8 — Close (30 sec)

> "Pehla customer: meri apni company, Copy Paste Anything, US market.
> Price: $29/month plus usage. Target: har Stripe Billing waali SaaS jo price badalti hai ya
> plans badalti hai. Chargebee aur Stripe ke paas time machine hai — par wo sirf ghadi chalaate hain.
> **Ghadi faisla nahi karti, gantit karta hai.** FastForward — crash-test your billing before your customers do."

## Bonus story (agar judge puchhe "koi asli bug mila?")

> "Haan! Banate waqt hamara Stripe account India ka tha. US customers ke renewals chupchap fail
> ho rahe the kyunki Indian export rules me customer ka address chahiye. FastForward ke crash test
> ne hi ye pakda. Bina iske ye 30 din baad pata chalta."

## Judges ke sawaal, chhote jawaab

| Sawaal | Jawaab |
|---|---|
| AI galat bole to? | AI sirf scenario likhta hai. Zod schema galat output rok deta hai. Verdict sirf oracle deta hai. |
| Kitne Stripe products? | Test clocks, Subscriptions, Coupons, Checkout, Webhooks, Billing Meters, Credit Grants, Invoice preview. |
| Pay-as-you-go kyun nahi chala? | Metered clocks Stripe me ~8 min leti hain, demo ke liye off. `FF_INCLUDE_PAYG=1` se on. |
| Live data use karte ho? | Nahi. Sirf sandbox. Asli customer kabhi touch nahi hota. |
| Competitors? | Stripe test clocks, Chargebee Time Machine: time chalaate hain, sahi/galat nahi batate. Orb: pricing forecast, bug nahi. |

## Agar kuch toote

- Run atak gaya → page refresh. Pichhla run ka result aur receipt bache rehte hain.
- Webhook nahi aaya → "Already paid? Sync with Stripe" link dabao.
- Internet gaya → backup recording chalao.
