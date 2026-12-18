import test from "node:test";
import assert from "node:assert/strict";
import { combineSignals, agentContinuity, classifyAgentActivity, type MonitorSignal } from "./monitoring.ts";

const ok = (label: string): MonitorSignal => ({ label, ok: true, tone: "success", detail: "", href: "/" });
const warn = (label: string): MonitorSignal => ({ label, ok: false, tone: "warning", detail: "", href: "/" });
const danger = (label: string): MonitorSignal => ({ label, ok: false, tone: "danger", detail: "", href: "/" });

test("no signals means no data, not healthy", () => {
  assert.equal(combineSignals([]).label, "no-data");
});

test("all healthy signals combine to healthy", () => {
  const status = combineSignals([ok("authority"), ok("policy"), ok("budget"), ok("feed")]);
  assert.equal(status.label, "healthy");
  assert.equal(status.tone, "success");
});

test("one warning signal flips the whole status to attention", () => {
  const status = combineSignals([ok("authority"), ok("policy"), warn("budget"), ok("feed")]);
  assert.equal(status.label, "attention");
  assert.match(status.headline, /1 check needs attention/);
});

test("one danger signal dominates every healthy signal", () => {
  const status = combineSignals([
    ok("authority"), ok("policy"), ok("budget"), ok("feed"), ok("alerts"), danger("revoked"),
  ]);
  assert.equal(status.label, "blocked");
  assert.equal(status.tone, "danger");
});

test("signal order does not change the combined result", () => {
  const a = combineSignals([ok("a"), danger("z"), warn("m")]);
  const b = combineSignals([warn("m"), ok("a"), danger("z")]);
  assert.deepEqual(a, b);
});

test("multiple failures count together", () => {
  const status = combineSignals([warn("a"), warn("b"), danger("c")]);
  assert.equal(status.label, "blocked");
  assert.match(status.headline, /3 checks need action/);
});

test("agent continuity: revoked dominates healthy budgets and alerts", () => {
  const result = agentContinuity({
    status: "revoked",
    authorityState: "valid",
    openAlerts: 0,
    criticalAlerts: 0,
    budgetPressurePct: 0,
    recentDenied: 0,
  });
  assert.equal(result.label, "Revoked");
  assert.equal(result.tone, "danger");
});

test("agent continuity: critical alert dominates valid authority", () => {
  const result = agentContinuity({
    status: "active",
    authorityState: "valid",
    openAlerts: 1,
    criticalAlerts: 1,
    budgetPressurePct: 0,
    recentDenied: 0,
  });
  assert.equal(result.label, "Critical alert");
  assert.equal(result.tone, "danger");
});

test("agent continuity: expired authority fails closed even with no alerts", () => {
  const result = agentContinuity({
    status: "active",
    authorityState: "expired",
    openAlerts: 0,
    criticalAlerts: 0,
    budgetPressurePct: 0,
    recentDenied: 0,
  });
  assert.equal(result.label, "Authority expired");
  assert.equal(result.tone, "danger");
});

test("agent continuity: budget exhaustion is a danger signal", () => {
  const result = agentContinuity({
    status: "active",
    authorityState: "valid",
    openAlerts: 0,
    criticalAlerts: 0,
    budgetPressurePct: 100,
    recentDenied: 0,
  });
  assert.equal(result.label, "Budget exhausted");
  assert.equal(result.tone, "danger");
});

test("agent continuity: an open alert alone means needs review", () => {
  const result = agentContinuity({
    status: "active",
    authorityState: "valid",
    openAlerts: 1,
    criticalAlerts: 0,
    budgetPressurePct: 0,
    recentDenied: 0,
  });
  assert.equal(result.label, "Needs review");
  assert.equal(result.tone, "warning");
});

test("agent continuity: all clean means within bounds", () => {
  const result = agentContinuity({
    status: "active",
    authorityState: "valid",
    openAlerts: 0,
    criticalAlerts: 0,
    budgetPressurePct: 20,
    recentDenied: 0,
  });
  assert.equal(result.label, "Within bounds");
  assert.equal(result.tone, "success");
});

test("liveness: recent real telemetry is reporting", () => {
  const now = new Date("2026-12-18T12:00:00Z");
  const activity = classifyAgentActivity("2026-12-18T11:55:00Z", now);
  assert.equal(activity.state, "live");
  assert.equal(activity.label, "Reporting");
  assert.equal(activity.ageMinutes, 5);
});

test("liveness: quiet and silent agents are warnings, not clean", () => {
  const now = new Date("2026-12-18T12:00:00Z");
  assert.equal(classifyAgentActivity("2026-12-18T11:30:00Z", now).state, "quiet");
  assert.equal(classifyAgentActivity("2026-12-18T09:00:00Z", now).state, "silent");
  assert.equal(classifyAgentActivity(null, now).state, "unobserved");
});

test("agent continuity includes telemetry freshness after every hard signal", () => {
  const base = {
    status: "active",
    authorityState: "valid" as const,
    openAlerts: 0,
    criticalAlerts: 0,
    budgetPressurePct: 10,
    recentDenied: 0,
  };
  const now = new Date("2026-12-18T12:00:00Z");
  assert.equal(agentContinuity({ ...base, lastSeenAt: "2026-12-18T11:59:00Z", now }).label, "Within bounds");
  assert.equal(agentContinuity({ ...base, lastSeenAt: "2026-12-18T11:00:00Z", now }).label, "Quiet");
  assert.equal(agentContinuity({ ...base, lastSeenAt: null, now }).label, "No telemetry");
});

test("agent continuity hard signals still dominate a silent agent", () => {
  const result = agentContinuity({
    status: "active",
    authorityState: "expired",
    openAlerts: 0,
    criticalAlerts: 0,
    budgetPressurePct: 0,
    recentDenied: 0,
    lastSeenAt: "2026-12-17T12:00:00Z",
    now: new Date("2026-12-18T12:00:00Z"),
  });
  assert.equal(result.label, "Authority expired");
  assert.equal(result.tone, "danger");
});
