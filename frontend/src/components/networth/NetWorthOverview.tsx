"use client";

import { useState } from "react";
import { ChevronRight, Upload } from "lucide-react";
import { currencySymbol, formatCompact, formatDigits, formatShortDate } from "@/utils/money";
import { NetWorthChart, type ChartMode } from "./NetWorthChart";
import {
  categoryValue,
  RANGES,
  type Account,
  type Group,
  type Holding,
  type Milestone,
  type MonthChange,
  type Point,
  type RangeKey,
  type Slice,
  type Totals,
} from "./model";
import { MASK, useHideAmounts } from "./HideAmounts";
import { Allocation, MonthlyGrid, StaleNotice, TopHoldings } from "./DashboardCards";

export function changeLabel(group: Pick<Group, "type">, diff: number, currency: string, hidden = false) {
  if (Math.abs(diff) < 0.005) return { text: "No change", tone: "text-fj-muted" };
  if (group.type === "Assets") {
    return { text: hidden ? (diff >= 0 ? "Up" : "Down") : formatCompact(diff, currency, true), tone: diff >= 0 ? "text-fj-pos" : "text-fj-neg" };
  }
  if (diff < 0) return { text: hidden ? "Paid off" : `${formatCompact(-diff, currency)} paid off`, tone: "text-fj-pos" };
  return { text: hidden ? "More owed" : `${formatCompact(diff, currency)} more owed`, tone: "text-fj-neg" };
}

