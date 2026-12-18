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

/** Freshness thresholds for real gateway telemetry, in minutes. */
export const LIVE_WINDOW_MINUTES = 15;
export const QUIET_WINDOW_MINUTES = 60;

export type ActivityState = "live" | "quiet" | "silent" | "unobserved";

/**
 * Liveness derived only from stored telemetry timestamps. A missing or stale
 * timestamp is reported as such — never as proof that an agent stopped working.
 */
export function classifyAgentActivity(
  lastSeenAt: string | null | undefined,
  now: Date = new Date(),
): { state: ActivityState; label: string; tone: Tone; detail: string; ageMinutes: number | null } {
  if (!lastSeenAt) {
    return {
      state: "unobserved",
      label: "No telemetry",
      tone: "muted",
      detail: "No gateway signals recorded for this agent.",
      ageMinutes: null,
    };
  }
  const seen = Date.parse(lastSeenAt);
  if (!Number.isFinite(seen)) {
    return {
      state: "unobserved",
      label: "Invalid timestamp",
      tone: "muted",
      detail: "The last-event timestamp could not be verified.",
      ageMinutes: null,
    };
  }
  const ageMinutes = Math.max(0, Math.round((now.getTime() - seen) / 60000));
  if (ageMinutes <= LIVE_WINDOW_MINUTES) {
    return {
      state: "live",
      label: "Reporting",
      tone: "success",
      detail: ageMinutes === 0 ? "Last signal just now." : `Last signal ${ageMinutes}m ago.`,
      ageMinutes,
    };
  }
  if (ageMinutes <= QUIET_WINDOW_MINUTES) {
    return {
      state: "quiet",
      label: "Quiet",
      tone: "warning",
      detail: `No gateway signal for ${ageMinutes}m (expected within ${LIVE_WINDOW_MINUTES}m).`,
      ageMinutes,
    };
  }
  return {
    state: "silent",
    label: "Silent",
    tone: "warning",
    detail: `No gateway signal for ${ageMinutes}m. Check the agent's guard integration or heartbeat.`,
    ageMinutes,
  };
}

export function agentContinuity(args: {
  status: string;
  authorityState: "valid" | "expired" | "none" | "delegated" | "unresolved";
  openAlerts: number;
  criticalAlerts: number;
  budgetPressurePct: number; // 0-100, 0 means no budget
  recentDenied: number;
  /** Latest real telemetry timestamp, when available. */
  lastSeenAt?: string | null;
  now?: Date;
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
  if (args.lastSeenAt !== undefined) {
    const activity = classifyAgentActivity(args.lastSeenAt, args.now);
    if (activity.state !== "live") {
      return { label: activity.label, tone: "warning", detail: activity.detail };
    }
  }
  return { label: "Within bounds", tone: "success", detail: "Authority valid, no open alerts, budgets within limits, telemetry current." };
}
