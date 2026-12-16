import type { Metadata } from "next";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BrainCircuit,
  CircleDollarSign,
  Cpu,
  Database,
  Gauge,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import {
  CATEGORY_CONFIG,
  RESOURCE_CATEGORIES,
  loadAgentNames,
  loadUsageEvents,
  summarise,
  type ResourceCategory,
} from "@/lib/app/resources";
import { formatCompact, formatCurrency, formatRelative } from "@/lib/app/format";
import { Badge, DemoBadge, EmptyState, PageHeader, Panel, ProgressBar, tdClass, thClass, type Tone } from "@/components/ui";

export const metadata: Metadata = { title: "Resources · CREATE" };

const WINDOW_DAYS = 30;

const CATEGORY_ICON: Record<ResourceCategory, typeof Cpu> = {
  compute: Cpu,
  financial: CircleDollarSign,
  tokens: BrainCircuit,
  tools: Wrench,
  data: Database,
};

const SOURCE_TONE: Record<string, Tone> = {
  observed: "success",
  estimated: "info",
  simulated: "warning",
};

function categoryTotals(category: ResourceCategory, rows: Awaited<ReturnType<typeof loadUsageEvents>>) {
  const summary = summarise(
    rows.filter((row) => row.event_type === CATEGORY_CONFIG[category].eventType),
    new Map(),
  );
  return summary.totals;
}

