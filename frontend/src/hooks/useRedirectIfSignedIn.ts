"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";

export const SIGNED_IN_HOME = "/networth";

export function useRedirectIfSignedIn() {
  const { isAuthenticated, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && isAuthenticated) router.replace(SIGNED_IN_HOME);
  }, [isAuthenticated, loading, router]);
}
