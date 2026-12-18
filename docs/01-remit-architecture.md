# Remit redesign — implementation notes

## What is preserved

- Next.js 15 App Router, TypeScript, Tailwind v4, Supabase Auth/Postgres/RLS,
  Zod, Lucide, deterministic engine.
- AuthorityCheck verification engine (50 automated assertions) and public sandbox.
- Existing schema (`0001_init.sql`) and workspace isolation.

## Positioning

- **Remit** — *The Unified Authority Intelligence System* is the product shell
  and information architecture.
- **AuthorityCheck** — the deterministic verification/enforcement product inside it.
- **OPAL** — lineage, delegation, narrowing, revocation, expiry and versioning.
- **Authority Evidence Integrity** — evidence completeness/consistency checks.
- **Cross-Platform Agent Authority Watch** — integration direction.

## Architecture added in this milestone

```
lib/authority/engine.ts        deterministic decision core (extended budgets)
lib/authority/loader.ts        DB -> policy + delegation chain + usage (server only)
lib/app/monitoring.ts          combined status, hard gates and liveness
lib/app/monitoring-data.ts     real last-seen from telemetry + key usage
components/live-refresh.tsx    auto-refresh for monitoring views
app/(app)/...                  shell, overview, fleet, authority, verify, etc.
app/api/v1/events/route.ts     authenticated gateway (hashed API key)
app/api/v1/heartbeat/route.ts  liveness-only signal (no decision, no budget)
supabase/migrations/0002_*.sql telemetry, budgets, alerts, demo flags
```

### Authority-aware resource rule

Resource limits live on the policy and are enforced cumulatively:

| Field | Meaning |
| --- | --- |
| `max_amount` | ceiling for a single financial action |
| `budget_amount` | cumulative spend allowed while the policy is live |
| `max_tokens` | cumulative tokens allowed |
| `max_compute_seconds` | cumulative compute allowed |
| `max_tool_calls` | cumulative tool invocations allowed |

The engine receives `usage` (measured since the policy was granted) plus the
request's own consumption. If a limit is configured but usage cannot be loaded,
the decision fails closed (`USAGE_UNAVAILABLE`). A child delegation may never
exceed its parent's budgets.

### Honesty rules

- `usage_events.source` is one of `observed`, `estimated`, `simulated`.
- Demo rows carry `is_demo = true` and are labelled in the UI.
- Integrations are only marked connected when a real credential/connection
  exists; everything else is "Available" or "Planned".
- Nothing claims to block external infrastructure the gateway does not control.

## Milestones

1. **Data spine** — migration 0002, engine budgets, loader, tests.
2. **Shell** — grouped sidebar, design system, overview command centre.
3. **Core flows** — agents, authority, verify, delegation, alerts, audit.
4. **Resource intelligence** — token/compute/financial/tool/data pages.
5. **Gateway** — API keys, `/api/v1/events`, enforcement, alerts.
6. **Demo data** — clearly labelled seed script + clear action.
7. **Continuous monitoring** — auto-refresh, real liveness, heartbeat, one combined status.
