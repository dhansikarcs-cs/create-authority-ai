# Remit — spoken pitch script

Use the 3-minute version for the main pitch. The 90-second version is for introductions or a compressed final round. Do not memorize word-for-word; keep the bold phrases exact.

---

## 3-minute pitch (~430 words)

### 0:00–0:20 — Hook

Judges, every company is giving AI agents tools. Almost none can answer three questions in real time: **what was this agent allowed to do, what did it actually do, and who approved the boundary?** Remit answers those questions before action — not after an incident.

### 0:20–0:50 — Problem

Today authority sits in prompts, documents and spreadsheets. Budgets are discovered when they are already gone. Expiry and revocation are noticed too late. Dashboards show snapshots, while silent agents look healthy. In Dubai’s banking, government, logistics and real-estate ecosystems, that gap is not academic. It is the difference between an impressive pilot and a system an institution can trust.

### 0:50–1:25 — Solution

Remit is a **continuous authority control plane**. A human grants a scoped remit: actions, resources, spend, tokens, compute, expiry and delegation. The agent runtime calls a thin Node or Python guard, which posts to one language-agnostic gateway. A deterministic engine checks identity, scope, policy, budgets, expiry, revocation and delegation. It returns allow, alert-only, block-and-alert, or approval-required. Every decision and resource event is written as evidence with policy version, reason and source.

### 1:25–1:55 — Demo cue

**[DEMO — show the labelled test workspace. Do not call it customer data.]**

On the overview, one combined status is built from authority, policy, budgets, feed freshness and alerts. The live monitor refreshes while the tab is open. Agent profiles show real last-seen from gateway signals. When a budget limit is hit, the gateway returns 403, the guard throws, an alert opens, and the same status changes across the workspace. Audit preserves the decision afterward.

### 1:55–2:25 — Trust and validation

Safety is designed as invariants. **Preferences can only tighten controls** — notify or require approval. They cannot widen scope, raise ceilings, skip checks or defeat revocation. Malformed expiry, unavailable usage, invalid policy and evidence-write failure all fail closed. Humans acknowledge, resolve or reopen alerts.

Evidence: **fifty out of fifty** automated assertions pass. An **eleven-step live interdependence test** against the deployed gateway moved from healthy, to notification, to budget block, to approval-required, to revocation — and verified both the decision and the combined status. We do not claim customers we do not have; design partners are the next milestone.

### 2:25–2:50 — Business and scale

The buyer is accountable: Head of AI, risk, compliance or operations. Pricing is a hypothesis to validate: workspace subscription, per-agent and event volume, approval seats and evidence exports. We land in one business unit and expand through policy templates, approval workflows and connectors. The scaling path is explicit: stateless gateway, RLS-isolated Postgres, queueing, atomic budget reservations, realtime delivery and regional workers.

### 2:50–3:00 — Close

Remit does not replace your agent framework. It governs it. **Every agent acts within its remit — and every remit is visible, enforceable and reviewable.** We are looking for design partners in Dubai’s regulated industries and your feedback on the policy surface. Thank you.

---

## 90-second version (~205 words)

Every company is giving AI agents tools, but almost none can answer what an agent was allowed to do, what it did, and who approved the boundary before an incident happens. Remit is a continuous authority control plane.

A human grants a scoped remit. The agent calls a thin Node or Python guard; one deterministic gateway checks identity, scope, policy, budgets, expiry, revocation and delegation. Allowed actions and denied actions are both recorded with reason, policy version and source. Denials return 403 and the SDK throws, so the agent stops. Alert-only and approval-required modes keep humans in the loop.

The product refreshes itself, derives last-seen from real gateway signals, and shows one combined status across overview, live monitor, fleet, alerts and audit. Preferences can only tighten controls — they can never grant authority or raise a ceiling.

We have 50 passing assertions and an 11-step live test that walked a deployed environment from healthy to budget block to revocation. We are honest about boundaries: agents outside the gateway are not enforceable today, and no provider or payment connectors are claimed.

Remit governs the agent frameworks you already use. Every agent acts within its remit.

---

## Demo script — 60 to 90 seconds

Use the simulated workspace and say **“test workspace”** out loud.

