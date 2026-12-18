import type { Metadata } from "next";
import Link from "next/link";
import { Bell, ShieldCheck } from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { AlertRow, type AlertItem } from "@/components/alert-row";
import { LiveRefresh } from "@/components/live-refresh";
import { EmptyState, PageHeader, Panel, type Tone } from "@/components/ui";

export const metadata: Metadata = { title: "Alerts · Remit" };

type AlertRowRaw = {
  id: string;
  severity: string;
  category: string;
  title: string;
  description: string;
  status: string;
  created_at: string;
  agent_id: string | null;
  metadata: Record<string, unknown> | null;
  agents: { display_name: string } | { display_name: string }[] | null;
};

function agentName(value: AlertRowRaw["agents"]): string | null {
  if (!value) return null;
  const agent = Array.isArray(value) ? value[0] : value;
  return agent?.display_name ?? null;
}

export default async function AlertsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; severity?: string; category?: string; agent?: string; focus?: string }>;
}) {
  const params = await searchParams;
  const context = await requireWorkspace();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const [alertsRes, agentsRes] = await Promise.all([
    supabase
      .from("alerts")
      .select("id, severity, category, title, description, status, created_at, agent_id, metadata, agents ( display_name )")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(300),
    supabase
      .from("agents")
      .select("id, display_name")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: true }),
  ]);

  const all = (alertsRes.data as AlertRowRaw[] | null) ?? [];
  const agents = (agentsRes.data as { id: string; display_name: string }[] | null) ?? [];

  const status = params.status ?? "open";
  const severity = params.severity ?? "all";
  const category = params.category ?? "all";
  const agentFilter = params.agent ?? "all";

  const filtered = all
    .filter((alert) => {
      if (status !== "all" && alert.status !== status) return false;
      if (severity !== "all" && alert.severity !== severity) return false;
      if (category !== "all" && alert.category !== category) return false;
      if (agentFilter !== "all" && alert.agent_id !== agentFilter) return false;
      return true;
    })
    .sort((a, b) => {
      if (params.focus === a.id) return -1;
      if (params.focus === b.id) return 1;
      return Date.parse(b.created_at) - Date.parse(a.created_at);
    });

  const open = all.filter((alert) => alert.status === "open").length;
  const critical = all.filter((alert) => alert.status === "open" && alert.severity === "critical").length;
  const acknowledged = all.filter((alert) => alert.status === "acknowledged").length;
  const resolved = all.filter((alert) => alert.status === "resolved").length;

  const items: AlertItem[] = filtered.map((alert) => {
    const meta = (alert.metadata ?? {}) as Record<string, unknown>;
    return {
      id: alert.id,
      severity: alert.severity,
      category: alert.category,
      title: alert.title,
      description: alert.description,
      status: alert.status,
      created_at: alert.created_at,
      agent_id: alert.agent_id,
      agentName: agentName(alert.agents),
      actionName: typeof meta.action === "string" ? meta.action : null,
      resource: typeof meta.resource === "string" ? meta.resource : null,
      responseMode: typeof meta.response_mode === "string" ? meta.response_mode : null,
      code: typeof meta.code === "string" ? meta.code : null,
    };
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Governance"
        title="Alerts"
        description="Authority violations, budget pressure and security signals raised by the deterministic engine and gateway. Acknowledge to accept ownership; resolve only when the cause is addressed."
        actions={
          <>
            <LiveRefresh />
            <Link href="/security" className="btn btn-secondary">
              <ShieldCheck className="h-3.5 w-3.5" />
              Security events
            </Link>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Open" value={open} tone={open > 0 ? "warning" : "success"} />
        <Metric label="Critical open" value={critical} tone={critical > 0 ? "danger" : "neutral"} />
        <Metric label="Acknowledged" value={acknowledged} />
        <Metric label="Resolved" value={resolved} tone="success" />
      </div>

      <Panel className="overflow-hidden">
        <form method="get" className="grid gap-3 border-b border-white/[0.06] p-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label htmlFor="status" className="label">
              Status
            </label>
            <select id="status" name="status" defaultValue={status} className="input">
              <option value="open">Open</option>
              <option value="acknowledged">Acknowledged</option>
              <option value="resolved">Resolved</option>
              <option value="all">All</option>
            </select>
          </div>
          <div>
            <label htmlFor="severity" className="label">
              Severity
            </label>
            <select id="severity" name="severity" defaultValue={severity} className="input">
              <option value="all">All</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
              <option value="info">Info</option>
            </select>
          </div>
          <div>
            <label htmlFor="category" className="label">
              Category
            </label>
            <select id="category" name="category" defaultValue={category} className="input">
              <option value="all">All</option>
              <option value="authority">Authority</option>
              <option value="resource">Resource</option>
              <option value="security">Security</option>
              <option value="evidence">Evidence</option>
            </select>
          </div>
          <div>
            <label htmlFor="agent" className="label">
              Agent
            </label>
            <select id="agent" name="agent" defaultValue={agentFilter} className="input">
              <option value="all">All agents</option>
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.display_name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <button type="submit" className="btn btn-secondary w-full">
              Apply filters
            </button>
          </div>
        </form>

        <div className="space-y-3 p-4">
          {items.length === 0 ? (
            <EmptyState
              icon={Bell}
              title={all.length === 0 ? "No alerts have been raised" : "No alerts match these filters"}
              description={
                all.length === 0
                  ? "Alerts appear when the gateway denies an action, a budget is exhausted or a security rule triggers. None of those signals exist yet."
                  : "Adjust the filters, or view all alerts."
              }
              action={
                all.length === 0 ? (
                  <Link href="/verify" className="btn btn-secondary">
                    Run a verification
                  </Link>
                ) : (
                  <Link href="/alerts?status=all" className="btn btn-secondary">
                    View all alerts
                  </Link>
                )
              }
            />
          ) : (
            items.map((alert) => (
              <AlertRow key={alert.id} alert={alert} isAdmin={context.isAdmin} focused={params.focus === alert.id} />
            ))
          )}
        </div>
      </Panel>
    </div>
  );
}

function Metric({ label, value, tone = "neutral" }: { label: string; value: number; tone?: Tone }) {
  const color =
    tone === "danger"
      ? "text-rose-200"
      : tone === "warning"
        ? "text-amber-200"
        : tone === "success"
          ? "text-emerald-200"
          : "text-slate-100";
  return (
    <Panel className="p-4">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${color}`}>{value}</p>
    </Panel>
  );
}
