"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AuthCard from "@/components/AuthCard";
import { OAuthButtons, oauthErrorMessage, useAuthProviders } from "@/components/OAuthButtons";
import { useRedirectIfSignedIn } from "@/hooks/useRedirectIfSignedIn";

export default function LoginPage() {
  const [error, setError] = useState("");
  const providers = useAuthProviders();
  useRedirectIfSignedIn();

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("error");
    if (code) {
      setError(oauthErrorMessage(code));
    }
  }, []);

  const noProviders = providers !== null && !Object.values(providers).some(Boolean);

  return (
    <AuthCard
      title="Login"
      subtitle={
        <>
          New here?{" "}
          <Link href="/register" className="font-semibold text-cyan-700 hover:text-cyan-800">
            Join Fireons
          </Link>
        </>
      }
    >
      {error && (
        <div className="rounded-lg bg-red-50 border border-red-100 p-3">
          <div className="text-sm text-red-800">{error}</div>
        </div>
      )}
      {providers === null && <p className="text-center text-sm text-slate-500">Loading...</p>}
      {noProviders && <p className="text-center text-sm text-slate-600">Sign-in is not available right now.</p>}
      <OAuthButtons providers={providers} />
    </AuthCard>
  );
}
