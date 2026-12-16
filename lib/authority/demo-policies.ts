import type { AgentStatus, AuthorityAction, AuthorityPolicy } from "./types";

const tomorrow = () => new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
const yesterday = () => new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

export interface DemoScenario {
  policy: AuthorityPolicy;
  /** The delegation chain above the leaf policy, nearest parent first. */
  ancestors: AuthorityPolicy[];
  agent: { status: AgentStatus };
}

/**
 * Synthetic scenarios for the public sandbox only. These are never production
 * policies: production data is loaded server-side from the workspace database.
 */
export function getDemoScenario(scenario: string): DemoScenario {
  const base: AuthorityPolicy = {
    id: "demo-policy-base",
    name: "Invoice operations policy",
    principal: "finance.manager@demo.test",
    agentId: "invoice-agent",
    allowedActions: ["read_invoice", "prepare_payment"],
    allowedResources: ["invoices", "payments"],
    maxAmount: 50000,
    expiresAt: tomorrow(),
    revokedAt: null,
    version: 3,
  };
  const agent: { status: AgentStatus } = { status: "active" };

  if (scenario === "revoked") {
    return { policy: { ...base, revokedAt: new Date().toISOString() }, ancestors: [], agent };
  }
  if (scenario === "expired") {
    return { policy: { ...base, expiresAt: yesterday() }, ancestors: [], agent };
  }
  if (scenario === "delegation") {
    const leaf: AuthorityPolicy = {
      ...base,
      id: "demo-policy-delegation",
      name: "Delegated invoice review",
      agentId: "invoice-checker",
      delegatedFrom: base.id,
      allowedActions: ["read_invoice"],
      delegatedActions: ["read_invoice"],
      maxAmount: 0,
      version: 1,
    };
    return { policy: leaf, ancestors: [base], agent };
  }
  return { policy: base, ancestors: [], agent };
}

export function parseDemoAction(value: string): AuthorityAction {
  const allowed: AuthorityAction[] = ["read_invoice", "prepare_payment", "issue_refund", "update_vendor"];
  return allowed.includes(value as AuthorityAction) ? (value as AuthorityAction) : "prepare_payment";
}
