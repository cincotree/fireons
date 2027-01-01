export interface Account {
  id: string;
  name: string;
  account_type: string;
  currency: string;
  description: string | null;
  open_date: string;
  balance: number | null;
  balance_in_display_currency: number | null;
  display_currency: string | null;
  rate_available: boolean;
  is_active: boolean;
  balance_date?: string | null;
  asset_mix?: Record<string, number | string> | null;
}

export interface Snapshot {
  date: string;
  total_assets: number;
  total_liabilities: number;
  net_worth: number;
  categories?: Record<string, number>;
}

export interface HistoryResponse {
  data: Snapshot[];
  baseline: Snapshot | null;
  accounts_with_missing_rates: string[];
}

export type GroupType = "Assets" | "Liabilities";

export interface Group {
  key: string;
  name: string;
  type: GroupType;
  accounts: Account[];
  value: number;
  color: string;
}

export interface Point {
  date: Date;
  netWorth: number;
  assets: number;
  liabilities: number;
  categories: Record<string, number>;
}

export interface Totals {
  assets: number;
  liabilities: number;
  netWorth: number;
}

const ASSET_COLORS = ["#2F8DB3", "#F0A010", "#9CC8D8", "#121A30", "#7A8CA8", "#5FB3D3", "#C98612", "#3E6E8E"];
const LIABILITY_COLORS = ["#CC4430", "#E0866F", "#9E2F1E"];

export const RANGES = [
  { key: "3M", days: 91 },
  { key: "1Y", days: 365 },
  { key: "3Y", days: 1095 },
  { key: "All", days: null },
] as const;

export const ALL_HISTORY_START = new Date(1970, 0, 1);

export type RangeKey = (typeof RANGES)[number]["key"];

export function displayValue(account: Account): number | null {
  return account.balance_in_display_currency === null ? null : Number(account.balance_in_display_currency);
}

export function categoryOf(account: Account): string {
  return account.name.split(":")[1] ?? "Other";
}

export function accountLabel(account: Account): string {
  const parts = account.name.split(":");
  return parts.length > 2 ? parts.slice(2).join(" · ") : parts[parts.length - 1];
}

export function buildGroups(accounts: Account[]): Group[] {
  const map = new Map<string, Group>();
  accounts.forEach((account) => {
    if (account.account_type !== "Assets" && account.account_type !== "Liabilities") return;
    const type = account.account_type as GroupType;
    const name = categoryOf(account);
    const key = `${type}:${name}`;
    const group = map.get(key) ?? { key, name, type, accounts: [], value: 0, color: "" };
    group.accounts.push(account);
    group.value += displayValue(account) ?? 0;
    map.set(key, group);
  });
  const byValue = (a: Group, b: Group) => b.value - a.value || a.name.localeCompare(b.name);
  const assets = Array.from(map.values()).filter((g) => g.type === "Assets").sort(byValue);
  const liabilities = Array.from(map.values()).filter((g) => g.type === "Liabilities").sort(byValue);
  assets.forEach((g, i) => (g.color = ASSET_COLORS[i % ASSET_COLORS.length]));
  liabilities.forEach((g, i) => (g.color = LIABILITY_COLORS[i % LIABILITY_COLORS.length]));
  sortAccounts([...assets, ...liabilities]);
  return [...assets, ...liabilities];
}

function sortAccounts(groups: Group[]) {
  groups.forEach((g) => g.accounts.sort((a, b) => (displayValue(b) ?? -1) - (displayValue(a) ?? -1)));
}

export function totalsOf(groups: Group[]): Totals {
  const assets = groups.filter((g) => g.type === "Assets").reduce((s, g) => s + g.value, 0);
  const liabilities = groups.filter((g) => g.type === "Liabilities").reduce((s, g) => s + g.value, 0);
  return { assets, liabilities, netWorth: assets - liabilities };
}

