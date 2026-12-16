import type {
  ActionRequest,
  AgentPreference,
  AgentStatus,
  AuthorityAction,
  AuthorityPolicy,
  AuthorityUsage,
  VerificationCode,
  VerificationResult,
} from "./types";

/**
 * Deterministic authority check. This module deliberately never calls an LLM and
 * never trusts a client to decide its own outcome.
 *
 * Governing rule: FAIL CLOSED. If any part of the authorization chain cannot be
 * verified (malformed policy, unparseable expiry, unresolvable parent, missing
 * amount on a money-moving action), the decision is DENY — never ALLOW.
 *
 * In production the policy, its ancestors and the agent status must be loaded
 * server-side from the authenticated workspace database by (workspaceId, agentId).
 * Never build these objects from request input.
 */

/** Actions that move money. They must carry an explicit amount to be verifiable. */
const AMOUNT_REQUIRED_ACTIONS: ReadonlySet<AuthorityAction> = new Set<AuthorityAction>([
  "prepare_payment",
  "issue_refund",
]);

function isMoneyAction(action: string): boolean {
  return AMOUNT_REQUIRED_ACTIONS.has(action) || /(payment|refund|transfer|purchase|spend|payout)/i.test(action);
}

const SENSITIVE_ACTION = /(payment|refund|transfer|purchase|payout|delete|export|send_external|approve|grant|revoke|wire|execute|deploy|publish|admin)/i;
const SENSITIVE_RESOURCE = /(payment|bank|credential|secret|admin|customer|pii|contact|production|finance)/i;

function classifyRisk(request: ActionRequest, policy?: AuthorityPolicy | null) {
  const reasons: string[] = [];
  const action = String(request?.action ?? "");
  const resource = String(request?.resource ?? "");
  const amount = typeof request?.amount === "number" ? request.amount : null;
  const max = typeof policy?.maxAmount === "number" ? policy.maxAmount : typeof policy?.budgetAmount === "number" ? policy.budgetAmount : null;

  if (isMoneyAction(action) || SENSITIVE_ACTION.test(action)) reasons.push("sensitive or high-impact action");
  if (SENSITIVE_RESOURCE.test(resource)) reasons.push("sensitive resource");
  if (amount !== null && max !== null && max > 0 && amount >= max * 0.8) reasons.push("high value relative to limit");
  if (amount !== null && amount >= 5000) reasons.push("high-value amount");
  if (typeof request?.tokens === "number" && request.tokens >= 50000) reasons.push("large token consumption");
  if (typeof request?.toolCalls === "number" && request.toolCalls >= 20) reasons.push("high tool-call volume");

  return { risk: reasons.length > 0 ? ("complex" as const) : ("simple" as const), riskReasons: reasons };
}

export interface VerificationContext {
  /** Injectable clock for deterministic tests. Defaults to now. */
  now?: Date;
  /** The current status of the requesting agent, from trusted storage. */
  agent?: { status: AgentStatus };
  /**
   * The delegation chain above the leaf policy, nearest parent first. Required
   * whenever `policy.delegatedFrom` is set; an unverifiable chain is denied.
   */
  ancestors?: AuthorityPolicy[];
  /**
   * Usage already consumed under this policy, from trusted storage. Required
   * whenever the policy (or an ancestor) defines a cumulative budget; missing
   * usage fails closed instead of being treated as zero.
   */
  usage?: AuthorityUsage;
  /**
   * Usage per ancestor policy id. Used to enforce parent budgets across the
   * whole delegated subtree rather than only the leaf agent's own events.
   */
  ancestorUsage?: Record<string, AuthorityUsage>;
  /** Per-agent/per-user preferences. Never consulted until hard checks pass. */
  preferences?: AgentPreference | null;
}

function parseTime(value: unknown): number | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

/**
 * Cumulative budgets. A configured limit with no trusted usage reading fails
 * closed — we never treat unknown consumption as zero.
 */
