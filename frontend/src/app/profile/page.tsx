"use client";

import { FormEvent, useEffect, useState } from "react";
import { RequireAuth } from "@/components/RequireAuth";
import Glyph from "@/components/Glyph";
import { NetWorthNotice } from "@/components/NetWorthNotice";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { SIGNED_IN_HOME } from "@/hooks/useRedirectIfSignedIn";
import { SUPPORTED_CURRENCIES } from "@/utils/currencies";
import { authFetch, getBaseHttpUrl } from "@/utils/api";
import { ConsentStatus, fetchConsent, withdrawConsent } from "@/utils/consent";

const SAVE_FAILED = "Could not save your username. Please try again.";
const CURRENCY_FAILED = "Could not save your base currency. Please try again.";

type Notice = { ok: boolean; text: string };

const inputCls =
  "rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:border-cyan-600 focus:outline-none focus:ring-1 focus:ring-cyan-600";

function Section({ title, description, children, testId }: { title: string; description?: string; children: React.ReactNode; testId?: string }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" data-testid={testId}>
      <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      {description && <p className="mt-1 text-sm text-slate-600">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function NoticeLine({ notice }: { notice: Notice | null }) {
  if (!notice) return null;
  return (
    <p role={notice.ok ? "status" : "alert"} className={`mt-2 text-sm ${notice.ok ? "text-emerald-700" : "text-red-800"}`}>
      {notice.text}
    </p>
  );
}

function Profile() {
  const { user, updateUser } = useAuth();
  const router = useRouter();
  const [username, setUsername] = useState(user?.username ?? "");
  const [usernameNotice, setUsernameNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [currencyNotice, setCurrencyNotice] = useState<Notice | null>(null);
  const [consent, setConsent] = useState<ConsentStatus | null>(null);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [erasing, setErasing] = useState(false);
  const [erased, setErased] = useState<string | null>(null);

  useEffect(() => {
    fetchConsent()
      .then(setConsent)
      .catch((err) => setConsentError(err instanceof Error ? err.message : "Could not load your consent status"));
  }, []);

  const request = (path: string, init?: RequestInit) =>
    authFetch(`${getBaseHttpUrl()}/api/auth/${path}`, {
      ...init,
      headers: { "Content-Type": "application/json" },
    });

  const shuffle = async () => {
    setUsernameNotice(null);
    const response = await request("username/suggestion");
    if (response.ok) setUsername((await response.json()).username);
  };

  const submitUsername = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setUsernameNotice(null);
    try {
      const response = await request("username", { method: "PUT", body: JSON.stringify({ username }) });
      const body = await response.json().catch(() => null);
      if (response.ok) {
        updateUser(body);
        router.push(SIGNED_IN_HOME);
      } else {
        setUsernameNotice({ ok: false, text: typeof body?.detail === "string" ? body.detail : SAVE_FAILED });
      }
    } catch {
      setUsernameNotice({ ok: false, text: SAVE_FAILED });
    } finally {
      setBusy(false);
    }
  };

  const changeCurrency = async (currency: string) => {
    setCurrencyNotice(null);
    try {
      const response = await request("primary-currency", { method: "PUT", body: JSON.stringify({ currency }) });
      const body = await response.json().catch(() => null);
      if (response.ok) {
        updateUser(body);
        setCurrencyNotice({ ok: true, text: "Saved." });
      } else {
        setCurrencyNotice({ ok: false, text: typeof body?.detail === "string" ? body.detail : CURRENCY_FAILED });
      }
    } catch {
      setCurrencyNotice({ ok: false, text: CURRENCY_FAILED });
    }
  };

  const withdraw = async () => {
    setErasing(true);
    setConsentError(null);
    try {
      const result = await withdrawConsent();
      setConsent(result);
      setConfirming(false);
      setErased(`Consent withdrawn. We erased ${result.accounts_deleted} account(s) and ${result.runs_deleted} import record(s).`);
    } catch (err) {
      setConsentError(err instanceof Error ? err.message : "Could not withdraw your consent");
    } finally {
      setErasing(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-gradient-to-b from-slate-50 to-cyan-50/40 px-4 py-10">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center gap-4">
          <Glyph seed={username.trim() || user?.username || "new"} size={72} />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-slate-900">Your profile</h1>
            <p className="truncate text-sm text-slate-600">{user?.email ?? "Signed in with Reddit"}</p>
          </div>
        </div>

        <Section title="Username" description="This is how you appear on Fireons. Change it any time.">
          <form onSubmit={submitUsername}>
            <label htmlFor="username" className="block text-sm font-medium text-slate-700">
              Username
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="username"
                value={username}
                onChange={(event) => {
                  setUsername(event.target.value);
                  setUsernameNotice(null);
                }}
                maxLength={20}
                autoComplete="off"
                spellCheck={false}
                className={`flex-1 ${inputCls}`}
              />
              <button
                type="button"
                onClick={shuffle}
                className="px-3 py-2 text-sm font-medium rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
              >
                Shuffle
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">3 to 20 characters: letters, numbers and underscores.</p>
            <NoticeLine notice={usernameNotice} />
            <button
              type="submit"
              disabled={busy}
              className="mt-4 rounded-lg bg-cyan-600 px-4 py-2 font-semibold text-white shadow-md hover:bg-cyan-700 disabled:opacity-60"
            >
              {busy ? "Saving..." : "Save username"}
            </button>
          </form>
        </Section>

        <Section title="Base currency" description="Your net worth opens in this currency. Balances held in other currencies are converted using the rate for each date.">
          <label htmlFor="primary-currency" className="block text-sm font-medium text-slate-700">
            Base currency
          </label>
          <select
            id="primary-currency"
            data-testid="primary-currency-select"
            value={user?.primary_currency ?? "USD"}
            onChange={(event) => changeCurrency(event.target.value)}
            className={`mt-1 w-full sm:w-64 ${inputCls}`}
          >
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>
          <NoticeLine notice={currencyNotice} />
        </Section>

        <Section title="Privacy and your data" testId="consent-status">
          {consent ? (
            <p className="text-sm text-slate-700">
              {consent.granted
                ? `You agreed to notice version ${consent.accepted_version}.`
                : "You have not given consent, so Fireons holds no net worth data for you."}
            </p>
          ) : null}
          {erased && (
            <p role="status" className="mt-3 text-sm text-green-700">
              {erased}
            </p>
          )}
          {consentError && (
            <p role="alert" className="mt-3 text-sm text-red-600">
              {consentError}
            </p>
          )}
          {consent?.granted && !confirming && (
            <Button className="mt-4" variant="destructive" onClick={() => setConfirming(true)}>
              Withdraw consent and delete my net worth data
            </Button>
          )}
          {consent?.granted && confirming && (
            <div className="mt-4 space-y-3">
              <p className="text-sm text-slate-800">
                This permanently erases your accounts, balances and import history. It cannot be undone.
              </p>
              <div className="flex gap-2">
                <Button variant="destructive" disabled={erasing} onClick={withdraw}>
                  {erasing ? "Erasing..." : "Yes, erase everything"}
                </Button>
                <Button variant="outline" disabled={erasing} onClick={() => setConfirming(false)}>
                  Keep my data
                </Button>
              </div>
            </div>
          )}
          <h3 className="mb-3 mt-6 text-sm font-semibold text-slate-900">What you agreed to</h3>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <NetWorthNotice version={consent?.notice_version ?? "1.0"} />
          </div>
        </Section>
      </div>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <RequireAuth>
      <Profile />
    </RequireAuth>
  );
}
