import test from "node:test";
import assert from "node:assert/strict";
import { verifyAuthority } from "./engine.ts";
import type { VerificationContext } from "./engine.ts";
import type { ActionRequest, AuthorityPolicy } from "./types";

const NOW = new Date("2026-12-06T12:00:00.000Z");
const FUTURE = new Date(NOW.getTime() + 24 * 60 * 60 * 1000).toISOString();
const PAST = new Date(NOW.getTime() - 24 * 60 * 60 * 1000).toISOString();

function makePolicy(overrides: Partial<AuthorityPolicy> = {}): AuthorityPolicy {
  return {
    id: "policy-1",
    name: "Invoice policy",
    principal: "manager@example.test",
    agentId: "agent-1",
    allowedActions: ["read_invoice", "prepare_payment", "issue_refund"],
    allowedResources: ["invoices", "payments"],
    maxAmount: 50000,
    expiresAt: FUTURE,
    revokedAt: null,
    version: 4,
    ...overrides,
  };
}

function makeRequest(overrides: Partial<ActionRequest> = {}): ActionRequest {
  return { agentId: "agent-1", action: "prepare_payment", resource: "payments", amount: 25000, ...overrides };
}

function run(
  request: ActionRequest = makeRequest(),
  policy: AuthorityPolicy = makePolicy(),
  context: Partial<VerificationContext> = {},
) {
  return verifyAuthority(request, policy, { now: NOW, ...context });
}

test("allows an in-scope, unrevoked, unexpired action", () => {
  const result = run();
  assert.equal(result.allowed, true);
  assert.equal(result.code, "AUTHORIZED");
  assert.equal(result.policyVersion, 4);
});

test("denies when the policy belongs to a different agent", () => {
  assert.equal(run(makeRequest({ agentId: "agent-2" })).code, "AGENT_MISMATCH");
});

test("denies when the agent is paused or revoked", () => {
  assert.equal(run(makeRequest(), makePolicy(), { agent: { status: "paused" } }).code, "AGENT_INACTIVE");
  assert.equal(run(makeRequest(), makePolicy(), { agent: { status: "revoked" } }).code, "AGENT_INACTIVE");
});

test("denies revoked authority", () => {
  const result = run(makeRequest(), makePolicy({ revokedAt: NOW.toISOString() }));
  assert.equal(result.allowed, false);
  assert.equal(result.code, "AUTHORITY_REVOKED");
});

test("denies expired authority, including the exact expiry instant", () => {
  assert.equal(run(makeRequest(), makePolicy({ expiresAt: PAST })).code, "AUTHORITY_EXPIRED");
  assert.equal(run(makeRequest(), makePolicy({ expiresAt: NOW.toISOString() })).code, "AUTHORITY_EXPIRED");
});

// Regression E2/E3: an unparseable or missing expiry must fail closed.
test("fails closed on a malformed expiry (regression E2)", () => {
  assert.equal(run(makeRequest(), makePolicy({ expiresAt: "not-a-date" })).code, "INVALID_POLICY");
});

test("fails closed on a missing expiry (regression E3)", () => {
  assert.equal(run(makeRequest(), makePolicy({ expiresAt: "" })).code, "INVALID_POLICY");
  assert.equal(
    run(makeRequest(), makePolicy({ expiresAt: undefined as unknown as string })).code,
    "INVALID_POLICY",
  );
});

// Regression E1: money actions without an amount must not bypass the ceiling.
test("requires an amount for money-moving actions (regression E1)", () => {
  assert.equal(run(makeRequest({ amount: undefined })).code, "AMOUNT_REQUIRED");
});

test("denies amounts above the policy ceiling", () => {
  assert.equal(run(makeRequest({ amount: 75000 })).code, "AMOUNT_EXCEEDED");
  assert.equal(run(makeRequest({ amount: 50001 })).code, "AMOUNT_EXCEEDED");
  // At the granted ceiling the action is in scope but high-value, so it
  // requires human approval before execution instead of running directly.
  assert.equal(run(makeRequest({ amount: 50000 })).code, "APPROVAL_REQUIRED");
});

test("requires approval for irreversible complex actions before execution", () => {
  const policy = makePolicy({ allowedActions: ["read_invoice", "delete_invoice"] });
  const result = run(makeRequest({ action: "delete_invoice", amount: 100 }), policy);
  assert.equal(result.code, "APPROVAL_REQUIRED");
  assert.equal(result.allowed, false);
});

test("denies negative or non-finite amounts", () => {
  assert.equal(run(makeRequest({ amount: Number.NaN })).code, "INVALID_REQUEST");
  assert.equal(run(makeRequest({ amount: -1 })).code, "INVALID_REQUEST");
  assert.equal(run(makeRequest({ amount: Number.POSITIVE_INFINITY })).code, "INVALID_REQUEST");
});