function checkBudgets(
  policy: AuthorityPolicy,
  request: ActionRequest,
  usage: AuthorityUsage | undefined,
  scope: string,
): { code: VerificationCode; reason: string } | null {
  const checks = [
    { limit: policy.budgetAmount, used: usage?.amount, requested: request.amount, label: "spending budget" },
    { limit: policy.maxTokens, used: usage?.tokens, requested: request.tokens, label: "token budget" },
    {
      limit: policy.maxComputeSeconds,
      used: usage?.computeSeconds,
      requested: request.computeSeconds,
      label: "compute budget",
    },
    { limit: policy.maxToolCalls, used: usage?.toolCalls, requested: request.toolCalls, label: "tool-call budget" },
  ];

  for (const check of checks) {
    if (check.limit === undefined || check.limit === null) continue;
    if (!Number.isFinite(check.limit) || check.limit < 0) {
      return { code: "INVALID_POLICY", reason: `The ${check.label} on ${scope} is invalid, so the action is denied.` };
    }
    if (check.used === undefined || !Number.isFinite(check.used) || check.used < 0) {
      return {
        code: "USAGE_UNAVAILABLE",
        reason: `The ${check.label} on ${scope} cannot be verified because usage is unavailable.`,
      };
    }
    const requested = check.requested ?? 0;
    if (!Number.isFinite(requested) || requested < 0) {
      return { code: "INVALID_REQUEST", reason: "Consumption values must be finite and non-negative." };
    }
    if (check.used + requested > check.limit) {
      const remaining = Math.max(0, check.limit - check.used);
      return {
        code: "RESOURCE_BUDGET_EXCEEDED",
        reason: `${scope} allows ${check.limit} ${check.label.replace(" budget", "")} in total; ${remaining} remains.`,
      };
    }
  }

  return null;
}

/**
 * Walk `delegatedFrom` from the leaf upward. Returns the ancestor chain
 * (nearest parent first) or `null` if any link is missing, cyclic or malformed.
 */
function resolveChain(leaf: AuthorityPolicy, provided: AuthorityPolicy[]): AuthorityPolicy[] | null {
  const byId = new Map<string, AuthorityPolicy>();
  for (const candidate of provided) {
    if (candidate && typeof candidate.id === "string") byId.set(candidate.id, candidate);
  }

  const chain: AuthorityPolicy[] = [];
  const visited = new Set<string>([leaf.id]);
  let cursor: AuthorityPolicy | undefined = leaf;

  while (cursor?.delegatedFrom) {
    const parent = byId.get(cursor.delegatedFrom);
    if (!parent) return null;
    if (visited.has(parent.id)) return null; // cycle
    visited.add(parent.id);
    chain.push(parent);
    cursor = parent;
  }

  return chain;
}

/** Every ancestor must currently be valid and must actually contain the request. */
function checkAncestors(
  request: ActionRequest,
  leaf: AuthorityPolicy,
  chain: AuthorityPolicy[],
  nowMs: number,
  ancestorUsage: Record<string, AuthorityUsage> | undefined,
): { code: VerificationCode; reason: string } | null {
  // A child may not be granted a larger cumulative budget than its parent.
  const budgetFields = [
    { key: "budgetAmount" as const, label: "spending budget" },
    { key: "maxTokens" as const, label: "token budget" },
    { key: "maxComputeSeconds" as const, label: "compute budget" },
    { key: "maxToolCalls" as const, label: "tool-call budget" },
  ];

  for (const ancestor of chain) {
    const label = ancestor.name || ancestor.id;

    for (const field of budgetFields) {
      const leafLimit = leaf[field.key];
      const parentLimit = ancestor[field.key];
      if (
        typeof leafLimit === "number" &&
        typeof parentLimit === "number" &&
        leafLimit > parentLimit
      ) {
        return {
          code: "DELEGATION_OUT_OF_SCOPE",
          reason: `The delegated ${field.label} exceeds the delegating authority "${label}".`,
        };
      }
    }
  }

  for (const ancestor of chain) {
    const label = ancestor.name || ancestor.id;

    if (!isStringArray(ancestor.allowedActions) || !isStringArray(ancestor.allowedResources)) {
      return { code: "INVALID_POLICY", reason: `Delegating authority "${label}" is malformed.` };
    }
    if (ancestor.revokedAt) {
      return { code: "AUTHORITY_REVOKED", reason: `Delegating authority "${label}" has been revoked.` };
    }
    const expiresAt = parseTime(ancestor.expiresAt);
    if (expiresAt === null) {
      return { code: "INVALID_POLICY", reason: `Delegating authority "${label}" has an unverifiable expiry.` };
    }
    if (expiresAt <= nowMs) {
      return { code: "AUTHORITY_EXPIRED", reason: `Delegating authority "${label}" has expired.` };
    }
    if (!ancestor.allowedActions.includes(request.action)) {
      return {
        code: "DELEGATION_OUT_OF_SCOPE",
        reason: `The action "${request.action}" was never granted to the delegating authority "${label}".`,
      };
    }
    if (!ancestor.allowedResources.includes(request.resource)) {
      return {
        code: "DELEGATION_OUT_OF_SCOPE",
        reason: `The resource "${request.resource}" is outside the delegating authority "${label}".`,
      };
    }
    if (typeof request.amount === "number" && ancestor.maxAmount !== undefined) {
      if (!Number.isFinite(ancestor.maxAmount) || request.amount > ancestor.maxAmount) {
        return {
          code: "AMOUNT_EXCEEDED",
          reason: `The amount exceeds the delegating limit of ${ancestor.maxAmount}.`,
        };
      }
    }

    const budgetDenial = checkBudgets(
      ancestor,
      request,
      ancestorUsage?.[ancestor.id],
      `Delegating authority "${label}"`,
    );
    if (budgetDenial) return budgetDenial;
  }
  return null;
}

