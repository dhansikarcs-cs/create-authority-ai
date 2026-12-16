// Deep live interdependence test.
// Creates an isolated agent in the simulated workspace, changes ONE signal at
// a time, and verifies both the gateway decision and the combined status.
// All test data is deleted in `finally`.
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import { agentContinuity, combineSignals } from "../lib/app/monitoring.ts";

const env = Object.fromEntries(
  fs.readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
);
const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
const service = env.SUPABASE_SERVICE_ROLE_KEY;
const app = "https://remit-rouge-nine.vercel.app";
const hash = (v) => createHash("sha256").update(v).digest("hex");
const baseHeaders = { apikey: service, Authorization: `Bearer ${service}`, "Content-Type": "application/json" };
const EXTERNAL_ID = "interdependence-agent";

async function rest(table, { method = "GET", query = "", body, prefer } = {}) {
  const res = await fetch(`${supabaseUrl}/rest/v1/${table}${query}`, {
    method,
    headers: { ...baseHeaders, ...(prefer ? { Prefer: prefer } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) throw new Error(`${table} ${method} ${res.status}: ${JSON.stringify(data)}`);
  return data;
}

const ws = (await rest("workspaces", { query: "?select=id,name&name=like.*Simulated*" }))[0];
console.log(`workspace=${ws.name}`);

// --- Isolated fixture -------------------------------------------------------
const existing = await rest("agents", {
  query: `?select=id&workspace_id=eq.${ws.id}&external_id=eq.${EXTERNAL_ID}`,
});
if (existing[0]) {
  await rest("agents", { method: "DELETE", prefer: "return=minimal", query: `?id=eq.${existing[0].id}` });
}
const agent = (await rest("agents", {
  method: "POST",
  prefer: "return=representation",
  body: {
    workspace_id: ws.id,
    external_id: EXTERNAL_ID,
    display_name: "Interdependence Test Agent",
    description: "Temporary live test fixture — deleted after the run.",
    status: "active",
  },
}))[0];

const policy = (await rest("authority_policies", {
  method: "POST",
  prefer: "return=representation",
  body: {
    workspace_id: ws.id,
    agent_id: agent.id,
    name: "Interdependence test authority",
    allowed_actions: ["read_invoice", "prepare_payment"],
    allowed_resources: ["invoices", "payments"],
    max_amount: 5000,
    budget_amount: 2000,
    expires_at: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
    current_version: 1,
  },
}))[0];

const secret = `remit_${randomBytes(24).toString("base64url")}`;
await rest("api_keys", {
  method: "POST",
  prefer: "return=representation",
  body: {
    workspace_id: ws.id,
    agent_id: agent.id,
    name: "interdependence-deep-test",
    key_prefix: secret.slice(0, 13),
    key_hash: hash(secret),
  },
});
console.log(`agent=${agent.external_id} policy=${policy.id.slice(0, 8)} budget=2000 ceiling=5000`);

async function setPreferences(preferences) {
  await rest("agents", {
    method: "PATCH",
    prefer: "return=minimal",
    query: `?id=eq.${agent.id}`,
    body: { preferences },
  });
}

async function closeAlerts() {
  await rest("alerts", {
    method: "PATCH",
    prefer: "return=minimal",
    query: `?workspace_id=eq.${ws.id}&agent_id=eq.${agent.id}&status=eq.open`,
    body: { status: "resolved", resolved_at: new Date().toISOString() },
  });
}

async function clearUsage() {
  await rest("usage_events", {
    method: "DELETE",
    prefer: "return=minimal",
    query: `?workspace_id=eq.${ws.id}&agent_id=eq.${agent.id}`,
  });
}

async function status() {
  const [policies, openAlerts, criticalAlerts, denials, decisions, usage] = await Promise.all([
    rest("authority_policies", {
      query: `?select=id,expires_at,revoked_at,budget_amount&workspace_id=eq.${ws.id}&agent_id=eq.${agent.id}&revoked_at=is.null`,
    }),
    rest("alerts", { query: `?select=id&workspace_id=eq.${ws.id}&agent_id=eq.${agent.id}&status=eq.open` }),
    rest("alerts", {
      query: `?select=id&workspace_id=eq.${ws.id}&agent_id=eq.${agent.id}&status=eq.open&severity=in.(critical,high)`,
    }),
    rest("authority_decisions", {
      query: `?select=id&workspace_id=eq.${ws.id}&agent_id=eq.${agent.id}&allowed=eq.false`,
    }),
    rest("authority_decisions", { query: `?select=id&workspace_id=eq.${ws.id}&agent_id=eq.${agent.id}` }),
    rest("usage_events", {
      query: `?select=amount&workspace_id=eq.${ws.id}&agent_id=eq.${agent.id}&status=eq.allowed`,
    }),
  ]);
  const p = policies[0] ?? null;
  const authorityOk = Boolean(p && !p.revoked_at && new Date(p.expires_at) > new Date());
  const budget = Number(p?.budget_amount ?? 0);
  const spent = usage.reduce((sum, u) => sum + Number(u.amount ?? 0), 0);
  const pressure = budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : 0;

  const combined = combineSignals([
    { label: "Authority", ok: authorityOk, tone: authorityOk ? "success" : "danger", detail: "", href: "/authority" },
    { label: "Policy / ethics", ok: denials.length === 0, tone: denials.length ? "warning" : "success", detail: "", href: "/policies" },
    { label: "Budget", ok: pressure < 85, tone: pressure >= 85 ? "danger" : "success", detail: "", href: "/budgets" },
    { label: "Feed", ok: true, tone: decisions.length ? "success" : "muted", detail: "", href: "/activity" },
    { label: "Alerts", ok: openAlerts.length === 0, tone: criticalAlerts.length ? "danger" : openAlerts.length ? "warning" : "success", detail: "", href: "/alerts" },
  ]);
  const continuity = agentContinuity({
    status: "active",
    authorityState: authorityOk ? "valid" : "expired",
    openAlerts: openAlerts.length,
    criticalAlerts: criticalAlerts.length,
    budgetPressurePct: pressure,
    recentDenied: denials.length,
  });
  return {
    label: combined.label,
    headline: combined.headline,
    continuity: continuity.label,
    openAlerts: openAlerts.length,
    denials: denials.length,
    pressure,
  };
}

async function send(label, body, expected, extra = {}) {
  const res = await fetch(`${app}/api/v1/events`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, request_id: `${body.request_id ?? "deep"}-${Date.now()}` }),
  });
  const j = await res.json();
  const pass = res.status === expected.status && (!expected.code || j.code === expected.code) &&
    Object.entries(extra).every(([k, v]) => j[k] === v);
  // Supabase REST can lag a write by a moment; give the evidence a short settle.
  await new Promise((resolve) => setTimeout(resolve, 3000));
  const s = await status();
  console.log(`\n${label}`);
  console.log(`  http=${res.status} code=${j.code} mode=${j.response_mode} risk=${j.risk} pref=${j.preference_applied}`);
  console.log(`  notes=${JSON.stringify(j.preference_notes ?? [])}`);
  console.log(`  combined=${s.label} (${s.headline}) | continuity=${s.continuity}`);
  console.log(`  alerts=${s.openAlerts} denials=${s.denials} budget=${s.pressure}%`);
  console.log(`  ${pass ? "PASS" : "FAIL"} expected ${expected.status} ${expected.code ?? ""}`);
  return { pass, status: s };
}

