"use client";

import { useEffect, useState } from "react";
import { getBaseHttpUrl } from "@/utils/api";
import { Campaign, parseCampaign, readStoredCampaign, storeCampaign, withCampaign } from "@/utils/analytics";

const PROVIDERS = [
  { key: "google", label: "Continue with Google" },
  { key: "reddit", label: "Continue with Reddit" },
] as const;

const ERROR_MESSAGES: Record<string, string> = {
  state_invalid: "That sign-in attempt expired or was not valid. Please try again.",
  provider_denied: "Sign-in was cancelled.",
  provider_failed: "We could not complete sign-in with that provider. Please try again.",
  email_unverified: "That email belongs to an existing account and the provider has not verified it, so we cannot sign you in with it.",
};

export function oauthErrorMessage(code: string): string {
  return ERROR_MESSAGES[code] ?? "Sign-in failed. Please try again.";
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

export type AuthProviders = Record<string, boolean>;

export function useAuthProviders(): AuthProviders | null {
  const [providers, setProviders] = useState<AuthProviders | null>(null);

  useEffect(() => {
    fetch(`${getBaseHttpUrl()}/api/auth/providers`)
      .then((response) => (response.ok ? response.json() : {}))
      .then(setProviders)
      .catch(() => setProviders({}));
  }, []);

  return providers;
}

export function OAuthButtons({ providers }: { providers: AuthProviders | null }) {
  const [campaign, setCampaign] = useState<Campaign>({});

  useEffect(() => {
    storeCampaign(parseCampaign(window.location.search));
    setCampaign(readStoredCampaign());
  }, []);

  const enabled = providers ?? {};
  const available = PROVIDERS.filter((provider) => enabled[provider.key]);
  if (available.length === 0) {
    return null;
  }

  return (
    <div>
      <div className="grid gap-3">
        {available.map((provider) => (
          <a
            key={provider.key}
            href={withCampaign(`${getBaseHttpUrl()}/api/auth/${provider.key}/login`, campaign)}
            className="w-full flex items-center justify-center gap-3 py-2.5 px-4 border border-slate-300 rounded-lg bg-white text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 hover:border-slate-400 transition-all focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-cyan-500"
          >
            {provider.key === "google" && <GoogleIcon />}
            {provider.label}
          </a>
        ))}
      </div>
    </div>
  );
}
