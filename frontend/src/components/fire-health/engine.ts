export type StyleKey = "cautious" | "balanced" | "growth" | "aggressive";

export interface Style {
  key: StyleKey;
  name: string;
  line: string;
  risky: number;
  bands: [number, number][];
  after: number;
}

export const STYLES: Style[] = [
  { key: "cautious", risky: 0, name: "Cautious", line: "Steady growth. Small falls.", bands: [[35, 45], [30, 40], [25, 35], [20, 30]], after: 20 },
  { key: "balanced", risky: 2, name: "Balanced", line: "Some growth, some safety.", bands: [[55, 65], [50, 60], [40, 50], [30, 40]], after: 30 },
  { key: "growth", risky: 5, name: "Growth", line: "Mostly stocks. Bigger swings.", bands: [[70, 80], [65, 75], [55, 65], [45, 55]], after: 40 },
  { key: "aggressive", risky: 10, name: "Aggressive", line: "Nearly all stocks. Deep falls on the way.", bands: [[90, 100], [85, 100], [75, 90], [65, 80]], after: 50 },
];

const stageOf = (yrs: number) => (yrs > 15 ? 0 : yrs > 10 ? 1 : yrs > 5 ? 2 : yrs > 0 ? 3 : 4);
export const styleBand = (st: Style, yrs: number): [number, number] =>
  stageOf(yrs) === 4 ? [st.after - 5, st.after + 5] : st.bands[stageOf(yrs)];
export const styleMid = (st: Style, yrs: number) => {
  const [lo, hi] = styleBand(st, yrs);
  return (lo + hi) / 2;
};
export const styleOf = (key: StyleKey | null) => STYLES.find((s) => s.key === key) ?? null;

export interface MarketHistoryResponse {
  years: { year: number; stock_price_return_pct: string; safe_return_pct: string; inflation_pct: string }[];
  dividend_yield_pct: string;
  sources: Record<string, string>;
}

export interface Hist {
  start: number;
  last: number;
  n: number;
  eq: number[];
  safe: number[];
  infl: number[];
  raw: { e: number; d: number }[];
  rawLog: { e: number; d: number };
  sources: Record<string, string>;
  dividend: number;
}

export function buildHist(m: MarketHistoryResponse): Hist {
  const rows = [...m.years].sort((a, b) => a.year - b.year);
  const dividend = Number(m.dividend_yield_pct);
  const eq = rows.map((r) => Number(r.stock_price_return_pct));
  const safe = rows.map((r) => Number(r.safe_return_pct));
  const infl = rows.map((r) => Number(r.inflation_pct));
  const raw = eq.map((e, i) => ({
    e: (1 + (e + dividend) / 100) / (1 + infl[i] / 100) - 1,
    d: (1 + safe[i] / 100) / (1 + infl[i] / 100) - 1,
  }));
  const n = rows.length;
  return {
    start: rows[0]?.year ?? 0,
    last: rows[n - 1]?.year ?? 0,
    n,
    eq,
    safe,
    infl,
    raw,
    rawLog: {
      e: raw.reduce((a, r) => a + Math.log(1 + r.e), 0) / Math.max(1, n),
      d: raw.reduce((a, r) => a + Math.log(1 + r.d), 0) / Math.max(1, n),
    },
    sources: m.sources,
    dividend,
  };
}

export interface Crash {
  name: string;
  year: number;
  shock?: number;
  desc: string;
}

export const CRASHES: Crash[] = [
  { name: "1990s slump", year: 1995, desc: "After the early 90s boom, Indian stocks fell and stayed weak for four years." },
  { name: "Dot-com crash", year: 2000, desc: "Tech stocks collapsed worldwide. Indian stocks fell two years in a row." },
  { name: "Global financial crisis", year: 2008, desc: "The Sensex lost about half its value in a single year." },
  { name: "Inflation squeeze", year: 2011, desc: "Stocks fell by about a quarter while prices rose about 9% a year." },
  { name: "COVID crash", year: 2020, shock: 0.38, desc: "Markets fell about 38% in weeks. We treat that as a full bad year, then follow real history." },
];

export const SIMS = 1000;

export type Repeat = "child" | "once" | "every" | "yearly";

export interface Goal {
  id: number;
  key: string;
  name: string;
  amount: number | null;
  repeat: Repeat;
  childAge?: number | null;
  atChildAge?: number | null;
  from?: number | null;
  to?: number | null;
  every?: number | null;
  extra: number;
  must: boolean;
}

export interface Plan {
  age: number;
  retireAge: number;
  expenses: number;
  savings: number;
  lifeAge: number;
  infl: number;
  eqRet: number;
  eqVol: number;
  debtRet: number;
  fee: number;
  glideTo: number;
  style: StyleKey | null;
  portfolio: number;
  eqShare: number;
  saveYr: number;
  spendYr: number;
}

