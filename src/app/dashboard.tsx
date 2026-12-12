"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BillingView } from "@/lib/ff-billing";
import type { RunRecord, ScenarioResult } from "@/lib/runner";
import { scoreRun } from "@/lib/score";

type State = {
  fixes: { priceRaise: boolean; rebuy: boolean };
  account: { status: string; unitsThisMonth: number; capUnits: number; packs: number };
  runs: RunRecord[];
  rulebook: string[];
  configured: { stripe: boolean; webhook: boolean; ai: boolean };
  billing?: BillingView;
  billingError?: string;
};
type FixKey = keyof State["fixes"];
type Source = "all" | "core" | "ai" | "manual";
type Step = { day: number; type: "cancel" | "rebuy" | "raise_month_price" };
const STEP_LABEL: Record<Step["type"], string> = { cancel: "Customer cancels", rebuy: "Customer buys the plan again", raise_month_price: "You raise the month price to $5.99" };
type StatusFilter = "all" | "fail" | "pass";

const usd = (c: number) => `$${(Math.abs(c) / 100).toFixed(2)}`;
const SUBSCRIBERS = 20000; // illustrative scale for the pitch, labelled as such in the UI

// The real diff each toggle switches on (src/lib/cpa-billing.ts), shown so judges see the fix, not a magic switch.
const PATCH: Record<FixKey, string> = {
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
const FIX_LABEL: Record<FixKey, string> = { priceRaise: "Migrate subs on price raise", rebuy: "Re-buy extends the plan" };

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

function stats(run: RunRecord) {
  let under = 0;
  let over = 0;
  let yearly = 0;
  for (const x of run.results) {
    for (const f of x.findings) {
      if (f.deltaCents > 0) under += f.deltaCents;
      else over += -f.deltaCents;
    }
    yearly += (x.findings.reduce((n, f) => n + Math.abs(f.deltaCents), 0) * 365) / x.scenario.horizonDays;
  }
  const r = run.results;
  return {
    pass: r.filter((x) => x.status === "pass").length,
    fail: r.filter((x) => x.status === "fail").length,
    errors: r.filter((x) => x.status === "error").length,
    judged: r.filter((x) => !["queued", "running"].includes(x.status)).length,
    total: r.length,
    under, over, yearlyAtScale: (yearly * SUBSCRIBERS) / 100,
  };
}

export default function Dashboard() {
  const [state, setState] = useState<State | null>(null);
  const [billing, setBilling] = useState<{ view?: BillingView; error?: string }>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [banner, setBanner] = useState<string>();
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [source, setSource] = useState<Source>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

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

  // History for sparklines + "compared to previous run" deltas (oldest → newest, finished runs only).
  const history = useMemo(() => (state?.runs ?? []).filter((r) => r.status !== "running").slice(0, 6).reverse().map(stats), [state?.runs]);
  const now = useMemo(() => (run ? stats(run) : null), [run]);
  const prev = run?.status === "running" ? history.at(-1) : history.at(-2);

  const visible = (run?.results ?? []).filter(
    (r) => (source === "all" || r.source === source) && (statusFilter === "all" || r.status === statusFilter),
  );
  const detail = run?.results.find((r) => r.scenario.id === selected) ?? run?.results.find((r) => r.status === "fail") ?? run?.results[0];

  if (!state) return <main className="grid min-h-screen place-items-center bg-cloud text-body">Loading Pinstripe…</main>;
  const ready = state.configured.stripe;
  const statusLabel = { none: "Not subscribed", active: "Active", past_due: "Payment failed", canceled: "Canceled" }[state.account.status] ?? state.account.status;

  const startRun = (scenario?: unknown) => {
    setSelected(undefined);
    void act(() => post("/api/run", scenario ? { scenario } : undefined));
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-ink text-ink">
      {/* Stripe-style gradient blobs behind the app window */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -left-40 -top-40 h-[620px] w-[620px] rounded-full bg-blurple opacity-90 blur-[2px]" />
        <div className="absolute -right-32 top-[-120px] h-[520px] w-[760px] rotate-12 rounded-[45%] bg-gradient-to-br from-cyan via-blurple to-pink opacity-90" />
        <div className="absolute -bottom-48 right-[-80px] h-[560px] w-[560px] rounded-full bg-gradient-to-tr from-pink to-amber opacity-80" />
        <svg className="absolute inset-0 h-full w-full opacity-20" viewBox="0 0 1200 900" preserveAspectRatio="none">
          <path d="M-50 700 C 250 500, 450 950, 800 650 S 1150 300, 1300 420" stroke="white" strokeWidth="2" fill="none" />
          <path d="M900 -40 C 1000 200, 1250 260, 1180 520" stroke="white" strokeWidth="2" fill="none" />
        </svg>
      </div>

      <div className="relative mx-auto max-w-[1440px] p-3 sm:p-6 lg:p-10">
        <div className="ff-rise overflow-hidden rounded-[28px] bg-white shadow-[0_50px_100px_-20px_rgba(10,37,64,0.45)]">
          {/* Header */}
          <header className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-line px-5 py-4 sm:px-7">
            <div className="flex items-center gap-3 lg:w-[180px]">
              <Logo />
              <span className="leading-tight">
                <span className="block text-[15px] font-bold tracking-tight">Pinstripe</span>
                <span className="block text-[10px] text-muted">Hours of billing headaches, fixed in minutes</span>
              </span>
            </div>
            <h1 className="text-lg font-semibold">Billing Health Overview</h1>
            <a href={run && !running ? `/api/receipt?run=${run.id}` : undefined} aria-disabled={!run || running}
              className={`rounded-full bg-blurple px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-white transition hover:bg-blurple-dark ${!run || running ? "pointer-events-none opacity-40" : ""}`}>
              Export receipt
            </a>
            <div className="ml-auto flex items-center gap-2">
              <button onClick={() => startRun()} disabled={busy || running || !ready} aria-label="Run crash test"
                className="flex h-10 items-center gap-2 rounded-full bg-blurple px-4 text-sm font-semibold text-white shadow-lg shadow-blurple/30 transition hover:bg-blurple-dark active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50">
                <IconFF className="h-4 w-4" />
                {running ? `Checking… ${now?.judged ?? 0}/${now?.total ?? 0}` : "Run crash test"}
              </button>
              <Health ok={state.configured.stripe} label="Stripe test key" icon={<IconCard />} />
              <Health ok={state.configured.webhook} label="Webhook secret" icon={<IconBolt />} />
              <Health ok={state.configured.ai} label="OpenAI" icon={<IconSpark />} />
              <Link href="/cpa" aria-label="Open the Copy Paste Anything clone" title="Open CPA clone"
                className="grid h-9 w-9 place-items-center rounded-full bg-cyan/15 text-[#0073e6] transition hover:bg-cyan/25">
                <IconExternal />
              </Link>
              <div className="ml-2 hidden items-center gap-2 sm:flex">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-blurple to-cyan text-xs font-bold text-white">CPA</span>
                <div className="leading-tight">
                  <div className="text-xs font-semibold uppercase tracking-wide">CPA team</div>
                  <div className={`text-[11px] ${state.account.status === "active" ? "text-ok" : "text-amber"}`}>{statusLabel}</div>
                </div>
              </div>
            </div>
          </header>

          <div className="flex">
            {/* Sidebar */}
            <nav aria-label="Sections" className="hidden w-[200px] shrink-0 flex-col gap-6 border-r border-line px-6 py-7 lg:flex">
              <NavGroup icon={<IconChart />} title="Crash test" items={[["Overview", "#overview"], ["Scenarios", "#scenarios"], ["Tester check", "#tester"], ["Evidence", "#evidence"]]} />
              <NavGroup icon={<IconSpark />} title="Build" items={[["One scenario", "#builder"], ["Connect Stripe · soon", "#connect"]]} />
              <NavGroup icon={<IconWallet />} title="Billing" items={[["Your plan", "#plan"], ["Receipt", run && !running ? `/api/receipt?run=${run.id}` : "#evidence"]]} />
              <div className="mt-auto rounded-2xl bg-cloud p-3 text-[11px] text-body">
                <div className="font-semibold text-ink">AI proposes,</div>
                <div className="font-semibold text-blurple">math decides.</div>
                <p className="mt-1">AI writes scenarios. The reference model judges every invoice.</p>
              </div>
            </nav>

            {/* Filters panel */}
            <aside aria-label="Filters" className={`hidden shrink-0 border-r border-line bg-cloud/60 transition-[width] duration-300 md:block ${filtersOpen ? "w-[250px]" : "w-[56px]"}`}>
              <div className="flex items-center justify-between px-5 pt-6">
                {filtersOpen && <h2 className="text-2xl font-bold text-ink/20">Filters</h2>}
                <button onClick={() => setFiltersOpen((v) => !v)} aria-label={filtersOpen ? "Collapse filters" : "Expand filters"} aria-expanded={filtersOpen}
                  className="grid h-8 w-8 place-items-center rounded-full text-muted transition hover:bg-white hover:text-ink">
                  <IconChevron className={`h-4 w-4 transition-transform duration-300 ${filtersOpen ? "" : "rotate-180"}`} />
                </button>
              </div>
              {filtersOpen && (
                <div className="ff-fade space-y-6 px-5 pb-8 pt-4">
                  <FilterBox title="Planted bugs" hint="Switch a fix ON to remove the bug from the CPA code.">
                    {(["priceRaise", "rebuy"] as const).map((k) => (
                      <div key={k} className="min-w-0">
                        <Toggle label={FIX_LABEL[k]} on={state.fixes[k]} disabled={busy || running} onChange={(v) => act(() => post("/api/fix", { [k]: v }))} />
                        <details className="mt-1 text-[11px]">
                          <summary className="cursor-pointer text-muted transition hover:text-blurple">View the patch</summary>
                          <pre className="mt-1 overflow-x-auto rounded-lg bg-ink p-2 font-mono text-[10px] leading-relaxed">
                            {PATCH[k].split("\n").map((l, i) => (
                              <div key={i} className={l.startsWith("+") ? "text-[#5ef2b5]" : l.startsWith("-") ? "text-[#ff8fa8]" : "text-white/60"}>{l}</div>
                            ))}
                          </pre>
                        </details>
                      </div>
                    ))}
                  </FilterBox>
                  <FilterBox title="Source">
                    <Radio name="source" value={source} options={[["all", "All"], ["core", "Core pack"], ["ai", "AI-written"], ["manual", "Built by you"]]} onChange={setSource} />
                  </FilterBox>
                  <FilterBox title="Result">
                    <Radio name="status" value={statusFilter} options={[["all", "All"], ["fail", "Failed"], ["pass", "Passed"]]} onChange={setStatusFilter} />
                  </FilterBox>
                  <button onClick={() => (setSource("all"), setStatusFilter("all"))}
                    className="mx-auto block rounded-full border border-blurple/40 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-blurple transition hover:bg-blurple hover:text-white">
                    Reset filters
                  </button>
                </div>
              )}
            </aside>

            {/* Main */}
            <section id="overview" className="min-w-0 flex-1 px-4 py-6 sm:px-7">
              {banner && <Notice onClose={() => setBanner(undefined)}>{banner}</Notice>}
              {error && <Notice tone="bad" onClose={() => setError(undefined)}>{error}</Notice>}
              {!ready && <Notice tone="bad">STRIPE_SECRET_KEY is missing. Copy env.example to .env.local, add your sandbox keys, restart.</Notice>}

              {/* Mobile-only controls (sidebar + filters are hidden on small screens) */}
              <div className="mb-4 grid gap-2 md:hidden">
                {(["priceRaise", "rebuy"] as const).map((k) => (
                  <Toggle key={k} label={FIX_LABEL[k]} on={state.fixes[k]} disabled={busy || running} onChange={(v) => act(() => post("/api/fix", { [k]: v }))} />
                ))}
              </div>

              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-xs text-muted">{run ? run.aiNote : "Run the crash test to see results."}</p>
                <p className="text-xs text-muted">Compared to previous run</p>
              </div>

              {/* KPI cards */}
              <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
                <Kpi i={0} label="Scenarios passed" value={now ? `${now.pass}/${now.total}` : "–"} spark={history.map((h) => h.pass)} delta={now && prev ? now.pass - prev.pass : undefined} goodWhenUp color="#0e9f6e" />
                <Kpi i={1} label="Bugs found" value={now ? String(now.fail) : "–"} spark={history.map((h) => h.fail)} delta={now && prev ? now.fail - prev.fail : undefined} color="#df1b41" />
                <Kpi i={2} label="Under-billed (lost)" value={now ? usd(now.under) : "–"} spark={history.map((h) => h.under)} delta={now && prev ? (now.under - prev.under) / 100 : undefined} money color="#635bff" />
                <Kpi i={3} label="Over-charged (refunds)" value={now ? usd(now.over) : "–"} spark={history.map((h) => h.over)} delta={now && prev ? (now.over - prev.over) / 100 : undefined} money color="#ff5996" />
              </div>

              {/* Pill selectors */}
              <div className="mt-6 flex flex-wrap items-center gap-2">
                <span className="flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-white">
                  <svg width="22" height="6" aria-hidden><line x1="0" y1="3" x2="22" y2="3" stroke="#a5a1ff" strokeWidth="2.5" strokeDasharray="5 4" /></svg>
                  Expected (model)
                </span>
                <span className="grid h-8 w-8 place-items-center rounded-full bg-line text-[11px] font-semibold text-ink" aria-hidden>vs</span>
                <span className="flex items-center gap-2 rounded-full bg-pink px-4 py-2 text-xs font-semibold text-white">
                  <svg width="22" height="6" aria-hidden><line x1="0" y1="3" x2="22" y2="3" stroke="white" strokeWidth="2.5" /></svg>
                  Charged (Stripe)
                </span>
                <label className="ml-auto flex items-center gap-2 text-xs font-semibold text-body">
                  Scenario
                  <span className="relative">
                    <select value={detail?.scenario.id ?? ""} onChange={(e) => setSelected(e.target.value)} disabled={!run}
                      className="max-w-[260px] cursor-pointer appearance-none truncate rounded-full bg-blurple py-2 pl-4 pr-9 text-xs font-semibold text-white outline-none ring-blurple/30 transition focus:ring-4">
                      {run?.results.map((r) => (
                        <option key={r.scenario.id} value={r.scenario.id}>{r.status === "fail" ? "✕ " : r.status === "pass" ? "✓ " : ""}{r.scenario.title}</option>
                      ))}
                    </select>
                    <IconChevron className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 -rotate-90 text-white" />
                  </span>
                </label>
              </div>

              {/* Big chart */}
              <div className="mt-4 rounded-3xl border border-line p-4 sm:p-6">
                {detail ? <MoneyChart key={`${run?.id}-${detail.scenario.id}-${detail.status}`} r={detail} /> : <EmptyChart onRun={() => startRun()} disabled={busy || running || !ready} />}
                <p className="mt-2 text-center text-xs text-muted">
                  {detail ? `Cumulative money per day · ${detail.scenario.title}` : "Each scenario runs on its own Stripe test clock"}
                </p>
              </div>

              {run && now && (
                <>
                  <p className="mt-4 text-xs text-muted">
                    Per year at {SUBSCRIBERS.toLocaleString()} subscribers (illustrative, if every subscriber hit these paths):{" "}
                    <b className={now.yearlyAtScale ? "text-bad" : "text-ok"}>${Math.round(now.yearlyAtScale).toLocaleString()}</b>
                  </p>

                  {/* Scenario cards */}
                  <h2 id="scenarios" className="mt-8 text-sm font-semibold">Customer journeys <span className="font-normal text-muted">· {visible.length} shown</span></h2>
                  <div className="mt-3 grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
                    {visible.map((r, i) => (
                      <ScenarioCard key={r.scenario.id} i={i} r={r} active={detail?.scenario.id === r.scenario.id} onClick={() => setSelected(r.scenario.id)} />
                    ))}
                  </div>

                  {run.status !== "running" && <TesterCheck run={run} />}
                  {detail && <Detail r={detail} />}
                  {run.error && <Notice tone="bad">{run.error}</Notice>}
                </>
              )}

              <div className="mt-8 grid gap-4 xl:grid-cols-[1.4fr_1fr]">
                <ScenarioBuilder disabled={busy || running || !ready} onRun={startRun} />
                <ConnectStripe />
              </div>

              {/* Your Pinstripe plan */}
              <div id="plan" className="mt-8 grid gap-4 rounded-3xl bg-cloud p-5 sm:p-6 lg:grid-cols-[1fr_1.2fr]">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold">Your Pinstripe plan</h2>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${state.account.status === "active" ? "bg-ok/10 text-ok" : "bg-amber/15 text-[#a36500]"}`}>{statusLabel}</span>
                  </div>
                  <p className="mt-2 text-xs text-body">$29/month platform fee + usage per simulated customer-month (Stripe meter, graduated tiers). Budget is checked before any clock starts.</p>
                  <div className="mt-4">
                    <div className="flex justify-between text-xs"><span className="text-body">Usage this month</span><b>{state.account.unitsThisMonth} / {state.account.capUnits}</b></div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-line">
                      <div className="h-full rounded-full bg-gradient-to-r from-blurple to-cyan transition-all duration-700" style={{ width: `${Math.min(100, (state.account.unitsThisMonth / state.account.capUnits) * 100)}%` }} />
                    </div>
                    {billing.view?.creditCents !== undefined && <div className="mt-2 text-xs text-body">Prepaid credit left: <b className="text-ink">{usd(billing.view.creditCents)}</b></div>}
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {state.account.status !== "active" && (
                      <button disabled={busy || !ready} onClick={() => checkout("platform")} className="rounded-full bg-blurple px-4 py-2 text-xs font-semibold text-white transition hover:bg-blurple-dark disabled:opacity-50">Start plan · $29/mo + usage</button>
                    )}
                    <button disabled={busy || !ready || state.account.status !== "active"} onClick={() => checkout("pack")} className="rounded-full border border-blurple/40 bg-white px-4 py-2 text-xs font-semibold text-blurple transition hover:bg-blurple hover:text-white disabled:opacity-40">Buy $100 prepaid pack</button>
                    {state.account.status !== "active" && (
                      <button disabled={busy || !ready} onClick={() => act(() => post("/api/sync"))} className="text-[11px] text-blurple underline disabled:opacity-50">Already paid? Sync with Stripe</button>
                    )}
                  </div>
                  <p className="mt-2 text-[11px] text-muted">Test card 4242 4242 4242 4242 · decline 4000 0000 0000 0002</p>
                </div>
                <div className="rounded-2xl bg-white p-4 text-xs shadow-sm">
                  <div className="mb-2 text-muted">Upcoming invoice (Stripe preview)</div>
                  {billing.view?.upcoming ? (
                    <>
                      {billing.view.upcoming.lines.map((l, i) => (
                        <div key={i} className="flex justify-between gap-3 py-1"><span className="truncate text-body">{l.description}</span><span className="font-medium">{usd(l.cents)}</span></div>
                      ))}
                      <div className="mt-1 flex justify-between border-t border-line pt-2 text-sm font-semibold"><span>Total due</span><span>{usd(billing.view.upcoming.totalCents)}</span></div>
                      <p className="mt-1 text-[11px] text-muted">Usage is paid from the prepaid credit grant first.</p>
                    </>
                  ) : (
                    <div className="text-muted">{billing.error ?? "Loading from Stripe…"}</div>
                  )}
                </div>
              </div>

              {run?.status === "done" && (
                <p id="evidence" className="mt-4 text-xs text-muted">
                  Run {run.id} · billed {run.billedUnits} customer-months to your Stripe meter · test clocks kept as evidence until the next run ·{" "}
                  <a href={`/api/receipt?run=${run.id}`} className="font-semibold text-blurple underline">Download proof receipt (JSON)</a>
                </p>
              )}
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}

/* ---------- chart ---------- */

type Pt = { day: number; exp: number; act: number; bad: boolean };

function series(r: ScenarioResult): Pt[] {
  const days = [...new Set([0, r.scenario.horizonDays, ...r.expected.map((c) => c.day), ...r.actual.map((a) => a.day)])].sort((a, b) => a - b);
  const badDays = new Set(r.findings.map((f) => f.day));
  return days.map((d) => ({
    day: d,
    exp: r.expected.filter((c) => c.day <= d).reduce((n, c) => n + c.cents, 0),
    act: r.actual.filter((a) => a.day <= d).reduce((n, a) => n + a.cents, 0),
    bad: badDays.has(d) || r.findings.some((f) => r.actual.some((a) => a.day === d && a.invoiceId === f.invoiceId)),
  }));
}

/** Smooth curve through points (Catmull-Rom → cubic Bézier), clamped so it never overshoots. */
function smooth(pts: [number, number][]) {
  if (pts.length < 2) return "";
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [pts[i - 1] ?? pts[i], pts[i], pts[i + 1], pts[i + 2] ?? pts[i + 1]];
    const lo = Math.min(p1[1], p2[1]);
    const hi = Math.max(p1[1], p2[1]);
    const c1y = Math.min(hi, Math.max(lo, p1[1] + (p2[1] - p0[1]) / 6));
    const c2y = Math.min(hi, Math.max(lo, p2[1] - (p3[1] - p1[1]) / 6));
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${c1y} ${p2[0] - (p3[0] - p1[0]) / 6},${c2y} ${p2[0]},${p2[1]}`;
  }
  return d;
}

function MoneyChart({ r }: { r: ScenarioResult }) {
  const pts = series(r);
  const [hover, setHover] = useState(pts.findIndex((p) => p.bad));
  const W = 900;
  const H = 300;
  const pad = { l: 56, r: 16, t: 16, b: 34 };
  const h = r.scenario.horizonDays;
  const max = Math.max(100, ...pts.map((p) => Math.max(p.exp, p.act))) * 1.15;
  const x = (d: number) => pad.l + (d / h) * (W - pad.l - pad.r);
  const y = (c: number) => H - pad.b - (c / max) * (H - pad.t - pad.b);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const dayTicks = [0, ...[0.2, 0.4, 0.6, 0.8].map((t) => Math.round(t * h)), h];
  const hp = hover >= 0 ? pts[hover] : undefined;

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const day = ((((e.clientX - box.left) / box.width) * W - pad.l) / (W - pad.l - pad.r)) * h;
    let best = 0;
    pts.forEach((p, i) => {
      if (Math.abs(p.day - day) < Math.abs(pts[best].day - day)) best = i;
    });
    setHover(best);
  };

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full touch-none outline-none" role="img" tabIndex={0}
        aria-label={`Expected versus charged money over ${h} days for ${r.scenario.title}. Use arrow keys to move between days.`}
        onPointerMove={onMove}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") setHover((i) => Math.min(pts.length - 1, i + 1));
          if (e.key === "ArrowLeft") setHover((i) => Math.max(0, i - 1));
        }}>
        <defs>
          <linearGradient id="ffArea" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#ff5996" stopOpacity="0.22" /><stop offset="1" stopColor="#ff5996" stopOpacity="0" /></linearGradient>
          <filter id="ffShadow" x="-5%" y="-20%" width="110%" height="160%"><feDropShadow dx="0" dy="8" stdDeviation="6" floodColor="#ff5996" floodOpacity="0.25" /></filter>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#e3e8ee" />
            <text x={pad.l - 10} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#8792a2">{usd(t)}</text>
          </g>
        ))}
        {dayTicks.map((d) => (
          <text key={d} x={x(d)} y={H - 10} textAnchor="middle" fontSize="11" fontWeight="600" fill="#0a2540">DAY {d}</text>
        ))}
        {hp && <rect x={x(hp.day) - 22} y={pad.t} width="44" height={H - pad.t - pad.b + 20} rx="14" fill="#635bff" opacity="0.08" />}
        <path d={`${smooth(pts.map((p) => [x(p.day), y(p.act)]))} L${x(h)},${y(0)} L${x(0)},${y(0)} Z`} fill="url(#ffArea)" className="ff-fade" />
        <path d={smooth(pts.map((p) => [x(p.day), y(p.exp)]))} fill="none" stroke="#635bff" strokeWidth="3" strokeDasharray="8 7" strokeLinecap="round" className="ff-fade" />
        <path d={smooth(pts.map((p) => [x(p.day), y(p.act)]))} fill="none" stroke="#ff5996" strokeWidth="3.5" strokeLinecap="round" pathLength={1} filter="url(#ffShadow)" className="ff-draw" />
        {pts.filter((p) => p.bad).map((p) => (
          <circle key={p.day} cx={x(p.day)} cy={y(p.act)} r="6" fill="#df1b41" stroke="white" strokeWidth="2" />
        ))}
        {hp && (
          <>
            <circle cx={x(hp.day)} cy={y(hp.exp)} r="6" fill="#635bff" stroke="white" strokeWidth="2.5" />
            <circle cx={x(hp.day)} cy={y(hp.act)} r="6" fill="#ff5996" stroke="white" strokeWidth="2.5" />
          </>
        )}
      </svg>
      {hp && (
        <div className="pointer-events-none absolute top-2 rounded-2xl bg-white px-4 py-3 text-xs shadow-[0_15px_35px_-10px_rgba(10,37,64,0.35)] transition-[left] duration-200"
          style={{ left: `clamp(0px, calc(${(x(hp.day) / W) * 100}% + 14px), calc(100% - 190px))` }}>
          <div className="text-sm font-semibold">Total by day {hp.day}</div>
          <div className="mt-2 flex items-center justify-between gap-6"><span className="flex items-center gap-1.5"><Dot c="#635bff" />Expected</span><b>{usd(hp.exp)}</b></div>
          <div className="mt-1 flex items-center justify-between gap-6"><span className="flex items-center gap-1.5"><Dot c="#ff5996" />Charged</span><b className={hp.exp !== hp.act ? "text-bad" : ""}>{usd(hp.act)}</b></div>
          {hp.exp !== hp.act && <div className="mt-1.5 text-[11px] font-semibold text-bad">{hp.act < hp.exp ? `${usd(hp.exp - hp.act)} under-billed` : `${usd(hp.act - hp.exp)} over-charged`}</div>}
        </div>
      )}
    </div>
  );
}

function EmptyChart({ onRun, disabled }: { onRun: () => void; disabled: boolean }) {
  return (
    <div className="grid h-[260px] place-items-center text-center">
      <div>
        <p className="text-sm text-body">No run yet. Fast-forward 70 days of billing in about 2 minutes.</p>
        <button onClick={onRun} disabled={disabled} className="mt-3 rounded-full bg-blurple px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blurple-dark disabled:opacity-50">Run crash test</button>
      </div>
    </div>
  );
}

/* ---------- cards & panels ---------- */

function Kpi({ i, label, value, spark, delta, goodWhenUp, money, color }: { i: number; label: string; value: string; spark: number[]; delta?: number; goodWhenUp?: boolean; money?: boolean; color: string }) {
  const up = (delta ?? 0) > 0;
  const good = delta === undefined || delta === 0 ? undefined : up === !!goodWhenUp;
  const max = Math.max(1, ...spark);
  const line = spark.length > 1 ? smooth(spark.map((v, k) => [(k / (spark.length - 1)) * 100, 28 - (v / max) * 24])) : "";
  return (
    <div className="ff-rise rounded-3xl border border-line bg-white p-4 shadow-[0_12px_30px_-18px_rgba(10,37,64,0.35)] transition hover:-translate-y-0.5 sm:p-5" style={{ "--i": i } as React.CSSProperties}>
      <div className={`flex h-4 items-center gap-1 text-[11px] font-semibold ${good === undefined ? "text-muted" : good ? "text-ok" : "text-bad"}`}>
        {delta !== undefined && delta !== 0 && <IconArrow className={`h-3 w-3 ${up ? "" : "rotate-180"}`} />}
        {delta === undefined ? "" : delta === 0 ? "no change" : `${up ? "+" : "−"}${money ? `$${Math.abs(delta).toFixed(2)}` : Math.abs(delta)}`}
      </div>
      <div className="mt-2 text-[13px] font-medium" style={{ color }}>{label}</div>
      <div className="mt-1 text-[28px] font-bold leading-none tracking-tight sm:text-[34px]">{value}</div>
      <svg viewBox="0 0 100 30" className="mt-3 h-7 w-24" aria-hidden preserveAspectRatio="none">
        {line && <path d={line} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
      </svg>
    </div>
  );
}

function ScenarioCard({ i, r, active, onClick }: { i: number; r: ScenarioResult; active: boolean; onClick: () => void }) {
  const tone = { pass: "border-ok/30", fail: "border-bad/40", error: "border-amber/50", running: "border-blurple/50", queued: "border-line" }[r.status];
  const badge = {
    pass: "bg-ok/10 text-ok", fail: "bg-bad/10 text-bad", error: "bg-amber/15 text-[#a36500]",
    running: "bg-blurple/10 text-blurple", queued: "bg-cloud text-muted",
  }[r.status];
  const h = r.scenario.horizonDays;
  return (
    <button onClick={onClick} style={{ "--i": i } as React.CSSProperties}
      className={`ff-rise rounded-2xl border bg-white p-4 text-left transition hover:-translate-y-0.5 hover:shadow-[0_12px_30px_-18px_rgba(10,37,64,0.4)] ${tone} ${active ? "ring-2 ring-blurple" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-sm font-semibold leading-snug">{r.scenario.title}</div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${badge}`}>{r.status === "running" ? `day ${r.day}` : r.status}</span>
      </div>
      <div className="mt-1 flex items-center gap-1 text-[11px] text-muted">{r.source === "ai" ? <><IconSpark className="h-3 w-3 text-blurple" /> AI-written</> : r.source === "manual" ? "Built by you" : "Core pack"} · {h} days</div>
      <div className="relative mt-4 h-7">
        <div className="absolute inset-x-0 top-1/2 h-px bg-line" />
        <div className="absolute left-0 top-1/2 h-[3px] -translate-y-1/2 rounded bg-gradient-to-r from-blurple to-cyan transition-all duration-700" style={{ width: `${Math.min(100, (r.day / h) * 100)}%` }} />
        {r.expected.map((c, k) => (
          <span key={`e${k}`} title={`expected ${usd(c.cents)} on day ${c.day}`} className="absolute top-0 h-2.5 w-2.5 -translate-x-1/2 rounded-full border-2 border-blurple bg-white" style={{ left: `${(c.day / h) * 100}%` }} />
        ))}
        {r.actual.map((a, k) => (
          <span key={`a${k}`} title={`charged ${usd(a.cents)} on day ${a.day}`} className={`absolute bottom-0 h-2.5 w-2.5 -translate-x-1/2 rounded-full ${r.findings.some((f) => f.day === a.day || f.invoiceId === a.invoiceId) ? "bg-bad" : "bg-ok"}`} style={{ left: `${(a.day / h) * 100}%` }} />
        ))}
      </div>
      {r.error && <div className="mt-2 line-clamp-2 text-[11px] text-[#a36500]">{r.error}</div>}
    </button>
  );
}

/** "We tested the tester": planted bugs vs what Pinstripe actually caught. */
function TesterCheck({ run }: { run: RunRecord }) {
  const s = scoreRun(run);
  const caught = s.planted.filter((p) => p.caught).length;
  const allCaught = caught === s.planted.length;
  return (
    <div id="tester" className="ff-rise mt-6 grid gap-4 rounded-3xl bg-ink p-5 text-white sm:p-6 md:grid-cols-[auto_1fr]">
      <div className="text-center md:border-r md:border-white/10 md:pr-8">
        <div className="text-[11px] font-semibold uppercase tracking-widest text-cyan">Tester check</div>
        <div className={`mt-1 text-5xl font-bold ${s.planted.length && !allCaught ? "text-pink" : "text-white"}`}>{s.planted.length ? `${caught}/${s.planted.length}` : "0 bugs"}</div>
        <div className="text-xs text-white/60">{s.planted.length ? "planted bugs caught" : "all fixes on · nothing planted"}</div>
      </div>
      <div className="space-y-2 text-sm">
        {s.planted.map((p) => (
          <div key={p.label} className="flex flex-wrap items-center gap-x-2">
            {p.caught ? <IconCheck className="h-4 w-4 text-[#5ef2b5]" /> : <IconX className="h-4 w-4 text-pink" />}
            <span>{p.label}</span>
            <span className="text-xs text-white/50">{p.caught ? `caught by ${p.caughtBy.join(", ")}` : "missed"}</span>
          </div>
        ))}
        <div className="text-xs text-white/70">
          {s.falseAlarms.length
            ? `${s.falseAlarms.length} fail(s) not explained by a planted bug: ${s.falseAlarms.join(", ")}. A real bug or a false alarm, worth a look.`
            : "0 false alarms: every red result traces back to a real, planted bug."}
        </div>
        <div className="text-[11px] text-white/45">We plant known bugs and check Pinstripe finds them (mutation testing). A tester you haven&apos;t tested is just a guess.</div>
      </div>
    </div>
  );
}

function Detail({ r }: { r: ScenarioResult }) {
  const days = [...new Set([...r.expected.map((c) => c.day), ...r.actual.map((a) => a.day)])].sort((a, b) => a - b);
  return (
    <div className="ff-rise mt-6 rounded-3xl border border-line p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-semibold">{r.scenario.title}</h3>
        <span className="text-xs text-muted">{r.scenario.why}</span>
      </div>
      {r.explanation && <p className="mt-3 rounded-2xl border border-bad/20 bg-bad/5 p-3 text-sm text-ink">{r.explanation}</p>}
      <div className="mt-4 grid gap-5 lg:grid-cols-2">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted">
            <tr><th className="pb-2 font-medium">Day</th><th className="pb-2 font-medium">Rules say (model)</th><th className="pb-2 font-medium">Stripe charged</th></tr>
          </thead>
          <tbody>
            {days.map((d) => {
              const e = r.expected.filter((c) => c.day === d);
              const a = r.actual.filter((x) => x.day === d);
              const mismatch = r.findings.some((f) => f.day === d || a.some((x) => x.invoiceId === f.invoiceId));
              return (
                <tr key={d} className={`border-t border-line ${mismatch ? "font-medium text-bad" : ""}`}>
                  <td className="py-2">{d}</td>
                  <td>{e.map((c) => `${usd(c.cents)} · ${c.label}`).join(", ") || "—"}</td>
                  <td>{a.map((x) => usd(x.cents)).join(" + ") || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-widest text-muted">Actions in this journey</div>
          {r.scenario.actions.map((a, i) => (
            <div key={i} className="rounded-xl bg-cloud px-3 py-2 font-mono text-xs text-body">day {a.day}: {Object.entries(a).filter(([k]) => k !== "day").map(([k, v]) => `${k}=${v}`).join(" ")}</div>
          ))}
          {r.findings.map((f, i) => (
            <div key={i} className="text-xs text-body">
              {f.kind.replace("_", " ")} on day {f.day}
              {f.invoiceId && (
                <> · <a className="font-medium text-blurple underline" target="_blank" rel="noreferrer" href={`https://dashboard.stripe.com/test/invoices/${f.invoiceId}`}>{f.invoiceId}</a></>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Build one customer journey by hand and judge only that (most teams test one change at a time). */
function ScenarioBuilder({ disabled, onRun }: { disabled: boolean; onRun: (scenario: unknown) => void }) {
  const [title, setTitle] = useState("My customer journey");
  const [plan, setPlan] = useState<"week" | "month" | "year">("month");
  const [coupon, setCoupon] = useState(false);
  const [days, setDays] = useState(40);
  const [steps, setSteps] = useState<Step[]>([{ day: 15, type: "rebuy" }]);
  const field = "rounded-xl border border-line bg-white px-3 py-2 text-[13px] text-ink outline-none transition focus:border-blurple focus:ring-4 focus:ring-blurple/15";
  const setStep = (i: number, s: Partial<Step>) => setSteps((all) => all.map((x, k) => (k === i ? { ...x, ...s } : x)));

  const run = () =>
    onRun({
      id: `manual-${Date.now().toString(36)}`,
      title: title.trim() || "My customer journey",
      why: "Built by hand in the scenario builder.",
      horizonDays: days,
      actions: [{ day: 0, type: "subscribe", plan, coupon }, ...steps],
    });

  return (
    <section id="builder" aria-labelledby="builder-h" className="ff-rise rounded-3xl border border-line p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="builder-h" className="text-sm font-semibold">Check one scenario</h2>
        <span className="text-[11px] text-muted">Creates one test customer on its own Stripe test clock</span>
      </div>
      <p className="mt-1 text-xs text-body">Testing a single change? Build just that customer journey and judge only it. Faster and cheaper than the full pack.</p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted sm:col-span-2">
          Name
          <input className={field} value={title} maxLength={90} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="grid gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
          Customer buys
          <select className={field} value={plan} onChange={(e) => setPlan(e.target.value as typeof plan)}>
            <option value="week">Week plan · $1.99</option>
            <option value="month">Month plan · $4.99</option>
            <option value="year">Year plan · $29.99</option>
          </select>
        </label>
        <label className="grid gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
          Watch for (days)
          <input type="number" min={14} max={90} className={field} value={days} onChange={(e) => setDays(Math.min(90, Math.max(14, Number(e.target.value) || 14)))} />
        </label>
        <label className="flex items-center gap-2 text-[13px] text-body sm:col-span-2">
          <input type="checkbox" checked={coupon} onChange={(e) => setCoupon(e.target.checked)} className="h-4 w-4 accent-blurple" />
          Uses the 20% coupon
        </label>
      </div>

      <div className="mt-4 space-y-2">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Then, what happens</div>
        {steps.map((s, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] text-body">On day</span>
            <input type="number" aria-label={`Day for step ${i + 1}`} min={1} max={days - 2} className={`${field} w-20`} value={s.day}
              onChange={(e) => setStep(i, { day: Math.max(1, Math.min(days - 2, Number(e.target.value) || 1)) })} />
            <select aria-label={`Event for step ${i + 1}`} className={`${field} min-w-0 flex-1`} value={s.type} onChange={(e) => setStep(i, { type: e.target.value as Step["type"] })}>
              {(Object.keys(STEP_LABEL) as Step["type"][]).map((t) => <option key={t} value={t}>{STEP_LABEL[t]}</option>)}
            </select>
            <button onClick={() => setSteps((all) => all.filter((_, k) => k !== i))} aria-label={`Remove step ${i + 1}`}
              className="grid h-9 w-9 place-items-center rounded-full text-muted transition hover:bg-bad/10 hover:text-bad"><IconX className="h-4 w-4" /></button>
          </div>
        ))}
        {steps.length < 7 && (
          <button onClick={() => setSteps((all) => [...all, { day: Math.min(days - 2, (all.at(-1)?.day ?? 0) + 10), type: "cancel" }])}
            className="text-[12px] font-semibold text-blurple transition hover:text-blurple-dark">+ Add a step</button>
        )}
      </div>

      <button onClick={run} disabled={disabled}
        className="mt-5 flex items-center gap-2 rounded-full bg-blurple px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blurple/30 transition hover:bg-blurple-dark active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50">
        <IconFF className="h-4 w-4" /> Check this scenario
      </button>
    </section>
  );
}

/** Version 2 teaser: read a real billing history and find what already went wrong. */
function ConnectStripe() {
  return (
    <section id="connect" aria-labelledby="connect-h" className="ff-rise relative overflow-hidden rounded-3xl bg-ink p-5 text-white sm:p-6">
      <div aria-hidden className="absolute -right-16 -top-16 h-48 w-48 rounded-full bg-gradient-to-br from-blurple to-cyan opacity-60 blur-2xl" />
      <div className="relative">
        <span className="rounded-full bg-cyan/20 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-widest text-cyan">Coming soon</span>
        <h2 id="connect-h" className="mt-3 text-xl font-bold leading-tight">Connect your Stripe account</h2>
        <p className="mt-2 text-sm text-white/70">Plug in your real billing history, from last month to the last year. We replay it and show every problem that already cost you money.</p>
        <ul className="mt-4 space-y-2 text-[13px] text-white/80">
          {["Read-only: we look, never change", "Find old prices, double charges, failed payments", "See exactly how much money was lost, invoice by invoice", "Approve a fix in one click, so it never happens again"].map((t) => (
            <li key={t} className="flex gap-2"><IconCheck className="mt-0.5 h-4 w-4 shrink-0 text-cyan" />{t}</li>
          ))}
        </ul>
        <button disabled aria-disabled className="mt-5 cursor-not-allowed rounded-full bg-white/10 px-5 py-2.5 text-sm font-semibold text-white/60">Connect Stripe · coming soon</button>
      </div>
    </section>
  );
}

/* ---------- small pieces ---------- */

function NavGroup({ icon, title, items }: { icon: React.ReactNode; title: string; items: [string, string][] }) {
  return (
    <div>
      <div className="flex items-center gap-2 text-sm font-semibold"><span className="text-blurple">{icon}</span>{title}</div>
      <ul className="mt-2 space-y-1.5 pl-6 text-[13px] text-body">
        {items.map(([label, href], i) => (
          <li key={label}><a href={href} className={`transition hover:text-blurple ${i === 0 && title === "Crash test" ? "font-semibold text-blurple" : ""}`}>{i === 0 && title === "Crash test" ? "→ " : ""}{label}</a></li>
        ))}
      </ul>
    </div>
  );
}

function FilterBox({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-[13px] font-semibold">{title}</legend>
      {hint && <p className="-mt-1 text-[11px] text-muted">{hint}</p>}
      {children}
    </fieldset>
  );
}

function Radio<T extends string>({ name, value, options, onChange }: { name: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="space-y-1 pl-1">
      {options.map(([v, label]) => (
        <label key={v} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1 py-1 text-[13px] text-body transition hover:text-ink">
          <input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} className="sr-only" />
          <span className={`h-2 w-2 rounded-full transition ${value === v ? "scale-125 bg-blurple" : "bg-line"}`} />
          <span className={value === v ? "font-semibold text-ink" : ""}>{label}</span>
        </label>
      ))}
    </div>
  );
}

function Toggle({ label, on, disabled, onChange }: { label: string; on: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <button role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)}
      className="flex w-full items-center justify-between gap-3 rounded-2xl border border-line bg-white px-3 py-2.5 text-left text-[13px] transition hover:border-blurple/40 disabled:opacity-50">
      <span><span className="block text-[10px] font-semibold uppercase tracking-wider text-muted">Fix</span>{label}</span>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-300 ${on ? "bg-ok" : "bg-line"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-300 ${on ? "left-[22px]" : "left-0.5"}`} />
      </span>
    </button>
  );
}

function Health({ ok, label, icon }: { ok: boolean; label: string; icon: React.ReactNode }) {
  return (
    <span role="img" aria-label={`${label}: ${ok ? "configured" : "missing"}`} title={`${label}: ${ok ? "configured" : "missing"}`}
      className={`relative grid h-9 w-9 place-items-center rounded-full ${ok ? "bg-blurple/10 text-blurple" : "bg-bad/10 text-bad"}`}>
      {icon}
      <span className={`absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white ${ok ? "bg-ok" : "bg-bad"}`} />
    </span>
  );
}

function Notice({ children, tone = "info", onClose }: { children: React.ReactNode; tone?: "info" | "bad"; onClose?: () => void }) {
  return (
    <div className={`ff-rise mb-4 flex items-start justify-between gap-3 rounded-2xl px-4 py-3 text-sm ${tone === "bad" ? "bg-bad/10 text-bad" : "bg-blurple/10 text-blurple-dark"}`}>
      <span>{children}</span>
      {onClose && <button onClick={onClose} aria-label="Dismiss" className="opacity-60 hover:opacity-100"><IconX className="h-4 w-4" /></button>}
    </div>
  );
}

const Dot = ({ c }: { c: string }) => <span className="inline-block h-2 w-2 rounded-full" style={{ background: c }} />;

function Logo() {
  return (
    <svg width="36" height="36" viewBox="0 0 48 48" aria-hidden>
      <defs>
        <linearGradient id="ffg" x2="1" y2="1"><stop stopColor="#635bff" /><stop offset="1" stopColor="#00d4ff" /></linearGradient>
      </defs>
      <rect width="48" height="48" rx="14" fill="url(#ffg)" />
      <path d="M15 38L24 10M22 38L31 10M29 38L38 10" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" />
    </svg>
  );
}

type IP = { className?: string };
const sv = (p: IP, d: React.ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={p.className ?? "h-4 w-4"} aria-hidden>{d}</svg>
);
const IconFF = (p: IP) => sv(p, <path d="M4 5l8 7-8 7zM13 5l8 7-8 7z" fill="currentColor" />);
const IconCard = (p: IP) => sv(p, <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></>);
const IconBolt = (p: IP) => sv(p, <path d="M13 2L3 14h9l-1 8 10-12h-9z" />);
const IconSpark = (p: IP) => sv(p, <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6" />);
const IconExternal = (p: IP) => sv(p, <><path d="M14 4h6v6" /><path d="M20 4l-9 9" /><path d="M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5" /></>);
const IconChart = (p: IP) => sv(p, <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />);
const IconWallet = (p: IP) => sv(p, <><rect x="3" y="6" width="18" height="14" rx="2" /><path d="M16 13h2M3 10h18" /></>);
const IconChevron = (p: IP) => sv(p, <path d="M15 18l-6-6 6-6" />);
const IconArrow = (p: IP) => sv(p, <path d="M12 19V5M5 12l7-7 7 7" />);
const IconCheck = (p: IP) => sv(p, <path d="M20 6L9 17l-5-5" />);
const IconX = (p: IP) => sv(p, <path d="M18 6L6 18M6 6l12 12" />);
