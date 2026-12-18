# Remit — Every agent acts within its remit

Remit governs AI-agent authority and resource consumption: spend, tokens, compute, tools, data and delegation. Humans grant scoped authority; a deterministic engine decides whether an action is allowed; every decision and every resource event is recorded.

The name **Remit** reflects the product's core job: continuously watching every agent action and keeping it inside human-granted authority. AuthorityCheck remains the deterministic verification capability inside Remit.

This repository is the working MVP. It is not a mock: authentication, tenant isolation, authority policies, version history, delegation, verification, telemetry ingestion and the audit trail all run against Supabase Postgres with row-level security.

The product has two distinct surfaces:

- The public website (`/`) introduces the platform and routes visitors to sign in or create a workspace.
- The authenticated application (`/overview` onward) is where a workspace registers agents, grants authority, records telemetry, verifies actions and reviews evidence.

The first successful journey is: create account → workspace onboarding → register an agent → grant scoped authority → set boundaries → verify an action → record usage → review the alert or audit record.

## What is real

- Supabase Auth, workspace bootstrap (`owner`) and RLS-based tenant isolation.
- A real SaaS public homepage and a separate authenticated application shell.
- Guided workspace onboarding at `/onboarding` with persisted setup progress and skippable steps.
- Agents, authority policies with immutable version history, delegations, decisions and alerts.
- Deterministic authorization engine (`lib/authority/engine.ts`) with cumulative budgets and fail-closed behaviour.
- Human verification console (`/verify`) and an optional Policy Testing Playground at `/playground`.
- Policies & boundaries (`/policies`) and Budgets & limits (`/budgets`) derived from stored policies and telemetry.
- Authenticated ingestion gateway (`POST /api/v1/events`) with hashed agent API keys.
- Continuous monitoring: authenticated pages auto-refresh every 15–20s and on tab focus, with pause/manual refresh.
- Real agent liveness from non-demo `usage_events` and `api_keys.last_used_at`; `Reporting / Quiet / Silent / No telemetry` are derived only from real gateway signals.
- Liveness-only heartbeat (`POST /api/v1/heartbeat`) and `heartbeat()` in both guard SDKs — updates last-seen without creating a decision or consuming budget.
- One combined status across overview, live monitor, fleet and agent detail: authority, policy, budgets, feed freshness and alerts.
- Resource intelligence pages derived only from recorded `usage_events`.
- Workspace settings, key issuance/revocation and demo seed/clear.

## What is simulated or not implemented

- Demo data is explicitly tagged `is_demo` and every demo event uses `source = 'simulated'`.
- Remit does **not** move money or execute payments. Financial events are records of authority and spend, not transactions.
- Remit does **not** connect directly to model providers, cloud billing or banks. There is no fake “connected” status; the Integrations page states what is not built.
- Enforcement applies to traffic submitted through the gateway or the verification console. Remit cannot block traffic on platforms it has no connector for, and never claims to.

## Requirements

- Node.js 20.9+ (use a current LTS release)
- npm
- A Supabase project

## Setup

```powershell
# 1. Install
npm.cmd install

# 2. Configure
Copy-Item .env.example .env.local
# Fill NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
```

In the Supabase SQL editor, run the migrations **in order**:

1. `supabase/migrations/0001_init.sql` — schema, helpers, RLS, audit trail.
2. `supabase/migrations/0002_resource_intelligence.sql` — telemetry, alerts, cumulative budget columns and demo flags.

If the second migration is missing, the app shows a banner and demo/budget/resource views stay empty by design.

Beta access is enforced with `beta_allowlist` (service-role only). Allow your own email:

```powershell
npm.cmd run allow -- you@example.com
```

Then run:

```powershell
npm.cmd run dev
```

Open http://localhost:3000, create an account, and you land in guided workspace onboarding as the owner. Setup is skippable; the overview and every module are available immediately.

## Verify

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test          # 50 deterministic engine + monitoring assertions
npm.cmd run build
npm.cmd run check:supabase
npm.cmd run verify:schema
```

`verify:schema` creates two throwaway users, proves cross-tenant isolation, then deletes them.

### Live interdependence test

`npm.cmd run test:live:interdependence` creates a temporary agent in **Acme Ops (Simulated)**, changes one signal at a time against the deployed gateway, and checks that the decision **and** the combined status react. It verifies that preferences can tighten controls (notify, require approval, softer ceiling) but cannot grant authority, widen scope, raise ceilings, or override revocation. The temporary agent and key are deleted at the end. It needs `.env.local` with `SUPABASE_SERVICE_ROLE_KEY` and hits the live Vercel gateway, so never run it against a real workspace.

## Gateway contract

Issue an agent key in **Settings** (shown once; only a SHA-256 hash and prefix are stored), then submit normalized events:

```http
POST /api/v1/events
Authorization: Bearer remit_<key>
Content-Type: application/json

