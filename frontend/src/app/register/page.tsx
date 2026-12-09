"use client";

import Link from "next/link";
import AuthCard from "@/components/AuthCard";
import { OAuthButtons, useAuthProviders } from "@/components/OAuthButtons";
import { useRedirectIfSignedIn } from "@/hooks/useRedirectIfSignedIn";

export default function RegisterPage() {
  const providers = useAuthProviders();
  useRedirectIfSignedIn();

  const noProviders = providers !== null && !Object.values(providers).some(Boolean);

  return (
    <AuthCard
      title="Join Fireons"
      subtitle={
        <>
          Already a member?{" "}
          <Link href="/login" className="font-semibold text-cyan-700 hover:text-cyan-800">
            Login
          </Link>
        </>
      }
    >
      {providers === null && <p className="text-center text-sm text-slate-500">Loading...</p>}
      {noProviders && <p className="text-center text-sm text-slate-600">Sign-in is not available right now.</p>}
      <OAuthButtons providers={providers} />
    </AuthCard>
  );
}
