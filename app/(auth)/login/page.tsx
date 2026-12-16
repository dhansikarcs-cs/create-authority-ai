import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in · CREATE" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const params = await searchParams;

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#080d17] px-6 py-12">
      <div className="pointer-events-none absolute -top-48 left-1/2 h-[520px] w-[760px] -translate-x-1/2 rounded-full bg-cyan-500/[0.07] blur-[120px]" />
      <div className="grid-glow pointer-events-none absolute inset-0" />

      <div className="relative w-full max-w-md">
        <Link href="/" className="mb-8 inline-flex items-center gap-2 text-xs text-slate-400 hover:text-cyan-200">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to site
        </Link>

        <div className="panel p-8">
          <div className="mb-7 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-300/20 bg-cyan-300/10">
              <ShieldCheck className="h-5 w-5 text-cyan-200" />
            </span>
            <div>
              <p className="text-sm font-semibold tracking-[0.18em] text-white">CREATE</p>
              <p className="text-[10px] tracking-[.16em] text-slate-500">UNIFIED AUTHORITY INTELLIGENCE</p>
            </div>
          </div>

          <h1 className="text-2xl font-semibold tracking-tight text-white">Sign in to your workspace</h1>
          <p className="mt-2 text-sm text-slate-500">
            Manage, monitor and enforce human authority across your autonomous AI systems.
          </p>

          <div className="mt-7">
            <LoginForm next={params.next} />
          </div>

          <p className="mt-6 text-center text-xs text-slate-500">
            Need access?{" "}
            <Link href="/register" className="font-medium text-cyan-200 hover:text-cyan-100">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
