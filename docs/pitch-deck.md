# Remit — Dubai AI Agent Challenge pitch deck content

Use this as the source for slides and speaker notes. Keep the on-slide text short; say the evidence out loud. Every number below is verified in the repository or explicitly labelled as a hypothesis.

**Positioning:** Best Business AI Agent / enterprise agent infrastructure.
**One-liner:** Remit is the control plane that keeps autonomous agents inside human-granted authority — every action checked before it runs, every signal monitored continuously, every decision provable.
**Tagline:** Every agent acts within its remit.

---

## Scoring map

| Criterion | Weight | Primary slides | What the judges must believe |
|---|---:|---|---|
| Real Value & Problem Validation | 20% | 2, 3, 13 | This is a painful, current problem and the product has been exercised against real failure cases, not a mock. |
| Technical Execution & Reliability | 20% | 4, 6, 8, 13 | The system is built, deterministic, fail-closed, tenant-isolated and tested. |
| Trust, Safety & Human Oversight | 15% | 7, 9 | Humans grant and revoke authority; preferences cannot weaken controls; evidence survives review. |
| Innovation & Defensibility | 15% | 5, 10 | Centralized, language-agnostic authority monitoring with combined status and honest liveness is a new category, not another dashboard. |
| Business Viability & Scalability | 20% | 11, 12, 14 | Clear buyer, pricing hypothesis, land-and-expand path, and credible scaling architecture. |
| Pitch & Communication | 10% | all, especially 1, 13, 14 | A crisp narrative, honest boundaries, live proof and a clear ask. |

---

## Slide 1 — Cover

**On slide**

> **Remit**
>
> Every agent acts within its remit.
>
> The continuous authority control plane for autonomous agents.

**Visual:** Product shell or live monitor screenshot with the combined-status badge visible.

**Say:** “Every company is giving agents tools. Almost none can answer, in real time, what an agent was allowed to do, what it actually did, and who approved the boundary. Remit answers that.”

**Why it scores:** Sets category and business framing immediately.

---

## Slide 2 — The problem: autonomy moved faster than authority

**On slide**

> Agents can act. Governance often cannot.
>
> - Authority lives in prompts, docs and spreadsheets
> - Dashboards are screenshots, not live control
> - Budgets and expiry are discovered after the fact
> - No defensible evidence trail for auditors or incidents
> - Silence looks identical to health

**Say:** “The failure mode is not that the model is weak. It is that permission is ambiguous. A finance agent, an ops agent or a government-service agent can take an action before anyone verifies that its authority is still valid, its budget remains, and its delegation has not been revoked.”

**Proof to show:** Manual check console vs gateway path; or an alert raised by a denied action.

**Criterion:** Real Value & Problem Validation.

---

## Slide 3 — Why now, and why Dubai

**On slide**

> AI agents are entering banking, government services, logistics, insurance and real estate.
>
> The bottleneck shifts from **capability** to **permission, evidence and control at machine speed**.
>
> Remit is the business agent that governs other agents.

**Say:** “Dubai is deploying AI in sectors where authority and evidence matter. The next wave of agents will not be judged by how impressive a demo looks; they will be judged by whether an institution can allow them safely. Remit is that enabling layer.”

**Honest validation note:** “Our validation so far is technical and workflow validation. We are not claiming customer revenue or production pilots we do not have. Design partners are the next milestone.”

**Criterion:** Real Value & Problem Validation, Pitch & Communication.

---

## Slide 4 — Product in one loop

**On slide**

> **Human grants scoped authority**
> ↓
> **Agent runtime calls guard / gateway**
> ↓
> **Deterministic engine checks six hard gates**
> ↓
> **Allow, deny, alert or approval-required**
> ↓
> **Decision + telemetry + alert written as evidence**
> ↓
> **Live monitor and combined status update**

**Say:** “Remit is not a chatbot that explains policy. It is a control loop. A human grants a scoped remit. The agent calls our gateway before acting. The engine decides deterministically. The decision is recorded, and the dashboards refresh themselves.”

**Criterion:** Technical Execution, Real Value.

---

## Slide 5 — Live product tour

**On slide**

