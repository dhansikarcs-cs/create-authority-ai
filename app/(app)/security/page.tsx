import type { Metadata } from "next";
import Link from "next/link";
import { ShieldAlert, ShieldCheck, ShieldOff } from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { AlertRow, type AlertItem } from "@/components/alert-row";
import { Badge, EmptyState, PageHeader, Panel, SectionHeader, tdClass, thClass } from "@/components/ui";
import { formatRelative, humanize } from "@/lib/app/format";

export const metadata: Metadata = { title: "Security events · CREATE" };

type AlertRowRaw = {
  id: string;
  severity: string;
  category: string;
  title: string;
  description: string;
  status: string;
  created_at: string;
  agent_id: string | null;
  agents: { display_name: string } | { display_name: string }[] | null;
};

type DecisionRow = {
  id: string;
  action: string;
  resource: string;
  decision_code: string;
  reason: string;
  created_at: string;
  agent_id: string | null;
  agents: { display_name: string } | { display_name: string }[] | null;
};

function nameOf(value: { display_name: string } | { display_name: string }[] | null): string | null {
  if (!value) return null;
  const entry = Array.isArray(value) ? value[0] : value;
  return entry?.display_name ?? null;
}

export default async function SecurityPage() {
  const context = await requireWorkspace();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const [alertsRes, decisionsRes, deniedCountRes] = await Promise.all([
    supabase
      .from("alerts")
      .select("id, severity, category, title, description, status, created_at, agent_id, agents ( display_name )")
      .eq("workspace_id", workspaceId)
      .or("category.eq.security,severity.eq.critical")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("authority_decisions")
      .select("id, action, resource, decision_code, reason, created_at, agent_id, agents ( display_name )")
      .eq("workspace_id", workspaceId)
      .eq("allowed", false)
      .order("created_at", { ascending: false })
      .limit(15),
    supabase
      .from("authority_decisions")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("allowed", false),
  ]);

  const alertRows = (alertsRes.data as AlertRowRaw[] | null) ?? [];
  const denied = (decisionsRes.data as DecisionRow[] | null) ?? [];
  const deniedCount = deniedCountRes.count ?? 0;

  const items: AlertItem[] = alertRows.map((alert) => ({
    id: alert.id,
    severity: alert.severity,
    category: alert.category,
    title: alert.title,
    description: alert.description,
    status: alert.status,
    created_at: alert.created_at,
    agent_id: alert.agent_id,
    agentName: nameOf(alert.agents),
  }));

  const openSecurity = items.filter((alert) => alert.status === "open").length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Governance"
        title="Security events"
        description="Authority violations and high-severity signals. These are decisions the deterministic gateway actually made — not inferred external intrusions."
        actions={
          <Link href="/alerts" className="btn btn-secondary">
            <ShieldAlert className="h-3.5 w-3.5" />
            All alerts
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Panel className="p-4">
          <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <ShieldOff className="h-3 w-3" /> Denied decisions
          </p>
          <p className="mt-1 text-2xl font-semibold text-rose-200">{deniedCount}</p>
        </Panel>
        <Panel className="p-4">
          <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <ShieldAlert className="h-3 w-3" /> Open security alerts
          </p>
          <p className="mt-1 text-2xl font-semibold text-amber-200">{openSecurity}</p>
        </Panel>
        <Panel className="p-4">
          <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <ShieldCheck className="h-3 w-3" /> Enforcement point
          </p>
          <p className="mt-1 text-[12px] leading-5 text-slate-300">CREATE gateway + verify console</p>
        </Panel>
      </div>

      <Panel className="p-5">
        <SectionHeader
          title="Security signals"
          description="Raised when authority is violated, revoked or exhausted in a way that matters for containment."
        />
        <div className="mt-4 space-y-3">
          {items.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title="No security events"
              description="Denied gateway actions and security-category alerts will appear here. Absence of events means nothing has triggered, not that an external platform was audited."
              compact
            />
          ) : (
            items.map((alert) => <AlertRow key={alert.id} alert={alert} isAdmin={context.isAdmin} />)
          )}
        </div>
      </Panel>

      <Panel className="overflow-hidden">
        <div className="p-5">
          <SectionHeader
            title="Recent denied actions"
            description="Deterministic denials with the exact reason code returned to the caller."
            action={
              <Link href="/audit" className="text-[11px] font-medium text-cyan-200 hover:text-cyan-100">
                Audit centre
              </Link>
            }
          />
        </div>
        {denied.length === 0 ? (
          <div className="px-5 pb-5">
            <EmptyState icon={ShieldCheck} title="No denied actions" description="Every evaluated request so far was allowed." compact />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="data">
              <thead>
                <tr>
                  <th className={thClass}>Code</th>
                  <th className={thClass}>Agent</th>
                  <th className={thClass}>Attempted</th>
                  <th className={thClass}>Reason</th>
                  <th className={thClass}>When</th>
                </tr>
              </thead>
              <tbody>
                {denied.map((decision) => (
                  <tr key={decision.id}>
                    <td className={tdClass}>
                      <Badge tone="danger">{decision.decision_code}</Badge>
                    </td>
                    <td className={tdClass}>
                      {decision.agent_id ? (
                        <Link href={`/agents/${decision.agent_id}`} className="text-[12px] text-slate-300 hover:text-cyan-200">
                          {nameOf(decision.agents) ?? "Unknown agent"}
                        </Link>
                      ) : (
                        <span className="text-[11px] text-slate-600">Deleted agent</span>
                      )}
                    </td>
                    <td className={tdClass}>
                      <span className="text-[11.5px]">
                        {humanize(decision.action)} <span className="text-slate-600">on</span> {humanize(decision.resource)}
                      </span>
                    </td>
                    <td className={tdClass}>
                      <span className="line-clamp-2 max-w-sm text-[11px] text-slate-500">{decision.reason}</span>
                    </td>
                    <td className={tdClass}>
                      <span className="text-[10.5px] text-slate-600">{formatRelative(decision.created_at)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <p className="text-[11px] leading-5 text-slate-600">
        Scope note: CREATE blocks actions submitted through its gateway and records every verification decision. It does not
        claim to inspect traffic on external platforms unless a connector is actually configured on the Integrations page.
      </p>
    </div>
  );
}
