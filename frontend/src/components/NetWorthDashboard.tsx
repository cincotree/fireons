"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { Modal, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/modal";
import { authFetch, getBaseHttpUrl } from "@/utils/api";
import { categoryCountBucket, track } from "@/utils/analytics";
import { useAuth } from "@/contexts/AuthContext";
import { CurrencySelect } from "@/components/CurrencySelect";
import { formatDigits, currencySymbol } from "@/utils/money";
import { StatementImportFlow } from "@/components/StatementImportFlow";
import { NetWorthOverview } from "@/components/networth/NetWorthOverview";
import { BalanceSheet, type NewAccountInput } from "@/components/networth/BalanceSheet";
import { HideAmountsProvider, HideAmountsToggle } from "@/components/networth/HideAmounts";
import {
  allocationOf,
  buildGroups,
  buildSeries,
  isoDate,
  milestonesOf,
  monthlyChanges,
  parseIsoDate,
  rangeStart,
  staleAccounts,
  startOfToday,
  topHoldings,
  totalsOf,
  untypedFunds,
  type Account,
  type HistoryResponse,
  type RangeKey,
} from "@/components/networth/model";

type Tab = "overview" | "balance-sheet";

const JSON_HEADERS = { "Content-Type": "application/json" };

async function errorDetail(response: Response, fallback: string) {
  try {
    const body = await response.json();
    return typeof body.detail === "string" ? body.detail : fallback;
  } catch {
    return fallback;
  }
}

export function NetWorthDashboard() {
  return (
    <HideAmountsProvider>
      <Dashboard />
    </HideAmountsProvider>
  );
}

