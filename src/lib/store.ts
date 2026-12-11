import fs from "node:fs";
import path from "node:path";
import type { RunRecord } from "./runner";

// ponytail: one JSON file, single process, fine for a local demo. Use a real DB (Neon/Upstash) before multi-user.
// On Vercel only /tmp is writable, so state there lasts only as long as the instance.
const DIR = process.env.VERCEL ? "/tmp" : path.join(process.cwd(), "data");
const FILE = path.join(DIR, "store.json");

export type Store = {
  account: {
    customerId?: string;
    subscriptionId?: string;
    status: "none" | "active" | "past_due" | "canceled";
    unitsThisMonth: number;
    monthKey: string;
    capUnits: number;
    packs: number;
  };
  processedEvents: string[];
  fixes: { priceRaise: boolean; rebuy: boolean };
  runs: RunRecord[];
  lastClockIds: string[];
  cpaUser: { plan: "free" | "week" | "month" | "year"; customerId?: string; day: string; downloadsToday: number };
};

const monthKey = () => new Date().toISOString().slice(0, 7);
export const utcDay = () => new Date().toISOString().slice(0, 10);

const fresh = (): Store => ({
  account: { status: "none", unitsThisMonth: 0, monthKey: monthKey(), capUnits: 300, packs: 0 },
  processedEvents: [],
  fixes: { priceRaise: false, rebuy: false },
  runs: [],
  lastClockIds: [],
  cpaUser: { plan: "free", day: utcDay(), downloadsToday: 0 },
});

export function readStore(): Store {
  try {
    const s = { ...fresh(), ...JSON.parse(fs.readFileSync(FILE, "utf8")) } as Store;
    if (s.account.monthKey !== monthKey()) s.account = { ...s.account, monthKey: monthKey(), unitsThisMonth: 0 };
    return s;
  } catch {
    return fresh();
  }
}

export function updateStore<T>(fn: (s: Store) => T): T {
  const s = readStore();
  const out = fn(s);
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(s, null, 2));
  return out;
}
