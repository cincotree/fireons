"use client";

import { useState } from "react";
import Link from "next/link";
import { money, STYLES, styleBand, styleMid, type Goal, type Hist, type Plan, type StyleKey, type TestResults } from "./engine";
import { FanLegend, MoneyChart } from "./Charts";
import { JOBS, TESTS, TYPES, jobOf, sumOf, typeOf, type Check, type Cover, type Milestone, type Mix, type Money, type Piece, type TestId } from "./model";

const tone = { good: "text-fj-pos", warn: "text-[#B26B00]", bad: "text-fj-neg", mut: "text-fj-muted" } as const;

export function QHelp({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="ml-2 inline-flex h-5 w-5 items-center justify-center rounded-full border border-fj-line bg-white align-[2px] text-xs font-semibold text-fj-muted hover:border-fj-mist hover:text-fj-ink"
    >
      ?
    </button>
  );
}

function How({ text, p }: { text: string; p: Plan }) {
  const st = STYLES.find((s) => s.key === p.style);
  const mixLine = st
    ? `We assume you follow your ${st.name} style: about ${styleMid(st, p.retireAge - p.age)}% in growth now, easing to ${st.after}% after you stop working.`
    : `We use your current mix, ${Math.round(p.eqShare * 100)}% in growth, easing to 50% by 70 after you stop. Pick a risk style to test against it instead.`;
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-fj-accent-deep">How this works</summary>
      <p className="mt-2 text-fj-muted">
        {text} From {Math.max(p.age, p.retireAge)} we take out {money(p.expenses)} a month, rising with prices, plus your goals. We assume stocks grow{" "}
        {p.eqRet}% a year on average, prices rise {p.infl}%, and fees and taxes cost {p.fee}%. {mixLine}
      </p>
    </details>
  );
}

const testWord = (v: number): [keyof typeof tone, string] => (v >= 80 ? ["good", "Passed"] : v >= 50 ? ["warn", "Shaky"] : ["bad", "Failed"]);

