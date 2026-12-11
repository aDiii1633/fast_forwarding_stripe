// Creates (or finds) every ff_ product, price, meter and coupon in the Stripe sandbox. Safe to run again.
// Run: npm run seed
import { ensureCatalog } from "../src/lib/stripe";

ensureCatalog()
  .then((c) => {
    console.log("Stripe catalog ready:");
    console.log(JSON.stringify(c, null, 2));
  })
  .catch((e) => {
    console.error("Seed failed:", e instanceof Error ? e.message : e);
    process.exit(1);
  });
