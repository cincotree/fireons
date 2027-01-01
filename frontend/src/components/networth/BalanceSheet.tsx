"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronRight, Pencil, Plus } from "lucide-react";
import { CurrencySelect } from "@/components/CurrencySelect";
import { currencySymbol, formatDigits, formatMoney, formatShortDate } from "@/utils/money";
import { changeLabel } from "./NetWorthOverview";
import { accountLabel, displayValue, isStale, parseIsoDate, type Account, type Group, type GroupType, type Snapshot, type Totals } from "./model";
import { MASK, useHideAmounts } from "./HideAmounts";

const COLS = "grid grid-cols-[minmax(0,1fr)_96px_104px] sm:grid-cols-[minmax(0,1fr)_64px_120px_128px] gap-3";
const HIDE_ON_PHONE = "hidden sm:block";

export interface NewAccountInput {
  type: GroupType;
  category: string;
  name: string;
  note: string;
  currency: string;
  balance: number;
}

interface BalanceSheetProps {
  groups: Group[];
  totals: Totals;
  currency: string;
  baseline: Snapshot | null;
  openKeys: Set<string>;
  flashKey: string | null;
  freshAccountId: string | null;
  onToggle: (key: string) => void;
  onSetAllOpen: (open: boolean) => void;
  onEditAccount: (account: Account) => void;
  onAddAccount: (input: NewAccountInput) => Promise<string | null>;
  startAdding: boolean;
  onStartedAdding: () => void;
}

function money(value: number, currency: string) {
  return `${value < 0 ? "−" : ""}${currencySymbol(currency)}${formatDigits(Math.abs(value), currency)}`;
}

