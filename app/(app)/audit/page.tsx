import type { Metadata } from "next";
import Link from "next/link";
import { Activity, Cpu, FileCode2, ShieldCheck } from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { Badge, EmptyState, PageHeader, Panel, tdClass, thClass } from "@/components/ui";
import { LiveRefresh } from "@/components/live-refresh";
import { formatCompact, formatCurrency, formatDateTime, formatRelative, humanize } from "@/lib/app/format";

export const metadata: Metadata = { title: "Audit & evidence · Remit" };

type DecisionRow = {
  id: string;
  action: string;
  resource: string;
  amount: number | null;
  allowed: boolean;
  decision_code: string;
  reason: string;
  policy_version: number | null;
  policy_id: string | null;
  created_at: string;
  agent_id: string | null;
  agents: { display_name: string } | { display_name: string }[] | null;
};

type EventRow = {
  id: string;
  event_type: string;
  source: string;
  provider: string | null;
  model: string | null;
  tool_name: string | null;
  data_resource: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  compute_seconds: number | null;
  amount: number | null;
  status: string;
  enforcement_code: string | null;
  created_at: string;
  agent_id: string | null;
  agents: { display_name: string } | { display_name: string }[] | null;
};

function nameOf(value: { display_name: string } | { display_name: string }[] | null): string | null {
  if (!value) return null;
  const entry = Array.isArray(value) ? value[0] : value;
  return entry?.display_name ?? null;
}

