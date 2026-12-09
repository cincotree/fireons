import {
  allTests,
  goalAges,
  goalCost,
  money,
  STYLES,
  styleBand,
  styleOf,
  type Goal,
  type Hist,
  type Plan,
  type Style,
  type StyleKey,
  type TestResults,
} from "./engine";

export interface Investment {
  account_id: string;
  label: string;
  value: string;
  as_of: string;
  parts: Record<string, string>;
  listed: boolean;
  lock_age: number | null;
  fund_category: string | null;
  needs_type: boolean;
}

export interface BalanceLine {
  account_id: string;
  label: string;
  value: string;
  as_of: string;
}

export interface PortfolioResponse {
  currency: string;
  investments: Investment[];
  cash: BalanceLine[];
  loans: BalanceLine[];
  not_counted: (BalanceLine & { reason: string })[];
  excluded_count: number;
  fund_categories: string[];
}

export type TypeKey = "in" | "intl" | "re" | "debt" | "ret" | "gold" | "crypto" | "other";
export type JobKey = "growth" | "stability" | "protection" | "risky" | "illiquid";

export const TYPES: { k: TypeKey; name: string; job: JobKey; color: string; ink: string }[] = [
  { k: "in", name: "Indian stocks", job: "growth", color: "#257de0", ink: "#fff" },
  { k: "intl", name: "International stocks", job: "growth", color: "#f47230", ink: "#18181b" },
  { k: "re", name: "Real estate", job: "growth", color: "#6a4ce2", ink: "#fff" },
  { k: "debt", name: "Debt", job: "stability", color: "#00b894", ink: "#18181b" },
  { k: "ret", name: "Retirement accounts", job: "stability", color: "#008a17", ink: "#fff" },
  { k: "gold", name: "Gold and silver", job: "protection", color: "#f2a600", ink: "#18181b" },
  { k: "crypto", name: "Crypto", job: "risky", color: "#ee7fac", ink: "#18181b" },
  { k: "other", name: "Other", job: "risky", color: "#a1a1aa", ink: "#18181b" },
];

export const JOBS: { k: JobKey; name: string }[] = [
  { k: "growth", name: "Growth" },
  { k: "stability", name: "Stability" },
  { k: "protection", name: "Protection" },
  { k: "risky", name: "High risk" },
  { k: "illiquid", name: "Hard to sell" },
];

export const typeOf = (k: TypeKey) => TYPES.find((t) => t.k === k)!;

export interface Piece {
  accountId: string;
  name: string;
  type: TypeKey;
  value: number;
  listed: boolean;
  lockAge: number | null;
  asOf: string;
}

export const jobOf = (h: Piece): JobKey => (h.type === "re" && !h.listed ? "illiquid" : typeOf(h.type).job);
export const sumOf = (xs: { value: number }[]) => xs.reduce((a, x) => a + x.value, 0);

export interface Money {
  pieces: Piece[];
  cash: number;
  loans: number;
  equity: number;
  debt: number;
  illiquid: number;
  locked: number;
  untyped: Investment[];
  stale: string[];
  notCounted: (BalanceLine & { reason: string })[];
  excluded: number;
}

const DAY = 86400000;

export function moneyOf(p: PortfolioResponse, today = new Date()): Money {
  const pieces: Piece[] = [];
  p.investments
    .filter((i) => !i.needs_type)
    .forEach((i) =>
      Object.entries(i.parts).forEach(([type, share]) =>
        pieces.push({
          accountId: i.account_id,
          name: i.label,
          type: type as TypeKey,
          value: Number(i.value) * Number(share),
          listed: i.listed,
          lockAge: i.lock_age,
          asOf: i.as_of,
        }),
      ),
    );
  const by = (j: JobKey) => sumOf(pieces.filter((h) => jobOf(h) === j));
  const all = [...p.investments, ...p.cash, ...p.loans];
  const stale = all.filter((l) => today.getTime() - new Date(l.as_of).getTime() > 90 * DAY).map((l) => l.label);
  return {
    pieces,
    cash: p.cash.reduce((a, l) => a + Number(l.value), 0),
    loans: p.loans.reduce((a, l) => a + Number(l.value), 0),
    equity: by("growth") + by("risky"),
    debt: by("stability") + by("protection"),
    illiquid: by("illiquid"),
    locked: sumOf(pieces.filter((h) => h.lockAge != null)),
    untyped: p.investments.filter((i) => i.needs_type),
    stale,
    notCounted: p.not_counted,
    excluded: p.excluded_count,
  };
}

