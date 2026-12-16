/**
 * CREATE guard — automatic authority/policy monitoring for AI agents (Node/TS).
 *
 * Every action is checked against human-granted authority and recorded as evidence.
 * A denied action throws so the agent stops.
 *
 * Env:
 *   CREATE_URL       = https://your-create-host
 *   CREATE_AGENT_KEY = create_...
 */

export class CreateDenied extends Error {
  constructor(decision) {
    super(`CREATE denied: ${decision?.reason || decision?.error || "denied"}`);
    this.name = "CreateDenied";
    this.decision = decision;
  }
}

export function createGuard({ agent, url = process.env.CREATE_URL, key = process.env.CREATE_AGENT_KEY, timeoutMs = 10000 }) {
  const base = String(url).replace(/\/$/, "");
  return {
    async check({ action, resource, event_type = "tool_call", amount, input_tokens, output_tokens, compute_seconds, tool_name, data_resource, data_operation, provider, model, request_id }) {
      const body = { agent, action, resource, event_type, source: "observed", amount, input_tokens, output_tokens, compute_seconds, tool_name, data_resource, data_operation, provider, model, request_id };
      for (const k of Object.keys(body)) if (body[k] == null) delete body[k];

      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), timeoutMs);
      let res, decision;
      try {
        res = await fetch(`${base}/api/v1/events`, {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        decision = await res.json();
      } finally {
        clearTimeout(t);
      }

      if (res.status === 403 || !decision.allowed) throw new CreateDenied(decision);
      if (!res.ok) throw new Error(`CREATE gateway error ${res.status}: ${JSON.stringify(decision)}`);
      return decision;
    },
  };
}

// Example:
// const guard = createGuard({ agent: "invoice-agent" });
// await guard.check({ action: "prepare_payment", resource: "payments", amount: 2500, event_type: "financial" });
