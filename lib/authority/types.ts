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

/**
 * Operator/agent preference profile. Preferences are applied only AFTER every
 * hard check passes. They may tighten controls, but can never grant authority,
 * widen scope, raise a ceiling, or skip policy/ethics evaluation.
 */
export interface AgentPreference {
  /** Ask the operator to approve every complex action, even low-value ones. */
  requireApprovalForComplex?: boolean;
  /** Raise a review alert even for simple, in-scope actions. */
  notifyOnSimple?: boolean;
  /**
   * Optional softer ceiling for automatic execution. Values above the policy
   * ceiling are clamped to it, and amounts above this preference require approval.
   */
  maxAutoAmount?: number;
}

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
  /** True when a valid preference profile changed the outcome. */
  preferenceApplied?: boolean;
  /** Human-readable record of which preferences were applied. */
  preferenceNotes?: string[];
  /** True when a simple allowed action should still raise a review alert. */
  notify?: boolean;
}