export function TestsPanel({
  res,
  p,
  goals,
  hist,
  onExplain,
  onYears,
}: {
  res: TestResults;
  p: Plan;
  goals: Goal[];
  hist: Hist;
  onExplain: (id: TestId) => void;
  onYears: () => void;
}) {
  const [active, setActive] = useState<TestId>("mc");
  const [hover, setHover] = useState<number | null>(null);
  const val = {
    mc: `${res.mc.pct} of 100`,
    samp: `${res.samp.pct} of 100`,
    replay: `${res.replay.passed} of ${hist.n}`,
    crash: `${res.crash.survived} of ${res.crash.runs.length}`,
  };
  const pct = { mc: res.mc.pct, samp: res.samp.pct, replay: res.replay.pct, crash: res.crash.pct };
  const name = TESTS.find((t) => t.id === active)!.name;
  let body: React.ReactNode;
  if (active === "mc" || active === "samp") {
    const r = res[active];
    const ri = Math.max(0, Math.min(p.retireAge - p.age, p.lifeAge - p.age));
    body = (
      <>
        <p className="mb-3 text-sm text-fj-muted">
          {active === "mc"
            ? "Also called Monte Carlo. We tried 1,000 futures, each with its own run of good and bad years."
            : "Also called historical sampling. We built 1,000 futures from real Indian years, in 5-year chunks."}
        </p>
        <MoneyChart
          p={p}
          goals={goals}
          label="Money by age in good, typical and bad markets"
          series={[
            { vals: r.bands.map((b) => b[2]), color: "#1C8A5E" },
            { vals: r.bands.map((b) => b[1]), color: "#111B33", w: 2 },
            { vals: r.bands.map((b) => b[0]), color: "#CC4430" },
          ]}
          band={[r.bands.map((b) => b[0]), r.bands.map((b) => b[2])]}
        />
        <FanLegend />
        <p className="mt-3 text-[15px]" data-testid="fan-says">
          Your money lasted to {p.lifeAge} in <b>{r.pct} of 100</b> futures. In a typical one you&apos;d have {money(r.bands[ri][1])} when you stop
          working and {money(r.bands[r.bands.length - 1][1])} at {p.lifeAge}.
          {r.medianFail ? ` When it fails, money usually runs out around ${r.medianFail}.` : ""}
        </p>
        <How
          p={p}
          text={
            active === "mc"
              ? "Each year's stock and deposit returns were drawn at random around the long-run averages."
              : `Each future strings together 5-year stretches from ${hist.start} to ${hist.last}, so a crash is followed by the recovery that really came after it.`
          }
        />
      </>
    );
  } else if (active === "replay") {
    const r = res.replay;
    const bad = r.runs.filter((x) => x.fail != null);
    const top = r.runs.map((x) => Math.max(...x.path)).sort((a, b) => a - b)[Math.floor(hist.n * 0.75)] * 1.05;
    const yearText = (i: number) => {
      const x = r.runs[i];
      return x.fail == null ? `${x.year}: lasted to ${p.lifeAge}, ${money(x.path[x.path.length - 1])} left` : `${x.year}: ran out at ${x.fail}`;
    };
    body = (
      <>
        <p className="mb-3 text-sm text-fj-muted">
          Also called a backtest. Your plan, started in each year from {hist.start} to {hist.last}.
        </p>
        <MoneyChart
          p={p}
          goals={goals}
          top={top}
          label="Money by age for each start year"
          focusYear={hover == null ? null : r.runs[hover].year}
          series={r.runs.map((x) => (x.fail == null ? { vals: x.path, color: "#1C8A5E", w: 1, op: 0.3, year: x.year } : { vals: x.path, color: "#CC4430", w: 1.2, op: 0.7, year: x.year }))}
        />
        <div className="mt-2 flex items-center justify-between gap-3 text-[13px]">
          <span className={hover == null ? "text-fj-muted" : "font-medium text-fj-ink"}>
            {hover == null ? "Each bar is a start year. Hover to see it in the chart." : `Starting in ${yearText(hover)}`}
          </span>
          <button type="button" onClick={onYears} className="font-medium text-fj-accent-deep hover:underline">
            {bad.length ? `See the ${bad.length} failed year${bad.length > 1 ? "s" : ""}` : "See all years"}
          </button>
        </div>
        <div className="mt-1.5 grid gap-[2px]" style={{ gridTemplateColumns: `repeat(${hist.n},1fr)` }}>
          {r.runs.map((x, i) => (
            <button
              key={x.year}
              type="button"
              aria-label={yearText(i)}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onBlur={() => setHover(null)}
              onClick={onYears}
              className={`h-5 rounded-[2px] ${x.fail != null ? "bg-fj-neg" : "bg-fj-pos/40"} ${hover === i ? "outline outline-2 outline-fj-ink" : ""}`}
            />
          ))}
        </div>
        <div className="mt-1 grid text-[11px] text-fj-muted" style={{ gridTemplateColumns: `repeat(${hist.n},1fr)` }}>
          {r.runs.map((x, i) =>
            x.year % 10 === 0 ? (
              <span key={x.year} style={{ gridColumn: `${i + 1} / span 5` }}>
                {x.year}
              </span>
            ) : null,
          )}
        </div>
        <p className="mt-3 text-[15px]">
          Worked in <b>{r.passed} of {hist.n}</b> start years.
          {r.worst ? ` The worst was ${r.worst.year}: money ran out at ${r.worst.fail}.` : " Even starting just before the worst crashes."}
        </p>
        <How p={p} text={`We replayed the real order of good and bad years India had, from each start year. When history ran out, we looped back to ${hist.start}.`} />
      </>
    );
  } else {
    const r = res.crash;
    body = (
      <>
        <p className="mb-3 text-sm text-fj-muted">One of India&apos;s worst crashes hits the year you stop working.</p>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-fj-line text-left text-xs text-fj-muted">
              <th className="py-2 font-medium">Crash</th>
              <th className="py-2 font-medium">Year</th>
              <th className="py-2 text-right font-medium">Result</th>
            </tr>
          </thead>
          <tbody>
            {r.runs.map((c) => (
              <tr key={c.name} className="border-b border-fj-line align-top">
                <td className="py-2.5 pr-3">
                  {c.name}
                  <small className="block text-xs text-fj-muted">{c.desc}</small>
                </td>
                <td className="py-2.5">{c.year}</td>
                <td className={`py-2.5 text-right font-medium ${c.fail == null ? "text-fj-pos" : "text-fj-neg"}`}>
                  {c.fail == null ? `Lasts to ${p.lifeAge}` : `Runs out at ${c.fail}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-[15px]">
          Survived <b>{r.survived} of {r.runs.length}</b>. A fall right after you stop working hurts most, because you sell investments while prices are
          low.{r.survived < r.runs.length ? " One to two years of expenses in cash at that point softens it." : ""}
        </p>
        <How p={p} text={`Until you stop working we assume average growth. From age ${r.runs[0]?.startAge} we apply each crash and the years that really followed it.`} />
      </>
    );
  }
  return (
    <div>
      <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-fj-line bg-white md:grid-cols-4" data-testid="test-stats">
        {TESTS.map((t, i) => {
          const [c, w] = testWord(pct[t.id]);
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActive(t.id)}
              aria-pressed={active === t.id}
              className={`px-4 py-3.5 text-left hover:bg-fj-bg ${i ? "border-l border-fj-line" : ""} ${active === t.id ? "shadow-[inset_0_-2px_0_#111B33]" : ""}`}
            >
              <div className="text-[13px] text-fj-muted">{t.name}</div>
              <b className="my-0.5 block text-[22px] font-semibold tracking-tight tabular-nums">{val[t.id]}</b>
              <div className={`text-xs font-semibold ${tone[c]}`}>{w}</div>
            </button>
          );
        })}
      </div>
      <div className="mt-6">
        <h4 className="mb-1 text-base font-semibold">
          {name}
          <QHelp label="How this test works" onClick={() => onExplain(active)} />
        </h4>
        {body}
      </div>
    </div>
  );
}

function TypeBar({ pieces, scale }: { pieces: Piece[]; scale?: number }) {
  const parts: { t: (typeof TYPES)[number]; v: number }[] = [];
  JOBS.forEach((j) =>
    TYPES.forEach((t) => {
      const v = sumOf(pieces.filter((h) => h.type === t.k && jobOf(h) === j.k));
      if (v > 0) parts.push({ t, v });
    }),
  );
  const total = scale || sumOf(pieces);
  return (
    <>
      {parts.map(({ t, v }) => {
        const pct = (v / total) * 100;
        return (
          <div
            key={t.k + v}
            title={`${t.name} ${money(v)}`}
            className={`overflow-hidden whitespace-nowrap rounded-[3px] font-semibold tabular-nums ${scale ? "h-2.5 flex-none" : "pl-1.5 text-xs leading-7"}`}
            style={{ ...(scale ? { width: `${pct}%` } : { flex: pct }), background: t.color, color: t.ink, minWidth: 3 }}
          >
            {!scale && pct >= 4 ? `${Math.round(pct)}%` : ""}
          </div>
        );
      })}
    </>
  );
}

export function MixPanel({ m, mix, style, onStyle }: { m: Money; mix: Mix; style: StyleKey | null; onStyle: (s: StyleKey) => void }) {
  const [own, setOwn] = useState(false);
  if (!mix.ready) return <p className="py-10 text-center text-fj-muted">Add your age and when you want to stop working.</p>;
  const hs = m.pieces;
  const present = TYPES.filter((t) => hs.some((h) => h.type === t.k));
  const top = mix.issues[0];
  const shown = JOBS.filter((j) => mix.jobs[j.k].val > 0 || ["growth", "stability", "protection"].includes(j.k));
  const byAccount = new Map<string, { name: string; value: number; types: Set<string> }>();
  hs.forEach((h) => {
    const e = byAccount.get(h.accountId) ?? { name: h.name, value: 0, types: new Set<string>() };
    e.value += h.value;
    e.types.add(JOBS.find((j) => j.k === jobOf(h))!.name);
    byAccount.set(h.accountId, e);
  });
  return (
    <div className="space-y-3" data-testid="mix-panel">
      <div className="rounded-lg border border-fj-line bg-white p-5">
        <div className="flex h-7 gap-[2px]">
          <TypeBar pieces={hs} />
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-[13px] text-fj-muted">
          {present.map((t) => (
            <span key={t.k} className="inline-flex items-center">
              <i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: t.color }} />
              {t.name} <b className="ml-1 font-semibold text-fj-ink tabular-nums">{money(sumOf(hs.filter((h) => h.type === t.k)))}</b>
            </span>
          ))}
        </div>
      </div>
      <div className="rounded-lg border border-fj-line bg-white p-5">
        <div className="mb-2 flex flex-wrap items-center gap-3 text-[13px]">
          <span className="text-fj-muted">Compare with</span>
          <div role="radiogroup" aria-label="Risk style" className="inline-flex gap-0.5 rounded-full border border-fj-line p-0.5">
            {STYLES.map((s) => {
              const [lo, hi] = styleBand(s, mix.yrs);
              return (
                <button
                  key={s.key}
                  type="button"
                  role="radio"
                  aria-checked={style === s.key}
                  onClick={() => onStyle(s.key)}
                  title={`${s.line} Growth ${lo} to ${hi}%.`}
                  className={`relative rounded-full px-3.5 py-1 text-[12.5px] font-medium ${style === s.key ? "bg-fj-ink text-fj-bg" : "text-fj-muted hover:text-fj-ink"}`}
                >
                  {s.name}
                  {s.key === mix.nearest.key && <em className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-fj-accent" title="Closest to your mix" />}
                </button>
              );
            })}
          </div>
        </div>
        {shown.map((j, idx) => {
          const mine = hs.filter((h) => jobOf(h) === j.k);
          const pct = mix.jobs[j.k].pct;
          const tg = mix.targets?.[j.k];
          const over = tg ? (pct > tg[1] + 0.5 ? Math.round(pct - tg[1]) : pct < tg[0] - 0.5 ? -Math.round(tg[0] - pct) : 0) : null;
          const types = Array.from(new Set(mine.map((h) => typeOf(h.type).name))).join(", ") || "Nothing yet";
          return (
            <div key={j.k} className={`grid grid-cols-[150px_1fr_70px_64px] items-center gap-3.5 py-2.5 ${idx ? "border-t border-fj-line" : ""}`}>
              <div className="min-w-0">
                <b className="block text-sm font-semibold">{j.name}</b>
                <small className="block truncate text-xs text-fj-muted">{types}</small>
              </div>
              <div className="relative h-[22px] rounded bg-fj-bg">
                {tg && (
                  <div
                    className="absolute bottom-0 top-0 border-x-[1.5px] border-fj-accent/60 bg-fj-accent/15"
                    style={{ left: `${tg[0]}%`, width: `${Math.max(1, tg[1] - tg[0])}%` }}
                  />
                )}
                <div className="absolute left-0 top-1.5 flex w-full gap-[2px]">
                  <TypeBar pieces={mine} scale={j.k === "illiquid" ? mix.all : mix.total} />
                </div>
              </div>
              <div className="text-right text-sm font-semibold tabular-nums">
                {Math.round(pct)}%
                <small className="block text-[11px] font-normal text-fj-muted">{tg ? (tg[0] ? `${tg[0]} to ${tg[1]}%` : `up to ${tg[1]}%`) : ""}</small>
              </div>
              <div className="text-right text-xs font-semibold">
                {over == null ? "" : over === 0 ? <span className="text-fj-pos">In range</span> : <span className="text-[#B26B00]">{`${over > 0 ? "+" : ""}${over}%`}</span>}
              </div>
            </div>
          );
        })}
        <div className="mt-2.5 flex flex-wrap items-center gap-2.5 border-t border-fj-line pt-3 text-[13px]" data-testid="mix-verdict">
          {!mix.st ? (
            <span className="text-fj-muted">Pick a style to compare</span>
          ) : top ? (
            <>
              <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-xs font-semibold text-[#B26B00]">{top.text}</span>
              <span className="text-fj-muted">{top.hint}</span>
              {mix.issues.length > 1 && <span className="text-fj-muted">+{mix.issues.length - 1} more</span>}
            </>
          ) : (
            <span className="rounded-full bg-[#DCF5E9] px-2.5 py-0.5 text-xs font-semibold text-fj-pos">Matches {mix.st.name}</span>
          )}
        </div>
      </div>
      <p className="text-[13px] text-fj-muted">
        Own property, crypto or anything else we can&apos;t see?{" "}
        <Link href="/networth#balance-sheet" className="font-medium text-fj-accent-deep hover:underline">
          Add it in Net Worth
        </Link>
      </p>
      <details open={own} onToggle={(e) => setOwn((e.target as HTMLDetailsElement).open)}>
        <summary className="cursor-pointer py-1.5 text-sm font-semibold">
          What you own <span className="ml-1.5 text-[13px] font-normal text-fj-muted">{byAccount.size} holdings</span>
        </summary>
        <div className="mt-1">
          {Array.from(byAccount.values())
            .sort((a, b) => b.value - a.value)
            .map((h, i) => (
              <div key={i} className="flex items-center gap-3 border-t border-fj-line py-1.5 text-sm">
                <span className="min-w-0 flex-1 truncate">{h.name}</span>
                <small className="text-xs text-fj-muted">{Array.from(h.types).join(", ")}</small>
                <b className="w-20 text-right font-medium tabular-nums">{money(h.value)}</b>
              </div>
            ))}
          {m.notCounted.map((n) => (
            <div key={n.account_id} className="flex items-center gap-3 border-t border-fj-line py-1.5 text-sm text-fj-muted">
              <span className="min-w-0 flex-1 truncate">{n.label}</span>
              <small className="text-xs">Not counted: {n.reason}</small>
              <b className="w-20 text-right font-medium tabular-nums">{money(Number(n.value))}</b>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}

export function HealthPanel({ checks, income, onIncome }: { checks: Check[]; income: number | null; onIncome: (v: number) => void }) {
  const [draft, setDraft] = useState("");
  return (
    <div data-testid="health-panel">
      <h4 className="mb-1 text-base font-semibold">Portfolio health</h4>
      <p className="mb-2 text-sm text-fj-muted">The basics that keep a FIRE plan on track, whatever the markets do.</p>
      {checks.map((c) => (
        <div key={c.name} className="grid grid-cols-[1fr_auto] gap-x-4 border-t border-fj-line py-3">
          <span className="text-[15px] font-medium">{c.name}</span>
          <span className={`text-right text-[15px] font-semibold tabular-nums ${tone[c.cls]}`}>{c.val}</span>
          <span className="col-span-2 mt-0.5 text-sm text-fj-muted">{c.why}</span>
        </div>
      ))}
      {income == null && (
        <div className="grid grid-cols-[1fr_auto] gap-x-4 border-t border-fj-line py-3">
          <span className="text-[15px] font-medium">Savings rate</span>
          <span className="text-right text-[15px] font-semibold text-fj-muted">Needs your income</span>
          <span className="col-span-2 mt-0.5 text-sm text-fj-muted">Your monthly take-home pay. It stays in this browser and is only used for this check.</span>
          <form
            className="col-span-2 mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const v = Number(draft);
              if (v > 0) onIncome(v);
            }}
          >
            <input
              type="number"
              aria-label="Monthly income"
              placeholder="e.g. 200000"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="h-9 flex-1 rounded-[2px] border border-fj-line bg-white px-3 text-sm"
            />
            <button type="submit" className="h-9 rounded-[2px] bg-fj-ink px-4 text-sm font-medium text-white">
              Add
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

export function MilesPanel({ miles, p, onRemove }: { miles: Milestone[]; p: Plan | null; onRemove: () => void }) {
  if (!p || !miles.length) return <p className="py-10 text-center text-fj-muted">Add your monthly investment on the left to see your milestones.</p>;
  const pos = [12.5, 37.5, 62.5, 87.5];
  const done = miles.filter((m) => m.at === "now").length;
  const next = miles[done];
  let fill = done ? pos[done - 1] : 0;
  if (next) fill += (pos[done] - fill) * Math.min(1, p.portfolio / next.amt);
  return (
    <div data-testid="miles-panel">
      <h4 className="mb-1 text-base font-semibold">Milestones</h4>
      <p className="text-sm text-fj-muted">Common steps on the way to FIRE, in today&apos;s money. They don&apos;t change your score.</p>
      <div className="relative mx-2 mt-9 h-1.5 rounded bg-fj-line">
        <div className="absolute inset-y-0 left-0 rounded bg-fj-accent" style={{ width: `${fill}%` }} />
        {miles.map((m, i) => (
          <i
            key={m.name}
            className={`absolute top-1/2 -ml-1.5 -mt-1.5 h-3 w-3 rounded-full border-2 ${m.at === "now" ? "border-fj-accent bg-fj-accent" : "border-fj-mist bg-white"}`}
            style={{ left: `${pos[i]}%` }}
          />
        ))}
        <span className="absolute -top-6 -translate-x-1/2 whitespace-nowrap text-[11px] font-semibold text-fj-accent-deep" style={{ left: `${Math.max(4, fill)}%` }}>
          You, {money(p.portfolio)}
        </span>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-2.5 md:grid-cols-4">
        {miles.map((m) => (
          <div key={m.name} className={`rounded-lg border bg-white p-3.5 ${m.at === "now" ? "border-fj-accent" : "border-fj-line"}`}>
            <b className="block text-sm font-semibold">{m.name}</b>
            <div className="my-0.5 text-lg font-semibold tabular-nums">{money(m.amt)}</div>
            <em className={`block text-xs font-semibold not-italic ${m.at === "now" ? "text-fj-pos" : "text-fj-muted"}`}>
              {m.at === "now" ? "Reached" : m.at ? `Around ${m.at}` : `Not by ${p.retireAge}`}
            </em>
            <p className="mt-2 text-xs leading-relaxed text-fj-muted">{m.what}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[13px] text-fj-muted">
        Ages come from the typical future in Random futures. &quot;You can stop at&quot; comes later because it also needs your plan to survive bad markets.
      </p>
      <button type="button" onClick={onRemove} className="mt-5 text-[13px] text-fj-muted hover:text-fj-ink">
        Remove this view
      </button>
    </div>
  );
}

export function CoverPanel({ cover, checks, onChange, onRemove }: { cover: Cover; checks: Check[]; onChange: (c: Cover) => void; onRemove: () => void }) {
  const num = (v: string) => (v === "" ? null : Number(v));
  const field = "h-10 w-full rounded-[2px] border border-fj-line bg-white px-3 text-[15px]";
  return (
    <div data-testid="cover-panel">
      <h4 className="mb-1 text-base font-semibold">Insurance cover</h4>
      <p className="mb-4 text-sm text-fj-muted">
        Keeps one bad event, an illness or the worst case, from undoing your plan. It counts in your score once you fill it in, and stays in this browser.
      </p>
      <div className="grid items-start gap-7 md:grid-cols-[300px_minmax(0,1fr)]">
        <div className="space-y-4">
          <label className="block text-sm font-medium">
            Health cover of your own
            <input type="number" step={100000} placeholder="0 if none" value={cover.health ?? ""} onChange={(e) => onChange({ ...cover, health: num(e.target.value) })} className={`${field} mt-1.5`} />
            <span className="mt-1 block text-xs font-normal text-fj-muted">Not from your employer. That stops when you stop working.</span>
          </label>
          <label className="block text-sm font-medium">
            Does anyone depend on your income?
            <select value={cover.deps ?? ""} onChange={(e) => onChange({ ...cover, deps: (e.target.value || null) as Cover["deps"] })} className={`${field} mt-1.5`}>
              <option value="">Pick one</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </label>
          {cover.deps === "yes" && (
            <label className="block text-sm font-medium">
              Term life cover
              <input type="number" step={500000} placeholder="0 if none" value={cover.life ?? ""} onChange={(e) => onChange({ ...cover, life: num(e.target.value) })} className={`${field} mt-1.5`} />
            </label>
          )}
        </div>
        <div>
          {checks
            .filter((c) => c.name === "Health cover" || c.name === "Life cover")
            .map((c) => (
              <div key={c.name} className="grid grid-cols-[1fr_auto] gap-x-4 border-t border-fj-line py-3">
                <span className="text-[15px] font-medium">{c.name}</span>
                <span className={`text-right text-[15px] font-semibold ${tone[c.cls]}`}>{c.val}</span>
                <span className="col-span-2 mt-0.5 text-sm text-fj-muted">{c.why}</span>
              </div>
            ))}
        </div>
      </div>
      <button type="button" onClick={onRemove} className="mt-5 text-[13px] text-fj-muted hover:text-fj-ink">
        Remove this view
      </button>
    </div>
  );
}

