"use client";

import { NetWorthConsentGate } from "@/components/NetWorthConsentGate";
import { RequireAuth } from "@/components/RequireAuth";
import { FireHealth } from "@/components/fire-health/FireHealth";

export default function FireHealthPage() {
  return (
    <RequireAuth>
      <div className="min-h-[calc(100vh-53px)] bg-fj-bg text-fj-ink">
        <NetWorthConsentGate>
          <FireHealth />
        </NetWorthConsentGate>
      </div>
    </RequireAuth>
  );
}