export function verifyAuthority(
  request: ActionRequest,
  policy: AuthorityPolicy,
  context: VerificationContext = {},
): VerificationResult {
  const now = context.now ?? new Date();
  const nowMs = now.getTime();
  const policyRecord = asRecord(policy);

  const policyId = typeof policy?.id === "string" && policy.id ? policy.id : "unknown";
  const policyVersion = Number.isInteger(policy?.version) ? (policy.version as number) : 0;
  const base = { policyId, policyVersion, checkedAt: now.toISOString() };

  const riskInfo = classifyRisk(request, policy);
  const deny = (code: VerificationCode, reason: string): VerificationResult => ({
    ...base,
    allowed: false,
    code,
    reason,
    ...riskInfo,
  });

  // --- Structural validation (fail closed) ---------------------------------
  if (!asRecord(request)) {
    return deny("INVALID_REQUEST", "No action request was provided.");
  }
  if (!policyRecord) {
    return deny("INVALID_POLICY", "No authority policy was provided.");
  }
  if (!isStringArray(policy.allowedActions) || !isStringArray(policy.allowedResources)) {
    return deny("INVALID_POLICY", "The policy is missing its allowed actions or resources.");
  }
  if (typeof request.agentId !== "string" || !request.agentId) {
    return deny("INVALID_REQUEST", "The request does not identify an agent.");
  }
  if (typeof request.action !== "string" || !request.action) {
    return deny("INVALID_REQUEST", "The request does not specify an action.");
  }
  if (typeof request.resource !== "string" || !request.resource) {
    return deny("INVALID_REQUEST", "The request does not specify a resource.");
  }

  // --- Identity and agent standing ----------------------------------------
  if (request.agentId !== policy.agentId) {
    return deny("AGENT_MISMATCH", "This policy was not granted to the requesting agent.");
  }
  if (context.agent && context.agent.status !== "active") {
    return deny("AGENT_INACTIVE", `The agent is ${context.agent.status} and may not act.`);
  }

  // --- Revocation and expiry (unparseable expiry is a denial) -------------
  if (policy.revokedAt) {
    return deny("AUTHORITY_REVOKED", `Authority was revoked at ${policy.revokedAt}.`);
  }
  const expiresAt = parseTime(policy.expiresAt);
  if (expiresAt === null) {
    return deny("INVALID_POLICY", "The policy expiry could not be verified, so the action is denied.");
  }
  if (expiresAt <= nowMs) {
    return deny("AUTHORITY_EXPIRED", "The authorization has expired.");
  }

  // --- Delegation: scope first, then the full ancestor chain --------------
  if (policy.delegatedFrom) {
    if (!isStringArray(policy.delegatedActions) || !policy.delegatedActions.includes(request.action)) {
      return deny(
        "DELEGATION_OUT_OF_SCOPE",
        "The requested action is outside the authority delegated to this subagent.",
      );
    }
    const chain = resolveChain(policy, context.ancestors ?? []);
    if (!chain) {
      return deny(
        "DELEGATION_UNRESOLVED",
        "The delegating authority could not be resolved, so the action is denied.",
      );
    }
    if (chain.length === 0) {
      return deny("DELEGATION_CHAIN_INVALID", "The delegation chain is empty, so the action is denied.");
    }
    const ancestorDenial = checkAncestors(request, policy, chain, nowMs, context.ancestorUsage);
    if (ancestorDenial) return deny(ancestorDenial.code, ancestorDenial.reason);
  }

  // --- Leaf scope ----------------------------------------------------------
  if (!policy.allowedActions.includes(request.action)) {
    return deny("ACTION_OUT_OF_SCOPE", "The requested action is not included in this authorization.");
  }
  if (!policy.allowedResources.includes(request.resource)) {
    return deny("RESOURCE_OUT_OF_SCOPE", "The requested resource is outside the authorized scope.");
  }

  // --- Amount: required for money actions, then ceiling -------------------
  if (isMoneyAction(request.action) && typeof request.amount !== "number") {
    return deny(
      "AMOUNT_REQUIRED",
      "This action moves money and must include a verifiable non-negative amount.",
    );
  }
  if (typeof request.amount === "number") {
    if (!Number.isFinite(request.amount) || request.amount < 0) {
      return deny("INVALID_REQUEST", "The amount must be a finite, non-negative number.");
    }
    if (policy.maxAmount !== undefined) {
      if (!Number.isFinite(policy.maxAmount) || policy.maxAmount < 0) {
        return deny("INVALID_POLICY", "The policy limit is invalid, so the action is denied.");
      }
      if (request.amount > policy.maxAmount) {
        return deny("AMOUNT_EXCEEDED", `Requested amount exceeds the policy limit of ${policy.maxAmount}.`);
      }
    }
  }
  for (const consumption of [request.tokens, request.computeSeconds, request.toolCalls]) {
    if (consumption !== undefined && (!Number.isFinite(consumption) || consumption < 0)) {
      return deny("INVALID_REQUEST", "Consumption values must be finite and non-negative.");
    }
  }

  // --- Cumulative resource budgets (fail closed when usage is unknown) -----
  const budgetDenial = checkBudgets(policy, request, context.usage, `Authority "${policy.name || policy.id}"`);
  if (budgetDenial) return deny(budgetDenial.code, budgetDenial.reason);

  // --- Preferences ---------------------------------------------------------
  // Every hard gate above has passed. Preferences are consulted ONLY here.
  // They may tighten controls or add notifications; they can never grant
  // authority, widen scope, raise a ceiling or skip an evaluation.
  const rawPrefs = context.preferences;
  const prefs: AgentPreference = rawPrefs && typeof rawPrefs === "object" ? rawPrefs : {};
  const preferenceNotes: string[] = [];

  const policyCeiling =
    typeof policy.maxAmount === "number" && Number.isFinite(policy.maxAmount) && policy.maxAmount >= 0
      ? policy.maxAmount
      : null;
  const prefCeiling =
    typeof prefs.maxAutoAmount === "number" &&
    Number.isFinite(prefs.maxAutoAmount) &&
    prefs.maxAutoAmount >= 0
      ? policyCeiling === null
        ? prefs.maxAutoAmount
        : Math.min(prefs.maxAutoAmount, policyCeiling)
      : null;

  const amount = typeof request.amount === "number" ? request.amount : null;
  const limit = policyCeiling ?? (typeof policy.budgetAmount === "number" ? policy.budgetAmount : null);
  // High value is measured against the granted ceiling when one exists.
  // The absolute fallback only applies to policies without an explicit limit.
  const highValue =
    amount !== null &&
    (limit !== null && limit > 0 ? amount >= limit * 0.8 : amount >= 5000);
  const irreversible = /(delete|export|transfer|wire|send_external|publish|deploy|grant_access|revoke_access|approve_admin|drop|destroy)/i.test(String(request.action));

  const preferenceLimitExceeded = prefCeiling !== null && amount !== null && amount > prefCeiling;
  if (preferenceLimitExceeded) {
    preferenceNotes.push(`amount is above the operator's automatic-execution ceiling of ${prefCeiling}`);
  }
  const preferApproval = prefs.requireApprovalForComplex === true;
  if (preferApproval && riskInfo.risk === "complex") {
    preferenceNotes.push("operator requires approval for every complex action");
  }
  const notify = prefs.notifyOnSimple === true && riskInfo.risk === "simple";
  if (notify) preferenceNotes.push("operator requested a notification for simple actions");

  const preferenceApplied = preferenceNotes.length > 0;
  const needsApproval =
    (riskInfo.risk === "complex" && (highValue || irreversible || preferApproval)) ||
    preferenceLimitExceeded;

  if (needsApproval) {
    return {
      ...base,
      allowed: false,
      code: "APPROVAL_REQUIRED",
      reason: `Complex/high-risk action requires human approval before execution. Authority/policy were evaluated; preference alone is not sufficient.${riskInfo.riskReasons.length ? ` Signals: ${riskInfo.riskReasons.join(", ")}.` : ""}${preferenceNotes.length ? ` Preferences: ${preferenceNotes.join("; ")}.` : ""}`,
      preferenceApplied,
      preferenceNotes,
      notify: false,
      ...riskInfo,
    };
  }

  const complexNote =
    riskInfo.risk === "complex"
      ? " Complex action: authority and policy boundaries were fully evaluated (preference alone is not sufficient)."
      : " Simple in-scope action.";
  const preferenceNote = preferenceApplied ? ` Preferences applied: ${preferenceNotes.join("; ")}.` : "";

  return {
    ...base,
    allowed: true,
    code: "AUTHORIZED",
    reason: `The action is within the current human-granted authority.${complexNote}${preferenceNote}`,
    preferenceApplied,
    preferenceNotes,
    notify,
    ...riskInfo,
  };
}
