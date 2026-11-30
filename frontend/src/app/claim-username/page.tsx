"use client";

import { FormEvent, useState } from "react";
import { RequireAuth } from "@/components/RequireAuth";
import Glyph from "@/components/Glyph";
import { useAuth } from "@/contexts/AuthContext";
import { getBaseHttpUrl } from "@/utils/api";

const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,20}$/;

function ClaimUsername() {
  const { user, finishUsernameClaim } = useAuth();
  const [username, setUsername] = useState(user?.username ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const request = (path: string, init?: RequestInit) =>
    fetch(`${getBaseHttpUrl()}/api/auth/${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${localStorage.getItem("token")}`,
      },
    });

  const shuffle = async () => {
    setError("");
    const response = await request("username/suggestion");
    if (response.ok) setUsername((await response.json()).username);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const chosen = username.trim();
    if (!USERNAME_PATTERN.test(chosen)) {
      setError("Use 3 to 20 letters, numbers or underscores.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await request("username", {
        method: "PUT",
        body: JSON.stringify({ username: chosen }),
      });
      if (response.ok) {
        finishUsernameClaim(await response.json());
        return;
      }
      const body = await response.json().catch(() => null);
      setError(typeof body?.detail === "string" ? body.detail : "Could not save your username. Please try again.");
    } catch {
      setError("Could not save your username. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center bg-gradient-to-b from-slate-50 to-cyan-50/40 py-12 px-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-6 bg-white px-8 py-10 rounded-2xl shadow-xl shadow-slate-200/60 border border-slate-200">
        <div className="flex flex-col items-center gap-3">
          <Glyph seed={username.trim() || "new"} size={88} />
          <h1 className="text-2xl font-bold text-slate-900">Claim your username</h1>
          <p className="text-center text-sm text-slate-600">
            This is how you appear on Fireons. We picked one for you, keep it or choose your own.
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
              onChange={(event) => setUsername(event.target.value)}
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
          {error && (
            <p role="alert" className="mt-2 text-sm text-red-800">
              {error}
            </p>
          )}
        </div>
        <button
          type="submit"
          disabled={busy}
          className="w-full py-2.5 rounded-lg bg-cyan-600 text-white font-semibold shadow-md hover:bg-cyan-700 disabled:opacity-60"
        >
          {busy ? "Saving..." : "Claim username"}
        </button>
      </form>
    </div>
  );
}

export default function ClaimUsernamePage() {
  return (
    <RequireAuth>
      <ClaimUsername />
    </RequireAuth>
  );
}
