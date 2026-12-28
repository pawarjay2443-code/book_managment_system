"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  FilePlus2,
  ReceiptText,
  BookOpen,
  Boxes,
  Users,
  PenTool,
  ShoppingBag,
  Wallet,
  CreditCard,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  Plus,
  Zap,
  Coins,
  Languages,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { usePublication } from "@/lib/settings/PublicationContext";
import { LanguagePromptModal } from "@/components/i18n/LanguagePromptModal";
import { cn } from "@/lib/format";

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return "PR";
}

export function AppShell({
  userEmail,
  userName,
  userRole,
  children,
}: {
  userEmail: string;
  userName: string;
  userRole: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, t, setLanguage, savingLanguage } = useLanguage();
  const { publicationName, logoUrl } = usePublication();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  // Prevent background page scroll when mobile navigation drawer is open
  useEffect(() => {
    if (!sidebarOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [sidebarOpen]);

  const navItems = [
    { href: "/dashboard", label: t.nav.dashboard, icon: LayoutDashboard },
    { href: "/billing/new", label: t.nav.createNewBill, icon: FilePlus2 },
    { href: "/bills", label: t.nav.allBills, icon: ReceiptText },
    { href: "/quick-sales", label: t.nav.quickSales, icon: Zap },
    { href: "/books", label: t.nav.books, icon: BookOpen },
    { href: "/stock", label: t.nav.stock, icon: Boxes },
    { href: "/parties", label: t.nav.parties, icon: Users },
    { href: "/authors", label: t.nav.authors, icon: PenTool },
    { href: "/purchases", label: t.nav.purchases, icon: ShoppingBag },
    { href: "/payments", label: t.nav.payments, icon: Wallet },
    { href: "/other-income", label: t.nav.otherIncome, icon: Coins },
    { href: "/expenses", label: t.nav.expenses, icon: CreditCard },
    { href: "/reports", label: t.nav.reports, icon: BarChart3 },
    { href: "/settings", label: t.nav.settings, icon: Settings },
  ];

  const currentNav =
    navItems.find((item) => pathname === item.href || pathname.startsWith(item.href + "/")) ||
    navItems[0];

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      toast.success(t.app.loggedOut);
      router.push("/login");
      router.refresh();
    } catch {
      toast.error(t.app.logoutFailed);
    } finally {
      setLoggingOut(false);
    }
  };

  const renderSidebarContent = (mobile = false) => (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="h-16 px-4 flex items-center justify-between border-b border-slate-100 shrink-0">
        <Link
          href="/dashboard"
          className="flex items-center gap-2.5 min-w-0"
          onClick={() => mobile && setSidebarOpen(false)}
        >
          {logoUrl ? (
            <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white flex items-center justify-center p-0.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={logoUrl}
                alt={publicationName}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          ) : (
            <div className="h-10 w-10 rounded-lg bg-[#2563EB] text-white flex items-center justify-center font-bold text-sm shrink-0">
              {getInitials(publicationName)}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 truncate leading-tight">
              {publicationName}
            </p>
            <p className="text-[11px] text-slate-500 truncate leading-tight">
              {t.app.subtitle}
            </p>
          </div>
        </Link>
        {mobile && (
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active =
            pathname === item.href ||
            (item.href !== "/dashboard" && pathname.startsWith(item.href + "/"));
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => mobile && setSidebarOpen(false)}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors",
                active
                  ? "bg-blue-50 text-[#2563EB]"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              )}
            >
              <Icon
                className={cn(
                  "h-4.5 w-4.5 shrink-0",
                  active ? "text-[#2563EB]" : "text-slate-400"
                )}
              />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-100 shrink-0">
        <div className="flex items-center gap-2.5 px-2 py-2 rounded-lg bg-slate-50 border border-slate-100 mb-2">
          <div className="h-8 w-8 rounded-full bg-blue-100 text-[#2563EB] flex items-center justify-center font-semibold text-xs shrink-0 uppercase">
            {(userName || userEmail || "A").slice(0, 1)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-900 truncate">
              {userName || "Administrator"}
            </p>
            <p className="text-[11px] text-slate-500 truncate capitalize">
              {userRole} • {userEmail}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-600 hover:bg-red-50 rounded-lg border border-transparent hover:border-red-100 transition-colors cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          {loggingOut ? t.app.signingOut : t.app.signOut}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-slate-50 flex overflow-x-clip">
      <LanguagePromptModal />

      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block fixed inset-y-0 left-0 w-64 z-30 no-print">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden no-print">
          <div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-dvh shadow-xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-14 sm:h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-4 no-print">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer touch-manipulation shrink-0"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {currentNav.label}
              </p>
              <p className="text-[11px] text-slate-500 hidden sm:block truncate">
                {publicationName} — {t.app.topbarSubtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Compact Language Switcher */}
            <div
              className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-medium"
              aria-label={t.app.switchLanguage}
            >
              <Languages className="h-3.5 w-3.5 text-slate-400 ml-1.5 mr-1 hidden sm:block" />
              <button
                type="button"
                disabled={savingLanguage}
                onClick={() => setLanguage("en")}
                className={cn(
                  "px-1.5 sm:px-2 py-1 rounded-md transition-colors cursor-pointer touch-manipulation",
                  locale === "en"
                    ? "bg-white text-[#2563EB] shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                )}
              >
                EN
              </button>
              <button
                type="button"
                disabled={savingLanguage}
                onClick={() => setLanguage("mr")}
                className={cn(
                  "px-1.5 sm:px-2 py-1 rounded-md transition-colors cursor-pointer touch-manipulation",
                  locale === "mr"
                    ? "bg-white text-[#2563EB] shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                )}
              >
                मराठी
              </button>
            </div>

            <Link
              href="/billing/new"
              className="inline-flex items-center justify-center gap-1.5 h-9 w-9 sm:w-auto sm:px-3.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium transition-colors shadow-2xs touch-manipulation shrink-0"
              aria-label={t.app.newBill}
            >
              <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              <span className="hidden sm:inline">{t.app.newBill}</span>
            </Link>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-4 lg:p-6 max-w-[1440px] w-full mx-auto min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
