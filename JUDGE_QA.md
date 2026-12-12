# Pinstripe: judges ke saare sawaal aur jawaab (Hinglish)

Har jawaab ke do hisse hain:
- **Bolo:** stage pe bolne ke liye 1–2 line.
- **Detail:** agar judge aur khode, tab yeh batao.

Ek baat yaad rakho: stage pe **"oracle" shabd mat bolo**. Uski jagah **"Billing Truth Engine"** bolo. Andar se yeh ek *reference model* hai jo *differential testing* karta hai (section B dekho).

---

## A. Basic: problem, solution, alag kya hai

### 1. Problem kya hai? (chhote bacche ko samjhao)
**Bolo:** "Socho tumhari gullak me har mahine ₹100 aane chahiye. Kisi ne galti se ₹90 daale, ya kabhi do baar ₹100 nikaal liye. Tumhe 2 mahine baad pata chalega. SaaS companies ki billing me bhi yahi hota hai."

**Detail:** Billing bugs der se dikhte hain, kyunki renewal 30, 60 ya 365 din baad hota hai. Do example:
- **Price raise bug:** price badhaya, par purane customers abhi bhi purana price de rahe hain. Isse **under-billing** hoti hai.
- **Re-buy bug:** customer ne plan dobara kharida, to doosri subscription ban gayi. Isse **double charge** hota hai.

Industry estimates kehte hain companies 3–7% revenue aise leakage me kho deti hain. Yeh ek estimate hai, hamara measured number nahi.

### 2. Solution kya hai?
**Bolo:** "Pinstripe nakli customers banata hai, unki ghadi tez chalata hai (70 din, 2 minute me), aur har invoice ko gantit se check karta hai: jitna katna chahiye tha, utna hi kata ya nahi."

**Detail:**
1. Har scenario ke liye ek alag **Stripe test clock** banti hai.
2. Usme ek simulated customer aur subscription bante hain.
3. Clock aage badhti hai. Ek baar me ek billing period, kyunki Stripe ek advance me ~2 interval hi allow karta hai.
4. Stripe jo asli invoices banata hai, unhe Billing Truth Engine ke "expected" charges se match kiya jaata hai.
5. Mismatch mile to card red hota hai, aur saath me asli Stripe invoice ID milta hai.

### 3. Doosron se alag kya hai? ⭐
**Bolo:** "Stripe test clocks aur Chargebee Time Machine sirf ghadi chalaate hain. Sahi hua ya galat, yeh insaan ko khud dekhna padta hai. Pinstripe faisla deta hai: pass/fail, kitne paise, kaunsa invoice. **Ghadi faisla nahi karti, gantit karta hai.**"

**Detail (4 cheezein jo kisi aur ke paas saath me nahi hain):**
1. **Automatic verdict.** Expected vs charged, cents tak.
2. **Tester check.** Hum jaan-boojh ke bugs daalte hain aur dikhate hain ki Pinstripe unhe pakadta hai: 2/2 caught, 0 false alarms.
3. **AI scenarios.** AI naye customer journeys sochta hai, par verdict AI nahi deta.
4. **CI gate aur proof receipt.** `npm run crash` billing toote to exit code 1 deta hai, aur ek JSON receipt banata hai jisme saare saboot hote hain.

### 4. Competitors kaun hain?
| Tool | Kya karta hai | Kya nahi karta |
|---|---|---|
| Stripe test clocks | Time aage badhata hai | Sahi/galat nahi batata |
| Chargebee Time Machine | Same, Chargebee ke andar | Same |
| Orb / Metronome | Usage pricing aur forecast | Bug pakadna unka kaam nahi |
| Manual QA / unit tests | Developer khud likhta hai | Asli Stripe behaviour test nahi hota, mock hota hai |

**Bolo:** "Hum Stripe ke competitor nahi hain. Hum Stripe ki test clocks ke upar ek judge hain."

---

## B. Math: "oracle" ki jagah kya bolna hai ⭐

**Naam:** Billing Truth Engine.
**Technical naam:** deterministic reference model plus differential testing.

**Bacche ko samjhao:** "Ek copy me hum khud hisaab likhte hain ki kis din kitne paise katne chahiye. Phir Stripe ki asli copy se milate hain. Jahan dono alag hon, wahi bug hai."

Engine paanch math steps me kaam karta hai:

### 1. Date arithmetic: kab paisa katega
Charge kis din hoga, yeh is formula se nikalta hai:

**charge day = trial ka end + k × period**

- k = 0, 1, 2, ...
- period = week ke liye 7, month ke liye 30, year ke liye 365 din.
- Example: trial 7 din, monthly plan. Charges day 7, 37, 67 pe honge.

