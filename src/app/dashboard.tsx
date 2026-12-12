"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BillingView } from "@/lib/ff-billing";
import type { RunRecord, ScenarioResult } from "@/lib/runner";
import { scoreRun } from "@/lib/score";

// The real diff each toggle switches on (src/lib/cpa-billing.ts), shown so judges see the fix, not a magic switch.
const PATCH = {
  priceRaise: `  ctx.monthRaised = true;
- if (!fixes.priceRaise) return;   // nobody migrates existing subs
+ for (const sub of subscriptions) {
+   if (sub.price === monthV1)
+     stripe.subscriptions.update(sub.id, {
+       items: [{ id: item.id, price: monthV2 }],
+       proration_behavior: "none" });
+ }`,
  rebuy: `- return startPlan(ctx, plan);    // 2nd subscription, double charge
+ invoiceItems.create({ amount: price });   // charge one period now
+ invoices.finalizeInvoice(); invoices.pay();
+ subscriptions.update(sub.id, {
+   trial_end: periodEnd + plan.days * DAY, // push next renewal back
+   proration_behavior: "none" });`,
};

type State = {
  fixes: { priceRaise: boolean; rebuy: boolean };
  account: { status: string; unitsThisMonth: number; capUnits: number; packs: number };
  runs: RunRecord[];
  rulebook: string[];
  configured: { stripe: boolean; webhook: boolean; ai: boolean };
  billing?: BillingView;
  billingError?: string;
};

const usd = (c: number) => `$${(Math.abs(c) / 100).toFixed(2)}`;
const SUBSCRIBERS = 20000; // illustrative scale for the pitch, labelled as such in the UI

async function getState(withBilling: boolean): Promise<State> {
  const res = await fetch(`/api/state${withBilling ? "?billing=1" : ""}`, { cache: "no-store" });
  return res.json();
}

async function post<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? "Request failed");
  return json;
}

