import type { ReactNode } from "react";

export default function AuthCard({ title, subtitle, children }: { title: string; subtitle: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center bg-gradient-to-b from-slate-50 to-cyan-50/40 py-12 px-4 sm:px-6">
      <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-xl shadow-slate-200/60 px-8 py-10">
        <div className="flex flex-col items-center text-center">
          <svg viewBox="0 0 24 24" className="h-10 w-10" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <defs>
              <linearGradient id="authCardGradient" x1="0" y1="1" x2="0" y2="0">
                <stop offset="0" stopColor="#0f172a" />
                <stop offset="0.55" stopColor="#0891b2" />
                <stop offset="1" stopColor="#67e8f9" />
              </linearGradient>
            </defs>
            <polygon points="12,2 16,7 14,10 18,14 15,19 12,22 9,19 6,14 10,10 8,7" fill="url(#authCardGradient)" />
          </svg>
          <h1 className="mt-4 text-3xl font-bold text-slate-900">{title}</h1>
          <p className="mt-2 text-sm text-slate-600">{subtitle}</p>
        </div>
        <div className="mt-8 space-y-4">{children}</div>
      </div>
    </div>
  );
}