function Pills<T extends string>({
  label,
  options,
  value,
  onChange,
  framed,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  framed?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`flex gap-1 ${framed ? "gap-0.5 rounded-full border border-fj-line p-0.5" : ""}`}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-full font-medium transition-colors ${framed ? "px-3 py-1" : "px-3 py-[5px]"} text-[12.5px] ${
            value === o.value ? "bg-fj-ink text-fj-bg" : "text-fj-muted hover:text-fj-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

interface NetWorthOverviewProps {
  groups: Group[];
  totals: Totals;
  points: Point[];
  start: Date;
  end: Date;
  range: RangeKey;
  onRangeChange: (range: RangeKey) => void;
  currency: string;
  excludedCount: number;
  historyLoading: boolean;
  historyError: string | null;
  onOpenCategory: (key: string) => void;
  onImport: () => void;
  onAddManually: () => void;
  slices: Slice[];
  untyped: Account[];
  fundCategories: string[];
  onPickType: (accountId: string, category: string) => Promise<string | null>;
  holdings: Holding[];
  months: MonthChange[];
  stale: Account[];
  milestones: Milestone[];
}

export function NetWorthOverview({
  groups,
  totals,
  points,
  start,
  end,
  range,
  onRangeChange,
  currency,
  excludedCount,
  historyLoading,
  historyError,
  onOpenCategory,
  onImport,
  onAddManually,
  slices,
  untyped,
  fundCategories,
  onPickType,
  holdings,
  months,
  stale,
  milestones,
}: NetWorthOverviewProps) {
  const { hidden } = useHideAmounts();
  const [mode, setMode] = useState<ChartMode>("line");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const selected = mode === "category" ? groups.find((g) => g.key === selectedKey) ?? null : null;
  const hasPoints = points.length > 0;
  const activeIndex = hoverIndex !== null && hoverIndex < points.length ? hoverIndex : points.length - 1;
  const active = hasPoints ? points[activeIndex] : undefined;
  const base = hasPoints ? points[0] : undefined;
  const hovering = hoverIndex !== null && hasPoints;

  const headline = selected
    ? active
      ? categoryValue(active, selected.key)
      : selected.value
    : active
      ? active.netWorth
      : groups.length > 0
        ? totals.netWorth
        : null;
  const headlineBase = selected ? categoryValue(base, selected.key) : base?.netWorth ?? 0;
  const diff = headline !== null && points.length > 1 ? headline - headlineBase : null;
  const pct = diff !== null && headlineBase !== 0 ? (diff / Math.abs(headlineBase)) * 100 : null;
  const change =
    diff === null ? null : selected ? changeLabel(selected, diff, currency, hidden) : changeLabel({ type: "Assets" }, diff, currency, hidden);

  const assetsNow = active ? active.assets : totals.assets;
  const liabilitiesNow = active ? active.liabilities : totals.liabilities;
  const assetGroups = groups.filter((g) => g.type === "Assets");
  const valueAt = (g: Group) => (active ? categoryValue(active, g.key) : g.value);
  const mixTotal = assetGroups.reduce((s, g) => s + Math.max(0, valueAt(g)), 0);

  const where = hasPoints && points.length > 1
    ? `${hovering && active ? `on ${formatShortDate(active.date)}, ` : ""}change since ${formatShortDate(base!.date)}`
    : `${groups.length} ${groups.length === 1 ? "category" : "categories"}`;

  if (groups.length === 0) {
    return (
      <section
        data-testid="networth-empty"
        aria-labelledby="networth-empty-title"
        className="border-b border-fj-line px-4 pb-16 pt-12 text-center"
      >
        <h2 id="networth-empty-title" className="text-[26px] font-bold tracking-[-0.035em]">
          Add your accounts to see your net worth
        </h2>
        <p className="mx-auto mt-2 max-w-[52ch] text-[15px] text-fj-muted">
          Import a bank, mutual fund, demat or EPF statement and Fireons totals every account for you, with how it has
          grown over time.
        </p>
        <div className="mt-7 flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={onImport}
            className="inline-flex h-11 items-center gap-2 rounded-[2px] bg-fj-accent px-5 text-[15px] font-semibold text-white shadow-[0_8px_18px_-8px_rgba(47,141,179,0.7)] transition-colors hover:bg-fj-accent-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fj-accent focus-visible:ring-offset-2"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Import statements
          </button>
          <p className="text-sm text-fj-muted">
            or{" "}
            <button
              type="button"
              onClick={onAddManually}
              className="font-semibold text-fj-accent-deep underline-offset-2 hover:underline"
            >
              manually add accounts
            </button>{" "}
            in the balance sheet
          </p>
        </div>
        {excludedCount > 0 && (
          <p className="mt-6 text-[13px] text-[#8A5A00]">
            {excludedCount} account(s) excluded: exchange rate unavailable for {currency}.
          </p>
        )}
      </section>
    );
  }

  return (
    <div className="grid gap-x-14 gap-y-9 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
      <section className="min-w-0 lg:col-start-1 lg:row-start-1" data-testid="networth-summary" aria-label={`Net worth in ${currency}`}>
        <div className="flex items-center justify-between gap-2 text-[13px] text-fj-muted">
          <span data-testid="networth-label">
            {selected ? `${selected.name}${selected.type === "Liabilities" ? ", amount owed" : ""}` : "Net worth"}
          </span>
          <span data-testid="networth-as-of">{formatShortDate(active?.date ?? end)}</span>
        </div>
        <div
          className="mt-1 whitespace-nowrap text-[clamp(38px,5vw,60px)] font-bold leading-[1.02] tracking-[-0.045em] text-fj-ink tabular-nums"
          data-testid="networth-value"
        >
          {headline === null ? (
            <span className="text-fj-muted">&mdash;</span>
          ) : hidden ? (
            <span aria-label="Amount hidden">{MASK}</span>
          ) : (
            <>
              <span className="mr-[3px] align-[0.32em] text-[0.48em] font-normal text-fj-muted">
                {headline < 0 ? "−" : ""}
                {currencySymbol(currency)}
              </span>
              {formatDigits(Math.abs(headline), currency)}
            </>
          )}
        </div>
        <div className="mt-1.5 flex min-h-[20px] flex-wrap gap-x-2.5 text-[13.5px] font-medium tabular-nums">
          {change && base && (
            <>
              <span className={change.tone} data-testid="networth-change">
                {hidden && pct !== null
                  ? `${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%`
                  : <>
                      {change.text}
                      {pct !== null && ` (${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%)`}
                    </>}
              </span>
              <span className="font-normal text-fj-muted">since {formatShortDate(base.date)}</span>
            </>
          )}
        </div>

        {historyLoading && !hasPoints ? (
          <div className="mt-4 flex h-[300px] items-center justify-center text-sm text-fj-muted">Loading chart...</div>
        ) : historyError ? (
          <div className="mt-4 flex h-[300px] items-center justify-center text-sm text-fj-neg">{historyError}</div>
        ) : !hasPoints ? (
          <div className="mt-4 flex h-[300px] items-center justify-center border-y border-dashed border-fj-line px-6 text-center text-sm text-fj-muted">
            No historical data available. Add balance snapshots to see trends.
          </div>
        ) : (
          <NetWorthChart
            points={points}
            groups={groups}
            start={start}
            end={end}
            range={range}
            mode={mode}
            selected={selected}
            currency={currency}
            hoverIndex={hoverIndex}
            onHover={setHoverIndex}
            milestones={mode === "line" ? milestones : []}
          />
        )}

        {mode === "category" && groups.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label="Category">
            <CategoryChip pressed={selected === null} onClick={() => setSelectedKey(null)}>
              All categories
            </CategoryChip>
            {groups.map((g) => (
              <CategoryChip key={g.key} pressed={selected?.key === g.key} onClick={() => setSelectedKey(g.key)}>
                <i className="block h-2 w-2 rounded-full" style={{ background: g.color }} aria-hidden="true" />
                {g.name}
                {g.type === "Liabilities" ? " (owed)" : ""}
              </CategoryChip>
            ))}
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <Pills
            label="Chart"
            framed
            value={mode}
            onChange={(m) => {
              setHoverIndex(null);
              setMode(m);
            }}
            options={[
              { value: "line", label: "Net worth" },
              { value: "category", label: "By category" },
            ]}
          />
          <Pills
            label="Range"
            value={range}
            onChange={(r) => {
              setHoverIndex(null);
              onRangeChange(r);
            }}
            options={RANGES.map((r) => ({ value: r.key, label: r.key }))}
          />
        </div>

        {groups.length > 0 ? (
          <dl className="mt-7 grid grid-cols-2 border-t border-fj-line">
            <div className="min-w-0 pr-4 pt-4">
              <dt className="text-[13px] text-fj-muted">Assets</dt>
              <dd className="mt-1 whitespace-nowrap text-[19px] font-bold tracking-[-0.02em] tabular-nums" data-testid="total-assets">
                {hidden ? MASK : `${currencySymbol(currency)}${formatDigits(assetsNow, currency)}`}
              </dd>
            </div>
            <div className="min-w-0 border-l border-fj-line pl-6 pt-4">
              <dt className="text-[13px] text-fj-muted">Liabilities</dt>
              <dd
                className="mt-1 whitespace-nowrap text-[19px] font-bold tracking-[-0.02em] text-fj-neg tabular-nums"
                data-testid="total-liabilities"
              >
                {hidden ? MASK : `${currencySymbol(currency)}${formatDigits(liabilitiesNow, currency)}`}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="mt-7 border-t border-fj-line pt-4 text-sm text-fj-muted">
            No net worth data available. Add accounts and set their balances to get started.
          </p>
        )}
        {excludedCount > 0 && (
          <p className="mt-2 text-[13px] text-[#8A5A00]">
            {excludedCount} account(s) excluded: exchange rate unavailable for {currency}.
          </p>
        )}
        <StaleNotice stale={stale} onImport={onImport} />
      </section>

      <div className="flex min-w-0 flex-col gap-9 lg:col-start-2 lg:row-start-1">
        <Allocation slices={slices} currency={currency} untyped={untyped} fundCategories={fundCategories} onPickType={onPickType} />
        <TopHoldings holdings={holdings} currency={currency} />
      </div>

      <div className="min-w-0 lg:col-start-1 lg:row-start-2">
        <MonthlyGrid months={months} currency={currency} />
      </div>

      <section className="min-w-0 lg:col-start-2 lg:row-start-2" data-testid="holdings-breakdown" aria-labelledby="where-it-sits">
        <div className="mb-2.5 flex items-baseline justify-between gap-3">
          <h2 id="where-it-sits" className="text-[19px] font-bold tracking-[-0.035em]">
            Where it sits
          </h2>
          <span className="text-right text-[12.5px] text-fj-muted">{where}</span>
        </div>
        {groups.length === 0 ? (
          <p className="py-4 text-sm text-fj-muted">No asset data available. Add assets to see where your money sits.</p>
        ) : (
          <>
            <div>
              {groups.map((g) => {
                const value = valueAt(g);
                const isAsset = g.type === "Assets";
                const d = points.length > 1 ? value - categoryValue(base, g.key) : null;
                const cl = d === null ? null : changeLabel(g, d, currency, hidden);
                const shown = isAsset ? value : -value;
                const sub = `${g.accounts.length} ${g.accounts.length === 1 ? "account" : "accounts"} · ${
                  isAsset ? `${mixTotal > 0 ? Math.round((value / mixTotal) * 100) : 0}% of assets` : "owed"
                }`;
                return (
                  <button
                    key={g.key}
                    type="button"
                    onClick={() => onOpenCategory(g.key)}
                    aria-label={`${g.name}, ${hidden ? sub : formatCompact(shown, currency)}. Open on the balance sheet`}
                    className="group grid w-full grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-3 border-t border-fj-line px-1.5 py-3 text-left first:border-t-0 hover:bg-fj-accent/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-fj-accent"
                  >
                    <i className="block h-2 w-2 rounded-full" style={{ background: g.color }} aria-hidden="true" />
                    <div className="min-w-0">
                      <b className="block truncate text-[14.5px] font-medium">{g.name}</b>
                      <span className="text-xs text-fj-muted">{sub}</span>
                    </div>
                    <div className={`whitespace-nowrap text-right text-[14.5px] font-bold tabular-nums ${isAsset ? "" : "text-fj-neg"}`}>
                      {hidden ? MASK : formatCompact(shown, currency)}
                      {cl && <small className={`block text-xs font-medium ${cl.tone}`}>{cl.text}</small>}
                    </div>
                    <ChevronRight
                      className="h-3.5 w-3.5 text-fj-muted opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100 group-focus-visible:opacity-100"
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function CategoryChip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border bg-fj-surface px-[11px] py-1 text-[12.5px] transition-colors ${
        pressed
          ? "border-fj-ink font-semibold text-fj-ink shadow-[inset_0_0_0_1px_#111B33]"
          : "border-fj-line font-medium text-fj-muted hover:border-fj-muted hover:text-fj-ink"
      }`}
    >
      {children}
    </button>
  );
}
