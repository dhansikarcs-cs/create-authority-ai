"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  ChevronRight,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  X,
} from "lucide-react";
import { currentNavItem, isNavActive, NAV_GROUPS } from "@/lib/app/nav";
import { cx } from "@/components/ui";
import { signOut } from "@/app/(auth)/actions";

const STORAGE_KEY = "create.sidebar.collapsed";

interface AppChromeProps {
  workspaceName: string;
  role: string;
  email: string | null;
  hasDemo: boolean;
  schemaReady: boolean;
  children: React.ReactNode;
}

export function AppChrome({ workspaceName, role, email, hasDemo, schemaReady, children }: AppChromeProps) {
  const pathname = usePathname() ?? "/overview";
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(STORAGE_KEY) === "1");
    } catch {
      /* storage unavailable */
    }
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const toggleCollapsed = () => {
    setCollapsed((value) => {
      const next = !value;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  };

  const current = currentNavItem(pathname);
  const roleLabel = role.charAt(0).toUpperCase() + role.slice(1);

  return (
    <div className="min-h-screen bg-[#07090e]">
      {mobileOpen ? (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm lg:hidden"
        />
      ) : null}

      <aside
        className={cx(
          "fixed inset-y-0 left-0 z-40 flex flex-col border-r border-white/[0.07] bg-[#090c12] transition-[width,transform] duration-200",
          collapsed ? "lg:w-[76px]" : "lg:w-64",
          "w-64",
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-white/[0.07] px-3">
          <Link href="/overview" className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-cyan-300/20 bg-cyan-300/[0.09]">
              <ShieldCheck className="h-4 w-4 text-cyan-200" />
            </span>
            <span className={cx("min-w-0", collapsed && "lg:hidden")}>
              <span className="block text-[13px] font-semibold tracking-[0.16em] text-white">CREATE</span>
              <span className="block truncate text-[9px] uppercase tracking-[0.14em] text-slate-600">
                Authority intelligence
              </span>
            </span>
          </Link>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
            className="rounded-md p-1.5 text-slate-500 hover:bg-white/5 hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={toggleCollapsed}
            className={cx(
              "hidden rounded-md p-1.5 text-slate-500 hover:bg-white/5 hover:text-white lg:block",
              collapsed && "mx-auto",
            )}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        <div className={cx("border-b border-white/[0.06] px-3 py-3", collapsed && "lg:px-2")}>
          <Link
            href="/settings"
            className={cx(
              "flex items-center gap-2.5 rounded-lg border border-white/[0.07] bg-white/[0.025] px-2.5 py-2 transition hover:border-white/[0.13]",
              collapsed && "lg:justify-center lg:px-0",
            )}
            title={workspaceName}
          >
            <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span className={cx("min-w-0 flex-1", collapsed && "lg:hidden")}>
              <span className="block truncate text-[12px] font-medium text-slate-200">{workspaceName}</span>
              <span className="block text-[10px] text-slate-600">{roleLabel}</span>
            </span>
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-3">
          {NAV_GROUPS.map((group, index) => (
            <div key={group.label} className={cx(index > 0 && "mt-4")}>
              <p
                className={cx(
                  "mb-1 px-2.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-600",
                  collapsed && "lg:hidden",
                )}
              >
                {group.label}
              </p>
              {collapsed ? <div className="mb-1 hidden lg:block" aria-hidden /> : null}
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const active = isNavActive(item.href, pathname);
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        title={collapsed ? item.label : undefined}
                        className={cx(
                          "flex items-center gap-2.5 rounded-lg border px-2.5 py-2 text-[12.5px] transition",
                          active
                            ? "border-cyan-300/15 bg-cyan-300/[0.07] text-cyan-100"
                            : "border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-100",
                          collapsed && "lg:justify-center lg:px-0",
                        )}
                      >
                        <Icon className={cx("h-4 w-4 shrink-0", active ? "text-cyan-200" : "text-slate-500")} />
                        <span className={cx("truncate", collapsed && "lg:hidden")}>{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className={cx("border-t border-white/[0.07] p-3", collapsed && "lg:px-2")}>
          <div className={cx("flex items-center gap-2.5", collapsed && "lg:justify-center")}>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/[0.09] bg-white/[0.04] text-[10px] font-semibold uppercase text-slate-400">
              {(email ?? "U").slice(0, 2)}
            </span>
            <span className={cx("min-w-0 flex-1", collapsed && "lg:hidden")}>
              <span className="block truncate text-[11px] text-slate-400">{email ?? "Signed in"}</span>
              <span className="block text-[10px] text-slate-600">{roleLabel}</span>
            </span>
            <form action={signOut} className={cx(collapsed && "lg:hidden")}>
              <button
                type="submit"
                aria-label="Sign out"
                title="Sign out"
                className="rounded-md p-1.5 text-slate-500 transition hover:bg-rose-400/10 hover:text-rose-200"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
          {collapsed ? (
            <form action={signOut} className="hidden lg:mt-2 lg:flex lg:justify-center">
              <button
                type="submit"
                aria-label="Sign out"
                title="Sign out"
                className="rounded-md p-1.5 text-slate-500 transition hover:bg-rose-400/10 hover:text-rose-200"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </form>
          ) : null}
        </div>
      </aside>

      <div className={cx("transition-[padding] duration-200", collapsed ? "lg:pl-[76px]" : "lg:pl-64")}>
        <header className="sticky top-0 z-20 border-b border-white/[0.07] bg-[#07090e]/85 backdrop-blur">
          <div className="flex h-14 items-center justify-between gap-3 px-4 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                aria-label="Open navigation"
                onClick={() => setMobileOpen(true)}
                className="rounded-md border border-white/[0.08] p-1.5 text-slate-400 hover:text-white lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex min-w-0 items-center gap-1.5 text-xs">
                <span className="hidden text-slate-600 sm:inline">CREATE</span>
                <ChevronRight className="hidden h-3 w-3 text-slate-700 sm:inline" />
                <span className="truncate font-medium text-slate-300">{current?.label ?? "Workspace"}</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {hasDemo ? (
                <span className="hidden items-center gap-1.5 rounded-full border border-amber-300/25 bg-amber-300/[0.07] px-2.5 py-1 text-[10px] font-medium text-amber-200 sm:inline-flex">
                  Sample data loaded
                </span>
              ) : null}
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/[0.06] px-2.5 py-1 text-[10px] font-medium text-emerald-200">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Beta
              </span>
            </div>
          </div>
        </header>

        {!schemaReady ? (
          <div className="border-b border-amber-400/20 bg-amber-400/[0.05] px-4 py-2.5 text-[11px] leading-5 text-amber-200 lg:px-8">
            <span className="font-medium">Resource schema not applied.</span> Run{" "}
            <code className="rounded bg-black/30 px-1 py-0.5 font-mono text-[10px]">
              supabase/migrations/0002_resource_intelligence.sql
            </code>{" "}
            in the Supabase SQL editor, then reload. Until then, resource, alert and budget views stay empty by design.
          </div>
        ) : null}

        <main className="mx-auto w-full max-w-[1440px] px-4 py-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
