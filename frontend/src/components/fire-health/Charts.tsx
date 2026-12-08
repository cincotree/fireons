"use client";

import { gauss, goalAges, money, rng, type Goal, type Hist, type Plan, type TestResults } from "./engine";
import type { TestId } from "./model";

const GOOD = "#1C8A5E";
const BAD = "#CC4430";
const INK = "#111B33";

interface Series {
  vals: number[];
  color: string;
  w?: number;
  op?: number;
  year?: number;
}

function goalMarkers(p: Plan, goals: Goal[]) {
  const out = new Map<number, string>();
  goals.forEach((g) => {
    if (!((g.amount ?? 0) > 0)) return;
    goalAges(g, p).forEach((a, i) => {
      if (a < p.age || a >= p.lifeAge || (g.repeat === "yearly" && i > 0)) return;
      out.set(a, (out.has(a) ? out.get(a) + ", " : "") + g.name);
    });
  });
  return Array.from(out, ([age, name]) => ({ age, name }));
}

export function MoneyChart({
  p,
  goals,
  series,
  band,
  top: topIn,
  focusYear,
  label,
}: {
  p: Plan;
  goals: Goal[];
  series: Series[];
  band?: [number[], number[]];
  top?: number;
  focusYear?: number | null;
  label: string;
}) {
  const W = 760;
  const H = 230;
  const padL = 64;
  const padB = 26;
  const padT = 20;
  const padR = 8;
  const years = p.lifeAge - p.age;
  const top = topIn || Math.max(...series.flatMap((s) => s.vals)) * 1.05 || 1;
  const x = (i: number) => padL + ((W - padL - padR) * i) / years;
  const y = (v: number) => padT + (H - padT - padB) * (1 - Math.min(v, top) / top);
  const line = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const ri = p.retireAge - p.age;
  const step = years > 40 ? 10 : 5;
  const ordered = focusYear == null ? series : [...series.filter((s) => s.year !== focusYear), ...series.filter((s) => s.year === focusYear)];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label} className="block">
      {[0, 1, 2, 3].map((g) => {
        const v = (top * g) / 3;
        return (
          <g key={g}>
            <line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} stroke="#E3EEF2" />
            <text x={padL - 10} y={y(v) + 4} fontSize="11" fill="#7A879E" textAnchor="end">
              {money(v)}
            </text>
          </g>
        );
      })}
      {band && (
        <path
          d={`${line(band[1])}${band[0].slice().reverse().map((v, i) => `L${x(years - i)},${y(v)}`).join("")}Z`}
          fill="#2F8DB3"
          opacity="0.08"
        />
      )}
      {ri > 0 && ri < years && (
        <g>
          <line x1={x(ri)} x2={x(ri)} y1={padT} y2={H - padB} stroke="#9CC8D8" strokeDasharray="3 4" />
          <text x={x(ri) + 6} y={padT + 8} fontSize="11" fill="#4A5670">
            Stop working at {p.retireAge}
          </text>
        </g>
      )}
      {ordered.map((s, i) => {
        const dim = focusYear != null && s.year !== undefined && s.year !== focusYear;
        const focus = focusYear != null && s.year === focusYear;
        return (
          <path
            key={s.year ?? i}
            d={line(s.vals)}
            stroke={focus ? INK : s.color}
            strokeWidth={focus ? 2.4 : s.w || 1.5}
            opacity={dim ? 0.08 : focus ? 1 : s.op || 1}
            fill="none"
          />
        );
      })}
      {Array.from({ length: years + 1 }, (_, i) =>
        (p.age + i) % step === 0 ? (
          <text key={i} x={x(i)} y={H - 6} fontSize="11" fill="#7A879E" textAnchor="middle">
            {p.age + i}
          </text>
        ) : null,
      )}
      {goalMarkers(p, goals).map((m) => (
        <circle key={m.age} cx={x(m.age - p.age)} cy={H - padB} r="3.5" fill="#fff" stroke={INK} strokeWidth="1.5">
          <title>{`${m.name} at ${m.age}`}</title>
        </circle>
      ))}
    </svg>
  );
}