### 2. Step function: kitna paisa katega
Price raise ko step function ki tarah model karte hain:

**price(day) = $4.99 agar day < raise day, warna $5.99**

Jis din charge hai, us din ka price lagta hai.

### 3. Coupon: sirf ek baar
Coupon pehle charge pe hi lagta hai:

**first charge = price × (1 − discount)**

Uske baad poora price lagta hai.

### 4. Tiered sum: usage waale plans ke liye
Graduated tiers me har unit apne tier ke rate pe lagti hai, aur sab jod diya jaata hai. Har 30 din ki window ka total alag nikalta hai.

### 5. Matching: expected vs charged
Expected aur actual charges ko is order me jodte hain (greedy matching):

1. Same amount aur ±1 din ke andar mila → **match**.
2. Same din, par amount alag → **wrong amount**. Delta cents me nikalta hai.
3. Expected tha, par charge hi nahi hua → **missing**.
4. Charge hua, par expected nahi tha → **unexpected**, jaise double charge.

±1 din ki chhoot isliye hai kyunki timezone aur clock ki boundary ke wajah se Stripe ek din aage-peeche invoice bana sakta hai.

**Ek line me:** "Do alag tareeke se hisaab, phir dono ka difference. Isko computer science me **differential testing** kehte hain."

### Tester check ka math (mutation testing)
- Do known bugs plant hain.
- Score = pakde gaye bugs ÷ planted bugs. Abhi **2/2** hai.
- False alarm = woh red result jo kisi planted bug se nahi juda. Abhi **0** hain.

Isko **mutation testing** kehte hain: tester ko test karna.

### "Per year" number kaise aata hai
**yearly loss = (delta × 365 ÷ scenario ke din) × 20,000 subscribers**

**Hamesha bolo "illustrative".** 20,000 ek maan ke liya gaya number hai, asli customer count nahi.

---

## C. AI ke sawaal

### AI galat bole to?
**Bolo:** "AI sirf scenario likhta hai. Pass ya fail kabhi decide nahi karta. **AI proposes, math decides.**"

**Detail:**
- AI (OpenAI gpt-4.1-mini) ka output pehle ek **Zod schema** se guzarta hai. Galat format, galat action ya galat din ho to woh scenario reject ho jaata hai.
- Ek run me max 4 AI scenarios chalte hain.
- AI failure ki simple English explanation bhi likhta hai, par verdict sirf Truth Engine deta hai.

### AI ki kya zaroorat hai?
**Bolo:** "Insaan wahi test likhta hai jo usne socha hai. AI woh customer journey sochta hai jo humne nahi socha. Ek AI scenario ne re-buy bug ka naya rasta bhi pakda tha."

### AI hallucinate kare to?
Usse sirf ek extra test banta hai, galat verdict nahi. Schema galat input rok deta hai, aur math same rehta hai.

---

## D. Stripe ke sawaal

### Kaun-kaun se Stripe products use kiye?
Kul 9 Stripe pieces use hue hain:

- **Test Clocks:** time machine.
- **Subscriptions with trials:** CPA ke plans.
- **Coupons:** pehle charge ka discount.
- **Checkout:** payment page.
- **Webhooks:** signature check aur event ID se dedupe.
- **Billing Meters with graduated tiers:** Pinstripe ka apna usage bill.
- **Credit Grants:** $100 prepaid pack.
- **Invoice preview:** upcoming invoice.
- **Sandbox:** sab test mode me, kuch live nahi.

### Webhook kyun? Browser redirect kaafi nahi?
**Bolo:** "Browser pe bharosa nahi karte. Koi bhi URL me `?paid=1` likh sakta hai. Plan sirf Stripe ke **signed** webhook se khulta hai."

Ek event do baar aaye to event ID se dedupe hota hai, isliye double unlock nahi hota.

### Upcoming invoice $29 hai, par lines jod ke $96 kyun?
**Bolo:** "Usage ka paisa pehle $100 credit grant se katta hai. Isliye bas $29 platform fee due hai."

Credit grant sirf metered usage pe lagta hai, platform fee pe nahi.

### Test clock itna time kyun leti hai?
Stripe ek advance me ~2 billing intervals hi jaane deta hai, aur har advance ke baad Stripe ko invoices banane me kuch second lagte hain. Isliye 4 scenarios parallel chalte hain (pool of 4), aur poora run ~2 minute me ho jaata hai.

### Pay-as-you-go scenario kyun nahi chala?
Metered clocks Stripe me ~8 minute leti hain, isliye demo me band hain. `FF_INCLUDE_PAYG=1` se wapas chalu ho jaate hain. Code aur test dono maujood hain.

### Kya live data ya asli customers use hote hain?
**Nahi.** Sirf sandbox aur test key. Asli Copy Paste Anything ko kabhi touch nahi kiya. Hum ek test-mode clone use karte hain.

