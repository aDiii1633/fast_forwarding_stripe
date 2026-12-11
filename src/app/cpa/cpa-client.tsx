"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type CpaState = { plan: "free" | "week" | "month" | "year"; downloadsToday: number; day: string };

const PLANS = [
  { id: "week", name: "1 week", price: "$1.99", note: "3 days free, then every 7 days", blurb: "Unlimited for a busy week." },
  { id: "month", name: "1 month", price: "$4.99", note: "7 days free, then every 30 days", blurb: "The sweet spot for regular saving.", tag: "Most popular" },
  { id: "year", name: "1 year", price: "$29.99", note: "30 days free, then every 365 days", blurb: "A full year at the lowest daily price.", tag: "Best value" },
] as const;

export default function CpaClient() {
  const [user, setUser] = useState<CpaState | null>(null);
  const [msg, setMsg] = useState<string>();
  const [waiting, setWaiting] = useState<string>();

  const load = useCallback(async () => {
    const s = await (await fetch("/api/state", { cache: "no-store" })).json();
    setUser(s.cpaUser);
    return s.cpaUser as CpaState;
  }, []);

  useEffect(() => {
    const paid = new URLSearchParams(window.location.search).get("paid");
    let alive = true;
    const synced = paid ? new Promise((r) => setTimeout(r, 2500)).then(() => fetch("/api/sync", { method: "POST" })) : Promise.resolve();
    void synced
      .then(() => fetch("/api/state", { cache: "no-store" }))
      .then((r) => r.json())
      .then((s) => {
        if (!alive) return;
        setUser(s.cpaUser);
        if (paid && s.cpaUser.plan !== paid) setWaiting(paid);
      });
    return () => {
      alive = false;
    };
  }, []);

  // After Checkout we do NOT trust the redirect: we wait until the webhook flips the plan.
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(async () => {
      const u = await load();
      if (u.plan === waiting) setWaiting(undefined);
    }, 1500);
    return () => clearInterval(t);
  }, [waiting, load]);

  const download = async () => {
    const res = await fetch("/api/cpa/download", { method: "POST" });
    const j = await res.json();
    setUser((u) => (u ? { ...u, downloadsToday: j.downloadsToday, plan: j.plan } : u));
    setMsg(res.ok ? "Saved · 1080p MP4 (simulated)" : "You've used today's 3 free downloads. Pick a plan for unlimited.");
  };

  const choose = async (plan: string) => {
    const res = await fetch("/api/cpa/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan }) });
    const j = await res.json();
    if (j.url) window.location.assign(j.url);
    else setMsg(j.error);
  };

  const free = user?.plan === "free";
  return (
    <main className="min-h-screen bg-white text-[#0f1222]" style={{ fontFamily: "var(--font-geist-sans), Inter, system-ui, sans-serif" }}>
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/cpa-logo.svg" alt="" width={34} height={34} />
          <span className="font-medium">Copy Paste Anything</span>
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">Demo clone · Stripe test mode</span>
        </div>
        <Link href="/" className="rounded-full bg-[#3A4EFB] px-4 py-2 text-sm font-medium text-white">FastForward dashboard →</Link>
      </header>

      <section className="mx-auto max-w-6xl px-6 pt-8 text-center">
        <span className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-500">US pricing · charged in USD</span>
        <h1 className="mt-5 text-5xl font-semibold tracking-tight">
          Tap Ctrl twice.<br /><span className="text-[#3A4EFB]">It&apos;s saved.</span>
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-slate-500">
          Free: 3 video or audio downloads a day (UTC). Need more? Pick a week, a month or a year. Cancel any time.
        </p>

        <div className="mx-auto mt-8 max-w-md rounded-2xl border border-slate-200 bg-[#f6f7fb] p-6">
          <div className="flex items-center justify-between text-sm">
            <span>Your plan: <b className="capitalize">{user?.plan ?? "…"}</b></span>
            <span className="text-slate-500">{free ? `${user?.downloadsToday ?? 0} of 3 free today` : `${user?.downloadsToday ?? 0} today · unlimited`}</span>
          </div>
          <button onClick={download} className="mt-4 w-full rounded-xl bg-[#3A4EFB] py-3 font-medium text-white shadow-md shadow-[#3A4EFB]/30">
            Ctrl Ctrl · simulate a download
          </button>
          <p className="mt-2 text-[11px] text-slate-400">Demo only: nothing is downloaded. It only counts against the free quota.</p>
          {msg && <p className="mt-3 text-sm text-slate-700">{msg}</p>}
          {waiting && <p className="mt-3 animate-pulse text-sm text-[#3A4EFB]">Payment received by Stripe. Waiting for the webhook to unlock your {waiting} plan…</p>}
        </div>
      </section>

      <section className="mx-auto mt-14 grid max-w-6xl gap-5 px-6 pb-20 md:grid-cols-3">
        {PLANS.map((p) => (
          <div key={p.id} className={`relative rounded-3xl border p-7 ${p.id === "month" ? "border-[#3A4EFB]" : "border-slate-200"} bg-[#f6f7fb]`}>
            {"tag" in p && <span className={`absolute -top-3 left-6 rounded-full px-3 py-1 text-xs font-medium text-white ${p.id === "month" ? "bg-[#3A4EFB]" : "bg-[#0f1222]"}`}>{p.tag}</span>}
            <div className="text-lg font-medium">{p.name}</div>
            <div className="mt-1 text-sm text-slate-500">{p.blurb}</div>
            <div className="mt-6 text-5xl font-semibold tracking-tight">{p.price}</div>
            <div className="mt-1 text-sm text-slate-500">{p.note}</div>
            <button
              onClick={() => choose(p.id)}
              disabled={user?.plan === p.id}
              className={`mt-6 w-full rounded-xl py-3 font-medium ${p.id === "month" ? "bg-[#3A4EFB] text-white" : "border border-slate-200 bg-[#eceef6]"} disabled:opacity-50`}
            >
              {user?.plan === p.id ? "Current plan" : "Choose"}
            </button>
          </div>
        ))}
        <p className="text-center text-xs text-slate-400 md:col-span-3">Secure checkout by Stripe (test mode). Use card 4242 4242 4242 4242, any future date, any CVC.</p>
      </section>
    </main>
  );
}
