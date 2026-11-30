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
] as const;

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
