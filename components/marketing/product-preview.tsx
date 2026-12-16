import {
  Activity,
  Bell,
  Bot,
  BrainCircuit,
  CircleDollarSign,
  Cpu,
  FileCheck2,
  Gauge,
  GitBranch,
  LayoutDashboard,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { ProgressBar } from "@/components/ui";

const NAV = [
  { label: "Overview", icon: LayoutDashboard, active: true },
  { label: "Agents", icon: Bot },
  { label: "Authority", icon: ShieldCheck },
  { label: "Delegation", icon: GitBranch },
  { label: "Resources", icon: Gauge },
  { label: "Alerts", icon: Bell },
  { label: "Audit", icon: FileCheck2 },
];

const AGENTS = [
  { name: "Invoice operations", state: "Within authority", pct: 96, tone: "success" as const },
  { name: "Payment approval", state: "Budget 82% used", pct: 82, tone: "warning" as const },
  { name: "Vendor research", state: "Within authority", pct: 71, tone: "success" as const },
];

const ALERTS = [
  {
    severity: "High",
    tone: "warning" as const,
    title: "Delegated payment authority nearing its spend budget",
    meta: "Payment approval agent · resource",
  },
  {
    severity: "Medium",
    tone: "info" as const,
    title: "Blocked attempt to change a vendor record",
    meta: "Vendor research agent · authority",
  },
];

/** A faithful, clearly labelled rendering of the real workspace overview. */
export function WorkspacePreview() {
  return (
    <div className="panel overflow-hidden shadow-[0_30px_120px_rgba(0,0,0,0.45)]">
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-md border border-cyan-300/20 bg-cyan-300/[0.08]">
            <ShieldCheck className="h-3 w-3 text-cyan-200" />
          </span>
          <span className="truncate text-[11.5px] font-medium text-slate-200">Northwind AI operations</span>
          <span className="hidden rounded border border-white/[0.08] px-1.5 py-0.5 text-[9px] text-slate-500 sm:inline">
            Owner
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="rounded-full border border-amber-300/25 bg-amber-300/[0.07] px-2 py-0.5 text-[9px] text-amber-200">
            Sample data
          </span>
          <span className="hidden rounded-full border border-emerald-400/20 bg-emerald-400/[0.06] px-2 py-0.5 text-[9px] text-emerald-200 sm:inline">
            Beta
          </span>
        </div>
      </div>

      <div className="grid grid-cols-[104px_1fr] sm:grid-cols-[136px_1fr]">
        <aside className="border-r border-white/[0.06] bg-[#090c12] p-2">
          <p className="px-2 pb-1.5 text-[8px] font-semibold uppercase tracking-[0.16em] text-slate-600">Workspace</p>
          <ul className="space-y-0.5">
            {NAV.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.label}>
                  <span
                    className={
                      item.active
                        ? "flex items-center gap-2 rounded-md border border-cyan-300/15 bg-cyan-300/[0.07] px-2 py-1.5 text-[10px] text-cyan-100"
                        : "flex items-center gap-2 rounded-md px-2 py-1.5 text-[10px] text-slate-500"
                    }
                  >
                    <Icon className="h-3 w-3 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </aside>

        <div className="min-w-0 space-y-3 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[9px] uppercase tracking-[0.16em] text-cyan-200">Command centre</p>
              <p className="mt-0.5 text-[13px] font-semibold text-white">Operating normally</p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/[0.06] px-2 py-0.5 text-[9px] text-emerald-200">
              <span className="h-1 w-1 rounded-full bg-emerald-400" />
              No critical alerts
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: "Active agents", value: "24" },
              { label: "Within authority", value: "21" },
              { label: "Needs attention", value: "2" },
              { label: "Critical alerts", value: "0" },
            ].map((stat) => (
              <div key={stat.label} className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-2.5 py-2">
                <p className="truncate text-[8.5px] text-slate-500">{stat.label}</p>
                <p className="mt-1 text-lg font-semibold leading-none text-white">{stat.value}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-2 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="rounded-lg border border-white/[0.07] bg-white/[0.015] p-2.5">
              <p className="text-[9px] font-medium text-slate-300">Agent environment</p>
              <ul className="mt-2 space-y-2">
                {AGENTS.map((agent) => (
                  <li key={agent.name}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[9px] text-slate-400">{agent.name}</span>
                      <span className="shrink-0 text-[8.5px] text-slate-600">{agent.state}</span>
                    </div>
                    <div className="mt-1">
                      <ProgressBar value={agent.pct} tone={agent.tone} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg border border-white/[0.07] bg-white/[0.015] p-2.5">
              <p className="text-[9px] font-medium text-slate-300">What needs attention</p>
              <ul className="mt-2 space-y-2">
                {ALERTS.map((alert) => (
                  <li key={alert.title} className="rounded-md border border-white/[0.05] bg-black/20 px-2 py-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={
                          alert.tone === "warning"
                            ? "rounded border border-amber-400/25 bg-amber-400/[0.08] px-1 py-px text-[8px] text-amber-200"
                            : "rounded border border-sky-400/25 bg-sky-400/[0.08] px-1 py-px text-[8px] text-sky-200"
                        }
                      >
                        {alert.severity}
                      </span>
                      <span className="text-[8px] text-slate-600">2h ago</span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[8.5px] leading-3.5 text-slate-400">{alert.title}</p>
                    <p className="mt-0.5 truncate text-[8px] text-slate-600">{alert.meta}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {[
              { icon: BrainCircuit, label: "Tokens", used: "8.4M", limit: "12M", pct: 70, tone: "info" as const },
              { icon: Cpu, label: "Compute", used: "1,240s", limit: "36k", pct: 41, tone: "success" as const },
              { icon: CircleDollarSign, label: "Spend", used: "$18.2k", limit: "$25k", pct: 73, tone: "warning" as const },
            ].map((meter) => {
              const Icon = meter.icon;
              return (
                <div key={meter.label} className="rounded-lg border border-white/[0.07] bg-white/[0.015] px-2 py-1.5">
                  <div className="flex items-center gap-1.5 text-[8.5px] text-slate-500">
                    <Icon className="h-2.5 w-2.5" />
                    {meter.label}
                  </div>
                  <p className="mt-1 text-[10px] font-medium tabular-nums text-slate-300">
                    {meter.used} <span className="text-slate-600">/ {meter.limit}</span>
                  </p>
                  <div className="mt-1">
                    <ProgressBar value={meter.pct} tone={meter.tone} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.05] bg-black/20 px-2.5 py-1.5">
            <span className="flex items-center gap-1.5 text-[8.5px] text-slate-500">
              <Activity className="h-2.5 w-2.5" /> Recent: authorized prepare_payment · invoice ops
            </span>
            <span className="hidden items-center gap-1 text-[8px] text-emerald-200 sm:flex">
              <Wrench className="h-2.5 w-2.5" /> Gateway
            </span>
          </div>
        </div>
      </div>

      <div className="border-t border-white/[0.06] px-4 py-2 text-[9.5px] text-slate-600">
        Illustrative interface preview. The live workspace renders only records stored in your own database; demo rows are
        labelled.
      </div>
    </div>
  );
}

const MODULES = [
  {
    icon: ShieldCheck,
    label: "Authority policy",
    title: "Invoice operations authority",
    lines: [
      ["Allowed actions", "read_invoice, prepare_payment, lookup_vendor"],
      ["Per-action ceiling", "$5,000"],
      ["Cumulative spend budget", "$20,000"],
      ["Expires", "60 days"],
    ],
    badge: "v2 · Live",
    tone: "success" as const,
  },
  {
    icon: BrainCircuit,
    label: "Resource intelligence",
    title: "Token and model usage",
    lines: [
      ["gpt-4.1", "41.8M tokens"],
      ["claude-sonnet-4", "26.2M tokens"],
      ["Observed vs simulated", "labelled per event"],
      ["Budget state", "within limit"],
    ],
    badge: "18.5% used",
    tone: "info" as const,
  },
  {
    icon: FileCheck2,
    label: "Evidence integrity",
    title: "Decision evidence",
    lines: [
      ["Decision", "DENIED · AMOUNT_EXCEEDED"],
      ["Policy", "payment approval · v1"],
      ["Agent", "payment-approval"],
      ["Recorded", "gateway · 10:42"],
    ],
    badge: "Immutable row",
    tone: "accent" as const,
  },
];

/** Three real module surfaces, rendered as static previews. */
export function ModuleShowcase() {
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {MODULES.map((module) => {
        const Icon = module.icon;
        return (
          <div key={module.label} className="panel overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3">
              <span className="flex items-center gap-2 text-[10px] uppercase tracking-[0.14em] text-slate-500">
                <Icon className="h-3 w-3 text-slate-500" />
                {module.label}
              </span>
              <span
                className={
                  module.tone === "success"
                    ? "rounded-full border border-emerald-400/25 bg-emerald-400/[0.07] px-2 py-0.5 text-[9px] text-emerald-200"
                    : module.tone === "info"
                      ? "rounded-full border border-sky-400/25 bg-sky-400/[0.07] px-2 py-0.5 text-[9px] text-sky-200"
                      : "rounded-full border border-cyan-300/25 bg-cyan-300/[0.07] px-2 py-0.5 text-[9px] text-cyan-200"
                }
              >
                {module.badge}
              </span>
            </div>
            <div className="p-4">
              <p className="text-[12.5px] font-medium text-slate-100">{module.title}</p>
              <dl className="mt-3 space-y-2">
                {module.lines.map(([label, value]) => (
                  <div key={label} className="flex items-start justify-between gap-3 text-[10.5px]">
                    <dt className="text-slate-600">{label}</dt>
                    <dd className="max-w-[62%] text-right text-slate-400">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        );
      })}
    </div>
  );
}