> One interdependent state across the workspace:
>
> `/overview` · `/activity` · `/agents` · agent detail · `/alerts` · `/audit`

**Demo flow — 60–90 seconds**

1. **Overview** — show combined monitoring status, five signals, per-agent continuity, live-refresh pill.
2. **Live monitor** — show real decision/usage rows, combined status panel, filters.
3. **Agent profile** — show last-seen badge, authority, budget pressure, preferences.
4. **Alerts** — show a real denial or review alert; acknowledge/resolve if a human owns it.
5. **Audit** — show the decision with policy version, reason and source.

**Say:** “This is one product state, not six disconnected screens. If a budget crosses a limit, the decision, alert, combined status and audit trail move together.”

**Judge signal:** Demonstrate the product, not a slide mockup. Use the labelled **Acme Ops (Simulated)** workspace and say it is a test workspace.

**Criterion:** Innovation, Technical Execution, Pitch.

---

## Slide 6 — Architecture: deterministic core, language-agnostic edge

**On slide**

> - `POST /api/v1/events` — authenticated, language-agnostic gateway
> - Thin Node and Python guard SDKs wrap any agent runtime
> - Server-only Supabase admin client; workspace resolved from the key
> - Deterministic engine: no LLM in the authorization path
> - Postgres + RLS + immutable policy versions + evidence tables
> - `POST /api/v1/heartbeat` — liveness only, no decision and no budget use

**Say:** “We deliberately made the gateway the source of truth. The SDK can be ten lines in any language; the authority logic lives in one auditable place. The agent identity comes from the key, never from the request body.”

**Evidence:** Gateway returns `x-remit-decision`, `403` on deny, `503` on evidence-write failure.

**Criterion:** Technical Execution & Reliability.

---

## Slide 7 — Safety: preferences may tighten, never grant

**On slide**

> Six fail-closed gates
>
> 1. Identity & scope
> 2. Policy / ethics boundaries
> 3. Amount & cumulative budgets
> 4. Expiry
> 5. Revocation
> 6. Delegation chain
>
> Human preferences can only: **notify** or **require approval**.
> They cannot widen scope, raise ceilings, skip checks or defeat revocation.

**Say:** “A user preference is a restriction, not a permission. If a preference says ‘notify me’ or ‘require approval’, we apply it after the hard checks pass. The tests explicitly prove that a preference cannot authorize an out-of-scope, expired, revoked or over-ceiling action.”

**Proof to show:** Test names: `preference cannot authorize an out-of-scope action`, `preference cannot raise the policy ceiling`, `preference ceiling is clamped to the policy ceiling`.

**Criterion:** Trust, Safety & Human Oversight.

---

## Slide 8 — Monitoring is continuous, and liveness is honest

**On slide**

> - Server-rendered views refresh every 15–20s, on tab focus and on demand
> - Last-seen derived from non-demo telemetry and key usage
> - `Reporting` ≤15m · `Quiet` ≤60m · `Silent` >60m · `No telemetry`
> - Heartbeat keeps an idle agent visible without inventing an action
> - Silence is a warning, never claimed as proof the agent stopped

**Say:** “Most monitoring products quietly equate no data with health. We do the opposite. Freshness is a first-class signal. A silent agent becomes a warning in combined status, but we still say exactly what we know: no gateway signal observed.”

**Evidence:** `lib/app/monitoring.ts`, `lib/app/monitoring-data.ts`, `components/live-refresh.tsx`.

**Criterion:** Technical Execution, Trust.

---

## Slide 9 — Trust: evidence a human can challenge

**On slide**

> - Every allow/deny records reason, policy version, request payload and timestamp
> - Usage rows carry source: `observed`, `estimated`, `simulated`
> - Demo rows are flagged `is_demo` and excluded from liveness
> - Alerts support approve / deny / acknowledge / resolve / reopen
> - RLS default-denies; keys stored as SHA-256 hashes; no secrets in browser
> - No provider, cloud or payment connector is claimed as connected

**Say:** “Trust comes from being both rigorous and honest. We record enough evidence for a reviewer to reconstruct the decision. We label simulated data. We say plainly that traffic outside the gateway is not enforceable today. That boundary is part of the product.”

