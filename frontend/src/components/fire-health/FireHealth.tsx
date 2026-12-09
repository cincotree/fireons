"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { authFetch, getBaseHttpUrl } from "@/utils/api";
import { buildHist, money, STYLES, type Goal, type Hist, type MarketHistoryResponse, type StyleKey } from "./engine";
import { analyse, moneyOf, scoreLabel, type Cover, type Inputs, type PortfolioResponse, type TestId } from "./model";
import { Explainer } from "./Charts";
import { CoverPanel, HealthPanel, MilesPanel, MixPanel, TestsPanel } from "./Panels";

const PRESETS: Omit<Goal, "id">[] = [
  { key: "edu", name: "Child's education", amount: 2500000, repeat: "child", childAge: 4, atChildAge: 18, extra: 4, must: true },
  { key: "wed", name: "Child's wedding", amount: 3000000, repeat: "child", childAge: 4, atChildAge: 27, extra: 1, must: true },
  { key: "house", name: "Buy or build a house", amount: 8000000, repeat: "once", from: 38, extra: 1, must: true },
  { key: "trip", name: "Big trip", amount: 800000, repeat: "every", every: 5, from: 46, to: 75, extra: 0, must: true },
  { key: "car", name: "New car", amount: 1200000, repeat: "every", every: 8, from: 35, to: 75, extra: 0, must: true },
  { key: "parents", name: "Parents' care", amount: 300000, repeat: "yearly", from: 40, to: 55, extra: 4, must: true },
  { key: "custom", name: "Something else", amount: 500000, repeat: "once", from: 50, extra: 0, must: true },
];

type Fields = Record<keyof Omit<Inputs, "style">, string>;

const EMPTY_FIELDS: Fields = { age: "", retireAge: "", expenses: "", savings: "", lifeAge: "90", infl: "6", eqRet: "12", eqVol: "18", debtRet: "7", fee: "1" };
const VIEWS = [
  ["tests", "Tests"],
  ["mix", "Asset mix"],
  ["health", "Portfolio health"],
] as const;
const EXTRA_VIEWS = [
  ["miles", "Milestones", "Where you are on the way to FIRE"],
  ["cover", "Insurance cover", "Health and life cover for your plan"],
] as const;
type View = (typeof VIEWS)[number][0] | (typeof EXTRA_VIEWS)[number][0];
type Sheet = { kind: "score" } | { kind: "explain"; id: TestId } | { kind: "years" } | { kind: "levers" } | null;

function useStored<T>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) setValue(JSON.parse(raw));
    } catch {
      localStorage.removeItem(key);
    }
  }, [key]);
  const set = useCallback(
    (v: T) => {
      setValue(v);
      localStorage.setItem(key, JSON.stringify(v));
    },
    [key],
  );
  return [value, set];
}

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function toInputs(f: Fields, style: StyleKey | null): Inputs {
  const n = (s: string) => (s.trim() === "" ? null : Number(s));
  return {
    age: n(f.age),
    retireAge: n(f.retireAge),
    expenses: n(f.expenses),
    savings: n(f.savings),
    lifeAge: n(f.lifeAge),
    infl: n(f.infl),
    eqRet: n(f.eqRet),
    eqVol: n(f.eqVol),
    debtRet: n(f.debtRet),
    fee: n(f.fee),
    style,
  };
}

function Field({ id, label, value, onChange, prefix, after, hint, placeholder }: { id: string; label: string; value: string; onChange: (v: string) => void; prefix?: string; after?: string; hint?: string; placeholder?: string }) {
  return (
    <div className="mb-3.5">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      <div className="flex h-10 items-center rounded-[2px] border border-fj-line bg-white px-3 focus-within:border-fj-accent">
        {prefix && <span className="mr-2 text-fj-muted">{prefix}</span>}
        <input id={id} type="number" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className="w-full bg-transparent text-[15px] outline-none tabular-nums" />
        {after && <span className="ml-2 whitespace-nowrap text-sm text-fj-muted">{after}</span>}
      </div>
      {hint && <p className="mt-1 text-xs text-fj-muted">{hint}</p>}
    </div>
  );
}

