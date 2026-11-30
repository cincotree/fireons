"use client";

import { FormEvent, useState } from "react";
import { RequireAuth } from "@/components/RequireAuth";
import Glyph from "@/components/Glyph";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { SIGNED_IN_HOME } from "@/hooks/useRedirectIfSignedIn";
import { authFetch, getBaseHttpUrl } from "@/utils/api";

const SAVE_FAILED = "Could not save your username. Please try again.";

type Notice = { ok: boolean; text: string };

function Profile() {
  const { user, updateUser } = useAuth();
  const router = useRouter();
  const [username, setUsername] = useState(user?.username ?? "");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);

  const request = (path: string, init?: RequestInit) =>
    authFetch(`${getBaseHttpUrl()}/api/auth/${path}`, {
      ...init,
      headers: { "Content-Type": "application/json" },
    });

  const shuffle = async () => {
    setNotice(null);
    const response = await request("username/suggestion");
    if (response.ok) setUsername((await response.json()).username);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const response = await request("username", {
        method: "PUT",
        body: JSON.stringify({ username }),
      });
      const body = await response.json().catch(() => null);
      if (response.ok) {
        updateUser(body);
        router.push(SIGNED_IN_HOME);
      } else {
        setNotice({ ok: false, text: typeof body?.detail === "string" ? body.detail : SAVE_FAILED });
      }
    } catch {
      setNotice({ ok: false, text: SAVE_FAILED });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center bg-gradient-to-b from-slate-50 to-cyan-50/40 py-12 px-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-6 bg-white px-8 py-10 rounded-2xl shadow-xl shadow-slate-200/60 border border-slate-200">
        <div className="flex flex-col items-center gap-3">
          <Glyph seed={username.trim() || "new"} size={88} />
          <h1 className="text-2xl font-bold text-slate-900">Your profile</h1>
          <p className="text-center text-sm text-slate-600">
            This is how you appear on Fireons. We picked a name for you. Keep it or choose your own, and change it any time.
          </p>
        </div>
        <div>
          <label htmlFor="username" className="block text-sm font-medium text-slate-700">
            Username
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id="username"
              value={username}
              onChange={(event) => {
                setUsername(event.target.value);
                setNotice(null);
              }}
              maxLength={20}
              autoComplete="off"
              spellCheck={false}
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:border-cyan-600 focus:outline-none focus:ring-1 focus:ring-cyan-600"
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
          {notice && (
            <p
              role={notice.ok ? "status" : "alert"}
              className={`mt-2 text-sm ${notice.ok ? "text-emerald-700" : "text-red-800"}`}
            >
              {notice.text}
            </p>
          )}
        </div>
        <button
          type="submit"
          disabled={busy}
          className="w-full py-2.5 rounded-lg bg-cyan-600 text-white font-semibold shadow-md hover:bg-cyan-700 disabled:opacity-60"
        >
          {busy ? "Saving..." : "Save username"}
        </button>
      </form>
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