{
  "event_type": "token_usage",
  "source": "observed",
  "action": "read_invoice",
  "resource": "invoices",
  "provider": "openai",
  "model": "gpt-4.1",
  "input_tokens": 1840,
  "output_tokens": 320
}
```

The key is bound to one agent; the workspace and identity are resolved server-side and never trusted from the request body.

Responses:

- `200` — allowed, decision and telemetry recorded.
- `403` — denied by the deterministic engine; the event is recorded as `blocked` with the enforcement code and an alert is opened.
- `503` — the decision or telemetry could not be recorded, so the action is **not** authorized (fail closed).

Supported `event_type` values: `token_usage`, `compute_usage`, `financial`, `tool_call`, `data_access`. Required fields depend on the type (for example, `financial` requires `amount`, `tool_call` requires `tool_name`).

### Continuous monitoring and heartbeat

Monitoring pages use `LiveRefresh`: server-rendered data is re-run every 15–20 seconds while the tab is visible, again when the tab regains focus, and on demand. The server render remains the source of truth; no client-side database writes occur.

Liveness is computed from real signals only: the newest non-demo `usage_events.created_at` per agent and `api_keys.last_used_at`. An agent is `Reporting` within 15 minutes, `Quiet` up to 60 minutes, `Silent` after 60 minutes, and `No telemetry` when neither signal exists. Silence is never presented as proof that an agent stopped; it means Remit has not observed a gateway signal.

An idle agent can stay visible without inventing an action:

```http
POST /api/v1/heartbeat
Authorization: Bearer remit_<key>
```

The endpoint verifies the key and agent, updates `api_keys.last_used_at`, and returns `{ "ok": true, "agent": "...", "at": "..." }`. It writes no decision, opens no alert and consumes no budget. The guard SDKs expose `heartbeat()` for a 60-second background interval.

## Repository map

- `lib/authority/engine.ts` — deterministic decisions. No LLM calls, no client trust, fail closed.
- `lib/authority/loader.ts` — trusted DB loader for policies, delegations, budgets and usage.
- `app/page.tsx` — public SaaS homepage. `components/marketing/` holds the public header and labelled interface previews.
- `app/(auth)/` — sign in, registration and auth actions.
- `app/(app)/` — authenticated product surfaces: overview, onboarding, agents, authority, policies, budgets, verification, resources, governance, settings.
- `app/(app)/playground/` — optional policy testing playground, isolated from workspace data.
- `app/api/v1/events/route.ts` — authenticated ingestion and enforcement gateway.
- `app/api/v1/heartbeat/route.ts` — liveness-only signal; no decision and no budget use.
- `components/live-refresh.tsx` — auto-refresh control for monitoring views.
- `lib/app/monitoring.ts` / `lib/app/monitoring-data.ts` — combined status and real last-seen derivation.
- `supabase/migrations/` — schema and RLS. Apply in numeric order.
- `lib/app/demo.ts` — clearly labelled demo seeding and removal.
- `docs/01-remit-architecture.md` — product and system architecture.
- `docs/pitch-deck.md` / `docs/pitch-script.md` — competition deck content and spoken pitch.

## Security boundaries

- Authorization is deterministic. A model may propose an action; it never decides.
- Unknown or unreadable usage fails closed instead of being treated as zero.
- Secrets never reach the browser. Service-role access is server-only.
- Decisions and telemetry are written server-side; there is no client insert policy.
- A heartbeat authenticates the same agent key but cannot authorize an action; it only updates last-seen.
- RLS default-denies; membership checks are `SECURITY DEFINER` helpers with a fixed `search_path`.
- Budget checks are read-then-write. Concurrent in-flight requests can temporarily overshoot a cumulative budget; this is a known limitation to address with an atomic reservation RPC before high-volume production use.

## Deploy on Vercel (make login work)

1. Push this repo to GitHub.
2. In Vercel, **Import Project** -> select this repo.
3. Set **Environment Variables** (Project Settings -> Environment Variables):
   - NEXT_PUBLIC_SUPABASE_URL = your Supabase project URL
   - NEXT_PUBLIC_SUPABASE_ANON_KEY = your Supabase publishable/anon key
   - SUPABASE_SERVICE_ROLE_KEY = your Supabase service role key (server-only; never expose)
4. In Supabase Auth -> URL Configuration, add your Vercel URL:
   - Site URL: https://<your-app>.vercel.app
   - Redirect URLs: https://<your-app>.vercel.app/** (and http://localhost:3000/** for local)
5. Apply migrations in Supabase SQL editor in order: `supabase/migrations/0001_init.sql`, `supabase/migrations/0002_resource_intelligence.sql`, `supabase/migrations/0003_approvals_preferences.sql`.
6. Deploy. Sign in at /login.

If login redirects fail, the usual cause is missing Supabase redirect URL or missing env vars.