export function BalanceSheet({
  groups,
  totals,
  currency,
  baseline,
  openKeys,
  flashKey,
  freshAccountId,
  onToggle,
  onSetAllOpen,
  onEditAccount,
  onAddAccount,
  startAdding,
  onStartedAdding,
}: BalanceSheetProps) {
  const [form, setForm] = useState<{ type: GroupType; category: string } | null>(null);
  const { hidden } = useHideAmounts();
  const show = (value: number) => (hidden ? MASK : money(value, currency));
  const formRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (flashKey && flashRef.current) {
      flashRef.current.scrollIntoView({ block: "center", behavior: "smooth" });
      flashRef.current.focus({ preventScroll: true });
    }
  }, [flashKey]);

  const openForm = (type: GroupType, category?: string) => {
    const first = groups.find((g) => g.type === type);
    setForm({ type, category: category ?? first?.name ?? "__new" });
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };

  const accountCount = groups.reduce((s, g) => s + g.accounts.length, 0);
  useEffect(() => {
    if (!startAdding) return;
    openForm("Assets");
    onStartedAdding();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startAdding]);

  const assets = groups.filter((g) => g.type === "Assets");
  const liabilities = groups.filter((g) => g.type === "Liabilities");
  const allOpen = groups.length > 0 && groups.every((g) => openKeys.has(g.key));
  const assetsChange = baseline ? totals.assets - Number(baseline.total_assets) : null;
  const netWorthChange = baseline ? totals.netWorth - Number(baseline.net_worth) : null;

  const renderGroup = (g: Group) => {
    const open = openKeys.has(g.key);
    const isAsset = g.type === "Assets";
    const share = isAsset ? (totals.assets ? g.value / totals.assets : 0) : totals.liabilities ? g.value / totals.liabilities : 0;
    const prior = baseline?.categories?.[g.key];
    const cl = prior === undefined ? null : changeLabel(g, g.value - prior, currency, hidden);
    const panelId = `bs-${g.key.replace(/\W/g, "-")}`;
    return (
      <div key={g.key}>
        <button
          type="button"
          ref={flashKey === g.key ? flashRef : undefined}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => onToggle(g.key)}
          data-testid={`bs-group-${g.name}`}
          className={`${COLS} w-full items-center border-b border-fj-line py-2.5 text-left text-sm font-bold tabular-nums hover:bg-fj-accent/[0.06] ${
            flashKey === g.key ? "fj-flash" : ""
          }`}
        >
          <span className="flex min-w-0 items-center gap-[9px]">
            <ChevronRight
              className={`h-3.5 w-3.5 flex-none text-fj-muted transition-transform ${open ? "rotate-90" : ""}`}
              aria-hidden="true"
            />
            <i className="block h-2 w-2 flex-none rounded-full" style={{ background: g.color }} aria-hidden="true" />
            <span className="truncate">{g.name}</span>
          </span>
          <span className={`${HIDE_ON_PHONE} text-right`}>{Math.round(share * 100)}%</span>
          <span className={`truncate text-right ${cl ? cl.tone : "font-medium text-fj-muted"}`}>{cl ? cl.text : "—"}</span>
          <span className={`truncate text-right ${isAsset ? "" : "text-fj-neg"}`}>{show(g.value)}</span>
        </button>
        <div id={panelId} hidden={!open}>
          {g.accounts.map((account) => {
            const value = displayValue(account);
            const foreign = account.currency !== currency && account.balance !== null;
            const original = foreign && !hidden
              ? `${formatMoney(Number(account.balance), account.currency)} ${account.currency}${value !== null ? ` (${show(value)})` : ""}`
              : null;
            const stale = isStale(account);
            const updated = account.balance_date ? `Updated ${formatShortDate(parseIsoDate(account.balance_date))}` : null;
            const meta = [account.description, original]
              .filter(Boolean)
              .join(" · ");
            return (
              <div
                key={account.id}
                className={`${COLS} group items-center border-b border-fj-line py-2.5 pl-6 text-sm tabular-nums sm:pl-10 ${
                  freshAccountId === account.id ? "fj-flash" : ""
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onEditAccount(account)}
                    className="flex min-w-0 flex-col text-left leading-tight hover:text-fj-accent-deep"
                  >
                    <span className="truncate">{accountLabel(account)}</span>
                    {meta && <small className="truncate text-xs text-fj-muted">{meta}</small>}
                    {updated && (
                      <small
                        className={`text-xs ${stale ? "font-medium text-[#8A5A00]" : "truncate text-fj-muted"}`}
                        data-testid="account-updated"
                      >
                        {updated}
                        {stale ? " · over 90 days ago" : ""}
                      </small>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditAccount(account)}
                    aria-label="Edit account"
                    title="Edit account"
                    className="flex-none rounded-[2px] p-1 text-fj-muted opacity-0 transition-opacity hover:bg-fj-wash hover:text-fj-accent-deep focus-visible:opacity-100 group-hover:opacity-100"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                </span>
                <span className={`${HIDE_ON_PHONE} text-right text-fj-muted`}>
                  {value !== null && g.value ? `${Math.round((value / g.value) * 100)}%` : ""}
                </span>
                <span />
                <span className="truncate text-right">
                  {!account.rate_available ? (
                    <span className="text-[#8A5A00]" title="Exchange rate unavailable">
                      rate unavailable
                    </span>
                  ) : value !== null ? (
                    show(value)
                  ) : (
                    <span className="text-fj-muted">No balance</span>
                  )}
                </span>
              </div>
            );
          })}
          <button
            type="button"
            onClick={() => openForm(g.type, g.name)}
            className="block w-full border-b border-fj-line py-2.5 pl-6 text-left text-[13px] font-semibold text-fj-accent-deep hover:bg-fj-accent/[0.06] sm:pl-10"
          >
            + Add to {g.name}
          </button>
        </div>
      </div>
    );
  };

  const header = (title: string) => (
    <h3 className={`${COLS} items-end border-b border-fj-ink pb-2 pt-3.5 text-[11px] font-semibold uppercase leading-tight tracking-[0.08em] text-fj-muted`}>
      <span>{title}</span>
      <span className={`${HIDE_ON_PHONE} text-right`}>Share</span>
      <span className="text-right">P/L (12 months)</span>
      <span className="text-right">Value</span>
    </h3>
  );

  return (
    <div>
      <div className="mb-[18px] flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold tracking-[-0.035em]">
          Balance sheet
          <span className="ml-2 text-sm font-semibold tracking-normal text-fj-muted">
            {accountCount} {accountCount === 1 ? "account" : "accounts"}
          </span>
        </h2>
        <div className="flex items-center gap-4">
          {groups.length > 0 && (
            <button type="button" onClick={() => onSetAllOpen(!allOpen)} className="text-sm font-semibold text-fj-accent-deep hover:underline">
              {allOpen ? "Collapse all" : "Expand all"}
            </button>
          )}
          <button
            type="button"
            disabled={form !== null}
            onClick={() => openForm("Assets")}
            className="inline-flex h-10 items-center gap-2 rounded-[2px] border border-fj-line bg-fj-surface px-4 text-sm font-semibold text-fj-ink transition-colors hover:border-fj-accent hover:text-fj-accent-deep disabled:cursor-default disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add account
          </button>
        </div>
      </div>

      <div ref={formRef}>
        {form && (
          <AddAccountForm
            key={`${form.type}:${form.category}`}
            groups={groups}
            initialType={form.type}
            initialCategory={form.category}
            displayCurrency={currency}
            onCancel={() => setForm(null)}
            onSubmit={async (input) => {
              const error = await onAddAccount(input);
              if (!error) setForm(null);
              return error;
            }}
          />
        )}
      </div>

      {groups.length === 0 ? (
        <p className="border-t border-fj-line py-8 text-center text-sm text-fj-muted">
          No accounts yet. Add one, or import a statement.
        </p>
      ) : (
        <div className="mt-2 grid gap-x-12 gap-y-6 lg:grid-cols-2">
          <div className="min-w-0">
            {header("Assets")}
            {assets.map(renderGroup)}
            {assets.length === 0 && <div className="border-b border-fj-line py-2.5 text-sm text-fj-muted">No assets yet</div>}
            <div className={`${COLS} border-b-[3px] border-double border-fj-ink py-2.5 text-[15px] font-extrabold tabular-nums`}>
              <span>Total assets</span>
              <span className={`${HIDE_ON_PHONE} text-right`}>100%</span>
              <span className={`text-right ${assetsChange === null ? "font-medium text-fj-muted" : changeLabel({ type: "Assets" }, assetsChange, currency, hidden).tone}`}>
                {assetsChange === null ? "—" : changeLabel({ type: "Assets" }, assetsChange, currency, hidden).text}
              </span>
              <span className="text-right" data-testid="bs-total-assets">{show(totals.assets)}</span>
            </div>
          </div>
          <div className="min-w-0">
            {header("Liabilities and net worth")}
            {liabilities.map(renderGroup)}
            {liabilities.length === 0 && <div className="border-b border-fj-line py-2.5 text-sm text-fj-muted">No loans or dues yet</div>}
            <div className={`${COLS} border-b border-fj-line py-2.5 text-sm font-bold tabular-nums`}>
              <span>Total liabilities</span>
              <span className={HIDE_ON_PHONE} />
              <span />
              <span className="text-right text-fj-neg" data-testid="bs-total-liabilities">{show(totals.liabilities)}</span>
            </div>
            <div
              className={`${COLS} -mx-[11px] mt-3.5 border border-fj-line bg-fj-wash px-2.5 py-2.5 text-sm font-bold tabular-nums`}
              data-testid="bs-net-worth"
            >
              <span>Net worth</span>
              <span className={HIDE_ON_PHONE} />
              <span className={`text-right ${netWorthChange === null ? "font-medium text-fj-muted" : changeLabel({ type: "Assets" }, netWorthChange, currency, hidden).tone}`}>
                {netWorthChange === null ? "—" : changeLabel({ type: "Assets" }, netWorthChange, currency, hidden).text}
              </span>
              <span className="text-right">{show(totals.netWorth)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface AddAccountFormProps {
  groups: Group[];
  initialType: GroupType;
  initialCategory: string;
  displayCurrency: string;
  onCancel: () => void;
  onSubmit: (input: NewAccountInput) => Promise<string | null>;
}

function AddAccountForm({ groups, initialType, initialCategory, displayCurrency, onCancel, onSubmit }: AddAccountFormProps) {
  const [type, setType] = useState<GroupType>(initialType);
  const [category, setCategory] = useState(initialCategory);
  const [newCategory, setNewCategory] = useState("");
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [currency, setCurrency] = useState(displayCurrency);
  const [balance, setBalance] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [failedSubmits, setFailedSubmits] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const newCategoryRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (category === "__new" ? newCategoryRef : nameRef).current?.focus();
  }, [category, type]);

  useEffect(() => {
    if (failedSubmits === 0) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [failedSubmits]);

  const categories = groups.filter((g) => g.type === type);
  const amount = Number(balance.replace(/[,\s]/g, ""));
  const isAsset = type === "Assets";

  const switchType = (next: GroupType) => {
    if (next === type) return;
    setType(next);
    setCategory(groups.find((g) => g.type === next)?.name ?? "__new");
    setErrors({});
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const found: Record<string, string> = {};
    const categoryName = category === "__new" ? newCategory.trim() : category;
    if (category === "__new") {
      if (!categoryName) found.newCategory = "Name the new category.";
      else if (categoryName.includes(":")) found.newCategory = "Remove the colon from the category name.";
      else if (groups.some((g) => g.type === type && g.name.toLowerCase() === categoryName.toLowerCase()))
        found.newCategory = "That category already exists. Pick it from the list.";
    }
    if (!name.trim()) found.name = "Enter a name so you can find this account later.";
    else if (name.includes(":")) found.name = "Remove the colon from the account name.";
    if (!balance.trim()) found.balance = `Enter the ${isAsset ? "balance" : "amount owed"}.`;
    else if (!(amount > 0)) found.balance = "Enter an amount above zero, using digits only.";
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length) {
      setFailedSubmits((n) => n + 1);
      return;
    }
    setSaving(true);
    const error = await onSubmit({ type, category: categoryName, name: name.trim(), note: note.trim(), currency, balance: amount });
    setSaving(false);
    if (error) setServerError(error);
  };

  const field = "flex min-w-0 flex-col gap-[5px]";
  const labelCls = "text-[12.5px] font-semibold text-fj-muted";
  const inputCls =
    "h-[38px] w-full min-w-0 rounded-[2px] border bg-fj-bg px-2.5 text-sm focus:outline focus:outline-2 focus:-outline-offset-1 focus:outline-fj-accent";
  const err = (key: string) =>
    errors[key] ? (
      <span id={`err-${key}`} className="text-xs text-fj-neg">
        {errors[key]}
      </span>
    ) : null;
  const invalid = (key: string) => (errors[key] ? { "aria-invalid": true, "aria-describedby": `err-${key}` } : {});

  return (
    <form
      ref={formRef}
      data-add-form
      noValidate
      onSubmit={submit}
      className="mb-2 mt-3 rounded-[3px] border border-fj-line bg-fj-surface px-5 pb-5 pt-[18px]"
    >
      <h3 className="mb-3.5 text-base font-bold tracking-[-0.02em]">Add an account</h3>
      {serverError && (
        <p role="alert" className="mb-3 border-l-2 border-fj-neg bg-[#FBEDEA] px-3 py-2 text-sm text-fj-neg">
          {serverError}
        </p>
      )}
      <div className="grid grid-cols-2 gap-x-4 gap-y-3.5 md:grid-cols-6">
        <div className={`${field} col-span-2`}>
          <span className={labelCls} id="add-type-label">
            Type
          </span>
          <div role="group" aria-labelledby="add-type-label" className="flex h-[38px] overflow-hidden rounded-[2px] border border-fj-line">
            {(["Assets", "Liabilities"] as GroupType[]).map((t, i) => (
              <button
                key={t}
                type="button"
                aria-pressed={type === t}
                data-testid={`account-type-${t === "Assets" ? "asset" : "liability"}`}
                onClick={() => switchType(t)}
                className={`flex-1 text-[13.5px] font-semibold ${i ? "border-l border-fj-line" : ""} ${
                  type === t ? "bg-fj-ink text-fj-bg" : "bg-fj-bg text-fj-muted"
                }`}
              >
                {t === "Assets" ? "Asset" : "Liability"}
              </button>
            ))}
          </div>
        </div>
        <div className={`${field} col-span-2`}>
          <label htmlFor="add-category" className={labelCls}>
            Category
          </label>
          <select
            id="add-category"
            data-testid="account-category-select"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setErrors({});
            }}
            className={`${inputCls} border-fj-line`}
          >
            {categories.map((g) => (
              <option key={g.key} value={g.name}>
                {g.name}
              </option>
            ))}
            <option value="__new">New category…</option>
          </select>
        </div>
        <div className={`${field} col-span-2`}>
          {category === "__new" && (
            <>
              <label htmlFor="add-new-category" className={labelCls}>
                New category name
              </label>
              <input
                id="add-new-category"
                ref={newCategoryRef}
                data-testid="account-category-new-input"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder={isAsset ? "e.g. Gold" : "e.g. Credit card"}
                className={`${inputCls} ${errors.newCategory ? "border-fj-neg" : "border-fj-line"}`}
                {...invalid("newCategory")}
              />
              {err("newCategory")}
            </>
          )}
        </div>
        <div className={`${field} col-span-2 md:col-span-3`}>
          <label htmlFor="add-name" className={labelCls}>
            Account name
          </label>
          <input
            id="add-name"
            ref={nameRef}
            data-testid="account-name-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={isAsset ? "e.g. Kotak Savings" : "e.g. HDFC Regalia card"}
            className={`${inputCls} ${errors.name ? "border-fj-neg" : "border-fj-line"}`}
            {...invalid("name")}
          />
          {err("name")}
        </div>
        <div className={`${field} col-span-2 md:col-span-3`}>
          <label htmlFor="add-note" className={labelCls}>
            Note
          </label>
          <input
            id="add-note"
            data-testid="account-note-input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Last 4 digits, folio or maturity"
            className={`${inputCls} border-fj-line`}
          />
          <span className="text-xs text-fj-muted">Optional. Shown under the account name.</span>
        </div>
        <div className={`${field} col-span-1 md:col-span-2`}>
          <label htmlFor="add-currency" className={labelCls}>
            Currency
          </label>
          <CurrencySelect id="add-currency" testId="account-currency-select" value={currency} onChange={setCurrency} className="w-full" />
        </div>
        <div className={`${field} col-span-1 md:col-span-2`}>
          <label htmlFor="add-balance" className={labelCls}>
            {isAsset ? "Current balance" : "Amount owed"}
          </label>
          <input
            id="add-balance"
            data-testid="account-balance-input"
            inputMode="decimal"
            value={balance}
            onChange={(e) => setBalance(e.target.value)}
            placeholder="0"
            className={`${inputCls} ${errors.balance ? "border-fj-neg" : "border-fj-line"}`}
            {...invalid("balance")}
          />
          {err("balance")}
        </div>
        <div className={`${field} col-span-2`}>
          <span className={labelCls}>Shown as</span>
          <span className="flex h-[38px] items-center font-bold tabular-nums" data-testid="account-balance-preview">
            {amount > 0 ? formatMoney(amount, currency, currency === "JPY" ? 0 : 2) : "—"}
          </span>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-end gap-2">
        <button type="button" onClick={onCancel} className="h-[38px] px-4 text-sm font-semibold text-fj-muted hover:text-fj-ink">
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          data-testid="account-submit"
          className="inline-flex h-[38px] items-center rounded-[2px] bg-fj-accent px-4 text-sm font-semibold text-white shadow-[0_8px_18px_-8px_rgba(47,141,179,0.7)] hover:bg-fj-accent-deep disabled:opacity-60"
        >
          {saving ? "Adding..." : "Add account"}
        </button>
      </div>
    </form>
  );
}