**Criterion:** Trust, Safety & Human Oversight, Pitch & Communication.

---

## Slide 10 — Innovation & defensibility

**On slide**

> **Not another guardrail library**
>
> - Central authority plane across frameworks and languages
> - Versioned, delegated, bounded human grants — not static prompts
> - One combined status from authority, policy, budgets, freshness and alerts
> - Safety invariants encoded as executable tests
> - Every workspace accumulates a decision trace and policy lineage that compounds

**Say:** “Framework guardrails are local and fleeting. Remit is external, durable and auditable. The moat is not a single algorithm; it is the evolving authority graph, decision history and safety invariants that become more valuable as more agents are governed.”

**Criterion:** Innovation & Defensibility.

---

## Slide 11 — Business model

**On slide**

> **Buyer:** Head of AI, CRO, COO, risk & compliance in regulated enterprises
>
> **Wedge:** govern one agent fleet in one business unit
>
> **Illustrative pricing hypothesis — to validate with design partners**
>
> - Workspace platform subscription
> - Per active agent / event volume
> - Human approval seats and evidence exports
>
> **Expand:** policy templates → approval workflows → connector marketplace

**Say:** “We are not pricing fantasy. This is the packaging hypothesis. The buyer is the person accountable when an agent acts, not the engineer who wrote it. Land with one fleet; expand across departments and then into connector governance.”

**Criterion:** Business Viability & Scalability.

---

## Slide 12 — Scale path

**On slide**

> Today
>
> - Stateless gateway
> - Postgres with tenant RLS
> - Server-rendered dashboards with auto-refresh
>
> Next
>
> - Ingestion queue + partitioned telemetry
> - Atomic budget reservation RPC for concurrency
> - Realtime streams and webhook delivery
> - Horizontal gateway workers, regional deployment

**Say:** “The current architecture is a credible foundation, not a finished hyperscale system. The next engineering milestones are explicit: queueing, atomic budget reservations, realtime delivery and regional scale. We would rather name them than pretend they are done.”

**Known limitation to state if asked:** Cumulative budget checks are read-then-write; concurrent in-flight requests can temporarily overshoot until the reservation RPC lands.

**Criterion:** Business Viability & Scalability, Technical Execution.

---

## Slide 13 — Validation: what we can prove today

**On slide**

> - **50/50** automated engine + monitoring assertions passing
> - **11/11** live interdependence checks against the deployed gateway
> - **6** fail-closed hard-gate families covered by tests
> - **4** response modes: allow, alert-only, block-and-alert, approval-required-block
> - **2** guard SDKs: Node/TypeScript and Python
> - **0** fabricated live telemetry or unbuilt connectors

**Say:** “The live test walked a real deployed environment from healthy, to preference notice, to budget exhaustion, to approval-required, to revocation — and checked that both the decision and the combined status changed correctly. The temporary fixture was deleted afterwards.”

**Evidence:** `npm test`, `npm run test:live:interdependence`, `README.md`.

**Criterion:** Real Value, Technical Execution, Pitch.

---

## Slide 14 — Closing / ask

**On slide**

> **Remit**
>
> Every agent acts within its remit.
>
> Looking for: design partners across Dubai’s regulated industries, judges’ feedback on policy coverage and safety invariants.

**Say:** “The question is not whether agents can act. They can. The question is whether institutions can let them act with evidence. Remit makes authority continuous, enforceable and reviewable. We are ready to test it with real teams.”

**Criterion:** Pitch & Communication, Business Viability.

---

## Optional slide — Team

Use real names, roles and credentials only. Suggested structure:

> **Founders / team**
>
> - Product & policy: who defines authority and human oversight
> - Engineering: who built the engine, gateway and data layer
> - Domain advisory: risk, compliance or regulated-industry experience

Do not add invented advisors or customer logos.

---

## Delivery checklist

- Keep total pitch to **3 minutes**; use `docs/pitch-script.md`.
- Demo from the labelled simulated workspace; say “test workspace” out loud.
- Do not show secrets, API keys or service-role credentials.
- Do not describe demo events as live customer telemetry.
- Do not claim provider, cloud or payment connectors are built.
- End on the ask, not on feature list.
