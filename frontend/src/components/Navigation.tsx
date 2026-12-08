"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import Glyph from "@/components/Glyph";
import { websiteUrl } from "@/utils/siteUrls";
import FlameLogo from "@/components/FlameLogo";

export default function Navigation() {
  const pathname = usePathname();
  const { user, isAuthenticated, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const linkClass = (href: string) =>
    `px-4 py-2 rounded-lg text-sm font-medium transition-all ${
      pathname === href || pathname === `${href}/`
        ? "text-cyan-700 bg-cyan-50"
        : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
    }`;

  const logo = (
    <>
      <FlameLogo className="h-7 w-7 flex-shrink-0" />
      <span className="text-2xl font-bold bg-gradient-to-r from-slate-900 to-slate-700 bg-clip-text text-transparent group-hover:from-cyan-600 group-hover:to-cyan-700 transition-all">
        Fireons
      </span>
    </>
  );

  return (
    <header className="bg-white/80 backdrop-blur-lg border-b border-slate-200/80 sticky top-0 z-50">
      <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          <div className="flex min-w-0 items-center gap-4">
            {isAuthenticated ? (
              <Link href="/networth" className="flex items-center gap-1 group md:mr-4">
                {logo}
              </Link>
            ) : (
              <a href={websiteUrl()} className="flex items-center gap-1 group md:mr-4">
                {logo}
              </a>
            )}
            {isAuthenticated && (
              <div className="hidden items-center gap-4 md:flex">
                <Link href="/professionals" className={linkClass("/professionals")}>
                  Find professionals
                </Link>
                <Link href="/networth" className={linkClass("/networth")}>
                  Net Worth
                </Link>
                <Link href="/fire-health" className={linkClass("/fire-health")}>
                  FIRE Health
                </Link>
                <Link href="/privacy" className={linkClass("/privacy")}>
                  Privacy
                </Link>
              </div>
            )}
          </div>

          {isAuthenticated && user && (
            <div className="flex items-center gap-1 md:gap-4">
              <Link
                href="/profile"
                className="flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-slate-50 transition-colors md:px-2"
                aria-label="Your profile"
              >
                <Glyph seed={user.username} size={32} />
                <span className="hidden text-sm font-medium text-slate-700 md:inline" data-testid="nav-username">
                  {user.username}
                </span>
              </Link>
              <button
                onClick={logout}
                className="hidden px-4 py-2 text-sm font-medium rounded-lg text-slate-700 border border-slate-200 hover:bg-slate-50 transition-colors md:inline-flex"
              >
                Logout
              </button>
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                aria-expanded={menuOpen}
                aria-controls="mobile-menu"
                aria-label={menuOpen ? "Close menu" : "Open menu"}
                className="rounded-lg p-2 text-slate-700 hover:bg-slate-50 md:hidden"
              >
                {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            </div>
          )}
        </div>
        {isAuthenticated && user && menuOpen && (
          <div id="mobile-menu" className="border-t border-slate-200/80 pb-3 pt-2 md:hidden">
            <div className="flex flex-col gap-1">
              <Link href="/professionals" className={linkClass("/professionals")}>
                Find professionals
              </Link>
              <Link href="/networth" className={linkClass("/networth")}>
                Net Worth
              </Link>
              <Link href="/fire-health" className={linkClass("/fire-health")}>
                FIRE Health
              </Link>
              <Link href="/privacy" className={linkClass("/privacy")}>
                Privacy
              </Link>
            </div>
            <div className="mt-2 flex items-center justify-between gap-3 border-t border-slate-200/80 px-4 pt-3">
              <Link href="/profile" className="truncate text-sm font-medium text-slate-700 hover:text-slate-900">
                {user.username}
              </Link>
              <button
                onClick={logout}
                className="flex-none px-4 py-2 text-sm font-medium rounded-lg text-slate-700 border border-slate-200 hover:bg-slate-50 transition-colors"
              >
                Logout
              </button>
            </div>
          </div>
        )}
      </nav>
    </header>
  );
}
