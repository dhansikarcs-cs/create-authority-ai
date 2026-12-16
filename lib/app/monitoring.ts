import type { Tone } from "@/components/ui";

export type MonitorSignal = {
  label: string;
  ok: boolean;
  tone: Tone;
  detail: string;
  href: string;
};

export type CombinedStatus = {
  label: "healthy" | "attention" | "blocked" | "no-data";
  tone: Tone;
  headline: string;
};

export function combineSignals(signals: MonitorSignal[]): CombinedStatus {
  const bad = signals.filter((s) => !s.ok);
  if (signals.length === 0) return { label: "no-data", tone: "muted", headline: "No monitoring signals yet" };
  const noun = `check${bad.length === 1 ? "" : "s"}`;
  const verb = bad.length === 1 ? "needs" : "need";
  if (bad.some((s) => s.tone === "danger")) {
    return { label: "blocked", tone: "danger", headline: `${bad.length} ${noun} ${verb} action` };
  }
  if (bad.length > 0) {
    return { label: "attention", tone: "warning", headline: `${bad.length} ${noun} ${verb} attention` };
  }
  return { label: "healthy", tone: "success", headline: "All checks within bounds" };
}

export function agentContinuity(args: {
  status: string;
  authorityState: "valid" | "expired" | "none" | "delegated" | "unresolved";
  openAlerts: number;
  criticalAlerts: number;
  budgetPressurePct: number; // 0-100, 0 means no budget
  recentDenied: number;
}): { label: string; tone: Tone; detail: string } {
  if (args.status === "revoked") return { label: "Revoked", tone: "danger", detail: "Agent is revoked; actions must be denied." };
  if (args.criticalAlerts > 0) return { label: "Critical alert", tone: "danger", detail: `${args.criticalAlerts} critical alert${args.criticalAlerts === 1 ? "" : "s"} open.` };
  if (args.authorityState === "expired") return { label: "Authority expired", tone: "danger", detail: "Authority expired; actions fail closed until renewed." };
  if (args.authorityState === "none") return { label: "No authority", tone: "warning", detail: "No live authority grant; agent cannot be authorized." };
  if (args.authorityState === "unresolved") return { label: "Authority unresolved", tone: "danger", detail: "Authority could not be resolved safely." };
  if (args.budgetPressurePct >= 100) return { label: "Budget exhausted", tone: "danger", detail: "A budget limit is exhausted." };
  if (args.openAlerts > 0 || args.recentDenied > 0) return { label: "Needs review", tone: "warning", detail: `${args.openAlerts} open alert${args.openAlerts === 1 ? "" : "s"}, ${args.recentDenied} recent denial${args.recentDenied === 1 ? "" : "s"}.` };
  if (args.budgetPressurePct >= 85) return { label: "Near limit", tone: "warning", detail: "Budget pressure is above 85%." };
  if (args.status === "paused") return { label: "Paused", tone: "warning", detail: "Agent is paused; actions denied until reactivated." };
  return { label: "Within bounds", tone: "success", detail: "Authority valid, no open alerts, budgets within limits." };
}