function goalSummary(g: Goal) {
  const a = money(g.amount || 0);
  const when =
    g.repeat === "child"
      ? `when your child is ${g.atChildAge ?? "?"}`
      : g.repeat === "once"
        ? `at ${g.from ?? "?"}`
        : g.repeat === "every"
          ? `every ${g.every ?? "?"} years, ${g.from ?? "?"} to ${g.to ?? "?"}`
          : `a year, ${g.from ?? "?"} to ${g.to ?? "?"}`;
  return `${a} ${when}`;
}

function Gauge({ score, cls }: { score: number | null; cls: "good" | "warn" | "bad" | "none" }) {
  const R = 76;
  const C = 2 * Math.PI * R;
  const [shown, setShown] = useState(0);
  const shownRef = useRef(0);
  shownRef.current = shown;
  useEffect(() => {
    if (score == null) {
      setShown(0);
      return;
    }
    const from = shownRef.current;
    const t0 = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / 1000);
      setShown(Math.round(from + (score - from) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [score]);
  const stops = { good: ["#2F8DB3", "#7FE0C2"], warn: ["#F2A114", "#FDE68A"], bad: ["#CC4430", "#F5A99C"], none: ["#2A3654", "#2A3654"] }[cls];
  return (
    <div className="relative h-[172px] w-[172px] flex-none">
      <svg viewBox="0 0 172 172" className="h-full w-full -rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id="fhg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={stops[0]} />
            <stop offset="1" stopColor={stops[1]} />
          </linearGradient>
        </defs>
        <circle cx="86" cy="86" r={R} fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="12" />
        <circle cx="86" cy="86" r={R} fill="none" stroke="url(#fhg)" strokeWidth="12" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - shown / 100)} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <b className="text-[56px] font-bold leading-none tracking-[-0.04em] tabular-nums" data-testid="fire-score">
          {score == null ? "?" : shown}
        </b>
        <span className="mt-1 text-[11px] tracking-[0.12em] text-[#9CC8D8]">FIRE SCORE</span>
      </div>
    </div>
  );
}

