"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import Glyph from "@/components/Glyph";
import FlameLogo from "@/components/FlameLogo";

const WEBSITE_URL = (process.env.NEXT_PUBLIC_WEBSITE_URL || "https://www.fireons.com").replace(/\/$/, "");

export default function Navigation() {
  const pathname = usePathname();
  const { user, isAuthenticated, logout } = useAuth();

  const linkClass = (href: string) =>
    `px-4 py-2 rounded-lg text-sm font-medium transition-all ${
      pathname === href || pathname === `${href}/`
        ? "text-cyan-700 bg-cyan-50"
        : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
    }`;

  return (
    <header className="bg-white/80 backdrop-blur-lg border-b border-slate-200/80 sticky top-0 z-50">
      <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          <div className="flex items-center gap-4">
            <a href={WEBSITE_URL} className="flex items-center gap-1 group mr-4">
              <FlameLogo className="h-7 w-7 flex-shrink-0" />
              <span className="text-2xl font-bold bg-gradient-to-r from-slate-900 to-slate-700 bg-clip-text text-transparent group-hover:from-cyan-600 group-hover:to-cyan-700 transition-all">
                Fireons
              </span>
            </a>
            {isAuthenticated && (
              <Link href="/professionals" className={linkClass("/professionals")}>
                Find professionals
              </Link>
            )}
            {isAuthenticated && (
              <Link href="/networth" className={linkClass("/networth")}>
                Net Worth
              </Link>
            )}
            {isAuthenticated && (
              <Link href="/privacy" className={linkClass("/privacy")}>
                Privacy
              </Link>
            )}
          </div>

          {isAuthenticated && user && (
            <div className="flex items-center gap-4">
              <Link
                href="/profile"
                className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-slate-50 transition-colors"
                aria-label="Your profile"
              >
                <Glyph seed={user.username} size={32} />
                <span className="text-sm font-medium text-slate-700" data-testid="nav-username">
                  {user.username}
                </span>
              </Link>
              <button
                onClick={logout}
                className="px-4 py-2 text-sm font-medium rounded-lg text-slate-700 border border-slate-200 hover:bg-slate-50 transition-colors"
              >
                Logout
              </button>
            </div>
          )}
        </div>
      </nav>
    </header>
  );
}