test("denies actions and resources outside the policy", () => {
  assert.equal(run(makeRequest({ action: "update_vendor" })).code, "ACTION_OUT_OF_SCOPE");
  assert.equal(run(makeRequest({ resource: "vendors" })).code, "RESOURCE_OUT_OF_SCOPE");
});

test("denies a structurally invalid policy", () => {
  const broken = makePolicy({ allowedActions: "read_invoice" as unknown as AuthorityPolicy["allowedActions"] });
  assert.equal(run(makeRequest(), broken).code, "INVALID_POLICY");
});

test("denies an invalid request", () => {
  assert.equal(run(makeRequest({ agentId: "" })).code, "INVALID_REQUEST");
  assert.equal(run(makeRequest({ resource: "" })).code, "INVALID_REQUEST");
});

// --- Delegation ---------------------------------------------------------

function parentPolicy(overrides: Partial<AuthorityPolicy> = {}): AuthorityPolicy {
  return makePolicy({ id: "parent", name: "Parent authority", agentId: "parent-agent", ...overrides });
}

function childPolicy(overrides: Partial<AuthorityPolicy> = {}): AuthorityPolicy {
  return makePolicy({
    id: "child",
    name: "Child authority",
    agentId: "child-agent",
    delegatedFrom: "parent",
    delegatedActions: ["read_invoice", "prepare_payment"],
    allowedActions: ["read_invoice", "prepare_payment"],
    ...overrides,
  });
}

test("allows a delegated action that is a subset of a valid parent", () => {
  const result = run(
    makeRequest({ agentId: "child-agent", action: "read_invoice", resource: "invoices", amount: undefined }),
    childPolicy(),
    { ancestors: [parentPolicy()] },
  );
  assert.equal(result.allowed, true);
  assert.equal(result.code, "AUTHORIZED");
});

test("denies an action outside the delegated allow-list", () => {
  const result = run(
    makeRequest({ agentId: "child-agent", action: "prepare_payment" }),
    childPolicy({ delegatedActions: ["read_invoice"] }),
    { ancestors: [parentPolicy()] },
  );
  assert.equal(result.code, "DELEGATION_OUT_OF_SCOPE");
});

// Regression E4: a revoked parent must revoke the child's authority.
test("denies a child whose parent has been revoked (regression E4)", () => {
  const result = run(
    makeRequest({ agentId: "child-agent" }),
    childPolicy(),
    { ancestors: [parentPolicy({ revokedAt: NOW.toISOString() })] },
  );
  assert.equal(result.code, "AUTHORITY_REVOKED");
});

test("denies a child whose parent has expired", () => {
  const result = run(
    makeRequest({ agentId: "child-agent" }),
    childPolicy(),
    { ancestors: [parentPolicy({ expiresAt: PAST })] },
  );
  assert.equal(result.code, "AUTHORITY_EXPIRED");
});

test("denies privilege escalation beyond the parent scope (regression E4)", () => {
  const result = run(
    makeRequest({ agentId: "child-agent", action: "prepare_payment", amount: 1000 }),
    childPolicy(),
    { ancestors: [parentPolicy({ allowedActions: ["read_invoice"] })] },
  );
  assert.equal(result.code, "DELEGATION_OUT_OF_SCOPE");
});

test("denies a delegated amount above the parent ceiling", () => {
  const result = run(
    makeRequest({ agentId: "child-agent", amount: 75000 }),
    childPolicy({ maxAmount: 100000 }),
    { ancestors: [parentPolicy({ maxAmount: 50000 })] },
  );
  assert.equal(result.code, "AMOUNT_EXCEEDED");
});

test("fails closed when the parent cannot be resolved", () => {
  assert.equal(run(makeRequest({ agentId: "child-agent" }), childPolicy(), { ancestors: [] }).code, "DELEGATION_UNRESOLVED");
});

test("fails closed on a cyclic delegation chain", () => {
  const a = makePolicy({ id: "a", agentId: "agent-a", delegatedFrom: "b" });
  const b = makePolicy({ id: "b", agentId: "agent-b", delegatedFrom: "a" });
  const leaf = childPolicy({ delegatedFrom: "a" });
  assert.equal(run(makeRequest({ agentId: "child-agent" }), leaf, { ancestors: [a, b] }).code, "DELEGATION_UNRESOLVED");
});

// --- Cumulative resource budgets ----------------------------------------

test("denies cumulative spend above the policy budget", () => {
  const policy = makePolicy({ budgetAmount: 1000 });
  assert.equal(
    run(makeRequest({ amount: 100 }), policy, { usage: { amount: 950 } }).code,
    "RESOURCE_BUDGET_EXCEEDED",
  );
  assert.equal(run(makeRequest({ amount: 50 }), policy, { usage: { amount: 950 } }).allowed, true);
});

