import Link from "next/link";
import { AlertTriangle, ArrowUpRight, BellRing, Check, RotateCcw } from "lucide-react";
import { Badge, cx, type Tone } from "@/components/ui";
import { formatRelative } from "@/lib/app/format";
import { setAlertStatus, resolveApprovalRequest } from "@/app/(app)/alerts/actions";

export interface AlertItem {
  id: string;
  severity: string;
  category: string;
  title: string;
  description: string;
  status: string;
  created_at: string;
  agent_id: string | null;
  agentName: string | null;
  actionName?: string | null;
  resource?: string | null;
  responseMode?: string | null;
  code?: string | null;
}

export const SEVERITY_TONE: Record<string, Tone> = {
  critical: "danger",
  high: "warning",
  medium: "info",
  low: "neutral",
  info: "muted",
};

const CATEGORY_LABEL: Record<string, string> = {
  authority: "Authority",
  resource: "Resource",
  security: "Security",
  evidence: "Evidence",
};

export function AlertRow({
  alert,
  isAdmin,
  focused = false,
}: {
  alert: AlertItem;
  isAdmin: boolean;
  focused?: boolean;
}) {
  return (
    <article
      id={`alert-${alert.id}`}
      className={cx(
        "rounded-xl border p-4 transition",
        focused
          ? "border-cyan-300/35 bg-cyan-300/[0.04]"
          : "border-white/[0.07] bg-white/[0.015] hover:border-white/[0.13]",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={SEVERITY_TONE[alert.severity] ?? "neutral"}>{alert.severity}</Badge>
        <Badge tone="neutral">{CATEGORY_LABEL[alert.category] ?? alert.category}</Badge>
        <Badge tone={alert.status === "open" ? "warning" : alert.status === "acknowledged" ? "info" : "success"}>
          {alert.status}
        </Badge>
        <span className="ml-auto text-[10px] text-slate-600">{formatRelative(alert.created_at)}</span>
      </div>

      <h3 className="mt-2.5 text-[13px] font-medium text-slate-100">{alert.title}</h3>
      <p className="mt-1 text-[11.5px] leading-5 text-slate-500">{alert.description}</p>

      <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-white/[0.06] pt-3">
        {alert.agent_id ? (
          <Link
            href={`/agents/${alert.agent_id}`}
            className="inline-flex items-center gap-1 text-[11px] text-cyan-200 hover:text-cyan-100"
          >
            {alert.agentName ?? "Affected agent"}
            <ArrowUpRight className="h-3 w-3" />
          </Link>
        ) : (
          <span className="text-[11px] text-slate-600">Workspace-level signal</span>
        )}

        {alert.agent_id ? (
          <Link
            href={`/verify?agent=${alert.agent_id}`}
            className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-300"
          >
            <BellRing className="h-3 w-3" />
            Verify next action
          </Link>
        ) : null}

        {isAdmin ? (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {(alert.code === "APPROVAL_REQUIRED" || alert.responseMode === "approval_required_block") && alert.status === "open" && alert.agent_id && alert.actionName && alert.resource ? (
              <>
                <form action={resolveApprovalRequest}>
                  <input type="hidden" name="alertId" value={alert.id} />
                  <input type="hidden" name="approvalAction" value="approved" />
                  <input type="hidden" name="agentId" value={alert.agent_id ?? ""} />
                  <input type="hidden" name="actionName" value={alert.actionName ?? ""} />
                  <input type="hidden" name="resource" value={alert.resource ?? ""} />
                  <button type="submit" className="btn btn-primary !px-2.5 !py-1 !text-[10.5px]">
                    <Check className="h-3 w-3" />
                    Approve (allow next)
                  </button>
                </form>
                <form action={resolveApprovalRequest}>
                  <input type="hidden" name="alertId" value={alert.id} />
                  <input type="hidden" name="approvalAction" value="denied" />
                  <input type="hidden" name="agentId" value={alert.agent_id ?? ""} />
                  <input type="hidden" name="actionName" value={alert.actionName ?? ""} />
                  <input type="hidden" name="resource" value={alert.resource ?? ""} />
                  <button type="submit" className="btn btn-danger !px-2.5 !py-1 !text-[10.5px]">
                    Deny
                  </button>
                </form>
              </>
            ) : null}
            {alert.status === "open" ? (
              <form action={setAlertStatus}>
                <input type="hidden" name="alertId" value={alert.id} />
                <input type="hidden" name="status" value="acknowledged" />
                <button type="submit" className="btn btn-secondary !px-2.5 !py-1 !text-[10.5px]">
                  <Check className="h-3 w-3" />
                  Acknowledge
                </button>
              </form>
            ) : null}
            {alert.status !== "resolved" ? (
              <form action={setAlertStatus}>
                <input type="hidden" name="alertId" value={alert.id} />
                <input type="hidden" name="status" value="resolved" />
                <button type="submit" className="btn btn-secondary !px-2.5 !py-1 !text-[10.5px]">
                  <AlertTriangle className="h-3 w-3" />
                  Resolve
                </button>
              </form>
            ) : (
              <form action={setAlertStatus}>
                <input type="hidden" name="alertId" value={alert.id} />
                <input type="hidden" name="status" value="open" />
                <button type="submit" className="btn btn-ghost !px-2.5 !py-1 !text-[10.5px]">
                  <RotateCcw className="h-3 w-3" />
                  Reopen
                </button>
              </form>
            )}
          </div>
        ) : (
          <span className="ml-auto text-[10px] text-slate-600">Read-only</span>
        )}
      </div>
    </article>
  );
}
