"use client";

import { useActionState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Check, Loader2, ShieldCheck } from "lucide-react";
import { amendPolicy, createPolicy } from "./actions";
import { EMPTY_FORM_STATE } from "@/lib/app/form-state";

export interface PolicyDefaults {
  name: string;
  allowedActions: string[];
  allowedResources: string[];
  maxAmount: number | null;
  budgetAmount: number | null;
  maxTokens: number | null;
  maxComputeSeconds: number | null;
  maxToolCalls: number | null;
  expiresAt: string;
}

interface AgentOption {
  id: string;
  displayName: string;
  externalId: string;
}

function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function PolicyForm({
  mode,
  policyId,
  agents,
  defaults,
  defaultAgentId,
}: {
  mode: "create" | "amend";
  policyId?: string;
  agents: AgentOption[];
  defaults?: PolicyDefaults;
  defaultAgentId?: string;
}) {
  const action = mode === "create" ? createPolicy : amendPolicy;
  const [state, formAction, pending] = useActionState(action, EMPTY_FORM_STATE);

  const initialExpiry =
    defaults?.expiresAt ?? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  return (
    <form action={formAction} className="space-y-6">
      {policyId ? <input type="hidden" name="policyId" value={policyId} /> : null}

      {state.error ? (
        <div className="flex items-start gap-2 rounded-lg border border-rose-400/25 bg-rose-400/[0.06] px-3 py-2.5 text-[12px] text-rose-200">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{state.error}</span>
        </div>
      ) : null}

      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-white">Identity and purpose</h2>

        {mode === "create" ? (
          <div>
            <label htmlFor="agentId" className="label">
              Agent
            </label>
            <select id="agentId" name="agentId" className="input" required defaultValue={defaultAgentId ?? ""}>
              <option value="" disabled>
                Select an agent
              </option>
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.displayName} ({agent.externalId})
                </option>
              ))}
            </select>
            <p className="hint">The human-granted authority is bound to this agent identity.</p>
          </div>
        ) : null}

        <div>
          <label htmlFor="name" className="label">
            Authority name
          </label>
          <input
            id="name"
            name="name"
            className="input"
            defaultValue={defaults?.name ?? ""}
            placeholder="Invoice operations authority"
            maxLength={160}
            required
            minLength={3}
          />
          <p className="hint">Describes the purpose this authority serves, e.g. &ldquo;Q4 invoice processing&rdquo;.</p>
        </div>
      </section>

      <section className="space-y-4 border-t border-white/[0.06] pt-5">
        <h2 className="text-sm font-semibold text-white">Actions and resources</h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="allowedActions" className="label">
              Allowed actions
            </label>
            <textarea
              id="allowedActions"
              name="allowedActions"
              className="input min-h-24 resize-y font-mono text-[12px]"
              defaultValue={defaults?.allowedActions.join("\n") ?? ""}
              placeholder={"read_invoice\nprepare_payment"}
              required
            />
            <p className="hint">One per line. Lowercase snake_case, matching what your agent reports to the gateway.</p>
          </div>
          <div>
            <label htmlFor="allowedResources" className="label">
              Allowed resources
            </label>
            <textarea
              id="allowedResources"
              name="allowedResources"
              className="input min-h-24 resize-y font-mono text-[12px]"
              defaultValue={defaults?.allowedResources.join("\n") ?? ""}
              placeholder={"invoices\npayments"}
              required
            />
            <p className="hint">The data, systems or assets this authority covers.</p>
          </div>
        </div>
      </section>

      <section className="space-y-4 border-t border-white/[0.06] pt-5">
        <div>
          <h2 className="text-sm font-semibold text-white">Boundaries and budgets</h2>
          <p className="mt-1 text-xs text-slate-500">
            Leave a budget blank to record no cumulative limit. A per-action ceiling still applies to every money movement.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <NumberField
            id="maxAmount"
            label="Per-action amount ceiling"
            hint="Maximum for one financial action."
            defaultValue={defaults?.maxAmount ?? null}
            prefix="$"
          />
          <NumberField
            id="budgetAmount"
            label="Cumulative spending budget"
            hint="Total spend allowed while this authority is live."
            defaultValue={defaults?.budgetAmount ?? null}
            prefix="$"
          />
          <NumberField
            id="maxTokens"
            label="Token budget"
            hint="Total input + output tokens."
            defaultValue={defaults?.maxTokens ?? null}
          />
          <NumberField
            id="maxComputeSeconds"
            label="Compute budget (seconds)"
            hint="Total CPU / GPU seconds."
            defaultValue={defaults?.maxComputeSeconds ?? null}
          />
          <NumberField
            id="maxToolCalls"
            label="Tool-call budget"
            hint="Total permitted tool invocations."
            defaultValue={defaults?.maxToolCalls ?? null}
          />
          <div>
            <label htmlFor="expiresAt" className="label">
              Expires at
            </label>
            <input
              id="expiresAt"
              name="expiresAt"
              type="datetime-local"
              className="input"
              defaultValue={toLocalInput(initialExpiry)}
              required
            />
            <p className="hint">Temporal authority. Expiry is enforced on every request.</p>
          </div>
        </div>
      </section>

      {mode === "amend" ? (
        <section className="space-y-4 border-t border-white/[0.06] pt-5">
          <div>
            <label htmlFor="changeReason" className="label">
              Change reason <span className="text-slate-600">(optional)</span>
            </label>
            <input
              id="changeReason"
              name="changeReason"
              className="input"
              placeholder="Narrowed budget after Q3 review"
              maxLength={280}
            />
            <p className="hint">Recorded in the immutable version history for this authority.</p>
          </div>
        </section>
      ) : null}

      <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] pt-5">
        <Link href={policyId ? `/authority/${policyId}` : "/authority"} className="btn btn-ghost">
          <ArrowLeft className="h-3.5 w-3.5" />
          Cancel
        </Link>
        <button type="submit" className="btn btn-primary" disabled={pending || (mode === "create" && agents.length === 0)}>
          {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : mode === "create" ? <ShieldCheck className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
          {pending ? "Saving…" : mode === "create" ? "Grant authority" : "Amend authority"}
        </button>
      </div>
    </form>
  );
}

function NumberField({
  id,
  label,
  hint,
  defaultValue,
  prefix,
}: {
  id: string;
  label: string;
  hint: string;
  defaultValue: number | null;
  prefix?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <div className="relative">
        {prefix ? (
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[12px] text-slate-600">
            {prefix}
          </span>
        ) : null}
        <input
          id={id}
          name={id}
          type="number"
          min={0}
          step="any"
          className={prefix ? "input pl-7" : "input"}
          defaultValue={defaultValue ?? ""}
          placeholder="No limit"
        />
      </div>
      <p className="hint">{hint}</p>
    </div>
  );
}