export function FireHealth() {
  const [portfolio, setPortfolio] = useState<PortfolioResponse | null>(null);
  const [hist, setHist] = useState<Hist | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fields, setFields] = useStored<Fields>("fh-plan", EMPTY_FIELDS);
  const [style, setStyle] = useStored<StyleKey | null>("fh-style", null);
  const [goals, setGoals] = useStored<Goal[]>("fh-goals", []);
  const [cover, setCover] = useStored<Cover>("fh-cover", { health: null, life: null, deps: null });
  const [added, setAdded] = useStored<string[]>("fh-views", []);
  const [income, setIncome] = useStored<number | null>("fh-income", null);
  const [view, setView] = useState<View>("tests");
  const [openGoal, setOpenGoal] = useState<number | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [menu, setMenu] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const base = getBaseHttpUrl();
      const [pr, hr] = await Promise.all([authFetch(`${base}/api/fire-health/portfolio`), authFetch(`${base}/api/fire-health/market-history`)]);
      if (!pr.ok || !hr.ok) throw new Error("load");
      const h: MarketHistoryResponse = await hr.json();
      if (!h.years.length) throw new Error("history");
      setPortfolio(await pr.json());
      setHist(buildHist(h));
      setLoadError(null);
    } catch {
      setLoadError("We couldn't load your accounts or the market history. Please try again.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(false);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [menu]);

  const m = useMemo(() => (portfolio ? moneyOf(portfolio) : null), [portfolio]);
  const settled = useDebounced({ fields, style, goals, cover, added, income }, 350);
  const a = useMemo(() => {
    if (!m || !hist) return null;
    return analyse(toInputs(settled.fields, settled.style), m, settled.goals, hist, {
      cover: settled.cover,
      coverOn: settled.added.includes("cover"),
      income: settled.income,
    });
  }, [m, hist, settled]);

  const setField = (k: keyof Fields) => (v: string) => setFields({ ...fields, [k]: v });
  const updateGoal = (id: number, patch: Partial<Goal>) => setGoals(goals.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  const addGoal = (key: string) => {
    const preset = PRESETS.find((x) => x.key === key);
    if (!preset) return;
    const id = Math.max(0, ...goals.map((g) => g.id)) + 1;
    const retire = Number(fields.retireAge);
    setGoals([...goals, { ...preset, id, ...(key === "trip" && retire ? { from: retire + 1 } : {}) }]);
    setOpenGoal(id);
  };
  const setFundType = async (accountId: string, category: string) => {
    setSaving(accountId);
    try {
      const res = await authFetch(`${getBaseHttpUrl()}/api/fire-health/holdings/${accountId}/fund-category`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category }),
      });
      if (res.ok) await load();
    } finally {
      setSaving(null);
    }
  };
  const go = (target: string) => {
    if (target === "levers") setSheet({ kind: "levers" });
    else setView(target as View);
  };

  if (loadError)
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center" role="alert">
        <p className="text-fj-neg">{loadError}</p>
        <button type="button" onClick={load} className="mt-4 rounded-[2px] bg-fj-accent px-4 py-2 text-sm font-semibold text-white">
          Try again
        </button>
      </div>
    );
  if (!m || !hist || !a) return <p className="py-24 text-center text-fj-muted">Loading your FIRE health…</p>;

  const hasMoney = m.equity + m.debt > 0;
  const p = a.plan;
  const tabs = [...VIEWS, ...EXTRA_VIEWS.filter(([id]) => added.includes(id))];
  const left = EXTRA_VIEWS.filter(([id]) => !added.includes(id));
  const [c, w] = a.score == null ? (["none", ""] as const) : scoreLabel(a.score);
  const says = { Excellent: "Your FIRE plan is in great shape", Good: "Your FIRE plan is on track", "Needs work": "Your FIRE plan needs some work", "At risk": "Your FIRE plan is at risk" }[w as string];
  const good = (a.score ?? 0) >= 80;
  const finds = a.findings.filter((x) => x.gain >= (good ? 3 : 1)).slice(0, 3);
  const chip = { good: "bg-[#7FE0C2]/15 text-[#7FE0C2]", warn: "bg-[#F2A114]/15 text-[#FCD34D]", bad: "bg-[#CC4430]/20 text-[#F5A99C]", none: "" }[c];

  return (
    <div className="mx-auto max-w-[1360px] px-4 pb-16 pt-8 sm:px-6 lg:px-8">
      <h1 className="text-[28px] font-bold tracking-[-0.035em]">FIRE Health</h1>
      <p className="mt-1 text-[15px] text-fj-muted">How ready you are to stop working, tested against good markets and bad.</p>

      {m.untyped.length > 0 && (
        <section className="mt-6 rounded-lg border border-[#F2A114]/50 bg-[#FFF8E8] p-4" data-testid="untyped-funds">
          <h2 className="text-[15px] font-semibold">Tell us what {m.untyped.length === 1 ? "this fund is" : `these ${m.untyped.length} funds are`}</h2>
          <p className="mt-0.5 text-sm text-fj-muted">Their names don&apos;t say. Until you pick, they&apos;re left out of your score.</p>
          <div className="mt-3 space-y-2">
            {m.untyped.map((f) => (
              <div key={f.account_id} className="flex flex-wrap items-center gap-3 text-sm">
                <span className="min-w-0 flex-1 truncate">{f.label}</span>
                <span className="tabular-nums text-fj-muted">{money(Number(f.value))}</span>
                <select
                  aria-label={`Type of ${f.label}`}
                  defaultValue=""
                  disabled={saving === f.account_id}
                  onChange={(e) => e.target.value && setFundType(f.account_id, e.target.value)}
                  className="h-9 rounded-[2px] border border-fj-line bg-white px-2"
                >
                  <option value="">Pick a type</option>
                  {portfolio!.fund_categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="mt-6 grid gap-8 lg:grid-cols-[260px_minmax(0,1fr)_260px]">
        <aside className="lg:sticky lg:top-24 lg:self-start" aria-label="Your plan">
          <h2 className="mb-3 text-[13px] font-semibold text-fj-muted">Your plan</h2>
          <Field id="age" label="Your age" value={fields.age} onChange={setField("age")} />
          <Field id="retireAge" label="Age you want to stop working" value={fields.retireAge} onChange={setField("retireAge")} />
          <Field id="expenses" label="Monthly expenses" prefix="₹" value={fields.expenses} onChange={setField("expenses")} hint="Everyday spending. Big one-off costs go under goals." />
          <Field id="savings" label="Monthly investment" prefix="₹" value={fields.savings} onChange={setField("savings")} placeholder="e.g. 100000" hint="Until you stop working." />
          <div className="mb-3.5">
            <label htmlFor="riskStyle" className="mb-1.5 block text-sm font-medium">
              Risk style
            </label>
            <select id="riskStyle" value={style ?? ""} onChange={(e) => setStyle((e.target.value || null) as StyleKey | null)} className="h-10 w-full rounded-[2px] border border-fj-line bg-white px-2 text-[15px]">
              <option value="">Pick one</option>
              {STYLES.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.name}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-fj-muted">How much ups and downs you&apos;re comfortable with.</p>
          </div>

          <h2 className="mb-2 mt-6 border-t border-fj-line pt-5 text-[13px] font-semibold text-fj-muted">Your money</h2>
          <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-sm" data-testid="your-money">
            <dt className="text-fj-muted">Investments</dt>
            <dd className="text-right tabular-nums">{money(m.equity + m.debt)}</dd>
            <dt className="text-fj-muted">Cash</dt>
            <dd className="text-right tabular-nums">{money(m.cash)}</dd>
            <dt className="text-fj-muted">Loans</dt>
            <dd className="text-right tabular-nums">{money(m.loans)}</dd>
          </dl>
          <p className="mt-2 text-xs text-fj-muted">
            From your accounts in{" "}
            <Link href="/networth" className="text-fj-accent-deep hover:underline">
              Net Worth
            </Link>
            .{m.stale.length > 0 && <span className="text-[#B26B00]"> {m.stale.length} balances are over 90 days old.</span>}
            {m.excluded > 0 && <span> {m.excluded} left out: no exchange rate.</span>}
          </p>

          <h2 className="mb-2 mt-6 border-t border-fj-line pt-5 text-[13px] font-semibold text-fj-muted">Goals</h2>
          {goals.length === 0 && <p className="text-sm text-fj-muted">No goals yet.</p>}
          {goals.map((g, gi) => {
            const v = a.res?.goalPct[gi];
            const st = v == null ? null : v >= 80 ? ["text-fj-pos", "On track"] : v >= 50 ? ["text-[#B26B00]", "At risk"] : ["text-fj-neg", "Off track"];
            const gField = (k: keyof Goal, label: string) => (
              <label className="text-xs text-fj-muted">
                {label}
                <input
                  type="number"
                  value={(g[k] as number | null | undefined) ?? ""}
                  onChange={(e) => updateGoal(g.id, { [k]: e.target.value === "" ? null : Number(e.target.value) })}
                  className="mt-1 h-8 w-full rounded-[2px] border border-fj-line bg-white px-2 text-sm text-fj-ink"
                />
              </label>
            );
            return (
              <div key={g.id} className="border-b border-fj-line py-2">
                <button type="button" onClick={() => setOpenGoal(openGoal === g.id ? null : g.id)} className="flex w-full items-start justify-between gap-2 text-left">
                  <span>
                    <span className="block text-sm font-medium">{g.name}</span>
                    <span className="block text-xs text-fj-muted">
                      {goalSummary(g)}
                      {g.must ? "" : ", nice-to-have"}
                    </span>
                  </span>
                  {st && <span className={`whitespace-nowrap text-xs font-semibold ${st[0]}`}>{st[1]}</span>}
                </button>
                {openGoal === g.id && (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <label className="col-span-2 text-xs text-fj-muted">
                      Name
                      <input value={g.name} onChange={(e) => updateGoal(g.id, { name: e.target.value })} className="mt-1 h-8 w-full rounded-[2px] border border-fj-line bg-white px-2 text-sm text-fj-ink" />
                    </label>
                    {gField("amount", "Amount, ₹ today")}
                    {g.repeat === "child" && gField("childAge", "Child's age now")}
                    {g.repeat === "child" && gField("atChildAge", "Paid at child's age")}
                    {g.repeat === "once" && gField("from", "At your age")}
                    {g.repeat === "every" && gField("every", "Every N years")}
                    {(g.repeat === "every" || g.repeat === "yearly") && gField("from", "From age")}
                    {(g.repeat === "every" || g.repeat === "yearly") && gField("to", "Until age")}
                    <label className="text-xs text-fj-muted">
                      Priority
                      <select value={g.must ? "1" : "0"} onChange={(e) => updateGoal(g.id, { must: e.target.value === "1" })} className="mt-1 h-8 w-full rounded-[2px] border border-fj-line bg-white px-1 text-sm text-fj-ink">
                        <option value="1">Must-have</option>
                        <option value="0">Nice-to-have</option>
                      </select>
                    </label>
                    <div className="col-span-2 flex justify-between pt-1 text-[13px]">
                      <button type="button" onClick={() => setGoals(goals.filter((x) => x.id !== g.id))} className="text-fj-muted hover:text-fj-neg">
                        Remove goal
                      </button>
                      <button type="button" onClick={() => setOpenGoal(null)} className="font-medium text-fj-accent-deep">
                        Done
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          <select aria-label="Add a goal" value="" onChange={(e) => addGoal(e.target.value)} className="mt-3 h-10 w-full rounded-[2px] border border-dashed border-fj-mist bg-white px-2 text-sm text-fj-muted">
            <option value="">Add a goal</option>
            {PRESETS.map((x) => (
              <option key={x.key} value={x.key}>
                {x.name}
              </option>
            ))}
          </select>

          <details className="mt-6 border-t border-fj-line pt-5">
            <summary className="cursor-pointer text-sm text-fj-muted">Assumptions</summary>
            <div className="mt-3">
              <Field id="lifeAge" label="Plan until age" value={fields.lifeAge} onChange={setField("lifeAge")} />
              <Field id="infl" label="Inflation" after="% a year" value={fields.infl} onChange={setField("infl")} />
              <Field id="eqRet" label="Stock returns" after="% a year" value={fields.eqRet} onChange={setField("eqRet")} />
              <Field id="eqVol" label="Stock swings" after="%" value={fields.eqVol} onChange={setField("eqVol")} />
              <Field id="debtRet" label="FD and debt returns" after="% a year" value={fields.debtRet} onChange={setField("debtRet")} />
              <Field id="fee" label="Fees and taxes" after="% a year" value={fields.fee} onChange={setField("fee")} />
            </div>
          </details>
        </aside>

        <main className="min-w-0">
          {!hasMoney ? (
            <section className="rounded-[18px] bg-fj-ink p-8 text-white" data-testid="fh-no-money">
              <h3 className="text-[22px] font-semibold">Add your investments first</h3>
              <p className="mt-1 text-[#BFD8E2]">FIRE Health tests the money you already have. Import a statement or add accounts in Net Worth.</p>
              <Link href="/networth" className="mt-4 inline-flex h-10 items-center rounded-[2px] bg-fj-accent px-4 text-sm font-semibold text-white hover:bg-fj-accent-deep">
                Go to Net Worth
              </Link>
            </section>
          ) : (
            <section className="relative overflow-hidden rounded-[18px] bg-fj-ink text-white shadow-[0_24px_50px_-28px_rgba(17,27,51,0.7)]" data-testid="fh-hero">
              <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-fj-accent/25 blur-3xl" />
              {a.areas && (
                <button
                  type="button"
                  aria-label="How your score is worked out"
                  onClick={() => setSheet({ kind: "score" })}
                  className="absolute right-4 top-4 z-10 h-7 w-7 rounded-full border border-white/25 bg-white/5 text-[13px] font-semibold text-[#BFD8E2] hover:bg-white/15 hover:text-white"
                >
                  ?
                </button>
              )}
              <div className="relative flex flex-col gap-7 p-7 sm:flex-row sm:items-center">
                <Gauge score={a.score} cls={c} />
                <div>
                  {a.score == null ? (
                    <>
                      <h3 className="text-[22px] font-semibold">Let&apos;s test your plan</h3>
                      <p className="mt-1 text-[#BFD8E2]">Fill in your plan on the left. Your FIRE score appears once your age, stop age, expenses and monthly investment are in.</p>
                    </>
                  ) : (
                    <>
                      <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${chip}`} data-testid="score-label">
                        {w}
                      </span>
                      <h3 className="mt-2.5 text-[22px] font-semibold tracking-[-0.015em]">{says}</h3>
                    </>
                  )}
                </div>
              </div>
              {p && a.facts && (
                <div className="relative grid border-t border-white/10 sm:grid-cols-3">
                  <div className="px-7 py-4" title="The earliest age your plan passes all 4 tests">
                    <span className="block text-xs text-[#9CC8D8]">You can stop at</span>
                    <b className="my-0.5 block text-[22px] font-semibold tabular-nums" data-testid="fire-age">
                      {a.fireAge ?? "75+"}
                    </b>
                    <small className="text-xs text-[#7F97AE]">
                      {a.fireAge == null
                        ? "Not with your current plan"
                        : a.fireAge < p.retireAge
                          ? `${p.retireAge - a.fireAge} years earlier than planned`
                          : a.fireAge > p.retireAge
                            ? `${a.fireAge - p.retireAge} years later than planned`
                            : "Right on plan"}
                    </small>
                  </div>
                  <div className="border-white/10 px-7 py-4 sm:border-l">
                    <span className="block text-xs text-[#9CC8D8]">Your FIRE number</span>
                    <b className="my-0.5 block text-[22px] font-semibold tabular-nums">{money(a.facts.target)}</b>
                    <small className="text-xs text-[#7F97AE]">25 years of expenses{a.facts.after ? " plus goals" : ""}</small>
                  </div>
                  <div className="border-white/10 px-7 py-4 sm:border-l">
                    <span className="block text-xs text-[#9CC8D8]">Typical future at {p.retireAge}</span>
                    <b className="my-0.5 block text-[22px] font-semibold tabular-nums">{money(a.facts.atStop)}</b>
                    <small className="text-xs text-[#7F97AE]">{a.facts.ready}% of your FIRE number</small>
                  </div>
                </div>
              )}
            </section>
          )}

          <nav className="mb-6 mt-2 flex flex-wrap items-center gap-x-7 border-b border-fj-line" aria-label="FIRE Health views">
            {tabs.map(([id, name]) => (
              <button
                key={id}
                type="button"
                onClick={() => setView(id)}
                aria-current={view === id ? "page" : undefined}
                className={`-mb-px flex items-center gap-1.5 border-b-2 py-3.5 text-[15px] ${view === id ? "border-fj-ink font-medium text-fj-ink" : "border-transparent text-fj-muted hover:text-fj-ink"}`}
              >
                {name}
                {a.flags[id] && <span className="h-1.5 w-1.5 rounded-full bg-fj-amber" title="Needs attention" />}
              </button>
            ))}
            {left.length > 0 && (
              <div className="relative ml-auto">
                <button
                  type="button"
                  aria-haspopup="true"
                  aria-expanded={menu}
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenu(!menu);
                  }}
                  className="py-3.5 text-sm font-medium text-fj-accent-deep"
                >
                  + Add a view
                </button>
                {menu && (
                  <div className="absolute right-0 top-11 z-20 w-72 rounded-lg border border-fj-line bg-white p-1.5 shadow-[0_14px_34px_rgba(17,27,51,0.12)]">
                    {left.map(([id, name, what]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setAdded([...added, id]);
                          setView(id);
                        }}
                        className="block w-full rounded-md px-3 py-2.5 text-left hover:bg-fj-bg"
                      >
                        <b className="block text-sm font-semibold">{name}</b>
                        <span className="text-xs text-fj-muted">{what}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </nav>

          {view === "tests" &&
            (a.res && p ? (
              <TestsPanel res={a.res} p={p} goals={settled.goals} hist={hist} onExplain={(id) => setSheet({ kind: "explain", id })} onYears={() => setSheet({ kind: "years" })} />
            ) : (
              <p className="py-10 text-center text-fj-muted">Fill in your plan on the left to run the tests.</p>
            ))}
          {view === "mix" && <MixPanel m={m} mix={a.mix} style={style} onStyle={setStyle} />}
          {view === "health" && <HealthPanel checks={a.checks} income={income} onIncome={setIncome} />}
          {view === "miles" && (
            <MilesPanel
              miles={a.miles}
              p={p}
              onRemove={() => {
                setAdded(added.filter((x) => x !== "miles"));
                setView("tests");
              }}
            />
          )}
          {view === "cover" && (
            <CoverPanel
              cover={cover}
              checks={a.checks}
              onChange={setCover}
              onRemove={() => {
                setAdded(added.filter((x) => x !== "cover"));
                setView("tests");
              }}
            />
          )}
          <p className="mt-8 text-xs text-fj-muted">
            An estimate, not advice. History: Sensex (BSE), PPF rate (National Savings Institute) and inflation (World Bank), {hist.start} to {hist.last}, with
            a {hist.dividend}% dividend assumption.
          </p>
        </main>

        <aside className="lg:sticky lg:top-24 lg:self-start" aria-label="What you could do" data-testid="findings">
          <h2 className="mb-3 text-[13px] font-semibold text-fj-muted">What you could do</h2>
          {a.score == null ? (
            <p className="text-sm text-fj-muted">Answer the questions on the left first.</p>
          ) : (
            <>
              {good && <p className="mb-1.5 text-sm text-fj-ink">You&apos;re in good shape.{finds.length ? (finds.length > 1 ? " A few things could make your plan sturdier:" : " One thing could make your plan sturdier:") : " Nothing needs your attention right now."}</p>}
              {finds.map((x) => (
                <div key={x.title} className="border-t border-fj-line py-3.5 first:border-t-0 first:pt-1.5">
                  <b className="block text-sm font-semibold">{x.title}</b>
                  <p className="mb-1 mt-0.5 text-[13px] text-fj-muted">{x.text}</p>
                  <button type="button" onClick={() => go(x.go)} className="text-[13px] font-medium text-fj-accent-deep hover:underline">
                    {x.link}
                  </button>
                </div>
              ))}
              {!good && !finds.length && <p className="text-sm text-fj-muted">Nothing here would make a big difference. Keep going as you are.</p>}
            </>
          )}
        </aside>
      </div>

      {sheet && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#111B33]/40 p-4" onClick={() => setSheet(null)} role="presentation">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="fh-sheet-title"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.key === "Escape" && setSheet(null)}
            className="max-h-[86vh] w-[min(980px,94vw)] overflow-auto rounded-xl bg-white p-6 shadow-[0_20px_50px_rgba(0,0,0,.18)]"
          >
            <header className="mb-4 flex items-baseline justify-between gap-4">
              <h3 id="fh-sheet-title" className="text-lg font-semibold">
                {sheet.kind === "score"
                  ? `How your score adds up to ${a.score}`
                  : sheet.kind === "levers"
                    ? "Ways to strengthen your plan"
                    : sheet.kind === "years"
                      ? a.res && a.res.replay.runs.some((x) => x.fail != null)
                        ? `${a.res.replay.runs.filter((x) => x.fail != null).length} of ${hist.n} start years ran out`
                        : `All ${hist.n} start years worked`
                      : { mc: "Random futures, also called Monte Carlo", samp: "Real-year mix, also called historical sampling", replay: "Real history, also called a backtest", crash: "Crash test" }[sheet.id]}
              </h3>
              <button type="button" autoFocus onClick={() => setSheet(null)} aria-label="Close" className="text-fj-muted hover:text-fj-ink">
                <X className="h-5 w-5" />
              </button>
            </header>
            {sheet.kind === "score" && a.areas && (
              <>
                <div className="grid gap-3.5 md:grid-cols-3" data-testid="score-breakdown">
                  {a.areas.map((ar) => (
                    <div key={ar.key} className="rounded-lg border border-fj-line p-3.5">
                      <div className="flex items-baseline justify-between text-sm font-semibold">
                        <span>{ar.name}</span>
                        <b className="text-lg tabular-nums">
                          {ar.pts}
                          <small className="text-xs font-normal text-fj-muted">/{ar.max}</small>
                        </b>
                      </div>
                      <i className="mb-2 mt-1.5 block h-[5px] overflow-hidden rounded bg-fj-line">
                        <em className={`block h-full rounded ${ar.pct >= 80 ? "bg-fj-accent" : ar.pct >= 50 ? "bg-fj-amber" : "bg-fj-neg"}`} style={{ width: `${ar.pct}%` }} />
                      </i>
                      {ar.items.map((it) => (
                        <div key={it.name} className="flex justify-between gap-2.5 py-1 text-[13px] text-fj-muted">
                          <span>
                            <span className="text-fj-ink">{it.name}</span>
                            <small className="block text-xs">{it.val}</small>
                          </span>
                          <span className="font-semibold tabular-nums text-fj-ink">{it.pts}</span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
                {m.stale.length > 0 && <p className="mt-3.5 text-[13px] text-fj-muted">Based on {m.stale.length} balances over 90 days old.</p>}
              </>
            )}
            {sheet.kind === "explain" && a.res && p && <Explainer id={sheet.id} res={a.res} p={p} hist={hist} />}
            {sheet.kind === "years" && a.res && p && (
              <div className="grid gap-6 text-sm md:grid-cols-3">
                {a.res.replay.runs.some((x) => x.fail != null) && (
                  <div>
                    <h5 className="font-semibold">Ran out, worst first</h5>
                    <ul className="mt-1.5 list-disc pl-5 text-fj-muted">
                      {a.res.replay.runs
                        .filter((x) => x.fail != null)
                        .sort((x, y) => (x.fail as number) - (y.fail as number))
                        .map((x) => (
                          <li key={x.year}>
                            Starting in {x.year}: money ran out at {x.fail}
                          </li>
                        ))}
                    </ul>
                  </div>
                )}
                <div>
                  <h5 className="font-semibold">Worked</h5>
                  <p className="mt-1.5 text-fj-muted">
                    {a.res.replay.runs
                      .filter((x) => x.fail == null)
                      .map((x) => x.year)
                      .join(", ") || "None"}
                  </p>
                </div>
                <div>
                  <h5 className="font-semibold">Closest calls</h5>
                  <ul className="mt-1.5 list-disc pl-5 text-fj-muted">
                    {a.res.replay.runs
                      .filter((x) => x.fail == null)
                      .sort((x, y) => x.path[x.path.length - 1] - y.path[y.path.length - 1])
                      .slice(0, 3)
                      .map((x) => (
                        <li key={x.year}>
                          Starting in {x.year}: {money(x.path[x.path.length - 1])} left at {p.lifeAge}
                        </li>
                      ))}
                  </ul>
                </div>
              </div>
            )}
            {sheet.kind === "levers" && (
              <>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-fj-line text-left text-xs text-fj-muted">
                      <th className="py-2 font-medium">Change</th>
                      <th className="py-2 text-right font-medium">Tests passed</th>
                      <th className="py-2 text-right font-medium">Money lasts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {a.levers.map((l) => (
                      <tr key={l.what} className="border-b border-fj-line">
                        <td className="py-2.5">
                          {l.what}
                          {l.base && <small className="block text-xs text-fj-muted">As you entered it</small>}
                        </td>
                        <td className="py-2.5 text-right tabular-nums">{l.passed} of 4</td>
                        <td className="py-2.5 text-right tabular-nums">{l.mcPct} of 100</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-3 text-[13px] text-fj-muted">Each row changes one thing. Combining them helps more.</p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

