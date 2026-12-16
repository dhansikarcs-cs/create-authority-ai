"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, CheckSquare, GitBranch, Loader2, Square } from "lucide-react";
import { createDelegation } from "../actions";
import { EMPTY_FORM_STATE } from "@/lib/app/form-state";
import { formatDateTime, humanize } from "@/lib/app/format";

export interface ParentOption {
  id: string;
  displayName: string;
  policyId: string;
  policyName: string;
  allowedActions: string[];
  allowedResources: string[];
  maxAmount: number | null;
  expiresAt: string;
}

interface ChildOption {
  id: string;
  displayName: string;
  externalId: string;
}

function toLocalInput(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function DelegationForm({
  parents,
  childAgents,
  defaultParentId,
}: {
  parents: ParentOption[];
  childAgents: ChildOption[];
  defaultParentId?: string;
}) {
  const [state, formAction, pending] = useActionState(createDelegation, EMPTY_FORM_STATE);
  const [parentId, setParentId] = useState(defaultParentId ?? parents[0]?.id ?? "");
  const [actions, setActions] = useState<Set<string>>(new Set());
  const [resources, setResources] = useState<Set<string>>(new Set());

  const parent = useMemo(() => parents.find((item) => item.id === parentId) ?? parents[0] ?? null, [parents, parentId]);
  const eligibleChildren = childAgents.filter((child) => child.id !== parentId);

  const toggle = (set: Set<string>, setter: (next: Set<string>) => void, value: string) => {
    const next = new Set(set);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    setter(next);
  };

  const resetScope = (nextParentId: string) => {
    setParentId(nextParentId);
    setActions(new Set());
    setResources(new Set());
  };

  return (
    <form action={formAction} className="space-y-6">
      {state.error ? (
        <div className="flex items-start gap-2 rounded-lg border border-rose-400/25 bg-rose-400/[0.06] px-3 py-2.5 text-[12px] text-rose-200">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{state.error}</span>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="parentAgentId" className="label">
            Delegating parent
          </label>
          <select
            id="parentAgentId"
            name="parentAgentId"
            className="input"
            value={parentId}
            onChange={(event) => resetScope(event.target.value)}
            required
          >
            {parents.map((item) => (
              <option key={item.id} value={item.id}>
                {item.displayName}
              </option>
            ))}
          </select>
          {parent ? (
            <p className="hint">
              {parent.policyName} · expires {formatDateTime(parent.expiresAt)}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="childAgentId" className="label">
            Receiving child
          </label>
          <select id="childAgentId" name="childAgentId" className="input" required defaultValue="">
            <option value="" disabled>
              Select a child agent
            </option>
            {eligibleChildren.map((child) => (
              <option key={child.id} value={child.id}>
                {child.displayName} ({child.externalId})
              </option>
            ))}
          </select>
          <p className="hint">Only agents without a live parent are listed.</p>
        </div>
      </div>

      {parent ? (
        <div key={parent.id} className="space-y-4 border-t border-white/[0.06] pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Delegated scope</h2>
            <div className="flex items-center gap-3 text-[10.5px]">
              <button
                type="button"
                onClick={() => {
                  setActions(new Set(parent.allowedActions));
                  setResources(new Set(parent.allowedResources));
                }}
                className="text-cyan-200 hover:text-cyan-100"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={() => {
                  setActions(new Set());
                  setResources(new Set());
                }}
                className="text-slate-500 hover:text-slate-300"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <fieldset>
              <legend className="label">Actions</legend>
              {parent.allowedActions.length === 0 ? (
                <p className="text-[11px] text-slate-600">The parent policy allows no actions.</p>
              ) : (
                <div className="space-y-1.5">
                  {parent.allowedActions.map((action) => {
                    const checked = actions.has(action);
                    return (
                      <label
                        key={action}
                        className="flex cursor-pointer items-center gap-2 rounded-md border border-white/[0.06] px-2.5 py-1.5 text-[11.5px] text-slate-300 hover:border-white/[0.13]"
                      >
                        <input
                          type="checkbox"
                          name="delegatedActions"
                          value={action}
                          checked={checked}
                          onChange={() => toggle(actions, setActions, action)}
                          className="sr-only"
                        />
                        {checked ? (
                          <CheckSquare className="h-3.5 w-3.5 text-cyan-200" />
                        ) : (
                          <Square className="h-3.5 w-3.5 text-slate-600" />
                        )}
                        {humanize(action)}
                      </label>
                    );
                  })}
                </div>
              )}
            </fieldset>

            <fieldset>
              <legend className="label">Resources</legend>
              {parent.allowedResources.length === 0 ? (
                <p className="text-[11px] text-slate-600">The parent policy allows no resources.</p>
              ) : (
                <div className="space-y-1.5">
                  {parent.allowedResources.map((resource) => {
                    const checked = resources.has(resource);
                    return (
                      <label
                        key={resource}
                        className="flex cursor-pointer items-center gap-2 rounded-md border border-white/[0.06] px-2.5 py-1.5 text-[11.5px] text-slate-300 hover:border-white/[0.13]"
                      >
                        <input
                          type="checkbox"
                          name="allowedResources"
                          value={resource}
                          checked={checked}
                          onChange={() => toggle(resources, setResources, resource)}
                          className="sr-only"
                        />
                        {checked ? (
                          <CheckSquare className="h-3.5 w-3.5 text-cyan-200" />
                        ) : (
                          <Square className="h-3.5 w-3.5 text-slate-600" />
                        )}
                        {humanize(resource)}
                      </label>
                    );
                  })}
                </div>
              )}
            </fieldset>
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 border-t border-white/[0.06] pt-5 sm:grid-cols-2">
        <div>
          <label htmlFor="maxAmount" className="label">
            Per-action ceiling <span className="text-slate-600">(optional)</span>
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[12px] text-slate-600">$</span>
            <input
              id="maxAmount"
              name="maxAmount"
              type="number"
              min={0}
              step="any"
              className="input pl-7"
              placeholder={parent?.maxAmount === null || parent === null ? "Inherit parent" : `Max ${parent.maxAmount}`}
            />
          </div>
          <p className="hint">May not exceed the parent&apos;s per-action ceiling.</p>
        </div>

        <div>
          <label htmlFor="expiresAt" className="label">
            Delegation expiry <span className="text-slate-600">(optional)</span>
          </label>
          <input
            id="expiresAt"
            name="expiresAt"
            type="datetime-local"
            className="input"
            max={parent ? toLocalInput(parent.expiresAt) : undefined}
          />
          <p className="hint">Blank inherits the parent&apos;s expiry. It can never be later.</p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] pt-5">
        <Link href="/delegation" className="btn btn-ghost">
          <ArrowLeft className="h-3.5 w-3.5" />
          Cancel
        </Link>
        <button type="submit" className="btn btn-primary" disabled={pending || actions.size === 0 || resources.size === 0}>
          {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <GitBranch className="h-3.5 w-3.5" />}
          {pending ? "Delegating…" : "Delegate authority"}
        </button>
      </div>
    </form>
  );
}