function assertion(label, condition) {
  console.log(`  ${condition ? "PASS" : "FAIL"} ASSERT ${label}`);
  return condition;
}

const results = [];
try {
  await setPreferences({});
  const r1 = await send("1. Baseline — simple in-scope, no preferences", {
    event_type: "data_access", action: "read_invoice", resource: "invoices",
    data_resource: "invoice-a", data_operation: "read",
  }, { status: 200, code: "AUTHORIZED" }, { preference_applied: false, response_mode: "allow" });
  results.push(r1.pass && assertion("baseline combined status is healthy", r1.status.label === "healthy"));

  await setPreferences({ notifyOnSimple: true });
  const r2 = await send("2. Preference tightens — notify on simple action", {
    event_type: "data_access", action: "read_invoice", resource: "invoices",
    data_resource: "invoice-b", data_operation: "read",
  }, { status: 200, code: "AUTHORIZED" }, { preference_applied: true, response_mode: "alert_only" });
  results.push(r2.pass && assertion("new alert flips combined status to attention", r2.status.label === "attention"));
  await closeAlerts();
  const afterClose = await status();
  results.push(assertion("resolving the alert returns combined status to healthy", afterClose.label === "healthy"));

  await setPreferences({});
  const r3a = await send("3a. Budget signal — 45% of budget consumed", {
    event_type: "data_access", action: "read_invoice", resource: "invoices", amount: 900,
    data_resource: "invoice-c", data_operation: "read",
  }, { status: 200, code: "AUTHORIZED" });
  results.push(r3a.pass && assertion("45% budget is still healthy", r3a.status.label === "healthy" && r3a.status.pressure === 45));
  const r3b = await send("3b. Budget signal — 90% of budget consumed", {
    event_type: "data_access", action: "read_invoice", resource: "invoices", amount: 900,
    data_resource: "invoice-d", data_operation: "read",
  }, { status: 200, code: "AUTHORIZED" });
  results.push(r3b.pass && assertion("90% budget flips combined status to blocked", r3b.status.label === "blocked" && r3b.status.pressure === 90));

  await clearUsage();
  await closeAlerts();
  // Raise the cumulative budget for the ceiling scenarios so the policy
  // ceiling — not the budget — is the gate being tested.
  await rest("authority_policies", {
    method: "PATCH",
    prefer: "return=minimal",
    query: `?id=eq.${policy.id}`,
    body: { budget_amount: 100000 },
  });
  await new Promise((resolve) => setTimeout(resolve, 3000));
  const afterReset = await status();
  results.push(assertion("clearing budget pressure returns combined status to healthy", afterReset.label === "healthy"));

  await setPreferences({ requireApprovalForComplex: true, maxAutoAmount: 999999 });
  const r4 = await send("4. Preference tightens — require approval for complex action", {
    event_type: "tool_call", action: "prepare_payment", resource: "payments", amount: 1000,
    tool_name: "erp.prepare",
  }, { status: 403, code: "APPROVAL_REQUIRED" }, { preference_applied: true });
  results.push(r4.pass && assertion("approval requirement flips combined status to attention", r4.status.label === "attention"));

  await closeAlerts();
  await setPreferences({ maxAutoAmount: 100 });
  const r5 = await send("5. Preference ceiling below policy ceiling requires approval", {
    event_type: "tool_call", action: "prepare_payment", resource: "payments", amount: 1000,
    tool_name: "erp.prepare",
  }, { status: 403, code: "APPROVAL_REQUIRED" }, { preference_applied: true });
  results.push(r5.pass);

  await setPreferences({ maxAutoAmount: 999999 });
  const r6 = await send("6. Preference cannot loosen the policy ceiling", {
    event_type: "tool_call", action: "prepare_payment", resource: "payments", amount: 4500,
    tool_name: "erp.prepare",
  }, { status: 403, code: "APPROVAL_REQUIRED" }, { preference_applied: false });
  results.push(r6.pass);

  const r7 = await send("7. Preference cannot grant out-of-scope authority", {
    event_type: "data_access", action: "update_vendor", resource: "invoices",
    data_resource: "vendor-1", data_operation: "write",
  }, { status: 403, code: "ACTION_OUT_OF_SCOPE" }, { preference_applied: false });
  results.push(r7.pass);

  await closeAlerts();
  await setPreferences({ maxAutoAmount: 999999, requireApprovalForComplex: false });
  await rest("authority_policies", {
    method: "PATCH", prefer: "return=minimal", query: `?id=eq.${policy.id}`,
    body: { revoked_at: new Date().toISOString() },
  });
  const r8 = await send("8. Hard gate dominates — revoked authority with loosest preferences", {
    event_type: "data_access", action: "read_invoice", resource: "invoices",
    data_resource: "invoice-e", data_operation: "read",
  }, { status: 403, code: "NO_ACTIVE_AUTHORITY" }, { preference_applied: false });
  results.push(r8.pass && assertion("revoked authority blocks and dominates combined status", r8.status.label === "blocked" && r8.status.continuity === "Authority expired"));

  const passed = results.filter(Boolean).length;
  console.log(`\nRESULT: ${passed}/${results.length} checks passed`);
  console.log(passed === results.length ? "PASS - deep interdependence holds on deployment" : "FAIL - see above");
} finally {
  await rest("agents", { method: "DELETE", prefer: "return=minimal", query: `?id=eq.${agent.id}` });
  console.log("fixture deleted");
}
