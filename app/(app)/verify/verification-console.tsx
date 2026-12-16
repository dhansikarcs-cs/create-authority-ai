"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  GitBranch,
  Loader2,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { verifyAgentAction, type VerifyState } from "./actions";
import { Badge, Meter, cx } from "@/components/ui";
import { formatCompact, formatCurrency, formatDateTime } from "@/lib/app/format";

export interface VerifyAgent {
  id: string;
  displayName: string;
  externalId: string;
  status: string;
  policy: {
    name: string;
    version: number;
    allowedActions: string[];
    allowedResources: string[];
    maxAmount: number | null;
    budgetAmount: number | null;
    maxTokens: number | null;
    maxComputeSeconds: number | null;
    maxToolCalls: number | null;
    expiresAt: string;
  } | null;
}

const INITIAL: VerifyState = {};

export function VerificationConsole({ agents, defaultAgentId }: { agents: VerifyAgent[]; defaultAgentId?: string }) {
  const [state, formAction, pending] = useActionState(verifyAgentAction, INITIAL);
  const [agentId, setAgentId] = useState(defaultAgentId ?? agents[0]?.id ?? "");
  const agent = useMemo(() => agents.find((item) => item.id === agentId) ?? null, [agents, agentId]);

  return (
    <div className="space-y-6">
      <form action={formAction} className="space-y-5">
        {state.error ? (
          <div className="flex items-start gap-2 rounded-lg border border-rose-400/25 bg-rose-400/[0.06] px-3 py-2.5 text-[12px] text-rose-200">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{state.error}</span>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="agentId" className="label">
              Agent
            </label>
            <select
              id="agentId"
              name="agentId"
              className="input"
              value={agentId}
              onChange={(event) => setAgentId(event.target.value)}
              required
            >
              {agents.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.displayName} ({item.externalId}){item.policy ? ` · v${item.policy.version}` : " · no policy"}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="action" className="label">
              Action
            </label>
            <input
              id="action"
              name="action"
              className="input font-mono text-[12.5px]"
              placeholder="prepare_payment"
              list={`actions-${agentId}`}
              autoComplete="off"
              required
            />
            <datalist id={`actions-${agentId}`}>
              {(agent?.policy?.allowedActions ?? []).map((action) => (
                <option key={action} value={action} />
              ))}
            </datalist>
            <p className="hint">The action identifier your agent reports.</p>
          </div>

          <div>
            <label htmlFor="resource" className="label">
              Resource
            </label>
            <input
              id="resource"
              name="resource"
              className="input font-mono text-[12.5px]"
              placeholder="payments"
              list={`resources-${agentId}`}
              autoComplete="off"
              required
            />
            <datalist id={`resources-${agentId}`}>
              {(agent?.policy?.allowedResources ?? []).map((resource) => (
                <option key={resource} value={resource} />
              ))}
            </datalist>
            <p className="hint">The data, system or asset being touched.</p>
          </div>
        </div>

        <div className="border-t border-white/[0.06] pt-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-600">Consumption for this request</p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field id="amount" label="Amount" prefix="$" placeholder="0.00" />
            <Field id="tokens" label="Tokens" placeholder="0" />
            <Field id="computeSeconds" label="Compute (s)" placeholder="0" />
            <Field id="toolCalls" label="Tool calls" placeholder="0" />
          </div>
          <p className="mt-2 text-[10.5px] leading-4 text-slate-600">
            Money-moving actions require an amount. Consumption is added to recorded usage before the budget check.
          </p>
        </div>

        {agent?.policy ? (
          <div className="rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">
                {agent.policy.name} <span className="text-slate-600">· v{agent.policy.version}</span>
              </span>
              <span className="text-[10px] text-slate-600">expires {formatDateTime(agent.policy.expiresAt)}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {agent.policy.allowedActions.length === 0 ? (
                <span className="text-[10.5px] text-slate-600">This policy has no allowed actions.</span>
              ) : (
                agent.policy.allowedActions.slice(0, 8).map((action) => (
                  <button
                    key={action}
                    type="button"
                    onClick={() => {
                      const input = document.getElementById("action") as HTMLInputElement | null;
                      if (input) input.value = action;
                    }}
                    className="rounded-full border border-white/[0.08] bg-white/[0.02] px-2 py-0.5 font-mono text-[10px] text-slate-400 hover:border-cyan-300/25 hover:text-cyan-100"
                  >
                    {action}
                  </button>
                ))
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-lg border border-amber-400/25 bg-amber-400/[0.06] px-3 py-2.5 text-[11.5px] text-amber-200">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            This agent has no live direct policy. If it has a live delegation it will be evaluated against that chain;
            otherwise the request will be denied.
          </div>
        )}

        <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={pending || !agentId}>
          {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ScanSearch className="h-3.5 w-3.5" />}
          {pending ? "Evaluating…" : "Run manual check"}
        </button>
      </form>

      {state.result ? <ResultPanel state={state} /> : null}
    </div>
  );
}

function Field({
  id,
  label,
  prefix,
  placeholder,
}: {
  id: string;
  label: string;
  prefix?: string;
  placeholder: string;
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
          placeholder={placeholder}
        />
      </div>
    </div>
  );
}

function ResultPanel({ state }: { state: VerifyState }) {
  const result = state.result;
  if (!result) return null;
  const context = state.context;

  return (
    <div className="space-y-4 border-t border-white/[0.06] pt-5">
      <div
        className={cx(
          "rounded-xl border p-4",
          result.allowed ? "border-emerald-400/25 bg-emerald-400/[0.05]" : "border-rose-400/25 bg-rose-400/[0.05]",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={cx(
              "inline-flex items-center gap-1.5 text-sm font-semibold",
              result.allowed ? "text-emerald-200" : "text-rose-200",
            )}
          >
            {result.allowed ? <CheckCircle2 className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}
            {result.allowed ? "Allowed" : "Denied"}
          </span>
          <span className="font-mono text-[10.5px] text-slate-500">{result.code}</span>
        </div>
        <p className="mt-2 text-[12.5px] leading-5 text-slate-300">{result.reason}</p>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-[10.5px] text-slate-600">
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {formatDateTime(result.checkedAt)}
          </span>
          <span>policy {result.policyId === "none" ? "none" : result.policyId.slice(0, 8)}</span>
          <span>v{result.policyVersion}</span>
          <Badge tone={result.allowed ? "success" : "danger"}>{result.allowed ? "Authorized" : "Fail closed"}</Badge>
          {result.risk ? (
            <Badge tone={result.risk === "complex" ? "warning" : "neutral"}>
              {result.risk === "complex" ? "Complex: full authority/policy check" : "Simple"}
            </Badge>
          ) : null}
        </div>
        {result.risk === "complex" && result.riskReasons && result.riskReasons.length > 0 ? (
          <p className="mt-2 text-[10.5px] text-amber-200/80">Risk signals: {result.riskReasons.join(", ")}. Preference cannot override authority/policy.</p>
        ) : null}
      </div>

      {context ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-600">Authorization lineage</p>
            <ol className="mt-2.5 space-y-2">
              {context.chain.length === 0 ? (
                <li className="text-[11px] text-slate-600">No live policy chain was resolved.</li>
              ) : (
                context.chain.map((link, index) => (
                  <li key={`${link.name}-${index}`} className="flex items-start gap-2">
                    <GitBranch className="mt-0.5 h-3 w-3 shrink-0 text-slate-600" />
                    <span className="text-[11.5px] text-slate-300">
                      {link.name} <span className="text-slate-600">v{link.version}</span>
                      <span className="block text-[10px] text-slate-600">{link.scope}</span>
                    </span>
                  </li>
                ))
              )}
            </ol>
            <p className="mt-3 text-[10px] leading-4 text-slate-600">
              Evaluated for <span className="text-slate-400">{context.agentName}</span> ({context.agentId}).
            </p>
          </div>

          <div className="rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-600">Budget snapshot</p>
            <div className="mt-2.5 space-y-3">
              <Meter label="Spend" used={context.usage.amount ?? 0} limit={null} format={(value) => formatCurrency(value)} />
              <Meter label="Tokens" used={context.usage.tokens ?? 0} limit={null} format={(value) => formatCompact(value)} />
              <Meter
                label="Compute"
                used={context.usage.computeSeconds ?? 0}
                limit={null}
                format={(value) => `${formatCompact(value)}s`}
              />
            </div>
            <p className="mt-3 text-[10px] leading-4 text-slate-600">
              Cumulative usage loaded from allowed telemetry. Limits are enforced from the policy itself; see the authority
              detail for assigned budgets.
            </p>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Link href="/audit" className="btn btn-secondary">
          <ArrowRight className="h-3.5 w-3.5" />
          Open audit trail
        </Link>
        {context ? (
          <Link href={`/agents/${context.agentRowId}`} className="btn btn-ghost">
            <ShieldCheck className="h-3.5 w-3.5" />
            Agent profile
          </Link>
        ) : null}
      </div>
    </div>
  );
}