export function rng(seed: number) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gauss(r: () => number) {
  let u = 0;
  let v = 0;
  while (u === 0) u = r();
  while (v === 0) v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function goalAges(g: Goal, p: Pick<Plan, "age">): number[] {
  if (g.repeat === "child") return [p.age + (g.atChildAge || 0) - (g.childAge || 0)];
  if (g.repeat === "once") return g.from == null ? [] : [g.from];
  if (g.from == null || g.to == null) return [];
  const step = g.repeat === "yearly" ? 1 : Math.max(1, g.every || 1);
  const out = [];
  for (let a = g.from; a <= g.to; a += step) out.push(a);
  return out;
}

export function goalCost(g: Goal, p: Pick<Plan, "age">, a: number) {
  return (g.amount || 0) * Math.pow(1 + (g.extra || 0) / 100, Math.max(0, a - p.age));
}

type Year = { e: number; d: number };

interface Sim extends Plan {
  mean: Year;
  sched: { gi: number; cost: number }[][];
  nGoals: number;
  hist: Year[];
}

export interface Run {
  path: number[];
  fail: number | null;
  goalFail: Uint8Array;
}

function buildSchedule(p: Plan, list: Goal[]) {
  const years = p.lifeAge - p.age;
  const s: { gi: number; cost: number }[][] = Array.from({ length: years }, () => []);
  list.forEach((g, gi) => {
    if (!((g.amount ?? 0) > 0)) return;
    goalAges(g, p).forEach((a) => {
      const y = a - p.age;
      if (y >= 0 && y < years) s[y].push({ gi, cost: goalCost(g, p, a) });
    });
  });
  return s;
}

export function shareAt(p: Plan, age: number) {
  const st = styleOf(p.style);
  if (st) {
    if (age < p.retireAge) return styleMid(st, p.retireAge - age) / 100;
    const from = styleMid(st, 1) / 100;
    const to = st.after / 100;
    const begin = Math.max(p.age, p.retireAge);
    const t = begin >= 70 ? 1 : Math.min(1, (age - begin) / (70 - begin));
    return from + (to - from) * t;
  }
  const start = Math.max(p.age, p.retireAge);
  const target = Math.min(p.eqShare, p.glideTo / 100);
  if (age <= start) return p.eqShare;
  const t = start >= 70 ? 1 : Math.min(1, (age - start) / (70 - start));
  return p.eqShare + (target - p.eqShare) * t;
}

function runPath(p: Sim, gen: (y: number, age: number) => Year): Run {
  const years = p.lifeAge - p.age;
  let b = p.portfolio;
  let fail: number | null = null;
  const path = [b];
  const goalFail = new Uint8Array(p.nGoals);
  for (let y = 0; y < years; y++) {
    const age = p.age + y;
    const r = gen(y, age);
    const s = shareAt(p, age);
    const g = 1 + s * r.e + (1 - s) * r.d - p.fee / 100;
    b = age < p.retireAge ? b * g + p.saveYr : b * g - p.spendYr;
    if (b <= 0) {
      b = 0;
      if (fail == null) fail = age + 1;
    }
    for (const it of p.sched[y]) {
      if (b >= it.cost) b -= it.cost;
      else {
        b = 0;
        goalFail[it.gi] = 1;
        if (fail == null) fail = age + 1;
      }
    }
    path.push(b);
  }
  return { path, fail, goalFail };
}

export type Bands = [number, number, number][];

function bandsOf(paths: number[][]): Bands {
  const q = (a: number[], x: number) => a[Math.floor(x * (a.length - 1))];
  return paths[0].map((_, i) => {
    const a = paths.map((pth) => pth[i]).sort((x, y) => x - y);
    return [q(a, 0.1), q(a, 0.5), q(a, 0.75)];
  });
}

function goalPcts(runs: Run[], n: number) {
  return Array.from({ length: n }, (_, gi) => Math.round((runs.filter((r) => !r.goalFail[gi]).length / runs.length) * 100));
}

export interface FanResult {
  pct: number;
  bands: Bands;
  medianFail: number | null;
  goals: number[];
}

function summarize(runs: Run[], p: Sim): FanResult {
  const ok = runs.filter((r) => r.fail == null).length;
  const fails = runs.filter((r) => r.fail != null).map((r) => r.fail as number).sort((a, b) => a - b);
  return {
    pct: Math.round((ok / runs.length) * 100),
    bands: bandsOf(runs.map((r) => r.path)),
    medianFail: fails.length ? fails[Math.floor(fails.length / 2)] : null,
    goals: goalPcts(runs, p.nGoals),
  };
}

function testMC(p: Sim) {
  const r = rng(42);
  const eqV = p.eqVol / 100;
  const runs = [];
  for (let s = 0; s < SIMS; s++) runs.push(runPath(p, () => ({ e: p.mean.e + eqV * gauss(r), d: p.mean.d + 0.05 * gauss(r) })));
  return summarize(runs, p);
}

function testSampling(p: Sim, n: number) {
  const r = rng(7);
  const years = p.lifeAge - p.age;
  const runs = [];
  for (let s = 0; s < SIMS; s++) {
    const seq: Year[] = [];
    while (seq.length < years) {
      const st = Math.floor(r() * n);
      for (let k = 0; k < 5; k++) seq.push(p.hist[(st + k) % n]);
    }
    runs.push(runPath(p, (y) => seq[y]));
  }
  return summarize(runs, p);
}

export interface ReplayRun extends Run {
  year: number;
}

export interface ReplayResult {
  runs: ReplayRun[];
  passed: number;
  pct: number;
  worst: ReplayRun | null;
  goals: number[];
}

function testReplay(p: Sim, hist: Hist): ReplayResult {
  const runs: ReplayRun[] = [];
  for (let s = 0; s < hist.n; s++) runs.push({ year: hist.start + s, ...runPath(p, (y) => p.hist[(s + y) % hist.n]) });
  const passed = runs.filter((r) => r.fail == null).length;
  const worst = runs.filter((r) => r.fail != null).sort((a, b) => (a.fail as number) - (b.fail as number))[0] || null;
  return { runs, passed, pct: Math.round((passed / hist.n) * 100), worst, goals: goalPcts(runs, p.nGoals) };
}

export interface CrashRun extends Crash, Run {
  startAge: number;
}

export interface CrashResult {
  runs: CrashRun[];
  survived: number;
  pct: number;
}

function testCrash(p: Sim, hist: Hist): CrashResult {
  const startAge = Math.max(p.age, p.retireAge);
  const runs = CRASHES.filter((c) => c.year >= hist.start && c.year <= hist.last).map((c) => {
    const s = c.year - hist.start;
    const run = runPath(p, (y, age) => {
      if (age < startAge) return p.mean;
      const k = age - startAge;
      if (c.shock && k === 0) return { e: (1 - c.shock) / 1.06 - 1, d: p.mean.d };
      return p.hist[(s + k) % hist.n];
    });
    return { ...c, ...run, startAge };
  });
  const survived = runs.filter((r) => r.fail == null).length;
  return { runs, survived, pct: Math.round((survived / Math.max(1, runs.length)) * 100) };
}

export interface TestResults {
  mc: FanResult;
  samp: FanResult;
  replay: ReplayResult;
  crash: CrashResult;
  list: number[];
  passed: number;
  goalPct: number[];
}

export function allTests(base: Plan, list: Goal[], hist: Hist): TestResults {
  const mean = { e: (base.eqRet - base.infl) / 100, d: (base.debtRet - base.infl) / 100 };
  const p: Sim = {
    ...base,
    mean,
    sched: buildSchedule(base, list),
    nGoals: list.length,
    hist: hist.raw.map((r) => ({
      e: Math.exp(Math.log(1 + r.e) - hist.rawLog.e + Math.log(1 + mean.e) - (base.eqVol / 100) ** 2 / 2) - 1,
      d: Math.exp(Math.log(1 + r.d) - hist.rawLog.d + Math.log(1 + mean.d) - 0.05 ** 2 / 2) - 1,
    })),
  };
  const mc = testMC(p);
  const samp = testSampling(p, hist.n);
  const replay = testReplay(p, hist);
  const crash = testCrash(p, hist);
  const listPct = [mc.pct, samp.pct, replay.pct, crash.pct];
  return {
    mc,
    samp,
    replay,
    crash,
    list: listPct,
    passed: listPct.filter((x) => x >= 80).length,
    goalPct: list.map((_, gi) => Math.round((mc.goals[gi] + samp.goals[gi]) / 2)),
  };
}

export function crashValue(hist: Hist, eqPct: number) {
  const i = 2008 - hist.start;
  return 1000000 * (1 + ((eqPct / 100) * hist.eq[i]) / 100 + ((1 - eqPct / 100) * hist.safe[i]) / 100);
}

export function money(n: number) {
  const a = Math.abs(n);
  if (a >= 1e7) return "₹" + (n / 1e7).toFixed(2).replace(/\.?0+$/, "") + " Cr";
  if (a >= 1e5) return "₹" + (n / 1e5).toFixed(1).replace(/\.0$/, "") + " L";
  return "₹" + Math.round(n).toLocaleString("en-IN");
}