type TimelineItem = {
  id: string;
  kind: "decision" | "event";
  title: string;
  detail: string;
  meta: string;
  tone: "success" | "danger" | "info" | "warning" | "neutral";
  agentId: string | null;
  agentName: string | null;
  createdAt: string;
  amount: number | null;
  source?: string;
};

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; agent?: string; policy?: string }>;
}) {
  const params = await searchParams;
  const context = await requireWorkspace();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const kind = params.kind ?? "all";
  const agentFilter = params.agent ?? "all";
  const policyFilter = params.policy ?? "all";

  let decisionsQuery = supabase
    .from("authority_decisions")
    .select(
      "id, action, resource, amount, allowed, decision_code, reason, policy_version, policy_id, created_at, agent_id, agents ( display_name )",
    )
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(120);
  if (agentFilter !== "all") decisionsQuery = decisionsQuery.eq("agent_id", agentFilter);
  if (policyFilter !== "all") decisionsQuery = decisionsQuery.eq("policy_id", policyFilter);

  let eventsQuery = supabase
    .from("usage_events")
    .select(
      "id, event_type, source, provider, model, tool_name, data_resource, input_tokens, output_tokens, compute_seconds, amount, status, enforcement_code, created_at, agent_id, agents ( display_name )",
    )
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(120);
  if (agentFilter !== "all") eventsQuery = eventsQuery.eq("agent_id", agentFilter);

  const [decisionsRes, eventsRes, agentsRes, storageRes] = await Promise.all([
    kind === "resources" ? Promise.resolve({ data: [] as DecisionRow[] }) : decisionsQuery,
    kind === "decisions" ? Promise.resolve({ data: [] as EventRow[] }) : eventsQuery,
    supabase
      .from("agents")
      .select("id, display_name")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: true }),
    supabase.from("usage_events").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId),
  ]);

  const decisions = (decisionsRes.data as DecisionRow[] | null) ?? [];
  const events = (eventsRes.data as EventRow[] | null) ?? [];
  const agents = (agentsRes.data as { id: string; display_name: string }[] | null) ?? [];
  const eventCount = storageRes.count ?? 0;

  const items: TimelineItem[] = [
    ...decisions.map((decision) => ({
      id: `decision-${decision.id}`,
      kind: "decision" as const,
      title: `${decision.allowed ? "Authorized" : "Denied"} · ${humanize(decision.action)}`,
      detail: decision.reason,
      meta: `policy v${decision.policy_version ?? "—"} · ${humanize(decision.resource)}`,
      tone: (decision.allowed ? "success" : "danger") as TimelineItem["tone"],
      agentId: decision.agent_id,
      agentName: nameOf(decision.agents),
      createdAt: decision.created_at,
      amount: decision.amount === null ? null : Number(decision.amount),
    })),
    ...events.map((event) => ({
      id: `event-${event.id}`,
      kind: "event" as const,
      title: humanize(event.event_type),
      detail: [
        event.provider,
        event.model,
        event.tool_name,
        event.data_resource,
        event.input_tokens !== null || event.output_tokens !== null
          ? `${formatCompact((event.input_tokens ?? 0) + (event.output_tokens ?? 0))} tokens`
          : null,
        event.compute_seconds !== null ? `${formatCompact(Number(event.compute_seconds))}s compute` : null,
      ]
        .filter(Boolean)
        .join(" · ") || "Gateway event",
      meta: event.status === "blocked" ? `blocked${event.enforcement_code ? ` · ${event.enforcement_code}` : ""}` : event.status,
      tone: (event.status === "blocked" ? "danger" : event.status === "error" ? "warning" : "info") as TimelineItem["tone"],
      agentId: event.agent_id,
      agentName: nameOf(event.agents),
      createdAt: event.created_at,
      amount: event.amount === null ? null : Number(event.amount),
      source: event.source,
    })),
  ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const visible = items.slice(0, 160);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Governance"
        title="Audit & evidence centre"
        description="An append-only record of authorization decisions and resource events. Rows are not silently overwritten; policy versions and source labels are preserved."
        actions={
          <>
            <LiveRefresh intervalMs={20000} />
            <Link href="/evidence" className="btn btn-secondary">
              <FileCode2 className="h-3.5 w-3.5" />
              Evidence integrity
            </Link>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Panel className="p-4">
          <p className="text-[11px] text-slate-500">Decisions shown</p>
          <p className="mt-1 text-2xl font-semibold text-slate-100">{decisions.length}</p>
        </Panel>
        <Panel className="p-4">
          <p className="text-[11px] text-slate-500">Resource events shown</p>
          <p className="mt-1 text-2xl font-semibold text-slate-100">{events.length}</p>
        </Panel>
        <Panel className="p-4">
          <p className="text-[11px] text-slate-500">Events retained (total)</p>
          <p className="mt-1 text-2xl font-semibold text-slate-100">{eventCount}</p>
        </Panel>
      </div>

      <Panel className="overflow-hidden">
        <form method="get" className="grid gap-3 border-b border-white/[0.06] p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="kind" className="label">
              Record type
            </label>
            <select id="kind" name="kind" defaultValue={kind} className="input">
              <option value="all">Decisions + resources</option>
              <option value="decisions">Decisions only</option>
              <option value="resources">Resource events only</option>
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
          {policyFilter !== "all" ? <input type="hidden" name="policy" value={policyFilter} /> : null}
          <div className="flex items-end">
            <button type="submit" className="btn btn-secondary w-full">
              Apply
            </button>
          </div>
          {policyFilter !== "all" || agentFilter !== "all" || kind !== "all" ? (
            <div className="flex items-end">
              <Link href="/audit" className="btn btn-ghost w-full">
                Clear filters
              </Link>
            </div>
          ) : null}
        </form>

        {visible.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={Activity}
              title="No audit records yet"
              description="Verification decisions and gateway events are written here. Run a verification or submit telemetry to start the audit trail."
              action={
                <Link href="/verify" className="btn btn-secondary">
                  Run a verification
                </Link>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="data">
              <thead>
                <tr>
                  <th className={thClass}>Record</th>
                  <th className={thClass}>Agent</th>
                  <th className={thClass}>Detail</th>
                  <th className={thClass}>Amount</th>
                  <th className={thClass}>Source</th>
                  <th className={thClass}>When</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((item) => (
                  <tr key={item.id}>
                    <td className={tdClass}>
                      <div className="flex items-center gap-2">
                        {item.kind === "decision" ? (
                          <ShieldCheck className="h-3.5 w-3.5 text-slate-500" />
                        ) : (
                          <Cpu className="h-3.5 w-3.5 text-slate-500" />
                        )}
                        <span className="text-[12px] text-slate-200">{item.title}</span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-slate-600">{item.meta}</p>
                    </td>
                    <td className={tdClass}>
                      {item.agentId ? (
                        <Link href={`/agents/${item.agentId}`} className="text-[11.5px] text-slate-400 hover:text-cyan-200">
                          {item.agentName ?? "Unknown agent"}
                        </Link>
                      ) : (
                        <span className="text-[11px] text-slate-600">—</span>
                      )}
                    </td>
                    <td className={tdClass}>
                      <span className="line-clamp-2 max-w-sm text-[11px] text-slate-500">{item.detail}</span>
                    </td>
                    <td className={tdClass}>
                      <span className="text-[11px] text-slate-400">{item.amount === null ? "—" : formatCurrency(item.amount)}</span>
                    </td>
                    <td className={tdClass}>
                      <Badge
                        tone={
                          item.kind === "decision"
                            ? item.tone === "success"
                              ? "success"
                              : "danger"
                            : item.source === "observed"
                              ? "success"
                              : item.source === "estimated"
                                ? "info"
                                : "warning"
                        }
                      >
                        {item.kind === "decision" ? (item.tone === "success" ? "allowed" : "denied") : (item.source ?? "event")}
                      </Badge>
                    </td>
                    <td className={tdClass}>
                      <span className="text-[10.5px] text-slate-600" title={formatDateTime(item.createdAt)}>
                        {formatRelative(item.createdAt)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <p className="text-[11px] leading-5 text-slate-600">
        Evidence note: rows here are written by the server. Decision writes use the service role after the deterministic engine
        returns; telemetry is never inserted by a browser. Demo rows, where present, carry an explicit demo label in the source
        views.
      </p>
    </div>
  );
}