export interface Inputs {
  age: number | null;
  retireAge: number | null;
  expenses: number | null;
  savings: number | null;
  lifeAge: number | null;
  infl: number | null;
  eqRet: number | null;
  eqVol: number | null;
  debtRet: number | null;
  fee: number | null;
  style: StyleKey | null;
}

export interface Cover {
  health: number | null;
  life: number | null;
  deps: "yes" | "no" | null;
}

export interface Issue {
  job: JobKey;
  size: number;
  text: string;
  hint: string;
}

export interface Mix {
  cur: number;
  eq: number;
  total: number;
  all: number;
  jobs: Record<JobKey, { val: number; pct: number }>;
  ready: boolean;
  yrs: number;
  nearest: Style;
  st: Style | null;
  lo: number;
  hi: number;
  verdict: "none" | "ok" | "heavy" | "light";
  gap: number;
  months: number | null;
  targets: Record<JobKey, [number, number]> | null;
  issues: Issue[];
}

export function duration(m: number) {
  return m <= 12 ? `about ${m} month${m === 1 ? "" : "s"}` : `about ${(m / 12).toFixed(1).replace(/\.0$/, "")} years`;
}

export function listOf(xs: string[]) {
  return xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

export function styleMix(m: Money, inp: Inputs): Mix {
  const hs = m.pieces;
  const all = sumOf(hs);
  const total = all - m.illiquid;
  const jobVal = (j: JobKey) => sumOf(hs.filter((h) => jobOf(h) === j));
  const eq = jobVal("growth");
  const cur = total > 0 ? Math.round((eq / total) * 100) : 0;
  const jobs = Object.fromEntries(
    JOBS.map((j) => [j.k, { val: jobVal(j.k), pct: (jobVal(j.k) / Math.max(1, j.k === "illiquid" ? all : total)) * 100 }]),
  ) as Mix["jobs"];
  const yrs = Math.max(0, (inp.retireAge ?? 0) - (inp.age ?? 0));
  const dist = (st: Style) => {
    const [lo, hi] = styleBand(st, yrs);
    return cur < lo ? lo - cur : cur > hi ? cur - hi : 0;
  };
  const nearest = STYLES.slice().sort((a, b) => dist(a) - dist(b))[0];
  const base: Mix = {
    cur, eq, total, all, jobs, yrs, nearest, ready: !!(inp.age && inp.retireAge),
    st: null, lo: 0, hi: 0, verdict: "none", gap: 0, months: null, targets: null, issues: [],
  };
  const st = styleOf(inp.style);
  if (!base.ready || !st) return base;
  const [lo, hi] = styleBand(st, yrs);
  const verdict = cur > hi ? "heavy" : cur < lo ? "light" : "ok";
  const gap = verdict === "heavy" ? cur - hi : verdict === "light" ? lo - cur : 0;
  const newMoney = verdict === "heavy" ? eq / (hi / 100) - total : verdict === "light" ? ((lo / 100) * total - eq) / (1 - lo / 100) : 0;
  const months = newMoney > 0 && inp.savings ? Math.ceil(newMoney / inp.savings) : null;
  const targets: Record<JobKey, [number, number]> = {
    growth: [lo, hi],
    stability: [Math.max(0, 100 - hi - 10 - st.risky), 100 - lo],
    protection: [0, 10],
    risky: [0, st.risky],
    illiquid: [0, 30],
  };
  const issues: Issue[] = [];
  if (verdict !== "ok")
    issues.push({
      job: "growth",
      size: gap,
      text: `${gap}% ${verdict === "heavy" ? "more" : "less"} in growth than ${st.name}`,
      hint: `${verdict === "heavy" ? "Put new money into debt" : "Put new money into stocks"}${months ? ` for ${duration(months).replace("about ", "~")}` : ""}`,
    });
  (["protection", "risky", "illiquid"] as JobKey[]).forEach((k) => {
    const over = Math.round(jobs[k].pct - targets[k][1]);
    if (over > 0)
      issues.push({
        job: k,
        size: over,
        text: `${JOBS.find((j) => j.k === k)!.name}: ${over}% over the limit`,
        hint: k === "illiquid" ? "Your early years lean on money you can't spend" : "Stop adding to it until it shrinks",
      });
  });
  issues.sort((a, b) => b.size - a.size);
  return { ...base, st, lo, hi, verdict, gap, months, targets, issues };
}

export interface Bridge {
  ratio: number;
  shortAge: number | null;
  need: number;
  reach: number;
  locked: number;
  span: number;
}

export interface Facts {
  target: number;
  after: number;
  atStop: number;
  ready: number;
  now: number;
  wr: number;
  bridge: Bridge | null;
}

export function planFacts(p: Plan, res: TestResults, goals: Goal[], lockedNow: number): Facts {
  const ra = Math.max(p.age, p.retireAge);
  const after = goals.reduce(
    (a, g) => a + goalAges(g, p).filter((x) => x >= ra && x < p.lifeAge).reduce((s, x) => s + goalCost(g, p, x), 0),
    0,
  );
  const target = p.expenses * 12 * 25 + after;
  const ri = Math.max(0, Math.min(p.lifeAge - p.age, p.retireAge - p.age));
  const atStop = res.mc.bands[ri][1];
  const f: Facts = {
    target,
    after,
    atStop,
    ready: Math.round((atStop / target) * 100),
    now: Math.round((p.portfolio / target) * 100),
    wr: (p.spendYr / Math.max(1, atStop)) * 100,
    bridge: null,
  };
  if (p.retireAge < 60) {
    const yrsToStop = Math.max(0, p.retireAge - p.age);
    const locked = lockedNow * Math.pow(1 + (p.debtRet - p.infl) / 100, yrsToStop);
    const reach = Math.max(0, atStop - locked);
    let need = 0;
    let left = reach;
    let shortAge: number | null = null;
    for (let a = p.retireAge; a < 60; a++) {
      const yr = p.spendYr + goals.reduce((s, g) => s + goalAges(g, p).filter((x) => x === a).reduce((t, x) => t + goalCost(g, p, x), 0), 0);
      need += yr;
      left -= yr;
      if (left < 0 && shortAge == null) shortAge = a;
    }
    f.bridge = { ratio: reach / need, shortAge, need, reach, locked, span: 60 - p.retireAge };
  }
  return f;
}

export interface Item {
  name: string;
  val: string;
  pts: number;
  max: number;
  add?: "cover" | "style";
}

export interface Area {
  key: "plan" | "progress" | "safety" | "early" | "fit";
  name: string;
  max: number;
  items: Item[];
  rule: string;
  pts: number;
  pct: number;
}

const lerp = (x: number, x0: number, y0: number, x1: number, y1: number) =>
  x <= x0 ? y0 : x >= x1 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
const r1 = (x: number) => Math.round(x * 10) / 10;

export const TESTS = [
  { id: "mc", name: "Random futures" },
  { id: "samp", name: "Real-year mix" },
  { id: "replay", name: "Real history" },
  { id: "crash", name: "Crash test" },
] as const;

export type TestId = (typeof TESTS)[number]["id"];

interface CoverState extends Cover {
  on: boolean;
  need: number;
}

interface AreaInputs {
  tests: number[];
  replayN: number;
  crashN: number;
  ready: number;
  retireAge: number;
  wr: number;
  months: number;
  loanPct: number;
  bridge: Bridge | null;
  mix: Mix;
  cover: CoverState;
}

export function scoreAreas(v: AreaInputs): Area[] {
  const item = (name: string, val: string, pts: number, max: number): Item => ({ name, val, pts: pts >= max ? max : r1(pts), max });
  const plan = TESTS.map((t, i) =>
    item(
      t.name,
      t.id === "replay"
        ? `${Math.round((v.tests[i] * v.replayN) / 100)} of ${v.replayN} years`
        : t.id === "crash"
          ? `${Math.round((v.tests[i] * v.crashN) / 100)} of ${v.crashN} crashes`
          : `${v.tests[i]} of 100`,
      8.75 * Math.min(1, v.tests[i] / 80),
      8.75,
    ),
  );
  const progress = [
    item("FIRE number", `${v.ready}% by ${v.retireAge}`, 10 * Math.min(1, v.ready / 100), 10),
    item("Withdrawal rate", `${v.wr.toFixed(1)}% a year`, v.wr <= 4.5 ? lerp(v.wr, 3.5, 10, 4.5, 5) : lerp(v.wr, 4.5, 5, 6, 0), 10),
  ];
  const c = v.cover;
  const health: Item =
    c.health == null
      ? { ...item("Health cover", "Not added yet", 1.5, 3), add: "cover" }
      : item("Health cover", c.health ? `${money(c.health)} of your own` : "None of your own", lerp(c.health, 0, 0, 1000000, 3), 3);
  const life: Item =
    c.deps == null || (c.deps === "yes" && c.life == null)
      ? { ...item("Life cover", "Not added yet", 1.5, 3), add: "cover" }
      : c.deps === "no"
        ? item("Life cover", "Not needed, no one depends on you", 3, 3)
        : item(
            "Life cover",
            (c.life ?? 0) >= c.need ? `${money(c.life ?? 0)}, enough` : `${money(c.life ?? 0)}, ${money(c.need - (c.life ?? 0))} short`,
            lerp((c.life ?? 0) / c.need, 0, 0, 1, 3),
            3,
          );
  const safety = c.on
    ? [
        item("Emergency cash", `${v.months.toFixed(1)} months`, lerp(v.months, 0, 0, 6, 8), 8),
        item("Loans", `${v.loanPct}% of investments`, lerp(v.loanPct, 10, 6, 50, 0), 6),
        health,
        life,
      ]
    : [
        item("Emergency cash", `${v.months.toFixed(1)} months`, lerp(v.months, 0, 0, 6, 12), 12),
        item("Loans", `${v.loanPct}% of investments`, lerp(v.loanPct, 10, 8, 50, 0), 8),
      ];
  const early = [
    v.bridge
      ? item(
          "Money you can reach",
          v.bridge.ratio >= 1 ? `${v.bridge.ratio.toFixed(1)}x what you need` : `Runs short at ${v.bridge.shortAge}`,
          v.bridge.ratio >= 1 ? lerp(v.bridge.ratio, 1, 10, 1.5, 15) : lerp(v.bridge.ratio, 0.5, 0, 1, 10),
          15,
        )
      : item("Money you can reach", "Not needed, you stop at 60 or later", 15, 15),
  ];
  const fit: Item[] = [
    v.mix.st
      ? item(
          "Mix vs your style",
          v.mix.issues.length ? v.mix.issues[0].text : `Matches ${v.mix.st.name}`,
          !v.mix.issues.length ? 10 : v.mix.issues[0].size <= 10 ? 5 : 0,
          10,
        )
      : { ...item("Mix vs your style", "Pick a risk style", 5, 10), add: "style" },
  ];
  const rows: [Area["key"], string, number, Item[], string][] = [
    ["plan", "Plan strength", 35, plan, "Each test is worth 8.75 points: full points at 80 or more, less the further below."],
    ["progress", "Progress", 20, progress, "Full points for reaching your FIRE number by the age you stop, and for taking out 3.5% a year or less."],
    [
      "safety",
      "Safety net",
      20,
      safety,
      "Full points for 6 months of expenses in cash, loans at 10% of your investments or less and, once you add them, health cover of your own of ₹10 L or more and enough life cover if someone depends on you.",
    ],
    ["early", "Early years", 15, early, "Full points when the money you can reach before 60 is 1.5 times what you need. NPS counts as locked."],
    ["fit", "Asset mix", 10, fit, "Full points when every part of your mix is inside your risk style's range. Half points if you're within 10% or haven't picked a style."],
  ];
  return rows.map(([key, name, max, items, rule]) => {
    const pts = Math.min(max, Math.round(items.reduce((a, x) => a + x.pts, 0)));
    return { key, name, max, items, rule, pts, pct: (pts / max) * 100 };
  });
}

export function scoreLabel(score: number): ["good" | "warn" | "bad", string] {
  return score >= 80 ? ["good", "Excellent"] : score >= 65 ? ["good", "Good"] : score >= 50 ? ["warn", "Needs work"] : ["bad", "At risk"];
}

export interface Milestone {
  name: string;
  amt: number;
  at: "now" | number | null;
  what: string;
}

export function milestones(p: Plan, res: TestResults, target: number): Milestone[] {
  const nom = p.eqShare * p.eqRet + (1 - p.eqShare) * p.debtRet;
  const r = (1 + nom / 100) / (1 + p.infl / 100) - 1 - p.fee / 100;
  const yrs = Math.max(0, p.retireAge - p.age);
  const med = (i: number) => res.mc.bands[i][1];
  const span = Math.min(res.mc.bands.length - 1, yrs);
  const reach = (need: (i: number) => number): Milestone["at"] => {
    if (p.portfolio >= need(0)) return "now";
    for (let i = 1; i <= span; i++) if (med(i) >= need(i)) return p.age + i;
    return null;
  };
  const lean = p.expenses * 12 * 0.7 * 25;
  const fat = target * 1.5;
  const coastAt = (i: number) => target / Math.pow(1 + r, Math.max(0, yrs - i));
  const when = (m: Milestone) => (m.at === "now" ? 0 : m.at ?? 999);
  const list: Milestone[] = [
    { name: "Coast FIRE", amt: coastAt(0), at: reach(coastAt), what: `Enough today that growth alone reaches your FIRE number by ${p.retireAge}, even if you stopped investing.` },
    { name: "Lean FIRE", amt: lean, at: reach(() => lean), what: "Enough to live on 70% of today's spending, with no goals." },
    { name: "FIRE", amt: target, at: reach(() => target), what: "Your full FIRE number: 25 years of expenses plus goals after you stop." },
    { name: "Fat FIRE", amt: fat, at: reach(() => fat), what: "One and a half times your FIRE number. Room for more than the plan." },
  ];
  return list.sort((a, b) => when(a) - when(b) || a.amt - b.amt);
}

export interface Check {
  order: number;
  name: string;
  val: string;
  cls: "good" | "warn" | "bad" | "mut";
  why: string;
}

const checkWord = (v: number): Check["cls"] => (v >= 80 ? "good" : v >= 50 ? "warn" : "bad");

export interface Lever {
  what: string;
  base?: boolean;
  passed: number;
  mcPct: number;
  score: number;
}

export interface Finding {
  gain: number;
  title: string;
  text: string;
  link: string;
  go: "levers" | "health" | "cover" | "mix";
}

export interface Analysis {
  plan: Plan | null;
  res: TestResults | null;
  mix: Mix;
  facts: Facts | null;
  areas: Area[] | null;
  score: number | null;
  fireAge: number | null;
  miles: Milestone[];
  checks: Check[];
  levers: Lever[];
  findings: Finding[];
  flags: Record<string, boolean>;
}

export interface Settings {
  cover: Cover;
  coverOn: boolean;
  income: number | null;
}

function planOf(inp: Inputs, m: Money): Plan | null {
  const portfolio = m.equity + m.debt;
  const { age, retireAge, expenses, savings } = inp;
  const lifeAge = inp.lifeAge || 90;
  if (!age || !retireAge || !expenses || savings == null || lifeAge <= age || portfolio <= 0) return null;
  return {
    age,
    retireAge,
    expenses,
    savings,
    lifeAge,
    infl: inp.infl ?? 6,
    eqRet: inp.eqRet ?? 12,
    eqVol: inp.eqVol ?? 18,
    debtRet: inp.debtRet ?? 7,
    fee: inp.fee ?? 1,
    glideTo: 50,
    style: inp.style,
    portfolio,
    eqShare: m.equity / portfolio,
    saveYr: retireAge > age ? savings * 12 : 0,
    spendYr: expenses * 12,
  };
}

function coverState(s: Settings, p: Plan, m: Money): CoverState {
  return { ...s.cover, on: s.coverOn && (s.cover.health != null || s.cover.deps != null), need: p.expenses * 12 * 10 + m.loans };
}

export function analyse(inp: Inputs, m: Money, goals: Goal[], hist: Hist, s: Settings): Analysis {
  const p = planOf(inp, m);
  const mix = styleMix(m, inp);
  const checks: Check[] = [];
  const assets = m.equity + m.debt + m.cash;
  const out: Analysis = { plan: p, res: null, mix, facts: null, areas: null, score: null, fireAge: null, miles: [], checks, levers: [], findings: [], flags: {} };

  if (inp.expenses) {
    const months = m.cash / inp.expenses;
    checks.push({
      order: 3,
      name: "Emergency cash",
      val: `${months.toFixed(1)} months`,
      cls: months >= 6 ? "good" : months >= 3 ? "warn" : "bad",
      why: `Cash for a job loss or a hospital bill. Aim for 6 months of expenses, about ${money(inp.expenses * 6)}.`,
    });
  } else checks.push({ order: 3, name: "Emergency cash", val: "Needs your expenses", cls: "mut", why: "Add your monthly expenses to see how long your cash would last." });

  if (mix.ready && mix.st) {
    const sc = mix.verdict === "ok" ? 100 : Math.max(0, 100 - mix.gap * 4);
    checks.push({ order: 5, name: "Investment mix", val: `${mix.cur}% in growth`, cls: checkWord(sc), why: `Your ${mix.st.name} style aims for ${mix.lo} to ${mix.hi}% with ${mix.yrs} years to go.` });
  } else
    checks.push({
      order: 5,
      name: "Investment mix",
      val: mix.ready ? "Pick a style" : "Needs your ages",
      cls: "mut",
      why: mix.ready ? "Choose a risk style on the left or in Asset mix to check your mix." : "Add your age and when you want to stop working.",
    });

  const loanRatio = assets > 0 ? Math.round((m.loans / assets) * 100) : 0;
  checks.push({
    order: 6,
    name: "Loans",
    val: `${loanRatio}% of assets`,
    cls: checkWord(loanRatio <= 20 ? 100 : loanRatio <= 40 ? 65 : 30),
    why: `${money(m.loans)} against ${money(assets)} you own. Under 20% is healthy; EMIs don't stop when your salary does.`,
  });
  checks.push({
    order: 8,
    name: "Up-to-date balances",
    val: m.stale.length ? `${m.stale.length} out of date` : "All current",
    cls: m.stale.length ? "warn" : "good",
    why: m.stale.length
      ? `${listOf(m.stale.slice(0, 3))}${m.stale.length > 3 ? ` and ${m.stale.length - 3} more` : ""} ${m.stale.length > 1 ? "haven't" : "hasn't"} been updated in over 90 days, so your score may be off. Upload a recent statement or edit the balance.`
      : "Every balance was updated in the last 90 days.",
  });
  if (s.income && inp.savings != null) {
    const rate = Math.round((inp.savings / s.income) * 100);
    checks.push({ order: 7, name: "Savings rate", val: `${rate}%`, cls: checkWord(Math.min(100, (rate / 40) * 100)), why: `${money(inp.savings)} of ${money(s.income)} a month. 30% or more is a strong pace.` });
  }

  if (!p) {
    checks.sort((a, b) => a.order - b.order);
    return out;
  }

  const res = allTests(p, goals, hist);
  out.res = res;
  const facts = planFacts(p, res, goals, m.locked);
  out.facts = facts;
  const cover = coverState(s, p, m);

  const evaluate = (q: Plan, r: TestResults, o: { cash?: number; loans?: number; cover?: Partial<CoverState>; mix?: Mix } = {}) => {
    const f = planFacts(q, r, goals, m.locked);
    const areas = scoreAreas({
      tests: r.list,
      replayN: hist.n,
      crashN: r.crash.runs.length,
      ready: f.ready,
      retireAge: q.retireAge,
      wr: f.wr,
      months: (o.cash ?? m.cash) / q.expenses,
      loanPct: Math.round(((o.loans ?? m.loans) / q.portfolio) * 100),
      bridge: f.bridge,
      mix: o.mix ?? styleMix(m, { ...inp, style: q.style, retireAge: q.retireAge }),
      cover: { ...cover, ...o.cover },
    });
    return { areas, score: areas.reduce((a, x) => a + x.pts, 0) };
  };

  const base = evaluate(p, res);
  out.areas = base.areas;
  out.score = base.score;

  const passes = (a: number) => allTests({ ...p, retireAge: a, saveYr: a > p.age ? p.savings * 12 : 0 }, goals, hist).passed === 4;
  let lo = p.age + 1;
  let hi = Math.min(75, p.lifeAge - 1);
  if (passes(hi)) {
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (passes(mid)) hi = mid;
      else lo = mid + 1;
    }
    out.fireAge = lo;
  }
  out.miles = milestones(p, res, facts.target);

  const wrSc = facts.wr <= 3.5 ? 100 : facts.wr <= 4.5 ? 65 : 30;
  checks.push({
    order: 0,
    name: "Withdrawal rate",
    val: `${facts.wr.toFixed(1)}% a year`,
    cls: checkWord(wrSc),
    why: `At ${p.retireAge} you'd take out ${money(p.spendYr)} a year from about ${money(facts.atStop)} in a typical future. Around 3 to 3.5% is comfortable in India, where prices rise faster.`,
  });
  if (facts.bridge) {
    const { ratio, shortAge, need, reach, locked, span } = facts.bridge;
    checks.push({
      order: 1,
      name: "Money you can reach before 60",
      val: ratio >= 1 ? `Covers all ${span} years` : `Runs short at ${shortAge}`,
      cls: checkWord(ratio >= 1.5 ? 100 : ratio >= 1 ? 65 : 30),
      why: `From ${p.retireAge} to 60 you need about ${money(need)} for spending and goals. In a typical future about ${money(reach)} is within reach; ${money(locked)} in NPS stays locked until 60. EPF can usually be withdrawn once you leave your job, and PPF opens up after 15 years.`,
    });
  } else checks.push({ order: 1, name: "Money you can reach before 60", val: "Not needed", cls: "mut", why: "You stop at 60 or later, when NPS and most locked savings open up." });
  checks.push({
    order: 2,
    name: "Retirement target",
    val: `${facts.ready}% by ${p.retireAge}`,
    cls: checkWord(Math.min(100, facts.ready)),
    why: `Your target is ${money(facts.target)}: 25 years of expenses${facts.after ? " plus goals after you stop" : ""}. You have ${facts.now}% of it today; in a typical future you reach ${facts.ready}% by ${p.retireAge}.`,
  });
  if (cover.on) {
    checks.push(
      cover.health == null
        ? { order: 3.1, name: "Health cover", val: "Not added yet", cls: "mut", why: "Health insurance of your own, not from your employer. Employer cover stops when you stop working." }
        : {
            order: 3.1,
            name: "Health cover",
            val: cover.health ? money(cover.health) : "None of your own",
            cls: cover.health >= 1000000 ? "good" : cover.health ? "warn" : "bad",
            why: cover.health >= 1000000 ? "Cover of your own that stays when you stop working." : "Your employer's cover stops when you stop working. ₹10 L or more of your own is a sensible floor.",
          },
    );
    checks.push(
      cover.deps == null || (cover.deps === "yes" && cover.life == null)
        ? { order: 3.2, name: "Life cover", val: "Not added yet", cls: "mut", why: "Term cover matters while someone depends on your income." }
        : cover.deps === "no"
          ? { order: 3.2, name: "Life cover", val: "Not needed", cls: "good", why: "No one depends on your income." }
          : {
              order: 3.2,
              name: "Life cover",
              val: money(cover.life ?? 0),
              cls: (cover.life ?? 0) >= cover.need ? "good" : (cover.life ?? 0) >= cover.need / 2 ? "warn" : "bad",
              why: `If someone depends on you, about ${money(cover.need)} keeps them going: 10 years of expenses plus your loans.`,
            },
    );
  }
  checks.sort((a, b) => a.order - b.order);

  if (p.retireAge > p.age) {
    const lever = (what: string, q: Plan, list = goals): Lever => {
      const r = allTests(q, list, hist);
      return { what, passed: r.passed, mcPct: r.mc.pct, score: evaluate(q, r).score };
    };
    const levers: Lever[] = [
      { what: "Your plan today", base: true, passed: res.passed, mcPct: res.mc.pct, score: base.score },
      lever("Invest ₹5,000 more a month", { ...p, savings: p.savings + 5000, saveYr: p.saveYr + 60000 }),
      lever("Work 2 more years", { ...p, retireAge: p.retireAge + 2 }),
    ];
    if (goals.some((g) => !g.must)) levers.push(lever("Without your nice-to-have goals", p, goals.filter((g) => g.must)));
    out.levers = levers;

    const found: Finding[] = [];
    const best = levers.filter((x) => !x.base).map((x) => ({ ...x, gain: x.score - base.score })).sort((a, b) => b.gain - a.gain)[0];
    if (best && best.gain > 0)
      found.push({
        gain: best.gain,
        title: best.what,
        text: best.passed !== res.passed ? `Passes ${best.passed} of 4 tests instead of ${res.passed}.` : `Money lasts in ${best.mcPct} of 100 futures instead of ${res.mc.pct}.`,
        link: "Compare options",
        go: "levers",
      });
    if (m.cash / p.expenses < 6) {
      const cash = p.expenses * 6;
      found.push({ gain: evaluate(p, res, { cash }).score - base.score, title: "Build emergency cash to 6 months", text: `Add ${money(cash - m.cash)}.`, link: "Details", go: "health" });
    }
    if (cover.on && cover.health != null && cover.health < 1000000)
      found.push({
        gain: evaluate(p, res, { cover: { health: 1000000 } }).score - base.score,
        title: cover.health ? "Raise your health cover" : "Get health cover of your own",
        text: "Your employer's cover stops when you stop working. ₹10 L or more is a sensible floor.",
        link: "Your cover",
        go: "cover",
      });
    if (cover.on && cover.deps === "yes" && cover.life != null && cover.life < cover.need)
      found.push({
        gain: evaluate(p, res, { cover: { life: cover.need } }).score - base.score,
        title: cover.life ? "Top up your life cover" : "Get term life cover",
        text: `About ${money(cover.need - cover.life)} short for the people who depend on you.`,
        link: "Your cover",
        go: "cover",
      });
    const loanCap = p.portfolio * 0.1;
    if (m.loans > loanCap)
      found.push({ gain: evaluate(p, res, { loans: loanCap }).score - base.score, title: "Pay down loans", text: `Bring them under ${money(loanCap)}, a tenth of your investments.`, link: "Details", go: "health" });
    if (mix.ready && !mix.st) {
      const styled = { ...p, style: mix.nearest.key };
      found.push({
        gain: evaluate(styled, allTests(styled, goals, hist)).score - base.score,
        title: "Pick your risk style",
        text: `${mix.nearest.name} is closest to your mix today.`,
        link: "Asset mix",
        go: "mix",
      });
    } else if (mix.issues.length && mix.st)
      found.push({
        gain: evaluate(p, res, { mix: { ...mix, issues: [] } }).score - base.score,
        title: mix.issues[0].hint,
        text: `Brings your mix inside ${mix.st.name}.`,
        link: "Asset mix",
        go: "mix",
      });
    out.findings = found.filter((x) => x.gain >= 1).sort((a, b) => b.gain - a.gain);
  }

  out.flags = {
    tests: res.passed < 4,
    mix: mix.ready && (mix.verdict === "none" || mix.issues.length > 0),
    health: checks.some((c) => c.cls === "warn" || c.cls === "bad"),
  };
  return out;
}
