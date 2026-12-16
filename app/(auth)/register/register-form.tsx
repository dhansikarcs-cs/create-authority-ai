"use client";

import { useActionState } from "react";
import { LoaderCircle } from "lucide-react";
import { signUp } from "../actions";
import type { AuthState } from "@/lib/auth/state";

const inputClass =
  "w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-cyan-300/50 focus:bg-white/[0.05]";

export function RegisterForm() {
  const [state, formAction, pending] = useActionState<AuthState, FormData>(signUp, {});

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <label htmlFor="fullName" className="mb-1.5 block text-xs font-medium text-slate-400">
          Full name
        </label>
        <input id="fullName" name="fullName" required autoComplete="name" placeholder="Ada Lovelace" className={inputClass} />
      </div>
      <div>
        <label htmlFor="email" className="mb-1.5 block text-xs font-medium text-slate-400">
          Work email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="you@company.com"
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="password" className="mb-1.5 block text-xs font-medium text-slate-400">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          placeholder="At least 8 characters"
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="confirmPassword" className="mb-1.5 block text-xs font-medium text-slate-400">
          Confirm password
        </label>
        <input
          id="confirmPassword"
          name="confirmPassword"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          placeholder="Repeat your password"
          className={inputClass}
        />
      </div>

      {state.error ? (
        <p role="alert" className="rounded-lg border border-rose-400/25 bg-rose-400/[0.06] px-3 py-2 text-xs text-rose-200">
          {state.error}
        </p>
      ) : null}
      {state.message ? (
        <p className="rounded-lg border border-emerald-400/25 bg-emerald-400/[0.06] px-3 py-2 text-xs text-emerald-200">
          {state.message}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-300 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-cyan-200 disabled:cursor-wait disabled:opacity-70"
      >
        {pending ? (
          <>
            <LoaderCircle className="h-4 w-4 animate-spin" /> Creating account…
          </>
        ) : (
          "Create account"
        )}
      </button>
    </form>
  );
}
