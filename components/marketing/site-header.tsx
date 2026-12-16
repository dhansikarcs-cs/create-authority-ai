"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Menu, ShieldCheck, X } from "lucide-react";
import { cx } from "@/components/ui";

const LINKS = [
  { label: "Platform", href: "#platform" },
  { label: "Solutions", href: "#solutions" },
  { label: "How it works", href: "#how-it-works" },
  { label: "Security", href: "#security" },
];

export function SiteHeader() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-white/[0.06] bg-[#07090e]/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-5 lg:px-8">
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan-300/25 bg-cyan-300/[0.09]">
            <ShieldCheck className="h-[18px] w-[18px] text-cyan-200" />
          </span>
          <span className="min-w-0">
            <span className="block text-[13px] font-semibold tracking-[0.22em] text-white">CREATE</span>
            <span className="block truncate text-[9px] uppercase tracking-[0.18em] text-slate-500">
              Authority intelligence
            </span>
          </span>
        </Link>

        <nav className="hidden items-center gap-7 text-[12.5px] text-slate-400 lg:flex">
          {LINKS.map((link) => (
            <a key={link.href} href={link.href} className="transition hover:text-white">
              {link.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2 sm:flex">
          <Link href="/login" className="btn btn-ghost">
            Sign in
          </Link>
          <Link href="/register" className="btn btn-primary">
            Create workspace
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <button
          type="button"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="rounded-lg border border-white/[0.08] p-2 text-slate-400 hover:text-white sm:hidden"
        >
          {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      <div className={cx("border-t border-white/[0.06] px-5 pb-4 sm:hidden", open ? "block" : "hidden")}>
        <nav className="grid gap-1 pt-2">
          {LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={() => setOpen(false)}
              className="rounded-lg px-2 py-2.5 text-sm text-slate-300 hover:bg-white/[0.04] hover:text-white"
            >
              {link.label}
            </a>
          ))}
        </nav>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Link href="/login" className="btn btn-secondary">
            Sign in
          </Link>
          <Link href="/register" className="btn btn-primary">
            Get started
          </Link>
        </div>
      </div>
    </header>
  );
}