export default function Dashboard() {
  const [state, setState] = useState<State | null>(null);
  const [billing, setBilling] = useState<{ view?: BillingView; error?: string }>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [banner, setBanner] = useState<string>();

  const lastDone = useRef<string | undefined>(undefined);
  const load = useCallback(async (withBilling = false) => {
    const s = await getState(withBilling);
    setState(s);
    let withBill: State | undefined = withBilling ? s : undefined;
    // A run just finished: refresh the bill so the new meter usage shows up.
    const top = s.runs[0];
    if (top?.status === "done" && lastDone.current !== top.id) {
      if (lastDone.current !== undefined && !withBill) withBill = await getState(true);
      lastDone.current = top.id;
    }
    if (withBill) setBilling({ view: withBill.billing, error: withBill.billingError });
  }, []);

  const run = state?.runs[0];
  const running = run?.status === "running";

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const note =
      q.get("paid") === "platform" ? "Payment done on Stripe. Waiting for the webhook to unlock runs…"
      : q.get("paid") === "pack" ? "Pack paid. The webhook turns it into a $100 credit grant…"
      : q.get("cancelled") ? "Checkout cancelled. Nothing was charged." : undefined;
    let alive = true;
    // Back from Checkout: give the webhook a moment, then let the server double-check with Stripe.
    const synced = q.get("paid") ? new Promise((r) => setTimeout(r, 2500)).then(() => fetch("/api/sync", { method: "POST" })) : Promise.resolve();
    void synced.then(() => getState(true)).then((s) => {
      if (!alive) return;
      setState(s);
      setBilling({ view: s.billing, error: s.billingError });
      if (note) setBanner(s.account.status === "active" && q.get("paid") === "platform" ? "Payment confirmed by Stripe. Runs unlocked." : note);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const t = setInterval(() => void load(), running ? 1500 : 5000);
    const b = setInterval(() => void load(true), 12000);
    return () => (clearInterval(t), clearInterval(b));
  }, [load, running]);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const checkout = (kind: "platform" | "pack") =>
    act(async () => {
      const { url } = await post<{ url: string }>("/api/checkout", { kind });
      window.location.assign(url);
    });

  const summary = useMemo(() => {
    if (!run) return null;
    const r = run.results;
    let under = 0;
    let over = 0;
    let yearly = 0;
    for (const x of r) {
      for (const f of x.findings) {
        if (f.deltaCents > 0) under += f.deltaCents;
        else over += -f.deltaCents;
      }
      const lost = x.findings.reduce((n, f) => n + Math.abs(f.deltaCents), 0);
      yearly += (lost * 365) / x.scenario.horizonDays;
    }
    return {
      pass: r.filter((x) => x.status === "pass").length,
      fail: r.filter((x) => x.status === "fail").length,
      errors: r.filter((x) => x.status === "error").length,
      pending: r.filter((x) => x.status === "queued" || x.status === "running").length,
      under, over, yearlyAtScale: (yearly * SUBSCRIBERS) / 100,
    };
  }, [run]);

  const detail = run?.results.find((r) => r.scenario.id === selected) ?? run?.results.find((r) => r.status === "fail");

  if (!state) return <main className="min-h-screen bg-[#070b1a] text-white grid place-items-center">Loading…</main>;
  const ready = state.configured.stripe;
  const statusLabel = { none: "Not subscribed", active: "Active", past_due: "Payment failed", canceled: "Canceled" }[state.account.status] ?? state.account.status;

  return (
    <main className="min-h-screen bg-[#070b1a] text-slate-100">
      <div className="pointer-events-none fixed inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_at_top,rgba(58,78,251,0.35),transparent_65%)]" />
      <div className="relative mx-auto max-w-7xl px-6 py-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Logo />
            <div>
              <div className="text-lg font-semibold tracking-tight">FastForward</div>
              <div className="text-xs text-slate-400">Crash-test your billing before your customers do.</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Pill ok={state.configured.stripe}>Stripe test key</Pill>
            <Pill ok={state.configured.webhook}>Webhook secret</Pill>
            <Pill ok={state.configured.ai}>OpenAI</Pill>
            <Link href="/cpa" className="rounded-full border border-white/15 px-3 py-1.5 hover:bg-white/10">Open CPA clone →</Link>
          </div>
        </header>

        {banner && <Notice onClose={() => setBanner(undefined)}>{banner}</Notice>}
        {error && <Notice tone="bad" onClose={() => setError(undefined)}>{error}</Notice>}
        {!ready && <Notice tone="bad">STRIPE_SECRET_KEY is missing. Copy env.example to .env.local, add your sandbox keys, restart.</Notice>}

        <section className="mt-8 grid gap-5 lg:grid-cols-[1.35fr_1fr]">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
            <div className="text-xs uppercase tracking-widest text-[#7f8cff]">System under test</div>
            <h1 className="mt-2 text-2xl font-semibold">Copy Paste Anything · US plans on Stripe</h1>
            <p className="mt-1 text-sm text-slate-400">
              Every scenario runs on its own Stripe test clock. AI writes tricky customer journeys; a deterministic oracle decides pass or fail.
            </p>
            <ul className="mt-4 space-y-1.5 text-sm text-slate-300">
              {state.rulebook.map((r) => (
                <li key={r} className="flex gap-2"><span className="text-[#33A4FA]">▸</span>{r}</li>
              ))}
            </ul>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {(["priceRaise", "rebuy"] as const).map((k) => (
                <div key={k} className="min-w-0">
                  <Toggle label={k === "priceRaise" ? "Fix: migrate subscribers on price raise" : "Fix: re-buy extends the plan"} on={state.fixes[k]} disabled={busy || running}
                    onChange={(v) => act(() => post("/api/fix", { [k]: v }))} />
                  <details className="mt-1.5 text-[11px]">
                    <summary className="cursor-pointer text-slate-500 hover:text-slate-300">View the patch</summary>
                    <pre className="mt-1 overflow-x-auto rounded-lg bg-black/40 p-2 font-mono leading-relaxed">
                      {PATCH[k].split("\n").map((l, i) => (
                        <div key={i} className={l.startsWith("+") ? "text-emerald-300" : l.startsWith("-") ? "text-rose-300" : "text-slate-400"}>{l}</div>
                      ))}
                    </pre>
                  </details>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-5">
            <div className="rounded-2xl border border-[#3A4EFB]/50 bg-gradient-to-br from-[#3A4EFB]/25 to-[#33A4FA]/10 p-6">
              <button
                disabled={busy || running || !ready}
                onClick={() => {
                  setSelected(undefined);
                  void act(() => post("/api/run"));
                }}
                className="w-full rounded-xl bg-white py-4 text-lg font-semibold text-[#1b2580] shadow-lg shadow-[#3A4EFB]/30 transition hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {running ? "Fast-forwarding time…" : "▶▶  Run crash test"}
              </button>
              <p className="mt-3 text-xs text-slate-300">
                Billed to you per simulated customer-month (Stripe meter, graduated tiers). Budget is checked before any clock starts.
              </p>
              {run && <p className="mt-2 text-xs text-slate-400">{run.aiNote}</p>}
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold">Your FastForward bill</div>
                <span className={`rounded-full px-2.5 py-1 text-xs ${state.account.status === "active" ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-300"}`}>{statusLabel}</span>
              </div>
              <div className="mt-3 text-xs text-slate-400">
                Usage this month: <b className="text-slate-200">{state.account.unitsThisMonth}</b> / {state.account.capUnits} customer-months (cap)
                {billing.view?.creditCents !== undefined && <> · Credit left: <b className="text-slate-200">{usd(billing.view.creditCents)}</b></>}
              </div>
              {billing.view?.upcoming && (
                <div className="mt-3 rounded-lg bg-black/30 p-3 text-xs">
                  <div className="mb-1 text-slate-400">Upcoming invoice (Stripe preview)</div>
                  {billing.view.upcoming.lines.map((l, i) => (
                    <div key={i} className="flex justify-between gap-3"><span className="truncate text-slate-300">{l.description}</span><span>{usd(l.cents)}</span></div>
                  ))}
                  <div className="mt-1 flex justify-between border-t border-white/10 pt-1 font-semibold"><span>Total</span><span>{usd(billing.view.upcoming.totalCents)}</span></div>
                </div>
              )}
              {billing.error && <div className="mt-2 text-xs text-rose-300">{billing.error}</div>}
              <div className="mt-4 flex gap-2">
                {state.account.status !== "active" && (
                  <button disabled={busy || !ready} onClick={() => checkout("platform")} className="flex-1 rounded-lg bg-[#3A4EFB] px-3 py-2 text-sm font-medium hover:bg-[#4b5dff] disabled:opacity-50">Start plan · $29/mo + usage</button>
                )}
                <button disabled={busy || !ready || state.account.status !== "active"} onClick={() => checkout("pack")} className="flex-1 rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/10 disabled:opacity-40">Buy $100 prepaid pack</button>
              </div>
              {state.account.status !== "active" && (
                <button disabled={busy || !ready} onClick={() => act(() => post("/api/sync"))} className="mt-2 text-[11px] text-[#7f8cff] underline disabled:opacity-50">
                  Already paid? Sync with Stripe
                </button>
              )}
              <p className="mt-2 text-[11px] text-slate-500">Test card 4242 4242 4242 4242 · decline 4000 0000 0000 0002 · 3DS 4000 0000 0000 3220</p>
            </div>
          </div>
        </section>

        {run && summary && (
          <section className="mt-8">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <Stat label="Passed" value={summary.pass} tone="good" />
              <Stat label="Failed" value={summary.fail} tone={summary.fail ? "bad" : "good"} />
              <Stat label="Under-billed (lost revenue)" value={usd(summary.under)} tone={summary.under ? "bad" : "good"} />
              <Stat label="Over-charged (refund risk)" value={usd(summary.over)} tone={summary.over ? "bad" : "good"} />
              <Stat label={`Per year at ${SUBSCRIBERS.toLocaleString()} subs (illustrative)`} value={`$${Math.round(summary.yearlyAtScale).toLocaleString()}`} tone={summary.yearlyAtScale ? "bad" : "good"} />
            </div>

            <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {run.results.map((r) => (
                <ScenarioCard key={r.scenario.id} r={r} active={detail?.scenario.id === r.scenario.id} onClick={() => setSelected(r.scenario.id)} />
              ))}
            </div>

            {run.status !== "running" && <TesterCheck run={run} />}
            {detail && <Detail r={detail} />}
            {run.status === "done" && (
              <p className="mt-4 text-xs text-slate-500">
                Run {run.id} · billed {run.billedUnits} customer-months to your Stripe meter · test clocks kept as evidence until the next run ·{" "}
                <a href={`/api/receipt?run=${run.id}`} className="text-[#7f8cff] underline">Download proof receipt (JSON)</a>
              </p>
            )}
            {run.error && <Notice tone="bad">{run.error}</Notice>}
          </section>
        )}
      </div>
    </main>
  );
}

function ScenarioCard({ r, active, onClick }: { r: ScenarioResult; active: boolean; onClick: () => void }) {
  const tone = { pass: "border-emerald-400/40", fail: "border-rose-400/60", error: "border-amber-400/50", running: "border-[#3A4EFB]/70", queued: "border-white/10" }[r.status];
  const badge = {
    pass: "bg-emerald-500/15 text-emerald-300", fail: "bg-rose-500/20 text-rose-300", error: "bg-amber-500/15 text-amber-300",
    running: "bg-[#3A4EFB]/25 text-[#aab4ff]", queued: "bg-white/5 text-slate-400",
  }[r.status];
  const h = r.scenario.horizonDays;
  const bad = new Set(r.findings.map((f) => f.day));
  return (
    <button onClick={onClick} className={`rounded-xl border bg-white/[0.03] p-4 text-left transition hover:bg-white/[0.06] ${tone} ${active ? "ring-2 ring-[#33A4FA]" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-sm font-medium leading-snug">{r.scenario.title}</div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] uppercase ${badge}`}>{r.status}</span>
      </div>
      <div className="mt-1 text-[11px] text-slate-500">{r.source === "ai" ? "✦ AI-written" : "Core pack"} · {h} days</div>
      <div className="relative mt-4 h-8">
        <div className="absolute inset-x-0 top-1/2 h-px bg-white/15" />
        <div className="absolute left-0 top-1/2 h-[3px] -translate-y-1/2 rounded bg-gradient-to-r from-[#3A4EFB] to-[#33A4FA] transition-all duration-700" style={{ width: `${Math.min(100, (r.day / h) * 100)}%` }} />
        {r.expected.map((c, i) => (
          <span key={`e${i}`} title={`expected ${usd(c.cents)} on day ${c.day}`} className="absolute top-0 h-2.5 w-2.5 -translate-x-1/2 rounded-full border border-slate-300" style={{ left: `${(c.day / h) * 100}%` }} />
        ))}
        {r.actual.map((a, i) => (
          <span key={`a${i}`} title={`charged ${usd(a.cents)} on day ${a.day}`} className={`absolute bottom-0 h-2.5 w-2.5 -translate-x-1/2 rounded-full ${bad.has(a.day) || r.findings.some((f) => f.invoiceId === a.invoiceId) ? "bg-rose-400" : "bg-emerald-400"}`} style={{ left: `${(a.day / h) * 100}%` }} />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-slate-500">
        <span>day 0</span>
        <span>{r.status === "running" ? `⏩ day ${r.day}` : "○ expected  ● charged"}</span>
        <span>day {h}</span>
      </div>
      {r.error && <div className="mt-2 line-clamp-2 text-[11px] text-amber-300">{r.error}</div>}
    </button>
  );
}

function Detail({ r }: { r: ScenarioResult }) {
  const days = [...new Set([...r.expected.map((c) => c.day), ...r.actual.map((a) => a.day)])].sort((a, b) => a - b);
  return (
    <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.03] p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-semibold">{r.scenario.title}</h3>
        <span className="text-xs text-slate-500">{r.scenario.why}</span>
      </div>
      {r.explanation && <p className="mt-3 rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-100">{r.explanation}</p>}
      <div className="mt-4 grid gap-5 lg:grid-cols-2">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-500">
            <tr><th className="pb-2">Day</th><th className="pb-2">Rules say (oracle)</th><th className="pb-2">Stripe charged</th></tr>
          </thead>
          <tbody>
            {days.map((d) => {
              const e = r.expected.filter((c) => Math.abs(c.day - d) <= 0);
              const a = r.actual.filter((x) => x.day === d);
              const mismatch = r.findings.some((f) => f.day === d || a.some((x) => x.invoiceId === f.invoiceId));
              return (
                <tr key={d} className={`border-t border-white/5 ${mismatch ? "text-rose-300" : ""}`}>
                  <td className="py-1.5">{d}</td>
                  <td>{e.map((c) => `${usd(c.cents)} · ${c.label}`).join(", ") || "—"}</td>
                  <td>{a.map((x) => usd(x.cents)).join(" + ") || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="space-y-2">
          <div className="text-xs uppercase tracking-widest text-slate-500">Actions in this journey</div>
          {r.scenario.actions.map((a, i) => (
            <div key={i} className="rounded-lg bg-black/30 px-3 py-2 font-mono text-xs text-slate-300">day {a.day}: {Object.entries(a).filter(([k]) => k !== "day").map(([k, v]) => `${k}=${v}`).join(" ")}</div>
          ))}
          {r.findings.map((f, i) => (
            <div key={i} className="text-xs text-slate-400">
              {f.kind.replace("_", " ")} on day {f.day}
              {f.invoiceId && (
                <> · <a className="text-[#7f8cff] underline" target="_blank" rel="noreferrer" href={`https://dashboard.stripe.com/test/invoices/${f.invoiceId}`}>{f.invoiceId}</a></>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** "We tested the tester": planted bugs vs what FastForward actually caught. */
function TesterCheck({ run }: { run: RunRecord }) {
  const s = scoreRun(run);
  const caught = s.planted.filter((p) => p.caught).length;
  const allCaught = caught === s.planted.length;
  return (
    <div className="mt-5 grid gap-4 rounded-2xl border border-[#33A4FA]/40 bg-[#33A4FA]/[0.06] p-5 md:grid-cols-[auto_1fr]">
      <div className="text-center md:border-r md:border-white/10 md:pr-6">
        <div className="text-[11px] uppercase tracking-widest text-[#7f8cff]">Tester check</div>
        {s.planted.length ? (
          <div className={`mt-1 text-4xl font-bold ${allCaught ? "text-emerald-300" : "text-rose-300"}`}>{caught}/{s.planted.length}</div>
        ) : (
          <div className="mt-1 text-4xl font-bold text-emerald-300">0 bugs</div>
        )}
        <div className="text-xs text-slate-400">{s.planted.length ? "planted bugs caught" : "all fixes on · nothing planted"}</div>
      </div>
      <div className="space-y-1.5 text-sm">
        {s.planted.map((p) => (
          <div key={p.label} className="flex flex-wrap gap-x-2">
            <span>{p.caught ? "✅" : "❌"}</span>
            <span className="text-slate-200">{p.label}</span>
            <span className="text-xs text-slate-500">{p.caught ? `caught by ${p.caughtBy.join(", ")}` : "missed"}</span>
          </div>
        ))}
        <div className="text-xs text-slate-400">
          {s.falseAlarms.length
            ? `⚠ ${s.falseAlarms.length} fail(s) not explained by a planted bug: ${s.falseAlarms.join(", ")} — a real bug or a false alarm, worth a look.`
            : "0 false alarms: every red card traces back to a real, planted bug."}
        </div>
        <div className="text-[11px] text-slate-500">We plant known bugs and check FastForward finds them. A tester you haven&apos;t tested is just a guess.</div>
      </div>
    </div>
  );
}

function Toggle({ label, on, disabled, onChange }: { label: string; on: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <button disabled={disabled} onClick={() => onChange(!on)} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-left text-sm disabled:opacity-50">
      <span>{label}</span>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-emerald-500" : "bg-white/15"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </span>
    </button>
  );
}

function Stat({ label, value, tone }: { label: string; value: string | number; tone: "good" | "bad" }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
      <div className="text-[11px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold ${tone === "bad" ? "text-rose-300" : "text-emerald-300"}`}>{value}</div>
    </div>
  );
}

function Pill({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return <span className={`rounded-full px-3 py-1.5 ${ok ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300"}`}>{ok ? "✓" : "✕"} {children}</span>;
}

function Notice({ children, tone = "info", onClose }: { children: React.ReactNode; tone?: "info" | "bad"; onClose?: () => void }) {
  return (
    <div className={`mt-5 flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${tone === "bad" ? "border-rose-400/40 bg-rose-500/10 text-rose-100" : "border-[#33A4FA]/40 bg-[#33A4FA]/10 text-sky-100"}`}>
      <span>{children}</span>
      {onClose && <button onClick={onClose} className="text-slate-400 hover:text-white">✕</button>}
    </div>
  );
}

function Logo() {
  return (
    <svg width="38" height="38" viewBox="0 0 48 48" aria-hidden>
      <defs>
        <linearGradient id="ffg" x2="1" y2="1"><stop stopColor="#3A4EFB" /><stop offset="1" stopColor="#33A4FA" /></linearGradient>
      </defs>
      <rect width="48" height="48" rx="12" fill="url(#ffg)" />
      <path d="M12 14l12 10-12 10zM25 14l12 10-12 10z" fill="#fff" />
    </svg>
  );
}