export function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function isoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseIsoDate(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function rangeStart(range: RangeKey, today = startOfToday()): Date {
  if (range === "All") return ALL_HISTORY_START;
  const days = RANGES.find((r) => r.key === range)?.days ?? 365;
  return new Date(today.getFullYear(), today.getMonth(), today.getDate() - days);
}

function toPoint(snapshot: Snapshot, date: Date): Point {
  return {
    date,
    netWorth: Number(snapshot.net_worth),
    assets: Number(snapshot.total_assets),
    liabilities: Number(snapshot.total_liabilities),
    categories: snapshot.categories ?? {},
  };
}

export function buildSeries(
  history: HistoryResponse | null,
  groups: Group[],
  totals: Totals,
  start: Date,
  today = startOfToday()
): Point[] {
  const points: Point[] = [];
  if (history?.baseline) points.push(toPoint(history.baseline, start));
  history?.data.forEach((s) => points.push(toPoint(s, parseIsoDate(s.date))));
  if (groups.length === 0) return [];
  const current: Point = {
    date: today,
    netWorth: totals.netWorth,
    assets: totals.assets,
    liabilities: totals.liabilities,
    categories: Object.fromEntries(groups.map((g) => [g.key, g.value])),
  };
  const last = points[points.length - 1];
  if (last && last.date.getTime() >= today.getTime()) points[points.length - 1] = current;
  else points.push(current);
  return points;
}

export function categoryValue(point: Point | undefined, key: string): number {
  return point?.categories[key] ?? 0;
}

export type AssetTypeKey = "in" | "intl" | "debt" | "ret" | "gold" | "re" | "crypto" | "cash" | "other" | "unknown";

export const ASSET_TYPES: { key: AssetTypeKey; name: string; color: string }[] = [
  { key: "in", name: "Indian stocks", color: "#257de0" },
  { key: "intl", name: "International stocks", color: "#f47230" },
  { key: "debt", name: "Debt", color: "#00b894" },
  { key: "ret", name: "Retirement", color: "#008a17" },
  { key: "gold", name: "Gold and silver", color: "#f2a600" },
  { key: "re", name: "Real estate", color: "#6a4ce2" },
  { key: "crypto", name: "Crypto", color: "#ee7fac" },
  { key: "cash", name: "Cash and bank", color: "#5b6b8c" },
  { key: "other", name: "Other", color: "#a1a1aa" },
  { key: "unknown", name: "Fund type unknown", color: "#d4d4d8" },
];

export interface Slice {
  key: AssetTypeKey;
  name: string;
  color: string;
  value: number;
  share: number;
}

const isAssetType = (key: string): key is AssetTypeKey => ASSET_TYPES.some((t) => t.key === key);

export function allocationOf(accounts: Account[]): Slice[] {
  const totals = new Map<AssetTypeKey, number>();
  accounts.forEach((account) => {
    if (account.account_type !== "Assets" || !account.asset_mix) return;
    const value = displayValue(account);
    if (value === null || value <= 0) return;
    Object.entries(account.asset_mix).forEach(([key, part]) => {
      const type = isAssetType(key) ? key : "other";
      totals.set(type, (totals.get(type) ?? 0) + value * Number(part));
    });
  });
  const sum = Array.from(totals.values()).reduce((s, v) => s + v, 0);
  return ASSET_TYPES.filter((t) => (totals.get(t.key) ?? 0) > 0)
    .map((t) => ({ ...t, value: totals.get(t.key) ?? 0, share: sum > 0 ? (totals.get(t.key) ?? 0) / sum : 0 }))
    .sort((a, b) => Number(a.key === "unknown") - Number(b.key === "unknown") || b.value - a.value);
}

export function untypedFunds(accounts: Account[]): Account[] {
  return accounts.filter((a) => a.account_type === "Assets" && a.asset_mix && "unknown" in a.asset_mix);
}

export interface Holding {
  account: Account;
  name: string;
  category: string;
  value: number;
  share: number;
}

export function topHoldings(accounts: Account[], count = 5): Holding[] {
  const assets = accounts.filter((a) => a.account_type === "Assets" && (displayValue(a) ?? 0) > 0);
  const total = assets.reduce((s, a) => s + (displayValue(a) ?? 0), 0);
  return assets
    .map((account) => {
      const value = displayValue(account) ?? 0;
      const parts = account.name.split(":");
      return { account, name: parts[parts.length - 1], category: categoryOf(account), value, share: total > 0 ? value / total : 0 };
    })
    .sort((a, b) => b.value - a.value)
    .slice(0, count);
}

export const STALE_DAYS = 90;

export function isStale(account: Account, today = startOfToday()): boolean {
  if (!account.balance_date) return false;
  const age = (today.getTime() - parseIsoDate(account.balance_date).getTime()) / 86400000;
  return age > STALE_DAYS;
}

export function staleAccounts(accounts: Account[], today = startOfToday()): Account[] {
  return accounts.filter((a) => isStale(a, today));
}

export interface Milestone {
  index: number;
  amount: number;
  date: Date;
}

function milestoneSteps(currency: string): number[] {
  const unit = currency === "INR" ? 1e5 : 1e3;
  const big = currency === "INR" ? 1e7 : 1e6;
  const steps = [10, 25, 50].map((n) => n * unit);
  for (let n = 1; n <= 100; n += 1) steps.push(n * big);
  return steps;
}

export function milestonesOf(points: Point[], currency: string): Milestone[] {
  const found: Milestone[] = [];
  milestoneSteps(currency).forEach((amount) => {
    if (points.length < 2 || points[0].netWorth >= amount) return;
    const index = points.findIndex((p) => p.netWorth >= amount);
    if (index > 0) found.push({ index, amount, date: points[index].date });
  });
  return found;
}

export type MonthState = "up" | "down" | "flat" | "none";

export interface MonthChange {
  month: Date;
  state: MonthState;
  change: number | null;
}

export function monthlyChanges(history: HistoryResponse | null, totals: Totals, today = startOfToday(), months = 12): MonthChange[] {
  const snapshots = [...(history?.baseline ? [history.baseline] : []), ...(history?.data ?? [])]
    .map((s) => ({ date: parseIsoDate(s.date), value: Number(s.net_worth) }))
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  const valueAt = (end: Date, isCurrent: boolean) => {
    if (isCurrent) return snapshots.length > 0 ? totals.netWorth : null;
    const before = snapshots.filter((s) => s.date.getTime() <= end.getTime());
    return before.length > 0 ? before[before.length - 1].value : null;
  };
  const updates = (history?.data ?? []).map((s) => parseIsoDate(s.date));
  const result: MonthChange[] = [];
  for (let i = months - 1; i >= 0; i -= 1) {
    const month = new Date(today.getFullYear(), today.getMonth() - i, 1);
    const end = new Date(month.getFullYear(), month.getMonth() + 1, 0);
    const prevEnd = new Date(month.getFullYear(), month.getMonth(), 0);
    const hasData = updates.some((d) => d.getFullYear() === month.getFullYear() && d.getMonth() === month.getMonth());
    const now = valueAt(end, i === 0);
    const before = valueAt(prevEnd, false);
    if (!hasData || now === null || before === null) {
      result.push({ month, state: "none", change: null });
      continue;
    }
    const change = now - before;
    result.push({ month, state: Math.abs(change) < 0.5 ? "flat" : change > 0 ? "up" : "down", change });
  }
  return result;
}
