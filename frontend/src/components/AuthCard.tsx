import FlameLogo from "@/components/FlameLogo";
import type { ReactNode } from "react";

export default function AuthCard({ title, subtitle, children }: { title: string; subtitle: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center bg-gradient-to-b from-slate-50 to-cyan-50/40 py-12 px-4 sm:px-6">
      <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-xl shadow-slate-200/60 px-8 py-10">
        <div className="flex flex-col items-center text-center">
          <FlameLogo className="h-10 w-10" />
          <h1 className="mt-4 text-3xl font-bold text-slate-900">{title}</h1>
          <p className="mt-2 text-sm text-slate-600">{subtitle}</p>
        </div>
        <div className="mt-8 space-y-4">{children}</div>
      </div>
    </div>
  );
}
