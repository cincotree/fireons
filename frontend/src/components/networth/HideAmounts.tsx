"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export const MASK = "••••";

const STORAGE_KEY = "nw-hide-amounts";

interface HideAmountsState {
  hidden: boolean;
  toggle: () => void;
}

const HideAmountsContext = createContext<HideAmountsState>({ hidden: false, toggle: () => {} });

export function HideAmountsProvider({ children }: { children: React.ReactNode }) {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    setHidden(localStorage.getItem(STORAGE_KEY) === "1");
  }, []);

  const toggle = useCallback(() => {
    setHidden((current) => {
      const next = !current;
      localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      return next;
    });
  }, []);

  return <HideAmountsContext.Provider value={{ hidden, toggle }}>{children}</HideAmountsContext.Provider>;
}

export function useHideAmounts() {
  return useContext(HideAmountsContext);
}

export function HideAmountsToggle() {
  const { hidden, toggle } = useHideAmounts();
  const Icon = hidden ? EyeOff : Eye;
  return (
    <button
      type="button"
      aria-pressed={hidden}
      aria-label="Hide amounts"
      onClick={toggle}
      data-testid="hide-amounts"
      className="inline-flex h-10 items-center gap-2 rounded-[2px] border border-fj-line bg-fj-surface px-3.5 text-sm font-semibold text-fj-ink transition-colors hover:border-fj-accent hover:text-fj-accent-deep"
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span className="hidden sm:inline">{hidden ? "Show amounts" : "Hide amounts"}</span>
    </button>
  );
}