1. **Overview:** “Here is one combined status — authority, policy, budgets, feed freshness and alerts. The green pill means the page refreshes itself; I can pause it.”
2. **Live monitor:** “These are recorded decisions and usage events, not pasted text. The same combined status follows me here.”
3. **Agent profile:** “This agent shows real last-seen from gateway signals. Human preferences sit below the hard policy and can only tighten it.”
4. **Trigger or show a denial:** “This action exceeded the configured budget. The gateway returned 403, the guard would throw, and the alert is open. The combined status is now attention or blocked.”
5. **Alerts:** “A human owns the response: acknowledge, approve/deny, resolve or reopen.”
6. **Audit:** “The decision is preserved with reason, policy version and request payload.”

**Never say:** “live customer telemetry,” “enterprise-grade production scale,” “connected to OpenAI/Stripe/banks,” or “100% prevention.”

---

## Criterion-to-answer cheat sheet

| Criterion | Say this if asked to justify the score |
|---|---|
| Real Value & Problem Validation | “The pain is runtime authority ambiguity. We proved the workflow against real gateway writes and live fail-closed transitions, and we label commercial validation as the next milestone.” |
| Technical Execution & Reliability | “Deterministic engine, hashed keys, server-resolved workspace, RLS, evidence written before authorization, 50 passing assertions and 11 deployed-state checks.” |
| Trust, Safety & Human Oversight | “Six hard gates, fail-closed defaults, preferences tighten only, approval-required blocks, human alert workflow, audit with policy version and source labels.” |
| Innovation & Defensibility | “One external authority plane across languages and frameworks, combined interdependent status, evidence-based liveness and encoded safety invariants. Authority graph and decision history compound with use.” |
| Business Viability & Scalability | “Accountable buyer, land-and-expand, explicit pricing hypothesis, stateless gateway and named scale milestones instead of fake claims.” |
| Pitch & Communication | “One narrative: capability is not enough; institutions need bounded, provable action. Demo shows the same state moving across the product.” |

---

## Q&A bank

**Q: How is this different from prompt guardrails or an LLM firewall?**
A: Guardrails are local to a framework and often advisory. Remit is an external, language-agnostic authority plane with versioned human grants, cumulative budgets, delegation rules, fail-closed decisions and a durable evidence trail.

**Q: Can you stop an agent that does not call the SDK?**
A: No — and we say so. Enforcement applies to traffic routed through the gateway or guard. Agents outside that boundary are not visible or enforceable today. That honesty is part of the trust model.

**Q: What prevents human preferences from weakening policy?**
A: The engine evaluates hard gates first. Preferences are applied only after an allowed decision and can only notify or require approval. Tests explicitly cover out-of-scope, expired, revoked, over-ceiling and delegation cases.

**Q: What happens if the gateway or database write fails?**
A: Fail closed. We return 503 and do not authorize the action. The SDK treats it as an error; there is no silent allow.

**Q: How do you handle concurrent budget requests?**
A: Today checks are read-then-write, so we document a temporary overshoot risk under concurrency. The next milestone is an atomic budget reservation RPC.

**Q: Is the demo data real customer telemetry?**
A: No. It is a clearly labelled simulated workspace. Liveness explicitly excludes `is_demo` rows, so demo events never make an agent look live.

**Q: Do you have customers or revenue?**
A: Not claimed. We have technical and workflow validation. The ask is for design partners in Dubai to validate buyer, pricing and policy coverage.

**Q: Why not build this inside each agent framework?**
A: Enterprises run mixed stacks. A central gateway gives one policy language, one audit trail and one enforcement point across Python, Node and future languages.

**Q: How will it scale?**
A: The gateway is stateless. Postgres RLS isolates tenants. Next steps are an ingestion queue, partitioned telemetry, atomic reservations, realtime delivery and horizontal regional workers.

**Q: What if an authority is revoked while the agent is running?**
A: The next gateway check denies with a revocation code, the SDK throws, an alert is opened, and the agent detail view shows revoked authority immediately. Heartbeats from a revoked key are rejected.

**Q: What is the single metric you would track first with a design partner?**
A: Percentage of agent actions executed with a recorded, in-policy decision — plus time-to-detect for revoked, expired or budget-breaking agents.

---

## Language to avoid

- “Guaranteed safe” or “100% compliant.”
- “Connected to” providers, clouds or banks when no connector exists.
- “Live telemetry” for seeded/simulated rows.
- “Enterprise production scale” for the current deployment.
- “AI decides policy.” The model never decides authority; the deterministic engine does.
