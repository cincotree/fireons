"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { trackPageview } from "@/utils/analytics";

export function AnalyticsTracker() {
  const pathname = usePathname();
  const landed = useRef(false);

  useEffect(() => {
    trackPageview(!landed.current);
    landed.current = true;
  }, [pathname]);

  return null;
}