export function FanLegend() {
  const item = (color: string, text: string) => (
    <span className="inline-flex items-center gap-1.5">
      <i className="inline-block h-[3px] w-3.5 rounded" style={{ background: color }} />
      {text}
    </span>
  );
  return (
    <div className="mt-2 flex flex-wrap gap-4 text-[12.5px] text-fj-muted">
      {item(GOOD, "Good markets")}
      {item(INK, "Typical")}
      {item(BAD, "Bad markets")}
      <span className="inline-flex items-center gap-1.5">
        <i className="inline-block h-2 w-2 rounded-full border-[1.5px] border-fj-ink" />
        Goals
      </span>
    </div>
  );
}

function MiniBars({ vals, tint = [], h = 56 }: { vals: number[]; tint?: { from: number; to: number; color: string; op?: number }[]; h?: number }) {
  const W = vals.length * 10;
  const mid = h * 0.6;
  return (
    <svg viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" style={{ height: h }} className="block w-full" aria-hidden="true">
      {tint.map((t, i) => (
        <rect key={i} x={t.from * 10} y="0" width={(t.to - t.from) * 10} height={h} fill={t.color} opacity={t.op || 0.18} rx="3" />
      ))}
      <line x1="0" x2={W} y1={mid} y2={mid} stroke="#CFE4EB" vectorEffect="non-scaling-stroke" />
      {vals.map((v, i) => {
        const bh = Math.max(1, Math.min(Math.abs(v) * 0.35, v >= 0 ? mid - 2 : h - mid - 2));
        return <rect key={i} x={i * 10 + 2} width="6" y={v >= 0 ? mid - bh : mid} height={bh} fill={v >= 0 ? GOOD : BAD} opacity=".7" />;
      })}
    </svg>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-2 grid grid-cols-[92px_minmax(0,1fr)] items-center gap-2.5">
      <span className="text-xs text-fj-muted">{label}</span>
      <div>{children}</div>
    </div>
  );
}

const BLOCKS = ["#257de0", "#f47230", "#6a4ce2", "#00b894"];