test("fails closed when policy usage is unavailable", () => {
  const policy = makePolicy({ budgetAmount: 1000 });
  assert.equal(run(makeRequest({ amount: 100 }), policy).code, "USAGE_UNAVAILABLE");
});

test("enforces token and compute budgets", () => {
  const tokenPolicy = makePolicy({ maxTokens: 1000 });
  assert.equal(
    run(makeRequest({ tokens: 500 }), tokenPolicy, { usage: { tokens: 600 } }).code,
    "RESOURCE_BUDGET_EXCEEDED",
  );
  assert.equal(run(makeRequest({ tokens: 300 }), tokenPolicy, { usage: { tokens: 600 } }).allowed, true);

  const computePolicy = makePolicy({ maxComputeSeconds: 60 });
  assert.equal(
    run(makeRequest({ computeSeconds: 30 }), computePolicy, { usage: { computeSeconds: 45 } }).code,
    "RESOURCE_BUDGET_EXCEEDED",
  );
  assert.equal(run(makeRequest({ computeSeconds: 10 }), computePolicy, { usage: { computeSeconds: 45 } }).allowed, true);
});

test("denies a delegated budget that exceeds the parent budget", () => {
  const result = run(
    makeRequest({ agentId: "child-agent", action: "read_invoice", resource: "invoices" }),
    childPolicy({ budgetAmount: 5000 }),
    { ancestors: [parentPolicy({ budgetAmount: 1000 })], usage: { amount: 0 } },
  );
  assert.equal(result.code, "DELEGATION_OUT_OF_SCOPE");
});

test("enforces the parent budget on delegated actions", () => {
  const parent = parentPolicy({ maxTokens: 1000 });
  const result = run(
    makeRequest({ agentId: "child-agent", action: "read_invoice", resource: "invoices", tokens: 100 }),
    childPolicy({ maxTokens: undefined }),
    {
      ancestors: [parent],
      ancestorUsage: { [parent.id]: { tokens: 950 } },
    },
  );
  assert.equal(result.code, "RESOURCE_BUDGET_EXCEEDED");
});

// --- Preferences: applied only after the hard gates ------------------------

test("preference cannot authorize an out-of-scope action", () => {
  const result = run(
    makeRequest({ action: "update_vendor", resource: "invoices" }),
    makePolicy(),
    { preferences: { requireApprovalForComplex: false, maxAutoAmount: 1_000_000 } },
  );
  assert.equal(result.code, "ACTION_OUT_OF_SCOPE");
});

test("preference cannot authorize an expired or revoked authority", () => {
  const prefs = { maxAutoAmount: 1_000_000, requireApprovalForComplex: false };
  assert.equal(run(makeRequest(), makePolicy({ expiresAt: PAST }), { preferences: prefs }).code, "AUTHORITY_EXPIRED");
  assert.equal(
    run(makeRequest(), makePolicy({ revokedAt: NOW.toISOString() }), { preferences: prefs }).code,
    "AUTHORITY_REVOKED",
  );
});

test("preference cannot raise the policy ceiling", () => {
  const result = run(makeRequest({ amount: 60000 }), makePolicy(), {
    preferences: { maxAutoAmount: 1_000_000 },
  });
  assert.equal(result.code, "AMOUNT_EXCEEDED");
});

test("preference can tighten a simple action by requiring a notification", () => {
  const result = run(makeRequest({ action: "read_invoice", resource: "invoices", amount: 100 }), makePolicy(), {
    preferences: { notifyOnSimple: true },
  });
  assert.equal(result.allowed, true);
  assert.equal(result.notify, true);
  assert.equal(result.preferenceApplied, true);
});

test("preference adds a notification without changing an allowed simple decision", () => {
  const base = run(makeRequest({ action: "read_invoice", resource: "invoices", amount: 100 }));
  assert.equal(base.allowed, true);
  const tightened = run(makeRequest({ action: "read_invoice", resource: "invoices", amount: 100 }), makePolicy(), {
    preferences: { requireApprovalForComplex: true, notifyOnSimple: true },
  });
  assert.equal(tightened.code, "AUTHORIZED");
  assert.equal(tightened.preferenceApplied, true);
});

test("preference ceiling below the policy ceiling requires approval, never a silent allow", () => {
  const result = run(makeRequest({ amount: 40000 }), makePolicy(), {
    preferences: { maxAutoAmount: 1000 },
  });
  assert.equal(result.code, "APPROVAL_REQUIRED");
  assert.equal(result.allowed, false);
  assert.equal(result.preferenceApplied, true);
});

test("preference ceiling is clamped to the policy ceiling", () => {
  const result = run(makeRequest({ amount: 45000 }), makePolicy(), {
    preferences: { maxAutoAmount: 999999 },
  });
  assert.equal(result.code, "APPROVAL_REQUIRED");
  assert.equal(result.preferenceApplied, false);
});
