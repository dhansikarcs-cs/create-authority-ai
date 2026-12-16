"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Sparkles,
  Trash2,
} from "lucide-react";
import { clearDemo, createApiKey, renameWorkspace, seedDemo } from "./actions";
import { EMPTY_FORM_STATE } from "@/lib/app/form-state";

function Notice({ error, message }: { error?: string; message?: string }) {
  if (!error && !message) return null;
  if (error) {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-rose-400/25 bg-rose-400/[0.06] px-3 py-2.5 text-[12px] text-rose-200">
        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>{error}</span>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-2 rounded-lg border border-emerald-400/25 bg-emerald-400/[0.06] px-3 py-2.5 text-[12px] text-emerald-200">
      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

export function WorkspaceForm({ initialName }: { initialName: string }) {
  const [state, formAction, pending] = useActionState(renameWorkspace, EMPTY_FORM_STATE);

  return (
    <form action={formAction} className="space-y-4">
      <Notice error={state.error} message={state.message} />
      <div>
        <label htmlFor="workspace-name" className="label">
          Workspace name
        </label>
        <input
          id="workspace-name"
          name="name"
          className="input"
          defaultValue={initialName}
          maxLength={80}
          minLength={2}
          required
          autoComplete="off"
        />
        <p className="hint">Shown in the sidebar and on every workspace record.</p>
      </div>
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
        {pending ? "Saving…" : "Save workspace"}
      </button>
    </form>
  );
}

export interface AgentOption {
  id: string;
  displayName: string;
  externalId: string;
  status: string;
  isDemo: boolean;
}

export function ApiKeyForm({ agents }: { agents: AgentOption[] }) {
  const [state, formAction, pending] = useActionState(createApiKey, EMPTY_FORM_STATE);
  const [copied, setCopied] = useState(false);

  if (agents.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-white/[0.09] p-4 text-center">
        <p className="text-[12px] text-slate-400">Register an agent before issuing a key.</p>
        <Link href="/agents/new" className="btn btn-secondary mt-3">
          Register an agent
        </Link>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <Notice error={state.error} message={state.message} />

      {state.secret ? (
        <div className="rounded-lg border border-amber-400/25 bg-amber-400/[0.05] p-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-200">
            Copy this key now — it is shown once
          </p>
          <div className="mt-2 flex items-start gap-2">
            <code className="min-w-0 flex-1 break-all rounded-md border border-white/[0.08] bg-black/40 px-2.5 py-2 font-mono text-[11px] text-amber-100">
              {state.secret}
            </code>
            <button
              type="button"
              className="btn btn-secondary shrink-0"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(state.secret ?? "");
                  setCopied(true);
                } catch {
                  setCopied(false);
                }
              }}
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-200" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="mt-2 text-[10.5px] leading-4 text-slate-500">
            CREATE stores only a SHA-256 hash and a short prefix. If you lose this value you must revoke the key and issue
            another.
          </p>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="key-agent" className="label">
            Agent
          </label>
          <select id="key-agent" name="agentId" className="input" required defaultValue="">
            <option value="" disabled>
              Choose an agent
            </option>
            {agents.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.displayName}
                {agent.isDemo ? " (demo)" : ""}
                {agent.status !== "active" ? ` — ${agent.status}` : ""}
              </option>
            ))}
          </select>
          <p className="hint">The key is bound to this agent; events cannot be submitted as another identity.</p>
        </div>
        <div>
          <label htmlFor="key-name" className="label">
            Key label
          </label>
          <input
            id="key-name"
            name="name"
            className="input"
            placeholder="Production runtime"
            maxLength={60}
            minLength={2}
            required
            autoComplete="off"
          />
          <p className="hint">For your own recognition. Never used in a decision.</p>
        </div>
      </div>

      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
        {pending ? "Issuing…" : "Issue agent key"}
      </button>
    </form>
  );
}

export function DemoDataActions({ hasDemo }: { hasDemo: boolean }) {
  const [seedState, seedAction, seeding] = useActionState(seedDemo, EMPTY_FORM_STATE);
  const [clearState, clearAction, clearing] = useActionState(clearDemo, EMPTY_FORM_STATE);

  return (
    <div className="space-y-4">
      <Notice error={seedState.error ?? clearState.error} message={seedState.message ?? clearState.message} />

      <div className="rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
        <p className="text-[11.5px] font-medium text-slate-300">What gets seeded</p>
        <p className="mt-1 text-[10.5px] leading-4 text-slate-500">
          Three agents, three authorities with budgets, one delegation, simulated telemetry, decisions and alerts. Every
          row is tagged demo and every event is labelled simulated.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <form action={seedAction}>
          <button type="submit" className="btn btn-primary" disabled={seeding || clearing || hasDemo}>
            {seeding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {seeding ? "Seeding…" : hasDemo ? "Demo data present" : "Seed demo workspace"}
          </button>
        </form>
        <form action={clearAction}>
          <button type="submit" className="btn btn-danger" disabled={seeding || clearing || !hasDemo}>
            {clearing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            {clearing ? "Clearing…" : "Clear demo data"}
          </button>
        </form>
      </div>

      <p className="text-[10.5px] leading-4 text-slate-600">
        Clearing removes only rows tagged demo. Real agents, authorities and telemetry in this workspace are untouched.
      </p>
    </div>
  );
}
