"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { clearStoredCampaign } from "@/utils/analytics";

export default function AuthCallbackPage() {
  const { completeLogin } = useAuth();
  const [error, setError] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    clearStoredCampaign();
    const token = new URLSearchParams(window.location.hash.replace(/^#/, "")).get("token");
    window.history.replaceState(null, "", window.location.pathname);
    if (!token) {
      setError("Sign-in did not complete. Please try again.");
      return;
    }
    completeLogin(token)
      .then((ok) => {
        if (!ok) setError("Sign-in did not complete. Please try again.");
      })
      .catch(() => setError("Sign-in did not complete. Please try again."));
  }, [completeLogin]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      {error ? (
        <div className="text-center space-y-3">
          <p role="alert" className="text-sm text-red-800">{error}</p>
          <Link href="/login" className="font-medium text-cyan-700 hover:text-cyan-800">
            Back to login
          </Link>
        </div>
      ) : (
        <p className="text-lg text-gray-600">Signing you in...</p>
      )}
    </div>
  );
}