export function Explainer({ id, res, p, hist }: { id: TestId | "score"; res: TestResults; p: Plan; hist: Hist }) {
  const axis = (
    <div className="mt-0.5 flex justify-between text-[11px] text-fj-muted">
      <span>{hist.start}</span>
      <span>{hist.start + 15}</span>
      <span>{hist.start + 30}</span>
      <span>{hist.last}</span>
    </div>
  );
  const note = (t: string) => <p className="mt-2.5 text-xs text-fj-muted">{t}</p>;
  const P = ({ b, children }: { b?: string; children: React.ReactNode }) => (
    <p className="mb-3 text-sm leading-relaxed text-fj-muted">
      {b && <b className="font-semibold text-fj-ink">{b} </b>}
      {children}
    </p>
  );
  let text: React.ReactNode = null;
  let vis: React.ReactNode = null;
  if (id === "mc") {
    const fut = [1, 2, 3].map((i) => {
      const r = rng(100 + i);
      return Array.from({ length: 25 }, () => Math.round(p.eqRet + p.eqVol * gauss(r)));
    });
    text = (
      <>
        <P b="What it does.">
          We make up 1,000 possible futures. Each year&apos;s return is picked at random around a long-run average, about {p.eqRet}% a year for
          stocks, with swings of about {p.eqVol}%.
        </P>
        <P b="Why.">Nobody knows which years will be good or bad. Trying many orders shows how often your plan survives.</P>
        <P b="Your result.">
          Your money lasts in <b className="text-fj-ink">{res.mc.pct} of 100</b> futures. A pass is 80 or more.
        </P>
        <P>The made-up years can be gentler or harsher than anything India has seen. The next test uses only real years.</P>
      </>
    );
    vis = (
      <>
        {fut.map((f, i) => (
          <Row key={i} label={`Future ${i + 1}`}>
            <MiniBars vals={f} />
          </Row>
        ))}
        {note("Each bar is one year: green up, red down. And 997 more futures like these.")}
      </>
    );
  } else if (id === "samp") {
    const starts = [2003, 1991, 2008, 1985].filter((y) => y >= hist.start && y + 4 <= hist.last);
    const fut = starts.flatMap((y) => hist.eq.slice(y - hist.start, y - hist.start + 5));
    text = (
      <>
        <P b="What it does.">
          We cut India&apos;s real market history, {hist.start} to {hist.last}, into 5-year stretches. Then we shuffle them into 1,000 new futures.
        </P>
        <P b="Why 5 years.">A crash stays next to the recovery that really came after it, so the futures behave like real markets do.</P>
        <P b="How it differs.">Random futures can invent years. This test only uses years that really happened, in new orders.</P>
        <P b="Your result.">
          Your money lasts in <b className="text-fj-ink">{res.samp.pct} of 100</b> futures. A pass is 80 or more.
        </P>
      </>
    );
    vis = (
      <>
        <Row label="India's real years">
          <MiniBars vals={hist.eq} tint={starts.map((y, i) => ({ from: y - hist.start, to: y - hist.start + 5, color: BLOCKS[i] }))} />
          {axis}
        </Row>
        <p className="mb-2.5 ml-[102px] text-xs text-fj-muted">↓ Pick 5-year stretches at random, then line them up</p>
        <Row label="One future">
          <MiniBars vals={fut} tint={starts.map((_, i) => ({ from: i * 5, to: i * 5 + 5, color: BLOCKS[i] }))} />
          <div className="mt-1 flex text-[11px] font-semibold">
            {starts.map((y, i) => (
              <span key={y} className="flex-1 text-center" style={{ color: BLOCKS[i] }}>
                {y} to {String(y + 4).slice(2)}
              </span>
            ))}
          </div>
        </Row>
        {note("And 999 more futures, each a different shuffle.")}
      </>
    );
  } else if (id === "replay") {
    const from = 2008 - hist.start;
    text = (
      <>
        <P b="What it does.">
          We pretend you stopped working in {hist.start}, then in {hist.start + 1}, and so on to {hist.last}. That&apos;s {hist.n} runs, each living
          through real years in their real order.
        </P>
        <P b="When history runs out,">we loop back to {hist.start} and keep going.</P>
        <P b="Your result.">
          Your plan worked in <b className="text-fj-ink">{res.replay.passed} of {hist.n}</b> start years. A pass is 80% of them.
        </P>
      </>
    );
    vis = (
      <>
        <Row label="Start in 2008">
          <MiniBars vals={hist.eq} tint={[{ from, to: hist.n, color: "#257de0" }, { from: 0, to: from, color: "#257de0", op: 0.07 }]} />
          {axis}
        </Row>
        {note(`Your plan lives through 2008, 2009, 2010 and on, then loops back to ${hist.start}. We repeat this for every start year.`)}
      </>
    );
  } else if (id === "crash") {
    text = (
      <>
        <P b="What it does.">We hit your plan with each of India&apos;s worst crashes in the year you stop working, the worst possible timing.</P>
        <P b="Why it hurts most then.">You start selling investments to live on just as prices fall, and what you sell low can&apos;t recover.</P>
        <P b="Your result.">
          Your plan survived <b className="text-fj-ink">{res.crash.survived} of {res.crash.runs.length}</b> crashes. A pass is 4 or more.
        </P>
      </>
    );
    vis = (
      <>
        <svg viewBox="0 0 420 150" className="h-auto w-full" aria-hidden="true">
          <path d="M10 120 C 90 110, 150 80, 210 50" fill="none" stroke="#9CC8D8" strokeWidth="2.5" strokeDasharray="5 4" />
          <path d="M210 50 L 232 108 C 270 112, 300 90, 340 78 S 400 60, 412 56" fill="none" stroke={BAD} strokeWidth="2.5" />
          <line x1="210" x2="210" y1="20" y2="140" stroke={INK} strokeWidth="1" />
          <text x="16" y="140" fontSize="12" fill="#4A5670">Average growth while you work</text>
          <text x="216" y="30" fontSize="12" fill="#4A5670">You stop at {p.retireAge}</text>
          <text x="238" y="128" fontSize="12" fill={BAD}>Crash, then what really followed</text>
        </svg>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {res.crash.runs.map((c) => (
            <span key={c.name} className="rounded-full border border-fj-line bg-white px-2.5 py-0.5 text-xs">
              {c.name} <i className="not-italic text-fj-muted">{c.year}</i>
            </span>
          ))}
        </div>
      </>
    );
  }
  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
      <div>{text}</div>
      <div className="rounded-lg border border-fj-line bg-fj-bg p-4">{vis}</div>
    </div>
  );
}
