export type AuthorityAction =
  | "read_invoice"
  | "prepare_payment"
  | "issue_refund"
  | "update_vendor"
  | (string & {});

export type AgentStatus = "active" | "paused" | "revoked";

export interface AuthorityPolicy {
  id: string;
  name: string;
  principal: string;
  agentId: string;
  allowedActions: AuthorityAction[];
  allowedResources: string[];
  /** Per-action financial ceiling. */
  maxAmount?: number;
  /** Cumulative financial spend allowed while this authority is live. */
  budgetAmount?: number;
  /** Cumulative token budget. */
  maxTokens?: number;
  /** Cumulative compute budget, in seconds. */
  maxComputeSeconds?: number;
  /** Cumulative tool invocation budget. */
  maxToolCalls?: number;
  expiresAt: string;
  revokedAt: string | null;
  version: number;
  /** Id of the policy this authority was delegated from, if any. */
  delegatedFrom?: string;
  /** The subset of actions this subagent may actually exercise. */
  delegatedActions?: AuthorityAction[];
}

export interface ActionRequest {
  agentId: string;
  action: AuthorityAction;
  resource: string;
  /** Financial amount for this action. */
  amount?: number;
  /** Tokens consumed by this action. */
  tokens?: number;
  /** Compute seconds consumed by this action. */
  computeSeconds?: number;
  /** Tool invocations performed by this action. */
  toolCalls?: number;
}

/** Usage already consumed under the policy, from trusted storage. */
export interface AuthorityUsage {
  amount?: number;
  tokens?: number;
  computeSeconds?: number;
  toolCalls?: number;
}

export type VerificationCode =
  | "AUTHORIZED"
  | "APPROVAL_REQUIRED"
  | "INVALID_REQUEST"
  | "INVALID_POLICY"
  | "NO_ACTIVE_AUTHORITY"
  | "AGENT_MISMATCH"
  | "AGENT_INACTIVE"
  | "ACTION_OUT_OF_SCOPE"
  | "RESOURCE_OUT_OF_SCOPE"
  | "AMOUNT_REQUIRED"
  | "AMOUNT_EXCEEDED"
  | "USAGE_UNAVAILABLE"
  | "RESOURCE_BUDGET_EXCEEDED"
  | "AUTHORITY_EXPIRED"
  | "AUTHORITY_REVOKED"
  | "DELEGATION_OUT_OF_SCOPE"
  | "DELEGATION_UNRESOLVED"
  | "DELEGATION_CHAIN_INVALID";

export type RiskLevel = "simple" | "complex";

export interface VerificationResult {
  allowed: boolean;
  code: VerificationCode;
  reason: string;
  policyId: string;
  policyVersion: number;
  checkedAt: string;
  /** Decision complexity/risk classification (deterministic). */
  risk?: RiskLevel;
  /** Why the action was classified as complex. */
  riskReasons?: string[];
}