function Dashboard() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { user } = useAuth();
  const [currency, setCurrency] = useState(user?.primary_currency ?? "INR");
  const [range, setRange] = useState<RangeKey>("1Y");
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [yearHistory, setYearHistory] = useState<HistoryResponse | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [tab, setTabState] = useState<Tab>("overview");
  const [openKeys, setOpenKeys] = useState<Set<string>>(new Set());
  const [flashKey, setFlashKey] = useState<string | null>(null);
  const [freshAccountId, setFreshAccountId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [startAdding, setStartAdding] = useState(false);
  const [fundCategories, setFundCategories] = useState<string[]>([]);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>();
  const hasUnseenImportRef = useRef(false);
  const initialOpenApplied = useRef(false);

  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [editType, setEditType] = useState<"Assets" | "Liabilities">("Assets");
  const [editCategory, setEditCategory] = useState("");
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editCurrency, setEditCurrency] = useState("INR");
  const [editBalance, setEditBalance] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [accountToClose, setAccountToClose] = useState<Account | null>(null);

  const setTab = useCallback((next: Tab) => {
    setTabState(next);
    if (typeof window !== "undefined" && window.location.hash.slice(1) !== next) {
      window.history.replaceState(null, "", `#${next}`);
    }
  }, []);

  useEffect(() => {
    const fromHash = () => setTabState(window.location.hash.slice(1) === "balance-sheet" ? "balance-sheet" : "overview");
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  const showToast = (message: string) => {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3600);
  };

  const fetchAccounts = useCallback(async () => {
    setError(null);
    try {
      const response = await authFetch(`${getBaseHttpUrl()}/api/accounts?display_currency=${currency}`);
      if (!response.ok) throw new Error("Failed to fetch data");
      setAccounts(await response.json());
    } catch (err) {
      console.error("Error fetching data:", err);
      setError("Could not load your accounts. Check your connection and reload the page.");
    } finally {
      setIsLoading(false);
    }
  }, [currency]);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts, version]);

  useEffect(() => {
    authFetch(`${getBaseHttpUrl()}/api/fund-categories`)
      .then((res) => (res.ok ? res.json() : []))
      .then(setFundCategories)
      .catch(() => setFundCategories([]));
  }, []);

  const viewTracked = useRef(false);
  useEffect(() => {
    if (isLoading || error || viewTracked.current) return;
    viewTracked.current = true;
    track("net_worth_viewed", {
      has_accounts: accounts.length > 0,
      account_count_bucket: categoryCountBucket(accounts.length),
    });
  }, [isLoading, error, accounts.length]);

  useEffect(() => {
    let cancelled = false;
    const today = startOfToday();
    const load = (start: Date) =>
      authFetch(`${getBaseHttpUrl()}/api/networth-history?${new URLSearchParams({ currency, start_date: isoDate(start) })}`, {}).then((res) => {
        if (!res.ok) throw new Error("Failed to fetch net worth history");
        return res.json() as Promise<HistoryResponse>;
      });
    setHistoryLoading(true);
    setHistoryError(null);
    Promise.all([load(rangeStart(range, today)), range === "1Y" ? null : load(rangeStart("1Y", today))])
      .then(([forRange, forYear]) => {
        if (cancelled) return;
        setHistory(forRange);
        setYearHistory(forYear ?? forRange);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("Error fetching net worth history:", err);
        setHistoryError("Could not load your net worth history.");
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currency, range, version]);

  const groups = useMemo(() => buildGroups(accounts), [accounts]);
  const totals = useMemo(() => totalsOf(groups), [groups]);
  const today = startOfToday();
  const firstLoaded = range === "All" && history?.data.length ? parseIsoDate(history.data[0].date) : null;
  const start = range === "All" ? firstLoaded ?? rangeStart("1Y", today) : rangeStart(range, today);
  const points = useMemo(
    () => buildSeries(history, groups, totals, start, today),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [history, groups, totals, start.getTime(), today.getTime()]
  );
  const excludedCount = accounts.filter((a) => !a.rate_available).length;
  const slices = useMemo(() => allocationOf(accounts), [accounts]);
  const untyped = useMemo(() => untypedFunds(accounts), [accounts]);
  const holdings = useMemo(() => topHoldings(accounts), [accounts]);
  const stale = useMemo(() => staleAccounts(accounts), [accounts]);
  const months = useMemo(() => monthlyChanges(yearHistory, totals), [yearHistory, totals]);
  const milestones = useMemo(() => milestonesOf(points, currency), [points, currency]);

  const pickFundType = async (accountId: string, category: string): Promise<string | null> => {
    try {
      const response = await authFetch(`${getBaseHttpUrl()}/api/fire-health/holdings/${accountId}/fund-category`, {
        method: "PUT",
        headers: JSON_HEADERS,
        body: JSON.stringify({ category }),
      });
      if (!response.ok) return await errorDetail(response, "Could not save the fund type. Try again.");
      refresh();
      return null;
    } catch {
      return "Could not reach Fireons. Check your connection and try again.";
    }
  };

  useEffect(() => {
    if (!initialOpenApplied.current && groups.length > 0) {
      initialOpenApplied.current = true;
      setOpenKeys(new Set([groups[0].key]));
    }
  }, [groups]);

  const refresh = () => setVersion((v) => v + 1);

  const closeImportModal = () => {
    setIsImportModalOpen(false);
    if (hasUnseenImportRef.current) {
      hasUnseenImportRef.current = false;
      refresh();
    }
  };

  const openCategory = (key: string) => {
    setOpenKeys((prev) => new Set(prev).add(key));
    setFlashKey(key);
    setTab("balance-sheet");
    setTimeout(() => setFlashKey(null), 1800);
  };

  const addAccount = async (input: NewAccountInput): Promise<string | null> => {
    try {
      const created = await authFetch(`${getBaseHttpUrl()}/api/accounts`, {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({
          name: `${input.type}:${input.category}:${input.name}`,
          currency: input.currency,
          description: input.note || null,
        }),
      });
      if (!created.ok) return await errorDetail(created, "Could not add the account. Try again.");
      const account = await created.json();
      const balance = await authFetch(`${getBaseHttpUrl()}/api/accounts/${account.id}/balance`, {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ amount: input.balance, currency: input.currency }),
      });
      if (!balance.ok) {
        refresh();
        return await errorDetail(balance, "The account was added but its balance was not saved. Open it to set the balance.");
      }
      track("account_added", { account_type: input.type, method: "manual" });
      const key = `${input.type}:${input.category}`;
      setOpenKeys((prev) => new Set(prev).add(key));
      setFreshAccountId(account.id);
      setTimeout(() => setFreshAccountId(null), 1800);
      refresh();
      showToast(`Added ${input.name} to ${input.category}.`);
      return null;
    } catch {
      return "Could not reach Fireons. Check your connection and try again.";
    }
  };

  const openEdit = (account: Account) => {
    const parts = account.name.split(":");
    setEditingAccount(account);
    setEditType(parts[0] === "Liabilities" ? "Liabilities" : "Assets");
    setEditCategory(parts[1] ?? "");
    setEditName(parts.slice(2).join(":"));
    setEditDescription(account.description ?? "");
    setEditCurrency(account.currency);
    setEditBalance(account.balance?.toString() ?? "");
    setEditError(null);
  };

  const saveEdit = async () => {
    if (!editingAccount) return;
    if (!editCategory.trim() || !editName.trim()) {
      setEditError("Enter both a category and an account name.");
      return;
    }
    try {
      const updated = await authFetch(`${getBaseHttpUrl()}/api/accounts/${editingAccount.id}`, {
        method: "PUT",
        headers: JSON_HEADERS,
        body: JSON.stringify({
          name: `${editType}:${editCategory.trim()}:${editName.trim()}`,
          currency: editCurrency,
          description: editDescription || null,
        }),
      });
      if (!updated.ok) {
        setEditError(await errorDetail(updated, "Could not save the account."));
        return;
      }
      const next = editBalance.trim() ? Number(editBalance) : null;
      if (next !== null && !Number.isNaN(next) && next !== Number(editingAccount.balance)) {
        const balance = await authFetch(`${getBaseHttpUrl()}/api/accounts/${editingAccount.id}/balance`, {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ amount: next, currency: editCurrency }),
        });
        if (!balance.ok) {
          setEditError(await errorDetail(balance, "Could not update the balance."));
          return;
        }
      }
      setEditingAccount(null);
      refresh();
    } catch {
      setEditError("Could not reach Fireons. Check your connection and try again.");
    }
  };

  const confirmClose = async () => {
    if (!accountToClose) return;
    const response = await authFetch(`${getBaseHttpUrl()}/api/accounts/${accountToClose.id}/close`, {
      method: "POST",
    });
    if (!response.ok) {
      setAccountToClose(null);
      showToast(await errorDetail(response, "Could not close the account. Try again."));
      return;
    }
    setAccountToClose(null);
    refresh();
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-16">
        <p className="text-sm text-fj-muted">Loading net worth data...</p>
      </div>
    );
  }

  const tabClass = (active: boolean) =>
    `-mb-px inline-flex items-baseline gap-2 border-b-2 py-2.5 text-[14.5px] font-semibold transition-colors ${
      active ? "border-fj-accent text-fj-ink" : "border-transparent text-fj-muted hover:text-fj-ink"
    }`;

  const inputCls = "w-full rounded-[2px] border border-fj-line bg-fj-bg px-3 py-2 text-sm";

  return (
    <div className="mx-auto max-w-[1280px] px-4 pb-24 pt-6 sm:px-7">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[30px] font-bold leading-tight tracking-[-0.035em]">Your net worth</h1>
          <p className="mt-1 text-sm text-fj-muted">Every account you hold, totalled in one currency.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="display-currency">
            Display currency
          </label>
          <CurrencySelect
            id="display-currency"
            testId="display-currency-select"
            value={currency}
            onChange={setCurrency}
            className="min-w-[104px]"
          />
          <HideAmountsToggle />
          <button
            type="button"
            onClick={() => setIsImportModalOpen(true)}
            className="inline-flex h-10 items-center gap-2 rounded-[2px] bg-fj-accent px-4 text-sm font-semibold text-white shadow-[0_8px_18px_-8px_rgba(47,141,179,0.7)] transition-colors hover:bg-fj-accent-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fj-accent focus-visible:ring-offset-2"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Import statement
          </button>
        </div>
      </header>

      <div
        role="tablist"
        aria-label="Net worth views"
        className="mb-7 mt-5 flex gap-7 border-b border-fj-line"
        onKeyDown={(e) => {
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          const next = tab === "overview" ? "balance-sheet" : "overview";
          setTab(next);
          document.getElementById(`tab-${next}`)?.focus();
        }}
      >
        <button
          type="button"
          role="tab"
          id="tab-overview"
          aria-selected={tab === "overview"}
          aria-controls="panel-overview"
          tabIndex={tab === "overview" ? 0 : -1}
          onClick={() => setTab("overview")}
          className={tabClass(tab === "overview")}
        >
          Overview
        </button>
        <button
          type="button"
          role="tab"
          id="tab-balance-sheet"
          aria-selected={tab === "balance-sheet"}
          aria-controls="panel-balance-sheet"
          tabIndex={tab === "balance-sheet" ? 0 : -1}
          onClick={() => setTab("balance-sheet")}
          className={tabClass(tab === "balance-sheet")}
        >
          Balance sheet
        </button>
      </div>

      {error && (
        <div className="mb-6 border-l-2 border-fj-neg bg-[#FBEDEA] px-4 py-3 text-sm text-fj-neg" role="alert">
          {error}
        </div>
      )}

      <div id="panel-overview" role="tabpanel" aria-labelledby="tab-overview" hidden={tab !== "overview"}>
        {tab === "overview" && (
          <NetWorthOverview
            groups={groups}
            totals={totals}
            points={points}
            start={start}
            end={today}
            range={range}
            onRangeChange={setRange}
            currency={currency}
            excludedCount={excludedCount}
            historyLoading={historyLoading}
            historyError={historyError}
            onOpenCategory={openCategory}
            onImport={() => setIsImportModalOpen(true)}
            onAddManually={() => {
              setTab("balance-sheet");
              setStartAdding(true);
            }}
            slices={slices}
            untyped={untyped}
            fundCategories={fundCategories}
            onPickType={pickFundType}
            holdings={holdings}
            months={months}
            stale={stale}
            milestones={milestones}
          />
        )}
      </div>

      <div id="panel-balance-sheet" role="tabpanel" aria-labelledby="tab-balance-sheet" hidden={tab !== "balance-sheet"}>
        {tab === "balance-sheet" && (
          <BalanceSheet
            groups={groups}
            totals={totals}
            currency={currency}
            baseline={yearHistory?.baseline ?? null}
            openKeys={openKeys}
            flashKey={flashKey}
            freshAccountId={freshAccountId}
            onToggle={(key) =>
              setOpenKeys((prev) => {
                const next = new Set(prev);
                if (next.has(key)) next.delete(key);
                else next.add(key);
                return next;
              })
            }
            onSetAllOpen={(open) => setOpenKeys(open ? new Set(groups.map((g) => g.key)) : new Set())}
            onEditAccount={openEdit}
            onAddAccount={addAccount}
            startAdding={startAdding}
            onStartedAdding={() => setStartAdding(false)}
          />
        )}
      </div>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-20 max-w-[calc(100%-32px)] -translate-x-1/2 rounded-[3px] bg-fj-ink px-4 py-2.5 text-sm font-medium text-fj-bg"
        >
          {toast}
        </div>
      )}

      <Modal open={editingAccount !== null} onOpenChange={(open) => !open && setEditingAccount(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit account</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            <div>
              <label htmlFor="edit-type" className="mb-1 block text-sm font-medium">
                Account type
              </label>
              <select
                id="edit-type"
                data-testid="account-type-select"
                className={inputCls}
                value={editType}
                onChange={(e) => setEditType(e.target.value as "Assets" | "Liabilities")}
              >
                <option value="Assets">Assets</option>
                <option value="Liabilities">Liabilities</option>
              </select>
            </div>
            <div>
              <label htmlFor="edit-category" className="mb-1 block text-sm font-medium">
                Category
              </label>
              <input id="edit-category" className={inputCls} value={editCategory} onChange={(e) => setEditCategory(e.target.value)} />
            </div>
            <div>
              <label htmlFor="edit-name" className="mb-1 block text-sm font-medium">
                Account name
              </label>
              <input id="edit-name" className={inputCls} value={editName} onChange={(e) => setEditName(e.target.value)} />
            </div>
            <div>
              <label htmlFor="edit-currency" className="mb-1 block text-sm font-medium">
                Currency
              </label>
              <CurrencySelect id="edit-currency" testId="edit-currency-select" value={editCurrency} onChange={setEditCurrency} className="w-full" />
            </div>
            <div>
              <label htmlFor="edit-balance" className="mb-1 block text-sm font-medium">
                Current balance ({editCurrency})
              </label>
              <input
                id="edit-balance"
                type="number"
                step="0.01"
                className={inputCls}
                value={editBalance}
                onChange={(e) => setEditBalance(e.target.value)}
              />
            </div>
            <div className="col-span-2">
              <label htmlFor="edit-description" className="mb-1 block text-sm font-medium">
                Note
              </label>
              <input
                id="edit-description"
                className={inputCls}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                placeholder="Last 4 digits, folio or maturity"
              />
            </div>
            {editError && (
              <p role="alert" className="col-span-2 text-sm text-fj-neg">
                {editError}
              </p>
            )}
          </div>
          <DialogFooter>
            <div className="flex w-full items-center justify-between">
              <button
                type="button"
                className="text-sm text-fj-neg hover:underline"
                onClick={() => {
                  setAccountToClose(editingAccount);
                  setEditingAccount(null);
                }}
              >
                Remove account? click here
              </button>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setEditingAccount(null)}
                  className="h-9 rounded-[2px] border border-fj-line px-4 text-sm font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={saveEdit}
                  className="h-9 rounded-[2px] bg-fj-accent px-4 text-sm font-semibold text-white hover:bg-fj-accent-deep"
                >
                  Save Changes
                </button>
              </div>
            </div>
          </DialogFooter>
        </DialogContent>
      </Modal>

      <Modal open={accountToClose !== null} onOpenChange={(open) => !open && setAccountToClose(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Close Account</DialogTitle>
          </DialogHeader>
          <div className="py-4">
            <p>
              Are you sure you want to close <span className="font-semibold">{accountToClose?.name}</span>?
            </p>
            <p className="mt-2 text-sm text-fj-muted">
              The account will be marked as closed and hidden from the dashboard, but all historical data will be preserved.
            </p>
            {accountToClose?.balance != null && (
              <p className="mt-2 text-sm text-fj-muted">
                Its balance of {currencySymbol(accountToClose.currency)}
                {formatDigits(Number(accountToClose.balance), accountToClose.currency)} will no longer count toward your net worth.
              </p>
            )}
          </div>
          <DialogFooter>
            <div className="flex w-full justify-end gap-3">
              <button
                type="button"
                onClick={() => setAccountToClose(null)}
                className="h-9 rounded-[2px] border border-fj-line px-4 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmClose}
                className="h-9 rounded-[2px] bg-fj-neg px-4 text-sm font-semibold text-white hover:bg-[#A9361F]"
              >
                Close Account
              </button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Modal>

      <Modal open={isImportModalOpen} onOpenChange={closeImportModal} dismissible>
        <DialogContent>
          <StatementImportFlow
            embedded
            onRunSucceeded={() => {
              hasUnseenImportRef.current = true;
            }}
            onImported={closeImportModal}
          />
        </DialogContent>
      </Modal>
    </div>
  );
}
