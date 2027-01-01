"use client";

import { useState } from "react";
import { AlertTriangle, Upload } from "lucide-react";
import { formatCompact, formatShortDate } from "@/utils/money";
import { useHideAmounts } from "./HideAmounts";
import { STALE_DAYS, type Account, type Holding, type MonthChange, type Slice } from "./model";

const MONTH_LETTERS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const pct = (share: number) => `${Math.round(share * 100)}%`;

function CardTitle({ id, children, aside }: { id: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 id={id} className="text-[19px] font-bold tracking-[-0.035em]">
        {children}
      </h2>
      {aside && <span className="text-right text-[12.5px] text-fj-muted">{aside}</span>}
    </div>
  );
}

interface AllocationProps {
  slices: Slice[];
  currency: string;
  untyped: Account[];
  fundCategories: string[];
  onPickType: (accountId: string, category: string) => Promise<string | null>;
}

export function Allocation({ slices, currency, untyped, fundCategories, onPickType }: AllocationProps) {
  const { hidden } = useHideAmounts();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  if (slices.length === 0) return null;

  const pick = async (accountId: string, category: string) => {
    if (!category) return;
    setSaving(accountId);
    setError(null);
    const failed = await onPickType(accountId, category);
    setSaving(null);
    if (failed) setError(failed);
  };

  return (
    <section data-testid="allocation" aria-labelledby="allocation-title" className="min-w-0">
      <CardTitle id="allocation-title" aside="By what you own">
        Allocation
      </CardTitle>
      <div className="flex h-3 gap-[2px] overflow-hidden rounded-[2px]" aria-hidden="true">
        {slices.map((s) => (
          <i key={s.key} className="block h-full" style={{ width: `${s.share * 100}%`, background: s.color }} />
        ))}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-5 lg:grid-cols-1 xl:grid-cols-2">
        {slices.map((s) => (
          <li
            key={s.key}
            data-testid={`allocation-${s.key}`}
            className="flex items-center justify-between gap-2 border-t border-fj-line py-2 text-[13.5px] sm:text-[14px]"
          >
            <span className="flex min-w-0 items-center gap-2">
              <i className="block h-2.5 w-2.5 flex-none rounded-[2px]" style={{ background: s.color }} aria-hidden="true" />
              <span className="truncate">{s.name}</span>
            </span>
            <span className="whitespace-nowrap tabular-nums">
              <b className="font-bold">{pct(s.share)}</b>
              {!hidden && <span className="ml-2 hidden text-[12.5px] text-fj-muted sm:inline">{formatCompact(s.value, currency)}</span>}
            </span>
          </li>
        ))}
      </ul>
      {untyped.length > 0 && (
        <div className="mt-3 rounded-[3px] border border-fj-line bg-fj-wash px-3.5 py-3" data-testid="untyped-funds">
          <p className="text-[13.5px] font-semibold">
            {untyped.length === 1 ? "1 fund needs a type" : `${untyped.length} funds need a type`}
          </p>
          <p className="mt-0.5 text-[12.5px] text-fj-muted">We couldn’t tell from the name. Pick one so it counts in the right place.</p>
          <ul className="mt-2 space-y-2">
            {untyped.map((a) => {
              const name = a.name.split(":").pop() ?? a.name;
              return (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 text-[13.5px]">
                  <span className="min-w-0 truncate">{name}</span>
                  <select
                    aria-label={`Type of ${name}`}
                    disabled={saving === a.id}
                    defaultValue=""
                    onChange={(e) => pick(a.id, e.target.value)}
                    className="h-8 rounded-[2px] border border-fj-line bg-fj-bg px-2 text-[13px]"
                  >
                    <option value="" disabled>
                      Pick a type
                    </option>
                    {fundCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </li>
              );
            })}
          </ul>
          {error && (
            <p role="alert" className="mt-2 text-[12.5px] text-fj-neg">
              {error}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

export function TopHoldings({ holdings, currency }: { holdings: Holding[]; currency: string }) {
  const { hidden } = useHideAmounts();
  if (holdings.length === 0) return null;
  return (
    <section data-testid="top-holdings" aria-labelledby="top-holdings-title" className="min-w-0">
      <CardTitle id="top-holdings-title" aside="Share of assets">
        Top holdings
      </CardTitle>
      <ol>
        {holdings.map((h) => (
          <li key={h.account.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-fj-line py-2 first:border-t-0">
            <span className="min-w-0">
              <b className="block truncate text-[14px] font-medium">{h.name}</b>
              <span className="text-xs text-fj-muted">{h.category}</span>
            </span>
            <span className="whitespace-nowrap text-right tabular-nums">
              <b className="text-[14px] font-bold">{pct(h.share)}</b>
              {!hidden && <small className="block text-xs text-fj-muted">{formatCompact(h.value, currency)}</small>}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

const TILE: Record<MonthChange["state"], string> = {
  up: "bg-fj-pos",
  down: "bg-fj-neg",
  flat: "bg-fj-line",
  none: "border border-dashed border-fj-line bg-transparent",
};

const WORD: Record<MonthChange["state"], string> = {
  up: "up",
  down: "down",
  flat: "no change",
  none: "no update",
};

export function MonthlyGrid({ months, currency }: { months: MonthChange[]; currency: string }) {
  const { hidden } = useHideAmounts();
  if (months.length === 0) return null;
  const count = (state: MonthChange["state"]) => months.filter((m) => m.state === state).length;
  const summary = [
    `up ${count("up")}`,
    `down ${count("down")}`,
    count("flat") ? `no change ${count("flat")}` : null,
    count("none") ? `no update ${count("none")}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const describe = (m: MonthChange) => {
    const label = `${MONTH_NAMES[m.month.getMonth()]} ${m.month.getFullYear()}`;
    if (m.change === null || m.state === "none") return `${label}: no update`;
    return hidden ? `${label}: ${WORD[m.state]}` : `${label}: ${formatCompact(m.change, currency, true)}`;
  };
  return (
    <section data-testid="monthly-grid" aria-labelledby="monthly-title" className="min-w-0">
      <CardTitle id="monthly-title" aside="Net worth change, month on month">
        Last 12 months
      </CardTitle>
      <ol className="grid grid-cols-12 gap-1.5">
        {months.map((m) => (
          <li key={m.month.getTime()} className="flex flex-col items-center gap-1">
            <span
              className={`block aspect-square w-full rounded-[2px] ${TILE[m.state]}`}
              title={describe(m)}
              data-state={m.state}
            />
            <span className="sr-only">{describe(m)}</span>
            <span aria-hidden="true" className="text-[11px] text-fj-muted">
              {MONTH_LETTERS[m.month.getMonth()]}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-[12.5px] text-fj-muted" data-testid="monthly-summary">
        {summary}
      </p>
    </section>
  );
}

export function StaleNotice({ stale, onImport }: { stale: Account[]; onImport: () => void }) {
  if (stale.length === 0) return null;
  const oldest = stale
    .map((a) => a.balance_date as string)
    .sort()[0];
  return (
    <div
      data-testid="stale-notice"
      role="status"
      className="mt-4 flex flex-wrap items-center justify-between gap-3 border-l-2 border-fj-amber bg-[#FDF5E6] px-4 py-3 text-[13.5px]"
    >
      <span className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 flex-none text-[#8A5A00]" aria-hidden="true" />
        <span>
          {stale.length === 1 ? "1 account hasn’t" : `${stale.length} accounts haven’t`} been updated in over {STALE_DAYS} days
          <span className="text-fj-muted"> · oldest {formatShortDate(new Date(`${oldest}T00:00:00`))}</span>
        </span>
      </span>
      <button
        type="button"
        onClick={onImport}
        className="inline-flex items-center gap-1.5 font-semibold text-fj-accent-deep hover:underline"
      >
        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
        Import newer statements
      </button>
    </div>
  );
}

