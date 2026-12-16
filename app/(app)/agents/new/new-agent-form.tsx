"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Bot, Loader2 } from "lucide-react";
import { createAgent } from "../actions";
import { EMPTY_FORM_STATE } from "@/lib/app/form-state";

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function NewAgentForm() {
  const [state, formAction, pending] = useActionState(createAgent, EMPTY_FORM_STATE);
  const [displayName, setDisplayName] = useState("");
  const [externalId, setExternalId] = useState("");
  const touched = useRef(false);

  useEffect(() => {
    if (!touched.current) setExternalId(slugify(displayName));
  }, [displayName]);

  return (
    <form action={formAction} className="space-y-5">
      {state.error ? (
        <div className="flex items-start gap-2 rounded-lg border border-rose-400/25 bg-rose-400/[0.06] px-3 py-2.5 text-[12px] text-rose-200">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{state.error}</span>
        </div>
      ) : null}

      <div>
        <label htmlFor="displayName" className="label">
          Display name
        </label>
        <input
          id="displayName"
          name="displayName"
          className="input"
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          placeholder="Invoice operations agent"
          autoComplete="off"
          required
          minLength={2}
          maxLength={120}
        />
        <p className="hint">A human-readable name shown across the platform.</p>
      </div>

      <div>
        <label htmlFor="externalId" className="label">
          External id
        </label>
        <input
          id="externalId"
          name="externalId"
          className="input font-mono"
          value={externalId}
          onChange={(event) => {
            touched.current = true;
            setExternalId(slugify(event.target.value));
          }}
          placeholder="invoice-agent"
          autoComplete="off"
          required
          pattern="^[a-z0-9][a-z0-9-]*$"
          maxLength={48}
        />
        <p className="hint">
          Stable identifier your agent runtime uses when calling the CREATE gateway. Lowercase letters, numbers and hyphens.
        </p>
      </div>

      <div>
        <label htmlFor="description" className="label">
          Description <span className="text-slate-600">(optional)</span>
        </label>
        <textarea
          id="description"
          name="description"
          className="input min-h-24 resize-y"
          placeholder="What this agent is responsible for, and which systems it operates."
          maxLength={500}
        />
        <p className="hint">Recorded for accountability; never used to make authorization decisions.</p>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] pt-5">
        <Link href="/agents" className="btn btn-ghost">
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to fleet
        </Link>
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bot className="h-3.5 w-3.5" />}
          {pending ? "Registering…" : "Register agent"}
        </button>
      </div>
    </form>
  );
}
