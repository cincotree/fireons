"use client";

import { NetWorthConsentGate } from "@/components/NetWorthConsentGate";
import { RequireAuth } from "@/components/RequireAuth";
import { NetWorthDashboard } from "@/components/NetWorthDashboard";

export default function NetWorthPage() {
  return (
    <RequireAuth>
      <div className="min-h-[calc(100vh-53px)] bg-fj-bg text-fj-ink">
        <NetWorthConsentGate>
          <NetWorthDashboard />
        </NetWorthConsentGate>
      </div>
    </RequireAuth>
  );
}
