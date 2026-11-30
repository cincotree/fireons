"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { authFetch, getBaseHttpUrl, SESSION_EXPIRED_EVENT } from "@/utils/api";
import { takePostLoginPath } from "@/utils/postLoginPath";
import { clearUserHint, setUserHint } from "@/utils/userHint";
import { REFRESH_RETRY_MS, refreshTokenIfDue } from "@/utils/session";

export interface User {
  id: string;
  email?: string | null;
  username: string;
  username_claimed: boolean;
  full_name?: string;
  location?: string;
  primary_currency: string;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  completeLogin: (token: string) => Promise<boolean>;
  finishUsernameClaim: (user: User) => void;
  logout: () => void;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const fetchCurrentUser = () => authFetch(`${getBaseHttpUrl()}/api/auth/me`);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const endSession = () => setUser(null);
    window.addEventListener(SESSION_EXPIRED_EVENT, endSession);
    checkAuth();
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, endSession);
  }, []);

  useEffect(() => {
    if (loading) return;
    if (user) setUserHint(user.username);
    else clearUserHint();
  }, [user, loading]);

  useEffect(() => {
    if (!user) return;
    let lastAttempt = 0;
    let inFlight = false;
    const refreshOnActivity = async () => {
      if (inFlight || Date.now() - lastAttempt < REFRESH_RETRY_MS) return;
      lastAttempt = Date.now();
      inFlight = true;
      try {
        await refreshTokenIfDue();
      } finally {
        inFlight = false;
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshOnActivity();
    };
    const events = ["pointerdown", "keydown", "focus"] as const;
    events.forEach((name) => window.addEventListener(name, refreshOnActivity));
    document.addEventListener("visibilitychange", onVisible);
    void refreshOnActivity();
    return () => {
      events.forEach((name) => window.removeEventListener(name, refreshOnActivity));
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const checkOnReturn = () => {
      if (document.visibilityState !== "visible") return;
      fetchCurrentUser().catch((error) => console.error("Auth check failed:", error));
    };
    document.addEventListener("visibilitychange", checkOnReturn);
    return () => document.removeEventListener("visibilitychange", checkOnReturn);
  }, [user]);

  const checkAuth = async () => {
    try {
      if (!localStorage.getItem("token")) {
        return;
      }

      const response = await fetchCurrentUser();
      if (response.ok) {
        setUser(await response.json());
      }
    } catch (error) {
      console.error("Auth check failed:", error);
    } finally {
      setLoading(false);
    }
  };

  const completeLogin = async (token: string) => {
    const baseUrl = getBaseHttpUrl();
    const response = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      return false;
    }
    localStorage.setItem("token", token);
    const loaded: User = await response.json();
    setUser(loaded);
    router.replace(loaded.username_claimed ? takePostLoginPath() : "/claim-username");
    return true;
  };

  const finishUsernameClaim = (updated: User) => {
    setUser(updated);
    router.replace(takePostLoginPath());
  };

  const logout = () => {
    localStorage.removeItem("token");
    setUser(null);
    router.push("/login");
  };

  const value = {
    user,
    loading,
    completeLogin,
    finishUsernameClaim,
    logout,
    isAuthenticated: !!user,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