export default async function ResourcesPage() {
  const context = await requireWorkspace();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;
  const since = new Date(Date.now() - WINDOW_DAYS * 24 * 60 * 60 * 1000);

  const [rows, agentNames] = await Promise.all([
    loadUsageEvents(supabase, workspaceId, since),
    loadAgentNames(supabase, workspaceId),
  ]);

  const overall = summarise(rows, agentNames);
  const topConsumers = overall.byAgent.slice(0, 8);
  const totalSourceEvents = overall.totals.events || 1;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Resource intelligence"
        title="Resource consumption"
        description="What your agents consumed over the last 30 days, connected to the same identity and authority that governs their actions. Every figure is derived from recorded telemetry."
        actions={
          <Link href="/audit?kind=resources" className="btn btn-secondary">
            <Activity className="h-3.5 w-3.5" />
            Telemetry log
          </Link>
        }
      />

      {overall.totals.events === 0 ? (
        <Panel className="p-6">
          <EmptyState
            icon={Gauge}
            title="No resource telemetry recorded yet"
            description="Usage appears here after an agent submits events through the CREATE gateway. Nothing is estimated or invented — an empty panel means no events were received."
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Link href="/settings" className="btn btn-primary">
                  Issue an agent key
                </Link>
                <Link href="/integrations" className="btn btn-secondary">
                  How ingestion works
                </Link>
              </div>
            }
          />
        </Panel>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Summary label="Recorded events" value={formatCompact(overall.totals.events)} icon={Activity} href="/audit?kind=resources" />
            <Summary label="Spend observed" value={formatCurrency(overall.totals.amount)} icon={CircleDollarSign} href="/resources/financial" />
            <Summary label="Tokens consumed" value={formatCompact(overall.totals.tokens)} icon={BrainCircuit} href="/resources/tokens" />
            <Summary label="Compute seconds" value={`${formatCompact(overall.totals.computeSeconds)}s`} icon={Cpu} href="/resources/compute" />
          </div>

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
            {RESOURCE_CATEGORIES.map((category) => {
              const config = CATEGORY_CONFIG[category];
              const totals = categoryTotals(category, rows);
              const Icon = CATEGORY_ICON[category];
              const value =
                category === "financial"
                  ? formatCurrency(totals.amount)
                  : category === "compute"
                    ? `${formatCompact(totals.computeSeconds)}s`
                    : category === "tokens"
                      ? formatCompact(totals.tokens)
                      : category === "tools"
                        ? formatCompact(totals.toolCalls)
                        : formatCompact(totals.dataAccesses);
              return (
                <Link
                  key={category}
                  href={`/resources/${category}`}
                  className="panel group flex flex-col p-4 transition hover:border-cyan-300/25 hover:bg-cyan-300/[0.02]"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.07] bg-white/[0.03]">
                      <Icon className="h-3.5 w-3.5 text-slate-400" />
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-700 transition group-hover:text-cyan-200" />
                  </div>
                  <p className="mt-3 text-[11px] text-slate-500">{config.label}</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-white">{value}</p>
                  <p className="mt-1 text-[10px] text-slate-600">
                    {totals.events} event{totals.events === 1 ? "" : "s"}
                    {totals.blocked > 0 ? ` · ${totals.blocked} blocked` : ""}
                  </p>
                </Link>
              );
            })}
          </div>

          <div className="grid gap-5 xl:grid-cols-[1.2fr_0.8fr]">
            <Panel className="overflow-hidden">
              <div className="p-5">
                <h2 className="text-sm font-semibold text-white">Top consumers</h2>
                <p className="mt-1 text-xs text-slate-500">Agents ranked by recorded consumption in this window.</p>
              </div>
              {topConsumers.length === 0 ? (
                <div className="px-5 pb-5">
                  <EmptyState
                    icon={Activity}
                    title="No agent-attributed events"
                    description="Telemetry arrived without an agent identity, so it cannot be charged against an authority."
                    compact
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="data">
                    <thead>
                      <tr>
                        <th className={thClass}>Agent</th>
                        <th className={thClass}>Events</th>
                        <th className={thClass}>Spend</th>
                        <th className={thClass}>Tokens</th>
                        <th className={thClass}>Compute</th>
                        <th className={thClass}>Tool calls</th>
                      </tr>
                    </thead>
                    <tbody>
                      {topConsumers.map((agent) => (
                        <tr key={agent.agentId}>
                          <td className={tdClass}>
                            <Link href={`/agents/${agent.agentId}`} className="flex items-center gap-2 hover:text-cyan-200">
                              <span className="text-[12px] text-slate-200">{agent.agentName}</span>
                              {agent.demo ? <DemoBadge /> : null}
                            </Link>
                          </td>
                          <td className={tdClass}>{agent.events}</td>
                          <td className={tdClass}>{formatCurrency(agent.amount)}</td>
                          <td className={tdClass}>{formatCompact(agent.tokens)}</td>
                          <td className={tdClass}>{formatCompact(agent.computeSeconds)}s</td>
                          <td className={tdClass}>{formatCompact(agent.toolCalls)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>

            <div className="space-y-5">
              <Panel className="p-5">
                <h2 className="text-sm font-semibold text-white">Source mix</h2>
                <p className="mt-1 text-xs text-slate-500">
                  How trustworthy each figure is. Observed is measured; estimated is derived; simulated is synthetic.
                </p>
                <div className="mt-4 space-y-3">
                  {(["observed", "estimated", "simulated"] as const).map((source) => {
                    const count = overall.bySource[source];
                    const pct = Math.round((count / totalSourceEvents) * 100);
                    return (
                      <div key={source}>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="flex items-center gap-1.5 text-slate-400">
                            <Badge tone={SOURCE_TONE[source]}>{source}</Badge>
                          </span>
                          <span className="tabular-nums text-slate-500">
                            {count} · {pct}%
                          </span>
                        </div>
                        <div className="mt-1.5">
                          <ProgressBar value={pct} tone={SOURCE_TONE[source]} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Panel>

              <Panel className="p-5">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <ShieldCheck className="h-4 w-4 text-cyan-200" />
                  Why attribution matters
                </h2>
                <p className="mt-2 text-[11.5px] leading-5 text-slate-500">
                  Resource usage is only meaningful when it is tied to an agent identity and the authority that permitted
                  it. Each event here can be traced to a decision, a budget and a principal.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link href="/authority" className="btn btn-secondary">
                    Authority
                  </Link>
                  <Link href="/audit" className="btn btn-ghost">
                    Audit trail
                  </Link>
                </div>
              </Panel>
            </div>
          </div>

          <Panel className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-white">Recent resource events</h2>
                <p className="mt-1 text-xs text-slate-500">Newest telemetry across every category.</p>
              </div>
              <Link href="/audit?kind=resources" className="text-[11px] font-medium text-cyan-200 hover:text-cyan-100">
                Full log
              </Link>
            </div>
            <ul className="mt-4 divide-y divide-white/[0.05]">
              {overall.events.slice(0, 8).map((event) => {
                const config = RESOURCE_CATEGORIES.find((category) => CATEGORY_CONFIG[category].eventType === event.event_type);
                const Icon = config ? CATEGORY_ICON[config] : Activity;
                return (
                  <li key={event.id} className="flex flex-wrap items-center gap-3 py-3">
                    <span className="flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.08] bg-white/[0.03]">
                      <Icon className="h-3.5 w-3.5 text-slate-400" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] text-slate-200">
                        {config ? CATEGORY_CONFIG[config].label : event.event_type}
                        {event.provider ? ` · ${event.provider}` : ""}
                        {event.model ? ` · ${event.model}` : ""}
                        {event.tool_name ? ` · ${event.tool_name}` : ""}
                        {event.data_resource ? ` · ${event.data_resource}` : ""}
                      </p>
                      <p className="truncate text-[10px] text-slate-600">
                        {event.agent_id ? agentNames.get(event.agent_id)?.name ?? "Unknown agent" : "No agent"}
                        {event.status === "blocked" ? ` · blocked${event.enforcement_code ? ` (${event.enforcement_code})` : ""}` : ""}
                      </p>
                    </div>
                    <Badge tone={SOURCE_TONE[event.source] ?? "muted"}>{event.source}</Badge>
                    {event.is_demo ? <DemoBadge /> : null}
                    <span className="text-[10px] text-slate-600">{formatRelative(event.created_at)}</span>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </>
      )}
    </div>
  );
}

function Summary({
  label,
  value,
  icon: Icon,
  href,
}: {
  label: string;
  value: string;
  icon: typeof Gauge;
  href: string;
}) {
  return (
    <Link href={href} className="panel flex items-center justify-between p-4 transition hover:border-white/[0.16]">
      <div>
        <p className="text-[11px] text-slate-500">{label}</p>
        <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-100">{value}</p>
      </div>
      <Icon className="h-4 w-4 text-slate-600" />
    </Link>
  );
}