---

## E. Business ke sawaal

### Pinstripe paise kaise kamaata hai?
- **$29/month** platform fee (Stripe Subscription).
- Usage: har simulated customer-month ka charge (Stripe Billing Meter). Graduated tiers hain: 50¢, phir 30¢, phir 20¢.
- **$100 prepaid pack** (Credit Grant).
- Budget guard: ek mahine me 300 customer-months ka cap. Run shuru hone se pehle check hota hai, taaki bill achanak na badhe.

**Bolo:** "Hum khud apne product me wahi Stripe Billing use karte hain jo hum test karte hain. Hum apna khud ka customer zero hain."

### Pehla customer kaun?
Meri apni company, Copy Paste Anything, US market.

### Target market?
Har SaaS jo Stripe Billing pe hai aur price ya plan badalti hai. Khaas kar woh teams jinke paas dedicated billing QA nahi hai.

### Ek run me kitna kharcha?
Ek run me ~20 customer-months lagte hain. Usse kaafi kam paisa lagta hai jitna ek billing bug ek mahine me kha jaata hai.

### Scale kaise hoga?
- CI gate har pull request pe chalega.
- Har customer apne rules ka rulebook dega.
- Scenario pack badhta jaayega.

---

## F. Trust aur proof ke sawaal

### Kaise maanein ki red card asli bug hai?
**Bolo:** "Har red result ke saath asli Stripe invoice ID hai. Click karo, Stripe Dashboard me khulega. Aur proof receipt JSON me test clock ID, customer ID, expected aur charged sab likha hai."

### Tester ka hi bug ho to? (false positive)
Isiliye **Tester check** hai. Har red result ko planted bug se joda jaata hai. Jo red result kisi planted bug se nahi juda, woh "false alarm" list me alag dikhta hai. Abhi 0 hain.

### Fix asli hai ya bas switch?
**"View the patch"** kholo. Woh asli code diff hai: laal = purana, hara = naya.
- Price raise fix: purane subscribers ko naye price pe migrate karta hai.
- Re-buy fix: doosri subscription ki jagah ek period charge karta hai aur renewal aage khiska deta hai.

### Koi asli bug mila? ⭐ (best story)
**Bolo:** "Haan! Hamara Stripe account India ka hai. US customers ke renewals chupchap fail ho rahe the, kyunki India ke export rules me customer ka naam aur address chahiye. Pinstripe ke crash test ne yeh pakda. Bina iske 30 din baad pata chalta."

### Tests hain?
- vitest: 34/34 tests pass.
- TypeScript strict, eslint clean.
- `npm run crash`: fixes off pe exit 1, fixes on pe exit 0.

---

## G. Mushkil sawaal

### "Stripe khud yeh bana de to?"
**Bolo:** "Badhiya, phir hum unke upar ek layer hain. Stripe time machine deta hai. Hum rules, verdict, tester check aur CI gate dete hain. Har company ke rules alag hote hain, aur woh rules hum model karte hain."

### "Sirf 2 bugs? Bahut kam hain."
Yeh 2 bugs isliye chune kyunki yeh sabse common aur mehenge hain. Scenario engine generic hai: koi bhi action (raise, cancel, rebuy, coupon, usage) jod sakte ho, aur AI naye combos banata hai.

### "Rulebook galat ho to?"
Rulebook sirf woh likhta hai jo company chahti hai: "price raise pe sab migrate honge." Agar company ka intent hi galat hai, to woh product decision hai, billing bug nahi. Hum check karte hain ki **code** intent ke hisaab se chal raha hai ya nahi.

### "$5.4M per year? Itna?"
**Bolo:** "Yeh **illustrative** hai. Agar 20,000 subscribers yahi raste se guzre to. Asli number customer ke data pe depend karta hai."

**Is number ko kabhi asli loss mat bolna.**

### "Hackathon me kya banaya, kya pehle se tha?"
Sab isi hackathon me bana:
- Truth Engine
- Scenarios
- Tester check
- CI gate
- Receipt
- Dashboard
- CPA clone

Stripe SDK aur Next.js libraries hain.

---

## H. Agar kuch toote (demo ke dauraan)

| Kya hua | Kya karo | Kya bolo |
|---|---|---|
| Run atak gaya | Page refresh karo. Pichhla result aur receipt bache rehte hain. | |
| Webhook nahi aaya | "Already paid? Sync with Stripe" dabao. | "Webhook miss ho jaaye to bhi hum Stripe se double-check karte hain." |
| Internet gaya | Backup recording chalao. | |
| Checkout country | Dropdown se **United States** chuno. Name field me type mat karo. | |
